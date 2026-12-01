# ShiftQuorum

ShiftQuorum coordinates single-day community events. Organizers enter task slots, skills, availability, workload limits, and natural-language preferences. GenLayer generates and evaluates assignments that the team can use on a shared scheduling board.

[Open the original live workspace](https://shiftquorum-genlayer.vercel.app/) · [Original Bradbury contract](https://scan.bradbury.genlayer.com/address/0x58B9F0B2752DbffbF8829d72806bB39D4991c0f8) · [Milestone V1](MILESTONE_V1.md)

Milestone V1 runs on Hosted Studio (chain 61999). [Wallet-free reviewer site](https://shiftquorumv1.vercel.app/) · [Studio Explorer contract `0x6d73E49F33A5F6b09279A4d59aEccce4fF3e6F3e`](https://explorer-studio.genlayer.com/address/0x6d73E49F33A5F6b09279A4d59aEccce4fF3e6F3e)

## How it works

A single Python Intelligent Contract owns the workflow. A Bradbury leader proposes assignments with a JSON LLM call. Validators check the same frozen event input and perform their own semantic review through the pinned runner's custom `gl.vm.run_nondet` callback. A proposed preference improvement used to reject a candidate must itself pass hard constraints. The contract rechecks complete task coverage, known IDs, skill compatibility, availability, half-open intervals, and workload caps before writing a schedule.

The app reads finalized state. Each schedule points to its immutable input revision. An availability edit creates a new input revision and leaves past assignments accessible. A task with zero eligible participants yields a stored conflict instead of a schedule version. Failed model execution and disagreement do not certify infeasibility.

**Milestone V1 adds schedule recovery.** An organizer records one volunteer withdrawal affecting up to two shifts. The contract protects every other assignment and enumerates the replacements that fit. GenLayer validators compare volunteer preferences when several valid repairs exist. The app shows the before-and-after assignments and keeps a version-linked history. When coverage would require moving a protected assignment, the old schedule becomes stale and the affected shifts remain visibly uncovered.

An event supports up to eight people and eight task slots. Times are integer wall-clock minutes from midnight on the event date in a fixed UTC offset. `24:00` is allowed as an end time. Multi-day events, timezone transitions, independent participant accounts, and optimality guarantees are outside the scope.

## Run locally

Use Node.js 24 and pnpm. Install dependencies with `pnpm install --frozen-lockfile`. Run `pnpm dev`, `pnpm lint`, `pnpm test`, and `pnpm build`. The default profile opens the original workspace defined in `src/deployment.json`.

Set `VITE_SHIFTQUORUM_NETWORK=studionet` for Hosted Studio simulation or `VITE_SHIFTQUORUM_NETWORK=bradbury` for Bradbury Phase 3. Set `VITE_SHIFTQUORUM_CONTRACT` to an address on that network. Bradbury Phase 3 also requires its public Intelligent Contract endpoint in `VITE_SHIFTQUORUM_RPC`. The optional workspace and event values in `.env.example` open a reviewer event by default. Every `VITE_` value is public.

For the milestone contract, use Python 3.12 with `genlayer-test==0.30.2`, `genlayer-py==0.19.2`, and `genvm-linter==0.11.1rc2`. Run `GENVM_VERSION=v0.6.0-rc14 genvm-lint check contracts/shiftquorum.py` and `GENVM_VERSION=v0.6.0-rc14 python -m pytest -q tests/direct`. `node scripts/preflight.mjs studionet` simulates the constructor and fetches an unsigned fee quote. For Bradbury, set `SHIFTQUORUM_TESTNET_RPC` and use `node scripts/preflight.mjs bradbury`.

Public event URLs include workspace and event IDs. A funded Bradbury wallet is required for public-testnet writes. Use synthetic aliases and keep personal data out of public inputs and calldata. See [Security](SECURITY.md), the [Reviewer Guide](REVIEWER_GUIDE.md), and [original deployment evidence](submission-assets/VERIFICATION_EVIDENCE.md).

### Wallet fee review QA

Run `pnpm lint`, `pnpm test`, and `pnpm build`. For the optional desktop and mobile browser regression, start `VITE_SHIFTQUORUM_NETWORK=studionet pnpm dev --host 127.0.0.1 --port 4178 --strictPort` and run `node tests/browser/fee-review.mjs` from the repo root with Playwright available. Set `SHIFTQUORUM_PLAYWRIGHT_MODULE` to use a local Playwright module or `SHIFTQUORUM_BROWSER` to use an installed Chromium-based executable. The suite intercepts external calls, uses a mock wallet and writes screenshots to `artifacts/transaction-kit/`. These screenshots and results are local QA. The published reviewer receipts are separately documented Hosted Studio simulation evidence.
