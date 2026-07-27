"""
Pure-solvent routes — MPNN solubility prediction endpoints.

  POST /predict            — Batch prediction for solute-solvent pairs
  POST /solvents           — Solvent ranking + dual heatmap generation
  POST /generate-structure — 2D PNG molecular structure rendering
"""

from typing import List, Optional

from fastapi import APIRouter, HTTPException

from .config import CHECKPOINT_PATH
from .schemas import (
    PredictionRequest,
    PredictionResponse,
    AnalysisRequest,
    AnalysisResponse,
    StructureRequest,
    StructureResponse,
)
from .predictor import SolubilityPredictor

router = APIRouter()

predictor: Optional[SolubilityPredictor] = None


def load_predictor():
    """Load the pure MPNN model. Called by the unified startup handler."""
    global predictor
    predictor = SolubilityPredictor(str(CHECKPOINT_PATH))


@router.get("/health")
async def health_check():
    return {
        "status": "ready" if predictor is not None else "loading",
        "model_loaded": predictor is not None,
        "device": str(predictor.device) if predictor else "unknown",
    }


@router.post("/predict", response_model=List[PredictionResponse])
async def predict(requests: List[PredictionRequest]):
    if predictor is None:
        raise HTTPException(status_code=503, detail="Pure model not loaded")
    return predictor.predict_batch(requests)


@router.post("/solvents", response_model=AnalysisResponse)
async def get_solvent_analysis(request: AnalysisRequest):
    if predictor is None:
        raise HTTPException(status_code=503, detail="Pure model not loaded")
    return predictor.analyze_solvents(request.solute_smiles, request.solute_name)


@router.post("/generate-structure", response_model=StructureResponse)
async def generate_structure(request: StructureRequest):
    if predictor is None:
        raise HTTPException(status_code=503, detail="Pure model not loaded")
    image_b64, success, error = predictor.smiles_to_image(request.smiles, request.size)
    return StructureResponse(structure_base64=image_b64, success=success, error=error)
