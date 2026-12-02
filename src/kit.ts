import {
  Account,
  FeeBumpTransaction,
  Operation,
  StrKey,
  Transaction,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import {
  assertValidEd25519PublicKey,
  assertValidThreshold,
  assertValidWeight,
  containsSecretSeed,
} from "./guards.js";
import {
  BuildRecoveryPlanOptions,
  OfflineVerificationResult,
  RecoveryKitV1,
  SUPPORTED_KIT_VERSION,
  ThresholdsSpec,
} from "./types.js";

const REQUIRED_KIT_FIELDS: ReadonlyArray<keyof RecoveryKitV1> = [
  "format_version",
  "network_passphrase",
  "owner_public_key",
  "recovery_destination",
  "unsigned_recovery_tx_xdr",
  "tx_hash_sha256",
  "pre_auth_tx_strkey",
  "target_sequence_number",
  "min_account_sequence",
  "min_account_sequence_age_sec",
  "expected_signer_weight",
  "expected_thresholds",
  "created_at_utc",
  "recovery_instructions",
  "limitations_and_warnings",
];

export const DEFAULT_SEQUENCE_HEADROOM = 10_000_000n;
export const DEFAULT_INNER_FEE_STROOPS = "500";
export const DEFAULT_SIGNER_WEIGHT = 2;
export const DEFAULT_OWNER_THRESHOLDS: ThresholdsSpec = { low: 1, med: 1, high: 2 };

/**
 * Construct an unsigned CAP-21 Pre-Authorized Recovery Transaction (`TransactionV1`).
 * Never requires a private key: its SHA-256 hash acts as its authorization once armed as a PreAuthTx signer.
 */
export function buildUnsignedRecoveryTransaction(
  opts: BuildRecoveryPlanOptions
): Transaction {
  assertValidEd25519PublicKey(opts.ownerPublicKey, "ownerPublicKey");
  assertValidEd25519PublicKey(opts.recoveryDestination, "recoveryDestination");
  if (opts.ownerPublicKey === opts.recoveryDestination) {
    throw new Error("recoveryDestination must be distinct from ownerPublicKey");
  }
  if (!Number.isInteger(opts.inactivitySeconds) || opts.inactivitySeconds <= 0) {
    throw new Error("inactivitySeconds must be a positive integer");
  }

  const headroom = opts.sequenceHeadroom ?? DEFAULT_SEQUENCE_HEADROOM;
  if (headroom <= 0n) {
    throw new Error("sequenceHeadroom must be a positive bigint");
  }

  const signerWeight = opts.signerWeight ?? DEFAULT_SIGNER_WEIGHT;
  assertValidWeight(signerWeight, "signerWeight");

  const currentSeq = BigInt(opts.currentSequence);
  const targetSeq = currentSeq + headroom;

  // TransactionBuilder increments the supplied Account sequence by +1 when building.
  const accountView = new Account(opts.ownerPublicKey, (targetSeq - 1n).toString());

  return new TransactionBuilder(accountView, {
    fee: opts.innerFeeStroops ?? DEFAULT_INNER_FEE_STROOPS,
    networkPassphrase: opts.networkPassphrase,
    minAccountSequence: currentSeq.toString(),
    minAccountSequenceAge: opts.inactivitySeconds,
  })
    .addOperation(
      Operation.setOptions({
        signer: {
          ed25519PublicKey: opts.recoveryDestination,
          weight: signerWeight,
        },
        masterWeight: 0,
        lowThreshold: signerWeight,
        medThreshold: signerWeight,
        highThreshold: signerWeight,
      })
    )
    .setTimeout(0)
    .build();
}

/**
 * Construct a standard TransactionV1 SetOptions(PreAuthTx) arming transaction.
 * Uses standard timeBounds (no CAP-21 preconditions) so external wallets can sign it cleanly.
 */
export function buildArmRecoveryTransaction(params: {
  ownerPublicKey: string;
  currentSequence: string;
  recoveryTxHashHex: string;
  networkPassphrase: string;
  signerWeight?: number;
  ownerThresholds?: ThresholdsSpec;
  feeStroops?: string;
  timeoutSeconds?: number;
}): Transaction {
  assertValidEd25519PublicKey(params.ownerPublicKey, "ownerPublicKey");
  const weight = params.signerWeight ?? DEFAULT_SIGNER_WEIGHT;
  assertValidWeight(weight, "signerWeight");

  const thresholds = params.ownerThresholds ?? DEFAULT_OWNER_THRESHOLDS;
  assertValidThreshold(thresholds.low, "thresholds.low");
  assertValidThreshold(thresholds.med, "thresholds.med");
  assertValidThreshold(thresholds.high, "thresholds.high");
  if (weight < thresholds.high) {
    throw new Error(
      `signerWeight (${weight}) must be >= ownerThresholds.high (${thresholds.high}) so SetOptions recovery can succeed`
    );
  }

  const hashBuf = Buffer.from(params.recoveryTxHashHex, "hex");
  if (hashBuf.length !== 32) {
    throw new Error("recoveryTxHashHex must decode to exactly 32 bytes");
  }

  const accountView = new Account(params.ownerPublicKey, params.currentSequence);
  return new TransactionBuilder(accountView, {
    fee: params.feeStroops ?? "1000",
    networkPassphrase: params.networkPassphrase,
  })
    .addOperation(
      Operation.setOptions({
        signer: { preAuthTx: hashBuf, weight },
        masterWeight: weight,
        lowThreshold: thresholds.low,
        medThreshold: thresholds.med,
        highThreshold: thresholds.high,
      })
    )
    .setTimeout(params.timeoutSeconds ?? 300)
    .build();
}

/**
 * Deterministically export a versioned `b1-recovery-kit/v1` JSON object.
 */
export function exportRecoveryKit(params: {
  recoveryTx: Transaction;
  networkPassphrase: string;
  ownerPublicKey: string;
  recoveryDestination: string;
  expectedSignerWeight?: number;
  expectedThresholds?: ThresholdsSpec;
  createdAtUtc?: string;
}): RecoveryKitV1 {
  const hashBuf = params.recoveryTx.hash();
  const hashHex = hashBuf.toString("hex");
  const preAuthStrKey = StrKey.encodePreAuthTx(hashBuf);
  const minSeq = params.recoveryTx.minAccountSequence;
  const minAge = params.recoveryTx.minAccountSequenceAge;

  if (!minSeq || minAge === undefined || minAge === null) {
    throw new Error(
      "recoveryTx must define CAP-21 minAccountSequence and minAccountSequenceAge"
    );
  }

  const thresholds = params.expectedThresholds ?? DEFAULT_OWNER_THRESHOLDS;

  return {
    format_version: SUPPORTED_KIT_VERSION,
    network_passphrase: params.networkPassphrase,
    owner_public_key: params.ownerPublicKey,
    recovery_destination: params.recoveryDestination,
    unsigned_recovery_tx_xdr: params.recoveryTx.toXDR(),
    tx_hash_sha256: hashHex,
    pre_auth_tx_strkey: preAuthStrKey,
    target_sequence_number: params.recoveryTx.sequence,
    min_account_sequence: minSeq,
    min_account_sequence_age_sec: Number(minAge),
    expected_signer_weight: params.expectedSignerWeight ?? DEFAULT_SIGNER_WEIGHT,
    expected_thresholds: {
      low: thresholds.low,
      med: thresholds.med,
      high: thresholds.high,
    },
    created_at_utc: params.createdAtUtc ?? new Date().toISOString(),
    recovery_instructions: [
      "1. Run `stellar-recovery verify-offline <kit.json>` and confirm pre_auth_tx_strkey matches before signing any arming transaction.",
      "2. Periodically run `stellar-recovery verify <kit.json>` to confirm HEALTHY status and no threshold/sequence drift.",
      "3. After inactivity elapses (elapsed_inactivity_sec >= min_account_sequence_age_sec), wrap unsigned_recovery_tx_xdr in a CAP-15 FeeBumpTransaction via `stellar-recovery build-feebump`.",
      "4. Sign the outer FeeBumpTransaction with the heir's fee-source account and submit to the matching Stellar network.",
    ],
    limitations_and_warnings: [
      "CONTAINS NO PRIVATE KEYS: safe from direct key theft, but discloses owner/heir public keys and recovery timing. Encrypt at rest if privacy matters.",
      "OFF-CHAIN XDR DEPENDENCY: losing unsigned_recovery_tx_xdr permanently bricks on-chain PreAuthTx recovery.",
      "LIVENESS BOUNDARY: minAccountSequenceAge tracks source-account sequence_time. Fee-sponsored Soroban auth signatures do NOT reset it; use `stellar-recovery build-heartbeat` if relying on sponsored wallets.",
      "SILENT DRIFT RISK: raising high_threshold above expected_signer_weight or exceeding target_sequence_number silently disables recovery until re-armed.",
    ],
  };
}

/**
 * Pure offline verification of a Recovery Kit. Reconstructs the unsigned TransactionV1 from XDR,
 * recomputes its SHA-256 hash & PreAuthTx StrKey, and cross-checks all metadata against decoded XDR.
 */
export function verifyRecoveryKitOffline(
  kit: unknown,
  constraints?: {
    expectedNetworkPassphrase?: string;
    expectedOwner?: string;
    expectedDestination?: string;
  }
): OfflineVerificationResult {
  const errors: string[] = [];
  if (!kit || typeof kit !== "object" || Array.isArray(kit)) {
    return { ok: false, errors: ["Kit must be a JSON object"] };
  }

  const record = kit as Record<string, unknown>;
  for (const field of REQUIRED_KIT_FIELDS) {
    const val = record[field];
    if (val === undefined || val === null || val === "") {
      errors.push(`Missing required field: ${field}`);
    }
  }
  if (
    typeof record.format_version === "string" &&
    record.format_version !== SUPPORTED_KIT_VERSION
  ) {
    errors.push(
      `Unsupported format_version: ${record.format_version} (expected ${SUPPORTED_KIT_VERSION})`
    );
  }
  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const typed = kit as RecoveryKitV1;
  if (containsSecretSeed(JSON.stringify(typed))) {
    errors.push("SECURITY VIOLATION: Kit contains a Stellar secret seed (S...)");
  }

  if (
    constraints?.expectedNetworkPassphrase &&
    typed.network_passphrase !== constraints.expectedNetworkPassphrase
  ) {
    errors.push(
      `Network passphrase mismatch: kit=${typed.network_passphrase} expected=${constraints.expectedNetworkPassphrase}`
    );
  }
  if (constraints?.expectedOwner && typed.owner_public_key !== constraints.expectedOwner) {
    errors.push(
      `Owner mismatch: kit=${typed.owner_public_key} expected=${constraints.expectedOwner}`
    );
  }
  if (
    constraints?.expectedDestination &&
    typed.recovery_destination !== constraints.expectedDestination
  ) {
    errors.push(
      `Recovery destination mismatch: kit=${typed.recovery_destination} expected=${constraints.expectedDestination}`
    );
  }

  let parsed: Transaction | FeeBumpTransaction;
  try {
    parsed = TransactionBuilder.fromXDR(
      typed.unsigned_recovery_tx_xdr,
      typed.network_passphrase
    );
  } catch (err) {
    errors.push(
      `Invalid unsigned_recovery_tx_xdr: ${err instanceof Error ? err.message : String(err)}`
    );
    return { ok: false, errors };
  }

  if (parsed instanceof FeeBumpTransaction) {
    errors.push("unsigned_recovery_tx_xdr must be a TransactionV1, not a FeeBumpTransaction");
    return { ok: false, errors };
  }
  if (parsed.signatures.length > 0) {
    errors.push(`Recovery XDR must be unsigned, found ${parsed.signatures.length} signature(s)`);
  }

  const hashBuf = parsed.hash();
  const recomputedHashHex = hashBuf.toString("hex");
  const recomputedPreAuth = StrKey.encodePreAuthTx(hashBuf);

  if (recomputedHashHex !== typed.tx_hash_sha256) {
    errors.push(
      `Hash mismatch (XDR or network_passphrase tampered): recomputed=${recomputedHashHex} kit=${typed.tx_hash_sha256}`
    );
  }
  if (recomputedPreAuth !== typed.pre_auth_tx_strkey) {
    errors.push(
      `PreAuthTx StrKey mismatch: recomputed=${recomputedPreAuth} kit=${typed.pre_auth_tx_strkey}`
    );
  }

  if (parsed.source !== typed.owner_public_key) {
    errors.push(
      `XDR source (${parsed.source}) does not match owner_public_key (${typed.owner_public_key})`
    );
  }
  if (parsed.sequence !== String(typed.target_sequence_number)) {
    errors.push(
      `XDR sequence (${parsed.sequence}) does not match target_sequence_number (${typed.target_sequence_number})`
    );
  }

  const xdrMinSeq = parsed.minAccountSequence ?? null;
  const xdrMinAge =
    parsed.minAccountSequenceAge !== undefined && parsed.minAccountSequenceAge !== null
      ? Number(parsed.minAccountSequenceAge)
      : null;

  if (xdrMinSeq === null || xdrMinAge === null) {
    errors.push("XDR does not specify CAP-21 minAccountSequence and minAccountSequenceAge");
  } else {
    if (xdrMinSeq !== String(typed.min_account_sequence)) {
      errors.push(
        `XDR minAccountSequence (${xdrMinSeq}) != kit.min_account_sequence (${typed.min_account_sequence})`
      );
    }
    if (xdrMinAge !== Number(typed.min_account_sequence_age_sec)) {
      errors.push(
        `XDR minAccountSequenceAge (${xdrMinAge}) != kit.min_account_sequence_age_sec (${typed.min_account_sequence_age_sec})`
      );
    }
  }

  const setOptionsOps = parsed.operations.filter(
    (op): op is Operation.SetOptions => op.type === "setOptions"
  );
  if (setOptionsOps.length === 0) {
    errors.push("XDR contains no setOptions operation");
  } else {
    const destFound = setOptionsOps.some(
      (op) =>
        op.signer &&
        "ed25519PublicKey" in op.signer &&
        op.signer.ed25519PublicKey === typed.recovery_destination
    );
    if (!destFound) {
      errors.push(
        `XDR setOptions signer does not grant recovery authority to recovery_destination (${typed.recovery_destination})`
      );
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    decoded: {
      source: parsed.source,
      sequence: parsed.sequence,
      recomputed_hash_sha256: recomputedHashHex,
      recomputed_pre_auth_strkey: recomputedPreAuth,
      min_account_sequence: xdrMinSeq ?? "",
      min_account_sequence_age_sec: xdrMinAge ?? 0,
      operations_count: parsed.operations.length,
    },
  };
}
