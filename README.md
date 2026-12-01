# FCC Analytics Lab

An interactive financial-crime screening analytics workspace for exploring the relationship between alert workload, false positives, and detection coverage. Built with HTML, CSS, and JavaScript, using synthetic data only.

**[Open the interactive lab](https://affissouachirou-byte.github.io/fcc-analytics-lab/)** · [Methodology](docs/METHODOLOGY.md) · [Validation](docs/VALIDATION.md)

## Explore the lab

### Case analysis

- Inspect a fixed, versioned benchmark of **50,000 synthetic transactions**.
- Compare baseline and candidate thresholds on the same records and ground-truth labels.
- Click a KPI to inspect the individual cases behind it.
- Trace true positives that become missed positives, false positives removed, positives recovered, and false positives added.
- Filter by channel, risk, candidate outcome, decision transition, case ID, and score band.
- Export the complete dataset, every filtered record, the dataset manifest, and a reproducible comparison summary.

Start with baseline **70** and candidate **85**, then click **Newly missed positives**. The benchmark produces **750 fewer false positives** and **34 additional missed positives**. These are counts for this synthetic cohort, not monthly projections.

### Population simulation

Adjust monthly transaction and reference alert volumes, reference false-positive share, matching threshold, channel mix, risk assumptions, analyst capacity, and review cost. Freeze a baseline, save up to four scenarios, compare KPIs, and export scenario results.

This mode uses assumed score distributions and is separate from the fixed-case benchmark. Its numbers therefore differ from case analysis.

## Run locally

No package installation or application build is required.

```sh
python -m http.server 8000 --directory dist
```

Open `http://localhost:8000` in your browser. Python is used only as a local static file server; it is not required by the hosted application.

To run the test suite, install Node.js 24 or later and run:

```sh
npm test
```

## Repository layout

| Path | Purpose |
| --- | --- |
| `dist/index.html`, `dist/styles.css` | Original dashboard and shared layout |
| `dist/model.js`, `dist/app.js` | Population simulation model and interactions |
| `dist/cases-model.js` | Deterministic benchmark, row classification, filters, comparisons, and CSV export |
| `dist/cases-app.js`, `dist/cases.css` | Case analysis interface |
| `tests/` | Model invariants and DOM/event interaction checks |
| `docs/` | Methodology and validation scope |
| `.github/workflows/pages.yml` | Test on push and publish to GitHub Pages after tests pass |

## Deployment

GitHub Pages serves `dist/` through the included GitHub Actions workflow. The workflow tests the same source commit before uploading the static application and deploying it. Pull requests run tests without deploying. In the repository's **Settings → Pages**, the publishing source is **GitHub Actions**.

## Data and boundaries

All transactions, identity tokens, amounts, risk ratings, scores, and labels are synthetic. The application makes no calls to customer systems, live sanctions lists, language models, or external APIs. There is no server-side database or application analytics tracker.

Settings and scenario snapshots use browser local storage. Storage belongs to each browser and website origin, so snapshots from another hosting address do not automatically transfer to this site.

The lab demonstrates analytical methods. Generated scores and pattern annotations do not execute an actual matching engine or candidate generator, and the results do not establish production screening effectiveness. “Positive” denotes invented ground truth, not a finding of a sanctions breach.
