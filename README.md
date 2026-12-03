# Stellar PreAuth Recovery

Arm a recovery key for an existing Stellar account. If the account stops originating transactions for a chosen interval, an exact, pre-authorized transaction can rotate control to the designated recovery key. Assets stay in the original Stellar account.

The TypeScript library and command-line tool are for developers who manage Stellar Classic accounts. Use it with a master-key-only account and give the kit to a trusted recovery holder in advance. Stellar validators enforce the transaction hash, inactivity and signer change. The toolkit holds no keys, runs no recovery service, and deploys no contract.

## Run the Testnet demonstration

Install Node.js 22.12 or newer, npm, and Git. From a clean checkout:

```sh
npm ci --ignore-scripts
npm test
npm run test:testnet
```

The last command funds disposable accounts with Friendbot and sends real Testnet transactions. It takes a few minutes and requires internet access. It exercises arming, cancellation, activity and heartbeat, inactivity enforcement, heir-paid execution and control after recovery. See [Testnet evidence](docs/TESTNET_EVIDENCE.md) and [release limitations](docs/KNOWN_LIMITATIONS.md).

## Use the CLI on Testnet

```sh
npm run build
node dist/src/cli.js --help
node dist/src/cli.js init --owner "$OWNER" --heir "$HEIR" --inactivity-days 180 --out recovery-kit.json
node dist/src/cli.js verify-offline recovery-kit.json --owner "$OWNER" --heir "$HEIR" --network testnet
node dist/src/cli.js verify recovery-kit.json
```

Use independently obtained public keys for `OWNER` and `HEIR`. Compare the unsigned arming envelope and its `T…` signer to the verified kit before signing it. Submit that envelope through your own signing tools and confirm it on ledger before relying on live verification. See the [wallet matrix](docs/WALLET_MATRIX.md) for tested paths.

`HEALTHY` reports that the plan is armed and passes the observed account checks. Read `remaining_inactivity_sec` to tell when it can run. To execute after it reaches zero:

```sh
node dist/src/cli.js build-feebump recovery-kit.json --fee-source "$HEIR" --max-fee 2000
node dist/src/cli.js submit-feebump recovery-kit.json signed.xdr --fee-source "$HEIR" --max-fee 2000
```

Save the outer envelope returned by the heir's signing tool as `signed.xdr`. Match the fee bid used at construction. `build-cancel` and `build-heartbeat` also emit unsigned envelopes. Keep the kit confidential and backed up. Anyone with its inner transaction can attempt to trigger recovery after inactivity, but the transaction grants control only to the fixed recovery key.

## Project references

- [Architecture and SDK entry points](docs/ARCHITECTURE.md)
- [Recovery Kit format](docs/FORMAT_V1.md)
- [Security model](docs/SECURITY_MODEL.md) and [threat model](docs/THREAT_MODEL.md)
- [Competitor review](docs/COMPETITOR_ANALYSIS.md) and [Drips readiness](docs/DRIPS_READINESS.md)
- [Contribution guide](CONTRIBUTING.md) and [changelog](CHANGELOG.md)

The package metadata declares MIT OR Apache-2.0. The maintainer still needs to confirm the licensing terms and supply the applicable license files before open-source distribution.
