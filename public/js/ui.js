export const $ = (s, root = document) => root.querySelector(s);
export function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
export const money = (n) =>
  new Intl.NumberFormat("uk-UA", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(n) + " ₴";
export function button(text, fn, cls = "") {
  const b = el("button", cls, text);
  b.type = "button";
  b.addEventListener("click", fn);
  return b;
}
export function toast(text) {
  const n = $("#toast");
  n.textContent = text;
  n.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (n.hidden = true), 4000);
}
export async function api(url, options = {}) {
  const response = await fetch("/api" + url, {
    credentials: "same-origin",
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || "Помилка запиту");
    error.status = response.status;
    throw error;
  }
  return data;
}
export const available = (p) => p.inStock && (p.stockQuantity ?? 99) > 0;
export function quantity(value, onChange, max = 99) {
  const root = el("div", "quantity");
  const out = el("output", "", value);
  const minus = button("−", () => set(value - 1));
  minus.setAttribute("aria-label", "Зменшити кількість");
  const plus = button("+", () => set(value + 1));
  plus.setAttribute("aria-label", "Збільшити кількість");
  function set(n) {
    value = Math.min(max, Math.max(1, n));
    out.textContent = value;
    minus.disabled = value === 1;
    plus.disabled = value === max;
    onChange(value);
  }
  root.append(minus, out, plus);
  set(value);
  return root;
}
export function show(id) {
  const d = $(id);
  if (!d.open) d.showModal();
}
export function setupDialogs() {
  document
    .querySelectorAll("[data-close]")
    .forEach((b) =>
      b.addEventListener("click", () => b.closest("dialog").close()),
    );
  document.querySelectorAll("dialog").forEach((d) =>
    d.addEventListener("click", (e) => {
      if (e.target === d) {
        const r = d.getBoundingClientRect();
        if (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        )
          d.close();
      }
    }),
  );
}
export async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Скопійовано");
  } catch {
    toast("Виділіть і скопіюйте текст вручну");
  }
}
export function image(src, alt) {
  const i = el("img");
  if (/^data:image\/(jpeg|webp);base64,/.test(src || "")) i.src = src;
  i.alt = alt;
  i.loading = "lazy";
  return i;
}
