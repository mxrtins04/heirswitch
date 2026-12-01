# HeirSwitch

TTL-Aware Dead-Man's Switch & Multi-Heir Asset Recovery Vault on Stellar Soroban.

## Overview

HeirSwitch protects self-custodied Stellar assets against key loss or incapacitation. The owner deposits SEP-41 tokens, configures an inactivity window and multi-heir basis-point splits (strictly summing to `10,000` bps), optionally designates a trusted guardian, and clicks **"I'm Alive"** (`heartbeat`) to reset the countdown and explicitly extend Soroban persistent/instance storage TTL.

### Smart Contract (`contracts/heirswitch` — `soroban-sdk 29.0.1`)
- **Vault & Heartbeat:** `init`, `deposit`, `heartbeat` (resets inactivity timer + bumps persistent/instance TTL), `owner_withdraw`, `update_inactivity_window`, `update_heirs`, `set_guardian`, `guardian_extend`.
- **Heir Recovery & Queries:** `claim_heir_share` (trustless proportional payout after inactivity expires, double-claim protected), `preview_heir_payout`, `has_claimed`, `is_claimable`, `time_remaining`, `unlock_timestamp`, `unclaimed_balance`, `list_heirs`, `heir_count`, `get_guardian`, `get_vault`, `is_initialized`.
- **Typed Events & Auth Tests:** Emits modern `#[contractevent]` records across all transitions and includes 9 Soroban host tests with 3 explicit `require_auth()` authorization-failure panic tests (`heartbeat`, `guardian_extend`, `claim_heir_share`).

### Web Consumer App (`web/` — Next.js 15 / React 19 / TypeScript)
- Interactive multi-tab UI (`Owner Heartbeat & TTL`, `Guardian Panel`, `Heir Claim Portal`, `Receipts`) with live countdown & TTL health indicator, Freighter wallet XDR signing (`web/src/lib/wallet.ts`), `@stellar/stellar-sdk` Soroban RPC simulation & submission (`web/src/lib/soroban.ts`), and Stellar Expert Testnet links.

## Build, Test & Verify

Run the complete single-command verification script (Rust contract tests, optimized `stellar contract build` WASM compilation, and Node web tests):

```bash
./scripts/verify-all.sh
```

### Deploy to Stellar Testnet

```bash
cp web/.env.example web/.env.local
STELLAR_SOURCE=alice ./scripts/deploy-testnet.sh
# Paste the printed Contract ID into web/.env.local (NEXT_PUBLIC_HEIRSWITCH_CONTRACT_ID)
cd web && npm install && npm run dev
```

## License

Apache-2.0 OR MIT
