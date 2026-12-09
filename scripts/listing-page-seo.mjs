// The generic property.html shell is only a loader and must stay out of search results.
// Individual /ads/<id>.html pages contain a real listing and must be indexable.
export function makeListingIndexable(template) {
  return String(template).replace(
    /^[\t ]*<meta\s+name=["']robots["']\s+content=["']noindex(?:,[^"']*)?["'][^>]*>[\t ]*(?:\r?\n)?/im,
    ""
  );
}
