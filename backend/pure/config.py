"""
Pure-solvent solubility prediction configuration.
"""

from pathlib import Path

CHECKPOINT_PATH = Path(__file__).parent / "experiments/solubility_20251203_140814/checkpoint_best.pt"

TARGET_MEAN = -0.9832843100207638
TARGET_STD = 1.2159083883491026

TEMP_MIN = 243.15  # K
TEMP_MAX = 425.77  # K

SOLVENT_REGISTRY = {
    "n-hexane (\u03b5 = 1.88)": "CCCCCC",
    "1,4-dioxane (\u03b5 = 2.25)": "C1COCCO1",
    "toluene (\u03b5 = 2.38)": "Cc1ccccc1",
    "n-butyl acetate (\u03b5 = 5.01)": "CCCCOC(=O)C",
    "ethyl acetate (\u03b5 = 6.02)": "CCOC(=O)C",
    "methyl acetate (\u03b5 = 6.68)": "COC(=O)C",
    "THF (\u03b5 = 7.58)": "C1CCOC1",
    "n-pentanol (\u03b5 = 13.9)": "CCCCCO",
    "sec-butanol (\u03b5 = 16.3)": "CCC(C)O",
    "n-butanol (\u03b5 = 17.5)": "CCCCO",
    "isobutanol (\u03b5 = 17.9)": "CC(C)CO",
    "isopropanol (\u03b5 = 17.9)": "CC(C)O",
    "2-butanone (\u03b5 = 18.5)": "CCC(=O)C",
    "n-propanol (\u03b5 = 20.1)": "CCCO",
    "acetone (\u03b5 = 20.7)": "CC(=O)C",
    "ethanol (\u03b5 = 24.5)": "CCO",
    "methanol (\u03b5 = 32.7)": "CO",
    "DMF (\u03b5 = 36.7)": "CN(C)C=O",
    "acetonitrile (\u03b5 = 37.5)": "CC#N",
    "water (\u03b5 = 78.4)": "O",
}
