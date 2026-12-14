"""FastAPI entrypoint (Vercel serverless) for the Sleep Disorder model.

Routes:
    GET  /api/health  -> {"status": "ok"}
    POST /api/predict -> {"prediction", "confidence", "probabilities"}

Feature engineering is shared with training via api/features.py
(pure Python + NumPy, no pandas at runtime), so inference transforms are
identical to ml/train.py and the pickle only contains standard
scikit-learn estimators.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import joblib
from fastapi import FastAPI, HTTPException, Request

from features import transform_features

MODEL_PATH = Path(__file__).resolve().parent / "model_pipeline.pkl"
model = joblib.load(MODEL_PATH)

app = FastAPI(title="SleepAI Prediction API")


def _model_classes(fitted) -> list[str]:
    if hasattr(fitted, "classes_"):
        return [str(c) for c in fitted.classes_]
    # Fallbacks for voting/stacking/pipeline wrappers.
    estimators = getattr(fitted, "estimators_", None)
    if estimators:
        return _model_classes(estimators[0])
    if hasattr(fitted, "named_steps"):
        return _model_classes(list(fitted.named_steps.values())[-1])
    raise RuntimeError("Could not determine model classes")


@app.get("/api/health")
@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/api/predict")
@app.post("/predict")
async def predict(request: Request):
    try:
        data = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="A JSON object body is required")
    if not isinstance(data, dict):
        raise HTTPException(status_code=400, detail="A JSON object body is required")

    try:
        features = transform_features([data])
    except (ValueError, TypeError, KeyError) as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    try:
        prediction = str(model.predict(features)[0])
        probabilities_raw = model.predict_proba(features)[0]
    except Exception as exc:  # pragma: no cover - defensive
        raise HTTPException(status_code=500, detail=f"Prediction failed: {exc}")

    classes = _model_classes(model)
    probabilities = {
        cls: round(float(prob) * 100, 2)
        for cls, prob in zip(classes, probabilities_raw)
    }
    return {
        "prediction": prediction,
        "confidence": round(float(max(probabilities_raw)) * 100, 2),
        "probabilities": probabilities,
    }
