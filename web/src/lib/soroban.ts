/**
 * Soroban RPC & XDR invocation builder for HeirSwitch TTL-aware recovery vault contracts.
 */

export interface SorobanNetworkConfig {
  rpcUrl: string;
  networkPassphrase: string;
  contractId: string;
}

export const TESTNET_CONFIG: SorobanNetworkConfig = {
  rpcUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: "Test SDF Network ; September 2015",
  contractId: process.env.NEXT_PUBLIC_HEIRSWITCH_CONTRACT_ID ?? "",
};

export interface SwitchCallSpec {
  contractId: string;
  method: "deposit" | "heartbeat" | "guardian_extend" | "owner_withdraw" | "claim_heir_share";
  sourceAccount: string;
  args: Array<{ type: "address" | "i128"; value: string }>;
}

export function buildDepositCall(
  contractId: string,
  owner: string,
  amountStroops: bigint
): SwitchCallSpec {
  if (amountStroops <= 0n) {
    throw new Error("Deposit amount must be positive stroops");
  }
  return {
    contractId,
    method: "deposit",
    sourceAccount: owner,
    args: [{ type: "i128", value: amountStroops.toString() }],
  };
}

export function buildHeartbeatCall(contractId: string, owner: string): SwitchCallSpec {
  return {
    contractId,
    method: "heartbeat",
    sourceAccount: owner,
    args: [],
  };
}

export function buildGuardianExtendCall(contractId: string, guardian: string): SwitchCallSpec {
  return {
    contractId,
    method: "guardian_extend",
    sourceAccount: guardian,
    args: [],
  };
}

export function buildOwnerWithdrawCall(
  contractId: string,
  owner: string,
  amountStroops: bigint
): SwitchCallSpec {
  if (amountStroops <= 0n) {
    throw new Error("Withdrawal amount must be positive stroops");
  }
  return {
    contractId,
    method: "owner_withdraw",
    sourceAccount: owner,
    args: [{ type: "i128", value: amountStroops.toString() }],
  };
}

export function buildClaimHeirShareCall(contractId: string, heir: string): SwitchCallSpec {
  return {
    contractId,
    method: "claim_heir_share",
    sourceAccount: heir,
    args: [{ type: "address", value: heir }],
  };
}

export async function simulateTransactionXdr(
  config: SorobanNetworkConfig,
  transactionXdr: string
): Promise<{ minResourceFee: string; latestLedger: number; ok: boolean; error?: string }> {
  const res = await fetch(config.rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: Date.now(),
      method: "simulateTransaction",
      params: { transaction: transactionXdr },
    }),
  });
  if (!res.ok) {
    throw new Error(`Soroban RPC HTTP ${res.status}`);
  }
  const payload = (await res.json()) as {
    result?: { minResourceFee?: string; latestLedger?: number; error?: string };
    error?: { message?: string };
  };
  if (payload.error) {
    return { minResourceFee: "0", latestLedger: 0, ok: false, error: payload.error.message };
  }
  return {
    minResourceFee: payload.result?.minResourceFee ?? "0",
    latestLedger: payload.result?.latestLedger ?? 0,
    ok: !payload.result?.error,
    error: payload.result?.error,
  };
}
