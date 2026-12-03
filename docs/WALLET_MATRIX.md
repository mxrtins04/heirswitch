# Wallet compatibility

These checks use disposable Stellar Testnet accounts. The owner signs the standard arming envelope in an installed wallet. The recovery inner transaction stays unsigned. Each result below applies to the tested operation and version.

| Wallet path | Status | Evidence and limits |
| --- | --- | --- |
| xBull browser extension 1.40.0 through Stellar Wallets Kit 2.8.0 | VERIFIED for Testnet arming | The wallet showed Testnet, Set options, fee and signer weight. It displayed the PreAuthTx as a 32-byte buffer. The displayed bytes decode to the exact armed `T…` address. The signed transaction body matched the unsigned input byte-for-byte. The signature verified on Testnet and failed offline under the Mainnet passphrase. [Confirmed ledger 6047220](https://stellar.expert/explorer/testnet/tx/4f25976562e04cdb17b9f064f7982fd61a2299a7691803a85951ed035d6cc2a6), [retained transaction and preview details](evidence/wallet-xbull-1.40.0.json). |
| Varial, formerly Freighter, browser extension 5.53.1 with Varial SDK 7.0.0 | VERIFIED for Testnet arming | The wallet blocked signing while Main Net was selected. After changing networks and approving the Test Net connection, it showed the fee, Set Options, signer weight, abbreviated hexadecimal signer and full envelope. The signed body was byte-identical and the signature verified only under the intended passphrase. [Confirmed ledger 6047242](https://stellar.expert/explorer/testnet/tx/fca7fb1014df4564a035938ab8942097be87baf7c5986ce248fcb5c3863bcf36), [retained transaction and preview details](evidence/wallet-varial-5.53.1.json). |
| Stellar Wallets Kit other modules and mobile wallets | UNVERIFIED | Repeat real signing, preview inspection and confirmation for each adapter. |
| Ledger app-stellar | UNVERIFIED | No hardware device was available in the USB inventory. Test on a physical device, confirm firmware and app versions, and inspect the device display. |
| Wallet signing for cancellation, heartbeat or FeeBump | UNVERIFIED | The SDK-driven Testnet proof covers these protocol paths. Wallet signing for those envelopes needs its own tests. |

The tests used Chromium 151.0.7922.34 with extensions from their official store listings. Arming transactions came from source `736931cc3e49206dfad552d018cfbbd07c6f8f26` and Stellar SDK 17.5.0. The temporary signing page used a loopback origin. The SDK submitted the wallet-signed envelope only after checking the signature and original transaction bytes. No signing keys or passwords were retained in this repository.

## Repeat an arming check

1. Install [Varial](https://chromewebstore.google.com/detail/freighter/bcacfldlkkdogcmkkibnjlakofdplcbk) or [xBull](https://chromewebstore.google.com/detail/xbull-wallet/omajpeaffjgmlpmhbfdjepdejoemifpe). In a disposable browser profile, create a Testnet-only owner account, fund it with Friendbot and select Testnet in the wallet.
2. Run the README's CLI `init` and `verify-offline` commands with independently confirmed owner and heir public keys. Save the resulting unsigned arming envelope.
3. Connect the wallet to a local signing page. For Varial, call `requestAccess()` and `signTransaction(xdr, { address, networkPassphrase })` with its SDK. For xBull, initialize [Stellar Wallets Kit](https://github.com/Creit-Tech/Stellar-Wallets-Kit) with `xBullModule`, select `XBULL_ID`, call `fetchAddress()`, and use the same signing parameters.
4. Review the operation, fee, Testnet indicator, signer identifier or raw bytes, and weight. Decline if the displayed envelope differs from the plan. Compare the returned transaction body to the unsigned body and verify the owner signature under the Testnet passphrase before submitting. Check Horizon for the exact PreAuthTx signer afterward.

When sent incomplete XDR, xBull displayed an invalid-transaction screen and Varial returned an API error. Neither produced a signature. The previews show the signer hash in bytes or abbreviated hex. The destination is only visible when decoding the recovery kit. Inspect the decoded kit offline first. [Varial wallet documentation](https://github.com/stellar/freighter-developer-docs) and [SEP-43 draft wallet interface](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0043.md).
