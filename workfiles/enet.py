import pandas as pd
import numpy as np
import matplotlib.pyplot as plt
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.impute import SimpleImputer
from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.feature_selection import SelectKBest, f_classif
from sklearn.linear_model import LogisticRegression, LogisticRegressionCV
from sklearn.metrics import roc_auc_score

# 1. Setup and Data Loading
try:
    test_df = pd.read_csv('test_df.csv')
    train_df = pd.read_csv('train_df.csv')
except FileNotFoundError:
    print("file not found")
    exit()

targets = ["outcome_contact_above7", "outcome_interest_above7"]
targets = [t for t in targets if t in train_df.columns]

print("train_df:", train_df.shape)
print("test_df: ", test_df.shape)
print("targets: ", targets)
assert len(targets) > 0, "No expected targets found in train_df."

# 2. Config & Helper Functions
K_FEATURES = 30
N_SPLITS = 3
BOOT_ITERS = 25
RANDOM_STATE = 27
ENET_L1_RATIOS = [0.1, 0.2, 0.35, 0.5]
ENET_CS = [0.03, 0.1, 0.3, 1.0, 3.0, 10.0]
LASSO_CS = [0.01, 0.03, 0.1, 0.3]
TOP_STABLE_K = 10

def pick_numeric_features(df: pd.DataFrame) -> list:
    id_like = {'Unnamed: 0', 'tract_fips_code', 'state_fips_code', 'year'}
    numeric_cols = df.select_dtypes(include=[np.number]).columns.tolist()
    feats = [c for c in numeric_cols
             if c not in id_like
             and not c.startswith('outcome_')
             and 'contact_rate' not in c
             and 'interest_rate' not in c]
    # remove features with very low variation
    feats = [c for c in feats if df[c].std() > 1e-12]
    return feats

def build_preproc(feature_names):
    return ColumnTransformer(
        transformers=[(
            "num",
            Pipeline([
                ("impute", SimpleImputer(strategy="median")),
                ("scale",  StandardScaler()),
            ]),
            feature_names
        )],
        remainder="drop"
    )

def enet_grid_cv_auc(X, y, l1_ratios, Cs, cv):
    best_auc, best = -np.inf, None
    for l1r in l1_ratios:
        for C in Cs:
            m = LogisticRegression(
                penalty="elasticnet", solver="saga",
                l1_ratio=l1r, C=C,
                max_iter=5000, tol=1e-3
            )
            auc = cross_val_score(m, X, y, cv=cv, scoring="roc_auc").mean()
            if auc > best_auc:
                best_auc, best = auc, (l1r, C)
    return best_auc, best[0], best[1]

def plot_bootstrap_freq(series: pd.Series, title: str, top_n: int = 15):
    s = series.sort_values(ascending=False).head(top_n)
    plt.figure(figsize=(8, 4))
    plt.barh(s.index[::-1], (100*s.values[::-1]))
    plt.xlabel("Selection Frequency (%)")
    plt.title(title)
    plt.tight_layout()
    plt.show()

def bootstrap_stability(Xt_sel, y_tr, sel_names, l1r_best, C_best, C_lasso, iters=BOOT_ITERS):
    rng = np.random.default_rng(RANDOM_STATE)
    boots_enet = np.zeros(Xt_sel.shape[1], dtype=int)
    boots_lasso = np.zeros(Xt_sel.shape[1], dtype=int)

    for _ in range(iters):
        idx = rng.integers(0, len(y_tr), len(y_tr))
        Xb, yb = Xt_sel[idx], y_tr[idx]

        # LASSO
        mL = LogisticRegression(
            penalty="l1", solver="saga",
            C=C_lasso, max_iter=5000, tol=1e-3
        )
        mL.fit(Xb, yb)
        boots_lasso += (mL.coef_.ravel() != 0)

        # ENet
        mE = LogisticRegression(
            penalty="elasticnet", solver="saga",
            l1_ratio=l1r_best, C=C_best,
            max_iter=5000, tol=1e-3
        )
        mE.fit(Xb, yb)
        boots_enet += (mE.coef_.ravel() != 0)

    sel_freq_enet = pd.Series(boots_enet / iters, index=sel_names)
    sel_freq_lasso = pd.Series(boots_lasso / iters, index=sel_names)
    return sel_freq_enet, sel_freq_lasso

def refit_enet_on_stable(train_df, test_df, target_col, top_features):
    y_tr = train_df[target_col].astype(int).values
    X_tr = train_df[top_features]
    y_te = test_df[target_col].astype(int).values
    X_te = test_df[top_features]

    pre2 = build_preproc(top_features)
    Xt = pre2.fit_transform(X_tr)
    Xt_te = pre2.transform(X_te)

    cv = StratifiedKFold(n_splits=N_SPLITS, shuffle=True, random_state=42)
    best_auc, best_l1r, best_C = enet_grid_cv_auc(Xt, y_tr, ENET_L1_RATIOS, ENET_CS, cv)
    final = LogisticRegression(
        penalty="elasticnet", solver="saga",
        l1_ratio=best_l1r, C=best_C,
        max_iter=5000, tol=1e-3
    ).fit(Xt, y_tr)

    return {
        "cv_auc": best_auc,
        "train_auc": roc_auc_score(y_tr, final.predict_proba(Xt)[:,1]),
        "test_auc": roc_auc_score(y_te, final.predict_proba(Xt_te)[:,1])
    }

# 3. Model Training & Evaluation
feature_cols = pick_numeric_features(train_df)
preproc = build_preproc(feature_cols)

# Baseline LASSO results
for t in targets:
    print(f"\nLASSO baseline — {t}")
    y_tr = train_df[t].astype(int)
    X_tr = train_df[feature_cols]
    y_te = test_df[t].astype(int)
    X_te = test_df[feature_cols]

    Xt_tr = preproc.fit_transform(X_tr)
    Xt_te = preproc.transform(X_te)

    cv = StratifiedKFold(n_splits=N_SPLITS, shuffle=True, random_state=42)
    lasso = LogisticRegressionCV(
        Cs=LASSO_CS, cv=cv, penalty="l1", solver="saga",
        scoring="roc_auc", max_iter=5000, tol=1e-3, n_jobs=1, refit=True
    ).fit(Xt_tr, y_tr)

    cv_auc = np.mean(lasso.scores_[1].mean(axis=0))
    train_auc = roc_auc_score(y_tr, lasso.predict_proba(Xt_tr)[:,1])
    test_auc = roc_auc_score(y_te, lasso.predict_proba(Xt_te)[:,1])
    n_nonzero = np.sum(lasso.coef_.ravel() != 0)

    print(f"CV AUC: {cv_auc:.3f} | Train AUC: {train_auc:.3f} | Test AUC: {test_auc:.3f}")
    print(f"Non-zero coefficients: {n_nonzero}")

# Unscreened ENet vs LASSO
for t in targets:
    print(f"\nUnscreened ENet vs LASSO — {t}")
    y_tr = train_df[t].astype(int).values
    X_tr = train_df[feature_cols]
    y_te = test_df[t].astype(int).values
    X_te = test_df[feature_cols]

    Xt = preproc.fit_transform(X_tr)
    Xt_te = preproc.transform(X_te)

    cv = StratifiedKFold(n_splits=N_SPLITS, shuffle=True, random_state=42)

    # ENet grid search
    best_auc, best_l1r, best_C = enet_grid_cv_auc(Xt, y_tr, ENET_L1_RATIOS, ENET_CS, cv)
    enet = LogisticRegression(
        penalty="elasticnet", solver="saga",
        l1_ratio=best_l1r, C=best_C,
        max_iter=5000, tol=1e-3
    ).fit(Xt, y_tr)

    # LASSO (again for baseline)
    lasso = LogisticRegressionCV(
        Cs=LASSO_CS, cv=cv, penalty="l1", solver="saga",
        scoring="roc_auc", max_iter=5000, tol=1e-3, n_jobs=1, refit=True
    ).fit(Xt, y_tr)

    print(f"ENet CV AUC: {best_auc:.3f} | Train AUC: {roc_auc_score(y_tr, enet.predict_proba(Xt)[:,1]):.3f} | Test AUC: {roc_auc_score(y_te, enet.predict_proba(Xt_te)[:,1]):.3f}")
    print(f"LASSO CV AUC: {np.mean(lasso.scores_[1].mean(axis=0)):.3f} | Train AUC: {roc_auc_score(y_tr, lasso.predict_proba(Xt)[:,1]):.3f} | Test AUC: {roc_auc_score(y_te, lasso.predict_proba(Xt_te)[:,1]):.3f}")

# Screened (K=K_FEATURES) ENet & LASSO
for t in targets:
    print(f"\nScreened (K={K_FEATURES}) ENet & LASSO — {t}")
    y_tr = train_df[t].astype(int).values
    X_tr = train_df[feature_cols]
    y_te = test_df[t].astype(int).values
    X_te = test_df[feature_cols]

    Xt = preproc.fit_transform(X_tr)
    Xt_te = preproc.transform(X_te)

    selector = SelectKBest(score_func=f_classif, k=min(K_FEATURES, Xt.shape[1]))
    Xt_sel = selector.fit_transform(Xt, y_tr)
    sel_names = np.array(feature_cols)[selector.get_support(indices=True)]

    cv = StratifiedKFold(n_splits=N_SPLITS, shuffle=True, random_state=42)

    # ENet on screened
    scr_auc, scr_l1r, scr_C = enet_grid_cv_auc(Xt_sel, y_tr, ENET_L1_RATIOS, ENET_CS, cv)
    enet_scr = LogisticRegression(
        penalty="elasticnet", solver="saga",
        l1_ratio=scr_l1r, C=scr_C,
        max_iter=5000, tol=1e-3
    ).fit(Xt_sel, y_tr)

    # LASSO on screened
    lasso_scr = LogisticRegressionCV(
        Cs=LASSO_CS, cv=cv, penalty="l1", solver="saga",
        scoring="roc_auc", max_iter=5000, tol=1e-3, n_jobs=1, refit=True
    ).fit(Xt_sel, y_tr)

    # Test results
    scr_test_enet = roc_auc_score(y_te, enet_scr.predict_proba(selector.transform(Xt_te))[:,1])
    scr_test_lasso = roc_auc_score(y_te, lasso_scr.predict_proba(selector.transform(Xt_te))[:,1])

    print(f"ENet CV AUC: {scr_auc:.3f} | Train: {roc_auc_score(y_tr, enet_scr.predict_proba(Xt_sel)[:,1]):.3f} | Test: {scr_test_enet:.3f}")
    print(f"LASSO CV AUC: {np.mean(lasso_scr.scores_[1].mean(axis=0)):.3f} | Train: {roc_auc_score(y_tr, lasso_scr.predict_proba(Xt_sel)[:,1]):.3f} | Test: {scr_test_lasso:.3f}")

# Bootstrap stability
for t in targets:
    print(f"\nBootstrap stability — {t}")
    y_tr = train_df[t].astype(int).values
    X_tr = train_df[feature_cols]
    Xt = preproc.fit_transform(X_tr)

    # re-run screening for consistency
    selector = SelectKBest(score_func=f_classif, k=min(K_FEATURES, Xt.shape[1]))
    Xt_sel = selector.fit_transform(Xt, y_tr)
    sel_names = np.array(feature_cols)[selector.get_support(indices=True)]

    cv = StratifiedKFold(n_splits=N_SPLITS, shuffle=True, random_state=42)
    best_auc, best_l1r, best_C = enet_grid_cv_auc(Xt_sel, y_tr, ENET_L1_RATIOS, ENET_CS, cv)
    lasso_scr = LogisticRegressionCV(
        Cs=LASSO_CS, cv=cv, penalty="l1", solver="saga",
        scoring="roc_auc", max_iter=5000, tol=1e-3, n_jobs=1, refit=True
    ).fit(Xt_sel, y_tr)
    C_lasso = float(lasso_scr.C_[0])

    sel_freq_enet, sel_freq_lasso = bootstrap_stability(
        Xt_sel, y_tr, sel_names,
        best_l1r, best_C,
        C_lasso,
        iters=BOOT_ITERS
    )

    # Display top 10 stable predictors for ENet
    print("Top 10 stable ENet features:")
    print(sel_freq_enet.sort_values(ascending=False).head(10))

# Refit on top-10 stable features
for t in targets:
    # reuse stability frequencies from above
    y_tr = train_df[t].astype(int).values
    Xt = preproc.fit_transform(train_df[feature_cols])
    selector = SelectKBest(score_func=f_classif, k=min(K_FEATURES, Xt.shape[1]))
    Xt_sel = selector.fit_transform(Xt, y_tr)
    sel_names = np.array(feature_cols)[selector.get_support(indices=True)]
    cv = StratifiedKFold(n_splits=N_SPLITS, shuffle=True, random_state=42)
    best_auc, best_l1r, best_C = enet_grid_cv_auc(Xt_sel, y_tr, ENET_L1_RATIOS, ENET_CS, cv)
    lasso_scr = LogisticRegressionCV(
        Cs=LASSO_CS, cv=cv, penalty="l1", solver="saga",
        scoring="roc_auc", max_iter=5000, tol=1e-3, n_jobs=1, refit=True
    ).fit(Xt_sel, y_tr)
    C_lasso = float(lasso_scr.C_[0])
    sel_freq_enet, _ = bootstrap_stability(
        Xt_sel, y_tr, sel_names,
        best_l1r, best_C,
        C_lasso,
        iters=BOOT_ITERS
    )
    top_features = list(sel_freq_enet.sort_values(ascending=False).head(TOP_STABLE_K).index)

    metrics = refit_enet_on_stable(train_df, test_df, t, top_features)
    print(f"\nStable-only ENet — {t}")
    print("Top features:")
    for feat in top_features:
      print("   ", feat)
    print(f"CV AUC: {metrics['cv_auc']:.3f} | Train AUC: {metrics['train_auc']:.3f} | Test AUC: {metrics['test_auc']:.3f}")


# 4. Final Comparison Table
def run_enet_vs_lasso_unscreened(train_df, test_df, feature_cols, target_col):
    preproc = build_preproc(feature_cols)
    y_tr = train_df[target_col].astype(int).values
    X_tr = train_df[feature_cols]
    y_te = test_df[target_col].astype(int).values
    X_te = test_df[feature_cols]

    Xt = preproc.fit_transform(X_tr)
    Xt_te = preproc.transform(X_te)

    cv = StratifiedKFold(n_splits=N_SPLITS, shuffle=True, random_state=42)

    # ENet
    enet_cv_auc, l1r_best, C_best = enet_grid_cv_auc(Xt, y_tr, ENET_L1_RATIOS, ENET_CS, cv)
    enet = LogisticRegression(
        penalty="elasticnet", solver="saga",
        l1_ratio=l1r_best, C=C_best, max_iter=5000, tol=1e-3
    ).fit(Xt, y_tr)

    # LASSO
    lasso = LogisticRegressionCV(
        Cs=LASSO_CS, cv=cv, penalty="l1", solver="saga",
        scoring="roc_auc", max_iter=5000, tol=1e-3, n_jobs=1, refit=True
    ).fit(Xt, y_tr)

    return {
        "enet_cv_auc": float(enet_cv_auc),
        "enet_test_auc": float(roc_auc_score(y_te, enet.predict_proba(Xt_te)[:, 1])),
        "lasso_cv_auc": float(np.mean(lasso.scores_[1].mean(axis=0))),
        "lasso_test_auc": float(roc_auc_score(y_te, lasso.predict_proba(Xt_te)[:, 1])),
    }

def run_screened_enet_lasso(train_df, test_df, feature_cols, target_col, k):
    preproc = build_preproc(feature_cols)
    y_tr = train_df[target_col].astype(int).values
    X_tr = train_df[feature_cols]
    y_te = test_df[target_col].astype(int).values
    X_te = test_df[feature_cols]

    Xt = preproc.fit_transform(X_tr)
    Xt_te = preproc.transform(X_te)

    selector = SelectKBest(score_func=f_classif, k=min(k, Xt.shape[1]))
    Xt_sel = selector.fit_transform(Xt, y_tr)
    sel_names = np.array(feature_cols)[selector.get_support(indices=True)]

    cv = StratifiedKFold(n_splits=N_SPLITS, shuffle=True, random_state=42)

    # ENet on screened
    enet_cv_auc, l1r_best, C_best = enet_grid_cv_auc(Xt_sel, y_tr, ENET_L1_RATIOS, ENET_CS, cv)
    enet_scr = LogisticRegression(
        penalty="elasticnet", solver="saga",
        l1_ratio=l1r_best, C=C_best, max_iter=5000, tol=1e-3
    ).fit(Xt_sel, y_tr)

    # LASSO on screened
    lasso_scr = LogisticRegressionCV(
        Cs=LASSO_CS, cv=cv, penalty="l1", solver="saga",
        scoring="roc_auc", max_iter=5000, tol=1e-3, n_jobs=1, refit=True
    ).fit(Xt_sel, y_tr)

    # Test AUCs
    Xt_te_sel = selector.transform(Xt_te)
    enet_test = roc_auc_score(y_te, enet_scr.predict_proba(Xt_te_sel)[:, 1])
    lasso_test = roc_auc_score(y_te, lasso_scr.predict_proba(Xt_te_sel)[:, 1])

    return {
        "sel_names": sel_names,
        "Xt_sel": Xt_sel,
        "y_tr": y_tr,
        "enet_cv_auc": float(enet_cv_auc),
        "enet_test_auc": float(enet_test),
        "lasso_cv_auc": float(np.mean(lasso_scr.scores_[1].mean(axis=0))),
        "lasso_test_auc": float(lasso_test),
        "enet_best_l1r": float(l1r_best),
        "enet_best_C": float(C_best),
        "lasso_C": float(lasso_scr.C_[0]),
    }

def collect_all_runs(train_df, test_df, target_col):
    feature_cols = pick_numeric_features(train_df)

    # Unscreened
    uns = run_enet_vs_lasso_unscreened(train_df, test_df, feature_cols, target_col)

    # Screened
    scr = run_screened_enet_lasso(train_df, test_df, feature_cols, target_col, k=K_FEATURES)

    # Stable-only (top-K by ENet stability)
    sel_freq_enet, _ = bootstrap_stability(
        scr["Xt_sel"], scr["y_tr"], scr["sel_names"],
        scr["enet_best_l1r"], scr["enet_best_C"], scr["lasso_C"],
        iters=BOOT_ITERS
    )
    top_features = list(sel_freq_enet.sort_values(ascending=False).head(TOP_STABLE_K).index)

    # Refit ENet on the stable subset
    st_metrics = refit_enet_on_stable(train_df, test_df, target_col, top_features)

    return {
        "target": target_col,

        # Unscreened
        "uns_enet_cv": round(uns["enet_cv_auc"], 3),
        "uns_enet_test": round(uns["enet_test_auc"], 3),
        "uns_lasso_cv": round(uns["lasso_cv_auc"], 3),
        "uns_lasso_test": round(uns["lasso_test_auc"], 3),

        # Screened
        "scr_enet_cv": round(scr["enet_cv_auc"], 3),
        "scr_enet_test": round(scr["enet_test_auc"], 3),
        "scr_lasso_cv": round(scr["lasso_cv_auc"], 3),
        "scr_lasso_test": round(scr["lasso_test_auc"], 3),

        # Stable-only
        "stable_k": TOP_STABLE_K,
        "stable_enet_cv": round(float(st_metrics["cv_auc"]), 3),
        "stable_enet_test": round(float(st_metrics["test_auc"]), 3),
    }

# Build and print the final table
summary_rows = [collect_all_runs(train_df, test_df, t) for t in targets]
comp_df = pd.DataFrame(summary_rows)

print("\n# Final Comparison: Unscreened vs Screened vs Stable-only")
print(comp_df.to_string(index=False))