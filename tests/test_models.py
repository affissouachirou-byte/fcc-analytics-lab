from copy import deepcopy
import io
import json
import random

import pandas as pd
import pytest

from fcc_lab import cases, simulation as sim
from fcc_lab.settings import CASE_DEFAULTS, normalize_case, read_backup, scenario_csv


def test_record_identity_labels_and_scores_are_consistent(records):
    assert len(records) == 50000
    assert records.TransactionID.is_unique
    assert records.SyntheticPositive.sum() == 150
    assert (records.SyntheticEntityToken.eq(records.SyntheticCandidateToken) == records.SyntheticPositive).all()
    assert records.SimilarityScore.between(0, 99.9).all()
    assert records.AmountCHF.gt(0).all()


def test_generator_is_deterministic_and_seed_sensitive():
    pd.testing.assert_frame_equal(cases.generate(100, 1), cases.generate(100, 1))
    assert cases.fingerprint(cases.generate(100, 1)) != cases.fingerprint(cases.generate(100, 2))


@pytest.mark.parametrize("size", [-1, 100001, 1.5])
def test_generator_rejects_invalid_sizes(size):
    with pytest.raises(ValueError):
        cases.generate(size)


@pytest.mark.parametrize("outcome", ["TP", "FP", "FN", "TN", "All alerts", "All synthetic positives"])
def test_outcome_filters_reconcile_with_metrics(records, outcome):
    m = cases.metrics(records, 85)
    key = {"All alerts": "alerts", "All synthetic positives": "positives"}.get(outcome, outcome.lower())
    assert len(cases.select_cases(records, outcome=outcome)) == m[key]


@pytest.mark.parametrize("transition", ["lost", "removed", "recovered", "added", "unchanged"])
def test_transition_filters_reconcile_with_comparison(records, transition):
    assert len(cases.select_cases(records, transition=transition)) == cases.compare(records)["changes"][transition]


def test_filtering_and_scoring_do_not_mutate_ground_truth(records):
    original = records.copy(deep=True)
    subset = cases.cohort(records, "SWIFT", "High")
    assert subset.PaymentChannel.eq("SWIFT").all() and subset.RiskRating.eq("High").all()
    cases.compare(subset, 85, 55)
    cases.select_cases(records, outcome="FN", query="Token", sort="Score high to low")
    pd.testing.assert_frame_equal(records, original)


def test_below_threshold_band_has_precise_boundaries(records):
    selected = cases.select_cases(records, candidate=85, below=True, band=5)
    assert selected.SimilarityScore.ge(80).all()
    assert selected.SimilarityScore.lt(85).all()


def test_inclusive_boundary_and_zero_denominators():
    sample = cases.generate(2)
    sample["SimilarityScore"] = [70., 69.9]
    sample["SyntheticPositive"] = [True, False]
    assert cases.outcomes(sample, 70).tolist() == ["TP", "TN"]
    empty = sample.iloc[0:0]
    assert cases.metrics(empty, 70)["recall"] is None
    assert cases.metrics(sample, 100)["precision"] is None


def test_csv_includes_all_selected_records_and_provenance(records):
    selected = cases.select_cases(records, transition="lost")
    loaded = pd.read_csv(io.BytesIO(cases.csv_bytes(selected)))
    assert len(loaded) == 34
    assert loaded.Transition.eq("lost").all()
    assert loaded.DatasetVersion.eq(cases.VERSION).all()
    assert loaded.SyntheticPositive.all()


def test_direction_and_equal_threshold_comparisons(records):
    up, down = cases.compare(records, 70, 85), cases.compare(records, 85, 70)
    assert up["changes"]["lost"] == down["changes"]["recovered"] == 34
    assert up["changes"]["removed"] == down["changes"]["added"] == 750
    assert cases.compare(records, 70, 70)["changed"] == 0


def test_500_population_combinations_reconcile():
    rng = random.Random(2026)
    for _ in range(500):
        p = {"transactions": rng.randint(100000, 5000000), "referenceAlerts": rng.randint(100, 200000),
             "threshold": rng.randint(40, 95), "fpShare": rng.uniform(50, 99.9),
             "referenceRecall": rng.uniform(75, 99.5), "riskMultiplier": rng.uniform(.25, 3),
             "highRiskShare": rng.uniform(0, 70), "channels": {c["id"]: {"enabled": rng.random() > .4, "weight": rng.uniform(1, 80)} for c in sim.CHANNELS}}
        m = sim.calculate(p)
        assert m["tp"] + m["fp"] + m["fn"] + m["tn"] == m["transactions"]
        assert sum(c["transactions"] for c in m["channels"]) == m["transactions"]
        assert all(c[k] >= 0 for c in m["channels"] for k in ("tp", "fp", "fn", "tn"))


def test_simulation_validation_and_capacity():
    p = sim.normalize({"transactions": -1, "referenceAlerts": 99999999, "channels": {c["id"]: {"enabled": False} for c in sim.CHANNELS}})
    assert p["transactions"] == 100000 and p["referenceAlerts"] == 30000
    assert p["channels"]["swift"]["enabled"]
    m = sim.calculate({**sim.DEFAULTS, "analysts": 1})
    assert m["backlogHours"] == 3860


def test_risk_capacity_and_cost_are_independently_explainable():
    a = sim.calculate()
    risk = sim.calculate({**sim.DEFAULTS, "riskMultiplier": 2})
    cost = sim.calculate({**sim.DEFAULTS, "reviewMinutes": 24, "hourlyCost": 170})
    assert risk["positives"] > a["positives"]
    assert abs(risk["recall"] - a["recall"]) < .15
    assert cost["alerts"] == a["alerts"] and cost["cost"] == 4 * a["cost"]


def test_presets_and_normalization_do_not_mutate_inputs():
    p = deepcopy(sim.DEFAULTS)
    changed = sim.preset(p, "Reduce workload")
    changed["channels"]["swift"]["weight"] = 1
    assert p == sim.DEFAULTS and changed["threshold"] == 85


def test_settings_round_trip_preserves_model_configuration():
    payload = {"format": "fcc-lab-python-1", "datasetVersion": cases.VERSION,
               "case": {**CASE_DEFAULTS, "candidate": 90}, "simulation": {"current": sim.DEFAULTS, "baseline": sim.DEFAULTS,
               "saved": [{"name": "Saved", "params": {**sim.DEFAULTS, "threshold": 85}}]}}
    restored = read_backup(json.dumps(payload).encode())
    assert restored["case"]["candidate"] == 90
    assert restored["simulation"]["saved"][0]["params"]["threshold"] == 85


@pytest.mark.parametrize("content", [b"invalid json", b"[]", b'{"format":"unknown"}', b"x" * 1000001])
def test_invalid_settings_are_rejected(content):
    with pytest.raises(ValueError):
        read_backup(content)


def test_case_settings_clamp_untrusted_values():
    p = normalize_case({"candidate": 10000, "channel": "unknown", "query": "x" * 1000})
    assert p["candidate"] == 100 and p["channel"] == "All channels" and len(p["query"]) == 80


def test_scenario_csv_has_assumptions_and_safe_labels():
    content = scenario_csv([{"name": "=SUM(1,2)", "params": sim.DEFAULTS}])
    frame = pd.read_csv(io.BytesIO(content))
    assert frame.iloc[0].Scenario.startswith("'")
    assert {"referenceAlerts", "riskMultiplier", "SWIFT share pct", "reviewMinutes"}.issubset(frame.columns)
