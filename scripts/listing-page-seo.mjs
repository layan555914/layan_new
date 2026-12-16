// The generic property.html shell is only a loader and must stay out of search results.
// Individual /ads/<id>.html pages contain a real listing and must be indexable.
export function makeListingIndexable(template) {
  return String(template).replace(
    /^[\t ]*<meta\s+name=["']robots["']\s+content=["']noindex(?:,[^"']*)?["'][^>]*>[\t ]*(?:\r?\n)?/im,
    ""
  );
}


/**
 * Keeps listing snippets useful for search and link previews when an advertiser
 * has not supplied a description. The fallback is generic and adds no property
 * specifications beyond the structured facts already in the page.
 */
export function ensureListingDescription(specs, rawDescription) {
  const base = (String(specs ?? "") + ". " + String(rawDescription ?? ""))
    .replace(/\\s+/g, " ")
    .trim()
    .slice(0, 155);
  if (base.length >= 45) return base;
  const prefix = base || "إعلان عقاري";
  const separator = prefix.endsWith(".") ? "" : ".";
  return `${prefix}${separator} شاهد تفاصيل الإعلان والصور المتاحة على أسيوط عقار.`.slice(0, 155);
}
