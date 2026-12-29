// ASYUT AQAR public content ordering. Safe metadata only; source rows remain protected by their own RLS.
(() => {
  "use strict";

  const cfg = window.LAYAN_CONFIG || {};
  const base = String(cfg.SUPABASE_URL || "").replace(/\/$/, "");
  const key = cfg.SUPABASE_PUBLISHABLE_KEY || "";
  const TYPE_FIELD = Object.freeze({
    property_offer: "property_offer_id",
    marketplace_listing: "marketplace_listing_id",
    company_profile: "company_profile_id",
    directory_entity: "directory_entity_id",
    directory_project: "directory_project_id",
    directory_area: "directory_area_id",
    directory_opportunity: "directory_opportunity_id"
  });
  const FIELD_TYPE = Object.freeze(Object.fromEntries(
    Object.entries(TYPE_FIELD).map(([type, field]) => [field, type])
  ));
  const SELECT = [
    "placement_key", "property_offer_id", "marketplace_listing_id", "company_profile_id",
    "directory_entity_id", "directory_project_id", "directory_area_id",
    "directory_opportunity_id", "sort_order", "is_active", "starts_at", "ends_at",
    "is_highlighted", "highlight_until"
  ].join(",");
  const cache = new Map();
  const cacheValues = new Map();

  function isCurrent(row, now = Date.now()) {
    if (row?.is_active !== true) return false;
    const start = row.starts_at ? Date.parse(row.starts_at) : NaN;
    const end = row.ends_at ? Date.parse(row.ends_at) : NaN;
    const highlightEnd = row.highlight_until ? Date.parse(row.highlight_until) : NaN;
    const highlightExpired = row.is_highlighted === true &&
      Number.isFinite(highlightEnd) && highlightEnd <= now;
    return (!Number.isFinite(start) || start <= now) &&
      (!Number.isFinite(end) || end > now) &&
      !highlightExpired;
  }

  // A placement controls ordering/highlighting only while its schedule is active.
  // Disabled, future and expired placements must never hide the underlying listing.
  function activePlacement(row) {
    return isCurrent(row) ? row : null;
  }

  async function load(placementKey, force = false) {
    const slot = String(placementKey || "").trim();
    if (!slot || !base || !key) return null;
    if (!force && cache.has(slot)) return cache.get(slot);

    const request = (async () => {
      const query = "content_placements?select=" + encodeURIComponent(SELECT) +
        "&placement_key=eq." + encodeURIComponent(slot) +
        "&order=sort_order.asc,property_offer_id.asc,marketplace_listing_id.asc,company_profile_id.asc,directory_entity_id.asc,directory_project_id.asc,directory_area_id.asc,directory_opportunity_id.asc";
      const response = await fetch(base + "/rest/v1/" + query, {
        headers: { apikey: key, Authorization: "Bearer " + key, Accept: "application/json" }
      });
      if (!response.ok) {
        const body = await response.text().catch(() => "");
        // Old previews that have not applied this migration keep their existing order/featured logic.
        if (response.status === 404 || /PGRST205|content_placements.*not found|does not exist/i.test(body)) return null;
        throw new Error("تعذر تحميل ترتيب المحتوى (" + response.status + ").");
      }
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error("استجابة ترتيب المحتوى غير صالحة.");
      cacheValues.set(slot, rows);
      return rows;
    })();

    cache.set(slot, request);
    try {
      return await request;
    } catch (error) {
      cache.delete(slot);
      cacheValues.delete(slot);
      throw error;
    }
  }

  function placementIdentity(row) {
    for (const [field, type] of Object.entries(FIELD_TYPE)) {
      if (row?.[field] !== null && row?.[field] !== undefined) {
        return type + ":" + String(row[field]);
      }
    }
    return "";
  }

  function identity(type, id) {
    return String(type || "") + ":" + String(id ?? "");
  }

  function decorate(item, placement, placementKey) {
    if (!placement) return item;
    const highlightEnd = placement.highlight_until ? Date.parse(placement.highlight_until) : NaN;
    const highlighted = isCurrent(placement) && placement.is_highlighted === true &&
      (!Number.isFinite(highlightEnd) || highlightEnd > Date.now());
    const next = { ...item, is_featured: highlighted };
    next.featured_until = highlighted ? (placement.highlight_until || null) : null;
    if (placementKey && placementKey.startsWith("featured_")) next.is_featured = true;
    return next;
  }

  async function sortRows(placementKey, contentType, rows, getId = row => row?.id) {
    if (!Array.isArray(rows) || rows.length === 0) return Array.isArray(rows) ? rows : [];
    const placements = await load(placementKey);
    if (!placements) return rows;
    const map = new Map(placements.map(row => [placementIdentity(row), row]));
    const placementPositions = new Map(placements.map((row, index) => [placementIdentity(row), index]));
    const original = new Map(rows.map((row, index) => [String(getId(row)), index]));
    return rows.map(row => {
      const itemIdentity = identity(contentType, getId(row));
      const storedPlacement = map.get(itemIdentity);
      const placement = activePlacement(storedPlacement);
      return {
        row: decorate(row, storedPlacement, placementKey),
        placement,
        placementIndex: placement ? placementPositions.get(itemIdentity) ?? Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER,
        index: original.get(String(getId(row))) ?? 0
      };
    }).sort((a, b) => {
        if (a.placement && b.placement) return Number(a.placement.sort_order) - Number(b.placement.sort_order) || a.placementIndex - b.placementIndex || a.index - b.index;
        if (a.placement) return -1;
        if (b.placement) return 1;
        return a.index - b.index;
      }).map((entry, index) => ({ ...entry.row, __content_placement_rank: index }));
  }

  async function sortMixed(placementKey, rows, getType, getId = row => row?.id) {
    if (!Array.isArray(rows) || rows.length === 0) return Array.isArray(rows) ? rows : [];
    const placements = await load(placementKey);
    if (!placements) return rows;
    const map = new Map(placements.map(row => [placementIdentity(row), row]));
    const placementPositions = new Map(placements.map((row, index) => [placementIdentity(row), index]));
    return rows.map((row, index) => {
      const type = getType(row);
      const itemIdentity = identity(type, getId(row));
      const storedPlacement = map.get(itemIdentity);
      const placement = activePlacement(storedPlacement);
      return {
        row: decorate(row, storedPlacement, placementKey),
        placement,
        placementIndex: placement ? placementPositions.get(itemIdentity) ?? Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER,
        index
      };
    }).sort((a, b) => {
        if (a.placement && b.placement) return Number(a.placement.sort_order) - Number(b.placement.sort_order) || a.placementIndex - b.placementIndex || a.index - b.index;
        if (a.placement) return -1;
        if (b.placement) return 1;
        return a.index - b.index;
      }).map((entry, index) => ({ ...entry.row, __content_placement_rank: index }));
  }

  function sortMixedCached(placementKey, rows, getType, getId = row => row?.id) {
    if (!Array.isArray(rows) || rows.length === 0) return Array.isArray(rows) ? rows : [];
    const placements = cacheValues.get(String(placementKey || "").trim());
    if (!Array.isArray(placements)) return rows;
    const map = new Map(placements.map(row => [placementIdentity(row), row]));
    const placementPositions = new Map(placements.map((row, index) => [placementIdentity(row), index]));
    return rows.map((row, index) => {
      const itemIdentity = identity(getType(row), getId(row));
      const storedPlacement = map.get(itemIdentity);
      const placement = activePlacement(storedPlacement);
      return {
        row: decorate(row, storedPlacement, placementKey),
        placement,
        placementIndex: placement ? placementPositions.get(itemIdentity) ?? Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER,
        index
      };
    }).sort((a, b) => {
        if (a.placement && b.placement) return Number(a.placement.sort_order) - Number(b.placement.sort_order) || a.placementIndex - b.placementIndex || a.index - b.index;
        if (a.placement) return -1;
        if (b.placement) return 1;
        return a.index - b.index;
      }).map((entry, index) => ({ ...entry.row, __content_placement_rank: index }));
  }

  async function featuredRows(placementKey, contentType, rows, getId = row => row?.id) {
    if (!Array.isArray(rows)) return [];
    const placements = await load(placementKey);
    if (!placements) return rows.filter(row => row.is_featured === true &&
      (!row.featured_until || Date.parse(row.featured_until) > Date.now()));
    const map = new Map(placements.map(row => [placementIdentity(row), row]));
    const placementPositions = new Map(placements.map((row, index) => [placementIdentity(row), index]));
    return rows.map((row, index) => {
      const itemIdentity = identity(contentType, getId(row));
      const placement = map.get(itemIdentity);
      return { row, placement, placementIndex: placementPositions.get(itemIdentity) ?? Number.MAX_SAFE_INTEGER, index };
    }).filter(entry => entry.placement && isCurrent(entry.placement))
      .sort((a, b) => Number(a.placement.sort_order) - Number(b.placement.sort_order) || a.placementIndex - b.placementIndex || a.index - b.index)
      .map(entry => decorate(entry.row, entry.placement, placementKey));
  }

  window.AsyutContentPlacements = Object.freeze({
    load,
    sortRows,
    sortMixed,
    sortMixedCached,
    featuredRows,
    clear: () => { cache.clear(); cacheValues.clear(); }
  });
})();
