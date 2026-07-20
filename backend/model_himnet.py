"""
model_himnet.py — Mixture-aware HimNet for DISSOLVR.

Architecture:
  Solute SMILES  → HGNNEncoder (shared weights) → solute_emb   (H)
  Solvent1 SMILES → HGNNEncoder (shared weights) → solv1_emb   (H)
  Solvent2 SMILES → HGNNEncoder (shared weights) → solv2_emb   (H)

  Fingerprints (6338)  → CommonFeatureExtractor → fp_emb       (H)
  Condition [T_norm,x1,x2, solv1_desc(3), solv2_desc(3)] → MLP → cond_emb (H)

  Cross-Attention: solute_emb attends over {solv1, solv2, fp, cond}
  → fused_emb (H)
  → MLP head → scalar score
  → + explicit 1/T residual term (van't Hoff style)

NOTE on ablation: set use_vae=False is a no-op here since this model never
had a VAE (that's MixSolv). Kept as a documented no-op flag for interface
parity across models if needed later; does nothing currently.
"""

import warnings
warnings.filterwarnings("ignore")

import importlib.util, sys, os
import torch
import torch.nn as nn
import torch.nn.functional as F

# Load HGNNEncoder and CommonFeatureExtractor directly from file,
# bypassing model/__init__.py (which has broken relative imports).
_HIMNET_ROOT = os.path.dirname(os.path.abspath(__file__))

def _load_module(name, filepath):
    spec = importlib.util.spec_from_file_location(name, filepath)
    mod  = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod

# Make model/module importable as a package so internal imports work
_model_module_dir = os.path.join(_HIMNET_ROOT, "model", "module")
if _model_module_dir not in sys.path:
    sys.path.insert(0, _model_module_dir)
if os.path.join(_HIMNET_ROOT, "model") not in sys.path:
    sys.path.insert(0, os.path.join(_HIMNET_ROOT, "model"))
if _HIMNET_ROOT not in sys.path:
    sys.path.insert(0, _HIMNET_ROOT)

_enc_mod = _load_module("HGNNEncoder",
    os.path.join(_HIMNET_ROOT, "model", "module", "HGNNEncoder.py"))
HGNNEncoder = _enc_mod.HGNNEncoder

_cfe_mod = _load_module("CommonFeatureExtractor",
    os.path.join(_HIMNET_ROOT, "model", "module", "CommonFeatureExtractor.py"))
CommonFeatureExtractor = _cfe_mod.CommonFeatureExtractor

from mixture_dataset import (build_batch_mol_graph, get_batch_solvent_descriptors,
                             ATOM_FDIM, BOND_FDIM, FP_FDIM, SOLVENT_DESC_DIM)


class ThermodynamicCrossAttention(nn.Module):
    """
    Solute embedding attends over context tokens [solv1, solv2, fp, cond]
    weighted by thermodynamic condition.
    """
    def __init__(self, hidden_size: int, num_heads: int = 4):
        super().__init__()
        self.attn = nn.MultiheadAttention(hidden_size, num_heads, batch_first=True, dropout=0.1)
        self.norm = nn.LayerNorm(hidden_size)
        self.ff = nn.Sequential(
            nn.Linear(hidden_size, hidden_size * 2), nn.GELU(), nn.Dropout(0.1),
            nn.Linear(hidden_size * 2, hidden_size)
        )
        self.norm2 = nn.LayerNorm(hidden_size)

    def forward(self, query, context):
        """
        query:   (B, H)    — solute embedding
        context: (B, K, H) — context tokens [solv1, solv2, fp, cond]
        """
        q = query.unsqueeze(1)           # (B, 1, H)
        attn_out, _ = self.attn(q, context, context)
        q = self.norm(q + attn_out)      # (B, 1, H)
        q = self.norm2(q + self.ff(q))   # (B, 1, H)
        return q.squeeze(1)              # (B, H)


class MixtureHimNet(nn.Module):
    def __init__(
        self,
        atom_fdim: int = ATOM_FDIM,
        bond_fdim: int = ATOM_FDIM + BOND_FDIM,   # D-MPNN bond messages include atom feats
        fp_fdim: int = FP_FDIM,
        hidden_size: int = 256,
        depth: int = 7,
        num_heads: int = 4,
        device: str = "cpu",
        use_vae: bool = True,   # no-op here; kept for interface parity, see module docstring
    ):
        super().__init__()
        self.hidden_size = hidden_size
        self.device_str = device
        self.use_vae = use_vae  # unused in this model -- HimNet never had a VAE

        # Shared graph encoder (used for solute, solv1, solv2)
        self.graph_encoder = HGNNEncoder(
            atom_fdim=atom_fdim,
            bond_fdim=bond_fdim,
            hidden_size=hidden_size,
            depth=depth,
            device=device,
            num_heads=num_heads,
        )

        # Fingerprint encoder
        self.fp_encoder = CommonFeatureExtractor(fp_dim=fp_fdim, hidden_size=hidden_size)

        # Thermodynamic condition encoder:
        # [T_norm, x1, x2, solv1_desc(3), solv2_desc(3)] -> H
        cond_dim = 3 + 2 * SOLVENT_DESC_DIM
        self.cond_encoder = nn.Sequential(
            nn.Linear(cond_dim, 64), nn.GELU(),
            nn.Linear(64, hidden_size),
        )

        # Graph projection head (for contrastive loss)
        self.graph_proj_head = nn.Sequential(
            nn.Linear(hidden_size, hidden_size), nn.ReLU(),
            nn.Linear(hidden_size, hidden_size),
        )

        # Cross-attention: solute queries solvent + fp + cond context
        self.cross_attn = ThermodynamicCrossAttention(hidden_size, num_heads)

        # Final regression head
        self.head = nn.Sequential(
            nn.Linear(hidden_size, hidden_size),
            nn.GELU(), nn.Dropout(0.1),
            nn.Linear(hidden_size, 1),
        )

        # Explicit van't Hoff-style 1/T residual term: learned scalar slope/intercept
        # applied to inv_T, added directly to the head's output. This gives the
        # model an explicit thermodynamic prior instead of relying purely on the
        # learned embedding to rediscover 1/T scaling from data.
        self.invT_head = nn.Linear(1, 1)

    def _encode_graph(self, graph_tuple, device):
        """Encode pre-built BatchMolGraph."""
        f_atoms, f_bonds, a2b, b2a, b2revb, a_scope, b_scope, fp_x = graph_tuple

        class _FakeBatch:
            def get_components(self_, atom_messages=False):
                return self_.f_atoms, self_.f_bonds, self_.a2b, self_.b2a, self_.b2revb, self_.a_scope, self_.b_scope

        fb = _FakeBatch()
        fb.f_atoms = torch.FloatTensor(f_atoms).to(device, non_blocking=True)
        fb.f_bonds = torch.FloatTensor(f_bonds).to(device, non_blocking=True)
        fb.a2b     = torch.LongTensor(a2b).to(device, non_blocking=True)
        fb.b2a     = torch.LongTensor(b2a).to(device, non_blocking=True)
        fb.b2revb  = torch.LongTensor(b2revb).to(device, non_blocking=True)
        fb.a_scope = a_scope
        fb.b_scope = b_scope
        fb.fp_x    = torch.FloatTensor(fp_x).to(device)
        fb.mol_atom_num = [s[1] for s in a_scope]
        fb.motif_scopes = []
        fb.motif_pair_indices = []
        fb.motif_atom_indices = []
        fb.motif_pair_relations = {}

        return self.graph_encoder(fb), fb.fp_x   # (B, H), (B, FP_FDIM)


    def forward(self, batch, training: bool = False):
        device = next(self.parameters()).device

        # Encode three molecules (shared encoder)
        solute_emb, fp_solute  = self._encode_graph(batch["b_solute"], device)  # (B, H)
        solv1_emb,  _          = self._encode_graph(batch["b_solv1"],  device)
        solv2_emb,  _          = self._encode_graph(batch["b_solv2"],  device)

        # Fingerprint encoder (solute fingerprints)
        if training:
            fp_emb, fp_proj, fp_view_projs = self.fp_encoder(
                fp_solute.float(), training=True
            )
            graph_proj = F.normalize(self.graph_proj_head(solute_emb), dim=1, eps=1e-8)
            self.contrastive_data = {
                "graph_proj":    graph_proj,
                "fp_proj":       fp_proj,
                "fp_view_projs": fp_view_projs,
            }
        else:
            fp_emb = self.fp_encoder(fp_solute.float())

        # Solvent descriptors pre-built in batch
        solv1_desc = torch.nan_to_num(torch.tensor(batch["solv1_desc"], dtype=torch.float, device=device))  # (B, 3)
        solv2_desc = torch.nan_to_num(torch.tensor(batch["solv2_desc"], dtype=torch.float, device=device))  # (B, 3)

        # Condition embedding: [T_norm, x1, x2] + solvent descriptors
        cond_base = torch.nan_to_num(batch["cond"].to(device).float())    # (B, 3)
        cond = torch.cat([cond_base, solv1_desc, solv2_desc], dim=-1)  # (B, 3+6)
        cond_emb = self.cond_encoder(cond)          # (B, H)

        # Cross-attention: solute queries [solv1, solv2, fp, cond]
        context = torch.stack([solv1_emb, solv2_emb, fp_emb, cond_emb], dim=1)  # (B, 4, H)
        fused = self.cross_attn(solute_emb, context)   # (B, H)

        score = self.head(fused)   # (B, 1)

        # Explicit 1/T (van't Hoff) residual, added on top of the learned score
        T_actual = batch["T_actual"].to(device).float()  # (B, 1), raw Kelvin
        inv_T = 1.0 / (T_actual + 1e-8)
        score = score + self.invT_head(inv_T)

        return score

    def compute_contrastive_loss(self, temperature: float = 0.1):
        if not hasattr(self, "contrastive_data"):
            return torch.tensor(0.0)

        graph_proj = self.contrastive_data["graph_proj"]
        fp_proj    = self.contrastive_data["fp_proj"]
        B = graph_proj.size(0)
        labels = torch.arange(B, device=graph_proj.device)

        sim = torch.clamp(torch.mm(graph_proj, fp_proj.t()) / temperature, min=-50.0, max=50.0)
        loss_gf = (F.cross_entropy(sim, labels) + F.cross_entropy(sim.t(), labels)) / 2

        fp_views = self.contrastive_data["fp_view_projs"]
        keys = list(fp_views.keys())
        loss_views, cnt = 0.0, 0
        for i in range(len(keys)):
            for j in range(i + 1, len(keys)):
                vi, vj = fp_views[keys[i]], fp_views[keys[j]]
                s = torch.clamp(torch.mm(vi, vj.t()) / temperature, min=-50.0, max=50.0)
                loss_views += (F.cross_entropy(s, labels) + F.cross_entropy(s.t(), labels))
                cnt += 2
        if cnt > 0:
            loss_views /= cnt

        return loss_gf + 0.5 * loss_views
