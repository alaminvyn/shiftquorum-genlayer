# ShiftQuorum

This is the original project submission. The [Intelligent Schedule Recovery milestone submission](../MILESTONE_V1.md#submission-draft) includes finalized Hosted Studio simulation evidence. Public-testnet verification is pending.

**Primary and secondary tags**
Owner selects tags and submits in the Builder Portal.

**One-liner**
ShiftQuorum uses GenLayer to allocate community tasks around volunteers’ skills, availability, workload limits, and preferences.

**Project description**
Community organizers use ShiftQuorum to plan single-day events. A GenLayer leader proposes an allocation from tasks, skills, availability, workload limits, and plain-language preferences. Validators independently evaluate the proposal. The contract enforces complete coverage, skill and availability compatibility, no overlaps, and workload limits. Organizers can adjust inputs, generate replacement schedules, and inspect immutable previous assignments. A task without an eligible participant produces a certified conflict.

**Website**
[ShiftQuorum on Vercel](https://shiftquorum-genlayer.vercel.app/)

**GitHub repository**
[ShiftQuorum source](https://github.com/alaminvyn/shiftquorum-genlayer)

**Contract and transaction evidence**
[Bradbury contract](https://scan.bradbury.genlayer.com/address/0x58B9F0B2752DbffbF8829d72806bB39D4991c0f8) · [Eight finalized transactions and state checks](VERIFICATION_EVIDENCE.md)

**Reviewer instructions**
Open the public workspace without a wallet. Select History to view V1 and V2. V2 assigns Welcome to Juniper, and V1 still assigns it to Cedar. Return to V2 to inspect the certified Repair Bench conflict. Open Schedule details for the contract and transactions. See the [Reviewer Guide](../REVIEWER_GUIDE.md) for the independent reads.

**Expected verification outcome**
Schedule V1 covers every required task. V2 references updated inputs and reassigns the affected task while V1 remains available. A certified conflict identifies the uncovered task. V2 remains the latest schedule and V3 is absent.

**Project logo**
[1024 × 1024 PNG](project-logo.png)

## Milestone V1 release handoff

[Wallet-free reviewer deployment](https://shiftquorumv1.vercel.app/) · [Milestone branch](https://github.com/alaminvyn/shiftquorum-genlayer/tree/milestone/v1) · [Reviewer guide](../REVIEWER_GUIDE.md)

Intelligent Schedule Recovery protects unaffected assignments, uses GenLayer validators to weigh feasible replacements against preferences, and records both repaired and no-fit outcomes in version-linked history. This frontend update adds explicit fee and gas review to organizer writes using the official headless Transaction Kit. The release passed 40 regression tests and desktop and mobile QA with a mocked wallet. The linked Hosted Studio recovery receipts are existing simulation evidence. Live wallet-write validation and finalized V1 public-testnet evidence remain pending. The provisional comparison baseline is `fe1f4dc`. The exact accepted revision remains unverified.
