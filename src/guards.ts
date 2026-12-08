import { Networks, StrKey } from "@stellar/stellar-sdk";

const STELLAR_SECRET_SEED_REGEX = /(?<![A-Z2-7])S[A-Z2-7]{55}(?![A-Z2-7])/;

export function assertNoSecretSeed(serializedPayload: string): void {
  if (STELLAR_SECRET_SEED_REGEX.test(serializedPayload)) {
    throw new Error(
      "SECURITY VIOLATION: Payload appears to contain a Stellar secret seed (S...)."
    );
  }
}

export function containsSecretSeed(serializedPayload: string): boolean {
  return STELLAR_SECRET_SEED_REGEX.test(serializedPayload);
}

export function assertValidEd25519PublicKey(key: string, label: string): void {
  if (!StrKey.isValidEd25519PublicKey(key)) {
    throw new Error(`Invalid Stellar Ed25519 public key for ${label}`);
  }
}

export function assertValidWeight(weight: number, label: string): void {
  if (!Number.isInteger(weight) || weight < 1 || weight > 255) {
    throw new Error(`Invalid signer weight for ${label}: must be integer 1..255`);
  }
}

export function assertValidThreshold(threshold: number, label: string): void {
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > 255) {
    throw new Error(`Invalid threshold for ${label}: must be integer 0..255`);
  }
}

export function assertMainnetGuard(
  networkPassphrase: string,
  allowMainnet: boolean
): void {
  if (networkPassphrase === Networks.PUBLIC && !allowMainnet) {
    throw new Error(
      "Mainnet safety guard: pass explicit allowMainnet=true (--i-understand-mainnet-risks) to construct Mainnet recovery transactions."
    );
  }
}

export const MAX_SEQUENCE = (1n << 63n) - 1n;

export function parseSequence(value: unknown): bigint {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]{0,18})$/.test(value)) {
    throw new Error("Sequence must be a canonical nonnegative int64 decimal string");
  }
  const sequence = BigInt(value);
  if (sequence > MAX_SEQUENCE) throw new Error("Sequence exceeds int64");
  return sequence;
}

export function assertFee(value: string, max: bigint): void {
  if (!/^[1-9][0-9]{0,18}$/.test(value) || BigInt(value) > max) {
    throw new Error("Fee must be a positive decimal stroop amount within protocol bounds");
  }
}

export function assertNetworkPassphrase(value: unknown): asserts value is string {
  if (typeof value !== "string" || !value.trim() || Buffer.byteLength(value) > 256 ||
      containsSecretSeed(value) || /[\x00-\x1f\x7f]/u.test(value)) {
    throw new Error("Invalid network passphrase");
  }
}

export function assertBuilderSequence(value: string): bigint {
  const sequence = parseSequence(value);
  const next = sequence + 1n;
  if (next >= MAX_SEQUENCE || (next & 0xffffffffn) === 0n) {
    throw new Error("Next sequence is exhausted or reserved for account creation");
  }
  return next;
}

export function assertTimeoutSeconds(timeoutSeconds: number): void {
  if (!Number.isSafeInteger(timeoutSeconds) || timeoutSeconds <= 0) {
    throw new Error("timeoutSeconds must be a positive integer");
  }
}
