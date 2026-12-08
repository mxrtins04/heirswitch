# Stellar Testnet Evidence (Protocol 30)

**Network:** Stellar Testnet (`https://horizon-testnet.stellar.org`, `Test SDF Network ; September 2015`)  
**Protocol / Core / Horizon:** Protocol `30`, `stellar-core 30.0.0`, `horizon 30.0.1`  
**SDK:** `@stellar/stellar-sdk 13.3.0` | **Node.js:** `v22.23.5`  
**Date:** 2026-12-02

---

## 1. End-to-End SDK + CLI Proof (`npm run test:testnet`)

Executed `test/testnet.e2e.test.ts` (real wall-clock `minSeqAge = 20s`, fresh CLI subprocess `node dist/src/cli.js verify`, CAP-15 Fee-Bumped execution, post-recovery heir proof, and consumed-kit detection):

- **Owner (`G...`):** `GD3YRVHESM3HWLWEXOBLAYV3CECLZSOTONRJZSXYIEDWUSU7LVKZHIHD`
- **Heir (`G...`):** `GDIBGRPQCJPLK7OR6TIJ7WAR6IKQ6NUPCVFJLBYG3IC6OPKPZ3SC2GD5`

| Step | Transaction Hash | Stellar Expert Link |
|---|---|---|
| 1. Arm `PreAuthTx` (`SetOptions`) | `8868d4512b277e288f88eb00f94a0c7ab70800652fd20e5f0d46986b12cd1dc7` | https://stellar.expert/explorer/testnet/tx/8868d4512b277e288f88eb00f94a0c7ab70800652fd20e5f0d46986b12cd1dc7 |
| 2. Owner `BumpSequence` Heartbeat | `85da4c36c27777ae9f21f1141232184b7335d44f926e1dd5c028797f72b0fe0f` | https://stellar.expert/explorer/testnet/tx/85da4c36c27777ae9f21f1141232184b7335d44f926e1dd5c028797f72b0fe0f |
| 3. Heir CAP-15 `FeeBumpTransaction` Recovery | `09b4b89c06f06179e2b76f04b8625de2a7a349c7a893b90712884f7d5b496e68` | https://stellar.expert/explorer/testnet/tx/09b4b89c06f06179e2b76f04b8625de2a7a349c7a893b90712884f7d5b496e68 |
| 4. Post-Recovery Heir Control (`ManageData`) | `d268f3d88f622a7fd938b4cbc1bf3c4d44f6fd0f8abf28be8a5800ed1dc864f9` | https://stellar.expert/explorer/testnet/tx/d268f3d88f622a7fd938b4cbc1bf3c4d44f6fd0f8abf28be8a5800ed1dc864f9 |

**Verified Assertions:**
- Fresh subprocess `node dist/src/cli.js verify` returned `HEALTHY` (exit `0`) before recovery.
- Premature `buildRecoveryFeeBumpTransaction` refused with `inactivity window not yet elapsed`.
- After the ledger observed at least `20s` of sequence inactivity, heir-funded `FeeBumpTransaction` rotated control and auto-removed `PreAuthTx`.
- Post-recovery `verifyRecoveryHealth` returned `RECOVERY_BLOCKED` (`already consumed`).

---

## 2. Protocol Negative & Non-Source Activity Proofs (Feasibility & Blocker Gates)

- **Premature recovery (`tx_bad_minseq_age_or_gap`, `PreAuthTx` preserved):** Verified on `GALYXLFPEUTWWDG3MGNTGKPOO3M2XDXYIZRZHJGYIHD5BX7ZXXUMWNUR` (arm tx `c670f60603dad59c71fc55bffa752d2245a308308e1d7e0af91e7bda9fd8b81b`, executed via FeeBump `b38b4fb7161bb8cdd9f140f937d956ff09a859f09d8a0ab040a59d62cbc03c4f`).
- **Non-source sponsored tx leaves `seq_time` unchanged:** Owner `GCOAGEHCXMJQYDWKBFGK6V3NPM5BM7YKUDMCE4PFIGQTIURMKOUYVXIS` baseline `a7d2f7c42bb10f3f9e550981520516a905450027bb89c57b249aff884f076f16` (`seq_time=1796195211`), owner-signed sponsored payment `71e56e9de82b6f3b3a5fd495e34feb87f2eeab388f278d37a3790380caccecf5` (XLM moved, `seq_time` unchanged), followed by `BumpSequence` heartbeat `eddec4cc6a3cd75af4dffd71f23fd48d4d783631c5045b13645338dc31d8fb8d` (`seq_time` advanced `+30s`).

For offline inspection and the opt-in live reproduction command, see the [reviewer guide](REVIEWER_GUIDE.md).

## Hardened SDK and CLI run

The sections above record the original milestone proof. The complete hardened run used clean source `736931cc3e49206dfad552d018cfbbd07c6f8f26`, Node.js 22.23.5, Stellar SDK 17.5.0, Protocol 30, Core 30.0.0 and Horizon 30.0.1. It ran against SDF Testnet on 2026-12-03. The owner and heir were fresh disposable accounts.

| Step | Ledger | Transaction or result |
| --- | ---: | --- |
| Revoke provisional arming | 6047125 | [83e5d4f5…](https://stellar.expert/explorer/testnet/tx/83e5d4f52961fbca451edbee075944c797944bfd188c1c3af4d0bd40edfdc2c5) |
| Arm exported kit | 6047127 | [f50553a0…](https://stellar.expert/explorer/testnet/tx/f50553a0f521d57f22033078c3e5c2a89a83253fbff2c7d1459b3e9d524f083d) |
| Fresh CLI import and status | 6047128 | Offline exact identity verified and live report HEALTHY. See raw ledger observed by the CLI. |
| Ordinary owner ManageData | 6047131 | [b4a42d4b…](https://stellar.expert/explorer/testnet/tx/b4a42d4bf1b84bd2cb4ef8077930085eb7b53ececb5f24355154efd677074c3e), sequence time advances 20 seconds |
| Unauthorized heartbeat | Rejected before inclusion | `tx_bad_auth`, owner sequence and sequence time unchanged |
| Owner heartbeat | 6047135 | [086ce498…](https://stellar.expert/explorer/testnet/tx/086ce498bc332567fb37ed893be23413a4354d4590125d562b470e9eab360ce7), sequence time advances another 20 seconds |
| Premature FeeBump | Rejected before inclusion | `tx_fee_bump_inner_failed` / `tx_bad_minseq_age_or_gap`, matching signer and source sequence preserved |
| Heir FeeBump after inactivity | 6047150 | [f45085cb…](https://stellar.expert/explorer/testnet/tx/f45085cbb3fcc4c4e8eed08894cb9abb4eea52eba041449d85d08f6464e3887f), exact inner hash `d22c8a101d7594ea9556201f810cbf38f7945ecffe7b8b1ae760c634319500b0` |
| Duplicate through SDK | Preflight refused | RECOVERY_BLOCKED. No second POST. |
| Former owner signs ManageData | Rejected before inclusion | `tx_bad_auth`, recovered account signer set and source sequence unchanged |
| Heir signs ManageData | 6047154 | [6d270eae…](https://stellar.expert/explorer/testnet/tx/6d270eae07a4bccbc5e97cd165bd335c6bc6e5a471a804cb2c039157ce02f932) |
| Verify consumed kit | See raw ledger | RECOVERY_BLOCKED, with transaction result confirming rotation and removal of the PreAuthTx signer |

The preflight stopped premature SDK construction. A separately constructed, lower-bid FeeBump was then submitted to show the actual protocol rejection. The rejected heartbeat and successful heartbeat share a hash because only their signatures differed. In successful recovery the heir was the fee payer and the owner's native balance was unchanged across that transaction.

[Sanitized Testnet responses and verification reports](evidence/testnet-736931c.json) include the exact kit, network and runtime details, ledger observations, transaction records with result XDR, and the original response bodies for protocol rejections. SHA-256 is `0ebe9bca10c18b5032a83501d94d9ff78a458f20404c3ce5f0acf7ee7d9c01a8`.

The earlier exact-SHA attempts stopped on provider connectivity. At `6d206a2`, arming, cancellation and ordinary activity were confirmed and the bad heartbeat was rejected before an account fetch failed. The first `736931c` attempt stopped during Friendbot funding. The complete run of `736931c` used the same code in a clean checkout and succeeded after rerunning with network access outside the execution sandbox. Repeat runs still depend on SDF endpoint availability.

## 2026-12-08 clean-SHA run (`9f1c3b8`)

A fresh end-to-end live Testnet run executed on clean commit `9f1c3b807db9bcb41c429252bad861b85152a7be` (`tracked_source_dirty: false`), Node.js `v22.23.5`, Stellar SDK `17.5.0`, Protocol `30`, Core `30.0.0`, and Horizon `30.0.1` against SDF Testnet (`https://horizon-testnet.stellar.org`).

- **Owner (`G...`):** `GBEX7KZDHTCM5MMQNNNYHULQWHL6PR3JY7NDQB5EQHA566FBUKFJLBJZ`
- **Heir (`G...`):** `GB5YRDXJI6QM5FU5TWTVHULL54LIFHS7AWKN6PQF4D5HYRQ3JGXCGBIU`
- **Armed `PreAuthTx`:** `TDJIETK3J2QWIX3B4KN5GLN7PTLG67C42K5HRSHOBY3B4GFKWPCFER32`
- **Inner recovery hash:** `d2824d5b4ea1645f61e29bd32dbf7cd66f7c5cd2ba78c8ee0e361e18aab3c452`

| Step | Ledger | Transaction or result |
| --- | ---: | --- |
| Revoke provisional arming | 6142164 | [bf577b5c…](https://stellar.expert/explorer/testnet/tx/bf577b5c008a267e4729b5d644f1b63c63621777b65bcdfba3ae2ef76cf6467f) |
| Arm exported kit | 6142166 | [b7bc7d89…](https://stellar.expert/explorer/testnet/tx/b7bc7d8922028b80f1c18e0428e3fe76f05ca59bdecfd131cb25d94778d58d8d) |
| Ordinary owner `ManageData` | 6142170 | [297a4d1d…](https://stellar.expert/explorer/testnet/tx/297a4d1d5c48aa4e16dd1183cd6cda1c7d03b66f55b8b7b68c0bd6096d18539c) |
| Unauthorized heartbeat | Rejected before inclusion | `tx_bad_auth`, owner sequence and `sequence_time` unchanged |
| Owner heartbeat (`BumpSequence`) | 6142174 | [fcd103fb…](https://stellar.expert/explorer/testnet/tx/fcd103fb0f72ed35e870f0e8f738fc90fc85dc5a838dcce1cd5ea8df09685349) |
| Premature FeeBump | Rejected before inclusion | `tx_fee_bump_inner_failed` / `tx_bad_minseq_age_or_gap`, signer and sequence preserved |
| Heir CAP-15 FeeBump recovery | 6142187 | [f9d710f8…](https://stellar.expert/explorer/testnet/tx/f9d710f84d981395b35570f3269497d97b2bbb12119ba8dc236599ecdc5c213e), owner balance unchanged at `9999.9999500 XLM` |
| Former owner signs `ManageData` | Rejected before inclusion | `tx_bad_auth`, recovered signers and sequence unchanged |
| Heir signs `ManageData` | 6142190 | [539e8600…](https://stellar.expert/explorer/testnet/tx/539e86003c7fcef58a123e5aed2394b170622974e091214bde65756e4baef99f) |

[Sanitized Testnet responses and verification reports (`9f1c3b8`)](evidence/testnet-9f1c3b8.json) — SHA-256: `7d435ed921c47b9a66f46e5c397646aeb126cd72e81bc7da97ef29f2ee1130ea`.
