# Production Scikit-Learn Prediction Microservice API

High-performance ML model serving microservice delivering sub-15ms inference latencies using a trained Scikit-Learn Random Forest pipeline with OpenAPI documentation and an embedded interactive test UI.

## Tech Stack
- Python 3.10+
- FastAPI (High-performance ASGI Web Framework)
- Uvicorn (ASGI Production Server)
- Scikit-Learn (RandomForestClassifier & Preprocessing)
- Pydantic (Data validation and schemas)
- NumPy (Vector feature array conversions)

## Setup
```bash
pip install -r requirements.txt
```

## Run
```bash
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

## API Endpoints
- `GET /` — Interactive Tailwind CSS feature input playground
- `GET /health` — Service health probe and model test accuracy
- `POST /predict` — Real-time Random Forest inference on 13 physicochemical features
- `GET /docs` — Interactive OpenAPI / Swagger UI documentation
- `GET /redoc` — Alternative ReDoc API documentation
