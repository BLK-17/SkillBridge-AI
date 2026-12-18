"""
Streamlit Production AI & Data Science Hub
Authentic Interactive Streamlit Application powered by Scikit-Learn, Pandas, Plotly & OpenCV
"""

import streamlit as st
import pandas as pd
import numpy as np
from sklearn import datasets
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier, GradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
import matplotlib.pyplot as plt
import cv2

st.set_page_config(
    page_title="Streamlit AI & Data Science Hub",
    page_icon="📊",
    layout="wide",
    initial_sidebar_state="expanded"
)

# Custom Styling
st.markdown("""
<style>
    .main-header { font-size: 2.2rem; font-weight: 800; color: #0f172a; margin-bottom: 0.2rem; }
    .sub-header { color: #64748b; font-size: 1rem; margin-bottom: 1.5rem; }
    .metric-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 1rem; }
</style>
""", unsafe_allow_html=True)

st.sidebar.image("https://streamlit.io/images/brand/streamlit-logo-secondary-colormark-darktext.png", width=180)
st.sidebar.title("Navigation")
app_mode = st.sidebar.radio(
    "Select AI Application:",
    ["📊 Exploratory Data Analysis (EDA)", "🤖 Live Scikit-Learn Model Trainer", "👁️ OpenCV Computer Vision Studio"]
)

st.sidebar.markdown("---")
st.sidebar.info("🚀 **Real Streamlit Runtime Active**\n\nRunning Python 3.10+, Scikit-Learn 1.7+, Pandas & OpenCV.")

# ==========================================
# 1. EXPLORATORY DATA ANALYSIS (EDA)
# ==========================================
if app_mode == "📊 Exploratory Data Analysis (EDA)":
    st.markdown('<div class="main-header">📊 Exploratory Data Analysis (EDA) Studio</div>', unsafe_allow_html=True)
    st.markdown('<div class="sub-header">Interactive data profiling, summary statistics, and multidimensional feature exploration</div>', unsafe_allow_html=True)

    dataset_name = st.selectbox("Select Benchmark Dataset:", ["Iris Flower Classification", "Wine Quality Recognition", "Breast Cancer Diagnostic"])

    @st.cache_data
    def load_data(name):
        if name == "Iris Flower Classification":
            data = datasets.load_iris(as_frame=True)
        elif name == "Wine Quality Recognition":
            data = datasets.load_wine(as_frame=True)
        else:
            data = datasets.load_breast_cancer(as_frame=True)
        df = data.frame
        return df, data.target_names

    df, target_names = load_data(dataset_name)

    # Top KPI Metrics
    col1, col2, col3, col4 = st.columns(4)
    with col1:
        st.metric("Total Rows", f"{len(df):,}")
    with col2:
        st.metric("Total Features", f"{len(df.columns) - 1}")
    with col3:
        st.metric("Target Classes", f"{len(target_names)}")
    with col4:
        st.metric("Missing Values", f"{df.isnull().sum().sum()}")

    st.markdown("### 📋 Dataset Preview")
    st.dataframe(df.head(10), use_container_width=True)

    tab1, tab2, tab3 = st.tabs(["📈 Feature Distributions", "🔗 Correlation Heatmap", "📐 Descriptive Statistics"])

    with tab1:
        feature_cols = [c for c in df.columns if c != 'target']
        selected_feature = st.selectbox("Select Feature to Visualize:", feature_cols)
        fig, ax = plt.subplots(figsize=(10, 4))
        for target_idx, target_name in enumerate(target_names):
            subset = df[df['target'] == target_idx]
            ax.hist(subset[selected_feature], bins=15, alpha=0.6, label=str(target_name))
        ax.set_title(f"Distribution of {selected_feature} across Classes")
        ax.set_xlabel(selected_feature)
        ax.set_ylabel("Frequency")
        ax.legend()
        st.pyplot(fig)

    with tab2:
        numeric_df = df.select_dtypes(include=[np.number])
        corr = numeric_df.corr()
        fig, ax = plt.subplots(figsize=(10, 6))
        cax = ax.matshow(corr, cmap='coolwarm')
        fig.colorbar(cax)
        ax.set_xticks(range(len(corr.columns)))
        ax.set_yticks(range(len(corr.columns)))
        ax.set_xticklabels(corr.columns, rotation=45, ha='left', fontsize=8)
        ax.set_yticklabels(corr.columns, fontsize=8)
        st.pyplot(fig)

    with tab3:
        st.dataframe(df.describe().T, use_container_width=True)


# ==========================================
# 2. LIVE MODEL TRAINER
# ==========================================
elif app_mode == "🤖 Live Scikit-Learn Model Trainer":
    st.markdown('<div class="main-header">🤖 Live Scikit-Learn Model Trainer</div>', unsafe_allow_html=True)
    st.markdown('<div class="sub-header">Train real machine learning models in-browser with hyperparameter tuning and performance evaluation</div>', unsafe_allow_html=True)

    colA, colB = st.columns([1, 2])

    with colA:
        st.subheader("⚙️ Hyperparameters")
        dataset_name = st.selectbox("Benchmark Dataset", ["Wine Recognition", "Iris Classification", "Breast Cancer"])
        model_choice = st.selectbox("ML Algorithm", ["Random Forest Classifier", "Gradient Boosting", "Logistic Regression"])
        
        test_size = st.slider("Test Set Split Ratio", 0.1, 0.5, 0.25, 0.05)
        random_state = st.number_input("Random Seed", value=42, step=1)

        if model_choice in ["Random Forest Classifier", "Gradient Boosting"]:
            n_estimators = st.slider("Number of Estimators", 10, 200, 100, 10)
            max_depth = st.slider("Max Depth", 1, 20, 5, 1)

        train_btn = st.button("⚡ Train Model Now", type="primary", use_container_width=True)

    with colB:
        st.subheader("📊 Training Results & Evaluation")

        if train_btn:
            with st.spinner("Training Scikit-Learn model on selected features..."):
                if dataset_name == "Wine Recognition":
                    data = datasets.load_wine(as_frame=True)
                elif dataset_name == "Iris Classification":
                    data = datasets.load_iris(as_frame=True)
                else:
                    data = datasets.load_breast_cancer(as_frame=True)

                X = data.data
                y = data.target
                X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=test_size, random_state=random_state)

                if model_choice == "Random Forest Classifier":
                    model = RandomForestClassifier(n_estimators=n_estimators, max_depth=max_depth, random_state=random_state)
                elif model_choice == "Gradient Boosting":
                    model = GradientBoostingClassifier(n_estimators=n_estimators, max_depth=max_depth, random_state=random_state)
                else:
                    model = LogisticRegression(max_iter=500, random_state=random_state)

                model.fit(X_train, y_train)
                y_pred = model.predict(X_test)
                acc = accuracy_score(y_test, y_pred)

                # Metrics Row
                m1, m2, m3 = st.columns(3)
                with m1:
                    st.metric("Test Accuracy", f"{acc * 100:.2f}%")
                with m2:
                    st.metric("Train Samples", len(X_train))
                with m3:
                    st.metric("Test Samples", len(X_test))

                st.success(f"✅ Successfully trained {model_choice} with {acc * 100:.2f}% accuracy!")

                # Confusion Matrix
                cm = confusion_matrix(y_test, y_pred)
                fig, ax = plt.subplots(figsize=(6, 4))
                im = ax.imshow(cm, interpolation='nearest', cmap=plt.cm.Blues)
                ax.figure.colorbar(im, ax=ax)
                ax.set(xticks=np.arange(cm.shape[1]), yticks=np.arange(cm.shape[0]),
                       xticklabels=data.target_names, yticklabels=data.target_names,
                       title=f"Confusion Matrix ({model_choice})",
                       ylabel='True Label', xlabel='Predicted Label')
                plt.setp(ax.get_xticklabels(), rotation=45, ha="right", rotation_mode="anchor")
                for i in range(cm.shape[0]):
                    for j in range(cm.shape[1]):
                        ax.text(j, i, format(cm[i, j], 'd'),
                                ha="center", va="center",
                                color="white" if cm[i, j] > cm.max() / 2. else "black")
                fig.tight_layout()
                st.pyplot(fig)
        else:
            st.info("👈 Adjust hyperparameters on the left and click **'⚡ Train Model Now'** to execute real Scikit-Learn training!")


# ==========================================
# 3. OPENCV COMPUTER VISION STUDIO
# ==========================================
elif app_mode == "👁️ OpenCV Computer Vision Studio":
    st.markdown('<div class="main-header">👁️ Computer Vision Studio</div>', unsafe_allow_html=True)
    st.markdown('<div class="sub-header">Real-time image transformations and edge detection powered by OpenCV (cv2)</div>', unsafe_allow_html=True)

    # Generate synthetic geometric image for demonstration
    img_size = 350
    synth_img = np.zeros((img_size, img_size, 3), dtype=np.uint8)
    cv2.rectangle(synth_img, (50, 50), (300, 300), (45, 140, 240), -1)
    cv2.circle(synth_img, (175, 175), 80, (235, 190, 40), -1)
    cv2.putText(synth_img, "OpenCV 4.13", (70, 185), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (255, 255, 255), 2)

    col1, col2 = st.columns(2)
    with col1:
        st.subheader("Original Synthetic Canvas")
        st.image(synth_img, channels="BGR", use_container_width=True)

    filter_mode = st.selectbox("Select OpenCV Filter Transformation:", ["Canny Edge Detection", "Gaussian Blur", "Grayscale Conversion", "Threshold Binary"])

    with col2:
        st.subheader(f"Processed Output: {filter_mode}")
        if filter_mode == "Canny Edge Detection":
            thresh1 = st.slider("Threshold 1", 50, 200, 100)
            thresh2 = st.slider("Threshold 2", 100, 300, 200)
            edges = cv2.Canny(synth_img, thresh1, thresh2)
            st.image(edges, use_container_width=True)
        elif filter_mode == "Gaussian Blur":
            ksize = st.slider("Kernel Size (Odd Number)", 3, 31, 15, step=2)
            blurred = cv2.GaussianBlur(synth_img, (ksize, ksize), 0)
            st.image(blurred, channels="BGR", use_container_width=True)
        elif filter_mode == "Grayscale Conversion":
            gray = cv2.cvtColor(synth_img, cv2.COLOR_BGR2GRAY)
            st.image(gray, use_container_width=True)
        else:
            gray = cv2.cvtColor(synth_img, cv2.COLOR_BGR2GRAY)
            _, thresh = cv2.threshold(gray, 127, 255, cv2.THRESH_BINARY)
            st.image(thresh, use_container_width=True)
