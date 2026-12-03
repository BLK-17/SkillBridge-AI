"""
LangChain GenAI Apps Studio
Local keyword-retrieval learning preview with illustrative model controls.
"""

import os

for setting in ('OPENBLAS_NUM_THREADS', 'OMP_NUM_THREADS', 'MKL_NUM_THREADS', 'NUMEXPR_NUM_THREADS'):
    os.environ.setdefault(setting, '1')

import streamlit as st

st.set_page_config(
    page_title="LangChain GenAI Apps Studio",
    page_icon="🤖",
    layout="wide",
    initial_sidebar_state="expanded"
)

st.sidebar.markdown("### SkillBridge local retrieval studio")
st.sidebar.title("GenAI Configuration")

provider = st.sidebar.selectbox("LLM Provider", ["Ollama (Local)", "OpenAI (GPT-4o)", "HuggingFace (Transformers)"])
if provider == "Ollama (Local)":
    model_name = st.sidebar.selectbox("Model", ["llama3:8b", "codellama:13b", "phi3:mini"])
elif provider == "OpenAI (GPT-4o)":
    model_name = st.sidebar.selectbox("Model", ["gpt-4o", "gpt-4o-mini", "o1-preview"])
else:
    model_name = st.sidebar.selectbox("Model", ["meta-llama/Meta-Llama-3-8B-Instruct"])

temperature = st.sidebar.slider("Temperature", 0.0, 1.0, 0.3, 0.05)
max_tokens = st.sidebar.slider("Max Output Tokens", 64, 2048, 512, 64)
enable_rag = st.sidebar.toggle("Enable RAG Vector Retrieval", value=True)

st.sidebar.markdown("---")
st.sidebar.subheader("🗄️ ChromaDB Vector Store")
st.sidebar.metric("Local Documents", "5")
st.sidebar.caption("Retrieval uses keyword overlap. No embedding model or ChromaDB connection is configured.")

st.markdown("# 🤖 LangChain GenAI Apps Studio")
st.warning("Learning preview: provider/model selectors are examples. No live LLM, LangChain chain or ChromaDB instance is connected. Answers below are local source excerpts.")

# Knowledge base documents for RAG
KNOWLEDGE_BASE = [
    {"title": "FastAPI Async Architecture", "text": "FastAPI is a modern, fast web framework for building APIs with Python 3.8+ based on standard Python type hints. Built on Starlette and Pydantic.", "category": "Backend"},
    {"title": "LangChain LCEL Chains", "text": "LangChain Expression Language (LCEL) is a declarative way to easily compose chains together. It supports streaming, async, parallel execution, and retries.", "category": "AI Framework"},
    {"title": "ChromaDB Vector Store", "text": "Chroma is an open-source embedding database. It makes it easy to build LLM apps by making knowledge, facts, and skills pluggable for LLMs.", "category": "Vector DB"},
    {"title": "Docker Multi-Stage Builds", "text": "Multi-stage builds are useful to optimize Dockerfiles while keeping them easy to read and maintain. Creates tiny production images.", "category": "DevOps"},
    {"title": "PostgreSQL ACID & Pooling", "text": "PostgreSQL provides robust transactional integrity and high performance concurrency with connection pooling tools like PgBouncer.", "category": "Database"}
]

tab_chat, tab_vector, tab_chains = st.tabs(["💬 Generative AI Chat", "🔍 Vector Store & Embeddings Inspector", "⛓️ LCEL Chain Visualizer"])

if "messages" not in st.session_state:
    st.session_state.messages = [
        {"role": "assistant", "content": "Search five local technical documents. Matching source excerpts appear below; this preview does not call a language model."}
    ]

with tab_chat:
    for msg in st.session_state.messages:
        with st.chat_message(msg["role"]):
            st.markdown(msg["content"])

    if user_query := st.chat_input("Ask a technical question..."):
        st.session_state.messages.append({"role": "user", "content": user_query})
        with st.chat_message("user"):
            st.markdown(user_query)

        # Real simulated streaming response with RAG context
        with st.chat_message("assistant"):
            message_placeholder = st.empty()
            
            # Simple keyword matching for RAG demonstration
            relevant_docs = []
            if enable_rag:
                q_words = user_query.lower().split()
                for doc in KNOWLEDGE_BASE:
                    score = sum(1 for w in q_words if w in doc["text"].lower() or w in doc["title"].lower())
                    if score > 0:
                        relevant_docs.append((doc, score))
                relevant_docs.sort(key=lambda x: x[1], reverse=True)

            citations_md = ""
            if relevant_docs:
                citations_md = "\n\n**Local sources:**\n"
                for doc, score in relevant_docs[:2]:
                    citations_md += f"- **[{doc['category']}] {doc['title']}** ({score} matched terms)\n"

            response_text = ""
            if relevant_docs:
                top_doc = relevant_docs[0][0]
                response_text += top_doc['text']
            else:
                response_text += "No local source matched this query. Try a documented technical term or enable local retrieval."

            response_text += citations_md

            full_response = ""
            for chunk in response_text.split(" "):
                full_response += chunk + " "
                message_placeholder.markdown(full_response + "▌")
            message_placeholder.markdown(full_response)

        st.session_state.messages.append({"role": "assistant", "content": full_response})

with tab_vector:
    st.subheader("Local document collection")
    col1, col2 = st.columns([2, 1])
    with col1:
        for doc in KNOWLEDGE_BASE:
            with st.expander(f"{doc['title']} · {doc['category']}"):
                st.write(doc['text'])
    with col2:
        st.info("Five local documents, searched with keyword overlap. No embedding service is configured.")

with tab_chains:
    st.subheader("Illustrative LCEL example (not executed by this preview)")
    st.code("""
# Real LCEL Pipeline Structure:
retriever = vectorstore.as_retriever(search_type="similarity", search_kwargs={"k": 3})
rag_chain = (
    {"context": retriever | format_docs, "question": RunnablePassthrough()}
    | prompt_template
    | llm_client
    | StrOutputParser()
)
    """, language="python")
