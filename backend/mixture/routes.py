"""
Mixture routes — HimNet Mixture Solubility endpoints.

  POST /predict/sweep      — 6x3 solvent matrix at 4 fraction combos
  POST /predict/custom     — Single user-defined ternary system
  POST /generate/structure — 2D SVG molecular structure images
  POST /validate/smiles    — SMILES validation via RDKit
"""

import os
import sys
import math
import numpy as np
import torch
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import List, Optional

from rdkit import Chem
from rdkit.Chem import Draw
from rdkit.Chem.Draw import MolDraw2DSVG

# Ensure local package modules are importable
_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from .dataset import (
    build_batch_mol_graph,
    get_batch_solvent_descriptors,
)
from .himnet import MixtureHimNet

router = APIRouter()

# ---------------------------------------------------------------------------
# Model state (loaded at startup from main.py)
# ---------------------------------------------------------------------------
device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
model: Optional[MixtureHimNet] = None

T_MEAN = 298.0
T_STD = 20.0

# ---------------------------------------------------------------------------
# Default Solvent Matrix
# ---------------------------------------------------------------------------
GOOD_SOLVENTS = {
    "Ethanol":            "CCO",
    "Ethyl Acetate":      "CC(=O)OCC",
    "Isopropyl Acetate":  "CC(=O)OC(C)C",
    "Acetone":            "CC(C)=O",
    "THF":                "C1CCOC1",
    "DMSO":               "CS(C)=O",
}

POOR_SOLVENTS = {
    "Water":    "O",
    "Heptane":  "CCCCCCC",
    "Ethanol":  "CCO",
}

FRACTION_PAIRS = [(0.2, 0.8), (0.4, 0.6), (0.6, 0.4), (0.8, 0.2)]
DEFAULT_TEMP_K = 298.15


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------
class SweepRequest(BaseModel):
    solute_smiles: str

class CustomRequest(BaseModel):
    solute_smiles: str
    solvent1_smiles: str
    solvent2_smiles: str
    comp_1: float
    temperature: float = DEFAULT_TEMP_K

class PredictionResult(BaseModel):
    solvent1_name: str
    solvent1_smiles: str
    solvent2_name: str
    solvent2_smiles: str
    comp_1: float
    comp_2: float
    temperature: float
    predicted_score: float

class StructureRequest(BaseModel):
    smiles_list: List[str]

class StructureResult(BaseModel):
    smiles: str
    svg: str

class SmilesValidateRequest(BaseModel):
    smiles_list: List[str]

class SmilesValidationResult(BaseModel):
    smiles: str
    valid: bool
    canonical_smiles: Optional[str] = None
    error: Optional[str] = None


# ---------------------------------------------------------------------------
# Model loader (called from main.py startup)
# ---------------------------------------------------------------------------
def load_model(checkpoint_path: str):
    """Load MixtureHimNet from checkpoint. Called by the unified startup handler."""
    global model
    if not os.path.exists(checkpoint_path):
        print(f"[WARN] Mixture checkpoint not found at '{checkpoint_path}'.")
        return

    print(f"[INFO] Loading mixture checkpoint from: {checkpoint_path}")
    print(f"[INFO] Mixture device: {device}")

    state = torch.load(checkpoint_path, map_location=device)

    args = state.get("args", {})
    if hasattr(args, "hidden_size"):
        hidden_size = getattr(args, "hidden_size", 256)
        depth = getattr(args, "depth", 7)
        num_heads = getattr(args, "num_heads", 4)
    else:
        hidden_size = args.get("hidden_size", 256) if isinstance(args, dict) else 256
        depth = args.get("depth", 7) if isinstance(args, dict) else 7
        num_heads = args.get("num_heads", 4) if isinstance(args, dict) else 4

    model = MixtureHimNet(
        hidden_size=hidden_size,
        depth=depth,
        num_heads=num_heads,
        device=str(device),
    ).to(device)

    if "state_dict" in state:
        model.load_state_dict(state["state_dict"])
    elif "model_state_dict" in state:
        model.load_state_dict(state["model_state_dict"])
    else:
        model.load_state_dict(state)
    model.eval()
    print("[INFO] Mixture model loaded successfully and ready for inference.")


# ---------------------------------------------------------------------------
# Inference helper
# ---------------------------------------------------------------------------
def build_batch_and_infer(
    solutes:  List[str],
    solv1s:   List[str],
    solv2s:   List[str],
    comp1s:   List[float],
    comp2s:   List[float],
    temps:    List[float],
) -> List[float]:
    if model is None:
        raise HTTPException(status_code=503, detail="Mixture model not loaded. Check CHECKPOINT_PATH env variable.")

    n = len(solutes)
    try:
        b_solute = build_batch_mol_graph(solutes)
        b_solv1  = build_batch_mol_graph(solv1s)
        b_solv2  = build_batch_mol_graph(solv2s)

        solv1_desc = get_batch_solvent_descriptors(solv1s)
        solv2_desc = get_batch_solvent_descriptors(solv2s)

        T_norm = [(t - T_MEAN) / T_STD for t in temps]

        cond = torch.FloatTensor(
            [[T_norm[i], comp1s[i], comp2s[i]] for i in range(n)]
        )
        T_actual = torch.FloatTensor([[t] for t in temps])

        batch = {
            "b_solute":   b_solute,
            "b_solv1":    b_solv1,
            "b_solv2":    b_solv2,
            "cond":       cond,
            "T_actual":   T_actual,
            "solv1_desc": solv1_desc,
            "solv2_desc": solv2_desc,
        }

        with torch.no_grad():
            preds = model(batch, training=False)

        return preds.cpu().squeeze(-1).tolist()

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Inference error: {str(e)}")


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
@router.post("/predict/sweep", response_model=List[PredictionResult])
async def predict_sweep(req: SweepRequest):
    solutes, solv1s, solv2s = [], [], []
    comp1s, comp2s, temps   = [], [], []
    names_1, names_2        = [], []

    for g_name, g_smi in GOOD_SOLVENTS.items():
        for p_name, p_smi in POOR_SOLVENTS.items():
            for c1, c2 in FRACTION_PAIRS:
                solutes.append(req.solute_smiles)
                solv1s.append(g_smi)
                solv2s.append(p_smi)
                names_1.append(g_name)
                names_2.append(p_name)
                comp1s.append(c1)
                comp2s.append(c2)
                temps.append(DEFAULT_TEMP_K)

    scores = build_batch_and_infer(solutes, solv1s, solv2s, comp1s, comp2s, temps)

    results = [
        PredictionResult(
            solvent1_name=names_1[i],
            solvent1_smiles=solv1s[i],
            solvent2_name=names_2[i],
            solvent2_smiles=solv2s[i],
            comp_1=comp1s[i],
            comp_2=comp2s[i],
            temperature=temps[i],
            predicted_score=round(float(scores[i]), 4),
        )
        for i in range(len(scores))
    ]

    results.sort(key=lambda x: x.predicted_score, reverse=True)
    return results


@router.post("/predict/custom", response_model=PredictionResult)
async def predict_custom(req: CustomRequest):
    comp_2 = round(1.0 - req.comp_1, 6)

    scores = build_batch_and_infer(
        solutes=[req.solute_smiles],
        solv1s=[req.solvent1_smiles],
        solv2s=[req.solvent2_smiles],
        comp1s=[req.comp_1],
        comp2s=[comp_2],
        temps=[req.temperature],
    )

    return PredictionResult(
        solvent1_name="Custom Solvent 1",
        solvent1_smiles=req.solvent1_smiles,
        solvent2_name="Custom Solvent 2",
        solvent2_smiles=req.solvent2_smiles,
        comp_1=req.comp_1,
        comp_2=comp_2,
        temperature=req.temperature,
        predicted_score=round(float(scores[0]), 4),
    )


@router.post("/generate/structure", response_model=List[StructureResult])
async def generate_structure(req: StructureRequest):
    results = []
    invalid = []
    mols = []

    for smi in req.smiles_list:
        mol = Chem.MolFromSmiles(smi)
        if mol is None:
            invalid.append(smi)
        mols.append(mol)

    if invalid:
        raise HTTPException(status_code=400, detail=f"Invalid SMILES: {invalid}")

    for i, mol in enumerate(mols):
        drawer = MolDraw2DSVG(350, 300)
        drawer.DrawMolecule(mol)
        drawer.FinishDrawing()
        svg = drawer.GetDrawingText()
        results.append(StructureResult(smiles=req.smiles_list[i], svg=svg))

    return results


@router.post("/validate/smiles", response_model=List[SmilesValidationResult])
async def validate_smiles(req: SmilesValidateRequest):
    results = []
    for smi in req.smiles_list:
        mol = Chem.MolFromSmiles(smi)
        if mol is None:
            results.append(SmilesValidationResult(
                smiles=smi,
                valid=False,
                error="Failed to parse SMILES with RDKit",
            ))
        else:
            results.append(SmilesValidationResult(
                smiles=smi,
                valid=True,
                canonical_smiles=Chem.MolToSmiles(mol),
            ))
    return results
