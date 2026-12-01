# Methodology

## Fixed case benchmark

Dataset `FCC-SYN-CASES-1.0` contains 50,000 records and 150 synthetic positives. Seed: `27462026`. Reproducibility fingerprint: `fnv1a32-17b607c4`. The fingerprint is a non-cryptographic checksum.

Python reproduces the original portable 32-bit generator and its rounding convention. A positive or benign identity label is assigned before scoring, independently of the selected threshold. A positive shares an invented identity token with its candidate; a benign case has a different token. Labels, scores, amounts, channels and risks stay fixed between threshold comparisons.

Channels use reference shares of 35% SWIFT, 25% SEPA, 20% ACH, 15% Internal and 5% Trade Finance. The synthetic high-risk share assumption is 15%, with three times standard-risk positive prevalence. Channel positive-prevalence and benign-collision multipliers are illustrative and are defined in the Python source.

Pattern labels such as token order, transliteration, truncation and spelling variation annotate generated examples. They do not establish that an actual matching algorithm handles those cases. Candidate generation is outside the benchmark.

### Classification and metrics

A transaction alerts when its generated score is **greater than or equal to** the threshold.

| Fixed synthetic truth | Alerts | Passes |
| --- | --- | --- |
| Positive | True positive (TP) | False negative (FN) |
| Benign | False positive (FP) | True negative (TN) |

| Metric | Formula |
| --- | --- |
| Alerts | TP + FP |
| FP share | FP / (TP + FP) |
| Precision | TP / (TP + FP) |
| Recall | TP / (TP + FN) |
| Statistical FP rate | FP / (FP + TN) |
| Review hours | Alerts × minutes per alert / 60 |
| Illustrative cost (CHF) | Review hours × hourly cost |

Undefined ratios display an em dash. No unresolved adjudications or pending reviews are modeled.

### Cohorts and transitions

Channel and risk filters define the same cohort for both thresholds. Explorer outcome, transition, search and score-band filters affect displayed records only. The complete CSV always includes all 50,000 cases; filtered CSV includes all matching cases, not just the visible page.

Decision transitions are TP→FN (newly missed), FP→TN (FP removed), FN→TP (recovered) and TN→FP (added FP). At thresholds 70 and 85:

| Metric | Baseline 70 | Candidate 85 |
| --- | ---: | ---: |
| TP | 115 | 81 |
| FP | 1,411 | 661 |
| FN | 35 | 69 |
| TN | 48,439 | 49,189 |
| Alerts | 1,526 | 742 |
| Recall | 76.67% | 54.00% |
| Hours at 12 min/alert | 305.2 | 148.4 |

The change is 750 FP removed and 34 newly missed positives. The positive population remains 150. These are benchmark-cohort figures, not monthly projections.

The score-band view uses `[candidate − band, candidate)`. This is complete synthetic inspection, not production below-the-line sampling or methodology validation.

## Aggregate population simulation

The separate simulator uses logistic score-survival assumptions rather than the fixed case records. It models monthly transactions, one decision per transaction, and adjudication of all alerts.

Reference alert volume and FP share calibrate score 70 at the default channel mix, high-risk share 15% and risk multiplier 1. Reference sensitivity defines the latent positive population. Positive score survival has logistic scale 9; benign survival has scale 8.

High-risk prevalence is three times standard-risk prevalence. Overall risk scaling is `multiplier × (1 + 2 × high-risk share) / 1.3`. Positive populations are capped at 80%, with a visible notice. Largest-remainder allocation and half-up count rounding reconcile channel counts to total transactions. Capacity is 140 productive hours per analyst per month.

The two modes are separate synthetic experiments. Neither provides evidence about a real bank's screening performance without appropriate data, adjudication and validation.
