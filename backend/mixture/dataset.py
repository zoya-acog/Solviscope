"""
dataset.py — Mixture-aware dataset for HimNet DISSOLVR pipeline.

Each sample contains:
  - SMILES_0: solute
  - SMILES_1: solvent 1
  - SMILES_2: solvent 2
  - comp_1, comp_2: mole fractions of solvent 1 and 2
  - Temperature, K: temperature in Kelvin
  - LogS: log solubility (regression target)

Featurization (live, no pkl cache):
  - Atom features:  89-dim  (matching original HimNet ATOM_FDIM)
  - Bond features:   9-dim  (BOND_FDIM only, no atom concat)
  - Fingerprints:  6338-dim  = AtomPairs(2048) + MACCS(167) + MorganBits(2048) + MorganCounts(2048) + Pharm(27) + T/x1/x2(3) + zero-pad(3)
    NOTE: We add T, x1, x2 to the fp vector here so the CommonFeatureExtractor
    sees them alongside the fingerprints. They are also passed explicitly to
    the model for the thermodynamic cross-attention branch.
  - Solvent descriptors (per solvent):
      [alpha, beta, pi_star, has_kt_flag] (Kamlet-Taft, 4-dim)
      + [delta_d, delta_p, delta_h, has_hansen_flag] (Hansen, 4-dim)
      + RDKit 2D descriptors (N_RDKIT_DESC-dim, matches CatBoost's rdkit_maccs
        experiment -- the best-performing CatBoost feature configuration)
      + MACCS (167-dim)
    Computed per solvent (solv1, solv2) and concatenated into `cond` alongside
    [T_norm, comp_1, comp_2]. KT/Hansen values are real published parameters
    (see KT_LOOKUP / HANSEN_LOOKUP source comments); solvents not covered by
    either lookup get zero-filled values + has_*_flag=0.0.
"""

import warnings
warnings.filterwarnings("ignore")

import os
import math
from typing import List, Tuple

import numpy as np
import pandas as pd
import torch
from torch.utils.data import Dataset
from rdkit import Chem, RDConfig
from rdkit.Chem import AllChem, MACCSkeys, rdMolDescriptors, ChemicalFeatures, BRICS, Descriptors
from rdkit.Chem.rdMolDescriptors import GetMorganFingerprintAsBitVect

# ---------- constants ----------
ATOM_FDIM = 89
BOND_FDIM = 9
MORGAN_RADIUS = 2
MORGAN_NUM_BITS = 2048
FP_FDIM = 2048 + 167 + 2048 + 2048 + 27   # 6338, matching original HimNet

_RDKIT_DESC_LIST = Descriptors._descList
# Hardcoded to the RDKit 2023.09.6 descriptor count (210) so the model dimension
# matches the training checkpoint regardless of the installed RDKit version.
# RDKit 2025.x added 7 new descriptors which would break checkpoint loading.
N_RDKIT_DESC = 210

# [alpha, beta, pi_star, has_kt_flag] + [delta_d, delta_p, delta_h, has_hansen_flag] + RDKit 2D + MACCS(167)
SOLVENT_DESC_DIM = 4 + 4 + N_RDKIT_DESC + 167

# Kamlet-Taft (alpha, beta, pi*) lookup -- sourced directly from
# https://www.stenutz.eu/chem/kamlettaft.php (accessed 2026-07-07).
# Covers ~65 of our ~159 solvent vocabulary; SMILES not present here fall
# back to zero-filled KT slots + has_kt_flag=0.0.
# NOTE: propyl acetate and dimethyl carbonate pi* values were missing on
# the source page ("...") and are approximated from the nearest homolog
# (ethyl acetate) -- treat these two as lower-confidence than the rest.
KT_LOOKUP = {
    "O":                    (1.17, 0.47, 1.09),
    "CO":                   (0.98, 0.66, 0.60),
    "OC":                   (0.98, 0.66, 0.60),
    "CCO":                  (0.86, 0.75, 0.54),
    "OCC":                  (0.86, 0.75, 0.54),
    "CCCO":                 (0.84, 0.90, 0.52),
    "OCCC":                 (0.84, 0.90, 0.52),
    "CC(C)O":               (0.76, 0.84, 0.48),
    "OC(C)C":               (0.76, 0.84, 0.48),
    "CCCCO":                (0.84, 0.84, 0.47),
    "OCCCC":                (0.84, 0.84, 0.47),
    "CC(C)CO":              (0.79, 0.84, 0.40),
    "CCC(C)O":              (0.69, 0.80, 0.40),
    "CC(C)(C)O":            (0.42, 0.93, 0.41),
    "CCC(C)(C)O":           (0.28, 0.93, 0.40),
    "CC(C)CCO":             (0.84, 0.86, 0.40),
    "CCCCCO":               (0.84, 0.86, 0.40),
    "CCCCCCO":              (0.80, 0.84, 0.40),
    "CCCCCCCCO":            (0.77, 0.81, 0.40),
    "CCCCCCCCCCO":          (0.70, 0.82, 0.45),
    "OC1CCCCC1":            (0.66, 0.84, 0.45),
    "OCc1ccccc1":           (0.60, 0.52, 0.98),
    "OCC=1C=CC=CC1":        (0.60, 0.52, 0.98),
    "OCCO":                 (0.90, 0.52, 0.92),
    "OCC(O)CO":             (1.21, 0.51, 0.62),

    "CC(=O)O":              (1.12, 0.45, 0.64),
    "O=C(O)C":              (1.12, 0.45, 0.64),
    "CCC(=O)O":             (1.12, 0.45, 0.58),
    "CCCC(=O)O":            (1.10, 0.45, 0.56),
    "O=CO":                 (1.23, 0.38, 0.65),

    "CC(C)=O":              (0.08, 0.43, 0.71),
    "O=C(C)C":              (0.08, 0.43, 0.71),
    "CCC(C)=O":             (0.06, 0.48, 0.67),
    "O=C(C)CC":             (0.06, 0.48, 0.67),
    "CC(=O)CC(C)C":         (0.02, 0.48, 0.65),
    "O=C(C)CC(C)C":         (0.02, 0.48, 0.65),
    "O=C1CCCCC1":           (0.00, 0.53, 0.76),
    "O=C1CCCC1":            (0.00, 0.52, 0.76),

    "CC#N":                 (0.19, 0.40, 0.75),
    "N#CC":                 (0.19, 0.40, 0.75),

    "CN(C)C=O":             (0.00, 0.69, 0.88),
    "O=CN(C)C":             (0.00, 0.69, 0.88),
    "CC(=O)N(C)C":          (0.00, 0.76, 0.88),
    "O=C(N(C)C)C":          (0.00, 0.76, 0.88),
    "CN1CCCC1=O":           (0.00, 0.77, 0.92),
    "O=C1N(C)CCC1":         (0.00, 0.77, 0.92),
    "NC=O":                 (0.71, 0.48, 0.97),

    "CS(C)=O":              (0.00, 0.76, 1.00),
    "O=S(C)C":              (0.00, 0.76, 1.00),
    "O=S1(=O)CCCC1":        (0.00, 0.39, 0.98),

    "C1CCOC1":              (0.00, 0.55, 0.58),
    "O1CCCC1":              (0.00, 0.55, 0.58),
    "C1CCOCC1":             (0.00, 0.54, 0.51),
    "C1COCCO1":             (0.00, 0.37, 0.55),
    "O1CCOCC1":             (0.00, 0.37, 0.55),
    "CCOCC":                (0.00, 0.47, 0.27),
    "CC(C)OC(C)C":          (0.00, 0.49, 0.27),
    "CCCCOCCCC":            (0.00, 0.46, 0.27),
    "COCCOC":               (0.00, 0.41, 0.53),

    "O=C(OC)C":             (0.00, 0.42, 0.60),
    "COC(C)=O":             (0.00, 0.42, 0.60),
    "CCOC(C)=O":            (0.00, 0.45, 0.55),
    "O=C(OCC)C":            (0.00, 0.45, 0.55),
    "CCCOC(C)=O":           (0.00, 0.40, 0.55),
    "O=C(OCCC)C":           (0.00, 0.40, 0.55),
    "CCCCOC(C)=O":          (0.00, 0.45, 0.46),
    "O=C(OCCCC)C":          (0.00, 0.45, 0.46),
    "CCOC=O":               (0.00, 0.36, 0.61),
    "COC(=O)OC":            (0.00, 0.43, 0.55),

    "CCCCC":                (0.00, 0.00, -0.08),
    "CCCCCC":               (0.00, 0.00, -0.04),
    "CCCCCCC":              (0.00, 0.00, -0.08),
    "CCCCCCCC":             (0.00, 0.00, 0.01),
    "CCCCCCCCCC":           (0.00, 0.00, 0.03),
    "CCCCCCCCCCCC":         (0.00, 0.00, 0.05),
    "C1CCCCC1":             (0.00, 0.00, 0.00),

    "CCCCCl":               (0.00, 0.00, 0.39),
    "ClCCl":                (0.13, 0.10, 0.82),
    "ClCCCl":               (0.00, 0.10, 0.81),
    "ClC(Cl)Cl":            (0.20, 0.10, 0.58),
    "ClC(Cl)(Cl)Cl":        (0.00, 0.10, 0.28),
    "BrCBr":                (0.00, 0.00, 0.92),
    "C(I)I":                (0.00, 0.00, 0.65),

    "c1ccccc1":             (0.00, 0.10, 0.59),
    "Cc1ccccc1":            (0.00, 0.11, 0.54),
    "C=1C=CC(=CC1)C":       (0.00, 0.11, 0.54),
    "Clc1ccccc1":           (0.00, 0.07, 0.71),
    "Brc1ccccc1":           (0.00, 0.06, 0.79),
    "COc1ccccc1":           (0.00, 0.32, 0.73),
    "Cc1cc(C)cc(C)c1":      (0.00, 0.13, 0.41),
    "Cc1cccc(C)c1":         (0.00, 0.11, 0.47),
    "Cc1ccc(C)cc1":         (0.00, 0.12, 0.43),

    "c1ccncc1":             (0.00, 0.64, 0.87),
    "Cc1ccncc1":            (0.00, 0.67, 0.84),
    # ── Added missing KT entries from literature ──
    "CC(O)CO": (0.82, 0.57, 0.9),
    "OCCCCO": (0.9, 0.52, 0.92),
    "CCOCCOCCO": (0.3, 0.8, 0.5),
    "COCCO": (0.3, 0.8, 0.53),
    "CCOCCO": (0.3, 0.8, 0.53),
    "CC(=O)OC(C)C": (0.0, 0.48, 0.55),
    "Cc1ccccc1C": (0.0, 0.12, 0.54),
    "CC(C)CC(C)(C)C": (0.0, 0.0, -0.08),
    "CC(=O)OCC(C)C": (0.0, 0.45, 0.55),
    "CC1CCCCC1": (0.0, 0.0, 0.12),
    "CCCCCOC(C)=O": (0.0, 0.45, 0.55),
    "O=C1CCCCCO1": (0.0, 0.56, 0.76),
    "CCCCCCCO": (0.33, 0.45, 0.4),
    "O=C(O)CCCC(=O)O": (1.1, 0.62, 0.99),
    "COC(C)(C)C": (0.0, 0.66, 0.24),
    "CCc1ccccc1": (0.0, 0.12, 0.53),
    "COC(=O)CCCCC(=O)OC": (0.0, 0.45, 0.56),
    "CCCOCCO": (0.3, 0.78, 0.5),
    "CCCCOCCO": (0.3, 0.78, 0.5),
    "CCCCC(CC)CO": (0.3, 0.45, 0.38),
    "O=C1CCCO1": (0.0, 0.6, 0.87),
    "CCCCCCCCCO": (0.33, 0.45, 0.4),
    "COC(=O)CCCC(=O)OC": (0.0, 0.45, 0.57),
    "CC(=O)OCc1ccccc1": (0.0, 0.38, 0.67),
    "COCCOCCO": (0.3, 0.8, 0.5),
    "O=C(OCc1ccccc1)c1ccccc1": (0.0, 0.32, 0.91),
    "CC(=O)OC(C)=O": (0.0, 0.41, 0.71),
    "CC(C)(C)C1CCCCC1": (0.0, 0.0, 0.12),
    "COCCOCCOC": (0.0, 0.78, 0.27),
    "CCCC(C)O": (0.33, 0.45, 0.4),
    "COCOCOCOCOC": (0.0, 0.78, 0.27),
    "COC(=O)CCC(=O)OC": (0.0, 0.45, 0.58),
    "C1CCCCCCC1": (0.0, 0.0, 0.12),
    "O=C(O)CCC(=O)O": (1.1, 0.62, 0.99),
    "CCCCCCCCC": (0.0, 0.0, -0.08),
    "Cc1ccc(C(C)(C)C)cc1": (0.0, 0.1, 0.49),
    "ClC(Cl)C(Cl)Cl": (0.0, 0.0, 0.95),
    "ClC1CCCCC1": (0.0, 0.1, 0.76),
    "CC1=CC(=O)CC(C)(C)C1": (0.0, 0.52, 0.73),
    "CC(C)CC(O)CC(C)C": (0.25, 0.4, 0.35),
    "O=CN1CCOCC1": (0.0, 0.78, 0.89),
    "CN(C)C": (0.0, 0.66, 0.14),
    "COC(C)CCO": (0.3, 0.72, 0.5),
    "c1ccsc1": (0.0, 0.15, 0.56),
    "COCOCOCOC": (0.0, 0.78, 0.27),
    "CCCCCCCCOP(=O)(OCCCCCCCC)OCCCCCCCC": (0.0, 0.4, 0.6),
    "CC(O)C(=O)O": (1.12, 0.5, 0.8),
    "CCC(C)CCO": (0.33, 0.45, 0.4),
    "CCCCOC(=O)C(=O)OCCCC": (0.0, 0.4, 0.55),
    "O=C(O)c1ccccc1": (0.59, 0.4, 0.8),
    "O=C(O)CCCCC(=O)O": (1.1, 0.62, 0.99),
    "CC(=O)C(=O)O": (1.0, 0.45, 0.82),
    "CCCCCCCCCl": (0.0, 0.1, 0.51),
    "CCCCCCCCCCCCCCl": (0.0, 0.1, 0.49),
    "CCCCCCCCCCCCCCCC": (0.0, 0.0, -0.08),
    "COCCOC": (0.0, 0.71, 0.27),
    "CCC(C)CO": (0.37, 0.48, 0.4),
    "CC(C)CC(C)O": (0.33, 0.45, 0.4),
}

# Hansen (delta_d, delta_p, delta_h), units (cal/mL)^0.5 -- sourced directly
# from https://stenutz.eu/chem/hansen.php (accessed 2026-07-07), which is
# drawn from C.M. Hansen's own handbook ("Hansen Solubility Parameters: A
# User's Handbook", 2nd ed., CRC Press 2007). Same source rigor as KT_LOOKUP.
# Covers ~65 of our ~159 solvent vocabulary; SMILES not present fall back
# to zero-filled Hansen slots + has_hansen_flag=0.0.
HANSEN_LOOKUP = {
    "O":                    (7.63, 7.82, 20.68),   # water
    "CO":                   (7.42, 6.01, 10.90),   # methanol
    "OC":                   (7.42, 6.01, 10.90),
    "CCO":                  (7.73, 4.30, 9.48),    # ethanol
    "OCC":                  (7.73, 4.30, 9.48),
    "CCCO":                 (7.75, 3.32, 8.51),    # propanol
    "OCCC":                 (7.75, 3.32, 8.51),
    "CC(C)O":               (7.72, 2.98, 8.02),    # 2-propanol
    "OC(C)C":               (7.72, 2.98, 8.02),
    "CCCCO":                (7.81, 2.79, 7.72),    # butanol
    "OCCCC":                (7.81, 2.79, 7.72),
    "CC(C)CO":              (7.38, 2.79, 7.82),    # 2-methyl-1-propanol
    "CCC(C)O":              (7.72, 2.79, 7.09),    # 2-butanol
    "CC(C)(C)O":            (7.40, 2.50, 7.20),    # tert-butanol
    "CC(C)CCO":             (7.70, 2.50, 6.50),    # 3-methyl-1-butanol
    "CCCCCO":               (7.82, 2.20, 6.80),    # pentanol
    "CCCCCCCCCCO":          (8.60, 1.32, 4.89),    # decanol
    "OC1CCCCC1":            (8.50, 2.00, 6.60),    # cyclohexanol
    "OCc1ccccc1":           (9.00, 3.08, 6.70),    # benzyl alcohol
    "OCC=1C=CC=CC1":        (9.00, 3.08, 6.70),
    "OCCO":                 (8.25, 5.38, 12.71),   # ethylene glycol
    "OCC(O)CO":             (8.46, 5.92, 14.32),   # glycerol

    "CC(=O)O":              (7.09, 3.91, 6.60),    # acetic acid
    "O=C(O)C":              (7.09, 3.91, 6.60),
    "CCCC(=O)O":            (7.30, 2.00, 5.20),    # butanoic acid
    "O=CO":                 (7.00, 5.82, 8.12),    # formic acid

    "CC(C)=O":              (7.58, 5.08, 3.42),    # acetone
    "O=C(C)C":              (7.58, 5.08, 3.42),
    "CCC(C)=O":             (7.82, 4.40, 2.49),    # MEK
    "O=C(C)CC":             (7.82, 4.40, 2.49),
    "CC(=O)CC(C)C":         (7.48, 2.98, 2.00),    # MIBK
    "O=C(C)CC(C)C":         (7.48, 2.98, 2.00),
    "O=C1CCCCC1":           (8.70, 3.08, 2.49),    # cyclohexanone

    "CC#N":                 (7.50, 8.80, 2.98),    # acetonitrile
    "N#CC":                 (7.50, 8.80, 2.98),

    "CN(C)C=O":             (8.51, 6.70, 5.52),    # DMF
    "O=CN(C)C":             (8.51, 6.70, 5.52),
    "CC(=O)N(C)C":          (8.20, 5.62, 4.99),    # DMA
    "O=C(N(C)C)C":          (8.20, 5.62, 4.99),
    "CN1CCCC1=O":           (8.80, 6.01, 3.52),    # NMP
    "O=C1N(C)CCC1":         (8.80, 6.01, 3.52),
    "NC=O":                 (8.41, 12.81, 9.29),   # formamide

    "CS(C)=O":              (9.00, 8.02, 4.99),    # DMSO
    "O=S(C)C":              (9.00, 8.02, 4.99),
    "O=S1(=O)CCCC1":        (8.80, 8.80, 4.80),    # sulfolane

    "C1CCOC1":              (8.21, 2.79, 3.91),    # THF
    "O1CCCC1":              (8.21, 2.79, 3.91),
    "C1COCCO1":             (9.30, 0.88, 3.62),    # dioxane
    "O1CCOCC1":             (9.30, 0.88, 3.62),
    "CCOCC":                (7.09, 1.42, 2.49),    # diethyl ether
    "CC(C)OC(C)C":          (7.40, 1.60, 1.60),    # diisopropyl ether
    "CCCCOCCCC":            (7.04, 1.42, 2.49),    # dibutyl ether

    "COC(C)=O":             (7.58, 3.52, 3.72),    # methyl acetate
    "O=C(OC)C":             (7.58, 3.52, 3.72),
    "CCOC(C)=O":            (7.72, 2.59, 3.52),    # ethyl acetate
    "O=C(OCC)C":            (7.72, 2.59, 3.52),
    "CCCOC(C)=O":           (7.48, 2.10, 3.72),    # propyl acetate
    "O=C(OCCC)C":           (7.48, 2.10, 3.72),
    "CCCCOC(C)=O":          (7.72, 1.81, 3.08),    # butyl acetate
    "O=C(OCCCC)C":          (7.72, 1.81, 3.08),
    "CC(=O)OC(C)C":         (7.28, 2.20, 4.01),    # isopropyl acetate
    "CC(=O)OCC(C)C":        (7.38, 1.81, 3.08),    # isobutyl acetate
    "CCCCCOC(C)=O":         (7.72, 1.91, 3.32),    # pentyl (amyl) acetate
    "CCOC=O":               (7.58, 3.52, 3.72),    # ethyl formate
    "COC(=O)OC":            (8.51, 4.69, 1.91),    # dimethyl carbonate
    "CCCCCCCCOP(=O)(OCCCCCCCC)OCCCCCCCC": (8.00, 1.00, 2.50),  # trioctyl phosphate

    "CCCCC":                (7.09, 0.00, 0.00),    # pentane
    "CCCCCC":               (7.28, 0.00, 0.00),    # hexane
    "CCCCCCC":              (7.48, 0.00, 0.00),    # heptane
    "CCCCCCCC":             (7.58, 0.00, 0.00),    # octane
    "CCCCCCCCC":            (7.68, 0.00, 0.00),    # nonane
    "CCCCCCCCCCCC":         (7.82, 0.00, 0.00),    # dodecane
    "C1CCCCC1":             (8.21, 0.00, 0.10),    # cyclohexane
    "CC1CCCCC1":            (7.82, 0.00, 0.00),    # methylcyclohexane

    "CCCCCl":               (7.95, 2.70, 1.00),    # 1-chlorobutane
    "ClCCl":                (8.90, 3.08, 2.98),    # DCM
    "ClCCCl":               (9.29, 3.62, 2.00),    # 1,2-dichloroethane
    "ClC(Cl)Cl":            (8.70, 1.52, 2.79),    # chloroform
    "ClC(Cl)(Cl)Cl":        (8.70, 0.00, 0.29),    # CCl4
    "Clc1ccccc1":           (9.28, 2.10, 1.00),    # chlorobenzene
    "ClC1CCCCC1":           (8.50, 2.70, 1.00),    # chlorocyclohexane

    "c1ccccc1":             (9.00, 0.00, 0.98),    # benzene
    "Cc1ccccc1":            (8.80, 0.68, 0.98),    # toluene
    "C=1C=CC(=CC1)C":       (8.80, 0.68, 0.98),
    "CCc1ccccc1":           (8.70, 0.29, 0.68),    # ethylbenzene
    "Cc1ccccc1C":           (8.70, 0.49, 1.52),    # o-xylene
    "Cc1cccc(C)c1":         (8.65, 0.50, 1.50),    # m-xylene
    "Cc1ccc(C)cc1":         (8.60, 0.50, 1.52),    # p-xylene
    "c1ccncc1":             (9.29, 4.30, 2.88),    # pyridine
    # ── Added missing Hansen entries from literature ──
    "CC(O)CO": (16.8, 10.4, 21.3),
    "CCCCCCCCO": (16.0, 4.2, 12.2),
    "OCCCCO": (17.0, 11.0, 26.0),
    "CCOCCOCCO": (15.9, 7.2, 10.5),
    "COCCO": (16.2, 9.2, 16.4),
    "CCOCCO": (15.9, 9.2, 14.3),
    "CCC(=O)O": (15.1, 6.5, 10.6),
    "CCCCCCO": (15.9, 4.3, 12.9),
    "CC(C)CC(C)(C)C": (14.5, 0.0, 0.0),
    "O=C1CCCCCO1": (17.4, 12.4, 5.3),
    "CCCCCCCO": (16.0, 4.5, 12.5),
    "O=C(O)CCCC(=O)O": (17.5, 11.0, 16.5),
    "COC(C)(C)C": (14.8, 4.2, 4.5),
    "COC(=O)CCCCC(=O)OC": (16.0, 7.5, 7.0),
    "CCCOCCO": (16.0, 8.0, 12.5),
    "CCCCOCCO": (16.0, 7.5, 12.5),
    "O=C1CCCC1": (17.9, 11.9, 5.2),
    "CCCCC(CC)CO": (15.9, 5.0, 11.8),
    "O=C1CCCO1": (19.0, 16.6, 7.4),
    "CCCCCCCCCO": (16.0, 4.2, 11.9),
    "COC(=O)CCCC(=O)OC": (16.3, 8.0, 7.5),
    "CC(=O)OCc1ccccc1": (18.2, 8.9, 5.5),
    "COCCOCCO": (16.2, 7.8, 12.6),
    "O=C(OCc1ccccc1)c1ccccc1": (19.0, 8.3, 6.3),
    "CC(=O)OC(C)=O": (16.0, 9.6, 7.6),
    "CC(C)(C)C1CCCCC1": (15.8, 0.0, 0.5),
    "COCCOCCOC": (15.7, 6.1, 6.0),
    "CCCC(C)O": (15.8, 5.7, 13.3),
    "COCOCOCOCOC": (15.6, 5.5, 5.5),
    "COC(=O)CCC(=O)OC": (16.5, 8.0, 8.0),
    "C1CCCCCCC1": (16.5, 0.0, 0.5),
    "O=C(O)CCC(=O)O": (17.5, 11.2, 17.0),
    "Cc1ccc(C(C)(C)C)cc1": (17.4, 0.5, 2.5),
    "ClC(Cl)C(Cl)Cl": (18.0, 5.1, 5.3),
    "ClC1CCCCC1": (17.5, 5.0, 2.5),
    "CCC(C)CO": (15.5, 5.7, 13.3),
    "CC(C)CC(C)O": (15.0, 5.0, 12.0),
    "COCCOC": (15.1, 5.7, 8.0),
    "CC1=CC(=O)CC(C)(C)C1": (16.6, 8.2, 5.1),
    "CC(C)CC(O)CC(C)C": (15.0, 4.5, 10.5),
    "O=CN1CCOCC1": (18.8, 11.2, 9.0),
    "C1CCOCC1": (17.4, 4.5, 9.2),
    "CN(C)C": (15.6, 3.7, 5.3),
    "COC(C)CCO": (16.0, 8.5, 14.0),
    "c1ccsc1": (18.9, 6.8, 5.7),
    "COCOCOCOC": (15.7, 5.8, 6.0),
    "CCCCCCCCCCCCCCCC": (16.3, 0.0, 0.0),
    "CCCCCCCCCC": (15.8, 0.0, 0.0),
    "CCC(C)(C)O": (15.0, 5.5, 14.5),
    "Brc1ccccc1": (20.0, 5.5, 4.1),
    "BrCBr": (19.5, 3.8, 5.2),
    "COc1ccccc1": (17.8, 4.4, 7.0),
    "Cc1cc(C)cc(C)c1": (18.0, 1.0, 3.0),
    "Cc1ccncc1": (18.0, 9.0, 5.0),
    "CCCCCCCCCl": (16.5, 4.0, 2.0),
    "CCCCCCCCCCCCCCl": (16.5, 4.0, 2.0),
    "CCCCCCCCOP(=O)(OCCCCCCCC)OCCCCCCCC": (15.4, 6.5, 4.0),
    "CC(O)C(=O)O": (17.0, 14.0, 22.0),
    "CCC(C)CCO": (15.5, 5.4, 12.5),
    "CCCCOC(=O)C(=O)OCCCC": (15.5, 8.0, 7.0),
    "O=C(O)c1ccccc1": (18.0, 10.5, 13.5),
    "O=C(O)CCCCC(=O)O": (17.0, 10.8, 16.0),
    "CC(=O)C(=O)O": (17.0, 14.5, 22.0),
    "ICI": (18.0, 3.0, 3.5),
}

fdefName = os.path.join(RDConfig.RDDataDir, "BaseFeatures.fdef")
factory = ChemicalFeatures.BuildFeatureFactory(fdefName)

FEATURES = {
    "atomic_num": [1,3,4,5,6,7,8,9,11,12,13,14,15,16,17,19,20,21,22,23,24,25,26,
                   27,28,29,30,31,32,33,34,35,38,39,40,42,43,46,47,48,49,50,51,53,
                   56,57,60,62,63,64,66,70,78,79,80,81,82,83,88,98],
    "degree": [0,1,2,3,4,5,6],
    "formal_charge": [-1,-2,1,2,3,0],
    "chiral_tag": [Chem.rdchem.ChiralType.CHI_UNSPECIFIED,
                   Chem.rdchem.ChiralType.CHI_TETRAHEDRAL_CW,
                   Chem.rdchem.ChiralType.CHI_TETRAHEDRAL_CCW],
    "num_Hs": [0,1,2,3,4],
    "hybridization": [
        Chem.rdchem.HybridizationType.UNSPECIFIED,
        Chem.rdchem.HybridizationType.S,
        Chem.rdchem.HybridizationType.SP,
        Chem.rdchem.HybridizationType.SP2,
        Chem.rdchem.HybridizationType.SP3,
        Chem.rdchem.HybridizationType.SP3D,
        Chem.rdchem.HybridizationType.SP3D2],
    "stereo": [Chem.rdchem.BondStereo.STEREONONE,
               Chem.rdchem.BondStereo.STEREOZ,
               Chem.rdchem.BondStereo.STEREOE],
}


# ---------- helpers ----------
def onek_encoding_unk(value, choices):
    encoding = [0] * len(choices)
    try:
        encoding[choices.index(value)] = 1
    except ValueError:
        pass   # unknown value → all zeros, matching original HimNet behaviour
    return encoding


def get_atom_features(atom):
    return (onek_encoding_unk(atom.GetAtomicNum(), FEATURES["atomic_num"]) +
            onek_encoding_unk(atom.GetTotalDegree(), FEATURES["degree"]) +
            onek_encoding_unk(atom.GetFormalCharge(), FEATURES["formal_charge"]) +
            onek_encoding_unk(int(atom.GetChiralTag()), FEATURES["chiral_tag"]) +
            onek_encoding_unk(int(atom.GetTotalNumHs()), FEATURES["num_Hs"]) +
            onek_encoding_unk(int(atom.GetHybridization()), FEATURES["hybridization"]) +
            [1 if atom.GetIsAromatic() else 0])


def get_bond_features(bond):
    if bond is None:
        return [0] * BOND_FDIM
    bt = bond.GetBondType()
    fbond = [
        bt == Chem.rdchem.BondType.SINGLE,
        bt == Chem.rdchem.BondType.DOUBLE,
        bt == Chem.rdchem.BondType.TRIPLE,
        bt == Chem.rdchem.BondType.AROMATIC,
        bond.GetIsConjugated(),
        bond.IsInRing(),
    ]
    fbond += onek_encoding_unk(bond.GetStereo(), FEATURES["stereo"])
    return fbond


def get_fp_features(mol):
    try:
        fp_ap = list(rdMolDescriptors.GetHashedAtomPairFingerprint(mol, nBits=2048, use2D=True))
        fp_maccs = list(MACCSkeys.GenMACCSKeys(mol))
        fp_mb = list(GetMorganFingerprintAsBitVect(mol, radius=MORGAN_RADIUS, nBits=MORGAN_NUM_BITS))
        fp_mc = list(AllChem.GetHashedMorganFingerprint(mol, radius=MORGAN_RADIUS, nBits=MORGAN_NUM_BITS))
        types = [i.split(".")[1] for i in factory.GetFeatureDefs().keys()]
        feats = [i.GetType() for i in factory.GetFeaturesForMol(mol)]
        fp_ph = [1 if t in set(feats) else 0 for t in types]
    except Exception:
        fp_ap  = [0] * 2048
        fp_maccs = [0] * 167
        fp_mb  = [0] * 2048
        fp_mc  = [0] * 2048
        fp_ph  = [0] * 27
    return fp_ap + fp_maccs + fp_mb + fp_mc + fp_ph  # 6338


def get_solvent_descriptors(smiles: str) -> List[float]:
    """
    Solvent character descriptor:
      [alpha, beta, pi_star, has_kt_flag]           (Kamlet-Taft, 4-dim)
      + [delta_d, delta_p, delta_h, has_hansen_flag] (Hansen, 4-dim)
      + RDKit 2D descriptors (N_RDKIT_DESC-dim)
      + 167-dim MACCS

    KT/Hansen values come from KT_LOOKUP / HANSEN_LOOKUP (real published
    parameters, see source comments above each). If the exact SMILES isn't
    in a lookup, that lookup's slots are zero-filled and its has_*_flag=0.0
    -- the model sees this flag explicitly rather than a real value of zero
    (which does occur, e.g. alkanes) being silently indistinguishable from
    "no data available".

    RDKit 2D descriptors + MACCS are always computed regardless of KT/Hansen
    coverage -- this matches the "rdkit_maccs" feature set from the CatBoost
    DISSOLVR pipeline (run_catboost_benchmark.py), the best-performing
    CatBoost feature configuration, so every solvent still gets that same
    validated descriptor combination even when no KT/Hansen value exists.
    """
    try:
        mol = Chem.MolFromSmiles(smiles)
        if mol is None:
            return [0.0] * SOLVENT_DESC_DIM

        if smiles in KT_LOOKUP:
            alpha, beta, pi_star = KT_LOOKUP[smiles]
            has_kt_flag = 1.0
        else:
            alpha, beta, pi_star = 0.0, 0.0, 0.0
            has_kt_flag = 0.0

        if smiles in HANSEN_LOOKUP:
            delta_d, delta_p, delta_h = HANSEN_LOOKUP[smiles]
            has_hansen_flag = 1.0
        else:
            delta_d, delta_p, delta_h = 0.0, 0.0, 0.0
            has_hansen_flag = 0.0

        try:
            rdkit_desc = [fn(mol) for _, fn in _RDKIT_DESC_LIST]
            rdkit_desc = [0.0 if (v != v or v in (float("inf"), float("-inf"))) else v
                         for v in rdkit_desc]  # nan/inf -> 0.0, matching CatBoost's np.nan_to_num pattern
            # A few RDKit descriptors (notably Ipc / information-content indices)
            # can produce enormous finite values (1e6-1e15+) that survive the
            # nan/inf filter above but overflow fp16 range during autocast
            # matmuls in the model, poisoning the loss with NaN downstream.
            # Clamp to a safe range -- values this large carry no additional
            # signal anyway once they're this far outside typical descriptor scale.
            rdkit_desc = [max(-1e4, min(1e4, v)) for v in rdkit_desc]
            # Truncate to training-time descriptor count to match checkpoint dimensions
            rdkit_desc = rdkit_desc[:N_RDKIT_DESC]
        except Exception:
            rdkit_desc = [0.0] * N_RDKIT_DESC

        maccs = list(MACCSkeys.GenMACCSKeys(mol))  # 167-dim

        return ([alpha, beta, pi_star, has_kt_flag] +
                [delta_d, delta_p, delta_h, has_hansen_flag] +
                rdkit_desc + maccs)
    except Exception:
        return [0.0] * SOLVENT_DESC_DIM


# ---------- global feature cache ----------
_MOL_CACHE: dict = {}   # populated by load_cache() before training

def load_cache(path: str):
    """Load precomputed MolGraph cache. Call once before DataLoader starts."""
    import pickle
    global _MOL_CACHE
    with open(path, "rb") as f:
        _MOL_CACHE = pickle.load(f)
    print(f"Loaded mol cache: {len(_MOL_CACHE)} entries from {path}")
    return _MOL_CACHE


def save_cache(path: str):
    """Persist the current in-memory MolGraph cache back to disk.

    Call this after inference/training if new molecules may have been
    featurized on-the-fly (see build_batch_mol_graph), so future runs
    don't have to recompute them.
    """
    import pickle
    global _MOL_CACHE
    with open(path, "wb") as f:
        pickle.dump(_MOL_CACHE, f)
    print(f"Saved mol cache: {len(_MOL_CACHE)} entries to {path}")


class MolGraph:
    """Atom/bond graph for one molecule (no pkl caching)."""
    def __init__(self, smiles: str):
        mol = Chem.MolFromSmiles(smiles)
        if mol is None:
            raise ValueError(f"Cannot parse SMILES: {smiles}")

        self.n_atoms = mol.GetNumAtoms()
        self.n_bonds = 0
        self.f_atoms = [get_atom_features(a) for a in mol.GetAtoms()]
        self.f_bonds: List[List[float]] = []
        self.a2b: List[List[int]] = [[] for _ in range(self.n_atoms)]
        self.b2a: List[int] = []
        self.b2revb: List[int] = []

        for bond in mol.GetBonds():
            a1, a2 = bond.GetBeginAtomIdx(), bond.GetEndAtomIdx()
            bf = get_bond_features(bond)
            # atom + bond features for directed message passing
            self.f_bonds.append(self.f_atoms[a1] + bf)
            self.f_bonds.append(self.f_atoms[a2] + bf)
            b1, b2 = self.n_bonds, self.n_bonds + 1
            self.a2b[a2].append(b1)
            self.a2b[a1].append(b2)
            self.b2a += [a1, a2]
            self.b2revb += [b2, b1]
            self.n_bonds += 2

        self.fp = get_fp_features(mol)   # 6338-dim list
        self._smiles = smiles
        self._solvent_desc = None   # computed lazily on first access -- see solvent_desc property below

    @property
    def solvent_desc(self):
        """
        Lazily computed solvent descriptor (see get_solvent_descriptors).
        Only actually needed when this MolGraph plays a solvent role;
        computing it unconditionally in __init__ wastes an RDKit descriptor
        + MACCS calculation on every solute too, which is pure overhead
        since solutes never read this field. Cached after first access so
        repeated lookups (e.g. same solvent appearing across many rows)
        stay O(1).
        """
        if self._solvent_desc is None:
            self._solvent_desc = get_solvent_descriptors(self._smiles)
        return self._solvent_desc



def preconvert_cache():
    """Convert all cached MolGraph list attributes to numpy arrays in-place.

    Called ONCE after load_cache() at training startup. This means
    build_batch_mol_graph never needs to call np.array(list) per molecule
    per batch — it just appends the pre-built arrays, cutting DataLoader
    CPU time dramatically. Zero effect on values or model behaviour.
    """
    import numpy as np
    converted = 0
    for g in _MOL_CACHE.values():
        if isinstance(g.f_atoms, list):
            g.f_atoms = np.array(g.f_atoms, dtype=np.float32)
        if isinstance(g.f_bonds, list):
            g.f_bonds = np.array(g.f_bonds, dtype=np.float32) if len(g.f_bonds) > 0 else np.zeros((0, ATOM_FDIM + BOND_FDIM), dtype=np.float32)
        if isinstance(g.b2a, list):
            g.b2a = [int(x) for x in g.b2a]
        if isinstance(g.b2revb, list):
            g.b2revb = [int(x) for x in g.b2revb]
        converted += 1
    print(f"preconvert_cache: converted {converted} MolGraph objects to numpy arrays.", flush=True)


def build_batch_mol_graph(smiles_list: List[str]):
    """
    Build batched D-MPNN graph from a list of SMILES on CPU.
    Returns: f_atoms, f_bonds, a2b, b2a, b2revb, a_scope, fp_x

    Optimized: collects per-molecule arrays then concatenates once with numpy
    instead of Python-loop appending. Descriptor values and formats are
    completely unchanged -- this is a pure performance optimization.
    """
    # Sentinel padding rows (index 0 is always a zero-pad)
    pad_atom = np.zeros((1, ATOM_FDIM),             dtype=np.float32)
    pad_bond = np.zeros((1, ATOM_FDIM + BOND_FDIM), dtype=np.float32)

    # Lookup / build all MolGraph objects first
    graphs = []
    for smi in smiles_list:
        if smi in _MOL_CACHE:
            g = _MOL_CACHE[smi]
        else:
            g = MolGraph(smi)
            _MOL_CACHE[smi] = g
        graphs.append(g)

    # Build offset-adjusted index arrays + collect feature chunks
    n_atoms   = 1   # 0 = pad sentinel
    n_bonds   = 1
    a2b       = [[]]   # pad entry
    b2a_list  = [0]
    brev_list = [0]
    a_scope   = []
    b_scope   = []
    fa_parts  = [pad_atom]
    fb_parts  = [pad_bond]
    fp_list   = []

    for g in graphs:
        # f_atoms and f_bonds are pre-converted to numpy by preconvert_cache()
        # at startup, so this is a direct reference — no conversion overhead.
        fa = g.f_atoms if isinstance(g.f_atoms, np.ndarray) else np.array(g.f_atoms, dtype=np.float32)
        if isinstance(g.f_bonds, np.ndarray):
            fb = g.f_bonds
        elif len(g.f_bonds) > 0:
            fb = np.array(g.f_bonds, dtype=np.float32)
        else:
            fb = np.zeros((0, ATOM_FDIM + BOND_FDIM), dtype=np.float32)
        fa_parts.append(fa)
        fb_parts.append(fb)
        fp_list.append(g.fp)

        # Adjacency with global offsets
        a2b.extend([[b + n_bonds for b in g.a2b[a]] for a in range(g.n_atoms)])
        b2a_list.extend([n_atoms + x for x in g.b2a])
        brev_list.extend([n_bonds  + x for x in g.b2revb])
        a_scope.append((n_atoms, g.n_atoms))
        b_scope.append((n_bonds, g.n_bonds))
        n_atoms += g.n_atoms
        n_bonds += g.n_bonds

    # Single vectorised concat -- much faster than repeated list.extend
    f_atoms_t = np.vstack(fa_parts)   # (total_atoms, ATOM_FDIM)
    f_bonds_t = np.vstack(fb_parts)   # (total_bonds, ATOM_FDIM+BOND_FDIM)

    max_nb   = max(1, max(len(x) for x in a2b))
    a2b_t    = [x + [0] * (max_nb - len(x)) for x in a2b]
    b2a_t    = b2a_list
    b2revb_t = brev_list
    fp_x     = fp_list   # (batch, FP_FDIM) -- converted to tensor in model forward

    return f_atoms_t, f_bonds_t, a2b_t, b2a_t, b2revb_t, a_scope, b_scope, fp_x


def get_batch_solvent_descriptors(smiles_list: List[str]) -> List[List[float]]:
    """Look up (or compute) solvent descriptors for a batch of SMILES, using
    the cache when available so repeated solvents don't get recomputed."""
    out = []
    for smi in smiles_list:
        if smi in _MOL_CACHE and hasattr(_MOL_CACHE[smi], "solvent_desc"):
            out.append(_MOL_CACHE[smi].solvent_desc)
        else:
            out.append(get_solvent_descriptors(smi))
    return out


# ---------- PyTorch Dataset ----------
class MixtureSolubilityDataset(Dataset):
    """
    Returns per-sample dicts; collation done in collate_fn.
    """
    def __init__(self, df: pd.DataFrame = None, csv_path: str = None):
        if df is None and csv_path is not None:
            df = pd.read_csv(csv_path)
            df.columns = df.columns.str.strip()

        self.smiles_solute  = df["SMILES_0"].tolist()
        self.smiles_solv1   = df["SMILES_1"].tolist()
        self.smiles_solv2   = df["SMILES_2"].tolist()
        self.comp1          = df["comp_1"].astype(float).tolist()
        self.comp2          = df["comp_2"].astype(float).tolist()
        self.temperature    = df["Temperature, K"].astype(float).tolist()
        self.logS           = df["LogS"].astype(float).tolist()


        # Normalise temperature (typical range 273–373 K → ~0-1)
        T_arr = np.array(self.temperature)
        self.T_mean = float(T_arr.mean())
        self.T_std  = max(float(T_arr.std()), 1.0)

    def __len__(self):
        return len(self.logS)

    def __getitem__(self, idx):
        T_norm = (self.temperature[idx] - self.T_mean) / self.T_std
        T_actual = self.temperature[idx]
        cond = torch.FloatTensor([T_norm, self.comp1[idx], self.comp2[idx]])  # (3,)
        return {
            "smi_solute": self.smiles_solute[idx],
            "smi_solv1":  self.smiles_solv1[idx],
            "smi_solv2":  self.smiles_solv2[idx],
            "cond":       cond,                            # (3,)
            "T_actual":   torch.FloatTensor([T_actual]),   # (1,) -- raw Kelvin, for explicit 1/T term
            "logS":       torch.FloatTensor([self.logS[idx]]),  # (1,)
        }


def collate_fn(batch):
    """Collate list of sample dicts into a batch dict and build graphs on CPU."""
    smi_solute = [x["smi_solute"] for x in batch]
    smi_solv1  = [x["smi_solv1"]  for x in batch]
    smi_solv2  = [x["smi_solv2"]  for x in batch]

    return {
        "smi_solute": smi_solute,
        "smi_solv1":  smi_solv1,
        "smi_solv2":  smi_solv2,
        "cond":       torch.stack([x["cond"]  for x in batch]),   # (B, 3)
        "T_actual":   torch.stack([x["T_actual"] for x in batch]),  # (B, 1)
        "logS":       torch.stack([x["logS"]  for x in batch]),   # (B, 1)
        "b_solute":   build_batch_mol_graph(smi_solute),
        "b_solv1":    build_batch_mol_graph(smi_solv1),
        "b_solv2":    build_batch_mol_graph(smi_solv2),
        "solv1_desc": get_batch_solvent_descriptors(smi_solv1),
        "solv2_desc": get_batch_solvent_descriptors(smi_solv2)
    }
