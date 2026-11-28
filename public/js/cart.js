import { $, el, button, quantity, money, toast, image, show } from "./ui.js";
let cart = [];
try {
  cart = JSON.parse(localStorage.getItem("hs-cart") || "[]")
    .filter(
      (x) =>
        x &&
        /^[a-f0-9]{24}$/i.test(x.productId) &&
        Number.isInteger(x.qty) &&
        x.qty >= 1 &&
        x.qty <= 99 &&
        Number.isFinite(x.price),
    )
    .slice(0, 50);
} catch {}
export const getCart = () => cart;
export const total = () =>
  cart.reduce((s, x) => s + Math.round(x.price * 100) * x.qty, 0) / 100;
function save() {
  try {
    localStorage.setItem("hs-cart", JSON.stringify(cart));
  } catch {
    toast("Браузер не зберіг кошик. Не закривайте сторінку.");
  }
  renderCart();
}
export function add(p, qty) {
  const item = cart.find((x) => x.productId === p._id);
  if (item) item.qty = Math.min(99, item.qty + qty);
  else {
    if (cart.length >= 50) return toast("Не більше 50 різних товарів");
    cart.push({ productId: p._id, name: p.name, price: p.price, qty });
  }
  save();
  toast("Товар додано до кошика");
}
export function clearCart() {
  cart = [];
  save();
}
export function renderCart() {
  $("#cart-count").textContent = cart.reduce((s, x) => s + x.qty, 0);
  const root = $("#cart-items");
  root.replaceChildren();
  if (!cart.length)
    root.append(
      el("p", "empty", "Кошик поки порожній. Знайдіть щось для своєї оселі."),
    );
  for (const item of cart) {
    const row = el("div", "cart-line");
    const icon = el("div", "muted", "HS");
    const body = el("div");
    body.append(el("h3", "", item.name));
    const actions = el("div", "cart-actions");
    const lineTotal = el("span", "price", money(item.price * item.qty));
    actions.append(
      quantity(item.qty, (n) => {
        item.qty = n;
        lineTotal.textContent = money(item.price * item.qty);
        $("#cart-total").textContent = money(total());
      }),
      button("Видалити", () => {
        cart = cart.filter((x) => x !== item);
        save();
      }),
    );
    actions.addEventListener("click", () => {
      try {
        localStorage.setItem("hs-cart", JSON.stringify(cart));
      } catch {}
      $("#cart-count").textContent = cart.reduce((s, x) => s + x.qty, 0);
    });
    body.append(actions);
    row.append(icon, body, lineTotal);
    root.append(row);
  }
  $("#cart-total").textContent = money(total());
  $("#checkout-open").disabled = !cart.length;
}
export function setupCart() {
  renderCart();
  $("#cart-open").addEventListener("click", () => {
    renderCart();
    show("#cart-modal");
  });
}

