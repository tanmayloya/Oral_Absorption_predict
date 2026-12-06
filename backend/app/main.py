from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal
import sys
import json

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from backend.app.hia_inference import HIAInference
from backend.app.hia_explainability import HIAExplainability


# ---------------------------------------------------------
# Paths
# ---------------------------------------------------------

BACKEND_DIR = Path(__file__).resolve().parents[1]

ARTIFACT_DIR = (
    BACKEND_DIR /
    "model_artifacts" /
    "HIA" /
    "AbsorbiQ_HIA_Deployment"
)
HIA_GLOBAL_EXPLANATION_PATH = (
    ARTIFACT_DIR /
    "explainability" /
    "hia_global_explanation.json"
)

HOB50_DIR = (
    BACKEND_DIR /
    "model_artifacts" /
    "HOB50" /
    "HOB50_Deployment"
)

# Import the exact teammate-provided HOB50 deployment
sys.path.insert(0, str(HOB50_DIR))

from inference import HOB50Predictor

# ---------------------------------------------------------
# Request schema matching the React frontend
# ---------------------------------------------------------

class PredictionRequest(BaseModel):

    original_smiles: str
    canonical_smiles: str
    selected_tasks: list[Literal["HIA", "HOB50"]]
    descriptors: dict[str, float] = Field(default_factory=dict)


# ---------------------------------------------------------
# Load model once during application startup
# ---------------------------------------------------------

@asynccontextmanager
async def lifespan(app: FastAPI):

    app.state.hia_model = HIAInference(ARTIFACT_DIR)
    print("HIA model ready!")

    app.state.hia_explainability = HIAExplainability(
        app.state.hia_model,
        ARTIFACT_DIR
    )
    print("HIA local explainability ready!")

    with open(HIA_GLOBAL_EXPLANATION_PATH, "r", encoding="utf-8") as f:
        app.state.hia_global_explanation = json.load(f)

    print("HIA global explanation loaded!")

    app.state.hob50_model = HOB50Predictor(
        bundle_dir=HOB50_DIR,
        track="random",
        threshold=0.45
    )
    print("HOB40 model ready!")

    yield

    app.state.hia_model = None
    app.state.hia_explainability = None
    app.state.hob50_model = None
    print("AbsorbiQ backend stopped.")


# ---------------------------------------------------------
# FastAPI application
# ---------------------------------------------------------

app = FastAPI(
    title="AbsorbiQ Prediction API",
    description="Molecular absorption prediction using AbsorbiQ",
    version="1.0.0",
    lifespan=lifespan
)


# ---------------------------------------------------------
# CORS for local React development
# ---------------------------------------------------------

app.add_middleware(
    CORSMiddleware,

    # Stable local development addresses
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8080",
        "http://127.0.0.1:8080",
        "http://localhost:3000",
        "http://127.0.0.1:3000"
    ],

    # Automatically accept changing local Wi-Fi IP addresses
    allow_origin_regex=r"^http://192\.168\.\d{1,3}\.\d{1,3}:8080$",

    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)

# ---------------------------------------------------------
# Health endpoint
# ---------------------------------------------------------

@app.get("/health")
def health(request: Request):

    return {
        "status": "healthy",
        "model_version": "AbsorbiQ-HIA-v1",
        "hia_loaded": request.app.state.hia_model is not None
    }


# ---------------------------------------------------------
# Prediction endpoint
# ---------------------------------------------------------

@app.post("/predict")
def predict(payload: PredictionRequest, request: Request):

    if not payload.selected_tasks:
        raise HTTPException(
            status_code=400,
            detail="At least one prediction task must be selected."
        )

    results = {}

    # ---------------------------------------------------------
    # HIA prediction
    # ---------------------------------------------------------

    if "HIA" in payload.selected_tasks:

        model = request.app.state.hia_model
        explainability = request.app.state.hia_explainability

        if model is None:
            raise HTTPException(
                status_code=503,
                detail="HIA model is not loaded."
            )

        if explainability is None:
            raise HTTPException(
                status_code=503,
                detail="HIA local explainability is not loaded."
            )

        try:

            result = model.predict(payload.original_smiles)

            # Generate validated local SHAP explanation
            local_explanation = explainability.explain(
                payload.original_smiles
            )
            if "top_features" in local_explanation:
                local_explanation["features"] = local_explanation.pop("top_features")

            results["HIA"] = {
                "label": result["label"],
                "probability": result["probability"],
                "confidence": result["confidence"],
                "explanation": (
                    f"AbsorbiQ predicts {result['label']} "
                    f"with a positive-class probability of "
                    f"{result['probability']:.4f}, "
                    f"using a decision threshold of "
                    f"{result['threshold']:.3f}."
                ),
                "local_explanation": local_explanation,
                "global_explanation": request.app.state.hia_global_explanation
            }

        except ValueError as error:

            raise HTTPException(
                status_code=422,
                detail=str(error)
            ) from error

        except Exception as error:

            print("HIA prediction error:", repr(error))

            raise HTTPException(
                status_code=500,
                detail="An internal HIA prediction error occurred."
            ) from error
    # ---------------------------------------------------------
    # HOB50 prediction
    # ---------------------------------------------------------

    if "HOB50" in payload.selected_tasks:

        model = request.app.state.hob50_model

        if model is None:
            raise HTTPException(
                status_code=503,
                detail="HOB50 model is not loaded."
            )

        try:

            result = model.predict_smiles(payload.original_smiles)

            results["HOB50"] = {
                "label": result["predicted_label"],
                "probability": result["hob50_probability"],
                "confidence": abs(
                    result["hob50_probability"] - 0.5
                ) * 2,
                "explanation": (
                    f"AbsorbiQ predicts {result['predicted_label']} "
                    f"with a HOB50 probability of "
                    f"{result['hob50_probability']:.4f}, "
                    f"using a decision threshold of "
                    f"{result['threshold']:.3f}."
                )
            }

        except ValueError as error:

            raise HTTPException(
                status_code=422,
                detail=str(error)
            ) from error

        except Exception as error:

            print("HOB50 prediction error:", repr(error))

            raise HTTPException(
                status_code=500,
                detail="An internal HOB50 prediction error occurred."
            ) from error

    # ---------------------------------------------------------
    # Validate that at least one supported task was selected
    # ---------------------------------------------------------

    if not results:
        raise HTTPException(
            status_code=400,
            detail="No supported prediction task selected."
        )

    # ---------------------------------------------------------
    # Combined response
    # ---------------------------------------------------------

    return {
        "model_version": "AbsorbiQ-v1",
        "results": results
    }
