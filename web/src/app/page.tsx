"use client";

import React from "react";
import { HeirVaultView, secondsUntilUnlock } from "../lib/heirswitch";
import { HeartbeatPanel } from "../components/HeartbeatPanel";
import { HeirClaimCard } from "../components/HeirClaimCard";

const SAMPLE_VAULT: HeirVaultView = {
  owner: "GA9X...OWNER",
  token: "USDC",
  guardian: "GB4Q...GUARDIAN",
  inactivitySeconds: 90 * 86400,
  lastHeartbeatUnix: Math.floor(Date.now() / 1000) - 12 * 86400,
  lockedPrincipalStroops: 2_500_0000000n,
  totalClaimedStroops: 0n,
  heirs: [
    { heir: "GC1A...SPOUSE", shareBps: 6_000 },
    { heir: "GD8B...SIBLING", shareBps: 4_000 },
  ],
};

export default function HeirSwitchDashboard() {
  const remainingSec = secondsUntilUnlock(SAMPLE_VAULT, Math.floor(Date.now() / 1000));
  const remainingDays = Math.ceil(remainingSec / 86400);

  return (
    <main style={{ maxWidth: 840, margin: "2rem auto", fontFamily: "system-ui, sans-serif", padding: "0 1rem" }}>
      <h1 style={{ margin: 0 }}>HeirSwitch</h1>
      <p style={{ color: "#555" }}>
        TTL-Aware Dead-Man&apos;s Switch &amp; Multi-Heir Self-Custody Vault on Soroban
      </p>

      <HeartbeatPanel remainingDays={remainingDays} />

      <HeirClaimCard
        heirs={SAMPLE_VAULT.heirs}
        principalStroops={SAMPLE_VAULT.lockedPrincipalStroops}
        claimable={remainingSec === 0}
      />
    </main>
  );
}
