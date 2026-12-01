"""Fixed synthetic case benchmark, classifications and Pandas analysis."""

import csv
import hashlib
import io
import math

import numpy as np
import pandas as pd

from .simulation import CHANNELS

VERSION = "FCC-SYN-CASES-1.0"
SEED = 27462026
SIZE = 50_000
MASK = 0xFFFFFFFF
FIELDS = ("TransactionID", "ChannelID", "PaymentChannel", "RiskRating", "AmountCHF",
          "SyntheticPositive", "SimilarityScore", "MatchPattern", "SyntheticEntityToken", "SyntheticCandidateToken")


def random_generator(seed):
    """Portable 32-bit generator; reproduces the published version-1 benchmark."""
    state = seed & MASK
    while True:
        state = (state + 0x6D2B79F5) & MASK
        value = ((state ^ (state >> 15)) * (state | 1)) & MASK
        value = (value ^ ((value + (((value ^ (value >> 7)) * (value | 61)) & MASK)) & MASK)) & MASK
        yield ((value ^ (value >> 14)) & MASK) / 4294967296


def generate(size=SIZE, seed=SEED) -> pd.DataFrame:
    if not isinstance(size, int) or not 0 <= size <= 100_000:
        raise ValueError("Synthetic dataset size must be an integer from 0 to 100,000.")
    rng = random_generator(seed)
    rows = []
    for i in range(size):
        pick, cumulative = next(rng), 0
        channel = CHANNELS[-1]
        for c in CHANNELS:
            cumulative += c["weight"] / 100
            if pick < cumulative:
                channel = c
                break
        high = next(rng) < .15
        positive = next(rng) < .0025 * channel["risk"] * (3 if high else 1)
        pattern_pick, spread = next(rng), next(rng)
        if positive:
            if pattern_pick < .4:
                pattern, score = "Exact-token surrogate", 93 + spread * 6.8
            elif pattern_pick < .65:
                pattern, score = "Token-order surrogate", 78 + spread * 17
            elif pattern_pick < .8:
                pattern, score = "Transliteration surrogate", 63 + spread * 25
            elif pattern_pick < .9:
                pattern, score = "Truncation surrogate", 51 + spread * 28
            else:
                pattern, score = "Spelling-variation surrogate", 39 + spread * 36
        elif pattern_pick < .05 * channel["noise"]:
            pattern = "Common-token collision" if spread > .5 else "Short-token collision"
            score = 50 + spread * 48
        else:
            pattern, score = "Distinct synthetic entities", 6 + spread ** 1.35 * 62
        suffix = f"{i + 1:06d}"
        amount = math.floor(math.exp(5.5 + next(rng) * 6.5) * 100 + .5) / 100
        rows.append((f"SYN-TX-{suffix}", channel["id"], channel["name"], "High" if high else "Standard",
                     amount, positive, math.floor(min(99.9, max(0, score)) * 10 + .5) / 10, pattern,
                     f"SYN-ENTITY-{suffix}", f"SYN-ENTITY-{suffix if positive else f'{size + i + 1:06d}'}"))
    return pd.DataFrame.from_records(rows, columns=FIELDS).astype({"SyntheticPositive": bool, "SimilarityScore": float, "AmountCHF": float})


def fingerprint(records):
    value = 2166136261
    for row in records.itertuples(index=False):
        amount = f"{row.AmountCHF:.2f}".rstrip("0").rstrip(".")
        line = "|".join((row.TransactionID, row.ChannelID, row.RiskRating, amount,
                         "1" if row.SyntheticPositive else "0", f"{row.SimilarityScore:.1f}",
                         row.MatchPattern, row.SyntheticEntityToken, row.SyntheticCandidateToken)) + "\n"
        for character in line:
            value = ((value ^ ord(character)) * 16777619) & MASK
    return f"fnv1a32-{value:08x}"


def manifest(records, seed=SEED):
    return {"datasetVersion": VERSION, "generatorVersion": "1.0", "seed": seed,
            "recordCount": len(records), "positiveCount": int(records.SyntheticPositive.sum()),
            "fingerprint": fingerprint(records),
            "fingerprintAlgorithm": "FNV-1a 32-bit; reproducibility check, not a security hash",
            "classificationRule": "Alert when generated score >= threshold; fixed synthetic ground truth",
            "labelBasis": "Same or different invented underlying entity identity; assigned before scoring",
            "provenance": "All records, identity tokens, amounts, risk ratings, scores and labels are synthetic.",
            "limitations": "Generated patterns and scores do not execute a matching engine, candidate generation, or a sanctions determination."}


def cohort(records, channel="All channels", risk="All risk ratings"):
    mask = pd.Series(True, index=records.index)
    if channel != "All channels":
        mask &= records.PaymentChannel.eq(channel)
    if risk != "All risk ratings":
        mask &= records.RiskRating.eq(risk)
    return records.loc[mask].copy()


def outcomes(records, threshold):
    alerted = records.SimilarityScore.ge(threshold)
    positive = records.SyntheticPositive
    return pd.Series(np.select([alerted & positive, alerted & ~positive, ~alerted & positive],
                               ["TP", "FP", "FN"], default="TN"), index=records.index, name="Outcome")


def metrics(records, threshold, minutes=12, hourly_cost=85):
    labels = outcomes(records, threshold)
    counts = labels.value_counts()
    m = {"transactions": len(records), **{k.lower(): int(counts.get(k, 0)) for k in ("TP", "FP", "FN", "TN")}}
    m["highRiskMisses"] = int((labels.eq("FN") & records.RiskRating.eq("High")).sum())
    m["alerts"], m["positives"], m["benign"] = m["tp"] + m["fp"], m["tp"] + m["fn"], m["fp"] + m["tn"]
    m["recall"] = m["tp"] / m["positives"] * 100 if m["positives"] else None
    m["precision"] = m["tp"] / m["alerts"] * 100 if m["alerts"] else None
    m["fpShare"] = m["fp"] / m["alerts"] * 100 if m["alerts"] else None
    m["falsePositiveRate"] = m["fp"] / m["benign"] * 100 if m["benign"] else None
    m["hours"] = m["alerts"] * minutes / 60
    m["cost"] = m["hours"] * hourly_cost
    return m


def transitions(records, baseline, candidate):
    a = records.SimilarityScore.ge(baseline)
    b = records.SimilarityScore.ge(candidate)
    p = records.SyntheticPositive
    return pd.Series(np.select([p & a & ~b, ~p & a & ~b, p & ~a & b, ~p & ~a & b],
                               ["lost", "removed", "recovered", "added"], default="unchanged"),
                     index=records.index, name="Transition")


def compare(records, baseline=70, candidate=85, minutes=12, hourly_cost=85):
    counts = transitions(records, baseline, candidate).value_counts()
    changes = {key: int(counts.get(key, 0)) for key in ("lost", "removed", "recovered", "added", "unchanged")}
    return {"baseline": metrics(records, baseline, minutes, hourly_cost),
            "candidate": metrics(records, candidate, minutes, hourly_cost), "changes": changes,
            "changed": len(records) - changes["unchanged"],
            "fpRemovedPerPositiveLost": changes["removed"] / changes["lost"] if changes["lost"] else None}


def select_cases(records, baseline=70, candidate=85, outcome="All outcomes", transition="All transitions",
                 below=False, band=5, query="", sort="Closest to threshold"):
    labels, changes = outcomes(records, candidate), transitions(records, baseline, candidate)
    selected = pd.Series(True, index=records.index)
    if outcome in ("TP", "FP", "FN", "TN"):
        selected &= labels.eq(outcome)
    elif outcome == "All alerts":
        selected &= labels.isin(["TP", "FP"])
    elif outcome == "All synthetic positives":
        selected &= records.SyntheticPositive
    if transition == "Any changed decision":
        selected &= changes.ne("unchanged")
    elif transition in ("lost", "removed", "recovered", "added", "unchanged"):
        selected &= changes.eq(transition)
    if below:
        selected &= records.SimilarityScore.ge(candidate - band) & records.SimilarityScore.lt(candidate)
    query = str(query).strip()[:80]
    if query:
        selected &= records.TransactionID.str.contains(query, case=False, regex=False) | records.MatchPattern.str.contains(query, case=False, regex=False)
    result = records.loc[selected].copy()
    if sort == "Transaction ID":
        return result.sort_values("TransactionID", kind="stable")
    if sort in ("Score high to low", "Score low to high"):
        return result.sort_values(["SimilarityScore", "TransactionID"], ascending=[sort == "Score low to high", True], kind="stable")
    return result.assign(_distance=(result.SimilarityScore - candidate).abs()).sort_values(["_distance", "TransactionID"], kind="stable").drop(columns="_distance")


def sweep(records, minutes=12):
    return pd.DataFrame([{"Threshold": t, "Alerts": m["alerts"], "Recall": m["recall"], "Missed positives": m["fn"], "Review hours": m["hours"]}
                         for t in range(40, 101) for m in [metrics(records, t, minutes)]])


def annotated(records, baseline, candidate):
    result = records.copy()
    result["BaselineOutcome"] = outcomes(records, baseline)
    result["CandidateOutcome"] = outcomes(records, candidate)
    result["Transition"] = transitions(records, baseline, candidate)
    return result


def csv_bytes(records, baseline=70, candidate=85):
    """Export every supplied record, preserving the previous CSV byte format."""
    header = ["DatasetVersion", "TransactionID", "PaymentChannel", "RiskRating", "AmountCHF", "SyntheticPositive",
              "SimilarityScore", "MatchPattern", "SyntheticEntityToken", "SyntheticCandidateToken", "BaselineThreshold",
              "CandidateThreshold", "BaselineOutcome", "CandidateOutcome", "Transition"]
    result = annotated(records, baseline, candidate)
    output = io.StringIO(newline="")
    writer = csv.writer(output, quoting=csv.QUOTE_ALL, lineterminator="\r\n")
    writer.writerow(header)
    for r in result.itertuples(index=False):
        writer.writerow((VERSION, r.TransactionID, r.PaymentChannel, r.RiskRating, f"{r.AmountCHF:.2f}",
                         "true" if r.SyntheticPositive else "false", f"{r.SimilarityScore:.1f}", r.MatchPattern,
                         r.SyntheticEntityToken, r.SyntheticCandidateToken, baseline, candidate,
                         r.BaselineOutcome, r.CandidateOutcome, r.Transition))
    return ("\ufeff" + output.getvalue().removesuffix("\r\n")).encode("utf-8")
