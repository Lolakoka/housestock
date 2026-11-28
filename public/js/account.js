import { $, el, api, money, show, toast } from "./ui.js";
let currentUser = null,
  registration = false,
  page = 1,
  busy = false,
  orderRun = 0;
function mode(register) {
  registration = register;
  $("#account-name-label").hidden = !register;
  $("#account-name").disabled = !register;
  $("#account-name").required = register;
  $("#account-confirm-label").hidden = !register;
  $("#account-confirm").disabled = !register;
  $("#account-confirm").required = register;
  $("#account-password").minLength = register ? 10 : 1;
  $("#account-password").autocomplete = register
    ? "new-password"
    : "current-password";
  $("#account-password-hint").hidden = !register;
  $("#account-submit").textContent = register
    ? "Створити обліковий запис"
    : "Увійти";
  $("#account-login-tab").classList.toggle("gold", !register);
  $("#account-register-tab").classList.toggle("gold", register);
  $("#account-login-tab").setAttribute("aria-pressed", String(!register));
  $("#account-register-tab").setAttribute("aria-pressed", String(register));
  $("#account-error").textContent = "";
}
function renderUser(user) {
  currentUser = user;
  $("#account-auth").hidden = Boolean(user);
  $("#account-profile").hidden = !user;
  $("#account-open").textContent = user ? "Мій кабінет" : "Увійти";
  $("#account-title").textContent = user
    ? "Особистий кабінет"
    : "Вхід та реєстрація";
  if (user) {
    $("#account-user-name").textContent = user.name;
    $("#account-user-email").textContent = user.email;
  } else {
    $("#account-orders").replaceChildren();
    $("#account-user-name").textContent = "";
    $("#account-user-email").textContent = "";
  }
}
async function loadOrders() {
  const run = ++orderRun;
  const root = $("#account-orders");
  root.replaceChildren(el("p", "muted", "Завантажуємо замовлення…"));
  try {
    const data = await api("/account/orders?page=" + page);
    if (run !== orderRun || !currentUser) return;
    root.replaceChildren();
    const labels = {
      pending: "Очікує оплати",
      paid: "Передоплату отримано / Оплачено",
      shipped: "Відправлено",
      cancelled: "Скасовано",
    };
    for (const o of data.items) {
      const card = el("article", "customer-order");
      const head = el("div", "customer-order-heading");
      head.append(
        el("strong", "", "#" + o.number),
        el("span", "muted", labels[o.status] || o.status),
      );
      card.append(
        head,
        el("p", "muted", new Date(o.createdAt).toLocaleDateString("uk-UA")),
      );
      const list = el("ul");
      for (const i of o.items)
        list.append(el("li", "", i.name + " × " + i.qty));
      card.append(
        list,
        el("strong", "", money(o.totalAmount)),
        el(
          "p",
          "muted",
          "На картку: " +
            money(o.prepaymentAmount) +
            " · При отриманні: " +
            money(o.codAmount),
        ),
      );
      root.append(card);
    }
    if (!data.items.length)
      root.append(el("p", "empty", "Ваші майбутні покупки з’являться тут."));
    $("#account-orders-page").textContent =
      page + " / " + Math.max(1, Math.ceil(data.total / 20));
    $("#account-orders-prev").disabled = page === 1;
    $("#account-orders-next").disabled = page * 20 >= data.total;
  } catch (e) {
    if (run === orderRun) root.replaceChildren(el("p", "error", e.message));
  }
}
$("#account-open").onclick = async () => {
  show("#account-modal");
  try {
    renderUser(await api("/account/me"));
    if (currentUser) {
      page = 1;
      await loadOrders();
    }
  } catch (e) {
    renderUser(null);
    $("#account-error").textContent = e.message;
  }
};
$("#account-login-tab").onclick = () => {
  if (!busy) mode(false);
};
$("#account-register-tab").onclick = () => {
  if (!busy) mode(true);
};
$("#account-form").onsubmit = async (e) => {
  e.preventDefault();
  if (busy) return;
  try {
    if (
      registration &&
      $("#account-password").value !== $("#account-confirm").value
    )
      throw new Error("Паролі не збігаються");
    busy = true;
    $("#account-submit").disabled = true;
    $("#account-error").textContent = "";
    const body = {
      email: $("#account-email").value,
      password: $("#account-password").value,
    };
    if (registration) body.name = $("#account-name").value;
    const user = await api(
      "/account/" + (registration ? "register" : "login"),
      { method: "POST", body },
    );
    renderUser(user);
    e.target.reset();
    toast(registration ? "Обліковий запис створено" : "Ви увійшли до кабінету");
    page = 1;
    await loadOrders();
  } catch (e) {
    $("#account-error").textContent = e.message;
  } finally {
    busy = false;
    $("#account-submit").disabled = false;
  }
};
$("#account-logout").onclick = async () => {
  const b = $("#account-logout");
  b.disabled = true;
  try {
    await api("/account/logout", { method: "POST", body: {} });
    ++orderRun;
    renderUser(null);
    mode(false);
    toast("Ви вийшли з облікового запису");
  } catch (e) {
    toast(e.message);
  } finally {
    b.disabled = false;
  }
};
$("#account-orders-prev").onclick = () => {
  page--;
  loadOrders();
};
$("#account-orders-next").onclick = () => {
  page++;
  loadOrders();
};
mode(false);
api("/account/me")
  .then(renderUser)
  .catch(() => renderUser(null));

