"""Run the two recovery scenarios on Hosted Studio only, using a disposable signer."""

import argparse
import base64
import hashlib
import json
from pathlib import Path
from uuid import uuid4

from genlayer_py import create_account, create_client
from genlayer_py.chains import studionet
from genlayer_py.types import TransactionHashVariant
from gltest.assertions import tx_execution_succeeded

ROOT = Path(__file__).resolve().parents[1]
STUDIO_RPC = "https://studio.genlayer.com/api"
STUDIO_EXPLORER = "https://explorer-studio.genlayer.com"
FEE_KEYS = ("distribution", "feeValue", "messageAllocations")
FEE_OPTIONS = {"leaderTimeunitsAllocation": 300, "validatorTimeunitsAllocation": 300}
INITIAL = {"welcome": "maple", "runner": "maple", "bench": "reed", "inventory": "cedar"}
REPAIRED = {**INITIAL, "welcome": "oak", "runner": "ash"}


def fee_options(quote):
    if not quote["distribution"] or int(quote["feeValue"]) <= 0:
        raise RuntimeError("Studio did not return a fee distribution and deposit")
    return {key: quote[key] for key in FEE_KEYS if key in quote}


def run(evidence_file, resume_deployment):
    code = (ROOT / "contracts/shiftquorum.py").read_bytes()
    event_payload = (ROOT / "fixtures/recovery.json").read_text()
    account = create_account()
    client = create_client(chain=studionet, endpoint=STUDIO_RPC, account=account)
    if int(client.provider.make_request(method="eth_chainId", params=[])["result"], 16) != 61999:
        raise RuntimeError("Hosted Studio chain ID mismatch")
    event = "recovery-" + uuid4().hex[:12]
    workspace = account.address[2:].lower()
    source_sha256 = hashlib.sha256(code).hexdigest()
    evidence = {
        "network": "Hosted Studio simulation", "chain_id": 61999, "rpc": STUDIO_RPC,
        "source_sha256": source_sha256, "workspace": workspace,
        "event": event, "owner": account.address, "transactions": {}, "verified": False,
    }
    if resume_deployment:
        previous = json.loads(evidence_file.read_text())
        if (previous["chain_id"] != 61999 or previous["source_sha256"] != source_sha256
                or set(previous["transactions"]) != {"deploy"} or not previous["transactions"]["deploy"].get("id")):
            raise RuntimeError("Resume requires a matching Studio deployment and zero workspace submissions")
        evidence["transactions"] = previous["transactions"]
        evidence["deployment_submitter"] = previous["owner"]
    else:
        with evidence_file.open("x") as output:
            json.dump(evidence, output, indent=2)

    def persist():
        temporary = evidence_file.with_suffix(".pending.json")
        temporary.write_text(json.dumps(evidence, indent=2) + "\n")
        temporary.replace(evidence_file)

    request = client.provider.make_request
    current_step = None
    signed_count = 1 if resume_deployment else 0

    def recorded_request(method, params):
        nonlocal signed_count
        if method == "eth_sendRawTransaction":
            if current_step is None or signed_count >= 6:
                raise RuntimeError("The six-transaction Studio batch limit was reached")
            signed_count += 1
        response = request(method=method, params=params)
        if method == "eth_sendRawTransaction":
            evidence["transactions"][current_step]["wallet_hash"] = response["result"]
            persist()
            print(f"{current_step}: broadcast {response['result']}", flush=True)
        return response

    client.provider.make_request = recorded_request

    def verify_finalized(step, tx_id):
        result = client.wait_for_finalization(tx_id, interval=3000, retries=120, full_transaction=True)
        raw = request(method="eth_getTransactionByHash", params=[tx_id])["result"]
        status = raw["status"]
        execution = raw["txExecutionResultName"]
        recipient = raw.get("recipient") or raw.get("to_address")
        votes = raw.get("consensus_data", {}).get("votes", {})
        stage = evidence["transactions"][step]
        stage.update(status=status, execution=execution, recipient=recipient, votes=len(votes),
                     url=f"{STUDIO_EXPLORER}/tx/{stage.get('wallet_hash', tx_id)}")
        persist()
        if status != "FINALIZED" or execution != "FINISHED_WITH_RETURN" or not tx_execution_succeeded(result):
            raise RuntimeError(f"{step} reached {status} with execution {execution}")
        print(f"{step}: {status} / {execution}", flush=True)
        return recipient

    def submit(step, send, quote):
        nonlocal current_step
        current_step = step
        evidence["transactions"][step] = {"fee_value": str(quote["feeValue"])}
        persist()
        try:
            tx_id = send(fee_options(quote))
            evidence["transactions"][step]["id"] = str(tx_id)
            persist()
            return verify_finalized(step, tx_id)
        finally:
            current_step = None

    if resume_deployment:
        address = verify_finalized("deploy", evidence["transactions"]["deploy"]["id"])
    else:
        quote = client.estimate_transaction_fees(FEE_OPTIONS)
        address = submit("deploy", lambda fees: client.deploy_contract(code, args=[], fees=fees, leader_only=False), quote)
    if not address:
        raise RuntimeError("Finalized Studio deployment did not report a contract address")
    evidence["contract"] = address
    persist()
    deployed_code = request(method="gen_getContractCode", params=[address])["result"]
    if base64.b64decode(deployed_code) != code:
        raise RuntimeError("Deployed Studio source does not match the tested source")

    def write(step, method, args):
        quote = client.estimate_transaction_fees_for_write(
            address, method, args=args, leader_only=False, options=FEE_OPTIONS,
            transaction_hash_variant=TransactionHashVariant.LATEST_FINAL,
        )
        recipient = submit(step, lambda fees: client.write_contract(address, method, args=args, fees=fees, leader_only=False), quote)
        if not recipient or recipient.lower() != address.lower():
            raise RuntimeError(f"{step} finalized for a different recipient")

    def read(method, *args):
        raw = client.read_contract(address, method, args=list(args), transaction_hash_variant=TransactionHashVariant.LATEST_FINAL)
        return json.loads(raw) if raw else None

    write("workspace", "create_workspace", [workspace])
    write("inputs", "save_event", [workspace, event, 0, event_payload])
    write("initial_schedule", "generate", [workspace, event, 1, 0, "initial"])
    original = read("schedule_at", workspace, event, 1)
    if original["assignments"] != INITIAL:
        raise RuntimeError("The finalized starting schedule differs from the fixture's two-scenario prerequisites")

    write("repair", "recover", [workspace, event, 1, 1, "maple-left", "maple"])
    repair = read("attempt", workspace, event, "maple-left")
    repaired = read("schedule_at", workspace, event, 2)
    if (repair["status"] != "repaired" or repair["feasible"] != 2 or repaired["predecessor"] != 1
            or repaired["assignments"] != REPAIRED or read("schedule_at", workspace, event, 1) != original
            or evidence["transactions"]["repair"]["votes"] < 3):
        raise RuntimeError("The finalized repair did not demonstrate both protected assignments and preference consensus")
    evidence["successful_repair"] = repair
    persist()

    write("no_fit", "recover", [workspace, event, 2, 2, "reed-left", "reed"])
    no_fit = read("attempt", workspace, event, "reed-left")
    latest = read("event", workspace, event)
    inputs = read("inputs_at", workspace, event, 3)
    history = read("recovery_page", workspace, event, 0)
    if (no_fit["status"] != "no_fit" or no_fit["uncovered"] != ["bench"] or latest["version"] != 2
            or latest["revision"] != 3 or repaired["revision"] >= latest["revision"]
            or read("schedule_at", workspace, event, 3) is not None
            or next(person for person in inputs["people"] if person["id"] == "reed")["availability"]
            or history["records"] != [no_fit, repair]):
        raise RuntimeError("The finalized no-fit scenario did not demonstrate stale state and immutable history")
    evidence.update(no_fit=no_fit, initial_assignments=original["assignments"], repaired_assignments=repaired["assignments"], verified=True)
    persist()
    print(f"Both Hosted Studio simulations independently verified. Evidence: {evidence_file}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--submit-studio", action="store_true", help="Submit the approved six simulation transactions")
    parser.add_argument("--evidence", type=Path, required=True, help="A new path for the public identifiers and results")
    parser.add_argument("--resume-deployment", action="store_true", help="Reuse the verified deployment when only its transaction was submitted")
    args = parser.parse_args()
    if not args.submit_studio:
        parser.error("--submit-studio is required for this transaction workflow")
    run(args.evidence, args.resume_deployment)
