/* ASYUT AQAR — shared icons for legacy headers and phone navigation. */
(() => {
  "use strict";
  if (window.__asyutSitewideIcons) return;
  window.__asyutSitewideIcons = true;

  const ICONS = {
    home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    property: '<path d="M3 21V8l9-5 9 5v13M7 21v-7h10v7M8 9h.01M12 9h.01M16 9h.01"/>',
    services: '<path d="M14 6a5 5 0 0 0-6.7 6.7L3 17l4 4 4.3-4.3A5 5 0 0 0 18 10l-3 3-3-1-1-3z"/>',
    companies: '<path d="M3 21h18M5 21V5h14v16M9 8h2m2 0h2M9 12h2m2 0h2M10 21v-4h4v4"/>',
    featured: '<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    directory: '<path d="M4 21V5l8-3 8 3v16M8 21v-5h8v5M8 8h.01M12 8h.01M16 8h.01M8 12h.01M12 12h.01M16 12h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
    favorites: '<path d="m12 20-1.4-1.3C5.5 14 2 10.8 2 7a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 3.8-3.5 7-8.6 11.7z"/>',
    requests: '<path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"/>',
    add: '<path d="M12 5v14M5 12h14"/>'
  };

  function iconNode(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "site-nav-icon");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.innerHTML = ICONS[name] || ICONS.info;
    return svg;
  }

  function iconForLink(link) {
    const href = (link.getAttribute("href") || "").toLowerCase();
    const label = ((link.getAttribute("aria-label") || "") + " " + link.textContent).toLowerCase();
    if (/^#|javascript:/.test(href)) return null;
    if (/my-listings|favorites/.test(href) || /المفضلة|إعلاناتي/.test(label)) return "favorites";
    if (/offers|property|ads\/|areas\//.test(href) || /العقارات/.test(label)) return "property";
    if (/marketplace/.test(href) || /سوق الخدمات|الخدمات/.test(label)) return "services";
    if (/companies|company/.test(href) || /الشركات/.test(label)) return "companies";
    if (/featured|payment/.test(href) || /المميزة|الترويج/.test(label)) return "featured";
    if (/directory|project/.test(href) || /الدليل/.test(label)) return "directory";
    if (/buyer-requests|service-requests|requests/.test(href) || /الطلبات|اطلب/.test(label)) return "requests";
    if (/about|know-more|guide|terms|privacy/.test(href) || /عن أسيوط|اعرف أكثر|دليل المعلن|الشروط|الخصوصية/.test(label)) return "info";
    if (/^\.?\/?$|index\.html/.test(href) || /الرئيسية/.test(label)) return "home";
    return null;
  }

  function decorateHeaderNav() {
    const navs = document.querySelectorAll(
      "header.topbar nav, header.info-topbar nav, header nav[aria-label='القائمة الرئيسية'], header nav[aria-label='التنقل الرئيسي']"
    );
    navs.forEach(nav => {
      nav.querySelectorAll(":scope > a").forEach(link => {
        if (link.querySelector(".site-nav-icon")) return;
        const key = iconForLink(link);
        if (!key) return;
        const label = link.textContent.trim();
        const text = document.createElement("span");
        text.className = "site-nav-label";
        text.textContent = label;
        link.replaceChildren(iconNode(key), text);
      });
    });
  }

  function decorateMobileNav() {
    document.querySelectorAll("nav.mobile-nav").forEach(nav => {
      nav.querySelectorAll("a, button").forEach(control => {
        const holder = control.querySelector("span");
        const text = ((control.getAttribute("aria-label") || "") + " " + control.textContent).toLowerCase();
        const key = control.matches("button") || /أضف|إضافة/.test(text) ? "add" : iconForLink(control);
        if (!key) return;
        const target = holder || document.createElement("span");
        if (target.querySelector("svg.site-nav-icon")) return;
        target.replaceChildren(iconNode(key));
        if (!holder) control.insertBefore(target, control.querySelector("small"));
      });
    });
  }

  function loadStyles() {
    if (document.querySelector('link[data-asyut-icons="global"]')) return;
    const script = Array.from(document.scripts).find(item => item.src.includes("sitewide-icons.js"));
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = (script ? new URL("sitewide-icons.css", script.src).href : "/assets/theme/sitewide-icons.css") + "?v=20261220-icons-unified-1";
    css.dataset.asyutIcons = "global";
    document.head.appendChild(css);
  }

  function decorate() {
    loadStyles();
    decorateHeaderNav();
    decorateMobileNav();
  }

  decorate();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", decorate, { once: true });
})();
