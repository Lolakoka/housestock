import { $, el, button, api, money, show, copy, toast } from "./ui.js";
import { getCart, total, clearCart, verifyCart } from "./cart.js";
import { setupDelivery, delivery } from "./delivery.js";
let settings, requestKey, requestBody;
export async function setupCheckout() {
  settings = await api("/settings");
  setupDelivery(settings.regions);
  $("#cod-hint").textContent =
    "Для відправлення післяплатою потрібна страхувальна передоплата " +
    money(settings.codPrepayment) +
    " на ФОП через ПриватБанк (на випадок, якщо посилку не заберуть). Решта суми сплачується під час отримання на пошті. Якщо вартість товарів не перевищує передоплату, сплачується повна вартість.";
  $("#checkout-open").onclick = async () => {
    if (!(await verifyCart())) return;
    $("#cart-modal").close();
    $("#checkout-error").textContent = "";
    updateAmounts();
    show("#checkout-modal");
  };
  $("#checkout-form").addEventListener("change", updateAmounts);
  $("#checkout-form").onsubmit = async (e) => {
    e.preventDefault();
    const submit = e.submitter;
    try {
      const f = e.currentTarget;
      const body = {
        items: getCart().map(({ productId, qty }) => ({ productId, qty })),
        customer: {
          name: f.elements.name.value,
          phone: f.elements.phone.value,
        },
        delivery: delivery(),
        paymentMethod: f.elements.payment.value,
      };
      const serialized = JSON.stringify(body);
      if (serialized !== requestBody) {
        requestBody = serialized;
        requestKey = crypto.randomUUID();
      }
      submit.disabled = true;
      submit.textContent = "Створюємо замовлення…";
      $("#checkout-error").textContent = "";
      const result = await api("/orders", {
        method: "POST",
        body: { ...body, requestKey },
      });
      try {
        sessionStorage.setItem("hs-payment", JSON.stringify(result));
      } catch {}
      clearCart();
      $("#checkout-modal").close();
      renderPayment(result);
      requestBody = null;
    } catch (error) {
      $("#checkout-error").textContent = error.message;
    } finally {
      submit.disabled = false;
      submit.textContent = "Створити замовлення та перейти до оплати";
    }
  };
  try {
    const previous = JSON.parse(sessionStorage.getItem("hs-payment"));
    if (previous?.number) {
      const b = button("Реквізити останнього замовлення", () =>
        renderPayment(previous),
      );
      document.querySelector("footer").append(b);
    }
  } catch {}
}
function updateAmounts() {
  const sum = total();
  const now =
    $("#checkout-form").elements.payment.value === "full"
      ? sum
      : Math.min(sum, settings.codPrepayment);
  $("#checkout-amounts").textContent =
    "Зараз: " +
    money(now) +
    " · На пошті: " +
    money(Math.round((sum - now) * 100) / 100);
}
function renderPayment(order) {
  const root = $("#payment-content");
  root.replaceChildren();
  root.append(
    el("p", "eyebrow", "ОЧІКУЄ ОПЛАТИ"),
    el("div", "payment-number", "#" + order.number),
    button("Скопіювати номер замовлення", () => copy(order.number)),
    el(
      "p",
      "notice",
      "Укажіть " + order.number + " у коментарі до платежу в Приват24.",
    ),
    el("p", "muted", "До сплати зараз"),
    el("div", "payment-sum", money(order.prepaymentAmount)),
    el(
      "p",
      "",
      order.paymentMethod === "full"
        ? "Повна оплата замовлення."
        : "Передоплата для відправлення післяплатою.",
    ),
    el("p", "", "Залишок під час отримання: " + money(order.codAmount)),
  );
  const d = order.paymentDetails;
  const card = el("div", "payment-card");
  card.append(
    el("p", "eyebrow", "ПЕРЕКАЗ НА ФОП · ПРИВАТБАНК"),
    el("div", "card-number", d.cardNumber.replace(/(.{4})/g, "$1 ").trim()),
    el("p", "", d.recipient),
    button("Скопіювати реквізит переказу", () => copy(d.cardNumber)),
  );
  root.append(
    card,
    el("h3", "", "Надішліть квитанцію"),
    el("p", "", d.phone),
    button("Скопіювати телефон", () => copy(d.phone)),
    el(
      "p",
      "notice",
      "Надішліть знімок квитанції про оплату на цей номер телефону, зазначивши номер вашого замовлення.",
    ),
  );
  if (
    d.hint &&
    d.hint !==
      "Надішліть знімок квитанції про оплату на цей номер телефону, зазначивши номер вашого замовлення."
  )
    root.append(el("p", "muted", d.hint));
  const links = el("div", "contact-links");
  if (d.telegram) {
    const a = el("a", "", "Telegram");
    a.href = "https://t.me/" + encodeURIComponent(d.telegram);
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    links.append(a);
  }
  if (d.viber) {
    const a = el("a", "", "Viber");
    a.href = "viber://chat?number=" + encodeURIComponent(d.viber);
    links.append(a);
  }
  root.append(
    links,
    el(
      "p",
      "muted",
      "Продавець підтверджує оплату після перевірки надходження коштів.",
    ),
  );
  show("#payment-modal");
}

