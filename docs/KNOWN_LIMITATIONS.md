# Known limitations

- The supported owner has a Classic `G…` account with a master key that can operate and cancel, plus this kit's single PreAuthTx after arming. Existing multisig, Soroban account contracts and concurrent recovery plans are outside the supported policy.
- Recovery changes control of the entire account. Sharing or partitioning assets requires a different workflow.
- CAP-21 observes sequence activity. Sponsored authorizations, off-chain activity and an owner acting only as operation source can leave the timer running.
- A private kit gives its holder the ability to trigger the fixed rotation after the delay. Preserve readable backups off chain and record the trusted heir address separately.
- A healthy snapshot cannot guarantee inclusion. Another transaction can change the source sequence or signer state, and a new ledger can change fees or reserves. The provider and host clock are part of the trust model.
- A missing signer plus a rotated account is evidence consistent with consumption. Confirm the transaction by hash before declaring the recovery complete. Horizon history may be pruned.
- Post-submission transport errors can hide a completed transaction. Inspect the outer hash before retrying. A failed applied transaction can consume sequence or a one-time signer.
- Wallet matrix applies only to recorded versions and networks. Testnet validation gives no Mainnet or hardware-wallet assurance. Package publication remains disabled pending release review and licensing confirmation.
