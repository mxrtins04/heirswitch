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

export interface SubmitResult {
  status: "PENDING" | "ERROR";
  txHash?: string;
  explorerUrl?: string;
  error?: string;
}

/**
 * Assemble, simulate, sign via Freighter, and broadcast an HeirSwitch recovery vault call
 * using `@stellar/stellar-sdk` Soroban RPC.
 */
export async function submitSwitchCall(
  config: SorobanNetworkConfig,
  spec: SwitchCallSpec,
  signXdr: (xdr: string, networkPassphrase: string) => Promise<string>
): Promise<SubmitResult> {
  if (!config.contractId) {
    return {
      status: "ERROR",
      error: "NEXT_PUBLIC_HEIRSWITCH_CONTRACT_ID is not configured.",
    };
  }
  const sdk = await import("@stellar/stellar-sdk");
  const server = new sdk.rpc.Server(config.rpcUrl);
  const account = await server.getAccount(spec.sourceAccount);
  const contract = new sdk.Contract(spec.contractId);

  const scArgs = spec.args.map((arg) => {
    switch (arg.type) {
      case "address":
        return sdk.Address.fromString(arg.value).toScVal();
      default:
        return sdk.nativeToScVal(BigInt(arg.value), { type: "i128" });
    }
  });

  const tx = new sdk.TransactionBuilder(account, {
    fee: sdk.BASE_FEE,
    networkPassphrase: config.networkPassphrase,
  })
    .addOperation(contract.call(spec.method, ...scArgs))
    .setTimeout(60)
    .build();

  const prepared = await server.prepareTransaction(tx);
  const signedXdr = await signXdr(prepared.toXDR(), config.networkPassphrase);
  const signedTx = sdk.TransactionBuilder.fromXDR(signedXdr, config.networkPassphrase);
  const sent = await server.sendTransaction(signedTx);

  if (sent.status === "ERROR") {
    return { status: "ERROR", error: "Soroban RPC rejected transaction submission." };
  }
  return {
    status: "PENDING",
    txHash: sent.hash,
    explorerUrl: `https://stellar.expert/explorer/testnet/tx/${sent.hash}`,
  };
}

/**
 * Read-only Soroban RPC simulation of `get_vault()` with graceful offline fallback.
 */
export async function fetchVaultStateRpc(
  config: SorobanNetworkConfig,
  sourceAccount: string
): Promise<{ live: boolean; latestLedger?: number; rawScVal?: unknown; reason?: string }> {
  if (!config.contractId) {
    return { live: false, reason: "No NEXT_PUBLIC_HEIRSWITCH_CONTRACT_ID set (running in local demo mode)." };
  }
  try {
    const sdk = await import("@stellar/stellar-sdk");
    const server = new sdk.rpc.Server(config.rpcUrl);
    const account = await server.getAccount(sourceAccount);
    const contract = new sdk.Contract(config.contractId);
    const tx = new sdk.TransactionBuilder(account, {
      fee: sdk.BASE_FEE,
      networkPassphrase: config.networkPassphrase,
    })
      .addOperation(contract.call("get_vault"))
      .setTimeout(30)
      .build();
    const sim = await server.simulateTransaction(tx);
    if ("error" in sim && sim.error) {
      return { live: false, reason: String(sim.error) };
    }
    return {
      live: true,
      latestLedger: sim.latestLedger,
      rawScVal: "result" in sim ? sim.result?.retval : undefined,
    };
  } catch (err) {
    return { live: false, reason: err instanceof Error ? err.message : "Soroban RPC unreachable" };
  }
}
