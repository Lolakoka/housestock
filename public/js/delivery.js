import { $, el, button, api } from "./ui.js";
let selectedCity = null,
  warehouses = [],
  generation = 0,
  timer;
export function setupDelivery(regions) {
  for (const r of regions) {
    const o = el("option", "", r);
    o.value = r;
    $("#ukr-region").append(o);
  }
  $("#delivery-service").onchange = () => {
    $("#np-fields").hidden = $("#delivery-service").value !== "np";
    $("#ukr-fields").hidden = $("#delivery-service").value !== "ukr";
  };
  $("#np-manual").onchange = () => {
    generation++;
    $("#city-results").replaceChildren();
    $("#warehouse-auto").hidden = $("#np-manual").checked;
    $("#warehouse-manual").hidden = !$("#np-manual").checked;
    $("#delivery-message").textContent = "";
  };
  $("#np-city").oninput = () => {
    selectedCity = null;
    warehouses = [];
    renderWarehouses();
    const current = ++generation;
    clearTimeout(timer);
    $("#city-results").replaceChildren();
    if ($("#np-manual").checked) return;
    const q = $("#np-city").value.trim();
    if (q.length < 2) return;
    timer = setTimeout(async () => {
      try {
        $("#delivery-message").textContent = "Шукаємо населений пункт…";
        const list = await api("/np/cities?q=" + encodeURIComponent(q));
        if (current !== generation) return;
        $("#delivery-message").textContent = list.length
          ? "Виберіть населений пункт зі списку"
          : "Не знайдено. Спробуйте іншу назву або ручне введення.";
        for (const city of list)
          $("#city-results").append(
            button(city.label, async () => {
              const request = ++generation;
              selectedCity = city;
              $("#np-city").value = city.label;
              $("#city-results").replaceChildren();
              $("#delivery-message").textContent = "Завантажуємо відділення…";
              try {
                const rows = await api(
                  "/np/warehouses?cityRef=" + encodeURIComponent(city.ref),
                );
                if (request !== generation) return;
                warehouses = rows;
                $("#warehouse-search").value = "";
                renderWarehouses();
                $("#delivery-message").textContent = rows.length
                  ? ""
                  : "Відділення не знайдено. Скористайтеся ручним введенням.";
              } catch (e) {
                if (request === generation)
                  $("#delivery-message").textContent = e.message;
              }
            }),
          );
      } catch (e) {
        if (current === generation)
          $("#delivery-message").textContent = e.message;
      }
    }, 350);
  };
  $("#warehouse-search").oninput = renderWarehouses;
}
function renderWarehouses() {
  const select = $("#np-warehouse");
  const previous = select.value;
  select.replaceChildren();
  const placeholder = el("option", "", "Виберіть відділення / поштомат");
  placeholder.value = "";
  select.append(placeholder);
  const q = $("#warehouse-search").value.toLowerCase();
  for (const w of warehouses.filter((w) => w.name.toLowerCase().includes(q))) {
    const o = el("option", "", w.name);
    o.value = w.ref;
    select.append(o);
  }
  if ([...select.options].some((o) => o.value === previous))
    select.value = previous;
}
export function delivery() {
  if ($("#delivery-service").value === "ukr") {
    const result = {
      service: "ukr",
      region: $("#ukr-region").value,
      city: $("#ukr-city").value.trim(),
      postalCode: $("#ukr-index").value,
      warehouse: $("#ukr-address").value.trim(),
      manual: true,
    };
    if (!result.city || !result.warehouse || !/^\d{5}$/.test(result.postalCode))
      throw new Error("Заповніть місто, індекс (5 цифр) та адресу Укрпошти");
    return result;
  }
  const manual = $("#np-manual").checked;
  const warehouse = warehouses.find((w) => w.ref === $("#np-warehouse").value);
  if (!manual && (!selectedCity || !warehouse))
    throw new Error(
      "Виберіть населений пункт і відділення зі списку або ввімкніть ручне введення",
    );
  const result = {
    service: "np",
    city: manual ? $("#np-city").value.trim() : selectedCity.label,
    cityRef: manual ? "" : selectedCity.ref,
    warehouse: manual ? $("#np-address").value.trim() : warehouse.name,
    warehouseRef: manual ? "" : warehouse.ref,
    manual,
  };
  if (!result.city || !result.warehouse)
    throw new Error("Укажіть місто й відділення");
  return result;
}

