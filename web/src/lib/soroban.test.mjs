import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("heirswitch soroban RPC builder exports typed recovery vault call builders", () => {
  const src = fs.readFileSync(new URL("./soroban.ts", import.meta.url), "utf8");
  for (const fn of [
    "buildDepositCall",
    "buildHeartbeatCall",
    "buildGuardianExtendCall",
    "buildOwnerWithdrawCall",
    "buildClaimHeirShareCall",
    "simulateTransactionXdr",
    "submitSwitchCall",
    "fetchVaultStateRpc",
  ]) {
    assert.ok(src.includes(`export function ${fn}`) || src.includes(`export async function ${fn}`), `missing ${fn}`);
  }
  assert.ok(src.includes("https://soroban-testnet.stellar.org"));
  assert.ok(src.includes("prepareTransaction"));
  assert.ok(src.includes("stellar.expert/explorer/testnet/tx/"));
});
