#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const read = path => readFile(new URL("../../" + path, import.meta.url), "utf8");
const [sitemap, robots, about, terms, genericProperty, propertyRuntime] = await Promise.all([
  read("sitemap.xml"),
  read("robots.txt"),
  read("about.html"),
  read("terms.html"),
  read("property.html"),
  read("property.js")
]);

function meta(html, attr, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = html.match(new RegExp('<meta\\b(?=[^>]*\\b' + attr + '=["\\']' + escaped + '["\\'])(?=[^>]*\\bcontent=["\\']([^"\\']*)["\\'])[^>]*>', "i"));
  return match?.[1] || "";
}

function canonical(html) {
  return html.match(/<link\\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["'][^>]*>/i)?.[1] || "";
}

const sitemapUrls = [...sitemap.matchAll(/<loc>(https:\\/\\/www\\.asyutq\\.com[^<]+)<\\/loc>/g)].map(match => match[1]);
assert.ok(sitemapUrls.length > 0, "sitemap.xml must contain public URLs");
assert.equal(new Set(sitemapUrls).size, sitemapUrls.length, "sitemap.xml must not contain duplicate URLs");
assert.ok(!sitemapUrls.includes("https://www.asyutq.com/property.html"), "generic property.html shell must never be indexed from sitemap");
assert.ok(sitemapUrls.includes("https://www.asyutq.com/about.html"), "About page must remain in sitemap");
assert.ok(sitemapUrls.includes("https://www.asyutq.com/terms.html"), "Terms page must remain in sitemap");
assert.ok(/Sitemap:\\s+https:\\/\\/www\\.asyutq\\.com\\/sitemap\\.xml/i.test(robots), "robots.txt must advertise the canonical sitemap");

for (const [path, expectedCanonical, expectedTitle] of [
  ["about.html", "https://www.asyutq.com/about.html", "عن أسيوط عقار"],
  ["terms.html", "https://www.asyutq.com/terms.html", "شروط الاستخدام"]
]) {
  const html = path === "about.html" ? about : terms;
  assert.equal(canonical(html), expectedCanonical, path + " must have one canonical URL matching its public URL");
  assert.ok(meta(html, "name", "description").length >= 60, path + " must have a useful search description");
  assert.ok(html.includes("<title>" + expectedTitle), path + " must have a descriptive title");
  assert.ok(/<main[\\s>]/i.test(html) && /<h1[\\s>]/i.test(html), path + " must contain a real main heading, not an empty shell");
}

assert.equal(canonical(genericProperty), "https://www.asyutq.com/property.html", "generic property shell must declare its own canonical before exclusion");
assert.ok(/<meta\\s+name=["']robots["']\\s+content=["']noindex,follow["']/i.test(genericProperty), "generic property shell must be excluded from search results");
assert.ok(/property\\.html/.test(sitemap) && !sitemapUrls.includes("https://www.asyutq.com/property.html"), "generic property shell may exist but must stay out of the sitemap");
assert.ok(propertyRuntime.includes("noindex") === false, "runtime property detail logic must not blanket-disable indexing of real listing pages");
assert.ok(propertyRuntime.includes("تصفح العقارات"), "missing listing IDs must lead users to the real listings page");

const adUrls = sitemapUrls.filter(url => /^https:\\/\\/www\\.asyutq\\.com\\/ads\\/([1-9][0-9]*)\\.html$/.test(url));
assert.ok(adUrls.length > 0, "sitemap must include individual property listing pages");
const listedIds = new Set(adUrls.map(url => url.match(/\\/ads\\/([0-9]+)\\.html$/)[1]));
const adFiles = (await readdir(new URL("../../ads/", import.meta.url))).filter(name => /^[1-9][0-9]*\\.html$/.test(name));
const availableIds = new Set(adFiles.map(name => name.slice(0, -5)));
for (const url of adUrls) {
  const id = url.match(/\\/ads\\/([0-9]+)\\.html$/)[1];
  assert.ok(availableIds.has(id), "sitemap property URL has no static page: " + url);
  const html = await read("ads/" + id + ".html");
  assert.equal(canonical(html), url, "listing canonical must match its exact ID URL: " + url);
  assert.ok(meta(html, "name", "description").length >= 45, "listing must have a useful description: " + url);
  assert.ok(meta(html, "property", "og:title").trim(), "listing must have an Open Graph title: " + url);
  assert.ok(meta(html, "property", "og:description").length >= 45, "listing must have an Open Graph description: " + url);
  assert.match(meta(html, "property", "og:image"), /^https:\\/\\//, "listing must provide an absolute HTTPS preview image: " + url);
  assert.ok(/<h1[^>]*>[^<\\s][\\s\\S]*?<\\/h1>/i.test(html), "listing must have a visible non-empty title: " + url);
  assert.ok(/property-static-preview/.test(html) && /property-listing-code/.test(html), "listing must include server-rendered fallback content and its listing code: " + url);
  assert.ok(new RegExp('window\\.ASYUT_PROPERTY_ID\\s*=\\s*["\\']' + id + '["\\']').test(html), "listing runtime ID must match its static URL: " + url);
  assert.ok(!/<meta\\s+name=["']robots["']\\s+content=["'][^"']*noindex/i.test(html), "a real listing must not be excluded from indexing: " + url);
}
for (const id of listedIds) assert.ok(availableIds.has(id), "listed ad ID must have a matching static listing page");

console.log("Public SEO integrity passed: info canonicals/descriptions, generic detail noindex, sitemap uniqueness, and every indexed listing has a matching static page with title, code and share image.");
