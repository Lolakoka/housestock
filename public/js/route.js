if (location.pathname === "/catalog" || new URLSearchParams(location.search).get("category")) {
  document.documentElement.classList.add("category-route");
}

