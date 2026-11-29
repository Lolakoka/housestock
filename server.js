"use strict";
const express = require("express");
const cookieParser = require("cookie-parser");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { rateLimit } = require("express-rate-limit");
const crypto = require("node:crypto");
const path = require("node:path");
const { readEnv } = require("./config/env");
const { Product, Settings, Counter, Order, User } = require("./models");
const { customerRoutes } = require("./routes/customers");
const v = require("./utils/validation");
const { amounts } = require("./utils/money");
const np = require("./services/novaPoshta");

async function createApp(config) {
  const passwordHash = await bcrypt.hash(config.password, 12);
  const app = express();
  app.disable("x-powered-by");
  if (config.production) app.set("trust proxy", 1);
  app.set("query parser", "simple");
  app.use((req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy":
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    });
    if (config.production)
      res.set("Strict-Transport-Security", "max-age=31536000");
    next();
  });
  app.get("/api/health", (req, res) => res.json({ status: "ok" }));
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const origin = req.get("origin");
      const expected = req.protocol + "://" + req.get("host");
      if (
        req.get("sec-fetch-site") === "cross-site" ||
        (origin && origin !== expected)
      )
        return res
          .status(403)
          .json({ error: "Запит з іншого сайту заборонено" });
      if (!req.is("application/json"))
        return res.status(415).json({ error: "Потрібен application/json" });
    }
    next();
  });
  app.use(express.json({ limit: "5mb" }));
  app.use(cookieParser());
  app.use("/api", (req, res, next) => {
    try {
      v.guard(req.body);
      v.guard(req.query);
      for (const x of Object.values(req.query))
        if (typeof x !== "string") v.fail("Недопустимий параметр");
      next();
    } catch (e) {
      next(e);
    }
  });
  const limit = (max, windowMs) =>
    rateLimit({
      windowMs,
      limit: max,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "Забагато запитів. Спробуйте пізніше." },
    });
  app.use("/api", limit(300, 60000));
  const cookie = {
    httpOnly: true,
    secure: config.production,
    sameSite: "strict",
    path: "/",
    maxAge: 8 * 3600000,
  };
  const { optionalCustomer } = customerRoutes(app, {
    config,
    cookie,
    limit,
    dummyHash: passwordHash,
  });
  function auth(req, res, next) {
    try {
      const token = jwt.verify(req.cookies.hs_admin, config.secret, {
        algorithms: ["HS256"],
        issuer: "housestock",
        audience: "admin",
      });
      if (token.sub !== config.login) throw new Error();
      next();
    } catch {
      res.status(401).json({ error: "Увійдіть до адмінпанелі" });
    }
  }
  app.post("/api/auth/login", limit(8, 15 * 60000), async (req, res) => {
    v.object(req.body, ["login", "password"]);
    const login = v.str(req.body.login, "Логін", 100, 1);
    const password = v.str(req.body.password, "Пароль", 200, 1);
    const valid = await bcrypt.compare(password, passwordHash);
    if (!valid || login !== config.login)
      v.fail("Неправильний логін або пароль", 401);
    res
      .cookie(
        "hs_admin",
        jwt.sign({}, config.secret, {
          subject: config.login,
          expiresIn: "8h",
          issuer: "housestock",
          audience: "admin",
        }),
        cookie,
      )
      .json({ ok: true });
  });
  app.get("/api/auth/me", auth, (req, res) => res.json({ ok: true }));
  app.post("/api/auth/logout", (req, res) => {
    res.clearCookie("hs_admin", { ...cookie, maxAge: undefined });
    res.json({ ok: true });
  });
  app.get("/api/products", async (req, res) => {
    v.query(req.query, ["q", "category", "sort", "inStock", "page"]);
    const q = v.str(req.query.q || "", "Пошук", 180);
    const category = v.str(req.query.category || "", "Категорія", 80);
    const sort = v.str(req.query.sort || "new", "Сортування", 20);
    if (!["new", "old", "price_asc", "price_desc"].includes(sort))
      v.fail("Невідоме сортування");
    const inStock = v.str(req.query.inStock || "", "Наявність", 5);
    if (inStock && inStock !== "true") v.fail("Невідомий фільтр наявності");
    const page = Number(req.query.page || 1);
    v.num(page, "Сторінка", 1, 100000, true);
    const filter = {};
    if (q)
      filter.name = {
        $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        $options: "i",
      };
    if (category === "Новинки")
      filter.createdAt = { $gte: new Date(Date.now() - 30 * 86400000) };
    else if (category) filter.category = category;
    if (inStock) {
      filter.inStock = true;
      filter.$or = [{ stockQuantity: { $gt: 0 } }, { stockQuantity: { $exists: false } }];
    }
    const order = sort === "price_asc" ? { price: 1, _id: 1 }
      : sort === "price_desc" ? { price: -1, _id: -1 }
      : sort === "old" ? { createdAt: 1, _id: 1 }
      : { createdAt: -1, _id: -1 };
    const [items, total, categories] = await Promise.all([
      Product.find(filter)
        .sort(order)
        .skip((page - 1) * 24)
        .limit(24)
        .select({ description: 0, images: { $slice: 1 } })
        .lean(),
      Product.countDocuments(filter),
      Product.distinct("category"),
    ]);
    res.json({ items, total, page, categories: categories.sort() });
  });
  app.get("/api/products/:id", async (req, res) => {
    const item = await Product.findById(v.id(req.params.id)).lean();
    if (!item) v.fail("Товар не знайдено", 404);
    res.json(item);
  });
  app.post("/api/products", auth, async (req, res) => {
    const data = v.product(req.body);
    res
      .status(201)
      .json(await Product.create({ ...data, imageCount: data.images.length }));
  });
  app.put("/api/products/:id", auth, async (req, res) => {
    const data = v.product(req.body);
    const p = await Product.findByIdAndUpdate(
      v.id(req.params.id),
      { ...data, imageCount: data.images.length },
      { new: true, runValidators: true },
    );
    if (!p) v.fail("Товар не знайдено", 404);
    res.json(p);
  });
  app.delete("/api/products/:id", auth, async (req, res) => {
    if (!(await Product.findByIdAndDelete(v.id(req.params.id))))
      v.fail("Товар не знайдено", 404);
    res.json({ ok: true });
  });
  app.get("/api/settings", async (req, res) => {
    const s = await Settings.findById("store").lean();
    res.json({ ...s, regions: v.regions });
  });
  app.put("/api/settings", auth, async (req, res) =>
    res.json(
      await Settings.findByIdAndUpdate("store", v.settings(req.body), {
        new: true,
        runValidators: true,
      }),
    ),
  );
  function paymentResponse(o) {
    return {
      number: o.number,
      totalAmount: o.totalAmount,
      prepaymentAmount: o.prepaymentAmount,
      codAmount: o.codAmount,
      paymentMethod: o.paymentMethod,
      paymentDetails: o.paymentDetails,
      status: o.status,
    };
  }
  app.post(
    "/api/orders",
    limit(10, 3600000),
    optionalCustomer,
    async (req, res) => {
      const data = v.order(req.body);
      const userId = req.customer ? String(req.customer._id) : null;
      const fingerprint = crypto
        .createHash("sha256")
        .update(JSON.stringify({ ...data, userId }))
        .digest("hex");
      const existing = await Order.findOne({
        requestKey: data.requestKey,
      }).lean();
      if (existing) {
        if (existing.fingerprint !== fingerprint)
          v.fail("Ключ уже використано для іншого замовлення", 409);
        return res.json(paymentResponse(existing));
      }
      const settings = await Settings.findById("store").lean();
      if (!settings?.cardNumber || !settings.recipient || !settings.phone)
        v.fail("Магазин ще не налаштував оплату. Зв’яжіться з продавцем.", 503);
      if (data.delivery.service === "np" && !data.delivery.manual) {
        const ws = await np.warehouses(data.delivery.cityRef);
        const w = ws.find((w) => w.ref === data.delivery.warehouseRef);
        if (!w) v.fail("Відділення не належить вибраному місту");
        data.delivery.warehouse = w.name;
      }
      const paymentDetails = Object.fromEntries(
        ["cardNumber", "recipient", "phone", "telegram", "viber", "hint"].map(
          (k) => [k, settings[k]],
        ),
      );
      const session = await mongoose.startSession();
      try {
        let order;
        let created = false;
        await session.withTransaction(async () => {
          const repeated = await Order.findOne({ requestKey: data.requestKey }).session(session).lean();
          if (repeated) {
            if (repeated.fingerprint !== fingerprint)
              v.fail("Ключ уже використано для іншого замовлення", 409);
            order = repeated;
            return;
          }
          const products = await Product.find({
            _id: { $in: data.items.map((i) => i.productId) },
          }).session(session).lean();
          const items = data.items.map((i) => {
            const p = products.find((p) => String(p._id) === i.productId);
            if (!p || !p.inStock || (p.stockQuantity ?? 99) < i.qty)
              v.fail("Товару немає в наявності у вибраній кількості", 409);
            return { ...i, name: p.name, price: p.price };
          });
          for (const item of items) {
            const reserved = await Product.updateOne(
              { _id: item.productId, inStock: true,
                $or: [{ stockQuantity: { $gte: item.qty } }, { stockQuantity: { $exists: false } }] },
              [{ $set: { stockQuantity: { $subtract: [{ $ifNull: ["$stockQuantity", 99] }, item.qty] } } }],
              { session },
            );
            if (reserved.modifiedCount !== 1)
              v.fail("Товару немає в наявності у вибраній кількості", 409);
          }
          const counter = await Counter.findOneAndUpdate(
            { _id: "orders" }, { $inc: { seq: 1 } }, { new: true, session },
          );
          [order] = await Order.create([{
            ...data,
            userId,
            items,
            number: "HS-" + counter.seq,
            fingerprint,
            ...amounts(items, data.paymentMethod, settings.codPrepayment),
            paymentDetails,
            stockReserved: true,
            status: "pending",
          }], { session });
          created = true;
        });
        res.status(created ? 201 : 200).json(paymentResponse(order));
      } catch (e) {
        if (e.code === 11000 || e.status === 409) {
          const o = await Order.findOne({ requestKey: data.requestKey }).lean();
          if (o && o.fingerprint === fingerprint)
            return res.json(paymentResponse(o));
        }
        throw e;
      } finally {
        await session.endSession();
      }
    },
  );
  app.get("/api/orders", auth, async (req, res) => {
    v.query(req.query, ["q", "page"]);
    const q = v.str(req.query.q || "", "Пошук", 100);
    const page = Number(req.query.page || 1);
    v.num(page, "Сторінка", 1, 100000, true);
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const filter = q
      ? {
          $or: [
            { number: { $regex: escaped, $options: "i" } },
            { "customer.phone": { $regex: escaped } },
          ],
        }
      : {};
    const [items, total] = await Promise.all([
      Order.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * 30)
        .limit(30)
        .lean(),
      Order.countDocuments(filter),
    ]);
    res.json({ items, total, page });
  });
  app.patch("/api/orders/:id", auth, async (req, res) => {
    v.object(req.body, ["status"]);
    const status = v.str(req.body.status, "Статус", 20);
    if (!["pending", "paid", "shipped", "cancelled"].includes(status))
      v.fail("Неправильний статус");
    const id = v.id(req.params.id);
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const o = await Order.findById(id).session(session);
        if (!o) v.fail("Замовлення не знайдено", 404);
        if (o.status === "cancelled" && status !== "cancelled")
          v.fail("Скасоване замовлення не можна відновити", 409);
        if (status === "cancelled" && o.status !== "cancelled" && o.stockReserved) {
          for (const item of o.items)
            await Product.updateOne(
              { _id: item.productId },
              [{ $set: { stockQuantity: { $add: [{ $ifNull: ["$stockQuantity", 99] }, item.qty] } } }],
              { session },
            );
        }
        o.status = status;
        await o.save({ session });
      });
    } finally {
      await session.endSession();
    }
    res.json({ ok: true });
  });
  app.get("/api/np/cities", async (req, res) => {
    v.query(req.query, ["q"]);
    const q = v.str(req.query.q || "", "Пошук", 100, 2);
    res.json(await np.cities(q));
  });
  app.get("/api/np/warehouses", async (req, res) => {
    v.query(req.query, ["cityRef"]);
    const ref = v.str(req.query.cityRef, "Місто", 36, 36);
    if (!/^[a-f0-9-]{36}$/i.test(ref)) v.fail("Неправильне місто");
    res.json(await np.warehouses(ref));
  });
  app.use("/api", (req, res) =>
    res.status(404).json({ error: "Маршрут не знайдено" }),
  );
  app.get("/catalog", (req, res) =>
    res.sendFile(path.join(__dirname, "public", "index.html")),
  );
  app.use(
    express.static(path.join(__dirname, "public"), {
      dotfiles: "deny",
      index: "index.html",
    }),
  );
  app.use((err, req, res, next) => {
    const status =
      err.status ||
      (err.name === "ValidationError" || err.name === "CastError" ? 400 : 500);
    if (status >= 500)
      console.error("Request error:", err.name, err.code || status);
    res.status(status).json({
      error:
        status === 413
          ? "Фото перевищують ліміт 5 МБ"
          : status >= 500 && !err.status
            ? "Помилка сервера. Спробуйте пізніше."
            : err.message,
    });
  });
  return app;
}
async function start() {
  const config = readEnv();
  mongoose.set("sanitizeFilter", false);
  await mongoose.connect(config.mongo, { serverSelectionTimeoutMS: 15000 });
  await Promise.all([
    Product.init(),
    Order.init(),
    Settings.init(),
    Counter.init(),
    User.init(),
  ]);
  await Settings.updateOne(
    { _id: "store" },
    { $setOnInsert: { codPrepayment: 200 } },
    { upsert: true },
  );
  await Counter.updateOne(
    { _id: "orders" },
    { $setOnInsert: { seq: 1000 } },
    { upsert: true },
  );
  const app = await createApp(config);
  const server = app.listen(config.port, "0.0.0.0", () =>
    console.log("HouseStock: http://localhost:" + config.port),
  );
  const stop = () => {
    server.close(() => mongoose.disconnect().then(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
if (require.main === module)
  start().catch((e) => {
    console.error("Не вдалося запустити HouseStock:", e.message);
    process.exitCode = 1;
  });
module.exports = { createApp };
