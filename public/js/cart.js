import { $, el, button, quantity, money, toast, show, api, available } from "./ui.js";
let cart = [];
let checking = false;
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
  if (!available(p)) return toast("Товару немає в наявності");
  const max = Math.min(99, p.stockQuantity ?? 99);
  const item = cart.find((x) => x.productId === p._id);
  if (item) {
    if (item.qty >= max) return toast("У кошику вже вся доступна кількість");
    item.qty = Math.min(max, item.qty + qty);
    item.stockQuantity = max;
  }
  else {
    if (cart.length >= 50) return toast("Не більше 50 різних товарів");
    cart.push({ productId: p._id, name: p.name, price: p.price, qty: Math.min(max, qty), stockQuantity: max, inStock: true });
  }
  if (item) item.inStock = true;
  save();
  toast("Товар додано до кошика");
}
export function clearCart() {
  cart = [];
  save();
}
export async function verifyCart() {
  if (!cart.length) return false;
  checking = true;
  renderCart();
  try {
    const products = await Promise.all(cart.map(async (item) => {
      try { return await api("/products/" + item.productId); }
      catch (error) {
        if (error.status === 404) return null;
        throw error;
      }
    }));
    let reduced = false;
    cart.forEach((item, i) => {
      item.inStock = !!products[i] && available(products[i]);
      if (products[i]) {
        item.name = products[i].name;
        item.price = products[i].price;
        item.stockQuantity = Math.min(99, products[i].stockQuantity ?? 99);
        if (item.inStock && item.qty > item.stockQuantity) {
          item.qty = item.stockQuantity;
          reduced = true;
        }
      }
    });
    save();
    if (reduced) toast("Кількість у кошику зменшено до доступного залишку");
    return cart.every((item) => item.inStock);
  } catch {
    toast("Не вдалося перевірити наявність товарів. Спробуйте ще раз.");
    return false;
  } finally {
    checking = false;
    renderCart();
  }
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
    const icon = el("div", "cart-item-symbol");
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = '<svg viewBox="0 0 32 32"><path d="M3.5 14.5 16 4l12.5 10.5V28h-25Z"/><path d="M10.5 28V18h11v10M10.5 23h11"/></svg>';
    const body = el("div");
    body.append(el("h3", "", item.name));
    if (item.inStock === false) body.append(el("p", "stock out", "Немає в наявності — видаліть товар із кошика"));
    const actions = el("div", "cart-actions");
    const lineTotal = el("span", "price", money(item.price * item.qty));
    actions.append(
      quantity(item.qty, (n) => {
        item.qty = n;
        lineTotal.textContent = money(item.price * item.qty);
        $("#cart-total").textContent = money(total());
      }, Math.max(1, item.stockQuantity ?? 99)),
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
  $("#checkout-open").disabled = checking || !cart.length || cart.some((item) => item.inStock === false);
}
export function setupCart() {
  renderCart();
  $("#cart-open").addEventListener("click", async () => {
    renderCart();
    show("#cart-modal");
    await verifyCart();
  });
}

