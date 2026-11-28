"use strict";
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { User, Order } = require("../models");
const v = require("../utils/validation");

function credentials(body, registration = false) {
  v.object(
    body,
    registration ? ["name", "email", "password"] : ["email", "password"],
  );
  const email = v.str(body.email, "Email", 254, 3).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    v.fail("Укажіть коректну електронну адресу");
  const password = body.password;
  if (
    typeof password !== "string" ||
    password.length < (registration ? 10 : 1) ||
    Buffer.byteLength(password, "utf8") > 72
  )
    v.fail("Пароль: від 10 символів, не більше 72 байтів");
  return {
    email,
    password,
    ...(registration ? { name: v.str(body.name, "Ім’я", 100, 2) } : {}),
  };
}
function customerRoutes(app, { config, cookie, limit, dummyHash }) {
  const cookieOptions = { ...cookie, maxAge: 7 * 86400000 };
  const publicUser = (u) => ({
    id: String(u._id),
    name: u.name,
    email: u.email,
  });
  function session(res, user) {
    res.cookie(
      "hs_customer",
      jwt.sign({}, config.secret, {
        subject: String(user._id),
        issuer: "housestock",
        audience: "customer",
        expiresIn: "7d",
      }),
      cookieOptions,
    );
  }
  async function optionalCustomer(req, res, next) {
    if (!req.cookies.hs_customer) return next();
    let payload;
    try {
      payload = jwt.verify(req.cookies.hs_customer, config.secret, {
        algorithms: ["HS256"],
        issuer: "housestock",
        audience: "customer",
      });
      if (!/^[a-f0-9]{24}$/i.test(payload.sub)) throw new Error();
    } catch {
      return res
        .status(401)
        .json({ error: "Сеанс завершився. Увійдіть до свого кабінету знову." });
    }
    const user = await User.findById(payload.sub);
    if (!user)
      return res
        .status(401)
        .json({ error: "Увійдіть до свого кабінету знову." });
    req.customer = user;
    next();
  }
  function required(req, res, next) {
    if (!req.customer)
      return res
        .status(401)
        .json({ error: "Спочатку увійдіть у свій кабінет" });
    next();
  }
  app.post("/api/account/register", limit(5, 3600000), async (req, res) => {
    const { name, email, password } = credentials(req.body, true);
    const passwordHash = await bcrypt.hash(password, 12);
    let user;
    try {
      user = await User.create({ name, email, passwordHash });
    } catch (e) {
      if (e.code === 11000)
        v.fail(
          "Не вдалося створити обліковий запис із цією адресою. Спробуйте увійти.",
          409,
        );
      throw e;
    }
    session(res, user);
    res.status(201).json(publicUser(user));
  });
  app.post("/api/account/login", limit(10, 15 * 60000), async (req, res) => {
    const { email, password } = credentials(req.body);
    const user = await User.findOne({ email }).select("+passwordHash");
    const valid = await bcrypt.compare(
      password,
      user?.passwordHash || dummyHash,
    );
    if (!user || !valid)
      v.fail("Неправильна електронна адреса або пароль", 401);
    session(res, user);
    res.json(publicUser(user));
  });
  app.post("/api/account/logout", (req, res) => {
    res.clearCookie("hs_customer", {
      httpOnly: true,
      secure: config.production,
      sameSite: "strict",
      path: "/",
    });
    res.json({ ok: true });
  });
  app.get("/api/account/me", optionalCustomer, (req, res) =>
    res.json(req.customer ? publicUser(req.customer) : null),
  );
  app.get(
    "/api/account/orders",
    optionalCustomer,
    required,
    async (req, res) => {
      v.query(req.query, ["page"]);
      const page = Number(req.query.page || 1);
      v.num(page, "Сторінка", 1, 100000, true);
      const filter = { userId: req.customer._id };
      const [items, total] = await Promise.all([
        Order.find(filter)
          .select(
            "number items totalAmount prepaymentAmount codAmount status createdAt",
          )
          .sort({ createdAt: -1 })
          .skip((page - 1) * 20)
          .limit(20)
          .lean(),
        Order.countDocuments(filter),
      ]);
      res.json({ items, total, page });
    },
  );
  return { optionalCustomer };
}
module.exports = { customerRoutes, credentials };

