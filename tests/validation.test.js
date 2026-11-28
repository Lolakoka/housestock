const { test } = require("node:test");
const assert = require("node:assert/strict");
const v = require("../utils/validation");
const { amounts } = require("../utils/money");
test("NoSQL operators and object-valued scalars are rejected", () => {
  assert.throws(() => v.guard({ customer: { name: { $ne: null } } }));
  assert.throws(() => v.str({ $gt: "" }, "name"));
  assert.throws(() => v.query({ q: ["a", "b"] }, ["q"]));
  assert.throws(() => v.object({ price: 1, totalAmount: 0 }, ["price"]));
});
test("Ukrainian phone normalization", () => {
  assert.equal(v.phone("067 123 45 67"), "+380671234567");
  assert.equal(v.phone("+380 (67) 123-45-67"), "+380671234567");
  assert.throws(() => v.phone("+71234567890"));
});
test("Payment math uses cents and caps COD deposit", () => {
  assert.deepEqual(amounts([{ price: 199.99, qty: 3 }], "cod", 200), {
    totalAmount: 599.97,
    prepaymentAmount: 200,
    codAmount: 399.97,
  });
  assert.deepEqual(amounts([{ price: 99.99, qty: 2 }], "cod", 200), {
    totalAmount: 199.98,
    prepaymentAmount: 199.98,
    codAmount: 0,
  });
  assert.equal(amounts([{ price: 0.1, qty: 3 }], "full").totalAmount, 0.3);
  assert.equal(amounts([{ price: 500, qty: 1 }], "cod", 150).codAmount, 350);
});
test("Orders reject price injection and duplicate products", () => {
  const data = {
    requestKey: "c94f6b62-3828-40b9-9600-6783db442a93",
    customer: { name: "Іваненко Іван Іванович", phone: "0671234567" },
    delivery: {
      service: "ukr",
      city: "Киев",
      region: "м. Київ",
      postalCode: "01001",
      warehouse: "1",
      manual: true,
    },
    paymentMethod: "cod",
    items: [{ productId: "123456789012345678901234", qty: 2 }],
  };
  assert.equal(v.order(data).items[0].qty, 2);
  assert.throws(() =>
    v.order({ ...data, items: [{ ...data.items[0], price: 1 }] }),
  );
  assert.throws(() =>
    v.order({ ...data, items: [data.items[0], data.items[0]] }),
  );
});

