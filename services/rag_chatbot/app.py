"""
Local lexical document retrieval using FAISS.
No LLM or semantic embedding provider is connected.
"""

import os

for setting in ('OPENBLAS_NUM_THREADS', 'OMP_NUM_THREADS', 'MKL_NUM_THREADS', 'NUMEXPR_NUM_THREADS'):
    os.environ.setdefault(setting, '1')

import streamlit as st
import faiss
import numpy as np
from retrieval import vectorize

st.set_page_config(
    page_title="Local Document Search (FAISS)",
    page_icon="🧠",
    layout="wide",
    initial_sidebar_state="expanded"
)

st.sidebar.title("FAISS Index Settings")
st.sidebar.markdown(f"**Vector Store Engine**: `faiss-cpu {faiss.__version__}`")
index_type = st.sidebar.selectbox("Index Metric", ["IndexFlatL2 (Exact Euclidean)", "IndexFlatIP (Cosine Inner Product)"])
top_k = st.sidebar.slider("Top-K Retrieved Chunks", 1, 5, 2)
similarity_threshold = st.sidebar.slider("Relevance Distance Cutoff", 0.0, 2.0, 1.2, 0.1)

st.sidebar.markdown("---")
st.sidebar.subheader("Index Statistics")
st.sidebar.metric("Index Dimension", "64-D")
st.sidebar.metric("Total Indexed Vectors", "8")
st.sidebar.metric("Raw Vector Storage", "2 KB (8 × 64 × float32)")

st.markdown("# 🧠 Local Document Retrieval with FAISS")
st.caption("Lexical hash features over eight local documents. Answers quote retrieved sources; no LLM or semantic embedding model is connected.")

# Pre-populated technical knowledge documents
CORPUS_DOCS = [
    {
        "id": "doc_01",
        "title": "PostgreSQL 17 ACID Architecture",
        "snippet": "PostgreSQL ensures Multi-Version Concurrency Control (MVCC) allowing high read/write concurrency without locking rows. Write-Ahead Logging (WAL) guarantees durability.",
        "category": "Database Architecture"
    },
    {
        "id": "doc_02",
        "title": "JWT & Refresh Token Rotation",
        "snippet": "Short-lived JWT access tokens (15m expiry) paired with cryptographically hashed rotating refresh tokens in PostgreSQL prevent replay attacks and token leakage.",
        "category": "Authentication"
    },
    {
        "id": "doc_03",
        "title": "FastAPI High-Throughput Async Handlers",
        "snippet": "FastAPI handles asynchronous request concurrency using Python standard asyncio event loops on top of Starlette ASGI server, achieving sub-10ms response latencies.",
        "category": "Web Performance"
    },
    {
        "id": "doc_04",
        "title": "FAISS FlatL2 Vector Retrieval",
        "snippet": "Facebook AI Similarity Search (FAISS) enables sub-millisecond nearest neighbor search over millions of dense vectors using optimized SIMD CPU instructions and AVX2.",
        "category": "Vector Search"
    },
    {
        "id": "doc_05",
        "title": "Docker Multi-Stage Containerization",
        "snippet": "Multi-stage Docker builds isolate the Node/Python build environment from the final lean runtime container, reducing production attack surfaces and image sizes below 120MB.",
        "category": "DevOps & Cloud"
    },
    {
        "id": "doc_06",
        "title": "Scikit-Learn ColumnTransformer Pipelines",
        "snippet": "Scikit-Learn Pipeline and ColumnTransformer encapsulate imputation, standard scaling, and one-hot encoding into a unified serializable estimator preventing data leakage.",
        "category": "Machine Learning"
    },
    {
        "id": "doc_07",
        "title": "Qdrant Vector Database Collections",
        "snippet": "Qdrant provides HNSW-based vector indexing with payload filtering, allowing metadata-filtered similarity queries across high-dimensional embedding spaces.",
        "category": "Vector DB"
    },
    {
        "id": "doc_08",
        "title": "Redis In-Memory Rate Limiting",
        "snippet": "Redis sliding window counters and token bucket algorithms protect public REST endpoints from denial of service and brute force credential attacks.",
        "category": "API Gateway"
    }
]

# Build Real FAISS Index
@st.cache_resource
def initialize_faiss_index(metric):
    dimension = 64
    # Matching words share stable features across documents, queries and restarts.
    doc_vectors = []
    for doc in CORPUS_DOCS:
        vec = np.array(vectorize(doc["title"] + " " + doc["snippet"], dimension), dtype=np.float32)
        doc_vectors.append(vec)
    
    matrix = np.array(doc_vectors).astype(np.float32)
    index = faiss.IndexFlatIP(dimension) if "IndexFlatIP" in metric else faiss.IndexFlatL2(dimension)
    index.add(matrix)
    return index, matrix, dimension

faiss_index, doc_vectors, dim = initialize_faiss_index(index_type)

tab1, tab2 = st.tabs(["💬 RAG Conversational Assistant", "📚 FAISS Vector Index Viewer"])

with tab1:
    if "rag_messages" not in st.session_state:
        st.session_state.rag_messages = [
            {"role": "assistant", "content": "Search local technical documents about databases, JWT, FastAPI or vector indexing. Results are source excerpts."}
        ]

    for m in st.session_state.rag_messages:
        with st.chat_message(m["role"]):
            st.markdown(m["content"])

    if query := st.chat_input("Enter your query to trigger FAISS similarity search..."):
        st.session_state.rag_messages.append({"role": "user", "content": query})
        with st.chat_message("user"):
            st.markdown(query)

        # Real FAISS Search
        q_vec = np.array([vectorize(query, dim)], dtype=np.float32)

        # Search top-k in real FAISS
        distances, indices = faiss_index.search(q_vec, top_k)

        with st.chat_message("assistant"):
            st.markdown(f"**⚡ FAISS Search Execution Complete:** Retrieved `{top_k}` nearest neighbor vectors.")
            
            matches = []
            for rank, (dist, idx) in enumerate(zip(distances[0], indices[0])):
                squared_distance = 2 - 2 * float(dist) if "IndexFlatIP" in index_type else float(dist)
                if idx < 0 or squared_distance > similarity_threshold:
                    continue
                doc = CORPUS_DOCS[idx]
                matches.append(doc)
                similarity = max(0, min(1, float(np.dot(q_vec[0], doc_vectors[idx]))))
                st.info(f"**Source {rank+1}: [{doc['category']}] {doc['title']}**\n\n{doc['snippet']}\n\nLexical similarity: {similarity:.3f}")

            answer = "\n\n".join(f"**{doc['title']}**: {doc['snippet']}" for doc in matches) if matches else "No local document meets your relevance cutoff. Try a more specific technical term or adjust the cutoff."
            st.markdown(answer)

        st.session_state.rag_messages.append({"role": "assistant", "content": answer})

with tab2:
    st.subheader("Indexed Document Chunks & Vector Space")
    # Eight text documents do not need the Arrow dataframe renderer/native DLLs.
    for doc in CORPUS_DOCS:
        with st.expander(f"{doc['title']} · {doc['category']}"):
            st.caption(doc['id'])
            st.write(doc['snippet'])
    st.success(f"Active metric: {index_type}. Features: {dim}-dimensional lexical hashes.")
