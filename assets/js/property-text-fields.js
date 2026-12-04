/* Shared parsing for the three property fields that accept a number or Arabic description in one input. */
(() => {
  "use strict";

  const digitMap = {
    "٠":"0","١":"1","٢":"2","٣":"3","٤":"4","٥":"5","٦":"6","٧":"7","٨":"8","٩":"9",
    "۰":"0","۱":"1","۲":"2","۳":"3","۴":"4","۵":"5","۶":"6","۷":"7","۸":"8","۹":"9"
  };
  const normalize = value => String(value ?? "")
    .replace(/[٠-٩۰-۹]/g, digit => digitMap[digit])
    .replace(/٫/g, ".")
    .replace(/٬/g, ",")
    .trim();

  function numberFromToken(token) {
    let value = String(token || "").replace(/,/g, "");
    if (String(token || "").includes(",") && !String(token || "").includes(".")) {
      const parts = String(token).split(",");
      if (parts.length === 2 && parts[1].length > 0 && parts[1].length <= 2) {
        value = parts[0] + "." + parts[1];
      }
    }
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : null;
  }

  function parse(raw, kind) {
    const original = String(raw ?? "").trim();
    if (!original) return { number: null, details: null, hasDetails: false };

    const normalized = normalize(original);
    const matches = normalized.match(/\d+(?:[.,]\d+)*/g) || [];
    const multiplier = kind === "price" && /(ألف|الف|مليون|مليار|للمتر|للمتر المربع)/i.test(normalized);
    const negative = /(?:^|\D)-\s*\d/.test(normalized);
    if (matches.length !== 1 || multiplier || negative) {
      return { number: null, details: original.slice(0, 240), hasDetails: true };
    }

    const number = numberFromToken(matches[0]);
    if (number === null) return { number: null, details: original.slice(0, 240), hasDetails: true };

    // Existing details are shown beside the old numeric value as "220 — صافي".
    // Split that presentation back into the numeric value and its original details.
    const combined = normalized.match(/^\s*\d+(?:[.,]\d+)*\s*[—–-]\s*(.+)$/);
    let details;
    if (combined) {
      details = original.replace(/^\s*[^—–-]+\s*[—–-]\s*/, "").trim();
    } else {
      const remainder = normalized.replace(matches[0], "").replace(/[\s.,،؛:()\[\]{}]/g, "");
      details = remainder ? original : "";
    }

    return {
      number,
      details: details ? details.slice(0, 240) : null,
      hasDetails: Boolean(details)
    };
  }

  function compose(number, details) {
    const text = String(details ?? "").trim();
    if (number === null || number === undefined || number === "" || Number(number) <= 0) return text;
    if (!text) return String(number);
    const normalizedDetails = normalize(text);
    const expected = String(number);
    const escaped = expected.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\    const hasSameNumber = new RegExp("(^|\\D)" + expected.replace(/[.*+?^()|[\]\\$]/g, "\\$&") + "(?!\\d)").test(normalizedDetails);
");
    const hasSameNumber = new RegExp("(^|\\D)" + escaped + "(?!\\d)").test(normalizedDetails);
    return hasSameNumber ? text : String(number) + " — " + text;
  }

  function syncField(input) {
    if (!input || !input.dataset) return;
    const targetName = input.dataset.detailsTarget;
    if (!targetName) return;
    const form = input.form || input.closest("form");
    const target = form?.elements?.namedItem(targetName);
    if (!target) return;
    const parsed = parse(input.value, input.dataset.propertyTextField);
    target.value = parsed.details || "";
  }

  function syncForm(form) {
    if (!form) return;
    form.querySelectorAll("[data-property-text-field][data-details-target]").forEach(syncField);
  }

  function bind(form) {
    if (!form || form.dataset.propertyTextFieldsBound) return;
    form.dataset.propertyTextFieldsBound = "1";
    form.addEventListener("input", event => {
      if (event.target?.matches?.("[data-property-text-field][data-details-target]")) syncField(event.target);
    });
    form.addEventListener("submit", () => syncForm(form));
  }

  if (typeof window !== "undefined") window.ASYUT_PROPERTY_TEXT_FIELDS = { normalize, parse, compose, syncField, syncForm };
  if (typeof globalThis !== "undefined") globalThis.ASYUT_PROPERTY_TEXT_FIELDS = { normalize, parse, compose, syncField, syncForm };
  if (typeof document !== "undefined") {
    const bindForms = () => document.querySelectorAll("form").forEach(bind);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bindForms, { once: true });
    else bindForms();
  }
})();
