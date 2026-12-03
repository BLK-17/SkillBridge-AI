# LangChain GenAI Apps Studio

Local learning preview with keyword retrieval over five documents and an illustrative LCEL code sample. Provider/model selections are examples; this app does not call an LLM or connect to ChromaDB. Live AI integrations are implemented in the main SkillBridge API.

## Tech Stack
- Python 3.11+ (the validated isolated runtime uses Python 3.12)
- Streamlit (Web Application Framework)
- NumPy (Data structures & numerical computations)

## Setup
```bash
pip install -r requirements.txt
```

## Run
```bash
streamlit run app.py --server.address 127.0.0.1
```

## API Endpoints
- `GET /` — Local keyword retrieval, document collection and illustrative LCEL code.

Validated runtime versions are recorded in `../optional-requirements-lock.txt`. The main API owns real provider integrations; these model controls remain illustrative. Run the repository's `scripts/test-optional-apps.py` using the optional environment for real app-script tests.

Streamlit 1.66.1 permits patched Pillow 13.0.0. Use the tested lock with Python 3.11+; Python 3.10 cannot resolve this security update. Keep loopback-only operation until a separate deployment review. Remote image loading has been removed. Current test/audit evidence is in `../../docs/readiness-final-remediation-report.md`.
