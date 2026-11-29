import {
  $,
  el,
  button,
  api,
  money,
  image,
  toast,
  setupDialogs,
  show,
} from "./ui.js";
import { compress } from "./imageCompression.js";
setupDialogs();
let productPage = 1,
  orderPage = 1,
  editId = null,
  photos = [],
  compressing = false,
  productTimer,
  orderTimer,
  productRun = 0,
  orderRun = 0;
const statuses = {
  pending: "Очікує оплати",
  paid: "Передоплату отримано / Оплачено",
  shipped: "Відправлено",
  cancelled: "Скасовано",
};
function error(e) {
  $("#admin-message").textContent = e.message;
  toast(e.message);
}
async function enter() {
  $("#login-panel").hidden = true;
  $("#dashboard").hidden = false;
  $("#logout").hidden = false;
  await Promise.all([loadProducts(), loadSettings()]);
}
$("#login-form").onsubmit = async (e) => {
  e.preventDefault();
  e.submitter.disabled = true;
  try {
    await api("/auth/login", {
      method: "POST",
      body: {
        login: e.target.elements.login.value,
        password: e.target.elements.password.value,
      },
    });
    e.target.reset();
    await enter();
  } catch (err) {
    $("#login-error").textContent = err.message;
  } finally {
    e.submitter.disabled = false;
  }
};
$("#logout").onclick = async () => {
  try {
    await api("/auth/logout", { method: "POST", body: {} });
    location.reload();
  } catch (e) {
    error(e);
  }
};
document.querySelectorAll("[data-tab]").forEach(
  (b) =>
    (b.onclick = () => {
      document.querySelectorAll("[data-tab]").forEach((x) => {
        x.classList.toggle("gold", x === b);
        $("#tab-" + x.dataset.tab).hidden = x !== b;
      });
      $("#admin-message").textContent = "";
      if (b.dataset.tab === "orders") loadOrders();
      if (b.dataset.tab === "settings") loadSettings();
    }),
);
async function loadProducts() {
  const run = ++productRun;
  try {
    const data = await api(
      "/products?" +
        new URLSearchParams({
          q: $("#product-search").value,
          page: productPage,
        }),
    );
    if (run !== productRun) return;
    const root = $("#admin-products");
    root.replaceChildren();
    $("#categories").replaceChildren();
    for (const c of data.categories) {
      const o = el("option");
      o.value = c;
      $("#categories").append(o);
    }
    for (const p of data.items) {
      const row = el("article", "admin-product");
      const summary = el("div", "product-summary");
      summary.append(
        el("h3", "", p.name),
        el(
          "p",
          "muted",
          p.category +
            " · " +
            (p.inStock && (p.stockQuantity ?? 99) > 0
              ? "Залишок: " + (p.stockQuantity ?? 99) + " шт."
              : "Немає в наявності"),
        ),
        el("strong", "price", money(p.price)),
      );
      const actions = el("div", "actions");
      actions.append(
        button("Змінити", () => edit(p._id)),
        button("Видалити", async () => {
          if (
            !confirm(
              "Видалити товар «" +
                p.name +
                "»? Склад уже створених замовлень збережеться.",
            )
          )
            return;
          try {
            await api("/products/" + p._id, { method: "DELETE", body: {} });
            await loadProducts();
          } catch (e) {
            error(e);
          }
        }),
      );
      row.append(image(p.images[0], p.name), summary, actions);
      root.append(row);
    }
    if (!data.items.length)
      root.append(
        el("p", "empty", "Додайте перший товар — він з’явиться на вітрині."),
      );
    $("#products-page").textContent =
      productPage + " / " + Math.max(1, Math.ceil(data.total / 24));
    $("#products-prev").disabled = productPage === 1;
    $("#products-next").disabled = productPage * 24 >= data.total;
  } catch (e) {
    error(e);
  }
}
async function edit(id) {
  try {
    const p = id ? await api("/products/" + id) : null;
    editId = id;
    photos = p ? [...p.images] : [];
    const form = $("#product-form");
    form.reset();
    $("#product-error").textContent = "";
    $("#edit-title").textContent = p ? "Редагування товару" : "Новий товар";
    for (const k of ["name", "description", "price", "category"])
      form.elements[k].value = p?.[k] ?? "";
    form.elements.stockQuantity.value = p?.stockQuantity ?? (p ? 99 : 1);
    form.elements.inStock.checked = p?.inStock ?? true;
    renderPhotos();
    show("#edit-modal");
  } catch (e) {
    error(e);
  }
}
function renderPhotos() {
  const root = $("#photo-list");
  root.replaceChildren();
  photos.forEach((src, i) => {
    const item = el("div", "photo-item");
    item.append(image(src, "Фото " + (i + 1)));
    if (i === 0) item.append(el("p", "main-photo", "Головне фото"));
    else
      item.append(
        button("Зробити головним", () => {
          photos.unshift(photos.splice(i, 1)[0]);
          renderPhotos();
        }),
      );
    item.append(
      button("Видалити фото", () => {
        photos.splice(i, 1);
        renderPhotos();
      }),
    );
    root.append(item);
  });
}
$("#photo-input").onchange = async (e) => {
  const input = e.target;
  try {
    if (photos.length + input.files.length > 5)
      throw new Error("Не більше 5 фотографій");
    compressing = true;
    $("#save-product").disabled = true;
    input.disabled = true;
    $("#product-error").textContent = "Стискаємо фотографії…";
    const next = [];
    for (const file of input.files) next.push(await compress(file));
    photos.push(...next);
    renderPhotos();
    $("#product-error").textContent = "";
  } catch (err) {
    $("#product-error").textContent = err.message;
  } finally {
    compressing = false;
    $("#save-product").disabled = false;
    input.disabled = false;
    input.value = "";
  }
};
$("#product-form").onsubmit = async (e) => {
  e.preventDefault();
  if (compressing) return;
  const b = e.submitter;
  try {
    b.disabled = true;
    if (!photos.length) throw new Error("Додайте хоча б одне фото");
    const f = e.target.elements;
    const data = {
      name: f.name.value,
      description: f.description.value,
      price: Number(f.price.value),
      category: f.category.value,
      inStock: f.inStock.checked,
      stockQuantity: Number(f.stockQuantity.value),
      images: photos,
    };
    if (new Blob([JSON.stringify(data)]).size > 5 * 1024 * 1024)
      throw new Error("Загальний розмір перевищує 5 МБ");
    await api("/products" + (editId ? "/" + editId : ""), {
      method: editId ? "PUT" : "POST",
      body: data,
    });
    $("#edit-modal").close();
    toast("Товар збережено");
    await loadProducts();
  } catch (err) {
    $("#product-error").textContent = err.message;
  } finally {
    b.disabled = false;
  }
};
$("#new-product").onclick = () => edit(null);
$("#product-search").oninput = () => {
  clearTimeout(productTimer);
  productTimer = setTimeout(() => {
    productPage = 1;
    loadProducts();
  }, 300);
};
$("#products-prev").onclick = () => {
  productPage--;
  loadProducts();
};
$("#products-next").onclick = () => {
  productPage++;
  loadProducts();
};
async function loadSettings() {
  try {
    const s = await api("/settings");
    const f = $("#settings-form");
    for (const k of [
      "cardNumber",
      "recipient",
      "codPrepayment",
      "phone",
      "telegram",
      "viber",
      "hint",
    ])
      f.elements[k].value = s[k] ?? "";
    if (!s.cardNumber)
      $("#admin-message").textContent =
        "Заповніть реквізити в налаштуваннях, щоб покупці могли оформлювати замовлення.";
  } catch (e) {
    error(e);
  }
}
$("#settings-form").onsubmit = async (e) => {
  e.preventDefault();
  const b = e.submitter;
  b.disabled = true;
  try {
    const body = Object.fromEntries(new FormData(e.target));
    body.codPrepayment = Number(body.codPrepayment);
    await api("/settings", { method: "PUT", body });
    $("#admin-message").textContent = "Налаштування збережено";
    toast("Налаштування збережено");
  } catch (e) {
    error(e);
  } finally {
    b.disabled = false;
  }
};
async function loadOrders() {
  const run = ++orderRun;
  try {
    const data = await api(
      "/orders?" +
        new URLSearchParams({ q: $("#order-search").value, page: orderPage }),
    );
    if (run !== orderRun) return;
    const root = $("#admin-orders");
    root.replaceChildren();
    for (const o of data.items) {
      const card = el("article", "order-card");
      const head = el("div", "order-header");
      const select = el("select");
      select.setAttribute("aria-label", "Статус " + o.number);
      for (const [value, label] of Object.entries(statuses)) {
        const option = el("option", "", label);
        option.value = value;
        select.append(option);
      }
      select.value = o.status;
      select.onchange = async () => {
        select.disabled = true;
        try {
          await api("/orders/" + o._id, {
            method: "PATCH",
            body: { status: select.value },
          });
          o.status = select.value;
          toast("Статус оновлено");
        } catch (e) {
          select.value = o.status;
          error(e);
        } finally {
          select.disabled = false;
        }
      };
      head.append(el("h3", "", "#" + o.number), select);
      const details = el("div", "order-details");
      const customer = el("div");
      customer.append(
        el("p", "", o.customer.name),
        el("p", "", o.customer.phone),
        el(
          "p",
          "muted",
          new Date(o.createdAt).toLocaleString("uk-UA", {
            timeZone: "Europe/Kyiv",
          }),
        ),
      );
      const d = o.delivery;
      const shipping = el("div");
      shipping.append(
        el("strong", "", d.service === "np" ? "Нова Пошта" : "Укрпошта"),
        el(
          "p",
          "",
          [d.region, d.city, d.postalCode, d.warehouse]
            .filter(Boolean)
            .join(", "),
        ),
        el(
          "p",
          "muted",
          d.manual ? "Адресу введено вручну" : "Відділення з довідника",
        ),
      );
      details.append(customer, shipping);
      const list = el("ul");
      for (const i of o.items)
        list.append(
          el("li", "", i.name + " × " + i.qty + " — " + money(i.price * i.qty)),
        );
      const sums = el("div", "order-money");
      sums.append(
        el("span", "", "Разом: " + money(o.totalAmount)),
        el("span", "", "На картку: " + money(o.prepaymentAmount)),
        el("span", "", "Післяплата: " + money(o.codAmount)),
      );
      card.append(
        head,
        details,
        list,
        el(
          "p",
          "",
          o.paymentMethod === "full"
            ? "Повна оплата"
            : "Післяплата з передоплатою",
        ),
        sums,
      );
      root.append(card);
    }
    if (!data.items.length)
      root.append(el("p", "empty", "Замовлень поки немає"));
    $("#orders-page").textContent =
      orderPage + " / " + Math.max(1, Math.ceil(data.total / 30));
    $("#orders-prev").disabled = orderPage === 1;
    $("#orders-next").disabled = orderPage * 30 >= data.total;
  } catch (e) {
    error(e);
  }
}
$("#order-search").oninput = () => {
  clearTimeout(orderTimer);
  orderTimer = setTimeout(() => {
    orderPage = 1;
    loadOrders();
  }, 300);
};
$("#refresh-orders").onclick = loadOrders;
$("#orders-prev").onclick = () => {
  orderPage--;
  loadOrders();
};
$("#orders-next").onclick = () => {
  orderPage++;
  loadOrders();
};
api("/auth/me")
  .then(enter)
  .catch(() => {});
