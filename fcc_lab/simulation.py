"""Aggregate screening scenarios. All inputs and outputs are synthetic."""

from copy import deepcopy
from math import exp, floor, isfinite, log


CHANNELS = (
    {"id": "swift", "name": "SWIFT", "weight": 35, "noise": 1.3, "risk": 1.35},
    {"id": "sepa", "name": "SEPA", "weight": 25, "noise": 0.7, "risk": 0.7},
    {"id": "ach", "name": "ACH", "weight": 20, "noise": 0.8, "risk": 0.85},
    {"id": "internal", "name": "Internal", "weight": 15, "noise": 0.45, "risk": 0.4},
    {"id": "trade", "name": "Trade Finance", "weight": 5, "noise": 1.8, "risk": 2.6},
)
DEFAULTS = {
    "transactions": 1_000_000, "referenceAlerts": 20_000, "fpShare": 95.0,
    "threshold": 70, "referenceRecall": 92.0, "highRiskShare": 15.0,
    "riskMultiplier": 1.0, "reviewMinutes": 12.0, "hourlyCost": 85.0,
    "analysts": 30,
    "channels": {c["id"]: {"enabled": True, "weight": c["weight"]} for c in CHANNELS},
}


def rounded(value: float) -> int:
    """Round positive counts half up, preserving the original lab's convention."""
    return floor(value + 0.5)


def bounded(value, minimum, maximum, default):
    try:
        number = float(value)
    except (ValueError, TypeError):
        number = float(default)
    if not isfinite(number):
        number = float(default)
    return min(maximum, max(minimum, number))


def normalize(raw=None) -> dict:
    raw = raw if isinstance(raw, dict) else {}
    p = deepcopy(DEFAULTS)
    p["transactions"] = rounded(bounded(raw.get("transactions"), 100_000, 5_000_000, p["transactions"]))
    p["referenceAlerts"] = rounded(bounded(raw.get("referenceAlerts"), 100, min(200_000, p["transactions"] * .3), p["referenceAlerts"]))
    limits = {
        "fpShare": (50, 99.9), "threshold": (40, 95), "referenceRecall": (75, 99.5),
        "highRiskShare": (0, 70), "riskMultiplier": (.25, 3), "reviewMinutes": (2, 45),
        "hourlyCost": (40, 200), "analysts": (1, 100),
    }
    for key, (lower, upper) in limits.items():
        p[key] = bounded(raw.get(key), lower, upper, p[key])
    for key in ("threshold", "analysts"):
        p[key] = rounded(p[key])
    raw_channels = raw.get("channels", {})
    if not isinstance(raw_channels, dict):
        raw_channels = {}
    for c in CHANNELS:
        item = raw_channels.get(c["id"])
        if isinstance(item, dict):
            p["channels"][c["id"]] = {
                "enabled": item.get("enabled") is not False,
                "weight": bounded(item.get("weight"), 1, 80, c["weight"]),
            }
    if not any(c["enabled"] for c in p["channels"].values()):
        p["channels"]["swift"]["enabled"] = True
    return p


def allocate(total: int, shares: list[float]) -> list[int]:
    """Largest-remainder allocation keeps integer channel totals reconciled."""
    values = [total * share for share in shares]
    counts = [floor(value) for value in values]
    order = sorted(range(len(shares)), key=lambda i: -(values[i] - counts[i]))
    for i in range(total - sum(counts)):
        counts[order[i % len(order)]] += 1
    return counts


def sigmoid(value):
    return 1 / (1 + exp(-value))


def logit(probability):
    return log(probability / (1 - probability))


def calculate(raw=None) -> dict:
    p = normalize(raw)
    weight_sum = sum(p["channels"][c["id"]]["weight"] for c in CHANNELS if p["channels"][c["id"]]["enabled"])
    shares = [p["channels"][c["id"]]["weight"] / weight_sum if p["channels"][c["id"]]["enabled"] else 0 for c in CHANNELS]
    transaction_counts = allocate(p["transactions"], shares)
    noise_norm = sum(c["weight"] / 100 * c["noise"] for c in CHANNELS)
    risk_norm = sum(c["weight"] / 100 * c["risk"] for c in CHANNELS)
    fp_share = p["fpShare"] / 100
    reference_recall = p["referenceRecall"] / 100
    risk_scale = p["riskMultiplier"] * (1 + 2 * p["highRiskShare"] / 100) / 1.3
    sensitivity = sigmoid(logit(reference_recall) - (p["threshold"] - 70) / 9)
    channels, saturation = [], False
    for i, c in enumerate(CHANNELS):
        base_prevalence = p["referenceAlerts"] * (1 - fp_share) / reference_recall * c["risk"] / risk_norm / p["transactions"]
        prevalence = min(.8, base_prevalence * risk_scale)
        saturation = saturation or base_prevalence * risk_scale > .8
        base_fpr = min(.98, p["referenceAlerts"] * fp_share * c["noise"] / noise_norm / (p["transactions"] * (1 - base_prevalence)))
        fpr = sigmoid(logit(base_fpr) - (p["threshold"] - 70) / 8)
        tx = transaction_counts[i]
        positives = rounded(tx * prevalence)
        benign = tx - positives
        tp = rounded(positives * sensitivity)
        fp = rounded(benign * fpr)
        alerts = tp + fp
        channels.append({
            "id": c["id"], "name": c["name"], "enabled": p["channels"][c["id"]]["enabled"],
            "share": shares[i], "transactions": tx, "positives": positives, "benign": benign,
            "tp": tp, "fp": fp, "fn": positives - tp, "tn": benign - fp, "alerts": alerts,
            "alertRate": alerts / tx * 1000 if tx else 0,
            "fpShare": fp / alerts * 100 if alerts else 0,
        })
    totals = {key: sum(c[key] for c in channels) for key in ("transactions", "positives", "benign", "tp", "fp", "fn", "tn", "alerts")}
    alerts, positives, benign = totals["alerts"], totals["positives"], totals["benign"]
    hours = alerts * p["reviewMinutes"] / 60
    capacity = p["analysts"] * 140
    return {
        "params": p, "channels": channels, **totals, "riskScale": risk_scale, "saturation": saturation,
        "fpShare": totals["fp"] / alerts * 100 if alerts else None,
        "precision": totals["tp"] / alerts * 100 if alerts else None,
        "recall": totals["tp"] / positives * 100 if positives else None,
        "falsePositiveRate": totals["fp"] / benign * 100 if benign else None,
        "alertRate": alerts / totals["transactions"] * 1000,
        "prevalence": positives / totals["transactions"] * 100,
        "highRiskMisses": rounded(totals["fn"] * (3 * p["highRiskShare"] / 100) / (1 + 2 * p["highRiskShare"] / 100)),
        "hours": hours, "cost": hours * p["hourlyCost"], "capacity": capacity,
        "utilization": hours / capacity * 100, "requiredAnalysts": hours / 140,
        "backlogHours": max(0, hours - capacity),
    }


def curve(raw=None) -> list[dict]:
    p = normalize(raw)
    return [{"threshold": t, **{key: m[key] for key in ("alerts", "recall", "fn", "fpShare")}}
            for t in range(40, 96) for m in [calculate({**p, "threshold": t})]]


def preset(raw, name):
    changes = {"Reference": {"threshold": 70, "riskMultiplier": 1},
               "Reduce workload": {"threshold": 85}, "Widen coverage": {"threshold": 55},
               "Risk stress": {"threshold": 70, "riskMultiplier": 2}}
    return normalize({**normalize(raw), **changes.get(name, {})})
