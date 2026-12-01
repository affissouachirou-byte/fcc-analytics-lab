# Python validation

Run `python -m pytest -q` after installing `requirements-dev.txt`.

## Migration parity

The JSON fixture was captured from the previous published release before conversion. Python is checked against:

- Every case metric at all 61 supported thresholds, 40–100.
- 106 aggregate scenarios, including baseline and 100 varied parameter combinations.
- The same 50,000-record dataset, fixed truth labels and fingerprint.
- Byte-identical full CSV output at baseline 70 and candidate 85: SHA-256 `064ae28e2bc582dd6e8e8605004fca9cadda893fc91bdb5819f197d5866f2db2`.

The reference fixture contains data only. There is no JavaScript runtime or JavaScript test code in the Python application.

## Model checks

Tests cover inclusive score boundaries, empty denominators, deterministic generation, unique IDs, unchanged ground truth, channel/risk cohorts, outcome/transition reconciliation, below-threshold bands, complete CSV exports, review costs, capacity, invalid settings, and 500 additional population combinations.

## Streamlit interface checks

`streamlit.testing.v1.AppTest` exercises the real Streamlit script and widgets. Checks cover threshold recalculation, KPI inspection, transition filters, case explanations, empty searches, cohort filters, score bands, resets, scenario limits, load/remove actions, session isolation, mode-switch persistence and zero-alert candidates.

AppTest is a framework-level application test, not a pixel rendering or browser compatibility test. The tests demonstrate consistency with the stated synthetic assumptions and do not validate a production screening engine.

## Verified deployment

The Python application was deployed on Streamlit Community Cloud using Python 3.12. All 217 Python tests passed locally. Live browser checks confirmed the expected initial metrics, the 34-record newly-missed-positive drill-down, zero alerts and undefined precision at candidate threshold 100, and the population simulator's initial 20,000 alerts. The app was returned to its default case-analysis view.
