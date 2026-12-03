# Drips Stellar Wave readiness

**CONDITIONALLY READY — NAMED BLOCKERS REMAIN**

The Testnet run arms an existing Stellar account, checks that recovery remains available, and rotates control after inactivity. It uses the exact transaction authorized when the operator armed recovery. The public repository still points to its earlier archived-vault commit and the maintainer still needs to confirm licensing. Those are application blockers. The evidence supports a bounded Testnet toolkit, with wallet-specific sign-off and Mainnet limits described separately.

## Official process and engineering review

Drips asks maintainers to onboard their GitHub organization, install the Wave GitHub App, sync a public repository, and apply it to a relevant program. The program organizers decide approval. Issues may be added after repository approval. The table below applies the internal engineering rubric. Program organizers assess the application. [Drips maintainer guide](https://docs.drips.network/wave/maintainers/participating-in-a-wave/)

| Review question | Status | Evidence |
| --- | --- | --- |
| Stellar protocol fit | Verified | CAP-21 sequence age and PreAuthTx, CAP-15 fee sponsorship, and Classic SetOptions determine the outcome. |
| A specific user has a clear job | Partial | The target is a Stellar Classic master-key account operator planning for key loss or inactivity. Demand and adoption remain unverified. |
| Flagship workflow is complete for the supported scope | Verified | Live arming, kit import, health observation, liveness updates, cancellation, execution and heir control. |
| Dependencies match the current stack | Verified | Registry SDK 17.5.0, Testnet Protocol 30, Node 22 and 24. Stellar CLI remains optional. |
| Tests exercise behavior | Verified | Offline toolkit and CLI tests, adversarial cases, and a live ledger run. |
| Live execution evidence exists | Verified | Original milestone evidence and fresh source-pinned full execution. |
| A reviewer can reproduce it | Partial | Clean local run, documented commands, retained raw results and hashes. Hosted CI and an independent reviewer run remain unverified. |
| Limitations are bounded | Verified | Supported signer topology, ledger-based inactivity, trust in Horizon and Testnet scope. |
| Security controls cover the principal failure modes | Verified within scope | Strict input and envelope identity, fail-closed preflight, exact signed FeeBump, registry audit and listed trust assumptions. |
| Workflow differs from nearby options | Partial | CAP-21 demonstrates the protocol primitive. The checked kit, health and execution workflow is the candidate contribution. No claim of global uniqueness. |
| Contributions can extend a working base | Partial | Wallet or hardware verification, additional signer topology proof and independent ledger verification are concrete follow-on work. |
| The public repository is reviewer-verifiable today | Failed | GitHub default branch resolves to `c3debbd578f2d46ab3cecfb86f09d3a5a8b9a25c`, the archived-vault baseline. The tested candidate is local. |

## Skeptical review

| Priority | Remaining objection | Resolution |
| --- | --- | --- |
| BLOCKER | Reviewers cannot see the tested candidate on the public default branch. | Publish the reviewed candidate after explicit authorization, then verify the hosted SHA and checks. |
| BLOCKER | The package metadata lists MIT OR Apache-2.0, but the repository provides no license text. | Maintainer confirms licensing terms and adds applicable license files before distribution. |
| MEDIUM | Wallet compatibility is version- and operation-specific. | Real Varial and xBull arming passed on Testnet. Keep untested hardware, alternate wallet envelopes and Mainnet outside compatibility claims. [Wallet matrix](WALLET_MATRIX.md) |
| MEDIUM | A hostile or misleading Horizon endpoint can falsify the input to a read-only health check. | The verifier checks freshness and consistency. Endpoint choice remains a trust decision. |
| MEDIUM | Some owners stay active off chain or use only sponsored authorization. | The product cannot infer human activity. Users must choose a sequence-bearing activity policy they can sustain. |
| MEDIUM | The protocol primitive is public and implementation demand is unproven. | Describe the tested tooling workflow. Bounded source research found related tools and no established drop-in equivalent. |
| LOW | Testnet or Friendbot outages can interrupt evidence collection. | Keep sanitized, source-pinned evidence and publish fresh reproductions when the public endpoint is available. |

The maintainer's next action is to confirm the license and applicable ownership notice. Application follows public repository verification and review of the wallet limitations. [The final evidence](FINAL_TEST_EVIDENCE.md) and [security findings](FINAL_SECURITY_REVIEW.md) support that review.
