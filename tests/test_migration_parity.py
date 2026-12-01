"""Reference data are captured from the prior release; no legacy runtime is needed."""

import hashlib
import json
from pathlib import Path

import pytest

from fcc_lab import cases, simulation

REFERENCE = json.loads((Path(__file__).parent / "fixtures/reference_results.json").read_text())


def equivalent(actual, expected):
    if isinstance(expected, dict):
        assert set(actual) == set(expected)
        for key in expected:
            equivalent(actual[key], expected[key])
    elif isinstance(expected, list):
        assert len(actual) == len(expected)
        for first, second in zip(actual, expected):
            equivalent(first, second)
    elif isinstance(expected, bool) or expected is None or isinstance(expected, str):
        assert actual == expected
    else:
        assert actual == pytest.approx(expected, rel=1e-10, abs=1e-7)


@pytest.mark.parametrize("example", REFERENCE["simulations"], ids=lambda p: f"scenario-{p['params'].get('threshold', 'default')}")
def test_simulation_matches_prior_release(example):
    equivalent(simulation.calculate(example["params"]), example["expected"])


@pytest.mark.parametrize("example", REFERENCE["caseMetrics"], ids=lambda p: f"threshold-{p['threshold']}")
def test_case_metrics_match_at_every_supported_threshold(records, example):
    equivalent(cases.metrics(records, example["threshold"]), example["expected"])


def test_full_50000_record_export_is_byte_identical(records):
    assert hashlib.sha256(cases.csv_bytes(records)).hexdigest() == REFERENCE["fullCsvSha256"]


def test_dataset_identity_and_decision_transitions_match(records):
    assert cases.fingerprint(records) == REFERENCE["dataset"]["fingerprint"]
    equivalent(cases.compare(records), REFERENCE["comparison"])
