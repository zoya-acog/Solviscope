"""
SolubilityPredictor — singleton inference wrapper for the MPNN solubility model.
"""

import os
import sys
import numpy as np
from typing import List, Optional, Dict, Any, Tuple

import torch
from torch_geometric.data import Batch
from rdkit import Chem
from rdkit.Chem import Descriptors

# Ensure local modules are importable
_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from featurization import MolecularGraphFeaturizer
from mpnn import SolubilityModel, get_model_params

from .config import TARGET_MEAN, TARGET_STD, TEMP_MIN, TEMP_MAX, SOLVENT_REGISTRY
from .schemas import (
    PredictionRequest,
    PredictionResponse,
    AnalysisResponse,
    SolventRanking,
)


class SolubilityPredictor:
    """Singleton class for model inference with graph caching."""

    def __init__(self, checkpoint_path: str, device: str = "cuda"):
        self.device = torch.device(device if torch.cuda.is_available() else "cpu")
        print(f"[INFO] Loading pure model on device: {self.device}")

        checkpoint = torch.load(checkpoint_path, map_location=self.device, weights_only=False)

        self.featurizer = MolecularGraphFeaturizer(
            use_edge_features=True,
            use_3d_coords=False,
            add_partial_charges=False,
        )

        model_params = get_model_params(add_partial_charges=False)
        self.model = SolubilityModel(**model_params)
        self.model.load_state_dict(checkpoint["model_state_dict"])
        self.model = self.model.to(self.device)
        self.model.eval()

        self.target_mean = TARGET_MEAN
        self.target_std = TARGET_STD
        self.solvent_cache: Dict[str, Any] = {}
        print("[INFO] Pure model loaded successfully")

    def _validate_smiles(self, smiles: str) -> bool:
        mol = Chem.MolFromSmiles(smiles)
        return mol is not None

    def _get_temperature_warning(self, temp_k: float) -> Optional[str]:
        if temp_k < TEMP_MIN or temp_k > TEMP_MAX:
            return f"Temperature {temp_k}K is outside training range ({TEMP_MIN}K-{TEMP_MAX}K). Prediction may be less reliable."
        return None

    def _get_or_cache_solvent(self, solvent_smiles: str):
        if solvent_smiles not in self.solvent_cache:
            graph = self.featurizer.smiles_to_graph(solvent_smiles)
            if graph is None:
                return None
            self.solvent_cache[solvent_smiles] = graph
        return self.solvent_cache[solvent_smiles]

    def predict_batch(self, requests: List[PredictionRequest]) -> List[PredictionResponse]:
        from fastapi import HTTPException

        responses = []

        for req in requests:
            if not self._validate_smiles(req.solute_smiles):
                raise HTTPException(status_code=400, detail=f"Invalid solute SMILES: {req.solute_smiles}")
            if not self._validate_smiles(req.solvent_smiles):
                raise HTTPException(status_code=400, detail=f"Invalid solvent SMILES: {req.solvent_smiles}")

        solute_graphs = []
        solvent_graphs = []
        temps = []
        valid_indices = []

        for i, req in enumerate(requests):
            solute_graph = self.featurizer.smiles_to_graph(req.solute_smiles)
            solvent_graph = self._get_or_cache_solvent(req.solvent_smiles)

            if solute_graph is not None and solvent_graph is not None:
                solute_graphs.append(solute_graph)
                solvent_graphs.append(solvent_graph)
                temps.append(req.temperature_k)
                valid_indices.append(i)

        if len(solute_graphs) == 0:
            raise HTTPException(status_code=400, detail="No valid molecule pairs to process")

        solute_batch = Batch.from_data_list(solute_graphs).to(self.device)
        solvent_batch = Batch.from_data_list(solvent_graphs).to(self.device)
        temp_tensor = torch.tensor(temps, dtype=torch.float, device=self.device).unsqueeze(1)

        with torch.no_grad():
            pred_norm = self.model(solute_batch, solvent_batch, temp_tensor)
            pred = pred_norm * self.target_std + self.target_mean

        predictions = pred.cpu().numpy().flatten().tolist()

        for i, req in enumerate(requests):
            if i in valid_indices:
                idx = valid_indices.index(i)
                warning = self._get_temperature_warning(req.temperature_k)
                logS = predictions[idx]
                mol = Chem.MolFromSmiles(req.solute_smiles)
                mw = Descriptors.MolWt(mol) if mol else 0.0
                solubility_mg_ml = (10 ** logS) * mw

                responses.append(PredictionResponse(
                    predicted_logs=predictions[idx],
                    solubility_mg_ml=solubility_mg_ml,
                    temperature_k=req.temperature_k,
                    warning=warning,
                ))
            else:
                responses.append(PredictionResponse(
                    predicted_logs=0.0,
                    solubility_mg_ml=0.0,
                    temperature_k=req.temperature_k,
                    warning="Failed to process molecule",
                ))

        return responses

    def generate_heatmap(self, solute_smiles: str, solute_name: Optional[str],
                         solvent_names: List[str],
                         solvent_predictions: Dict[str, List[float]],
                         temp_range: List[float],
                         title_heading: str,
                         cmap_type: str = "dynamic",
                         vmin: Optional[float] = None,
                         vmax: Optional[float] = None) -> str:
        import matplotlib
        matplotlib.use('Agg')
        import matplotlib.pyplot as plt
        import seaborn as sns
        import base64
        from io import BytesIO
        from matplotlib.colors import ListedColormap, BoundaryNorm

        data_matrix = np.array([solvent_predictions[name] for name in solvent_names])
        fig, ax = plt.subplots(figsize=(12, 8))

        if cmap_type == "static":
            boundaries = [-6.0, -5.0, -3.0, -1.0, 0.5, 1.0]
            colors = ['#8B0000', '#FF8C00', '#FFD700', '#90EE90', '#006400']
            custom_cmap = ListedColormap(colors)
            norm = BoundaryNorm(boundaries, custom_cmap.N)
            sns.heatmap(
                data_matrix,
                xticklabels=[int(t) for t in temp_range],
                yticklabels=solvent_names,
                cmap=custom_cmap, norm=norm,
                annot=False, fmt=".2f",
                cbar_kws={'label': 'Predicted LogS (mol/L)', 'ticks': boundaries},
                linewidths=0.5, linecolor='black', ax=ax,
            )
        else:
            dyn_vmin = data_matrix.min()
            dyn_vmax = data_matrix.max()
            sns.heatmap(
                data_matrix,
                xticklabels=[int(t) for t in temp_range],
                yticklabels=solvent_names,
                cmap="gray_r", vmin=dyn_vmin, vmax=dyn_vmax,
                annot=False, fmt=".2f",
                cbar_kws={'label': 'Predicted LogS (mol/L)'},
                ax=ax,
            )

        ax.set_xlabel("Temperature (K)", fontsize=12, fontweight='bold')
        ax.set_ylabel("Solvent", fontsize=12, fontweight='bold')
        solute_display = solute_name if solute_name else solute_smiles[:40] + '...'
        ax.set_title(f"{title_heading}\nSolute: {solute_display}", fontsize=14, fontweight='bold', pad=20)
        plt.tight_layout()

        buffer = BytesIO()
        plt.savefig(buffer, format='png', dpi=150, bbox_inches='tight')
        buffer.seek(0)
        image_base64 = base64.b64encode(buffer.read()).decode('utf-8')
        plt.close(fig)
        return image_base64

    def smiles_to_image(self, smiles: str, size: int = 400) -> Tuple[Optional[str], bool, Optional[str]]:
        try:
            from rdkit.Chem.Draw import rdMolDraw2D
            from rdkit.Chem import AllChem
            import base64

            mol = Chem.MolFromSmiles(smiles)
            if mol is None:
                return None, False, f"Invalid SMILES: {smiles}"

            AllChem.Compute2DCoords(mol)
            drawer = rdMolDraw2D.MolDraw2DCairo(size, size)
            opts = drawer.drawOptions()
            opts.bondLineWidth = 2.0
            opts.minFontSize = 28
            opts.maxFontSize = 28
            opts.padding = 0.1
            drawer.DrawMolecule(mol)
            drawer.FinishDrawing()
            png_data = drawer.GetDrawingText()
            return base64.b64encode(png_data).decode(), True, None
        except Exception as e:
            return None, False, str(e)

    def analyze_solvents(self, solute_smiles: str, solute_name: Optional[str] = None) -> AnalysisResponse:
        from fastapi import HTTPException

        if not self._validate_smiles(solute_smiles):
            raise HTTPException(status_code=400, detail=f"Invalid solute SMILES: {solute_smiles}")

        temp_range = list(range(250, 451, 10))

        # Build a single list of all prediction requests for maximum batching efficiency
        all_requests = []
        solvent_names = list(SOLVENT_REGISTRY.keys())
        
        for solvent_name in solvent_names:
            solvent_smiles = SOLVENT_REGISTRY[solvent_name]
            for temp in temp_range:
                all_requests.append(PredictionRequest(
                    solute_smiles=solute_smiles,
                    solvent_smiles=solvent_smiles,
                    temperature_k=temp,
                ))
                
        # Perform a single large batched forward pass
        all_predictions = self.predict_batch(all_requests)
        
        # Unpack the linear predictions back into the solvent_predictions dict
        solvent_predictions = {}
        pred_idx = 0
        for solvent_name in solvent_names:
            predictions_at_temps = []
            for _ in temp_range:
                predictions_at_temps.append(all_predictions[pred_idx].predicted_logs)
                pred_idx += 1
            solvent_predictions[solvent_name] = predictions_at_temps

        solvent_names = list(SOLVENT_REGISTRY.keys())
        static_heatmap_base64 = self.generate_heatmap(
            solute_smiles=solute_smiles, solute_name=solute_name,
            solvent_names=solvent_names, solvent_predictions=solvent_predictions,
            temp_range=temp_range,
            title_heading="Predicted solubility in different solvents across temperature",
            cmap_type="static",
        )
        dynamic_heatmap_base64 = self.generate_heatmap(
            solute_smiles=solute_smiles, solute_name=solute_name,
            solvent_names=solvent_names, solvent_predictions=solvent_predictions,
            temp_range=temp_range,
            title_heading="Predicted solubility in different solvents across temperature (Dynamic Scale)",
            cmap_type="dynamic",
        )

        default_temp = 298.15
        requests = [
            PredictionRequest(
                solute_smiles=solute_smiles,
                solvent_smiles=smiles,
                temperature_k=default_temp,
            )
            for smiles in SOLVENT_REGISTRY.values()
        ]
        predictions = self.predict_batch(requests)

        rankings_data = [
            {
                "solvent_name": name,
                "solvent_smiles": SOLVENT_REGISTRY[name],
                "predicted_logs": pred.predicted_logs,
                "solubility_mg_ml": pred.solubility_mg_ml,
            }
            for name, pred in zip(SOLVENT_REGISTRY.keys(), predictions)
        ]
        rankings_data.sort(key=lambda x: x["predicted_logs"], reverse=True)
        rankings = [SolventRanking(rank=i + 1, **data) for i, data in enumerate(rankings_data)]

        mol = Chem.MolFromSmiles(solute_smiles)
        mw = Descriptors.MolWt(mol) if mol else 0.0

        heatmap_data = []
        for name, preds in solvent_predictions.items():
            row = {"solvent": name}
            for temp, val in zip(temp_range, preds):
                row[str(temp)] = val
                row[f"{temp}_mg_ml"] = (10 ** val) * mw
            heatmap_data.append(row)

        return AnalysisResponse(
            solute_smiles=solute_smiles,
            solute_name=solute_name,
            ranking_temperature_k=default_temp,
            rankings=rankings,
            static_heatmap_base64=static_heatmap_base64,
            dynamic_heatmap_base64=dynamic_heatmap_base64,
            temperatures=temp_range,
            heatmap_data=heatmap_data,
        )
