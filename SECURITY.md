# Security and limitations

- Each workspace is controlled by its creating wallet. Every write checks ownership, and generation checks the expected input and schedule versions and unique request ID.
- Contract checks apply after consensus. Preference text is serialized as data, and prompt-level guidance supplements deterministic safety checks. An adversarial preference may still influence soft evaluation or make the model fail.
- GenLayer execution can fail or disagree. The application displays transaction state separately from published schedules and reads published schedules using finalized state.
- Use synthetic aliases and avoid names, contact details, addresses, health data, sensitive availability explanations, and confidential information. Input data and transaction calldata are public. Do not insert wallet keys or credentials into project files.
- A zero-eligible-task reason is a deterministic certificate for that input. Other unsuccessful requests can have feasible alternatives. Workload metrics are computed directly. Semantic judgments reflect the contract rubric and validator votes.

## Schedule recovery

- Recovery requires the workspace owner, the current input revision, the current schedule version, and a request ID unused by generation or recovery. A schedule based on earlier inputs is ineligible. The contract accepts one participant with one or two assignments.
- The contract removes the withdrawn volunteer’s availability in a new revision. It enumerates at most 49 complete replacement mappings and validates each against the original protected assignments. It checks coverage, skills, availability, half-open overlap, and workload for the combined plan.
- The model sees only the enumerated options, fixed assignments, task metadata, and relevant public preference strings. The leader may return an option index. Validators independently review that option and can withhold approval for a clear preference improvement. Malformed or inconsistent model outputs can prevent a repair. A model failure or validator disagreement cannot create a no-fit record.
- A no-fit record means that full coverage is impossible with the unaffected assignments fixed. The withdrawal persists and no partial schedule is published. The historical schedule is still readable and marked stale in the current workflow.
- A successful repair publishes its predecessor and new revision atomically with the recovery record. Receipt links require matching finalized state, successful finalized execution, recipient, and exact recovery arguments. IDs pasted into a URL cannot promote an unrelated receipt.
- Hosted Studio activity is labeled simulation. Public-testnet and Studio deployments use separate runtime profiles. Bradbury Phase 3 checks the consensus deployment as well as chain identity and quotes fees before writes.

## Wallet fee approval

The recovery-enabled frontend uses the pinned GenLayer Transaction Kit. It quotes wallet deploys and writes on the configured chain and keeps an existing write simulation to size execution budgets. A review expires after 90 seconds. Before invoking the wallet, the app rechecks the policy fingerprint, deposit, gas ceiling and funds, along with the account, chain and transaction context. Wallet signing remains a separate user action. The gas ceiling applies to the app's requested envelope. Review any changes or fees shown by the wallet before signing.

If a wallet returns an EVM hash but the SDK cannot recover a GenLayer ID immediately, the app retains the broadcast receipt and blocks another write while it verifies the outcome. Legacy Phase 2 uses its existing SDK path. The current ShiftQuorum contract emits no outgoing messages. The app blocks quotes requiring message fees because this version of the Kit does not forward message allocations.
