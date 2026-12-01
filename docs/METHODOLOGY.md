# Methodology

## Fixed synthetic case benchmark

| Property | Value |
| --- | --- |
| Dataset version | `FCC-SYN-CASES-1.0` |
| Generator version | `1.0` |
| Seed | `27462026` |
| Record count | 50,000 |
| Synthetic positives | 150 |
| Fingerprint | `fnv1a32-17b607c4` |

The fingerprint is a reproducibility checksum, not a cryptographic integrity guarantee. Generator changes require a new dataset version and an updated fingerprint fixture.

Each synthetic record receives a channel, risk rating, and positive/benign identity label before a score is generated. A positive represents the same invented underlying identity as its candidate; a benign record represents a different invented identity. The generator receives no screening threshold. Records and their labels and scores are frozen for all threshold comparisons.

Channels use reference shares of 35% SWIFT, 25% SEPA, 20% ACH, 15% Internal, and 5% Trade Finance. The high-risk share assumption is 15%, with three times the positive prevalence of standard-risk cases. Channel prevalence and collision multipliers are illustrative and are recorded in the downloadable manifest and source.

Score distributions deliberately overlap. Pattern annotations such as token order, truncation, transliteration, spelling variation, and common-token collisions label generated examples. They do not prove that an actual algorithm implements or correctly handles those matching techniques. Candidate-generation performance is outside the benchmark.

### Classification

One screening decision is made per transaction. A case alerts when `SimilarityScore >= threshold`.

| Synthetic label | Alerts | Passes |
| --- | --- | --- |
| Positive | True positive (TP) | False negative (FN) |
| Benign | False positive (FP) | True negative (TN) |

All cases have known synthetic labels. The application does not model unresolved adjudications or pending reviews.

### Metrics

| Metric | Formula |
| --- | --- |
| Alert volume | TP + FP |
| False-positive share | FP / (TP + FP) |
| Precision | TP / (TP + FP) |
| Recall / sensitivity | TP / (TP + FN) |
| Statistical false-positive rate | FP / (FP + TN) |
| Review hours | Alerts × minutes per alert / 60 |
| Illustrative cost, CHF | Review hours × hourly cost |

Percentages are multiplied by 100 in the interface. Undefined ratios display an em dash. Case-analysis review figures describe the selected benchmark cohort; they are not monthly projections.

### Comparisons and filters

Baseline A and candidate B use the same channel/risk cohort and the same review assumptions. Four decision transitions are reported: TP→FN (newly missed), FP→TN (false positives removed), FN→TP (recovered), and TN→FP (added false positives).

Channel and risk filters define the cohort used by KPIs, charts, and comparisons. Outcome, transition, search, sort, and score-band controls affect only explorer records. The filtered CSV includes every matching record, not only the visible page; the full CSV always includes all 50,000 records.

The score-band option inspects `[candidate threshold − band, candidate threshold)`. It is complete synthetic band inspection, not a production below-the-line sampling or methodology-validation procedure.

### Default comparison

| Metric | Baseline 70 | Candidate 85 |
| --- | ---: | ---: |
| TP | 115 | 81 |
| FP | 1,411 | 661 |
| FN | 35 | 69 |
| TN | 48,439 | 49,189 |
| Alerts | 1,526 | 742 |
| Recall | 76.67% | 54.00% |
| Review hours at 12 min/alert | 305.2 | 148.4 |

The transition reconciliation is 750 FP removed and 34 newly missed positives. The synthetic positive population remains 150.

## Aggregate population simulation

The separate population simulator uses assumed logistic score-survival distributions, rather than individual benchmark records. It models monthly activity, one decision per transaction, and all alerts as adjudicated.

Reference alert volume and false-positive share are calibrated at score 70, reference channel mix, high-risk share 15%, and risk multiplier 1. Reference sensitivity determines the latent positive population. Positive score survival uses logistic scale 9, while benign alert survival uses scale 8. Changing mix or risk assumptions changes populations and outcomes.

High-risk prevalence is three times standard-risk prevalence. Overall risk scaling is `multiplier × (1 + 2 × high-risk share) / 1.3`. Positive populations are capped at 80%, with a visible notice when the cap is reached. Integer channel counts reconcile to total transaction volume. Capacity is 140 productive review hours per analyst per month.

The two modes are distinct synthetic experiments. Neither supports inference about a real bank's screening performance without appropriate real-world data, adjudication, and validation.
