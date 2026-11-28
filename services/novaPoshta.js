"use strict";
const cache = new Map();
async function call(method, properties) {
  const key = JSON.stringify([method, properties]);
  const old = cache.get(key);
  if (old && old.until > Date.now()) return old.data;
  let result;
  try {
    const r = await fetch("https://api.novaposhta.ua/v2.0/json/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apiKey: process.env.NOVA_POSHTA_API_KEY || "",
        modelName: "Address",
        calledMethod: method,
        methodProperties: properties,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw new Error();
    result = await r.json();
    if (!result.success || !Array.isArray(result.data)) throw new Error();
  } catch {
    const e = new Error(
      "Довідник Нової пошти недоступний. Скористайтеся ручним введенням.",
    );
    e.status = 502;
    throw e;
  }
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  cache.set(key, { until: Date.now() + 300000, data: result.data });
  return result.data;
}
async function cities(q) {
  return (
    await call("getCities", { FindByString: q, Limit: "100", Page: "1" })
  ).map((c) => ({
    ref: c.Ref,
    name: c.Description,
    label: [c.Description, c.AreaDescription, c.SettlementTypeDescription]
      .filter(Boolean)
      .join(", "),
  }));
}
async function warehouses(cityRef) {
  let all = [];
  for (let page = 1; page <= 50; page++) {
    const rows = await call("getWarehouses", {
      CityRef: cityRef,
      Limit: "500",
      Page: String(page),
    });
    all.push(...rows);
    if (rows.length < 500)
      return all.map((w) => ({ ref: w.Ref, name: w.Description }));
  }
  const e = new Error("Довідник завеликий. Скористайтеся ручним введенням.");
  e.status = 502;
  throw e;
}
module.exports = { cities, warehouses };

