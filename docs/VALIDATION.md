# Validation scope

The repository includes **64 automated checks** using Node's built-in test runner. There are no third-party test dependencies.

```sh
npm test
```

## Covered

- Reference calibration, confusion counts, denominator definitions, review costs, and capacity calculations.
- Exact count reconciliation across 500 deterministic population-simulation combinations.
- Fixed benchmark version, seed, fingerprint, unique IDs, immutable labels, and synthetic identity consistency.
- Inclusive score boundaries and threshold sweeps checked against direct row counts at every supported threshold.
- Decision transition reconciliation when thresholds rise, fall, or are equal.
- Shared channel/risk cohorts, explorer filters, score bands, search, sorting, and pagination.
- Click-through KPIs and transitions, case explanations, reset controls, and independent storage for both modes.
- CSV/JSON exports, complete filtered exports beyond the displayed page, provenance, and all-record exports.
- Empty denominators, zero-alert candidates, invalid saved state, unavailable browser storage, and legacy simulation behavior.

## Limits

Interaction checks exercise the actual JavaScript event handlers through a dependency-free DOM/event harness. This harness is not a browser engine and does not validate CSS rendering, native browser downloads, or every browser's storage policy. Model checks establish consistency with the stated synthetic assumptions; they do not establish that those assumptions describe a real screening engine.

## Publishing checks

The GitHub Pages workflow runs the test job on each push and pull request. Deployment from `main` depends on the test job passing for that commit. It publishes only the static files in `dist/`.
