if ("IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const textSelector = ".hero-copy h1, .hero-copy p, .home-categories h2, .showcase-card > span:last-child, .promo-copy h2, .promo-copy p, .info-strip h3, .info-strip p, #catalog .section-title h2, #catalog .section-title .eyebrow, #catalog .filters label, #catalog .catalog-sidebar h3, #catalog .stock-filter";
  const productTextSelector = ".card-body .category, .card-body h3, .card-body .price, .card-body .stock";
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("reveal-visible");
        observer.unobserve(entry.target);
      }
    },
    { threshold: 0.2, rootMargin: "0px 0px -5% 0px" },
  );

  document.querySelectorAll(textSelector).forEach((element) => observer.observe(element));
  const products = document.querySelector("#products");
  new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE)
          node.querySelectorAll(productTextSelector).forEach((element) => observer.observe(element));
      }
    }
  }).observe(products, { childList: true });
}

