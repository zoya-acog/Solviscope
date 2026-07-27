"""
SolviScope — Unified FastAPI backend.

Combines two solubility prediction models under one service:
  - Mixture (HimNet):  POST /predict/sweep, /predict/custom, /generate/structure, /validate/smiles
  - Pure (MPNN):       POST /pure/predict, /pure/solvents, /pure/generate-structure

Both models are loaded on startup. Each set of endpoints is defined in its
own module and registered via FastAPI APIRouter.
"""

import os
import sys

# Ensure the backend directory is on sys.path so mixture/pure subpackages resolve
_BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from mixture.routes import router as mixture_router, load_model as mixture_load_model
from pure.routes import router as pure_router, load_predictor as pure_load_predictor

# ---------------------------------------------------------------------------
# Application
# ---------------------------------------------------------------------------
app = FastAPI(
    title="SolviScope API",
    description=(
        "Unified solubility prediction service combining HimNet Mixture "
        "and MPNN Pure-solvent models."
    ),
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Startup — load both models
# ---------------------------------------------------------------------------
@app.on_event("startup")
async def startup_event():
    # Mixture model (HimNet)
    mixture_ckpt = os.getenv("CHECKPOINT_PATH", "best_checkpoint.pt")
    mixture_load_model(mixture_ckpt)

    # Pure model (MPNN)
    pure_load_predictor()


# ---------------------------------------------------------------------------
# Combined health check
# ---------------------------------------------------------------------------
@app.get("/health")
async def health():
    from mixture.routes import model as mixture_model
    from pure.routes import predictor as pure_predictor
    return {
        "status": "ok",
        "mixture_model_loaded": mixture_model is not None,
        "pure_model_loaded": pure_predictor is not None,
    }


# ---------------------------------------------------------------------------
# Register routers
# ---------------------------------------------------------------------------
app.include_router(mixture_router)
app.include_router(pure_router, prefix="/pure")
