import {
  Account,
  FeeBumpTransaction,
  Keypair,
  Operation,
  Transaction,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { assertBuilderSequence, assertFee, assertNetworkPassphrase, assertTimeoutSeconds, assertValidEd25519PublicKey, MAX_SEQUENCE } from "./guards.js";
import { parseRecoveryKit, serializeRecoveryKit, verifyRecoveryKitOffline } from "./kit.js";
import { RecoveryKitV1 } from "./types.js";
import { createHorizonAdapter, horizonEndpoint, HorizonSnapshotAdapter, readHorizonSnapshot, verifyRecoveryHealth } from "./verifier.js";

interface FeeBumpPlan {
  kit: RecoveryKitV1;
  feeSourcePublicKey: string;
  maxBaseFeeStroops: string;
}

function checkedFeeBump(params: FeeBumpPlan): FeeBumpTransaction {
  if (params.feeSourcePublicKey !== params.kit.recovery_destination) {
    throw new Error("Fee source must be the recovery destination");
  }
  // v1 always has one inner operation. CAP-15 counts one additional operation for the wrapper.
  assertFee(params.maxBaseFeeStroops, MAX_SEQUENCE / 2n);
  const inner = TransactionBuilder.fromXDR(params.kit.unsigned_recovery_tx_xdr, params.kit.network_passphrase);
  if (inner instanceof FeeBumpTransaction) throw new Error("Invalid inner transaction");
  const outer = TransactionBuilder.buildFeeBumpTransaction(
    params.feeSourcePublicKey, params.maxBaseFeeStroops, inner, params.kit.network_passphrase,
  );
  if (outer.innerTransaction.toXDR() !== params.kit.unsigned_recovery_tx_xdr ||
      BigInt(outer.fee) !== 2n * BigInt(params.maxBaseFeeStroops)) {
    throw new Error("FeeBump changed the committed inner envelope or fee");
  }
  return outer;
}

async function requireEligibility(
  kit: RecoveryKitV1, horizonUrl: string, outer: FeeBumpTransaction, adapter?: HorizonSnapshotAdapter,
) {
  const report = await verifyRecoveryHealth(kit, horizonUrl, adapter);
  if (report.overall_status === "RECOVERY_BLOCKED" || report.overall_status === "UNKNOWN") {
    throw new Error(`Refusing recovery: live status is ${report.overall_status} (${report.reasons.join("; ")})`);
  }
  const remaining = report.evidence.remaining_inactivity_sec;
  if (remaining !== 0) {
    throw new Error(`Refusing recovery: inactivity window not yet elapsed (${remaining ?? "unknown"}s remaining)`);
  }
  let sponsor;
  try {
    sponsor = await readHorizonSnapshot(
      kit.recovery_destination, kit.network_passphrase, adapter ?? createHorizonAdapter(horizonUrl), false,
    );
  } catch {
    throw new Error("Refusing recovery: fee-source state is UNKNOWN");
  }
  if (sponsor.kind !== "account") throw new Error("Refusing recovery: heir fee-source account unavailable");
  if (sponsor.ledger.sequence < (report.last_observed_ledger?.sequence ?? Infinity)) {
    throw new Error("Refusing recovery: fee-source observation lagged owner verification");
  }
  const master = sponsor.account.signers.find(({ key }) => key === kit.recovery_destination)!;
  if (master.weight < Math.max(1, sponsor.account.thresholds.low_threshold)) {
    throw new Error("Refusing recovery: the heir master key cannot authorize fees");
  }
  const bid = BigInt(outer.fee);
  if (bid < 2n * BigInt(sponsor.ledger.base_fee_in_stroops) ||
      sponsor.available - sponsor.reserveUnits * BigInt(sponsor.ledger.base_reserve_in_stroops) < bid) {
    throw new Error("Refusing recovery: fee bid or fee-source balance is insufficient");
  }
}

/** Build an unsigned heir-funded envelope after live preflight, or explicitly build it offline. */
export async function buildRecoveryFeeBumpTransaction(params: FeeBumpPlan & {
  horizonUrl?: string;
  adapter?: HorizonSnapshotAdapter;
  skipLiveEligibilityCheck?: boolean;
}): Promise<FeeBumpTransaction> {
  const kit = parseRecoveryKit(serializeRecoveryKit(params.kit));
  const outer = checkedFeeBump({ ...params, kit });
  if (params.skipLiveEligibilityCheck !== true) {
    if (!params.horizonUrl) throw new Error("Horizon is required unless offline construction is explicit");
    await requireEligibility(kit, params.horizonUrl, outer, params.adapter);
  }
  return outer;
}

export class RecoverySubmissionError extends Error {
  constructor(
    message: string,
    readonly hash: string,
    readonly outcome: "REJECTED" | "UNKNOWN",
    readonly resultCode?: string,
    readonly innerResultCode?: string,
  ) {
    super(message);
  }
}

/** Submit the exact signed FeeBump once. Use its hash to resolve ambiguous responses. */
export async function submitRecoveryFeeBump(params: FeeBumpPlan & {
  signedEnvelopeXdr: string;
  horizonUrl: string;
  adapter?: HorizonSnapshotAdapter;
}): Promise<{ hash: string; ledger: number; successful: true }> {
  const kit = parseRecoveryKit(serializeRecoveryKit(params.kit));
  const signedXdr = params.signedEnvelopeXdr;
  const horizonUrl = params.horizonUrl;
  const endpoint = horizonEndpoint(horizonUrl, "/transactions");
  const expected = checkedFeeBump({ ...params, kit });
  let signed;
  try {
    if (signedXdr.length > 4096) throw new Error("Oversized signed envelope");
    signed = TransactionBuilder.fromXDR(signedXdr, kit.network_passphrase);
  } catch {
    throw new Error("Invalid signed FeeBump envelope");
  }
  if (!(signed instanceof FeeBumpTransaction) || signed.toXDR() !== signedXdr ||
      !Buffer.from(signed.hash()).equals(expected.hash()) ||
      signed.innerTransaction.toXDR() !== kit.unsigned_recovery_tx_xdr ||
      signed.signatures.length !== 1) {
    throw new Error("Signed FeeBump must preserve the expected envelope and contain one outer signature");
  }
  const heir = Keypair.fromPublicKey(kit.recovery_destination);
  const signature = signed.signatures[0].toXdrObject();
  if (!Buffer.from(signature.hint).equals(heir.signatureHint()) ||
      !heir.verify(signed.hash(), signature.signature)) {
    throw new Error("Invalid heir signature for this FeeBump and network");
  }
  const hash = Buffer.from(signed.hash()).toString("hex");
  await requireEligibility(kit, horizonUrl, signed, params.adapter);

  const unknown = () => new RecoverySubmissionError(
    `Submission outcome unknown. Look up transaction ${hash} before rebuilding or retrying.`, hash, "UNKNOWN",
  );
  let response;
  let result;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { Connection: "close" },
      body: new URLSearchParams({ tx: signedXdr }),
      signal: AbortSignal.timeout(25_000),
      redirect: "error",
    });
    result = await response.json();
  } catch {
    throw unknown();
  }
  if (response.ok && result?.hash === hash && result.successful === true &&
      Number.isSafeInteger(result.ledger) && result.ledger > 0) {
    return { hash, ledger: result.ledger, successful: true };
  }
  const code = stellarResultCode(result?.extras?.result_codes?.transaction);
  const innerCode = stellarResultCode(result?.extras?.result_codes?.inner_transaction);
  if (response.status === 400 && code) {
    throw new RecoverySubmissionError(
      `Horizon rejected ${hash} with ${code}${innerCode ? ` (${innerCode})` : ""}`, hash, "REJECTED", code, innerCode,
    );
  }
  throw unknown();
}

function stellarResultCode(value: unknown): string | undefined {
  return typeof value === "string" && /^tx_[a-z0-9_]{1,48}$/.test(value) ? value : undefined;
}

/**
 * Build an unsigned SetOptions transaction removing the armed PreAuthTx signer (weight = 0).
 */
export function buildCancelRecoveryTransaction(params: {
  kit: RecoveryKitV1;
  currentSequence: string;
  feeStroops?: string;
  timeoutSeconds?: number;
}): Transaction {
  const offline = verifyRecoveryKitOffline(params.kit);
  if (!offline.ok) {
    throw new Error(`Invalid Recovery Kit: ${offline.errors.join("; ")}`);
  }

  assertBuilderSequence(params.currentSequence);
  assertFee(params.feeStroops ?? "1000", 0xffffffffn);
  const timeout = params.timeoutSeconds ?? 300;
  assertTimeoutSeconds(timeout);
  const hashBuf = Buffer.from(params.kit.tx_hash_sha256, "hex");
  const accountView = new Account(params.kit.owner_public_key, params.currentSequence);

  return new TransactionBuilder(accountView, {
    fee: params.feeStroops ?? "1000",
    networkPassphrase: params.kit.network_passphrase,
  })
    .addOperation(
      Operation.setOptions({
        signer: { preAuthTx: hashBuf, weight: 0 },
      })
    )
    .setTimeout(timeout)
    .build();
}

/**
 * Build an unsigned BumpSequence(currentSequence + 1) heartbeat transaction for owner accounts
 * whose normal activity is fee-sponsored / non-source Soroban (which does not update account.seqTime).
 */
export function buildHeartbeatTransaction(params: {
  ownerPublicKey: string;
  currentSequence: string;
  networkPassphrase: string;
  feeStroops?: string;
  timeoutSeconds?: number;
}): Transaction {
  assertValidEd25519PublicKey(params.ownerPublicKey, "ownerPublicKey");
  assertNetworkPassphrase(params.networkPassphrase);
  assertFee(params.feeStroops ?? "1000", 0xffffffffn);
  const timeout = params.timeoutSeconds ?? 300;
  assertTimeoutSeconds(timeout);
  const nextSeq = assertBuilderSequence(params.currentSequence).toString();
  const accountView = new Account(params.ownerPublicKey, params.currentSequence);

  return new TransactionBuilder(accountView, {
    fee: params.feeStroops ?? "1000",
    networkPassphrase: params.networkPassphrase,
  })
    .addOperation(Operation.bumpSequence({ bumpTo: nextSeq }))
    .setTimeout(timeout)
    .build();
}
