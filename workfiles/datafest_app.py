import streamlit as st
import pandas as pd
import numpy as np
from sklearn.preprocessing import LabelEncoder, StandardScaler
from sklearn.cluster import KMeans
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
import matplotlib.pyplot as plt

# Cache data loading and preprocessing
@st.cache_data
def load_and_preprocess_data(file):
    tester_df = pd.read_csv(file)

    # Fix city names
    tester_df['city'] = tester_df['city'].replace('San Fransisco', 'San Francisco')
    tester_df['city'] = tester_df['city'].replace('new york', 'New York')

    # Define variables
    categorical_cols = ['internal_industry', 'transaction_type', 'space_type', 'CBD_suburban']
    numerical_cols = ['leasedSF', 'availability_proportion', 'internal_class_rent', 'RBA',
                     'leasing', 'unemployment_rate', 'tax_rate', 'crime_rate',
                     'sector_output_fin', 'transaction_growth']

    # Encode categorical variables
    label_encoders = {}
    for col in categorical_cols:
        le = LabelEncoder()
        tester_df[col + '_encoded'] = le.fit_transform(tester_df[col])
        label_encoders[col] = le

    # Scale numerical variables
    scaler = StandardScaler()
    for col in numerical_cols:
        tester_df[col + '_scaled'] = scaler.fit_transform(tester_df[[col]])

    # Features for clustering
    X_all = tester_df[[col + '_encoded' for col in categorical_cols] + [col + '_scaled' for col in numerical_cols]]

    # Train-test split
    X_train, X_test = train_test_split(X_all, test_size=0.2, random_state=42)
    train_df = tester_df.loc[X_train.index].reset_index(drop=True)
    test_df = tester_df.loc[X_test.index].reset_index(drop=True)

    # Clustering with fixed k=19
    optimal_k = 19
    kmeans = KMeans(n_clusters=optimal_k, random_state=42)
    y_train = kmeans.fit_predict(X_train)
    y_test = kmeans.predict(X_test)

    train_df['cluster'] = y_train
    test_df['cluster'] = y_test

    # Add noise and train classifier
    X_train_noisy = X_train + np.random.normal(0, 0.3, X_train.shape)
    clf_all = RandomForestClassifier(max_depth=10, min_samples_split=5, random_state=42)
    clf_all.fit(X_train_noisy, y_train)

    return train_df, test_df, label_encoders, clf_all, X_train, y_train

# Streamlit app
st.title("City Fit Score Predictor")

# File uploader
uploaded_file = st.file_uploader("Upload tester_df_final.csv", type="csv")
if uploaded_file is not None:
    # Load and preprocess data
    train_df, test_df, label_encoders, clf_all, X_train, y_train = load_and_preprocess_data(uploaded_file)

    # Train classifier with internal_industry and transaction_type
    X_input_train = train_df[['internal_industry_encoded', 'transaction_type_encoded']]
    clf_input = RandomForestClassifier(max_depth=10, min_samples_split=5, random_state=42)
    clf_input.fit(X_input_train, train_df['cluster'])

    # Display Random Forest feature importance
    st.subheader("Feature Importance for Cluster Formation (Random Forest)")
    importances = clf_all.feature_importances_
    feature_names = X_train.columns
    fig, ax = plt.subplots(figsize=(10, 6))
    ax.barh(feature_names, importances)
    ax.set_xlabel('Importance')
    ax.set_title('Feature Importance for Cluster Formation')
    plt.tight_layout()
    st.pyplot(fig)

    # User inputs
    st.subheader("Select Industry and Transaction Type")
    industry_options = label_encoders['internal_industry'].classes_
    transaction_options = label_encoders['transaction_type'].classes_

    selected_industry = st.selectbox("Internal Industry", industry_options)
    selected_transaction = st.selectbox("Transaction Type", transaction_options)

    # Predict when button is clicked
    if st.button("Predict City Fit Scores"):
        # Encode user inputs
        demo_input = [
            label_encoders['internal_industry'].transform([selected_industry])[0],
            label_encoders['transaction_type'].transform([selected_transaction])[0]
        ]

        # Get cluster probabilities
        cluster_probs = clf_input.predict_proba([demo_input])[0]
        cluster_scores = pd.Series(cluster_probs, index=clf_input.classes_)

        # Map clusters to cities and calculate fit scores
        cluster_city_map = train_df.groupby(['cluster', 'city']).size().reset_index(name='count')
        cluster_totals = train_df.groupby('cluster').size()
        cluster_city_map['proportion'] = cluster_city_map['count'] / cluster_city_map['cluster'].map(cluster_totals)
        cluster_city_map['fit_score'] = cluster_city_map['cluster'].map(cluster_scores) * cluster_city_map['proportion'] * 100

        # Group by city and average fit scores
        city_scores = cluster_city_map.groupby('city')['fit_score'].mean().sort_values(ascending=False)
        top_3_cities = city_scores.head(3)

        # Display prediction results
        st.subheader("Prediction Results")
        st.write(f"**Industry**: {selected_industry}")
        st.write(f"**Transaction Type**: {selected_transaction}")
        st.write("\n**Top 3 Cities and Fit Scores**:")
        for city, score in top_3_cities.items():
            st.write(f"City: {city}, Fit Score: {score:.2f}")

        if 'New York' in top_3_cities.index:
            st.write("✅ 'New York' is in the top 3 predicted cities.")
        else:
            st.write("❌ 'New York' is not in the top 3 predicted cities.")

        # Top predictors influencing fit (variance-based)
        st.subheader("Top Predictors Influencing Fit")
        top_cities_clusters = cluster_city_map[cluster_city_map['city'].isin(top_3_cities.index)]
        top_clusters = top_cities_clusters.groupby('cluster')['fit_score'].sum().sort_values(ascending=False).index[:3]

        # Calculate feature influence
        cluster_means = X_train.groupby(y_train).mean()
        cluster_means_top = cluster_means.loc[top_clusters]
        feature_variances = cluster_means_top.var()
        top_3_features = feature_variances.sort_values(ascending=False).head(10)

        # Plot top predictors
        fig, ax = plt.subplots(figsize=(10, 6))
        ax.barh(top_3_features.index, top_3_features.values)
        ax.set_xlabel('Feature Variance Across Top Clusters')
        ax.set_title('Top Predictors Influencing Fit')
        plt.tight_layout()
        st.pyplot(fig)

        # Display top predictors
        st.write("\n**Top Predictors and Their Variance**:")
        for feature, variance in top_3_features.items():
            st.write(f"Feature: {feature}, Variance: {variance:.4f}")
else:
    st.write("Please upload the 'tester_df_final.csv' file to proceed.")