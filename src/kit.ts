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
  assertBuilderSequence,
  assertFee,
  assertNetworkPassphrase,
  assertTimeoutSeconds,
  MAX_SEQUENCE,
  parseSequence,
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
export const DEFAULT_OWNER_THRESHOLDS: Readonly<ThresholdsSpec> = Object.freeze({ low: 1, med: 1, high: 2 });
export const MAX_KIT_BYTES = 16_384;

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
  assertNetworkPassphrase(opts.networkPassphrase);
  if (!Number.isSafeInteger(opts.inactivitySeconds) || opts.inactivitySeconds <= 0) {
    throw new Error("inactivitySeconds must be a positive integer");
  }

  const headroom = opts.sequenceHeadroom ?? DEFAULT_SEQUENCE_HEADROOM;
  if (typeof headroom !== "bigint" || headroom < 2n) {
    throw new Error("sequenceHeadroom must leave room for arming and recovery");
  }

  const signerWeight = opts.signerWeight ?? DEFAULT_SIGNER_WEIGHT;
  assertValidWeight(signerWeight, "signerWeight");

  const currentSeq = parseSequence(opts.currentSequence);
  const targetSeq = currentSeq + headroom;
  if (targetSeq >= MAX_SEQUENCE || (targetSeq & 0xffffffffn) === 0n) {
    throw new Error("Target sequence is exhausted or reserved for account creation");
  }
  const innerFee = opts.innerFeeStroops ?? DEFAULT_INNER_FEE_STROOPS;
  assertFee(innerFee, 0xffffffffn);

  // TransactionBuilder increments the supplied Account sequence by +1 when building.
  const accountView = new Account(opts.ownerPublicKey, (targetSeq - 1n).toString());

  return new TransactionBuilder(accountView, {
    fee: innerFee,
    networkPassphrase: opts.networkPassphrase,
    minAccountSequence: currentSeq.toString(),
    minAccountSequenceAge: BigInt(opts.inactivitySeconds),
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

  assertNetworkPassphrase(params.networkPassphrase);
  assertBuilderSequence(params.currentSequence);
  assertFee(params.feeStroops ?? "1000", 0xffffffffn);
  const thresholds = params.ownerThresholds ?? DEFAULT_OWNER_THRESHOLDS;
  assertValidThreshold(thresholds.low, "thresholds.low");
  assertValidThreshold(thresholds.med, "thresholds.med");
  assertValidThreshold(thresholds.high, "thresholds.high");
  if (weight < Math.max(thresholds.low, thresholds.high)) {
    throw new Error(
      `signerWeight (${weight}) must cover the owner low and high thresholds`
    );
  }

  if (!/^[0-9a-f]{64}$/.test(params.recoveryTxHashHex)) {
    throw new Error("recoveryTxHashHex must be 64 lowercase hexadecimal characters");
  }
  const timeout = params.timeoutSeconds ?? 300;
  assertTimeoutSeconds(timeout);
  const hashBuf = Buffer.from(params.recoveryTxHashHex, "hex");

  const accountView = new Account(params.ownerPublicKey, params.currentSequence);
  return new TransactionBuilder(accountView, {
    fee: params.feeStroops ?? "1000",
    networkPassphrase: params.networkPassphrase,
  })
    .addOperation(
      Operation.setOptions({
        signer: { preAuthTx: hashBuf, weight },
      })
    )
    .setTimeout(timeout)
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
  const hashHex = Buffer.from(hashBuf).toString("hex");
  const preAuthStrKey = StrKey.encodePreAuthTx(hashBuf);
  const minSeq = params.recoveryTx.minAccountSequence;
  const minAge = params.recoveryTx.minAccountSequenceAge;

  if (!minSeq || minAge === undefined || minAge === null) {
    throw new Error(
      "recoveryTx must define CAP-21 minAccountSequence and minAccountSequenceAge"
    );
  }

  const thresholds = params.expectedThresholds ?? DEFAULT_OWNER_THRESHOLDS;

  const kit: RecoveryKitV1 = {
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
  const result = verifyRecoveryKitOffline(kit);
  if (!result.ok) throw new Error(result.errors.join("; "));
  return kit;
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
  try {
    const typed = validateKitFields(kit);
    if (constraints?.expectedNetworkPassphrase !== undefined &&
        typed.network_passphrase !== constraints.expectedNetworkPassphrase) {
      errors.push("Network passphrase mismatch");
    }
    if (constraints?.expectedOwner !== undefined && typed.owner_public_key !== constraints.expectedOwner) {
      errors.push("Owner mismatch");
    }
    if (constraints?.expectedDestination !== undefined &&
        typed.recovery_destination !== constraints.expectedDestination) {
      errors.push("Recovery destination mismatch");
    }

    const parsed = TransactionBuilder.fromXDR(typed.unsigned_recovery_tx_xdr, typed.network_passphrase);
    if (parsed instanceof FeeBumpTransaction || parsed.signatures.length !== 0) {
      throw new KitInputError("Recovery XDR must be unsigned TransactionV1");
    }
    const hash = parsed.hash();
    const hashHex = Buffer.from(hash).toString("hex");
    const preAuth = StrKey.encodePreAuthTx(hash);
    if (hashHex !== typed.tx_hash_sha256) errors.push("Hash mismatch (XDR or network passphrase)");
    if (preAuth !== typed.pre_auth_tx_strkey) errors.push("PreAuthTx StrKey mismatch");
    if (parsed.source !== typed.owner_public_key) errors.push("XDR source does not match owner_public_key");

    const op = parsed.operations[0];
    if (op?.type !== "setOptions" || !op.signer || !("ed25519PublicKey" in op.signer) ||
        op.signer.ed25519PublicKey !== typed.recovery_destination) {
      throw new KitInputError("XDR signer does not match recovery_destination");
    }
    const reconstructed = buildUnsignedRecoveryTransaction({
      ownerPublicKey: typed.owner_public_key,
      recoveryDestination: typed.recovery_destination,
      currentSequence: typed.min_account_sequence,
      sequenceHeadroom: parseSequence(typed.target_sequence_number) - parseSequence(typed.min_account_sequence),
      inactivitySeconds: typed.min_account_sequence_age_sec,
      networkPassphrase: typed.network_passphrase,
      signerWeight: Number(op.signer.weight),
      innerFeeStroops: parsed.fee,
    });
    if (reconstructed.toXDR() !== typed.unsigned_recovery_tx_xdr) {
      errors.push("Recovery XDR does not match the canonical v1 transaction");
    }
    return {
      ok: errors.length === 0,
      errors,
      decoded: errors.length ? undefined : {
        source: parsed.source,
        sequence: parsed.sequence,
        recomputed_hash_sha256: hashHex,
        recomputed_pre_auth_strkey: preAuth,
        min_account_sequence: typed.min_account_sequence,
        min_account_sequence_age_sec: typed.min_account_sequence_age_sec,
        operations_count: parsed.operations.length,
      },
    };
  } catch (err) {
    // SDK decoder exceptions can quote input bytes.
    errors.push(err instanceof KitInputError ? err.message : "Invalid recovery fields or unsigned XDR");
    return { ok: false, errors };
  }
}

class KitInputError extends Error {}

function validateKitFields(value: unknown): RecoveryKitV1 {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new KitInputError("Kit must be a JSON object");
  }
  const record = value as Record<string, unknown>;
  for (const field of REQUIRED_KIT_FIELDS) {
    if (!Object.hasOwn(record, field) || record[field] == null || record[field] === "") {
      throw new KitInputError(`Missing required field: ${field}`);
    }
  }
  if (Object.keys(record).length !== REQUIRED_KIT_FIELDS.length) {
    throw new KitInputError("Unknown Recovery Kit fields");
  }
  if (record.format_version !== SUPPORTED_KIT_VERSION) {
    throw new KitInputError("Unsupported format_version");
  }
  const kit = record as unknown as RecoveryKitV1;
  assertNetworkPassphrase(kit.network_passphrase);
  assertValidEd25519PublicKey(kit.owner_public_key, "owner_public_key");
  assertValidEd25519PublicKey(kit.recovery_destination, "recovery_destination");
  if (typeof kit.unsigned_recovery_tx_xdr !== "string" || kit.unsigned_recovery_tx_xdr.length > 2048 ||
      typeof kit.tx_hash_sha256 !== "string" || !/^[a-f0-9]{64}$/.test(kit.tx_hash_sha256) ||
      typeof kit.pre_auth_tx_strkey !== "string" || !/^T[A-Z2-7]{55}$/.test(kit.pre_auth_tx_strkey) ||
      !Number.isSafeInteger(kit.min_account_sequence_age_sec) || kit.min_account_sequence_age_sec <= 0) {
    throw new KitInputError("Invalid Recovery Kit identity fields");
  }
  parseSequence(kit.target_sequence_number);
  parseSequence(kit.min_account_sequence);
  if (typeof kit.created_at_utc !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(kit.created_at_utc) ||
      new Date(kit.created_at_utc).toISOString() !== kit.created_at_utc) {
    throw new KitInputError("Invalid created_at_utc timestamp");
  }
  assertValidWeight(kit.expected_signer_weight, "expected_signer_weight");
  const thresholds = kit.expected_thresholds;
  if (!thresholds || typeof thresholds !== "object" || Array.isArray(thresholds) ||
      Object.keys(thresholds).length !== 3 ||
      !["low", "med", "high"].every((key) => Object.hasOwn(thresholds, key))) {
    throw new KitInputError("expected_thresholds must contain low, med, and high");
  }
  assertValidThreshold(thresholds.low, "low");
  assertValidThreshold(thresholds.med, "med");
  assertValidThreshold(thresholds.high, "high");
  if (kit.expected_signer_weight < Math.max(thresholds.low, thresholds.high)) {
    throw new KitInputError("Expected signer weight must cover low and high thresholds");
  }
  for (const messages of [kit.recovery_instructions, kit.limitations_and_warnings]) {
    if (!Array.isArray(messages) || messages.length > 12 ||
        !messages.every((item) => typeof item === "string" && item.length <= 512)) {
      throw new KitInputError("Invalid Recovery Kit text");
    }
    if (messages.some(containsSecretSeed)) {
      throw new KitInputError("SECURITY VIOLATION: Kit contains a Stellar secret seed (S...)");
    }
  }
  return kit;
}

/** Import bounded JSON and reject duplicate keys, including escaped spellings. */
export function parseRecoveryKit(json: string): RecoveryKitV1 {
  if (Buffer.byteLength(json) > MAX_KIT_BYTES) throw new Error("Recovery Kit exceeds 16 KiB");
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error("Invalid Recovery Kit JSON");
  }

  // JSON.parse validates grammar. The token scan preserves keys it would overwrite.
  const objects: Array<Set<string> | null> = [];
  for (const match of json.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}\[\]]/g)) {
    const token = match[0];
    if (token === "{") objects.push(new Set());
    else if (token === "[") objects.push(null);
    else if (token === "}" || token === "]") objects.pop();
    else if (token.endsWith(":")) {
      const key: string = JSON.parse(token.slice(0, -1));
      const keys = objects.at(-1);
      if (keys?.has(key)) throw new Error("Duplicate Recovery Kit JSON field");
      keys?.add(key);
    }
  }

  const result = verifyRecoveryKitOffline(value);
  if (!result.ok) throw new Error(result.errors.join("; "));
  return value as RecoveryKitV1;
}

/** Serialize fields in specification order, independent of input key order. */
export function serializeRecoveryKit(kit: RecoveryKitV1): string {
  const result = verifyRecoveryKitOffline(kit);
  if (!result.ok) throw new Error(result.errors.join("; "));
  const ordered = Object.fromEntries(REQUIRED_KIT_FIELDS.map((field) => [field, kit[field]]));
  const { low, med, high } = kit.expected_thresholds;
  ordered.expected_thresholds = { low, med, high };
  const json = JSON.stringify(ordered, null, 2) + "\n";
  if (Buffer.byteLength(json) > MAX_KIT_BYTES) throw new Error("Recovery Kit exceeds 16 KiB");
  return json;
}
