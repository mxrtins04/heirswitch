"use client";

import React from "react";

export function VaultStatusBanner({
  lockedUsdc,
  heirCount,
  claimable,
}: {
  lockedUsdc: string;
  heirCount: number;
  claimable: boolean;
}) {
  return (
    <section
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(3, 1fr)",
        gap: "0.75rem",
        margin: "1rem 0",
      }}
    >
      <div style={{ padding: "0.75rem", borderRadius: 10, background: "#fff", border: "1px solid #e2e8f0" }}>
        <small style={{ color: "#64748b" }}>Protected Balance</small>
        <div style={{ fontSize: "1.25rem", fontWeight: 700 }}>{lockedUsdc} USDC</div>
      </div>
      <div style={{ padding: "0.75rem", borderRadius: 10, background: "#fff", border: "1px solid #e2e8f0" }}>
        <small style={{ color: "#64748b" }}>Beneficiaries</small>
        <div style={{ fontSize: "1.25rem", fontWeight: 700 }}>{heirCount}</div>
      </div>
      <div style={{ padding: "0.75rem", borderRadius: 10, background: "#fff", border: "1px solid #e2e8f0" }}>
        <small style={{ color: "#64748b" }}>Switch State</small>
        <div style={{ fontSize: "1.25rem", fontWeight: 700, color: claimable ? "#b91c1c" : "#15803d" }}>
          {claimable ? "Claimable" : "Protected"}
        </div>
      </div>
    </section>
  );
}
