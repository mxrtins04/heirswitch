import assert from "node:assert/strict";

function validateSplits(bpsList) {
  if (bpsList.length === 0) return false;
  let sum = 0;
  for (const b of bpsList) {
    if (b <= 0) return false;
    sum += b;
  }
  return sum === 10_000;
}

assert.equal(validateSplits([6000, 4000]), true);
assert.equal(validateSplits([6000, 3000]), false);
assert.equal(validateSplits([]), false);
console.log("heirswitch web split validation checks passed");
