"use strict";
function amounts(items, method, prepayment = 200) {
  const cents = items.reduce(
    (s, i) => s + Math.round(i.price * 100) * i.qty,
    0,
  );
  if (!Number.isSafeInteger(cents) || cents < 1)
    throw new Error("Некоректна сума");
  const pay =
    method === "full" ? cents : Math.min(cents, Math.round(prepayment * 100));
  return {
    totalAmount: cents / 100,
    prepaymentAmount: pay / 100,
    codAmount: (cents - pay) / 100,
  };
}
module.exports = { amounts };

