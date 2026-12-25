(() => {
  "use strict";

  const cleanShareUrl = (value) => {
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
  window.AsyutFacebookShare = facebookShare;

  const getTitle = (element) => {
    const heading = element?.querySelector("h1, h2, h3, .company-directory-card h3");
    return (heading?.textContent || document.title || "أسيوط عقار").trim();
  };

  async function share(title, url) {
    const cleanUrl = cleanShareUrl(url);
    const data = { title: title + " | أسيوط عقار", text: title + " عبر منصة أسيوط عقار", url: cleanUrl };
    if (navigator.share) {
      try {
        await navigator.share(data);
        return;
      } catch (error) {
        if (error?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(cleanUrl);
      announce("تم نسخ الرابط النظيف للمشاركة.");
    } catch (_) {
      window.prompt("انسخ الرابط للمشاركة:", cleanUrl);
    }
  }

  function announce(message) {
    let status = document.getElementById("asyutShareStatus");
    if (!status) {
      status = document.createElement("div");
      status.id = "asyutShareStatus";
      status.setAttribute("role", "status");
      status.setAttribute("aria-live", "polite");
      document.body.appendChild(status);
    }
    status.textContent = message;
    status.hidden = false;
    window.clearTimeout(announce.timer);
    announce.timer = window.setTimeout(() => { status.hidden = true; }, 2600);
  }

  function addPageShare() {
    if (document.getElementById("asyutPageShare") || document.body.dataset.shareDisabled === "true") return;
    const button = document.createElement("button");
    button.id = "asyutPageShare";
    button.type = "button";
    button.className = "asyut-share-button";
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"></path></svg>';
    button.setAttribute("aria-label", "مشاركة هذه الصفحة");
    button.title = "مشاركة الصفحة";
    button.addEventListener("click", () => share(getTitle(document.querySelector("main") || document.body), window.location.href));
    document.body.appendChild(button);
  }

  function addItemShares(root = document) {
    const selectors = [
      ".company-directory-card",
      ".offer-card",
      ".directory-card",
      ".marketplace-listing-card",
      ".listing-card"
    ];
    const cards = [];
    if (root.matches?.(selectors.join(","))) cards.push(root);
    cards.push(...root.querySelectorAll(selectors.join(",")));

    cards.forEach(card => {
      if (card.querySelector(":scope > .asyut-item-share")) return;
      const link = card.querySelector('a[href*="property.html"], a[href*="/ads/"], a[href*="company.html"], a[data-share-url]');
      const isPropertyCard = card.matches(".offer-card") && /^\d{1,19}$/.test(String(card.dataset.listingId || ""));
      const propertyShareUrl = isPropertyCard
        ? new URL("./ads/" + encodeURIComponent(card.dataset.listingId) + ".html", document.baseURI).href
        : "";
      const url = propertyShareUrl || card.dataset.shareUrl || link?.dataset.shareUrl || link?.href;
      if (!url) return;

      const isPropertyShare = isPropertyCard || /(?:property\.html|\/ads\/)/i.test(url);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "asyut-item-share" + (isPropertyShare ? " asyut-facebook-share" : "");
      if (isPropertyShare) {
        button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M13.5 21v-8h2.7l.4-3.1h-3.1v-2c0-.9.3-1.5 1.6-1.5h1.7V3.6c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.1H7.3V13h2.8v8h3.4z"/></svg><span>مشاركة على فيسبوك</span>';
        button.setAttribute("aria-label", "مشاركة " + getTitle(card) + " على فيسبوك");
        button.title = "مشاركة الإعلان على فيسبوك";
        button.addEventListener("click", event => {
          event.preventDefault();
          event.stopPropagation();
          facebookShare(getTitle(card), url);
        });
      } else {
        if (card.matches(".directory-card")) {
          button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"></path></svg>';
        } else {
          button.textContent = "مشاركة";
        }
        button.setAttribute("aria-label", "مشاركة " + getTitle(card));
        button.addEventListener("click", () => share(getTitle(card), url));
      }
      card.appendChild(button);
    });
  }

  function installStyles() {
    if (document.getElementById("asyutShareStyles")) return;
    const style = document.createElement("style");
    style.id = "asyutShareStyles";
    style.textContent = `
      .asyut-share-button,.asyut-item-share{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:44px;padding:9px 15px;border:1px solid #C8963E;border-radius:10px;background:#102746;color:#fff;font:700 14px Tahoma,Arial,sans-serif;cursor:pointer;touch-action:manipulation}
      .asyut-share-button{position:fixed;z-index:40;left:12px;bottom:12px;display:grid;place-items:center;width:40px;height:40px;min-width:40px;min-height:40px;padding:0;border:1px solid #D8B77D;border-radius:50%;background:#fff;color:#8A5A2B;box-shadow:0 3px 12px rgba(43,33,27,.16)}
      .asyut-share-button svg{display:block;width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
      .asyut-item-share{margin:10px 12px 12px}
      .asyut-item-share.asyut-facebook-share{border-color:#1877F2;background:#fff;color:#1769d2}
      .asyut-item-share.asyut-facebook-share svg{width:17px;height:17px;flex:none}
      .asyut-item-share.asyut-facebook-share:hover{background:#eef5ff}
      .property-mobile-contact.has-three-actions{grid-template-columns:repeat(3,minmax(0,1fr))}
      .property-mobile-contact.has-three-actions .property-action{padding:8px 4px;font-size:11px}
      .property-mobile-contact .property-action-facebook{border-color:#1877F2;background:#fff;color:#1769d2}
      .property-mobile-contact .property-action-facebook:hover{background:#eef5ff}
      .asyut-category-share-wrap{display:grid;grid-template-rows:1fr auto;gap:6px;min-width:0}
      .asyut-category-share-wrap>.category-tile{width:100%;height:100%}
      .asyut-category-share{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:7px 12px;border:1px solid #C8963E;border-radius:9px;background:#fff;color:#102746;font:700 13px Tahoma,Arial,sans-serif;cursor:pointer;touch-action:manipulation}
      .company-directory-card,.offer-card,.directory-card,.marketplace-listing-card,.listing-card{position:relative}
      #asyutShareStatus{position:fixed;z-index:100;right:50%;bottom:72px;transform:translateX(50%);max-width:calc(100% - 24px);padding:10px 16px;border-radius:9px;background:#102746;color:#fff;font:14px Tahoma,Arial,sans-serif;box-shadow:0 5px 18px #10274635}
      #asyutShareStatus[hidden]{display:none}
      @media(max-width:600px){.asyut-share-button{left:10px;bottom:10px;width:38px;height:38px;min-width:38px;min-height:38px}.asyut-item-share{width:calc(100% - 24px);margin:8px 12px 12px}}
      /* Listing Facebook share: show the actual blue Facebook mark, not the generic share glyph. */
      body .asyut-item-share.asyut-facebook-share {
        display: grid !important;
        place-items: center !important;
        width: 38px !important;
        height: 38px !important;
        min-height: 38px !important;
        padding: 0 !important;
        border: 1px solid #D9E6F8 !important;
        border-radius: 50% !important;
        background: #FFFFFF !important;
        color: #1877F2 !important;
        box-shadow: 0 4px 14px rgba(43, 33, 27, .14) !important;
      }
      body .asyut-item-share.asyut-facebook-share::before { display: none !important; }
      body .asyut-item-share.asyut-facebook-share svg {
        display: block !important;
        width: 19px !important;
        height: 19px !important;
        color: #1877F2 !important;
        flex: none !important;
      }
      body .asyut-item-share.asyut-facebook-share span { display: none !important; }
      body .asyut-item-share.asyut-facebook-share:hover { background: #EEF5FF !important; }
    `;
    document.head.appendChild(style);
  }

  function addCategoryShares(root = document) {
    const tiles = [];
    if (root.matches?.(".category-grid .category-tile[data-market-category]")) tiles.push(root);
    tiles.push(...root.querySelectorAll(".category-grid .category-tile[data-market-category]"));
    tiles.forEach((tile) => {
      if (tile.parentElement?.classList.contains("asyut-category-share-wrap")) return;
      const category = tile.dataset.marketCategory;
      if (!category) return;
      const wrapper = document.createElement("div");
      wrapper.className = "asyut-category-share-wrap";
      tile.parentNode.insertBefore(wrapper, tile);
      wrapper.appendChild(tile);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "asyut-category-share";
      button.textContent = "مشاركة القسم";
      button.setAttribute("aria-label", "مشاركة قسم " + category);
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const url = new URL(window.location.href);
        url.searchParams.set("category", category);
        url.hash = "";
        share(category, url.href);
      });
      wrapper.appendChild(button);
    });
  }

  function init() {
    installStyles();
    addPageShare();
    addItemShares();
    addCategoryShares();
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1) continue;
          const root = node.matches?.("article") ? node.parentElement || document : node;
          addItemShares(root);
          addCategoryShares(root);
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
