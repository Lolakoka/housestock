import {
  $,
  el,
  button,
  quantity,
  api,
  money,
  image,
  setupDialogs,
  show,
  toast,
} from "./ui.js";
import { add, setupCart } from "./cart.js";
import { setupCheckout } from "./checkout.js";
setupDialogs();
setupCart();
let page = 1,
  loadId = 0,
  timer;
function buy(p) {
  if (!p.inStock) return el("div", "unavailable", "Тимчасово недоступний для замовлення");
  let qty = 1;
  const row = el("div", "buy-row");
  const counter = quantity(1, (n) => (qty = n));
  const b = button("До кошика", () => add(p, qty), "gold");
  row.append(counter, b);
  return row;
}
async function detail(id) {
  try {
    const p = await api("/products/" + id);
    const root = $("#product-detail");
    root.replaceChildren();
    root.classList.toggle("out-of-stock", !p.inStock);
    let current = 0;
    const main = el("div", "gallery-main"),
      photo = image(p.images[0], p.name);
    main.append(photo);
    const thumbs = el("div", "thumbs");
    function select(n) {
      current = (n + p.images.length) % p.images.length;
      photo.src = p.images[current];
      [...thumbs.children].forEach((b, i) =>
        b.classList.toggle("selected", i === current),
      );
    }
    p.images.forEach((src, i) => {
      const b = button("", () => select(i));
      b.setAttribute("aria-label", "Фото " + (i + 1));
      b.append(image(src, p.name + " — фото " + (i + 1)));
      thumbs.append(b);
    });
    const nav = el("div", "gallery-nav");
    if (p.images.length > 1)
      nav.append(
        button("Ліворуч", () => select(current - 1)),
        button("Праворуч", () => select(current + 1)),
      );
    root.append(
      main,
      nav,
      thumbs,
      el("h2", "", p.name),
      el("p", "description", p.description),
      el("div", "price", money(p.price)),
      el(
        "p",
        p.inStock ? "stock" : "stock out",
        p.inStock ? "У наявності" : "Немає в наявності",
      ),
      buy(p),
    );
    select(0);
    show("#product-modal");
  } catch (e) {
    toast(e.message);
  }
}
function productCard(p) {
  const card = el("article", "card");
  card.classList.toggle("out-of-stock", !p.inStock);
  const photo = button("", () => detail(p._id), "photo-button");
  photo.setAttribute("aria-label", "Відкрити " + p.name);
  photo.append(image(p.images[0], p.name));
  if (p.imageCount > 1)
    photo.append(el("span", "badge", p.imageCount + " фото"));
  const body = el("div", "card-body");
  body.append(
    el("div", "category", p.category),
    el("h3", "", p.name),
    ...(p.createdAt ? [el("time", "published-date", "Опубліковано " + new Intl.DateTimeFormat("uk-UA").format(new Date(p.createdAt)))] : []),
    el("div", "price", money(p.price)),
    el(
      "div",
      p.inStock ? "stock" : "stock out",
      p.inStock ? "У наявності" : "Немає в наявності",
    ),
    buy(p),
  );
  card.append(photo, body);
  return card;
}
async function load() {
  const run = ++loadId;
  $("#catalog-message").textContent = "Завантажуємо каталог…";
  try {
    const data = await api(
      "/products?" +
        new URLSearchParams({
          q: $("#search").value,
          category: $("#category").value,
          sort: $("#sort").value,
          published: $("#published").value,
          inStock: $("#in-stock").checked ? "true" : "",
          page,
        }),
    );
    if (run !== loadId) return;
    const category = $("#category").value;
    $("#category").replaceChildren();
    const all = el("option", "", "Усі категорії");
    all.value = "";
    $("#category").append(all);
    for (const c of data.categories) {
      const o = el("option", "", c);
      o.value = c;
      $("#category").append(o);
    }
    if (category && !data.categories.includes(category)) {
      const o = el("option", "", category);
      o.value = category;
      $("#category").append(o);
    }
    $("#category").value = category;
    const categories = $("#category-list");
    categories.replaceChildren();
    for (const c of ["", ...data.categories]) {
      const tile = button(c || "Усі товари", () => {
        $("#category").value = c;
        page = 1;
        load();
      }, "catalog-category");
      tile.setAttribute("aria-pressed", String(c === category));
      categories.append(tile);
    }
    const root = $("#products");
    root.replaceChildren();
    for (const p of data.items) root.append(productCard(p));
    if (!data.items.length)
      root.append(
        el(
          "div",
          "empty",
          data.total
            ? "На цій сторінці немає товарів"
            : "Поки нічого не знайдено. Спробуйте іншу категорію або завітайте пізніше.",
        ),
      );
    $("#catalog-message").textContent = "";
    $("#result-count").textContent = "Товарів: " + data.total;
    $("#page-label").textContent =
      page + " / " + Math.max(1, Math.ceil(data.total / 24));
    $("#prev").disabled = page === 1;
    $("#next").disabled = page * 24 >= data.total;
  } catch (e) {
    if (run === loadId) $("#catalog-message").textContent = e.message;
  }
}
async function loadFeatured() {
  const featured = $("#featured-products");
  try {
    const data = await api("/products?page=1");
    featured.replaceChildren();
    if (data.items.length)
      for (const p of data.items.slice(0, 4)) featured.append(productCard(p));
    else featured.textContent = "Нові товари скоро з’являться.";
  } catch (e) {
    featured.textContent = e.message;
  }
}
document.querySelectorAll(".showcase-card").forEach((tile) => {
  tile.addEventListener("click", () => {
    const category = tile.dataset.category;
    if (![...$("#category").options].some((o) => o.value === category)) {
      const option = el("option", "", category);
      option.value = category;
      $("#category").append(option);
    }
    $("#category").value = category;
    $("#search").value = "";
    page = 1;
    load();
  });
});
$("#search").oninput = () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    page = 1;
    load();
  }, 300);
};
$("#category").onchange = () => {
  page = 1;
  load();
};
$("#sort").onchange = $("#published").onchange = $("#in-stock").onchange = () => {
  page = 1;
  load();
};
$("#prev").onclick = () => {
  page--;
  load();
};
$("#next").onclick = () => {
  page++;
  load();
};
load();
loadFeatured();
setupCheckout().catch((e) => {
  $("#checkout-open").disabled = true;
  $("#catalog-message").textContent =
    "Оформлення поки недоступне: " + e.message;
});


