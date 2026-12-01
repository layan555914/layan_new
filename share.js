(() => {
  "use strict";

  const cleanShareUrl = value => {
    const url = new URL(String(value || window.location.href), window.location.href);
    for (const key of Array.from(url.searchParams.keys())) {
      if (/^utm_/i.test(key)) url.searchParams.delete(key);
    }
    return url.href;
  };

  const facebookShare = (title, value) => {
    const url = cleanShareUrl(value);
    const quote = String(title || "إعلان على أسيوط عقار").trim() + " عبر منصة أسيوط عقار";
    const target = new URL("https://www.facebook.com/sharer/sharer.php");
    target.searchParams.set("u", url);
    target.searchParams.set("quote", quote);
    window.open(target.href, "_blank", "noopener,noreferrer");
  };

  // Shared by property details and dynamically rendered listing cards.
  window.AsyutFacebookShare = facebookShare;

  const getTitle = element => {
    const heading = element?.querySelector("h1, h2, h3");
    return (heading?.textContent || document.title || "إعلان على أسيوط عقار").trim();
  };

  function addItemShares(root = document) {
    const selectors = [".offer-card", ".listing-card"];
    const cards = [];
    if (root.matches?.(selectors.join(","))) cards.push(root);
    cards.push(...root.querySelectorAll(selectors.join(",")));
    cards.forEach(card => {
      if (card.querySelector(":scope > .asyut-item-share")) return;
      const link = card.querySelector('a[href*="property.html"], a[href*="/ads/"], a[data-share-url]');
      const url = card.dataset.shareUrl || link?.dataset.shareUrl || link?.href;
      if (!url) return;

      const button = document.createElement("button");
      button.type = "button";
      button.className = "asyut-item-share";
      button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M13.5 21v-8h2.7l.4-3.1h-3.1v-2c0-.9.3-1.5 1.6-1.5h1.7V3.6c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.1H7.3V13h2.8v8h3.4z"/></svg><span>مشاركة على فيسبوك</span>';
      button.setAttribute("aria-label", "مشاركة " + getTitle(card) + " على فيسبوك");
      button.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        facebookShare(getTitle(card), url);
      });
      card.appendChild(button);
    });
  }

  function installStyles() {
    if (document.getElementById("asyutShareStyles")) return;
    const style = document.createElement("style");
    style.id = "asyutShareStyles";
    style.textContent = `
      .asyut-item-share{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:42px;padding:9px 14px;border:1px solid #1877F2;border-radius:10px;background:#fff;color:#1769d2;font:700 13px Tahoma,Arial,sans-serif;cursor:pointer;touch-action:manipulation}
      .asyut-item-share svg{width:17px;height:17px;flex:none}
      .asyut-item-share:hover{background:#eef5ff}
      .asyut-item-share:focus-visible{outline:3px solid #9cc5ff;outline-offset:2px}
      .offer-card,.listing-card{position:relative}
      @media(max-width:600px){.asyut-item-share{width:calc(100% - 24px);margin:8px 12px 12px}}
    `;
    document.head.appendChild(style);
  }

  function init() {
    installStyles();
    addItemShares();
    const observer = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1) continue;
          addItemShares(node);
        }
      }
    });
    observer.observe(document.body, {childList:true,subtree:true});
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, {once:true});
  else init();
})();