if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("reveal-visible");
        observer.unobserve(entry.target);
      }
    },
    { threshold: 0.08 },
  );

  document
    .querySelectorAll(
      ".hero-copy, .home-categories h2, .showcase-card, .home-promo .promo-copy, .info-strip > div, #catalog .section-title, #catalog .filters, #catalog .catalog-workspace",
    )
    .forEach((element) => observer.observe(element));
}
