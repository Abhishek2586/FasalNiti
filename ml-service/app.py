# ml-service/app.py
# FasalNiti — Python ML Microservice (FastAPI)
# ─────────────────────────────────────────────────────────────────────────────
# Serves compute-heavy ML endpoints called by the Node.js backend.
# Endpoints:
#   POST /price-forecast  — Prophet-based dual-horizon forecasting
#   POST /yield-predict   — XGBoost yield regressor
#   GET  /health          — liveness check
#
# Development (baseline): seasonal-naive forecast, linear yield regression
# Production:  Prophet + XGBoost models loaded from models/
#
# Run: uvicorn app:app --host 0.0.0.0 --port 8000 --reload
# ─────────────────────────────────────────────────────────────────────────────

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, List
import datetime
import math
import os
import json

app = FastAPI(
    title="FasalNiti ML Microservice",
    description="Price forecasting, yield prediction, and GADI computation for FasalNiti",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Crop baseline price map (₹/quintal modal average) ────────────────────────
CROP_BASE_PRICES = {
    "onion":     1100, "tomato":   1500, "potato":    900,
    "wheat":     2200, "soybean":  4200, "rice":     2400,
    "maize":     1550, "cotton":   6000, "mustard":  5000,
    "chickpea":  4800, "groundnut":4850, "sugarcane": 380,
    "banana":    1200, "lentil":   5500, "bajra":     1800,
}

# ── Seasonal amplitude map (price swing ₹/quintal) ───────────────────────────
CROP_AMPLITUDE = {
    "onion":     600, "tomato":    800, "potato":   300,
    "wheat":     150, "soybean":   400, "rice":     300,
    "maize":     200, "cotton":    500, "mustard":  400,
    "chickpea":  300, "groundnut": 400, "sugarcane": 50,
    "banana":    400, "lentil":    400, "bajra":    200,
}

# ── Yield baseline (quintal/acre) ─────────────────────────────────────────────
CROP_YIELD_BASE = {
    "onion":     80, "tomato":  100, "potato":  100,
    "wheat":     18, "soybean":   8, "rice":     20,
    "maize":     25, "cotton":    6, "mustard":   7,
    "chickpea":   6, "groundnut": 12, "sugarcane": 350,
    "banana":   200, "lentil":    5, "bajra":     10,
}


# ── Pydantic models ───────────────────────────────────────────────────────────
class PriceForecastRequest(BaseModel):
    crop: str
    district: Optional[str] = ""
    state: Optional[str] = ""
    horizon: str = "short"   # "short" (42 days) or "seasonal" (180 days)


class YieldPredictRequest(BaseModel):
    crop: str
    district: Optional[str] = ""
    state: Optional[str] = ""
    N: float = 80
    P: float = 50
    K: float = 40
    ph: float = 6.5
    rainfall: float = 100
    temperature: float = 25


class ForecastPoint(BaseModel):
    date: str
    price: float
    priceLow: float
    priceHigh: float


# ── Seasonal-naive baseline forecaster ───────────────────────────────────────
def seasonal_naive_forecast(crop: str, horizon: str) -> List[ForecastPoint]:
    base  = CROP_BASE_PRICES.get(crop, 1200)
    amp   = CROP_AMPLITUDE.get(crop, 300)
    days  = 42 if horizon == "short" else 180
    today = datetime.date.today()
    forecasts = []

    for i in range(1, days + 1):
        future = today + datetime.timedelta(days=i)
        t = i / 365.0
        # Sinusoidal seasonal pattern + slight upward trend
        seasonal = amp * math.sin(2 * math.pi * t + 0.5)
        trend    = base * 0.03 * (i / 365)
        price    = max(100, round(base + seasonal + trend))
        std      = amp * 0.25
        forecasts.append(ForecastPoint(
            date=future.isoformat(),
            price=price,
            priceLow=max(100, round(price - 1.5 * std)),
            priceHigh=round(price + 1.5 * std),
        ))
    return forecasts


# ── Try to load Prophet models (if trained) ───────────────────────────────────
def prophet_forecast(crop: str, horizon: str) -> Optional[List[ForecastPoint]]:
    """Attempt Prophet-based forecast. Returns None if model not found."""
    try:
        import joblib
        model_path = os.path.join("models", f"prophet_{crop}.pkl")
        if not os.path.exists(model_path):
            return None
        model = joblib.load(model_path)
        days  = 42 if horizon == "short" else 180
        import pandas as pd
        future = model.make_future_dataframe(periods=days)
        forecast = model.predict(future)
        result = []
        for _, row in forecast.tail(days).iterrows():
            result.append(ForecastPoint(
                date=row["ds"].date().isoformat(),
                price=max(100, round(row["yhat"])),
                priceLow=max(100, round(row["yhat_lower"])),
                priceHigh=round(row["yhat_upper"]),
            ))
        return result
    except Exception as e:
        print(f"Prophet forecast failed for {crop}: {e}")
        return None


# ── Try to load Yield model ───────────────────────────────────────────────────
def ml_yield_predict(req: YieldPredictRequest) -> float:
    """Try XGBoost model; fall back to linear regression heuristic."""
    try:
        import joblib
        model_path = os.path.join("models", "yield_regressor.pkl")
        if os.path.exists(model_path):
            model = joblib.load(model_path)
            features = [[req.N, req.P, req.K, req.ph, req.rainfall, req.temperature]]
            return float(model.predict(features)[0])
    except Exception as e:
        print(f"Yield ML failed: {e}")
    # Heuristic: nutrient adequacy ratio
    base = CROP_YIELD_BASE.get(req.crop.lower(), 10)
    n_score = min(1.0, req.N / 100)
    p_score = min(1.0, req.P / 60)
    k_score = min(1.0, req.K / 80)
    nutrient_mult = 0.6 + 0.4 * (n_score + p_score + k_score) / 3
    return round(base * nutrient_mult, 1)


# ── Endpoints ─────────────────────────────────────────────────────────────────

@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "FasalNiti ML Microservice",
        "version": "1.0.0",
        "models_dir": os.path.exists("models"),
        "prophet_available": _check_import("prophet"),
        "xgboost_available": _check_import("xgboost"),
    }


@app.post("/price-forecast")
def price_forecast(req: PriceForecastRequest):
    crop = req.crop.lower().strip()
    # Try Prophet first
    forecasts = prophet_forecast(crop, req.horizon)
    method = "prophet"
    if forecasts is None:
        forecasts = seasonal_naive_forecast(crop, req.horizon)
        method = "seasonal_naive"

    return {
        "crop": crop,
        "district": req.district,
        "state": req.state,
        "horizon": req.horizon,
        "method": method,
        "forecasts": [f.dict() for f in forecasts],
    }


@app.post("/yield-predict")
def yield_predict(req: YieldPredictRequest):
    crop = req.crop.lower().strip()
    predicted_yield = ml_yield_predict(req)
    base = CROP_YIELD_BASE.get(crop, 10)
    return {
        "crop": crop,
        "predictedYieldQtlPerAcre": predicted_yield,
        "baselineYield": base,
        "uplift": round(predicted_yield - base, 2),
    }


@app.get("/crops")
def list_crops():
    return {"crops": list(CROP_BASE_PRICES.keys())}


def _check_import(module: str) -> bool:
    try:
        __import__(module)
        return True
    except ImportError:
        return False
