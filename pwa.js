// ASYUT AQAR — app mode (PWA): offline shell + the «تطبيق أسيوط عقار» install bar.
// The bar sits beside the public-page brand and invites installation from the first visit,
// never inside the installed app. The visitor can use the install button whenever ready.
// Android / Chrome: «تثبيت» opens the browser's own install window.
// iPhone / Safari (no install window for websites): «تثبيت» opens a two-step guide.
// Any element with [data-install-app] (main menu or footer) opens the same install flow.
(() => {
  "use strict";
  if (window.__asyutPwa) return;
  window.__asyutPwa = true;
  const pwaScriptUrl = document.currentScript?.src || new URL("./pwa.js", location.href).href;
  const appAssetUrl = path => new URL(path, pwaScriptUrl).href;
  const ensureInstallStyles = () => {
    if (document.querySelector('link[data-asyut-install-style]')) return;
    const style = document.createElement("link");
    style.rel = "stylesheet";
    style.href = appAssetUrl("./assets/theme/install-app.css?v=20261222-sitewide-mobile-header-1");
    style.dataset.asyutInstallStyle = "true";
    document.head.appendChild(style);
  };
  const ensureManifest = () => {
    if (document.querySelector('link[rel="manifest"]')) return;
    const manifest = document.createElement("link");
    manifest.rel = "manifest";
    manifest.href = appAssetUrl("./manifest.json");
    document.head.appendChild(manifest);
  };
  const ensureInstallBanner = () => {
    let element = document.getElementById("installAppBanner");
    if (element || !document.body) return element;
    element = document.createElement("div");
    element.className = "install-app-banner";
    element.id = "installAppBanner";
    element.hidden = true;
    element.innerHTML = '<img class="install-app-icon" src="' + appAssetUrl("./assets/brand/icon-192.png") + '" alt="" width="44" height="44">'
      + '<span><strong>تطبيق أسيوط عقار</strong><small>تصفح العقارات والخدمات وافتح المنصة من شاشة موبايلك</small></span>'
      + '<button class="btn btn-gold" id="installAppBtn" type="button">تثبيت التطبيق</button>';
    document.body.prepend(element);
    return element;
  };
  ensureInstallStyles();
  ensureManifest();
  const banner = ensureInstallBanner();
  const mountInstallBannerBesideBrand = element => {
    const header = document.querySelector("header.topbar, header.info-topbar, header.app-install-topbar");
    const brand = header?.querySelector(".brand, .info-brand");
    if (!header || !brand || !element) return;

    let group = brand.parentElement;
    if (!group?.classList.contains("brand-install-group")) {
      group = document.createElement("div");
      group.className = "brand-install-group";
      brand.parentNode.insertBefore(group, brand);
      group.appendChild(brand);
    }
    if (element.parentElement !== group) group.appendChild(element);
  };
  // Keep the installation action in the header beside the logo on every public page.
  mountInstallBannerBesideBrand(banner);
  const installButton = banner?.querySelector("#installAppBtn") || document.getElementById("installAppBtn");
  if (installButton) {
    installButton.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M12 3v11m-4-4 4 4 4-4M5 17v3h14v-3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg><span>تثبيت التطبيق</span>';
    installButton.setAttribute("aria-label", "تثبيت تطبيق أسيوط عقار");
  }
  const VIEWS_KEY = "asyutPageViews";
  let installPrompt = null;
  const isStandalone = () =>
    window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const read = key => { try { return localStorage.getItem(key); } catch (_) { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch (_) {} };

  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    const registerServiceWorker = () => {
      const workerUrl = appAssetUrl("./sw.js");
      const workerScope = new URL("./", pwaScriptUrl).pathname;
      navigator.serviceWorker.register(workerUrl, { scope: workerScope })
        .catch(error => console.error("ASYUT AQAR: تعذر تفعيل وضع التطبيق:", error));
    };
    if (document.readyState === "complete") registerServiceWorker();
    else window.addEventListener("load", registerServiceWorker, { once: true });
  }

  const views = (Number(read(VIEWS_KEY)) || 0) + 1;
  write(VIEWS_KEY, String(views));
  const canShow = () => banner && !isStandalone() && views >= 1;
  const hide = () => { if (banner) banner.hidden = true; };
  const showBanner = () => { if (canShow()) banner.hidden = false; };

  const hideInstallEntries = () => {
    document.querySelectorAll("[data-install-app]").forEach(el => { (el.closest("li, p") || el).hidden = true; });
  };

  if (isStandalone()) {
    hide();
    hideInstallEntries();
  } else {
    // Show the site invitation on the first visit on every supported browser.
    // If the browser later supplies beforeinstallprompt, the same button uses its native prompt.
    showBanner();
  }

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    showBanner();
  });

  function guide() {
    let dialog = document.getElementById("installGuide");
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "installGuide";
      dialog.className = "install-guide";
      dialog.setAttribute("aria-labelledby", "installGuideTitle");
      const share = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 11v8a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
      const plus = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 8.5v7M8.5 12h7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
      dialog.innerHTML = isIOS
        ? `<div class="install-guide-head"><img src="${appAssetUrl("./assets/brand/icon-192.png")}" alt="" width="48" height="48"><div><h2 id="installGuideTitle">ثبّت تطبيق أسيوط عقار</h2><p>خطوتين من سفاري، وبعدها يفتح من شاشة موبايلك مباشرة.</p></div></div>
           <ol><li><span class="install-guide-ico">${share}</span><span>اضغط زر <b>المشاركة</b> أسفل الشاشة (أو أعلاها في الآيباد).</span></li>
               <li><span class="install-guide-ico">${plus}</span><span>اختر <b>«إضافة إلى الشاشة الرئيسية»</b> ثم <b>«إضافة»</b>.</span></li></ol>
           <button type="button" class="btn btn-gold" data-close-install-guide>تمام</button>`
        : `<div class="install-guide-head"><img src="${appAssetUrl("./assets/brand/icon-192.png")}" alt="" width="48" height="48"><div><h2 id="installGuideTitle">ثبّت تطبيق أسيوط عقار</h2><p>من قائمة المتصفح، وبعدها يفتح من شاشة موبايلك مباشرة.</p></div></div>
           <ol><li><span class="install-guide-ico">⋮</span><span>افتح <b>قائمة المتصفح</b> (النقاط الثلاث).</span></li>
               <li><span class="install-guide-ico">${plus}</span><span>اختر <b>«تثبيت التطبيق»</b> أو <b>«إضافة إلى الشاشة الرئيسية»</b>.</span></li></ol>
           <button type="button" class="btn btn-gold" data-close-install-guide>تمام</button>`;
      document.body.appendChild(dialog);
      dialog.addEventListener("click", event => {
        if (event.target === dialog || event.target.closest("[data-close-install-guide]")) dialog.close();
      });
    }
    if (typeof dialog.showModal === "function") dialog.showModal(); else dialog.setAttribute("open", "");
  }

  async function install() {
    if (installPrompt) {
      const promptEvent = installPrompt;
      installPrompt = null;
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice?.outcome === "accepted") hide();
        else showBanner();
      } catch (error) {
        showBanner();
        console.warn("ASYUT AQAR: تعذر فتح نافذة التثبيت:", error);
      }
      return;
    }
    guide();
  }

  installButton?.addEventListener("click", install);
  document.addEventListener("click", event => {
    const trigger = event.target.closest("[data-install-app]");
    if (!trigger) return;
    event.preventDefault();
    install();
  });


  window.addEventListener("appinstalled", () => {
    hide();
    hideInstallEntries();
    installPrompt = null;
  });
})();
