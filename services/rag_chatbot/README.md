# Local Document Search (FAISS)

Local document search using FAISS over deterministic lexical hash features. The selected L2 or inner-product metric and distance cutoff are applied. Responses are retrieved source excerpts; no LLM, LangChain chain or semantic embedding model is connected.

## Tech Stack
- Python 3.11+ (the validated isolated runtime uses Python 3.12)
- Streamlit (Conversational Web UI)
- FAISS (`faiss-cpu` Vector Search Engine)
- NumPy (Vector Embeddings & Linear Algebra)

## Setup
```bash
pip install -r requirements.txt
```

## Run
```bash
streamlit run app.py --server.address 127.0.0.1
```

## API Endpoints
- `GET /` — Interactive Streamlit conversational RAG interface and FAISS vector index viewer

Validated runtime versions are recorded in `../optional-requirements-lock.txt`. From the repository root, run `.local-runtime/optional-python/Scripts/python.exe scripts/test-optional-apps.py` to exercise the actual apps through Streamlit AppTest. These tests do not verify browser rendering or microphone capture.

Streamlit 1.66.1 permits patched Pillow 13.0.0. Use the tested lock with Python 3.11+; Python 3.10 cannot resolve this security update. Keep loopback-only operation until a separate deployment review. The index viewer renders the eight source documents as expandable text, avoiding the heavy Arrow dataframe renderer. No user image upload is enabled. See `../../docs/readiness-final-remediation-report.md` and the current optional audit JSON.
