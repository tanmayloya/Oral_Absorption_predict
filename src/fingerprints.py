
import numpy as np
from rdkit import Chem, DataStructs
from rdkit.Chem import rdFingerprintGenerator

from data import load_hia_splits


# Morgan fingerprints: ECFP4-style configuration
RADIUS = 2
FINGERPRINT_SIZE = 2048

FINGERPRINT_GENERATOR = (
    rdFingerprintGenerator.GetMorganGenerator(
        radius=RADIUS,
        fpSize=FINGERPRINT_SIZE,
    )
)


def smiles_to_fingerprint(smiles):
    """Convert one SMILES string into a 2048-bit Morgan fingerprint."""

    molecule = Chem.MolFromSmiles(smiles)

    if molecule is None:
        raise ValueError(f"Invalid SMILES string: {smiles}")

    fingerprint = FINGERPRINT_GENERATOR.GetFingerprint(molecule)

    # Convert RDKit's bit vector into a NumPy array.
    array = np.zeros(FINGERPRINT_SIZE, dtype=np.uint8)
    DataStructs.ConvertToNumpyArray(fingerprint, array)

    return array


def build_fingerprint_matrix(df):
    """Generate one fingerprint row for every molecule in a DataFrame."""

    fingerprints = [
        smiles_to_fingerprint(smiles)
        for smiles in df["canonical_smiles"]
    ]

    X = np.asarray(fingerprints, dtype=np.uint8)

    if X.shape != (len(df), FINGERPRINT_SIZE):
        raise ValueError(
            f"Unexpected fingerprint shape: {X.shape}"
        )

    return X


if __name__ == "__main__":
    splits = load_hia_splits(track="canonical")

    print("Experiment 1: Morgan fingerprints")
    print(f"Radius: {RADIUS}")
    print(f"Fingerprint size: {FINGERPRINT_SIZE} bits")

    for split_name, df in splits.items():
        X = build_fingerprint_matrix(df)
        y = df["label"].to_numpy(dtype=np.int64)

        print(
            f"{split_name:10} | "
            f"X shape: {X.shape} | "
            f"y shape: {y.shape}"
        )

    print("\nFingerprint generation successful!")
