#!/usr/bin/env bash
set -euo pipefail

NETWORK="${STELLAR_NETWORK:-testnet}"
SOURCE_IDENTITY="${STELLAR_SOURCE:-alice}"
WASM_PATH="${CARGO_TARGET_DIR:-target}/wasm32v1-none/release/heirswitch.wasm"

echo "Building HeirSwitch Soroban contract (stellar contract build)..."
stellar contract build

if [ ! -f "$WASM_PATH" ]; then
  echo "Error: compiled WASM not found at $WASM_PATH" >&2
  exit 1
fi

echo "Deploying HeirSwitch WASM to Stellar $NETWORK as $SOURCE_IDENTITY..."
CONTRACT_ID=$(stellar contract deploy \
  --wasm "$WASM_PATH" \
  --source "$SOURCE_IDENTITY" \
  --network "$NETWORK")

echo "Deployed HeirSwitch Contract ID: $CONTRACT_ID"
echo "Set NEXT_PUBLIC_HEIRSWITCH_CONTRACT_ID=$CONTRACT_ID in web/.env.local"
