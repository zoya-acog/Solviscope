# HimNet Mixture Solubility API

A FastAPI-based REST API serving the **HimNet** (Hierarchical Mixture Graph Neural Network) model for predicting and ranking the solubility of drug-like molecules in pure solvents and binary solvent systems.

---

## Directory Structure

```
mixtures/
├── main.py                 # FastAPI application — all endpoints defined here
├── mixture_dataset.py      # Featurization engine — converts SMILES to model-ready tensors
├── model_himnet.py         # PyTorch model architecture definition
├── model/                  # Internal neural network submodules
│   └── module/
│       ├── HGNNEncoder.py                   # Directed MPNN + Heterogeneous GNN encoder
│       ├── CommonFeatureExtractor.py        # Multi-fingerprint fusion module
│       ├── ExplainableCrossAttention.py     # Cross-attention mechanism (solute ↔ solvent)
│       ├── ExplainableCrossAttentionEncoder.py
│       ├── MultiHeadAttentionFusion.py
│       └── EnhancedFusionModule.py
├── best_checkpoint.pt      # Trained model weights (fold 3 from 5-fold CV on rankings_v3)
├── requirements.txt        # Pinned Python dependencies
├── Dockerfile              # Container definition (python:3.9-slim)
└── docker-compose.yml      # Orchestration — single service on port 8000
```

---

## What Each Script Does

### `main.py`
The core FastAPI application. Responsible for:
- **Loading the model** at server startup from `best_checkpoint.pt` (or whichever path is set via the `CHECKPOINT_PATH` environment variable).
- **Defining three HTTP endpoints** (see below).
- **Building inference batches** — assembles the exact dictionary format the `MixtureHimNet.forward()` method expects, including the graph tensors for solute, solvent 1, and solvent 2, the condition tensor `[T_norm, x1, x2]`, and the raw temperature for the van't Hoff residual term.

### `mixture_dataset.py`
The featurization engine. It takes raw SMILES strings and converts them into model-ready tensors. Specifically:
- Builds **D-MPNN molecular graphs** (89-dim atom features, 9-dim bond features).
- Computes **6338-dim fingerprints** (AtomPairs + MACCS + MorganBits + MorganCounts + Pharmacophore).
- Looks up **Kamlet-Taft parameters** (α, β, π*) and **Hansen solubility parameters** (δd, δp, δh) for solvent molecules from a curated in-code lookup table with ~98.5% dataset coverage.
- Also computes **RDKit 2D descriptors** and **MACCS keys** for each solvent.

### `model_himnet.py`
Defines the `MixtureHimNet` PyTorch model class. The architecture:
1. Encodes the **solute, solvent 1, and solvent 2** separately through a shared `HGNNEncoder` (D-MPNN with multi-head self-attention).
2. Encodes the **fingerprints** of the solute through a `CommonFeatureExtractor`.
3. Encodes the **thermodynamic conditions** `[T_norm, x1, x2, solv1_descriptors, solv2_descriptors]` through a small MLP.
4. Runs **cross-attention** where the solute embedding queries the solvent, fingerprint, and condition embeddings.
5. Passes the fused representation through a final **regression head**.
6. Adds an explicit **van't Hoff `1/T` residual** term on top of the learned score (a thermodynamic physical prior).

---

## Endpoints

### `GET /health`
A lightweight health check to verify the server is running and the model is loaded.

**Response:**
```json
{
  "status": "ok",
  "model_loaded": true,
  "device": "cuda"
}
```

---

### `POST /predict/sweep`
The primary screening endpoint. Given a single **solute SMILES**, evaluates it against the full cross-product of the predefined 6 × 3 solvent/antisolvent matrix at 4 mole fraction combinations, all at 298.15 K.

**Solvent Matrix:**

| Good Solvents (comp_1) | Poor Solvents / Antisolvents (comp_2) |
|------------------------|----------------------------------------|
| Ethanol                | Water                                  |
| Ethyl Acetate          | Heptane                                |
| Isopropyl Acetate      | Ethanol                                |
| Acetone                |                                        |
| THF                    |                                        |
| DMSO                   |                                        |

**Fraction Sweep:** Each of the 18 pairs (6 × 3) is evaluated at 4 mole fraction combinations:
- `(comp_1=0.2, comp_2=0.8)` — solvent-poor system
- `(comp_1=0.4, comp_2=0.6)`
- `(comp_1=0.6, comp_2=0.4)`
- `(comp_1=0.8, comp_2=0.2)` — solvent-rich system

This generates **72 predictions total** (18 pairs × 4 fractions), returned sorted by predicted score (highest = best predicted solubility).

**Request Body:**
```json
{
  "solute_smiles": "Cc1ccc(cc1)S(=O)(=O)N"
}
```

**Response:** A JSON array of 72 ranked objects, sorted descending by `predicted_score`.
```json
[
  {
    "solvent1_name": "DMSO",
    "solvent1_smiles": "CS(C)=O",
    "solvent2_name": "Ethanol",
    "solvent2_smiles": "CCO",
    "comp_1": 0.8,
    "comp_2": 0.2,
    "temperature": 298.15,
    "predicted_score": 1.342
  },
  ...
]
```

---

### `POST /predict/custom`
Evaluates a **single arbitrary ternary system** defined entirely by the user via SMILES. Useful for testing systems outside the default matrix or for arbitrary temperature and composition inputs.

`comp_2` is automatically computed as `1.0 - comp_1`, so the user only needs to provide one fraction.

**Request Body:**
```json
{
  "solute_smiles": "Cc1ccc(cc1)S(=O)(=O)N",
  "solvent1_smiles": "CC(=O)OCC",
  "solvent2_smiles": "CCCCCCC",
  "comp_1": 0.6,
  "temperature": 310.0
}
```

**Response:** A single prediction object.
```json
{
  "solvent1_name": "Custom Solvent 1",
  "solvent1_smiles": "CC(=O)OCC",
  "solvent2_name": "Custom Solvent 2",
  "solvent2_smiles": "CCCCCCC",
  "comp_1": 0.6,
  "comp_2": 0.4,
  "temperature": 310.0,
  "predicted_score": 0.874
}
```

---

## Deployment

### Prerequisites
- Docker and Docker Compose installed on the server.

### Running the API

```bash
cd /home/maansi/UI_mixtures
docker compose up --build
```

The API will be available at `http://localhost:8000`.

Interactive API documentation (Swagger UI) is automatically available at:
```
http://localhost:8000/docs
```

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `CHECKPOINT_PATH` | `best_checkpoint.pt` | Path to the model `.pt` weights file inside the container |

### Stopping the API
```bash
docker compose down
```

---

## Model Details

| Property | Value |
|----------|-------|
| Architecture | MixtureHimNet (D-MPNN + HGNN + Cross-Attention) |
| Training Dataset | `mixture_solubility_v3.csv` (~210k rows) |
| Training Objective | Pairwise Ranking (MSE + Margin Ranking + Contrastive Loss) |
| Cross-Validation | 5-fold Butina Clustering on solute structures |
| Checkpoint Used | Fold 3 (`best_model_fold3.pt`) |
| Output | Continuous score (higher = predicted better solubility) |
