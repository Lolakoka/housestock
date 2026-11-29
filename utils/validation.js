"use strict";
function fail(message, status = 400) {
  const e = new Error(message);
  e.status = status;
  throw e;
}
function object(v, keys) {
  if (!v || typeof v !== "object" || Array.isArray(v))
    fail("Очікується об’єкт");
  for (const k of Object.keys(v))
    if (!keys.includes(k)) fail("Недопустиме поле: " + k);
  return v;
}
function str(v, name, max = 200, min = 0) {
  if (typeof v !== "string") fail(name + ": потрібен рядок");
  v = String(v).trim();
  if (v.length < min || v.length > max) fail(name + ": неправильна довжина");
  return v;
}
function num(v, name, min, max, integer = false) {
  if (typeof v !== "number" || !Number.isFinite(v))
    fail(name + ": потрібне число");
  v = Number(v);
  if (v < min || v > max || (integer && !Number.isInteger(v)))
    fail(name + ": неправильне значення");
  return v;
}
function bool(v) {
  if (typeof v !== "boolean") fail("Потрібне логічне значення");
  return v;
}
function id(v) {
  v = str(v, "ID", 24, 24);
  if (!/^[a-f0-9]{24}$/i.test(v)) fail("Неправильний ID");
  return v;
}
function phone(v) {
  v = str(v, "Телефон", 30, 10).replace(/[\s()-]/g, "");
  if (/^0\d{9}$/.test(v)) v = "+38" + v;
  if (/^380\d{9}$/.test(v)) v = "+" + v;
  if (!/^\+380\d{9}$/.test(v)) fail("Телефон: +380 і 9 цифр");
  return v;
}
function guard(v, depth = 0) {
  if (depth > 8) fail("Надто складний запит");
  if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v)) {
      if (
        k.startsWith("$") ||
        k.includes(".") ||
        ["__proto__", "constructor", "prototype"].includes(k)
      )
        fail("Недопустимий ключ");
      guard(x, depth + 1);
    }
  }
}
function query(q, keys) {
  object(q, keys);
  for (const v of Object.values(q))
    if (typeof v !== "string") fail("Параметри запиту мають бути рядками");
}
function product(v) {
  object(v, ["name", "description", "price", "category", "inStock", "stockQuantity", "images"]);
  if (!Array.isArray(v.images) || v.images.length < 1 || v.images.length > 5)
    fail("Додайте від 1 до 5 фото");
  const images = v.images.map((x) => {
    x = str(x, "Фото", 900000, 30);
    if (!/^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(x))
      fail("Лише JPEG/WebP");
    const b = Buffer.from(x.split(",")[1], "base64");
    if (!(
      (b[0] === 255 && b[1] === 216) ||
      (b.toString("ascii", 0, 4) === "RIFF" &&
        b.toString("ascii", 8, 12) === "WEBP")
    ))
      fail("Пошкоджене фото");
    return x;
  });
  return {
    name: str(v.name, "Назва", 180, 1),
    description: str(v.description, "Опис", 10000),
    price: Math.round(num(v.price, "Ціна", 0.01, 1000000) * 100) / 100,
    category: str(v.category, "Категорія", 80, 1),
    inStock: bool(v.inStock),
    stockQuantity: num(v.stockQuantity, "Кількість у продажу", 0, 999999, true),
    images,
  };
}
const regions = [
  "Вінницька",
  "Волинська",
  "Дніпропетровська",
  "Донецька",
  "Житомирська",
  "Закарпатська",
  "Запорізька",
  "Івано-Франківська",
  "Київська",
  "Кіровоградська",
  "Луганська",
  "Львівська",
  "Миколаївська",
  "Одеська",
  "Полтавська",
  "Рівненська",
  "Сумська",
  "Тернопільська",
  "Харківська",
  "Херсонська",
  "Хмельницька",
  "Черкаська",
  "Чернігівська",
  "Чернівецька",
  "м. Київ",
];
function order(v) {
  object(v, ["items", "customer", "delivery", "paymentMethod", "requestKey"]);
  object(v.customer, ["name", "phone"]);
  object(v.delivery, [
    "service",
    "region",
    "city",
    "cityRef",
    "warehouse",
    "warehouseRef",
    "postalCode",
    "manual",
  ]);
  const name = str(v.customer.name, "ПІБ", 200, 5);
  if (name.split(/\s+/).length < 3)
    fail("Введіть повні прізвище, ім’я та по батькові");
  if (!["full", "cod"].includes(v.paymentMethod))
    fail("Виберіть спосіб оплати");
  if (!Array.isArray(v.items) || !v.items.length || v.items.length > 50)
    fail("Від 1 до 50 позицій");
  const seen = new Set();
  const items = v.items.map((i) => {
    object(i, ["productId", "qty"]);
    const productId = id(i.productId);
    if (seen.has(productId)) fail("Повтор товару");
    seen.add(productId);
    return { productId, qty: num(i.qty, "Кількість", 1, 99, true) };
  });
  const d = v.delivery;
  const delivery = {
    service: str(d.service, "Доставка", 20, 1),
    city: str(d.city, "Місто", 180, 1),
    warehouse: str(d.warehouse, "Відділення / адреса", 300, 1),
    manual: bool(d.manual),
    cityRef: str(d.cityRef ?? "", "ID міста", 80),
    warehouseRef: str(d.warehouseRef ?? "", "ID відділення", 80),
    region: str(d.region ?? "", "Область", 80),
    postalCode: str(d.postalCode ?? "", "Індекс", 5),
  };
  if (!["np", "ukr"].includes(delivery.service)) fail("Неправильна доставка");
  if (
    delivery.service === "ukr" &&
    (!regions.includes(delivery.region) || !/^\d{5}$/.test(delivery.postalCode))
  )
    fail("Укажіть область та індекс із 5 цифр");
  if (
    delivery.service === "np" &&
    !delivery.manual &&
    (!delivery.cityRef || !delivery.warehouseRef)
  )
    fail("Виберіть місто й відділення зі списку");
  const requestKey = str(v.requestKey, "Ключ замовлення", 36, 36);
  if (!/^[a-f0-9-]{36}$/i.test(requestKey))
    fail("Неправильний ключ замовлення");
  return {
    items,
    customer: { name, phone: phone(v.customer.phone) },
    delivery,
    paymentMethod: v.paymentMethod,
    requestKey,
  };
}
function settings(v) {
  object(v, [
    "cardNumber",
    "recipient",
    "codPrepayment",
    "phone",
    "telegram",
    "viber",
    "hint",
  ]);
  const cardNumber = str(v.cardNumber, "Карта", 30).replace(/\s/g, "");
  if (!/^\d{16}$/.test(cardNumber)) fail("Номер картки: 16 цифр");
  const telegram = str(v.telegram, "Telegram", 40).replace(/^@/, "");
  if (telegram && !/^[a-zA-Z0-9_]{5,32}$/.test(telegram))
    fail("Введіть нік Telegram без посилання");
  return {
    cardNumber,
    recipient: str(v.recipient, "Одержувач", 200, 3),
    codPrepayment:
      Math.round(num(v.codPrepayment, "Передоплата", 0, 1000000) * 100) / 100,
    phone: phone(v.phone),
    telegram,
    viber: v.viber ? phone(v.viber) : "",
    hint: str(v.hint, "Підказка", 2000),
  };
}
module.exports = {
  fail,
  object,
  str,
  num,
  bool,
  id,
  phone,
  guard,
  query,
  product,
  order,
  settings,
  regions,
};
