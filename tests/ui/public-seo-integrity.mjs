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

function metaContent(html, attribute, value) {
  const tags = html.split("<meta").slice(1).map(part => part.split(">")[0]);
  const tag = tags.find(part =>
    part.includes(attribute + '="' + value + '"') ||
    part.includes(attribute + "='" + value + "'")
  );
  const content = tag?.split('content="')[1]?.split('"')[0];
  return content || "";
}

function canonical(html) {
  const tags = html.split("<link").slice(1).map(part => part.split(">")[0]);
  const tag = tags.find(part => part.includes('rel="canonical"') || part.includes("rel='canonical'"));
  return tag?.split('href="')[1]?.split('"')[0] || tag?.split("href='")[1]?.split("'")[0] || "";
}

const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
assert.ok(sitemapUrls.length > 0, "sitemap.xml must contain public URLs");
assert.equal(new Set(sitemapUrls).size, sitemapUrls.length, "sitemap.xml must not contain duplicate URLs");
assert.ok(!sitemapUrls.includes("https://www.asyutq.com/property.html"), "generic property.html shell must stay out of the sitemap");
assert.ok(sitemapUrls.includes("https://www.asyutq.com/about.html"), "About page must remain in the sitemap");
assert.ok(sitemapUrls.includes("https://www.asyutq.com/terms.html"), "Terms page must remain in the sitemap");
assert.ok(robots.includes("Sitemap: https://www.asyutq.com/sitemap.xml"), "robots.txt must advertise the canonical sitemap");

for (const item of [
  { html: about, path: "about.html", url: "https://www.asyutq.com/about.html", title: "عن أسيوط عقار" },
  { html: terms, path: "terms.html", url: "https://www.asyutq.com/terms.html", title: "شروط الاستخدام" }
]) {
  assert.equal(canonical(item.html), item.url, item.path + " canonical URL must match the public URL");
  assert.ok(metaContent(item.html, "name", "description").length >= 60, item.path + " must have a useful search description");
  assert.ok(item.html.includes("<title>" + item.title), item.path + " must have a descriptive title");
  assert.ok(item.html.includes("<main") && item.html.includes("<h1"), item.path + " must contain real visible page content");
}

assert.equal(canonical(genericProperty), "https://www.asyutq.com/property.html", "generic detail shell must have a self-referencing canonical");
assert.ok(genericProperty.includes('name="robots" content="noindex,follow"'), "generic property shell must be excluded from search results");
assert.ok(propertyRuntime.includes("تصفح العقارات"), "missing listing IDs must lead to the actual listings page");
assert.ok(!propertyRuntime.includes("noindex"), "real listing runtime must not disable indexing globally");

const adUrls = sitemapUrls.filter(url => url.startsWith("https://www.asyutq.com/ads/") && url.endsWith(".html"));
assert.ok(adUrls.length > 0, "sitemap must include individual property listing pages");
const adFiles = (await readdir(new URL("../../ads/", import.meta.url))).filter(name => /^[1-9][0-9]*\.html$/.test(name));
const availableIds = new Set(adFiles.map(name => name.slice(0, -5)));

for (const url of adUrls) {
  const id = url.slice(url.lastIndexOf("/") + 1, -5);
  assert.ok(availableIds.has(id), "sitemap property URL has no static page: " + url);
  const html = await read("ads/" + id + ".html");
  assert.equal(canonical(html), url, "listing canonical must match its ID URL: " + url);
  assert.ok(metaContent(html, "name", "description").length >= 45, "listing search description is missing or too short: " + url);
  assert.ok(metaContent(html, "property", "og:title"), "listing Open Graph title is missing: " + url);
  assert.ok(metaContent(html, "property", "og:description").length >= 45, "listing Open Graph description is missing or too short: " + url);
  assert.ok(metaContent(html, "property", "og:image").startsWith("https://"), "listing must have an absolute HTTPS share image: " + url);
  assert.ok(html.includes("<h1") && html.includes("</h1>"), "listing must have a visible title: " + url);
  assert.ok(html.includes("property-static-preview") && html.includes("property-listing-code"), "listing must have server-rendered fallback content and its code: " + url);
  assert.ok(html.includes('window.ASYUT_PROPERTY_ID = "' + id + '";'), "listing runtime ID must match its URL: " + url);
  assert.ok(!html.includes('name="robots" content="noindex'), "real listing must not be excluded from indexing: " + url);
}

console.log("Public SEO integrity passed for " + adUrls.length + " indexed listings, About and Terms pages, and the generic detail shell.");
