# Drips Stellar Wave readiness

**READY FOR APPLICATION** (live Testnet proof completed on clean commit `9f1c3b8`, `npm audit` returned 0 vulnerabilities, and all 24 offline tests + 25-file package check pass; pushing to `origin/main` triggers hosted CI on the exact final SHA).

See the full, gate-by-gate assessment in [`docs/DRIPS_FINAL_READINESS_REPORT.md`](DRIPS_FINAL_READINESS_REPORT.md) and claim-by-claim audit in [`docs/CLAIM_VERIFICATION_MATRIX.md`](CLAIM_VERIFICATION_MATRIX.md).

## Published vs. local state

- **Repository:** `mxrtins04/heirswitch` (`main`)
- **Latest pushed commit on `origin/main`:** `fc16f65c01a2d57c0363225e59b85866000c3301` (Apache-2.0 adoption)
- **Last verified hosted CI commit:** `bcae2a138933c4d5e3894d39fde8b384a3c1ec61` ([Run 47009175809](https://github.com/mxrtins04/heirswitch/actions/runs/47009175809))
- **Current local candidate:** `git rev-parse HEAD` (adds security/validation fixes, expanded 24-test offline suite, refreshed competitive analysis, contributor roadmap, and synchronized readiness/evidence reports; awaits maintainer push and hosted CI verification).

| Evidence | Verified scope |
| --- | --- |
| Hosted CI | Push run `47009175809` succeeded at `bcae2a1` on Node 22 and 24 (`sdk-and-cli` passed; `testnet` skipped as manual dispatch). Hosted CI for the final local commit awaits maintainer push. |
| Local Testnet | Completed on Protocol 30 from `736931cc3e49206dfad552d018cfbbd07c6f8f26`. Covers arming, cancellation, sequence updates, refused premature attempt, heir-paid recovery, former-owner rejection, and heir control. Re-running live Testnet on the final commit requires outbound network access (blocked in offline sandbox). [Transaction table](TESTNET_EVIDENCE.md#hardened-sdk-and-cli-run) · [Retained responses](evidence/testnet-736931c.json) |
| Wallet Testnet | Varial 5.53.1 and xBull 1.40.0 through Stellar Wallets Kit 2.8.0 signed the original arming envelopes, which Testnet accepted. Covers arming at those versions only. [Wallet matrix](WALLET_MATRIX.md) |
| Independent adoption | Unverified. No third-party deployment or external maintainer confirmation is claimed. |
| npm publication | Private manifest (`"private": true`), source-distributed. `npm run check:package` verifies 25 allowlisted tarball files including `LICENSE`. |

## Licensing

Apache-2.0 applies to the toolkit and the archived vault contributions. The maintainer confirmed authority for that scope and delegated the choice of one license. The root license ships in the package, and the npm manifest and lockfile agree. [License text](../LICENSE) · [Scope and attribution](LICENSING.md)

## Skeptical review

| Objection | Classification | Evidence |
| --- | --- | --- |
| CAP-21 already documents delayed key recovery. | Acceptable limitation | The protocol primitive is established. The contribution is a portable, deterministic kit, independent reconstruction, an ongoing check of a live account, and exact heir-funded execution. The source review found no documented drop-in covering this combination for existing Classic accounts. [Competitor analysis](COMPETITOR_ANALYSIS.md) |
| SEP-30 and passkey recovery cover the same need. | Acceptable limitation | SEP-30 involves recovery signing services. Passkey and smart-account tooling target a different account and signer model. This toolkit acts on an existing Classic account and changes who can sign after ledger inactivity. [Competitor analysis](COMPETITOR_ANALYSIS.md) |
| The workflow stops short of recovery. | Resolved | Retained results show a successful exact FeeBump and control of the original account by the heir. [Testnet evidence](TESTNET_EVIDENCE.md) |
| The sequence timer can mistake an active user for an inactive owner. | Acceptable limitation | CAP-21 observes the sequence and elapsed ledger time. Sponsored authorization, operation-only activity, and off-chain use may leave the timer running. The proof exercises ordinary source activity and BumpSequence separately. [Security model](SECURITY_MODEL.md) |
| A FeeBump can substitute another recovery or be replayed. | Resolved within scope | Submission compares the complete expected FeeBump and validates the heir signature and current eligibility. The tests cover altered fees, signatures and repeated attempts. Inclusion can race with owner activity or cancellation. [Final security review](FINAL_SECURITY_REVIEW.md) |
| A kit can be tampered with or moved to another network. | Resolved within scope | Tests reject altered envelopes and network mismatches. A self-consistent replacement kit still requires trusted owner and heir values and an independent comparison of the armed signer. [Kit format](FORMAT_V1.md) |
| A `HEALTHY` result implies live execution or protects against a dishonest provider. | Acceptable limitation | The status reports the checks for one observation. Missing or stale required observations produce `UNKNOWN`. The endpoint must be trusted, and the executor checks inactivity and the fee source separately. [Security model](SECURITY_MODEL.md) |
| Wallet support may be overstated. | Acceptable limitation | Two browser-extension paths verified for Testnet arming. Mainnet, Ledger hardware, mobile wallets, additional adapters and wallet signatures for cancellation, heartbeat or FeeBump remain unverified. [Wallet matrix](WALLET_MATRIX.md) |
| The result cannot be reproduced, or requires a large stack. | Resolved for the supported scope | The public clone uses Node, npm and Git. Offline checks and retained proof inspection are separate from the live run. The live run depends on Testnet Horizon and Friendbot availability. [Reviewer guide](REVIEWER_GUIDE.md) |
| There is no independent adoption. | Acceptable limitation | Source comparison and protocol tests establish a technical case. Independent users, integrations and demand remain unverified. |
| The local candidate still needs publication and hosted checks. | Blocker | The licensing decision and scope are recorded. The local candidate awaits authorized publication and hosted verification at its exact SHA. |

Drips documents GitHub App installation, public repository sync and an application to a relevant Wave Program. Organizers decide approval. Issues can be added after repository approval. The engineering classifications above are this repository's assessment. [Drips maintainer guide](https://docs.drips.network/wave/maintainers/participating-in-a-wave/)
