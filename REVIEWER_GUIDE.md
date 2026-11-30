# Verify ShiftQuorum

## Intelligent Schedule Recovery

Open the recovery link supplied in the [milestone evidence](MILESTONE_V1.md). A wallet is optional for review. The **Recovery** tab reads the event, recovery record, and schedule snapshots from finalized state.

1. Open the successful repair. Maple’s two hospitality shifts should move to Oak and Ash, matching their stated preferences. Two full repairs were feasible. The repair bench and inventory assignments should show **Protected** and keep their original volunteers.
2. Open **Schedule V1** and **Schedule V2** from the result. Confirm that V1 remains readable and V2 records the revised assignments. The **Verified receipt** link requires the transaction to match this event, request, withdrawal, and predecessor revision and version.
3. Open the second withdrawal. The repair bench should be **Uncovered**. Cedar can serve at the bench only by moving the protected inventory assignment. Check that V2 is stale and the recovery displays **No new version**.
4. For an independent check, run `node scripts/verify-recovery.mjs NETWORK CONTRACT WORKSPACE EVENT DEPLOY_TX INITIAL_TX REPAIR_TX NO_FIT_TX`. Use `studionet` for simulation. For public-testnet evidence, use `bradbury` with `SHIFTQUORUM_TESTNET_RPC` set to the verified Intelligent Contract endpoint.

## Original scheduling release

Open the [public workspace](https://shiftquorum-genlayer.vercel.app/) and follow the [transaction evidence](submission-assets/VERIFICATION_EVIDENCE.md).

1. Open the event without connecting a wallet. Select **History** and open **Schedule V1**.
2. Open **Schedule V2** and inspect its changed assignment and input revision. Return to V1 and confirm the original assignments remain visible.
3. Inspect the certified conflict and the stale input label on V2. Confirm there is no V3.
4. Open **Schedule details** for the contract and relevant transaction links. Verify each GenLayer receipt reached finality and executed successfully. Compare finalized `schedule_at`, `inputs_at`, and `attempt` reads against the evidence table.
5. A funded Bradbury wallet can create a workspace, save an event, and generate its own schedule.

The [synthetic event fixture](fixtures/community-repair.json) gives two hard-valid allocations. For revision, move the incumbent welcome participant's start to 10:00 and move the setup task to 10:00–11:00, leaving a feasible schedule. For conflict, change the repair task's required skill to `unavailable`.

For an independent snapshot, run `node scripts/verify-event.mjs WORKSPACE EVENT [GENLAYER_TX_HASH...]`. It reads every finalized schedule and its input snapshot, the latest attempt, the next version lookup, and the specified transaction receipts.

## Polished reviewer links

On the [public Hosted Studio reviewer deployment](https://shiftquorumv1.vercel.app/), open the landing page and choose **Successful Recovery** or **No Feasible Recovery**. The compact links are `/?recovery=maple-left` and `/?recovery=reed-left`. They open the bundled synthetic event and require no wallet. From the no-fit result, open **Schedule V2** to see **Uncovered shifts**. The board omits those shifts from the departed volunteer’s lane and marks them as needing a replacement. This display uses the finalized recovery record and preserves the original schedule snapshot.

## Wallet fee review

The public recovery scenarios remain wallet-free. Transaction Kit is available when a connected organizer initiates a write in a workspace they own. The review shows consensus fees, appeal funding, and an optional gas ceiling before the wallet asks for a signature. For a wallet-free reproduction of the interface, follow the [local browser QA instructions](README.md#wallet-fee-review-qa), which use a mock wallet and intercepted RPC responses. The release passed 40 regression tests. The linked recovery receipts are Hosted Studio simulation evidence. Live Transaction Kit writes and public-testnet recovery remain unverified.
