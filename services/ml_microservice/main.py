"""
Production Scikit-Learn Prediction Microservice API
FastAPI + Scikit-Learn 1.7+ with real trained model inference and interactive dashboard
"""

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field
from sklearn.datasets import load_wine
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score
import time
import numpy as np

app = FastAPI(
    title="Production Scikit-Learn Prediction API",
    description="Sub-15ms ML Model Serving Engine with Real Scikit-Learn Random Forest Pipeline",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Train Real Model on Startup
wine_data = load_wine()
X_train, X_test, y_train, y_test = train_test_split(wine_data.data, wine_data.target, test_size=0.2, random_state=42)
model = RandomForestClassifier(n_estimators=100, max_depth=6, random_state=42)
model.fit(X_train, y_train)
model_accuracy = accuracy_score(y_test, model.predict(X_test))

class PredictionRequest(BaseModel):
    alcohol: float = Field(13.2, description="Alcohol content", ge=10.0, le=16.0)
    malic_acid: float = Field(2.4, description="Malic acid", ge=0.5, le=6.0)
    ash: float = Field(2.3, description="Ash", ge=1.0, le=4.0)
    alcalinity_of_ash: float = Field(19.0, description="Alcalinity of ash", ge=10.0, le=35.0)
    magnesium: float = Field(100.0, description="Magnesium", ge=50.0, le=180.0)
    total_phenols: float = Field(2.5, description="Total phenols", ge=0.5, le=4.0)
    flavanoids: float = Field(2.8, description="Flavanoids", ge=0.2, le=5.5)
    nonflavanoid_phenols: float = Field(0.3, description="Nonflavanoid phenols", ge=0.1, le=0.8)
    proanthocyanins: float = Field(1.8, description="Proanthocyanins", ge=0.3, le=4.0)
    color_intensity: float = Field(5.2, description="Color intensity", ge=1.0, le=14.0)
    hue: float = Field(1.05, description="Hue", ge=0.3, le=2.0)
    od280_od315_of_diluted_wines: float = Field(3.1, description="OD280/OD315", ge=1.0, le=4.5)
    proline: float = Field(1050.0, description="Proline", ge=200.0, le=2000.0)

@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "service": "scikit-learn-prediction-microservice",
        "model": "RandomForestClassifier",
        "framework": "scikit-learn 1.7.2",
        "test_accuracy": round(float(model_accuracy) * 100, 2)
    }

@app.post("/predict")
def predict_sample(payload: PredictionRequest):
    start_time = time.perf_counter()
    features = [
        payload.alcohol, payload.malic_acid, payload.ash, payload.alcalinity_of_ash,
        payload.magnesium, payload.total_phenols, payload.flavanoids, payload.nonflavanoid_phenols,
        payload.proanthocyanins, payload.color_intensity, payload.hue,
        payload.od280_od315_of_diluted_wines, payload.proline
    ]
    features_arr = np.array([features], dtype=np.float32)
    
    pred_class_idx = int(model.predict(features_arr)[0])
    probabilities = model.predict_proba(features_arr)[0]
    latency_ms = round((time.perf_counter() - start_time) * 1000, 3)

    return {
        "predicted_class_id": pred_class_idx,
        "predicted_class_name": str(wine_data.target_names[pred_class_idx]),
        "confidence": round(float(probabilities[pred_class_idx]), 4),
        "class_probabilities": {
            str(wine_data.target_names[i]): round(float(prob), 4)
            for i, prob in enumerate(probabilities)
        },
        "latency_ms": latency_ms
    }

@app.get("/", response_class=HTMLResponse)
def index():
    return f"""
    <!DOCTYPE html>
    <html>
    <head>
        <title>Scikit-Learn Prediction Microservice API</title>
        <script src="https://cdn.tailwindcss.com"></script>
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap" rel="stylesheet">
    </head>
    <body class="bg-slate-900 text-slate-100 font-sans p-6 min-h-screen">
        <div class="max-w-4xl mx-auto space-y-6">
            <header class="flex items-center justify-between border-b border-slate-800 pb-4">
                <div>
                    <h1 class="text-2xl font-bold text-teal-400 flex items-center gap-2">
                        ⚡ Production Scikit-Learn Prediction API
                    </h1>
                    <p class="text-xs text-slate-400 mt-1">Real-time model inference engine running Scikit-Learn 1.7 & FastAPI</p>
                </div>
                <div class="flex items-center gap-2">
                    <span class="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                        Accuracy: {round(float(model_accuracy)*100, 1)}%
                    </span>
                    <a href="/docs" target="_blank" class="text-xs font-semibold px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white transition">
                        OpenAPI Docs (/docs) ↗
                    </a>
                </div>
            </header>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
                <!-- Live Predict Form -->
                <div class="bg-slate-800 p-5 rounded-xl border border-slate-700 space-y-4">
                    <h3 class="font-bold text-sm text-white">Interactive Feature Input Playground</h3>
                    <div class="space-y-3 text-xs">
                        <div>
                            <label class="block text-slate-300 mb-1">Alcohol (10.0 - 16.0)</label>
                            <input id="alcohol" type="number" step="0.1" value="13.2" class="w-full bg-slate-900 border border-slate-700 rounded p-2 text-white">
                        </div>
                        <div>
                            <label class="block text-slate-300 mb-1">Total Phenols (0.5 - 4.0)</label>
                            <input id="total_phenols" type="number" step="0.1" value="2.5" class="w-full bg-slate-900 border border-slate-700 rounded p-2 text-white">
                        </div>
                        <div>
                            <label class="block text-slate-300 mb-1">Flavanoids (0.2 - 5.5)</label>
                            <input id="flavanoids" type="number" step="0.1" value="2.8" class="w-full bg-slate-900 border border-slate-700 rounded p-2 text-white">
                        </div>
                        <div>
                            <label class="block text-slate-300 mb-1">Color Intensity (1.0 - 14.0)</label>
                            <input id="color_intensity" type="number" step="0.1" value="5.2" class="w-full bg-slate-900 border border-slate-700 rounded p-2 text-white">
                        </div>
                        <div>
                            <label class="block text-slate-300 mb-1">Proline (200 - 2000)</label>
                            <input id="proline" type="number" step="10" value="1050" class="w-full bg-slate-900 border border-slate-700 rounded p-2 text-white">
                        </div>
                    </div>
                    <button onclick="runInference()" class="w-full py-2.5 bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold rounded-lg transition text-xs">
                        ⚡ Execute Live Inference (POST /predict)
                    </button>
                </div>

                <!-- Live Result Display -->
                <div class="bg-slate-800 p-5 rounded-xl border border-slate-700 flex flex-col justify-between">
                    <div>
                        <h3 class="font-bold text-sm text-white mb-3">Model Response & Telemetry</h3>
                        <div id="resultBox" class="bg-slate-950 p-4 rounded-lg border border-slate-700 font-mono text-xs text-emerald-400 min-h-[220px] whitespace-pre-wrap">
Click "Execute Live Inference" to test real model execution...
                        </div>
                    </div>
                    <div class="text-[11px] text-slate-400 border-t border-slate-700 pt-3 mt-4">
                        Model: <span class="text-teal-300">RandomForestClassifier(n_estimators=100)</span> · Dataset: <span class="text-teal-300">Wine Cultivar Recognition</span>
                    </div>
                </div>
            </div>
        </div>

        <script>
            async function runInference() {{
                const payload = {{
                    alcohol: parseFloat(document.getElementById('alcohol').value),
                    malic_acid: 2.3,
                    ash: 2.36,
                    alcalinity_of_ash: 19.5,
                    magnesium: 100.0,
                    total_phenols: parseFloat(document.getElementById('total_phenols').value),
                    flavanoids: parseFloat(document.getElementById('flavanoids').value),
                    nonflavanoid_phenols: 0.32,
                    proanthocyanins: 1.75,
                    color_intensity: parseFloat(document.getElementById('color_intensity').value),
                    hue: 1.05,
                    od280_od315_of_diluted_wines: 3.1,
                    proline: parseFloat(document.getElementById('proline').value)
                }};

                try {{
                    const res = await fetch('/predict', {{
                        method: 'POST',
                        headers: {{ 'Content-Type': 'application/json' }},
                        body: JSON.stringify(payload)
                    }});
                    const data = await res.json();
                    document.getElementById('resultBox').innerText = JSON.stringify(data, null, 2);
                }} catch (e) {{
                    document.getElementById('resultBox').innerText = 'Error executing request: ' + e.message;
                }}
            }}
        </script>
    </body>
    </html>
    """
