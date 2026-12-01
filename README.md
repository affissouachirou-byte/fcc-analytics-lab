# FCC Analytics Lab — Python

An interactive **Python, Streamlit and Pandas** application for screening-analysis practice. Application logic, data generation, calculations, exports, and tests are written in Python.

**[Open the Python FCC Analytics Lab](https://fcc-analytics-lab-achirou.streamlit.app/)**

## Run the lab

Use Python 3.12. In PowerShell, from this repository:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
streamlit run streamlit_app.py
```

Streamlit opens the local application in your browser. No Node.js, npm, JavaScript coding, API key, or database is required.

## What to explore

**Case analysis:** compare two thresholds on the same 50,000 synthetic records. Inspect the records behind alerts, false positives, missed positives, and changed decisions. Filter by channel, risk, outcome, transition, score band, and case ID. Export every record or all matches, the dataset manifest, and the comparison.

Start at baseline **70** and candidate **85**, then click **Inspect newly missed positives**. The fixed benchmark produces **750 false positives removed** and **34 additional missed positives**.

**Population simulation:** adjust transaction and reference alert volumes, false-positive share, matching threshold, five channels and their weights, risk assumptions, analyst capacity, and review cost. Capture a baseline, save up to four scenarios, load or remove snapshots, reset inputs, and export comparisons.

Settings and saved scenarios are separate for each Streamlit session. Use **Save or restore lab settings** in the sidebar to download a JSON backup or restore it later. Earlier browser-local snapshots from other hosting addresses do not transfer automatically.

## Where to read or modify the Python

| File | Purpose |
| --- | --- |
| `streamlit_app.py` | Streamlit interface, controls, charts, session state and downloads |
| `fcc_lab/cases.py` | Synthetic records, Pandas filtering, classifications, threshold comparisons and CSV exports |
| `fcc_lab/simulation.py` | Aggregate scenario calculations, score curves, capacity and cost |
| `fcc_lab/settings.py` | Settings validation, snapshot backups and scenario exports |
| `tests/` | Model parity checks, invariants and real Streamlit AppTest interactions |
| `.streamlit/config.toml` | Native Streamlit theme and server settings |

## Test

```powershell
python -m pip install -r requirements-dev.txt
python -m pytest -q
```

All **217 Python checks** pass locally. GitHub Actions runs the tests on pushes and pull requests. Streamlit Community Cloud uses `streamlit_app.py` from `main` with Python 3.12 and `requirements.txt`.

## Migration verification

The Python conversion is checked against reference results captured from release commit `d3a5c364e9b49080bed39fa1d3e70db83e721a08`:

- All case metrics at every threshold from 40 through 100.
- 106 aggregate simulation parameter combinations.
- The original deterministic dataset fingerprint and decision transitions.
- A byte-identical export of all 50,000 records at thresholds 70 and 85, verified using SHA-256.

Reference values are stored as JSON. Running the app or its tests requires Python only. The previous implementation remains recoverable in Git history; it is not part of the active Python application.

## Synthetic-data boundaries

All records, identity tokens, amounts, risk ratings, labels and scores are synthetic. The application does not query live sanctions lists or customer systems. A synthetic positive denotes invented ground truth, not a finding of a sanctions breach.

Generated scores and pattern annotations do not run a matching engine or candidate generator. Case-analysis counts apply to the benchmark cohort; population-simulation counts are illustrative monthly estimates. These experiments do not establish production screening effectiveness.

See [Methodology](docs/METHODOLOGY.md) and [Validation](docs/VALIDATION.md).
