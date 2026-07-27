"""
Pydantic schemas for pure-solvent solubility prediction endpoints.
"""

from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field, field_validator

from .config import TEMP_MIN, TEMP_MAX


class PredictionRequest(BaseModel):
    solute_smiles: str = Field(..., description="SMILES string of the solute")
    solvent_smiles: str = Field(..., description="SMILES string of the solvent")
    temperature_k: float = Field(..., description="Temperature in Kelvin", ge=0)

    @field_validator('temperature_k')
    @classmethod
    def check_temperature_range(cls, v):
        if v < TEMP_MIN or v > TEMP_MAX:
            pass
        return v


class PredictionResponse(BaseModel):
    predicted_logs: float
    solubility_mg_ml: float
    temperature_k: float
    warning: Optional[str] = None


class AnalysisRequest(BaseModel):
    solute_smiles: str = Field(..., description="SMILES string of the solute")
    solute_name: Optional[str] = Field(None, description="Optional name of the solute for display")


class SolventRanking(BaseModel):
    solvent_name: str
    solvent_smiles: str
    predicted_logs: float
    solubility_mg_ml: float
    rank: int


class AnalysisResponse(BaseModel):
    solute_smiles: str
    solute_name: Optional[str]
    ranking_temperature_k: float = Field(..., description="Temperature at which rankings were calculated")
    rankings: List[SolventRanking]
    static_heatmap_base64: str = Field(..., description="Base64 PNG static heatmap (Red-to-Green, 5 clinical tiers)")
    dynamic_heatmap_base64: str = Field(..., description="Base64 PNG dynamic heatmap (Reversed Grayscale: Higher = Darker)")
    temperatures: List[int] = Field(..., description="List of temperatures used for the heatmap")
    heatmap_data: List[Dict[str, Any]] = Field(..., description="Raw prediction data formatted for ag-grid")


class StructureRequest(BaseModel):
    smiles: str = Field(..., description="SMILES string of the molecule")
    size: int = Field(400, description="Image size (square) in pixels", ge=100, le=1200)


class StructureResponse(BaseModel):
    structure_base64: Optional[str] = Field(None, description="Base64-encoded PNG image")
    success: bool
    error: Optional[str] = None
