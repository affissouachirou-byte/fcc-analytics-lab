"""Portable session settings. Only model configuration is accepted, never records."""

from copy import deepcopy
import json
import uuid

from . import cases, simulation as sim

CASE_DEFAULTS = {
    "baseline": 70, "candidate": 85, "minutes": 12, "hourly_cost": 85,
    "channel": "All channels", "risk": "All risk ratings", "outcome": "All outcomes",
    "transition": "All transitions", "below": False, "band": 5, "query": "",
    "sort": "Closest to threshold",
}


def normalize_case(raw=None):
    raw = raw if isinstance(raw, dict) else {}
    result = deepcopy(CASE_DEFAULTS)
    for key, limits in {"baseline": (40, 100), "candidate": (40, 100), "minutes": (2, 45),
                        "hourly_cost": (40, 200), "band": (1, 20)}.items():
        result[key] = int(sim.bounded(raw.get(key), *limits, result[key]))
    choices = {"channel": ["All channels"] + [c["name"] for c in sim.CHANNELS], "risk": ["All risk ratings", "High", "Standard"],
               "outcome": ["All outcomes", "All alerts", "All synthetic positives", "TP", "FP", "FN", "TN"],
               "transition": ["All transitions", "Any changed decision", "lost", "removed", "recovered", "added", "unchanged"],
               "sort": ["Closest to threshold", "Score high to low", "Score low to high", "Transaction ID"]}
    for key, allowed in choices.items():
        if raw.get(key) in allowed:
            result[key] = raw[key]
    result["below"] = raw.get("below") is True
    result["query"] = str(raw.get("query", ""))[:80]
    return result


def read_backup(content: bytes):
    if len(content) > 1_000_000:
        raise ValueError("Settings file is too large.")
    try:
        raw = json.loads(content)
    except (ValueError, UnicodeError) as error:
        raise ValueError("Invalid settings JSON.") from error
    if not isinstance(raw, dict) or raw.get("format") != "fcc-lab-python-1" or raw.get("datasetVersion") != cases.VERSION:
        raise ValueError("This is not a compatible lab settings file.")
    simulation = raw.get("simulation", {})
    if not isinstance(simulation, dict) or not isinstance(simulation.get("saved", []), list):
        raise ValueError("Invalid simulation settings.")
    snapshots = [{"id": uuid.uuid4().hex, "name": str(s.get("name", "Scenario")).strip()[:48] or "Scenario", "params": sim.normalize(s.get("params"))}
                 for s in simulation.get("saved", [])[:4] if isinstance(s, dict)]
    return {"case": normalize_case(raw.get("case")), "simulation": {
        "current": sim.normalize(simulation.get("current")), "baseline": sim.normalize(simulation.get("baseline")), "saved": snapshots}}


def scenario_csv(scenarios):
    """Keep full assumptions in exports and protect spreadsheet scenario labels."""
    import pandas as pd
    rows = []
    for item in scenarios:
        metrics = sim.calculate(item["params"])
        params = metrics["params"]
        name = str(item["name"])
        if name.lstrip().startswith(("=", "+", "-", "@")):
            name = "'" + name
        row = {"Scenario": name, **{k: v for k, v in params.items() if k != "channels"},
               **{key: metrics[key] for key in ("alerts", "tp", "fp", "fn", "tn", "recall", "precision", "falsePositiveRate", "hours", "cost", "utilization")}}
        for channel in metrics["channels"]:
            row[channel["name"] + " enabled"] = channel["enabled"]
            row[channel["name"] + " share pct"] = channel["share"] * 100
        rows.append(row)
    return pd.DataFrame(rows).to_csv(index=False).encode("utf-8-sig")
