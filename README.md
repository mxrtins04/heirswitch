# HeirSwitch — Stellar PreAuth Recovery

**HeirSwitch is built around Stellar Classic account and transaction capabilities. It is not a Soroban smart-contract recovery vault.**

A non-custodial Stellar Classic account recovery toolkit (TypeScript SDK and CLI) that lets an existing master-key-only Stellar `G...` account establish a pre-authorized recovery path and transfer account control after defined ledger inactivity conditions are satisfied. Assets, balances, and trustlines remain in the original account.

## Who it is for and what it solves

- **Target users:** Developers and operators managing existing Stellar Classic (`G...`) accounts who want a non-custodial inactivity recovery path without locking funds in a smart-contract vault or relying on hosted SEP-30 recovery servers.
- **Why Stellar Classic primitives are appropriate:** Stellar validators natively enforce CAP-21 transaction preconditions (`minAccountSequence`, `minAccountSequenceAge`), one-time `PreAuthTx` signers, and CAP-15 `FeeBumpTransaction` fee sponsorship directly on existing `G...` accounts. Keeping recovery at the Classic account layer avoids asset migration, escrow lockup, and Soroban TTL/storage archival risk. No Soroban smart contract is deployed, and the toolkit holds no private keys.
- **How it differs from SEP-30:** [SEP-30](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0030.md) uses hosted, identity-verifying recovery signer servers (e.g., email/SMS/OAuth) to co-sign signer updates when a user loses a device. HeirSwitch does **not** verify identity, run recovery servers, or replace SEP-30—it provides deterministic, time-delayed key rotation to a pre-designated recovery key enforced solely by Stellar validators.
- **What it adds beyond raw CAP-21:** Canonical, tamper-evident Recovery Kits (`b1-recovery-kit/v1`) with full envelope reconstruction; conservative read-only drift, reserve, and sponsorship verification (`HEALTHY` / `WARNING` / `RECOVERY_BLOCKED` / `UNKNOWN`) with optional independent Stellar RPC cross-checking (`--rpc`); and preflight-gated, heir-funded CAP-15 FeeBump construction and single-shot submission with outer-hash reconciliation.

## Supported vs. unsupported scope

- **Supported:** Existing funded Stellar Classic `G...` accounts controlled by a single master key; single fixed Ed25519 recovery destination; offline kit verification; live Horizon drift verification; unsigned arming, cancellation, heartbeat, and FeeBump builders; checked FeeBump submission.
- **Unsupported / unverified:** Multi-signer/existing-multisig owner accounts, Soroban smart-contract accounts, multi-heir asset splits, Mainnet execution, Ledger hardware wallets, mobile wallets, and wallet UI signing for cancellation/heartbeat/FeeBump. See [known limitations](docs/KNOWN_LIMITATIONS.md).

## Install from source and verify

The npm package is currently `"private": true` (source-distributed pending release review). Require Node.js 22.12+, npm, and Git:

```sh
git clone https://github.com/mxrtins04/heirswitch.git
cd heirswitch
npm ci --ignore-scripts
npm run typecheck
npm test
npm run check:package
```

Start with the [reviewer guide](docs/REVIEWER_GUIDE.md) for the short verification path covering offline tests, retained Testnet records, and an opt-in live Testnet run with disposable accounts.

## Use the CLI on Testnet

```sh
npm run build
node dist/src/cli.js --help
node dist/src/cli.js init --owner "$OWNER" --heir "$HEIR" --inactivity-days 180 --out recovery-kit.json
node dist/src/cli.js verify-offline recovery-kit.json --owner "$OWNER" --heir "$HEIR" --network testnet
node dist/src/cli.js verify recovery-kit.json
node dist/src/cli.js verify recovery-kit.json --rpc https://soroban-testnet.stellar.org
```

Use independently obtained public keys for `OWNER` and `HEIR`. Compare the unsigned arming envelope and its `T…` signer to the verified kit before signing it. Submit that envelope through your own signing tools and confirm it on ledger before relying on live verification. See the [wallet matrix](docs/WALLET_MATRIX.md) for tested paths.

`HEALTHY` reports that the plan is armed and passes the observed account checks at that ledger. Wait until `remaining_inactivity_sec` reaches zero, then build and submit the heir-funded FeeBump:

```sh
node dist/src/cli.js build-feebump recovery-kit.json --fee-source "$HEIR" --max-fee 2000
node dist/src/cli.js submit-feebump recovery-kit.json signed.xdr --fee-source "$HEIR" --max-fee 2000
```

Save the outer envelope returned by the heir's signing tool as `signed.xdr`. Match the fee bid used at construction. `build-cancel` and `build-heartbeat` also emit unsigned envelopes. Keep the kit confidential and backed up: anyone with its inner transaction can attempt to trigger recovery after inactivity, though the transaction grants control only to the fixed recovery key.

## Security assumptions

- Horizon and the local host clock are trust dependencies for snapshot freshness; pass `--rpc URL` (or `rpcUrl` / `rpcAdapter` in the SDK) to cross-verify Horizon against an independent Stellar RPC `AccountEntry` read (any discrepancy fails closed to `UNKNOWN`).
- CAP-21 tracks source-account sequence updates (`sequence_time`), not off-chain logins or fee-sponsored authorizations where the owner is not the sequence-bearing source.
- This project has no independent third-party security audit. Read the [security model](docs/SECURITY_MODEL.md) and [threat model](docs/THREAT_MODEL.md) before relying on any workflow.

## Project references

- [Reviewer guide](docs/REVIEWER_GUIDE.md) and [final readiness report](docs/DRIPS_FINAL_READINESS_REPORT.md)
- [Claim verification matrix](docs/CLAIM_VERIFICATION_MATRIX.md) and [final test evidence](docs/FINAL_TEST_EVIDENCE.md)
- [Architecture and SDK entry points](docs/ARCHITECTURE.md) and [Recovery Kit v1 format](docs/FORMAT_V1.md)
- [Security model](docs/SECURITY_MODEL.md), [threat model](docs/THREAT_MODEL.md), and [known limitations](docs/KNOWN_LIMITATIONS.md)
- [Competitor analysis](docs/COMPETITOR_ANALYSIS.md), [contribution guide](CONTRIBUTING.md), and [changelog](CHANGELOG.md)

## License

Apache-2.0 applies to this toolkit and the archived HeirSwitch vault, including its historical contributions. The npm package is private. [License text](LICENSE) · [Scope and attribution](docs/LICENSING.md)
