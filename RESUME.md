# Resume ShiftQuorum

## Milestone V1 handoff

- Work on local branch `milestone/v1` in `/Users/alamin/GenLayer-Milestone-Workspace`. Provisional baseline `fe1f4dcf5ce370837a5cf4cefa16e79ed72fd112`. The owner confirmed approval and V1 eligibility. The exact Portal-reviewed SHA remains unverified.
- The recovery contract targets GenVM v0.4. Local regression and direct custom-validator tests use the [implementation and test instructions](README.md). GenLayer Dev 1.2.0 is enabled. The temporary verified Python environment is `/private/tmp/shiftquorum-v04.aQLd6g`.
- The six owner-approved Hosted Studio simulation transactions are complete. See [MILESTONE_V1.md](MILESTONE_V1.md) for the addresses, receipts, exact verifier command, and snapshot results. Resume using the verifier and existing receipts.
- Public release checkpoint. Run `SHIFTQUORUM_TESTNET_RPC=<public-intelligent-contract-rpc> node scripts/preflight.mjs bradbury`. The known CLI endpoint timed out during milestone preflight. After identity, unsigned constructor, and fee quote pass, obtain approval for the deployment and fixture writes. Run the same independent verifier against Bradbury with the real transaction IDs and state snapshots.
- GitHub publication, any Vercel production change, and real public transactions require separate owner approval. Live production remains on the original release. The owner manages all Builder Portal activity.

## Original project handoff

The scheduling contract, Vite app, logo assets, test suite and synthetic event fixture are in this checkout. Bradbury Phase 2 identity, 300/300 fee quoting, unsigned constructor, JSON LLM and custom leader/validator callback passed. The pinned v0.3.0 runner uses the custom `gl.vm.run_nondet` callback.

- Deployment transaction: `0xf6f18a551ee5c4efc0c36c916547dd9f8b8df8e01f7f96ff14bb1ae6662953c3`. Finalized successfully. Contract `0x58B9F0B2752DbffbF8829d72806bB39D4991c0f8`. Use this address rather than redeploying.
- Organizer workspace `f6dbf59ccaa56d044c3e7bb72a136b96c277d52b` finalized in transaction `0xb2b8de19670ab37af1acbe78dc9f8b23eb101fa21db37327684545b64c7b5764`. The repair café event ID is `6de503d1-3ae4-45b5-8852-f35a2db7bcce`. Its input revision 1 finalized in transaction `0xc8ea4495fb2fd62ce999f7fc6f59a069bf02169d576f05377f70b9c6b5d64fef`. Schedule V1 finalized in `0x056d448bc5fde309feb4026027e57ef53ec9b79dbade9d9e049abcac8193c1ce`. Cedar is at Welcome, Juniper at Setup, and Reed at Repair. Input revision 2 finalized in `0x260bba0a3467dd678d0afbd9177358afca4f941290d176e43b35d1e0eec6be35`. Schedule V2 finalized in `0x966ae8efff4c25dffd011e7698c34e3af5bdab0745e0cb5df5fdfc9617fddaa6`. Input revision 3 finalized in `0x4c771af30a039b336a69a8167515f29d45f7f44cec642b7bee6948456a7c1adf`. The certified conflict finalized in `0xa226a24ec24cfcf2d68880f3e6e1984358bea1894d63819a27818c7b5f1278cf`. Independent finalized reads verified V1 unchanged, V2 latest and V3 absent.
- Public repository published at `https://github.com/alaminvyn/shiftquorum-genlayer`.
- Git commit and status are available through `git rev-parse --short HEAD` and `git status --short`.
- During the original project release, the user authorized publishing and personally confirmed wallet connections and transaction signatures.
- Local deployment is available from the Vite URL with `?deploy`. Use the live transaction status and explorer link before attempting another deployment. If the browser was refreshed, the last transaction and local contract address are recovered from origin storage.
- The contract, demo IDs, and contextual transaction links are configured in `src/deployment.json`. Reproduce the finalized read with `node scripts/verify-event.mjs`.
- The owner authorized Vercel CLI sign-in for the Hobby scope. The direct production deployment is live at `https://shiftquorum-genlayer.vercel.app/`. GitHub auto-deploy was unavailable with the existing integration scope. Use Vercel CLI for future production deployments.
- The owner handled Builder Portal access, tags, and submission.
