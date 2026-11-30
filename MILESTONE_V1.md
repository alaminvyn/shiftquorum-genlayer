# ShiftQuorum Milestone V1 — Intelligent Schedule Recovery

## Functional change

The original app generates a complete schedule from each versioned event snapshot. When someone withdraws, a full regeneration can change volunteers’ existing commitments. Milestone V1 adds a separate owner-authorized recovery action for a withdrawal affecting up to two assigned shifts. It either publishes a repair with every unaffected assignment preserved, or records the uncovered shifts and marks the previous schedule stale.

The comparison baseline is [`fe1f4dc`](https://github.com/alaminvyn/shiftquorum-genlayer/commit/fe1f4dcf5ce370837a5cf4cefa16e79ed72fd112), the production commit corroborated by GitHub and Vercel. Its contract matches the earlier [finalized evidence commit](https://github.com/alaminvyn/shiftquorum-genlayer/commit/db392aadd420be17e224a8582abe714dbcd165a4). The owner confirmed project approval and milestone eligibility. The initial submission record links to the repository without a pinned revision, so the exact Builder Portal-reviewed commit remains unverified.

## Recovery guarantees

| Step | Contract behavior |
|---|---|
| Freeze | Check owner, request ID, input revision, current schedule version, and one or two affected shifts. Preserve all other assignments. |
| Enumerate | Clear the withdrawing volunteer’s availability and enumerate every complete targeted repair. Check skills, availability, coverage, half-open overlaps, and total workload against the combined assignment. |
| Adjudicate | With multiple feasible options, the leader proposes an index and the validators independently check the preference trade-off through the custom Equivalence Principle. A sole option is applied deterministically. |
| Record | Append an input revision and recovery record. A repair also appends a schedule with its predecessor. A no-fit record lists the affected shifts and makes the prior version stale for the new inputs. |

The untrusted preference text can influence which feasible solution validators prefer. It cannot change the feasible set or alter protected assignments. Aborted or disagreed model execution cannot record a withdrawal or a no-fit result. The no-fit guarantee applies to the bounded recovery policy and frozen assignments. See [security details](SECURITY.md).

## Two reviewer scenarios

1. **Successful repair.** Maple withdraws from Front desk and Materials run. Two feasible mappings remain. Oak prefers Front desk and Ash prefers Materials run. The repair publishes V2 with those replacements and keeps the bench and inventory unchanged.
2. **No feasible repair.** Reed withdraws from the bench. Cedar is capable but is committed to inventory during the same slot. A full reschedule could move inventory to Willow. Targeted recovery protects that commitment, records the bench as uncovered, and leaves V2 stale with no V3.

The [fixture](fixtures/recovery.json) uses synthetic participants. The [wallet-free reviewer guide](REVIEWER_GUIDE.md) walks through the snapshots and receipt checks.

## Tests and release evidence

The direct suite exercises the pinned GenVM v0.4 SDK, with controlled model output and an explicit custom-validator replay. The broader regression suite tests hard constraints, preserved assignments, no fit, stale state, authorization, replay, invalid model output, and wallet-free receipt matching.

- The current frontend release passed TypeScript lint, the production build, and 40 regression tests (14 JavaScript and 26 Python). Earlier contract validation also passed one pinned-runner direct test. GenVM lint and schema validation passed with the original generation path’s `ValueError` advisory.
- Desktop and mobile Brave checks verified both wallet-free Studio outcomes, matching receipts, and no horizontal page overflow. A simulated mobile owner flow verified both affected shifts and stopped a mismatched wallet before any signing request.
- The Vite production build passed. The SDK bundle size advisory remains. The production dependency audit reported no known vulnerabilities.

### Hosted Studio simulation

The six approved simulation transactions on chain `61999` reached `FINALIZED` and `FINISHED_WITH_RETURN`. The independent verifier matched deployed source, exact calls, and finalized readback. The recovery receipt recorded five validator votes.

- Contract `0x6d73E49F33A5F6b09279A4d59aEccce4fF3e6F3e`. Source SHA-256 `e9adbf3057894ff0d95cf62c137fb8f48a76073d70a35fb1834202e80711272c`.
- Workspace `da7c5386fb31a205f8d16367459e4ff3f3dea17d`, event `recovery-d7f23839221f`.

| Step | Studio Explorer receipt |
|---|---|
| Deployment | [Finalized deployment](https://explorer-studio.genlayer.com/tx/0x5ce7203caa90f45e256d738ac5981fbfec9e5c97a723f64fcea9e30e0978baa8) |
| Workspace | [Workspace creation](https://explorer-studio.genlayer.com/tx/0x6bad83c1ab1c5e4adcc67725000db59b8c315b36f9aa8d6dbbc7be31ec42eb27) |
| Event inputs | [Finalized revision 1](https://explorer-studio.genlayer.com/tx/0xbb9b45f573de224e8c15f199180d85ef9aef8c70bdd657b82d88eba246d20251) |
| Starting schedule | [Schedule V1](https://explorer-studio.genlayer.com/tx/0x062fc7536a9d7250f0c17fbf4d53817dc5d3da8ffe4c15f55f8579f853db501e) |
| Successful repair | [Maple withdrawal and Schedule V2](https://explorer-studio.genlayer.com/tx/0x09033e189d3f077e276b1d10abef2ec17501837eb5aff169bf63d73df7fcfa8c) |
| No-fit withdrawal | [Reed withdrawal, revision 3, no V3](https://explorer-studio.genlayer.com/tx/0x7ee86831f281276de1ebdd1b3f50231009b7c99039090f293119837e71d99488) |

| Shift | Schedule V1 | Schedule V2 | After Reed withdraws |
|---|---|---|---|
| Front desk | Maple | Oak | Oak’s assignment stays protected |
| Materials run | Maple | Ash | Ash’s assignment stays protected |
| Repair bench support | Reed | Reed | Uncovered |
| Parts inventory | Cedar | Cedar | Cedar’s assignment stays protected |

Run the independent verifier without a wallet from the milestone checkout.

```sh
node scripts/verify-recovery.mjs studionet \
  0x6d73E49F33A5F6b09279A4d59aEccce4fF3e6F3e \
  da7c5386fb31a205f8d16367459e4ff3f3dea17d recovery-d7f23839221f \
  0x5ce7203caa90f45e256d738ac5981fbfec9e5c97a723f64fcea9e30e0978baa8 \
  0x062fc7536a9d7250f0c17fbf4d53817dc5d3da8ffe4c15f55f8579f853db501e \
  0x09033e189d3f077e276b1d10abef2ec17501837eb5aff169bf63d73df7fcfa8c \
  0x7ee86831f281276de1ebdd1b3f50231009b7c99039090f293119837e71d99488
```

### Bradbury Phase 3 public-testnet release

Release evidence is pending. The milestone’s unsigned preflight timed out on the published Bradbury node endpoint. A supported Intelligent Contract endpoint, authorized deployment and writes, and finalized receipt and state readback for both scenarios are required. The original Phase 2 deployment remains documented under [historical verification evidence](submission-assets/VERIFICATION_EVIDENCE.md).

**Vercel:** The app builds from the existing Vercel configuration. Configure the milestone network, contract, and reviewer event in preview after the live release evidence is available. Production rollout requires owner approval.

## Submission draft

ShiftQuorum adds intelligent schedule recovery for volunteer withdrawals. The contract preserves unaffected assignments and exhaustively checks replacements for skills, availability, overlapping shifts, and workload. GenLayer validators evaluate volunteer preferences when multiple repairs fit. The organizer gets a version-linked repair or an explicit no-fit record and stale-schedule warning. Reviewers can independently compare the finalized snapshots and verify the matching receipts without a wallet.

Before submission, attach the public-testnet deployment, both finalized recovery transactions, wallet-free reviewer links, and the accepted-to-milestone source comparison.

### Reviewer preview

The preview uses the Hosted Studio profile and opens Recovery for the verified demo event. Select either recovery in the history to see the finalized assignment comparison and its independently matched Studio receipt. No wallet is required. Studio simulates consensus. Public-testnet verification and submission eligibility remain unconfirmed.

### Final reviewer polish

The revised preview adds a short Milestone V1 introduction, direct links to both recovery outcomes, and an uncovered-shifts area on the stale schedule board. Browser checks validated both receipt links and confirmed that Schedule V1 has no uncovered-shifts overlay. The title is **ShiftQuorum V1 Intelligent Schedule Recovery**.

For the revised preview build, set `VITE_SHIFTQUORUM_NETWORK=studionet` and `VERCEL_PREVIEW_FEEDBACK_ENABLED=0` on that deployment. The [public reviewer release](https://shiftquorumv1.vercel.app/) was originally published with the reviewer polish from `c98f041`. Both scenarios, receipt links, the browser title, and the stale-board uncovered shift were verified in a clean Brave session at desktop and mobile widths. The [earlier preview](https://shiftquorum-genlayer-a9t9l8ur2-alaminvyn.vercel.app/) remains available. Public-testnet verification is pending.

### Transaction Kit wallet review

The current release integrates the official headless GenLayer Transaction Kit `0.1.0-rc.3` with GenLayerJS `2.2.0` on recovery-enabled networks. Before the wallet opens, the app shows the consensus deposit, price caps, appeal funding, and an optional wallet gas ceiling. It rechecks the quote, account, chain, funds, and transaction context before forwarding the signing request. The existing receipt tracker refreshes state only after successful finalization.

Local verification passed all 40 regression tests. Desktop and mobile browser QA used a mocked wallet and intercepted RPC responses to verify the fee review, cancellation, duplicate prevention, and success and failure handling. The existing Hosted Studio recovery receipts came from the earlier simulation run. No live wallet transaction was verified for this frontend update, and V1 public-testnet evidence remains pending.
