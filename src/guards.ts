import { Networks, StrKey } from "@stellar/stellar-sdk";

const STELLAR_SECRET_SEED_REGEX = /\bS[A-Z2-7]{55}\b/;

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
    throw new Error(`Invalid Stellar Ed25519 public key for ${label}: ${key}`);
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
