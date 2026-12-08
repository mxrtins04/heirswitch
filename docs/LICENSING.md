# Licensing scope and decision

The maintainer confirmed authority to license the toolkit and archived vault, including their contributions, and delegated the choice of a single license. Apache-2.0 applies across both scopes. The root file contains the full Apache Software Foundation text. [Apache-2.0](../LICENSE)

## What the repository establishes

| Scope | Evidence in Git |
| --- | --- |
| Current Classic toolkit | The library and tests in `src/` and `test/` first appeared after the pivot under `mxr`, along with the npm metadata and package checker. The package first declared `MIT OR Apache-2.0` at `fa7465f`. The manifest and lockfile now declare `Apache-2.0`. |
| Archived Soroban vault | The initial README at `4a3d6e3` and contract manifest at `9b9e9fd` declare `MIT OR Apache-2.0`. The archived README at `c3debbd578f2d46ab3cecfb86f09d3a5a8b9a25c` expresses the same choice in reverse order. The vault under `contracts/heirswitch/` and the consumer app under `web/` remain in history after their removal in `6ae44a8`. |
| Existing notices | The pre-resolution history contained no separate license text or copyright notice. The new root license applies to the covered project material. The package check requires that it ship with the private npm package. |

The commit records name `mxr` as the author and committer of the license declarations. The labels below appear as author and committer identities. They record attribution and do not establish legal names or copyright ownership. The project relies on the maintainer’s confirmation of authority and scope.

| Git identity | Contributions visible in history |
| --- | --- |
| `mxr` | Primary maintainer on `main`. The archive includes vault implementation and test work plus web changes; this identity also authors all post-archive commits for the Classic recovery toolkit. |
| `Ini` | Five archived web commits. They introduced the Freighter adapter and work on the heartbeat and heir-claim interface, route layout and dashboard (`d75dcfe`, `dae70ac`). |
| `oyin` | Eight archived commits for contract tests, build automation and documentation (`a8b2ee4`, `a07b873`). Git still attributes the opening seven lines of today's `.github/workflows/ci.yml` to `a07b873`. Include that carryover when confirming the scope of the current tree. |

Git shows the Stellar SDK and tooling as npm dependencies. The vault used registry dependencies and GitHub Actions. The package dry run contains no vendored dependency tree. The review found no identifiable vendored source or copy attribution in the tracked files inspected. That check cannot establish the origin of unattributed code. Dependency terms and any upstream attribution continue to apply. Git attribution is preserved. The maintainer supplied no separate holder names, years, or additional notices, so this update adds no project-specific copyright statement.

## Archived snapshots

Historical snapshots preserve the license declarations that appeared at the time. The current scope statement includes the archived contract, web app, tests, build scripts, and documentation in Git history. The archived vault remains at `c3debbd578f2d46ab3cecfb86f09d3a5a8b9a25c`.

Publication of the local commits remains a separate decision.
