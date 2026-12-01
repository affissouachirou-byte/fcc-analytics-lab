import json
from pathlib import Path

import pytest

from fcc_lab import cases


@pytest.fixture(scope="session")
def records():
    return cases.generate()


@pytest.fixture(scope="session")
def reference():
    return json.loads((Path(__file__).parent / "fixtures/reference_results.json").read_text())
