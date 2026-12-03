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

Useful follow-on work includes proving wallet and hardware signing paths, independently checking Horizon state against Stellar RPC, and extending recovery to additional account configurations with explicit authorization and reserve proofs. Keep reports and patches focused on a reproducible behavior or a supported integration.
