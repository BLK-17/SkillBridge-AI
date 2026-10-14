# Production RAG Chatbot (FAISS)

Authentic Retrieval-Augmented Generation (RAG) conversational assistant powered by FAISS vector similarity search and dynamic semantic indexing over technical architectural corpora.

## Tech Stack
- Python 3.10+
- Streamlit (Conversational Web UI)
- FAISS (`faiss-cpu` Vector Search Engine)
- NumPy (Vector Embeddings & Linear Algebra)

## Setup
```bash
pip install -r requirements.txt
```

## Run
```bash
streamlit run app.py
```

## API Endpoints
- `GET /` — Interactive Streamlit conversational RAG interface and FAISS vector index viewer
