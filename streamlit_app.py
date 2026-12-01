"""Run with: streamlit run streamlit_app.py"""

from copy import deepcopy
import json
import math
import uuid

import pandas as pd
import streamlit as st

from fcc_lab import cases, simulation as sim
from fcc_lab.settings import CASE_DEFAULTS, read_backup, scenario_csv


st.set_page_config(page_title="FCC Analytics Lab", page_icon="🧪", layout="wide")

TRANSITION_NAMES = {"lost": "TP → FN · newly missed", "removed": "FP → TN · FP removed",
                    "recovered": "FN → TP · recovered", "added": "TN → FP · added FP",
                    "unchanged": "Unchanged decisions"}
OUTCOME_NAMES = {"TP": "True positives · TP", "FP": "False positives · FP",
                 "FN": "Missed positives · FN", "TN": "True negatives · TN"}


def number(value, places=0):
    return "—" if value is None else f"{value:,.{places}f}"


def percentage(value):
    return "—" if value is None else f"{value:.1f}%"


def json_bytes(value):
    return json.dumps(value, indent=2, allow_nan=False).encode("utf-8")


@st.cache_data(show_spinner=False)
def benchmark():
    data = cases.generate()
    return data, cases.manifest(data)


@st.cache_data(show_spinner=False)
def case_csv(data, baseline, candidate):
    return cases.csv_bytes(data, baseline, candidate)


@st.cache_data(show_spinner=False)
def case_sweep(data, minutes):
    return cases.sweep(data, minutes)


def seed_case():
    saved = st.session_state.get("_case_config", CASE_DEFAULTS)
    for field, default in CASE_DEFAULTS.items():
        st.session_state.setdefault("case_" + field, saved.get(field, default))


def case_config():
    return {field: st.session_state["case_" + field] for field in CASE_DEFAULTS}


def reset_case():
    st.session_state["_case_config"] = deepcopy(CASE_DEFAULTS)
    for field, value in CASE_DEFAULTS.items():
        st.session_state["case_" + field] = value
    st.session_state["_case_page"] = 1
    st.session_state.pop("case_record", None)


def reset_case_page():
    st.session_state["_case_page"] = 1
    st.session_state.pop("case_record", None)


def inspect_cases(outcome="All outcomes", transition="All transitions"):
    for field, value in {"outcome": outcome, "transition": transition, "below": False, "band": 5,
                         "query": "", "sort": "Closest to threshold"}.items():
        st.session_state["case_" + field] = value
    reset_case_page()


def change_case_page(direction, pages):
    st.session_state["_case_page"] = max(1, min(pages, st.session_state.get("_case_page", 1) + direction))
    st.session_state.pop("case_record", None)


def charts(frame, threshold_column="Threshold"):
    left, right = st.columns(2)
    indexed = frame.set_index(threshold_column)
    with left:
        st.markdown("**Alert workload across thresholds**")
        st.line_chart(indexed[["Alerts"]], color="#15836d", height=260)
    with right:
        st.markdown("**Detection recall across thresholds (%)**")
        st.line_chart(indexed[["Recall"]], color="#6273b8", height=260)


def case_view():
    seed_case()
    data, manifest = benchmark()
    st.subheader("One dataset. Every decision traceable.")
    st.caption(f"{cases.VERSION} · {len(data):,} records · seed {cases.SEED} · {manifest['fingerprint']}")
    st.info("Start with baseline 70 and candidate 85. Inspect newly missed positives to see the exact records affected. Labels and scores remain fixed.")
    st.button("Reset case analysis", key="reset_case", on_click=reset_case)
    a, b, effort = st.columns([2, 2, 1])
    with a:
        st.slider("Baseline A threshold", 40, 100, key="case_baseline", on_change=reset_case_page, persist_state="session")
    with b:
        st.slider("Candidate B threshold", 40, 100, key="case_candidate", on_change=reset_case_page, persist_state="session")
    with effort:
        st.number_input("Minutes per alert", 2, 45, key="case_minutes", persist_state="session")
        st.number_input("Cost per hour · CHF", 40, 200, key="case_hourly_cost", persist_state="session")
    channel, risk = st.columns(2)
    channel.selectbox("Analysis channel", ["All channels"] + [c["name"] for c in sim.CHANNELS], key="case_channel", on_change=reset_case_page, persist_state="session")
    risk.selectbox("Analysis risk rating", ["All risk ratings", "High", "Standard"], key="case_risk", on_change=reset_case_page, persist_state="session")
    p = case_config()
    scope = cases.cohort(data, p["channel"], p["risk"])
    comparison = cases.compare(scope, p["baseline"], p["candidate"], p["minutes"], p["hourly_cost"])
    current = comparison["candidate"]
    st.caption(f"Shared analysis cohort: {len(scope):,} records · {current['positives']:,} synthetic positives. Alert when score ≥ threshold.")
    kpis = [
        ("Alert volume", number(current["alerts"]), "All alerts", "Inspect alerts", "inspect_alerts"),
        ("False positives", number(current["fp"]), "FP", "Inspect false positives", "inspect_fp"),
        ("Missed positives", number(current["fn"]), "FN", "Inspect missed positives", "inspect_fn"),
        ("Recall", percentage(current["recall"]), "All synthetic positives", "Inspect positives", "inspect_positive"),
        ("Precision", percentage(current["precision"]), "All alerts", "Inspect alert quality", "inspect_precision"),
        ("Review hours", number(current["hours"], 1), "All alerts", "Inspect workload", "inspect_hours"),
    ]
    for column, (label, value, outcome, button, key) in zip(st.columns(6), kpis):
        column.metric(label, value)
        column.button(button, key=key, on_click=inspect_cases, kwargs={"outcome": outcome})
    st.caption(f"Candidate FP share: {percentage(current['fpShare'])} · statistical FP rate: {percentage(current['falsePositiveRate'])} · high-risk missed positives: {current['highRiskMisses']} · illustrative cost: CHF {current['cost']:,.2f}")
    charts(case_sweep(scope, p["minutes"]))
    st.subheader("Which decisions change?")
    change_definitions = [("removed", "False positives removed"), ("lost", "Newly missed positives"),
                          ("recovered", "Recovered positives"), ("added", "Added false positives")]
    for column, (key, label) in zip(st.columns(4), change_definitions):
        column.metric(label, comparison["changes"][key])
        column.button("Inspect " + label.lower(), key="transition_" + key, on_click=inspect_cases, kwargs={"transition": key})
    a_metrics, b_metrics = comparison["baseline"], comparison["candidate"]
    if p["candidate"] == p["baseline"]:
        st.success("The thresholds are equal. Every record keeps the same decision.")
    elif p["candidate"] > p["baseline"]:
        st.info(f"{comparison['changes']['removed']:,} false positives removed with {comparison['changes']['lost']:,} newly missed positives. Review demand falls by {a_metrics['hours'] - b_metrics['hours']:,.1f} hours. The positive population remains {b_metrics['positives']:,}.")
    else:
        st.info(f"{comparison['changes']['recovered']:,} positives recovered with {comparison['changes']['added']:,} added false positives. Review demand rises by {b_metrics['hours'] - a_metrics['hours']:,.1f} hours. The positive population remains {b_metrics['positives']:,}.")
    metric_names = {"positives": "Synthetic positives · fixed", "alerts": "Alerts", "tp": "True positives", "fp": "False positives",
                    "fn": "Missed positives", "fpShare": "FP share (%)", "precision": "Precision (%)", "recall": "Recall (%)",
                    "falsePositiveRate": "Statistical FP rate (%)", "hours": "Review hours", "cost": "Illustrative cost (CHF)"}
    table = []
    for key, label in metric_names.items():
        av, bv = a_metrics[key], b_metrics[key]
        table.append({"Metric": label, f"Baseline {p['baseline']}": av, f"Candidate {p['candidate']}": bv,
                      "Change B − A": bv - av if av is not None and bv is not None else None})
    st.dataframe(pd.DataFrame(table), hide_index=True, width="stretch")
    with st.expander("Inspect changes by channel"):
        changes = []
        for name, group in scope.groupby("PaymentChannel", sort=False):
            changed = cases.compare(group, p["baseline"], p["candidate"])["changes"]
            changes.append({"Channel": name, "Records": len(group), **changed})
        st.dataframe(pd.DataFrame(changes), hide_index=True, width="stretch")
    st.subheader("Synthetic case explorer")
    filters = st.columns(4)
    filters[0].selectbox("Candidate outcome", ["All outcomes", "All alerts", "All synthetic positives", "TP", "FP", "FN", "TN"], format_func=lambda x: OUTCOME_NAMES.get(x, x), key="case_outcome", on_change=reset_case_page, persist_state="session")
    filters[1].selectbox("Decision change", ["All transitions", "Any changed decision"] + list(TRANSITION_NAMES), format_func=lambda x: TRANSITION_NAMES.get(x, x), key="case_transition", on_change=reset_case_page, persist_state="session")
    filters[2].text_input("Find case ID or pattern", max_chars=80, key="case_query", on_change=reset_case_page, persist_state="session")
    filters[3].selectbox("Sort records", ["Closest to threshold", "Score high to low", "Score low to high", "Transaction ID"], key="case_sort", on_change=reset_case_page, persist_state="session")
    band_controls = st.columns([3, 1, 1])
    band_controls[0].checkbox("Inspect cases immediately below candidate B", key="case_below", on_change=reset_case_page, persist_state="session")
    band_controls[1].number_input("Score band", 1, 20, key="case_band", disabled=not st.session_state.case_below, on_change=reset_case_page, persist_state="session")
    band_controls[2].button("Clear explorer filters", on_click=inspect_cases)
    p = case_config()
    st.session_state["_case_config"] = deepcopy(p)
    selected = cases.select_cases(scope, **{key: p[key] for key in ("baseline", "candidate", "outcome", "transition", "below", "band", "query", "sort")})
    if p["below"]:
        st.caption(f"Inspecting scores ≥ {p['candidate'] - p['band']} and < {p['candidate']}. This is complete synthetic band inspection, not production BTL sampling or methodology validation.")
    st.caption(f"{len(selected):,} matching records within {len(scope):,} cohort records. Explorer filters do not change the KPIs.")
    pages = max(1, math.ceil(len(selected) / 25))
    page = min(pages, max(1, st.session_state.get("_case_page", 1)))
    st.session_state["_case_page"] = page
    shown = selected.iloc[(page - 1) * 25:page * 25]
    display = cases.annotated(shown, p["baseline"], p["candidate"])
    display_columns = ["TransactionID", "PaymentChannel", "RiskRating", "SimilarityScore", "SyntheticPositive", "BaselineOutcome", "CandidateOutcome", "MatchPattern"]
    st.dataframe(display[display_columns], hide_index=True, width="stretch")
    pagination = st.columns([3, 1, 1])
    pagination[0].caption(f"Page {page} / {pages} · showing {len(shown)} of {len(selected):,} matching records")
    pagination[1].button("Previous", disabled=page <= 1, on_click=change_case_page, args=(-1, pages))
    pagination[2].button("Next", disabled=page >= pages, on_click=change_case_page, args=(1, pages))
    if len(shown):
        selected_id = st.selectbox("Inspect a record from this page", shown.TransactionID.tolist(), key="case_record", persist_state="session")
        row = shown.loc[shown.TransactionID.eq(selected_id)].iloc[0]
        selected_record = cases.annotated(shown.loc[shown.TransactionID.eq(selected_id)], p["baseline"], p["candidate"]).iloc[0]
        with st.container(border=True):
            st.markdown(f"**{selected_id} · synthetic case**")
            st.write(f"{row.PaymentChannel} · {row.RiskRating} risk · score {row.SimilarityScore:.1f} · CHF {row.AmountCHF:,.2f}")
            st.write(f"Baseline {p['baseline']}: **{selected_record.BaselineOutcome}** · Candidate {p['candidate']}: **{selected_record.CandidateOutcome}** · {TRANSITION_NAMES[selected_record.Transition]}")
            st.write(f"The score is {'at or above' if row.SimilarityScore >= p['candidate'] else 'below'} the candidate threshold. The fixed synthetic label is {'positive' if row.SyntheticPositive else 'benign'}.")
            st.caption("Label basis: the invented identities are " + ("the same." if row.SyntheticPositive else "different.") + " Labels were assigned before scoring; pattern annotations are not actual matching-engine outputs.")
            st.code(f"Entity:    {row.SyntheticEntityToken}\nCandidate: {row.SyntheticCandidateToken}", language=None)
    else:
        st.warning("No records match. Clear explorer filters or widen the analysis cohort.")
    exports = st.columns(4)
    exports[0].download_button("Download full dataset", case_csv(data, p["baseline"], p["candidate"]), "fcc-synthetic-cases-all.csv", "text/csv")
    exports[1].download_button("Export filtered cases", case_csv(selected, p["baseline"], p["candidate"]), "fcc-synthetic-cases-filtered.csv", "text/csv", disabled=selected.empty)
    exports[2].download_button("Dataset manifest", json_bytes(manifest), "fcc-dataset-manifest.json", "application/json")
    exports[3].download_button("Export comparison", json_bytes({"dataset": manifest, "settings": p, "scopeRecordCount": len(scope), "results": comparison,
                                                               "units": "Benchmark cohort counts; not monthly projections."}), "fcc-threshold-comparison.json", "application/json")
    st.caption("The full CSV always contains all 50,000 records. The filtered CSV contains every match, not only the displayed page.")


def sim_key(field):
    return "sim_" + field


def apply_sim_params(params):
    p = sim.normalize(params)
    st.session_state["_sim_config"] = deepcopy(p)
    for field, value in p.items():
        if field != "channels":
            st.session_state[sim_key(field)] = int(value) if field in ("transactions", "referenceAlerts", "threshold", "analysts") else float(value)
    for name, values in p["channels"].items():
        st.session_state[f"sim_enabled_{name}"] = values["enabled"]
        st.session_state[f"sim_weight_{name}"] = float(values["weight"])


def seed_sim():
    saved = sim.normalize(st.session_state.get("_sim_config", sim.DEFAULTS))
    for field, value in saved.items():
        if field != "channels":
            cast = int if field in ("transactions", "referenceAlerts", "threshold", "analysts") else float
            st.session_state.setdefault(sim_key(field), cast(value))
    for name, values in saved["channels"].items():
        st.session_state.setdefault(f"sim_enabled_{name}", values["enabled"])
        st.session_state.setdefault(f"sim_weight_{name}", float(values["weight"]))
    st.session_state.setdefault("_sim_baseline", deepcopy(sim.DEFAULTS))
    st.session_state.setdefault("_sim_saved", [])


def sim_config():
    return sim.normalize({**{field: st.session_state[sim_key(field)] for field in sim.DEFAULTS if field != "channels"},
                          "channels": {c["id"]: {"enabled": st.session_state[f"sim_enabled_{c['id']}"], "weight": st.session_state[f"sim_weight_{c['id']}"]} for c in sim.CHANNELS}})


def guard_channels(channel):
    if not any(st.session_state[f"sim_enabled_{c['id']}"] for c in sim.CHANNELS):
        st.session_state[f"sim_enabled_{channel}"] = True
        st.session_state["_sim_notice"] = "Keep at least one channel enabled."


def clamp_volume():
    maximum = min(200_000, int(st.session_state.sim_transactions * .3))
    st.session_state.sim_referenceAlerts = min(st.session_state.sim_referenceAlerts, maximum)


def save_scenario():
    saved = st.session_state["_sim_saved"]
    if len(saved) < 4:
        name = st.session_state.get("sim_scenario_name", "").strip()[:48] or f"Scenario {len(saved) + 1}"
        saved.append({"id": uuid.uuid4().hex, "name": name, "params": sim_config()})
        st.session_state.sim_scenario_name = ""


def load_scenario():
    chosen = st.session_state.get("sim_scenario_pick", "baseline")
    params = st.session_state["_sim_baseline"] if chosen == "baseline" else next(s["params"] for s in st.session_state["_sim_saved"] if s["id"] == chosen)
    apply_sim_params(params)


def remove_scenario():
    chosen = st.session_state.get("sim_scenario_pick")
    st.session_state["_sim_saved"] = [s for s in st.session_state["_sim_saved"] if s["id"] != chosen]
    st.session_state.pop("sim_scenario_pick", None)


def clear_saved_scenarios():
    st.session_state["_sim_saved"] = []
    st.session_state.pop("sim_scenario_pick", None)


def simulation_view():
    seed_sim()
    with st.sidebar:
        st.subheader("Simulation inputs")
        st.button("Reset simulation inputs", on_click=apply_sim_params, args=(sim.DEFAULTS,))
        st.selectbox("Experiment preset", ["Reference", "Reduce workload", "Widen coverage", "Risk stress"], key="sim_preset", persist_state="session")
        st.button("Apply preset", on_click=lambda: apply_sim_params(sim.preset(sim_config(), st.session_state.sim_preset)))
        st.number_input("Monthly transactions", 100_000, 5_000_000, step=10_000, key="sim_transactions", on_change=clamp_volume, persist_state="session")
        st.number_input("Reference alert volume at score 70", 100, min(200_000, int(st.session_state.sim_transactions * .3)), step=100, key="sim_referenceAlerts", persist_state="session")
        st.slider("Reference false-positive share (%)", 50.0, 99.9, step=.1, key="sim_fpShare", persist_state="session")
        st.slider("Minimum match score", 40, 95, key="sim_threshold", persist_state="session")
        st.caption("Reference volumes calibrate score 70 at the default mix and reference risk. FP share means FP ÷ alerts.")
        st.markdown("**Channel mix · normalized weights**")
        for c in sim.CHANNELS:
            st.checkbox(c["name"], key=f"sim_enabled_{c['id']}", on_change=guard_channels, args=(c["id"],), persist_state="session")
            st.slider(c["name"] + " relative weight", 1.0, 80.0, step=1.0, key=f"sim_weight_{c['id']}", disabled=not st.session_state[f"sim_enabled_{c['id']}"], persist_state="session")
        with st.expander("Risk assumptions", expanded=True):
            st.slider("High-risk transaction share (%)", 0.0, 70.0, step=1.0, key="sim_highRiskShare", persist_state="session")
            st.slider("Positive prevalence multiplier", .25, 3.0, step=.05, key="sim_riskMultiplier", persist_state="session")
            st.slider("Reference sensitivity at score 70 (%)", 75.0, 99.5, step=.5, key="sim_referenceRecall", persist_state="session")
        with st.expander("Review capacity and cost"):
            st.slider("Review minutes per alert", 2.0, 45.0, step=1.0, key="sim_reviewMinutes", persist_state="session")
            st.slider("Review cost per hour (CHF)", 40.0, 200.0, step=5.0, key="sim_hourlyCost", persist_state="session")
            st.slider("Available analysts", 1, 100, key="sim_analysts", persist_state="session")
            st.caption("140 productive review hours per analyst per month.")
    p = sim_config()
    st.session_state["_sim_config"] = deepcopy(p)
    current, baseline = sim.calculate(p), sim.calculate(st.session_state["_sim_baseline"])
    st.subheader("Live population simulation")
    st.caption("Monthly estimates under assumed score distributions. This is separate from the fixed-record benchmark.")
    if "_sim_notice" in st.session_state:
        st.warning(st.session_state.pop("_sim_notice"))
    for column, (label, key, percent) in zip(st.columns(6), [("Alerts", "alerts", False), ("FP share", "fpShare", True), ("Recall", "recall", True),
                                                         ("Missed positives", "fn", False), ("Review cost · CHF", "cost", False), ("Capacity utilization", "utilization", True)]):
        value, reference = current[key], baseline[key]
        column.metric(label, percentage(value) if percent else number(value),
                      delta=(f"{value-reference:+.1f} pp" if percent else f"{value-reference:+,.0f}") if value is not None and reference is not None else None,
                      delta_color="off")
    st.caption(f"Review hours: {current['hours']:,.1f} · FTE required: {current['requiredAnalysts']:.1f} · available: {p['analysts']} · high-risk misses: {current['highRiskMisses']:,}")
    if current["saturation"]:
        st.warning("These inputs reach the 80% synthetic positive-population cap in at least one channel.")
    sweep = pd.DataFrame(sim.curve(p)).rename(columns={"threshold": "Threshold", "alerts": "Alerts", "recall": "Recall"})
    charts(sweep)
    outcome_frame = pd.DataFrame([{"Outcome": label, "Transactions": current[key]} for key, label in [("tp", "True positives"), ("fp", "False positives"), ("fn", "False negatives"), ("tn", "True negatives")]])
    st.dataframe(outcome_frame, hide_index=True, width="stretch")
    channels = pd.DataFrame(current["channels"])
    st.markdown("**Where alerts come from**")
    st.bar_chart(channels.set_index("name")[["fp", "tp"]], color=["#d9a24a", "#15836d"])
    st.dataframe(channels[["name", "share", "transactions", "alerts", "fpShare", "alertRate", "fn"]].rename(columns={"share": "Transaction share", "fpShare": "FP share (%)", "alertRate": "Alerts / 1,000"}), hide_index=True, width="stretch")
    st.subheader("Scenario workbench")
    commands = st.columns(3)
    commands[0].button("Use current as baseline", on_click=lambda: st.session_state.update(_sim_baseline=deepcopy(sim_config())))
    commands[1].button("Restore original baseline", on_click=lambda: st.session_state.update(_sim_baseline=deepcopy(sim.DEFAULTS)))
    commands[2].button("Clear saved scenarios", on_click=clear_saved_scenarios)
    st.text_input("Scenario name", max_chars=48, key="sim_scenario_name", persist_state="session")
    st.button("Save scenario", on_click=save_scenario, disabled=len(st.session_state["_sim_saved"]) >= 4)
    scenarios = [{"name": "Baseline", "params": st.session_state["_sim_baseline"]}, {"name": "Current", "params": p}] + st.session_state["_sim_saved"]
    comparison_rows = []
    for item in scenarios:
        m = sim.calculate(item["params"])
        comparison_rows.append({"Scenario": item["name"], "Score": m["params"]["threshold"], **{k: m[k] for k in ("alerts", "fpShare", "recall", "fn", "hours", "cost", "utilization")}})
    comparison_frame = pd.DataFrame(comparison_rows)
    st.dataframe(comparison_frame, hide_index=True, width="stretch")
    names = {s["id"]: s["name"] for s in st.session_state["_sim_saved"]}
    st.selectbox("Load or remove a scenario", ["baseline"] + list(names), format_func=lambda value: "Baseline" if value == "baseline" else names[value], key="sim_scenario_pick", persist_state="session")
    load, remove, export = st.columns(3)
    load.button("Load selected scenario", on_click=load_scenario)
    remove.button("Remove selected scenario", disabled=st.session_state.sim_scenario_pick == "baseline", on_click=remove_scenario)
    export.download_button("Export scenario CSV", scenario_csv(scenarios), "fcc-scenarios.csv", "text/csv")


def settings_backup():
    seed_sim()
    seed_case()
    return {"format": "fcc-lab-python-1", "datasetVersion": cases.VERSION,
            "case": st.session_state.get("_case_config", deepcopy(CASE_DEFAULTS)),
            "simulation": {"current": st.session_state.get("_sim_config", deepcopy(sim.DEFAULTS)),
                           "baseline": st.session_state["_sim_baseline"], "saved": st.session_state["_sim_saved"]}}


def restore_backup():
    upload = st.session_state.get("settings_file")
    if not upload:
        st.session_state["_backup_notice"] = "Choose a settings JSON file first."
        return
    try:
        restored = read_backup(upload.getvalue())
        raw, case = restored["simulation"], restored["case"]
        apply_sim_params(raw["current"])
        st.session_state["_sim_baseline"], st.session_state["_sim_saved"] = raw["baseline"], raw["saved"]
        st.session_state["_case_config"] = case
        for key, value in case.items():
            st.session_state["case_" + key] = value
        reset_case_page()
        st.session_state["_backup_notice"] = "Lab settings restored."
    except (ValueError, TypeError, KeyError, AttributeError) as error:
        st.session_state["_backup_notice"] = f"Could not restore settings: {error}"


st.title("FCC Analytics Lab")
st.caption("Python · Streamlit · Pandas | Synthetic screening-analysis practice")
st.sidebar.radio("Workspace", ["Case analysis", "Population simulation"], key="workspace")
if st.session_state.workspace == "Case analysis":
    case_view()
else:
    simulation_view()
with st.expander("Metric definitions and model boundaries"):
    st.markdown("**Alerts:** TP + FP. **FP share:** FP ÷ alerts. **Precision:** TP ÷ alerts. **Recall:** TP ÷ (TP + FN). **Statistical FP rate:** FP ÷ (FP + TN). Undefined ratios display an em dash.")
    st.markdown("All records, identity tokens, risk ratings, amounts, scores and labels are synthetic. Generated patterns do not execute a matching algorithm or candidate generator. A synthetic positive is not a finding of a real sanctions breach. These experiments do not establish production screening effectiveness.")
    st.markdown("Case analysis uses a fixed 50,000-record cohort. Population simulation uses illustrative score distributions and monthly assumptions. Their counts are separate. Review effort assumes every alert is adjudicated; multiple alerts per transaction and pending reviews are excluded.")
with st.sidebar.expander("Save or restore lab settings"):
    st.download_button("Download lab settings", json_bytes(settings_backup()), "fcc-lab-settings.json", "application/json")
    st.file_uploader("Restore a lab settings JSON", type=["json"], key="settings_file")
    st.button("Restore settings", on_click=restore_backup)
    if "_backup_notice" in st.session_state:
        st.caption(st.session_state.pop("_backup_notice"))
st.sidebar.caption("Settings and snapshots belong to this session. Download settings to retain them across sessions. No customer records, API keys or live sanctions data are required.")
