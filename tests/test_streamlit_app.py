from pathlib import Path

import pytest
from streamlit.testing.v1 import AppTest

ENTRYPOINT = Path(__file__).parents[1] / "streamlit_app.py"


@pytest.fixture
def app():
    result = AppTest.from_file(ENTRYPOINT, default_timeout=60).run()
    assert not result.exception
    return result


def healthy(app):
    assert not app.exception, [error.value for error in app.exception]


def simulation(app):
    app.radio(key="workspace").set_value("Population simulation").run()
    healthy(app)
    return app


def test_initial_case_metrics(app):
    assert [(m.label, m.value) for m in app.metric][:6] == [
        ("Alert volume", "742"), ("False positives", "661"), ("Missed positives", "69"),
        ("Recall", "54.0%"), ("Precision", "10.9%"), ("Review hours", "148.4")]


def test_threshold_change_recalculates_real_streamlit_widgets(app):
    app.slider(key="case_candidate").set_value(70).run()
    healthy(app)
    assert app.metric[0].value == "1,526" and app.metric[2].value == "35"
    assert any("thresholds are equal" in message.value for message in app.success)


def test_clicking_missed_positives_sets_filter_and_records(app):
    app.button(key="inspect_fn").click().run()
    healthy(app)
    assert app.selectbox(key="case_outcome").value == "FN"
    assert any("69 matching records" in caption.value for caption in app.caption)


def test_transition_inspection_and_empty_search(app):
    app.button(key="transition_lost").click().run()
    assert app.selectbox(key="case_transition").value == "lost"
    assert any("34 matching records" in caption.value for caption in app.caption)
    app.text_input(key="case_query").set_value("no-such-record").run()
    healthy(app)
    assert any("No records match" in message.value for message in app.warning)


def test_cohort_filter_and_score_band(app):
    app.selectbox(key="case_channel").set_value("Trade Finance").run()
    app.selectbox(key="case_risk").set_value("High").run()
    app.checkbox(key="case_below").check().run()
    healthy(app)
    assert not app.number_input(key="case_band").disabled
    assert any("scores ≥ 80 and < 85" in caption.value for caption in app.caption)


def test_case_reset_restores_defaults(app):
    app.slider(key="case_candidate").set_value(95).run()
    app.button(key="reset_case").click().run()
    healthy(app)
    assert app.slider(key="case_candidate").value == 85
    assert app.selectbox(key="case_outcome").value == "All outcomes"


def test_case_record_explanation_is_visible(app):
    app.button(key="inspect_fn").click().run()
    healthy(app)
    assert any("84.9" in message.value for message in app.markdown)
    assert any("Labels were assigned before scoring" in message.value for message in app.caption)


def test_simulation_defaults_and_threshold(app):
    simulation(app)
    assert app.metric[0].value == "20,000"
    app.slider(key="sim_threshold").set_value(85).run()
    healthy(app)
    assert app.metric[0].value == "3,714"


def test_simulation_settings_survive_mode_switches(app):
    simulation(app)
    app.slider(key="sim_threshold").set_value(90).run()
    app.radio(key="workspace").set_value("Case analysis").run()
    app.radio(key="workspace").set_value("Population simulation").run()
    healthy(app)
    assert app.slider(key="sim_threshold").value == 90


def test_simulation_volume_clamps_reference_alerts(app):
    simulation(app)
    app.number_input(key="sim_referenceAlerts").set_value(150000).run()
    app.number_input(key="sim_transactions").set_value(100000).run()
    healthy(app)
    assert app.number_input(key="sim_referenceAlerts").value == 30000


def test_last_channel_cannot_be_disabled(app):
    simulation(app)
    for channel in ("sepa", "ach", "internal", "trade", "swift"):
        app.checkbox(key="sim_enabled_" + channel).uncheck().run()
    healthy(app)
    assert app.checkbox(key="sim_enabled_swift").value


def test_saved_scenarios_limit_and_frozen_values(app):
    simulation(app)
    app.slider(key="sim_threshold").set_value(85).run()
    save = next(button for button in app.button if button.label == "Save scenario")
    save.click().run()
    app.slider(key="sim_threshold").set_value(55).run()
    assert app.session_state["_sim_saved"][0]["params"]["threshold"] == 85
    for _ in range(3):
        next(button for button in app.button if button.label == "Save scenario").click().run()
    healthy(app)
    assert len(app.session_state["_sim_saved"]) == 4
    assert next(button for button in app.button if button.label == "Save scenario").disabled


def test_capture_restore_load_and_remove_scenario(app):
    simulation(app)
    app.slider(key="sim_threshold").set_value(85).run()
    next(b for b in app.button if b.label == "Use current as baseline").click().run()
    next(b for b in app.button if b.label == "Save scenario").click().run()
    snapshot = app.session_state["_sim_saved"][0]
    app.slider(key="sim_threshold").set_value(55).run()
    app.selectbox(key="sim_scenario_pick").set_value(snapshot["id"]).run()
    next(b for b in app.button if b.label == "Load selected scenario").click().run()
    healthy(app)
    assert app.slider(key="sim_threshold").value == 85
    next(b for b in app.button if b.label == "Remove selected scenario").click().run()
    healthy(app)
    assert app.session_state["_sim_saved"] == []


def test_reset_inputs_keeps_frozen_baseline_and_scenarios(app):
    simulation(app)
    app.slider(key="sim_threshold").set_value(85).run()
    next(b for b in app.button if b.label == "Use current as baseline").click().run()
    next(b for b in app.button if b.label == "Save scenario").click().run()
    next(b for b in app.button if b.label == "Reset simulation inputs").click().run()
    healthy(app)
    assert app.slider(key="sim_threshold").value == 70
    assert app.session_state["_sim_baseline"]["threshold"] == 85
    assert len(app.session_state["_sim_saved"]) == 1


def test_zero_alert_candidate_handles_undefined_precision(app):
    app.slider(key="case_candidate").set_value(100).run()
    healthy(app)
    assert app.metric[0].value == "0" and app.metric[4].value == "—"


def test_sessions_do_not_share_scenario_snapshots(app):
    simulation(app)
    next(b for b in app.button if b.label == "Save scenario").click().run()
    other = AppTest.from_file(ENTRYPOINT, default_timeout=60).run()
    assert other.session_state["_sim_saved"] == []
