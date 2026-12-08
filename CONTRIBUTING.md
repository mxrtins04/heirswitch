# Contributing

Use Node.js 22.12 or later, npm and Git. Run the local checks before posting a change.

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
npm audit --audit-level=high
npm run check:package
```

See the [reviewer guide](docs/REVIEWER_GUIDE.md) for a public-clone walkthrough. Run `npm run test:testnet` only when you intend to fund disposable accounts and submit real Testnet transactions. To retain an evidence file, set `TESTNET_EVIDENCE_OUT` to an unused path. Store public transaction hashes, result codes, account snapshots and runtime versions. Keep keys, browser profiles and recovery kits from real accounts out of Git and issue comments.

For protocol changes, write down the Stellar preconditions and add a behavior test. Keep the existing kit format readable or document a versioned migration. Record a specific ledger, transaction hash or fixture with any new claim of compatibility.

## Contributor roadmap

The flagship Classic workflow is functional; the following bounded areas extend it without breaking the existing `b1-recovery-kit/v1` contract:

1. **Wallet signing verification for cancellation, heartbeat, and FeeBump**
   - *Problem:* Only Testnet arming has been verified in Varial 5.53.1 and xBull 1.40.0; cancellation, heartbeat, and CAP-15 FeeBump signing in browser wallets remain unverified.
   - *Expected outcome:* Reproducible Testnet wallet-signing checks and sanitized evidence JSON for cancel, heartbeat, and FeeBump flows.
   - *Acceptance criteria:* Verified byte-identical signed body, passphrase-bound signature check, on-ledger Testnet confirmation, and updated `docs/WALLET_MATRIX.md`.
   - *Required knowledge:* Stellar Wallets Kit / SEP-43, CAP-15 FeeBump envelopes, browser wallet testing.
   - *Dependencies:* Disposable Testnet accounts and installed browser extensions.

2. **Hardware wallet (`app-stellar` on Ledger) and mobile wallet compatibility**
   - *Problem:* Hardware and mobile signing paths have not been tested on physical devices.
   - *Expected outcome:* Documented device display verification for `SetOptions(PreAuthTx)` and CAP-15 FeeBump envelopes on Ledger and at least one mobile wallet.
   - *Acceptance criteria:* Recorded firmware/app versions, exact device screen preview details, Testnet tx hash, and honest limitations in `docs/WALLET_MATRIX.md`.
   - *Required knowledge:* Ledger `app-stellar` / WebHID or `@ledgerhq/hw-app-str`, XDR transaction inspection.
   - *Dependencies:* Physical hardware device or mobile wallet on Testnet.

3. **Independent Stellar RPC cross-verification adapter**
   - *Problem:* Live verification currently relies solely on Horizon (`HorizonSnapshotAdapter`); a single dishonest or misconfigured Horizon endpoint could misreport account state.
   - *Expected outcome:* An optional read-only Stellar RPC (`getLedgerEntries` / `getLatestLedger`) adapter or cross-check mode that compares account signers, thresholds, sequence, and `seqTime` against Horizon.
   - *Acceptance criteria:* Disagreement between Horizon and RPC returns `UNKNOWN` (fail-closed), with offline unit tests and an opt-in Testnet verification test.
   - *Required knowledge:* Stellar RPC JSON-RPC API, `LedgerKey::Account` XDR decoding, TypeScript.
   - *Dependencies:* `@stellar/stellar-sdk` RPC client.

4. **Multi-signer and existing-multisig account policy (`b1-recovery-kit/v2`)**
   - *Problem:* `v1` intentionally restricts owners to master-key-only accounts so recovery cleanly removes prior authority.
   - *Expected outcome:* A versioned `v2` specification and verifier supporting explicit multi-signer cleanup (or documented policy rules) and reserve/sponsorship accounting for multi-signer accounts.
   - *Acceptance criteria:* New versioned schema, backward compatibility with `v1`, negative authorization tests proving no unintended signer remains active, and updated threat model.
   - *Required knowledge:* Stellar multisig weights/thresholds, CAP-21, reserve sponsorship rules.
   - *Dependencies:* Agreed `v2` format specification.

5. **Automated monitoring and liveness-reminder hook / JSON exit-code integration**
   - *Problem:* Owners using sponsored apps or infrequent transactions can experience silent drift or approaching inactivity without noticing.
   - *Expected outcome:* A lightweight, key-free scheduled check example (GitHub Action or cron wrapper) consuming `stellar-recovery verify` exit codes (`0`/`1`/`2`/`3`) and structured JSON reports.
   - *Acceptance criteria:* Deterministic exit-code handling, alert payload without secret leakage, and offline fixture tests.
   - *Required knowledge:* CLI automation, JSON schema consumption.
   - *Dependencies:* Existing `stellar-recovery verify` CLI.

6. **Sponsorship and reserve edge-case analyzer**
   - *Problem:* Accounts with complex reserve sponsorships or active DEX offers (`selling_liabilities`) can fail arming or recovery unexpectedly if reserves shift.
   - *Expected outcome:* Explicit pre-arming and pre-recovery reserve delta diagnostics explaining exact base-reserve requirements and sponsor transitions.
   - *Acceptance criteria:* Unit tests covering sponsored signers, sponsored subentries, and selling liabilities across `init` and `verify`.
   - *Required knowledge:* Stellar CAP-33 sponsored reserves, Horizon account fields.
   - *Dependencies:* `src/verifier.ts` and `src/cli.ts`.

7. **Public npm release readiness and provenance workflow**
   - *Problem:* `package.json` is currently `"private": true`, requiring source installation until a formal release is approved.
   - *Expected outcome:* A gated release workflow (with npm provenance, semver tagging, and clean-install smoke test) ready for maintainer activation when a `0.1.0` public release is authorized.
   - *Acceptance criteria:* Verified tarball install in clean directory, verified ESM + `.d.ts` exports and `stellar-recovery` bin, no automatic publishing on normal pushes.
   - *Required knowledge:* npm packaging, GitHub Actions OIDC provenance.
   - *Dependencies:* Maintainer authorization for public npm publication.
