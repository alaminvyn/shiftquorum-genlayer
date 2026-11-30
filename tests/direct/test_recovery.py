"""Run the recovery flow and custom validator against the pinned v0.4 SDK."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
EVENT = (ROOT / "fixtures/recovery.json").read_text()
INITIAL = {"welcome": "maple", "runner": "maple", "bench": "reed", "inventory": "cedar"}


def mock_json(vm, prompt, response):
    # Direct mode expects the LLM's JSON string, rather than the parsed object.
    vm.mock_llm(r"(?s).*" + prompt + r".*", json.dumps(json.dumps(response)))


def test_v04_recovery_and_validator_replay(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy(str(ROOT / "contracts/shiftquorum.py"))
    direct_vm.sender = direct_alice
    contract.create_workspace("work")
    contract.save_event("work", "event", 0, EVENT)
    mock_json(direct_vm, "Return one JSON object", INITIAL)
    contract.generate("work", "event", 1, 0, "generated")
    original = contract.schedule_at("work", "event", 1)

    mock_json(direct_vm, "Choose the best-supported option", {"option": 0})
    contract.recover("work", "event", 1, 1, "maple-left", "maple")
    result = json.loads(contract.attempt("work", "event", "maple-left"))
    assert result["feasible"] == 2
    assert result["replacements"] == {"runner": "ash", "welcome": "oak"}
    assert contract.schedule_at("work", "event", 1) == original

    direct_vm.clear_mocks()
    mock_json(direct_vm, "Independently review", {"improvement": None})
    assert direct_vm.run_validator() is True
    direct_vm.clear_mocks()
    mock_json(direct_vm, "Independently review", {"improvement": 1})
    assert direct_vm.run_validator() is False

    direct_vm.clear_mocks()
    direct_vm.clear_validators()
    contract.recover("work", "event", 2, 2, "reed-left", "reed")
    history = json.loads(contract.recovery_page("work", "event", 0))
    assert [record["status"] for record in history["records"]] == ["no_fit", "repaired"]
    assert history["records"][0]["uncovered"] == ["bench"]
    assert not contract.schedule_at("work", "event", 3)
