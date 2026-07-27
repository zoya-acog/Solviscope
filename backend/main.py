"""
main.py — HimNet Mixture Solubility FastAPI backend.

Endpoints:
  POST /predict/sweep     — Evaluates the 6x6 default solvent/antisolvent matrix
                             across fraction sweeps [0.2, 0.4, 0.6, 0.8] at 298K.
  POST /predict/custom    — Evaluates a single user-defined ternary system.
  POST /generate/structure — Generates 2D molecular structure images (SVG) for SMILES strings.
  POST /validate/smiles   — Validates SMILES strings using RDKit and returns canonical forms.
"""

import os
import sys
import warnings
import math
import numpy as np
import torch
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import List, Optional

from rdkit import Chem
from rdkit.Chem import Draw
from rdkit.Chem.Draw import MolDraw2DSVG

warnings.filterwarnings("ignore")

# Ensure local scripts are importable
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from mixture_dataset import (
    build_batch_mol_graph,
    get_batch_solvent_descriptors,
)
from model_himnet import MixtureHimNet

# ---------------------------------------------------------------------------
# App Initialization
# ---------------------------------------------------------------------------
app = FastAPI(
    title="HimNet Mixture Solubility API",
    description=(
        "Predicts and ranks solubility of a solute in binary solvent systems "
        "using the HimNet Hierarchical Mixture Graph Neural Network."
    ),
)

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
model: Optional[MixtureHimNet] = None

# Temperature stats used during training (from mixture_solubility_v3.csv)
# These are required to normalise temperature identically to how training did it.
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

# Full cross-product of solvent pairs x fraction sweeps
# comp_1 = fraction of Good Solvent, comp_2 = fraction of Poor Solvent
FRACTION_PAIRS = [(0.2, 0.8), (0.4, 0.6), (0.6, 0.4), (0.8, 0.2)]

DEFAULT_TEMP_K = 298.15


# ---------------------------------------------------------------------------
# Model Loading
# ---------------------------------------------------------------------------
@app.on_event("startup")
async def startup_event():
    global model
    checkpoint_path = os.getenv("CHECKPOINT_PATH", "best_checkpoint.pt")

    if not os.path.exists(checkpoint_path):
        print(f"[WARN] Checkpoint not found at '{checkpoint_path}'. Predictions will fail until a checkpoint is loaded.")
        return

    print(f"[INFO] Loading checkpoint from: {checkpoint_path}")
    print(f"[INFO] Device: {device}")

    state = torch.load(checkpoint_path, map_location=device)

    # Extract saved hyperparameters — handle both dict and argparse.Namespace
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

    # Support multiple checkpoint formats
    if "state_dict" in state:
        model.load_state_dict(state["state_dict"])
    elif "model_state_dict" in state:
        model.load_state_dict(state["model_state_dict"])
    else:
        model.load_state_dict(state)
    model.eval()
    print("[INFO] Model loaded successfully and ready for inference.")


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------
class PureRequest(BaseModel):
    solute_smiles: str
    solvent_smiles: str
    temperature_k: float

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
# Core Inference Helper
# ---------------------------------------------------------------------------
def build_batch_and_infer(
    solutes:  List[str],
    solv1s:   List[str],
    solv2s:   List[str],
    comp1s:   List[float],
    comp2s:   List[float],
    temps:    List[float],
) -> List[float]:
    """
    Constructs the batch dictionary matching the exact format that
    MixtureHimNet.forward() expects and runs inference.
    """
    if model is None:
        raise HTTPException(status_code=503, detail="Model checkpoint not loaded. Check CHECKPOINT_PATH env variable.")

    n = len(solutes)
    try:
        # 1. Build solute + solvent graphs
        b_solute = build_batch_mol_graph(solutes)
        b_solv1  = build_batch_mol_graph(solv1s)
        b_solv2  = build_batch_mol_graph(solv2s)

        # 2. Solvent thermodynamic descriptors (Kamlet-Taft + Hansen from mixture_dataset lookup)
        solv1_desc = get_batch_solvent_descriptors(solv1s)  # List[List[float]]
        solv2_desc = get_batch_solvent_descriptors(solv2s)

        # 3. Normalise temperature
        T_norm = [(t - T_MEAN) / T_STD for t in temps]

        # 4. Build the condition tensor [T_norm, x1, x2]
        cond = torch.FloatTensor(
            [[T_norm[i], comp1s[i], comp2s[i]] for i in range(n)]
        )  # (B, 3)

        # 5. Raw temperature for the van't Hoff residual term
        T_actual = torch.FloatTensor([[t] for t in temps])  # (B, 1)

        # 6. Package into the batch dict the model expects
        #    Pass raw tuples from build_batch_mol_graph directly;
        #    model_himnet._encode_graph() handles tensor conversion.
        batch = {
            "b_solute":   b_solute,
            "b_solv1":    b_solv1,
            "b_solv2":    b_solv2,
            "cond":       cond,
            "T_actual":   T_actual,
            "solv1_desc": solv1_desc,
            "solv2_desc": solv2_desc,
        }

        # 7. Inference
        with torch.no_grad():
            preds = model(batch, training=False)  # (B, 1)

        return preds.cpu().squeeze(-1).tolist()

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Inference error: {str(e)}")


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
@app.post("/predict/sweep", response_model=List[PredictionResult])
async def predict_sweep(req: SweepRequest):
    """
    Evaluates the 6 Good x 3 Poor solvent cross-product at 4 mole fraction combinations.
    Returns all results sorted descending by predicted score.
    """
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


@app.post("/predict/pure", response_model=List[PredictionResult])
async def predict_pure(requests: List[PureRequest]):
    """
    Evaluates a batch of pure solvents for a given solute.
    """
    if not requests:
        return []

    solutes = [req.solute_smiles for req in requests]
    solv1s = [req.solvent_smiles for req in requests]
    solv2s = solv1s # Dummy, same solvent since it's pure
    comp1s = [1.0 for _ in requests]
    comp2s = [0.0 for _ in requests]
    temps = [req.temperature_k for req in requests]

    scores = build_batch_and_infer(
        solutes=solutes,
        solv1s=solv1s,
        solv2s=solv2s,
        comp1s=comp1s,
        comp2s=comp2s,
        temps=temps,
    )

    results = []
    for i in range(len(scores)):
        results.append(PredictionResult(
            solvent1_name="Pure Solvent",
            solvent1_smiles=solv1s[i],
            solvent2_name="None",
            solvent2_smiles="",
            comp_1=1.0,
            comp_2=0.0,
            temperature=temps[i],
            predicted_score=round(float(scores[i]), 4),
        ))
    return results

@app.post("/predict/custom", response_model=PredictionResult)
async def predict_custom(req: CustomRequest):
    """
    Evaluates a single user-defined ternary system (SMILES inputs).
    comp_2 is automatically inferred as 1.0 - comp_1.
    """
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


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "model_loaded": model is not None,
        "device": str(device),
    }


@app.post("/generate/structure", response_model=List[StructureResult])
async def generate_structure(req: StructureRequest):
    """
    Generates 2D molecular structure images (SVG) for a list of SMILES strings using RDKit.
    """
    results = []
    invalid = []
    mols = []

    for smi in req.smiles_list:
        mol = Chem.MolFromSmiles(smi)
        if mol is None:
            invalid.append(smi)
        mols.append(mol)

    if invalid:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid SMILES: {invalid}",
        )

    for i, mol in enumerate(mols):
        drawer = MolDraw2DSVG(350, 300)
        drawer.DrawMolecule(mol)
        drawer.FinishDrawing()
        svg = drawer.GetDrawingText()
        results.append(StructureResult(smiles=req.smiles_list[i], svg=svg))

    return results


@app.post("/validate/smiles", response_model=List[SmilesValidationResult])
async def validate_smiles(req: SmilesValidateRequest):
    """
    Validates a list of SMILES strings using RDKit. Returns validity status,
    canonical SMILES for valid inputs, and error messages for invalid ones.
    """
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
