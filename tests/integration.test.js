const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const { createApp } = require("../server");
const { Settings, Counter, Order, Product, User } = require("../models");
const { randomUUID } = require("node:crypto");
let db, server, base, cookie, productId;
const cfg = {
  login: "test-admin",
  password: "Test-only-password-982",
  secret: "test-only-secret-".repeat(4),
  production: false,
};
async function request(path, method = "GET", body, extra = {}) {
  const r = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { cookie } : {}),
      ...extra,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, data: await r.json(), headers: r.headers };
}
before(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(db.getUri());
  await Promise.all([Order.init(), Product.init(), User.init()]);
  await Settings.create({
    _id: "store",
    cardNumber: "1111222233334444",
    recipient: "Тест Одержувач",
    phone: "+380671234567",
  });
  await Counter.create({ _id: "orders", seq: 1000 });
  const app = await createApp(cfg);
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => {
  if (server) await new Promise((r) => server.close(r));
  await mongoose.disconnect();
  if (db) await db.stop();
});
test("Health, authentication, CRUD, trusted pricing, idempotency, statuses and security", async () => {
  assert.deepEqual((await request("/api/health")).data, { status: "ok" });
  assert.equal((await request("/api/orders")).status, 401);
  assert.equal(
    (
      await request("/api/auth/login", "POST", {
        login: { $ne: null },
        password: "x",
      })
    ).status,
    400,
  );
  const login = await request("/api/auth/login", "POST", {
    login: cfg.login,
    password: cfg.password,
  });
  assert.equal(login.status, 200);
  assert.match(login.headers.get("set-cookie"), /HttpOnly/);
  assert.match(login.headers.get("set-cookie"), /SameSite=Strict/i);
  cookie = login.headers.get("set-cookie").split(";")[0];
  const fixture = "data:image/jpeg;base64,/9j/2Q==";
  const product = {
    name: "Тестовая лампа",
    description: "Опис <script>alert(1)</script>",
    category: "Свет",
    price: 299.99,
    inStock: true,
    stockQuantity: 7,
    images: [fixture, fixture],
  };
  assert.equal((await request("/api/products", "POST", { ...product, stockQuantity: -1 })).status, 400);
  const created = await request("/api/products", "POST", product);
  assert.equal(created.status, 201);
  productId = created.data._id;
  const catalog = await request("/api/products");
  assert.equal(catalog.status, 200);
  assert.equal(catalog.data.items[0].imageCount, 2);
  assert.equal(catalog.data.items[0].images.length, 1);
  await Product.collection.updateOne({ _id: new mongoose.Types.ObjectId(productId) }, { $unset: { stockQuantity: 1 } });
  assert.equal((await request("/api/products?inStock=true")).data.total, 1);
  assert.equal((await request("/api/products/" + productId, "PUT", product)).status, 200);
  const cheaper = await Product.create({
    name: "Дешевший товар",
    category: "Інше",
    price: 99,
    inStock: false,
    images: [fixture],
  });
  assert.equal((await request("/api/products?sort=price_asc")).data.items[0]._id, String(cheaper._id));
  assert.equal((await request("/api/products?sort=price_desc")).data.items[0]._id, productId);
  assert.equal((await request("/api/products?inStock=true")).data.total, 1);
  await Product.collection.updateOne({ _id: cheaper._id }, { $set: { createdAt: new Date(Date.now() - 40 * 86400000) } });
  assert.equal((await request("/api/products?sort=old")).data.items[0]._id, String(cheaper._id));
  const arrivals = await request("/api/products?category=%D0%9D%D0%BE%D0%B2%D0%B8%D0%BD%D0%BA%D0%B8");
  assert.equal(arrivals.data.total, 1);
  assert.equal(arrivals.data.items[0]._id, productId);
  assert.equal((await request("/api/products?sort%5B%24ne%5D=x")).status, 400);
  assert.equal((await request("/api/products?sort=unknown")).status, 400);
  await Product.deleteOne({ _id: cheaper._id });
  assert.equal((await request("/api/products?q=%5B")).status, 200);
  assert.equal((await request("/api/products?q=x&q=y")).status, 400);
  assert.equal((await request("/api/products?%24where=1")).status, 400);
  assert.equal(
    (
      await request("/api/products", "POST", product, {
        origin: "https://evil.example",
      })
    ).status,
    403,
  );
  const order = {
    requestKey: randomUUID(),
    items: [{ productId, qty: 3 }],
    customer: { name: "Іваненко Іван Іванович", phone: "0671234567" },
    delivery: {
      service: "ukr",
      region: "м. Київ",
      city: "Киев",
      postalCode: "01001",
      warehouse: "Отделение 1",
      manual: true,
    },
    paymentMethod: "cod",
  };
  assert.equal((await request("/api/orders", "POST", {
    ...order, requestKey: randomUUID(), items: [{ productId, qty: 8 }],
  })).status, 409);
  assert.equal(
    (await request("/api/orders", "POST", { ...order, totalAmount: 1 })).status,
    400,
  );
  const result = await request("/api/orders", "POST", order);
  assert.equal(result.status, 201);
  assert.equal(result.data.number, "HS-1001");
  assert.equal(result.data.totalAmount, 899.97);
  assert.equal(result.data.prepaymentAmount, 200);
  assert.equal(result.data.codAmount, 699.97);
  assert.equal((await Product.findById(productId).lean()).stockQuantity, 4);
  assert.equal(
    (await request("/api/orders", "POST", order)).data.number,
    "HS-1001",
  );
  assert.equal(await Order.countDocuments(), 1);
  const concurrent = { ...order, requestKey: randomUUID() };
  const results = await Promise.all([
    request("/api/orders", "POST", concurrent),
    request("/api/orders", "POST", concurrent),
  ]);
  assert.equal(results[0].data.number, results[1].data.number, JSON.stringify(results.map(({ status, data }) => ({ status, data }))));
  assert.equal(await Order.countDocuments(), 2);
  assert.equal((await Product.findById(productId).lean()).stockQuantity, 1);
  const lastUnit = await Promise.all([0, 1].map(() => request("/api/orders", "POST", {
    ...order, requestKey: randomUUID(), items: [{ productId, qty: 1 }],
  })));
  assert.deepEqual(lastUnit.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await Product.findById(productId).lean()).stockQuantity, 0);
  assert.equal((await request("/api/products?inStock=true")).data.total, 0);
  const list = await request("/api/orders?q=HS-1001");
  assert.equal(list.data.items.length, 1);
  const id = list.data.items[0]._id;
  assert.equal(
    (await request("/api/orders/" + id, "PATCH", { status: "paid" })).status,
    200,
  );
  assert.equal((await request("/api/orders/" + id, "PATCH", { status: "cancelled" })).status, 200);
  assert.equal((await Product.findById(productId).lean()).stockQuantity, 3);
  assert.equal((await request("/api/orders/" + id, "PATCH", { status: "cancelled" })).status, 200);
  assert.equal((await Product.findById(productId).lean()).stockQuantity, 3);
  assert.equal((await request("/api/orders/" + id, "PATCH", { status: "paid" })).status, 409);
  assert.equal(
    (
      await request("/api/products/" + productId, "PUT", {
        ...product,
        inStock: false,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await request("/api/orders", "POST", {
        ...order,
        requestKey: randomUUID(),
      })
    ).status,
    409,
  );
  assert.equal(
    (await request("/api/products/" + productId, "DELETE", {})).status,
    200,
  );
  assert.equal((await request("/api/products/" + productId)).status, 404);
  assert.equal(
    (await request("/api/orders?q=HS-1001")).data.items[0].items[0].name,
    "Тестовая лампа",
  );
});

test("Customer registration, sessions, password hashing and private order ownership", async () => {
  const adminCookie = cookie;
  const p = await Product.create({
    name: "Тестовий товар",
    price: 250,
    category: "Тест",
    images: ["data:image/jpeg;base64,/9j/2Q=="],
  });
  cookie = null;
  assert.equal((await request("/api/account/me")).data, null);
  assert.equal((await request("/api/account/orders")).status, 401);
  const body = {
    name: "Покупець",
    email: "BUYER@example.com",
    password: "Very-unique-password-123",
  };
  const register = await request("/api/account/register", "POST", body);
  assert.equal(register.status, 201);
  assert.equal(register.data.email, "buyer@example.com");
  assert.equal(register.data.passwordHash, undefined);
  assert.match(register.headers.get("set-cookie"), /HttpOnly/);
  cookie = register.headers.get("set-cookie").split(";")[0];
  const customerCookie = cookie;
  const saved = await User.findOne({ email: "buyer@example.com" }).select(
    "+passwordHash",
  );
  assert.notEqual(saved.passwordHash, body.password);
  assert.equal((await request("/api/account/me")).data.id, String(saved._id));
  assert.equal((await request("/api/orders")).status, 401);
  assert.equal((await request("/api/products", "POST", {})).status, 401);
  const order = {
    requestKey: randomUUID(),
    items: [{ productId: String(p._id), qty: 1 }],
    customer: { name: "Іваненко Іван Іванович", phone: "0671234567" },
    delivery: {
      service: "ukr",
      region: "м. Київ",
      city: "Київ",
      postalCode: "01001",
      warehouse: "Відділення 1",
      manual: true,
    },
    paymentMethod: "full",
  };
  assert.equal((await request("/api/orders", "POST", order)).status, 201);
  const history = await request("/api/account/orders");
  assert.equal(history.data.total, 1);
  assert.equal(history.data.items[0].totalAmount, 250);
  assert.equal(history.data.items[0].requestKey, undefined);
  assert.equal(
    (
      await request("/api/account/register", "POST", {
        ...body,
        email: "buyer@example.com",
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request("/api/account/register", "POST", {
        ...body,
        email: { $ne: null },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request("/api/account/register", "POST", {
        ...body,
        email: "third@example.com",
        password: "я".repeat(40),
      })
    ).status,
    400,
  );
  const second = await request("/api/account/register", "POST", {
    ...body,
    email: "other@example.com",
  });
  assert.equal(second.status, 201);
  cookie = second.headers.get("set-cookie").split(";")[0];
  assert.equal((await request("/api/account/orders")).data.total, 0);
  cookie = customerCookie;
  const logout = await request("/api/account/logout", "POST", {});
  assert.match(logout.headers.get("set-cookie"), /Expires=Thu, 01 Jan 1970/i);
  cookie = null;
  assert.equal(
    (
      await request("/api/account/login", "POST", {
        email: body.email,
        password: "incorrect",
      })
    ).status,
    401,
  );
  const login = await request("/api/account/login", "POST", {
    email: body.email,
    password: body.password,
  });
  assert.equal(login.status, 200);
  cookie = adminCookie.replace("hs_admin=", "hs_customer=");
  assert.equal((await request("/api/account/me")).status, 401);
  cookie = customerCookie.replace("hs_customer=", "hs_admin=");
  assert.equal((await request("/api/orders")).status, 401);
  cookie = adminCookie;
});
