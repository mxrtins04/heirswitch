import test from "node:test";
import assert from "node:assert/strict";
import { analyzeAccountReserve } from "../src/index.js";

const BASE_RESERVE = 5_000_000n; // 0.5 XLM

test("analyzeAccountReserve computes exact arming reserve and fee requirements", () => {
  // Fresh account: 2 base units = 1.0 XLM; arming adds 1 unsponsored signer (+0.5 XLM) + 1000 stroops fee
  const sufficient = analyzeAccountReserve({
    operation: "arm",
    nativeBalanceStroops: 15_001_000n,
    sellingLiabilitiesStroops: 0n,
    baseReserveStroops: BASE_RESERVE,
    subentryCount: 0,
    numSponsoring: 0,
    numSponsored: 0,
    feeStroops: 1000n,
  });
  assert.equal(sufficient.reserve_units, 2);
  assert.equal(sufficient.extra_reserve_units_required, 1);
  assert.equal(sufficient.minimum_balance_stroops, "10000000");
  assert.equal(sufficient.required_balance_stroops, "15001000");
  assert.equal(sufficient.shortfall_stroops, "0");
  assert.equal(sufficient.sufficient, true);
  assert.equal(sufficient.sponsored_preauth_replacement, false);

  // 1 stroop short due to selling liabilities
  const short = analyzeAccountReserve({
    operation: "arm",
    nativeBalanceStroops: 20_000_000n,
    sellingLiabilitiesStroops: 4_999_001n,
    baseReserveStroops: BASE_RESERVE,
    subentryCount: 0,
    numSponsoring: 0,
    numSponsored: 0,
    feeStroops: 1000n,
  });
  assert.equal(short.available_balance_stroops, "15000999");
  assert.equal(short.shortfall_stroops, "1");
  assert.equal(short.sufficient, false);
});

test("analyzeAccountReserve accounts for sponsored PreAuthTx replacement during recovery", () => {
  // Unsponsored PreAuthTx: removing PreAuthTx (-1) + adding heir (+1) = net 0 extra reserve
  const unsponsored = analyzeAccountReserve({
    operation: "recover",
    nativeBalanceStroops: 15_000_000n,
    sellingLiabilitiesStroops: 0n,
    baseReserveStroops: BASE_RESERVE,
    subentryCount: 1,
    numSponsoring: 0,
    numSponsored: 0,
    preAuthSignerSponsored: false,
  });
  assert.equal(unsponsored.reserve_units, 3);
  assert.equal(unsponsored.extra_reserve_units_required, 0);
  assert.equal(unsponsored.required_balance_stroops, "15000000");
  assert.equal(unsponsored.sufficient, true);
  assert.equal(unsponsored.sponsored_preauth_replacement, false);

  // Sponsored PreAuthTx: removing sponsored PreAuthTx (-1 subentry, -1 sponsored -> net 0) + adding unsponsored heir (+1) = +1 base reserve
  const sponsored = analyzeAccountReserve({
    operation: "recover",
    nativeBalanceStroops: 14_999_999n,
    sellingLiabilitiesStroops: 0n,
    baseReserveStroops: BASE_RESERVE,
    subentryCount: 1,
    numSponsoring: 0,
    numSponsored: 1,
    preAuthSignerSponsored: true,
  });
  assert.equal(sponsored.reserve_units, 2);
  assert.equal(sponsored.extra_reserve_units_required, 1);
  assert.equal(sponsored.minimum_balance_stroops, "10000000");
  assert.equal(sponsored.required_balance_stroops, "15000000");
  assert.equal(sponsored.shortfall_stroops, "1");
  assert.equal(sponsored.sufficient, false);
  assert.equal(sponsored.sponsored_preauth_replacement, true);
});

test("analyzeAccountReserve accounts for numSponsoring and rejects invalid inputs", () => {
  const sponsoringOther = analyzeAccountReserve({
    operation: "recover",
    nativeBalanceStroops: 25_000_000n,
    sellingLiabilitiesStroops: 0n,
    baseReserveStroops: BASE_RESERVE,
    subentryCount: 1,
    numSponsoring: 2,
    numSponsored: 0,
    preAuthSignerSponsored: false,
  });
  assert.equal(sponsoringOther.reserve_units, 5);
  assert.equal(sponsoringOther.required_balance_stroops, "25000000");
  assert.equal(sponsoringOther.sufficient, true);

  assert.throws(() => analyzeAccountReserve({
    operation: "arm", nativeBalanceStroops: 10n, sellingLiabilitiesStroops: 11n,
    baseReserveStroops: BASE_RESERVE, subentryCount: 0, numSponsoring: 0, numSponsored: 0,
  }), /exceed native balance/);
  assert.throws(() => analyzeAccountReserve({
    operation: "arm", nativeBalanceStroops: 10n, sellingLiabilitiesStroops: 0n,
    baseReserveStroops: 0n, subentryCount: 0, numSponsoring: 0, numSponsored: 0,
  }), /baseReserveStroops/);
  assert.throws(() => analyzeAccountReserve({
    operation: "arm", nativeBalanceStroops: 10n, sellingLiabilitiesStroops: 0n,
    baseReserveStroops: BASE_RESERVE, subentryCount: 0, numSponsoring: 0, numSponsored: 3,
  }), /Invalid subentry/);
});
