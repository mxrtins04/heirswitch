export interface ReserveAnalysis {
  operation: "arm" | "recover";
  base_reserve_stroops: string;
  reserve_units: number;
  extra_reserve_units_required: number;
  minimum_balance_stroops: string;
  fee_stroops: string;
  required_balance_stroops: string;
  native_balance_stroops: string;
  selling_liabilities_stroops: string;
  available_balance_stroops: string;
  shortfall_stroops: string;
  sufficient: boolean;
  sponsored_preauth_replacement: boolean;
}

export interface ReserveAnalysisInput {
  operation: "arm" | "recover";
  nativeBalanceStroops: bigint;
  sellingLiabilitiesStroops: bigint;
  baseReserveStroops: bigint;
  subentryCount: number;
  numSponsoring: number;
  numSponsored: number;
  preAuthSignerSponsored?: boolean;
  feeStroops?: bigint;
}

/**
 * Compute Stellar account minimum balance and available XLM headroom for arming or recovery.
 *
 * - Arming adds one unsponsored PreAuthTx signer (+1 base reserve) and pays the arming fee.
 * - Recovery removes the one-time PreAuthTx signer before adding the unsponsored heir signer:
 *   net 0 reserve change if the PreAuthTx was unsponsored, or +1 base reserve if it was sponsored.
 */
export function analyzeAccountReserve(input: ReserveAnalysisInput): ReserveAnalysis {
  if (input.baseReserveStroops <= 0n) {
    throw new Error("baseReserveStroops must be positive");
  }
  if (input.nativeBalanceStroops < 0n || input.sellingLiabilitiesStroops < 0n) {
    throw new Error("Balance and selling liabilities must be nonnegative");
  }
  const available = input.nativeBalanceStroops - input.sellingLiabilitiesStroops;
  if (available < 0n) {
    throw new Error("Selling liabilities exceed native balance");
  }
  if (!Number.isInteger(input.subentryCount) || input.subentryCount < 0 ||
      !Number.isInteger(input.numSponsoring) || input.numSponsoring < 0 ||
      !Number.isInteger(input.numSponsored) || input.numSponsored < 0 ||
      input.numSponsored > input.subentryCount + 2) {
    throw new Error("Invalid subentry or sponsorship counts");
  }
  const fee = input.feeStroops ?? 0n;
  if (fee < 0n) {
    throw new Error("feeStroops must be nonnegative");
  }

  const reserveUnits = 2 + input.subentryCount + input.numSponsoring - input.numSponsored;
  const sponsoredReplacement = input.operation === "recover" && input.preAuthSignerSponsored === true;
  const extraUnits = input.operation === "arm" ? 1 : sponsoredReplacement ? 1 : 0;
  const minimumBalance = BigInt(reserveUnits) * input.baseReserveStroops;
  const requiredBalance = BigInt(reserveUnits + extraUnits) * input.baseReserveStroops + fee;
  const shortfall = available < requiredBalance ? requiredBalance - available : 0n;

  return {
    operation: input.operation,
    base_reserve_stroops: input.baseReserveStroops.toString(),
    reserve_units: reserveUnits,
    extra_reserve_units_required: extraUnits,
    minimum_balance_stroops: minimumBalance.toString(),
    fee_stroops: fee.toString(),
    required_balance_stroops: requiredBalance.toString(),
    native_balance_stroops: input.nativeBalanceStroops.toString(),
    selling_liabilities_stroops: input.sellingLiabilitiesStroops.toString(),
    available_balance_stroops: available.toString(),
    shortfall_stroops: shortfall.toString(),
    sufficient: shortfall === 0n,
    sponsored_preauth_replacement: sponsoredReplacement,
  };
}
