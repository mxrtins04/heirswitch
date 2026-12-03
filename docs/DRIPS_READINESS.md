# Drips Stellar Wave readiness

**CONDITIONALLY READY — NAMED BLOCKERS REMAIN**

The flagship recovery flow has Testnet evidence. The repository is available for technical inspection. Before applying, confirm licensing and publish the reviewer patch.

## Published state

The repository is `mxrtins04/heirswitch`. Its default branch is `main`. The verified published commit is `bcae2a138933c4d5e3894d39fde8b384a3c1ec61`. The hosted result below applies to that commit. The final local reviewer patch can be identified with `git rev-parse HEAD`. [Public commit](https://github.com/mxrtins04/heirswitch/commit/bcae2a138933c4d5e3894d39fde8b384a3c1ec61)

| Evidence | Verified scope |
| --- | --- |
| Hosted CI | Push run 47009175809 succeeded. Node 22 and 24 both passed the lockfile install, typecheck, offline tests, dependency audit, and package check. The live `testnet` job was skipped because it runs only on a manual Testnet dispatch. [Run and jobs](https://github.com/mxrtins04/heirswitch/actions/runs/47009175809) |
| Local Testnet | Completed on Protocol 30 from `736931cc3e49206dfad552d018cfbbd07c6f8f26`. The run covers arming, cancellation, sequence updates, a refused premature attempt, heir-paid recovery, former-owner rejection, and heir control. [Transaction table](TESTNET_EVIDENCE.md#hardened-sdk-and-cli-run) · [Retained responses](evidence/testnet-736931c.json) |
| Wallet Testnet | Varial 5.53.1 and xBull 1.40.0 through Stellar Wallets Kit 2.8.0 signed the original arming envelopes, which Testnet accepted. These tests cover arming at those versions. [Wallet matrix](WALLET_MATRIX.md) |
| Independent adoption | Unverified. The retained ledger and wallet checks demonstrate behavior. They provide no evidence of third-party deployment or demand. |
| npm publication | Private manifest, with no package at the public npm registry name when checked. The package check inspects what an npm tarball would contain. |

The final reviewer patch changes documentation. Its local checks cover the same implementation and lockfile used for public CI. See the [offline and Testnet reproduction guide](REVIEWER_GUIDE.md).

## Licensing

The archived vault's final README lists Apache-2.0 OR MIT at `c3debbd`. The Classic toolkit has declared the equivalent MIT OR Apache-2.0 in its package metadata since `fa7465f`. This is evidence of the intended dual-license arrangement. GitHub reports no detected license and the tracked history contains no license text. Git records three author identities on `main`. All post-pivot commits use one of them. Commit attribution does not establish the rights to license the repository and archived history.

The maintainer must confirm who can license the covered material, whether the dual license should cover the current toolkit and archived contributions, and the exact copyright and attribution notice. If the archived work has different terms, record that scope explicitly. Once confirmed, the applicable canonical license texts and notices can be added and checked in the tarball. The current private package metadata remains the documented declaration pending that decision.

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
| Ownership, publication status or instructions are unclear. | Blocker | The public SHA and hosted run are recorded. License authority, scope and notices still need confirmation. The reviewer patch is local pending authorized publication. |

Drips documents GitHub App installation, public repository sync and an application to a relevant Wave Program. Organizers decide approval. Issues can be added after repository approval. The engineering classifications above are this repository's assessment. [Drips maintainer guide](https://docs.drips.network/wave/maintainers/participating-in-a-wave/)
