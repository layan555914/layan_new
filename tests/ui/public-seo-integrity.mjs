#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { makeListingIndexable, ensureListingDescription } from "../../scripts/listing-page-seo.mjs";

const read = path => readFile(new URL("../../" + path, import.meta.url), "utf8");
const [sitemap, robots, about, terms, genericProperty, propertyRuntime, directory, priceGuide, sitemapBuilder, vercelConfigText] = await Promise.all([
  read("sitemap.xml"),
  read("robots.txt"),
  read("about.html"),
  read("terms.html"),
  read("property.html"),
  read("property.js"),
  read("directory.html"),
  read("price-guide.html"),
  read("scripts/build-listing-pages.mjs"),
  read("vercel.json")
]);
const vercelConfig = JSON.parse(vercelConfigText);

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

const shortListingDescription = ensureListingDescription(
  "محل · بيع · أسيوط الجديدة · الرحاب · 950 م²",
  ""
);
assert.ok(shortListingDescription.length >= 45, "short listing specs must receive a useful fallback description");
assert.ok(!ensureListingDescription("محل   للبيع", "").includes("  "), "fallback must normalize repeated whitespace");
assert.ok(shortListingDescription.startsWith("محل · بيع · أسيوط الجديدة · الرحاب · 950 م²"), "fallback must preserve the supplied listing facts");
assert.ok(shortListingDescription.includes("شاهد تفاصيل الإعلان والصور المتاحة على أسيوط عقار"), "fallback must stay generic and must not invent property details");

const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
assert.ok(sitemapUrls.length > 0, "sitemap.xml must contain public URLs");
assert.equal(new Set(sitemapUrls).size, sitemapUrls.length, "sitemap.xml must not contain duplicate URLs");
assert.ok(!sitemapUrls.includes("https://www.asyutq.com/property.html"), "generic property.html shell must stay out of the sitemap");
assert.ok(sitemapUrls.includes("https://www.asyutq.com/about.html"), "About page must remain in the sitemap");
assert.ok(sitemapUrls.includes("https://www.asyutq.com/terms.html"), "Terms page must remain in the sitemap");
assert.ok(sitemapUrls.includes("https://www.asyutq.com/price-guide.html"), "Public price guide must remain in the sitemap");
assert.ok(sitemapBuilder.includes('["/price-guide.html", "monthly", "0.6"]'), "Listing-page builder must preserve the price guide in regenerated sitemaps");
assert.equal(canonical(directory), "https://www.asyutq.com/directory.html", "Directory page must declare the www canonical URL");
assert.equal(metaContent(directory, "property", "og:url"), "https://www.asyutq.com/directory.html", "Directory Open Graph URL must match its canonical URL");
assert.ok(metaContent(directory, "name", "description").length >= 60, "Directory page must keep a useful search description");
assert.equal(canonical(priceGuide), "https://www.asyutq.com/price-guide.html", "Price guide canonical URL must match its public URL");
assert.ok(metaContent(priceGuide, "name", "description").length >= 60, "Price guide must keep a useful search description");
assert.ok(robots.includes("Sitemap: https://www.asyutq.com/sitemap.xml"), "robots.txt must advertise the canonical sitemap");
const apexRedirect = (vercelConfig.redirects || []).find(rule =>
  rule.source === "/:path*" &&
  rule.destination === "https://www.asyutq.com/:path*" &&
  rule.permanent === true &&
  (rule.has || []).some(condition => condition.type === "host" && condition.value === "asyutq\\.com")
);
assert.ok(apexRedirect, "apex host redirect must match the exact asyutq.com hostname and preserve paths");

for (const item of [
  { html: about, path: "about.html", url: "https://www.asyutq.com/about.html", title: "عن أسيوط عقار" },
  { html: terms, path: "terms.html", url: "https://www.asyutq.com/terms.html", title: "شروط الاستخدام" }
]) {
  assert.equal(canonical(item.html), item.url, item.path + " canonical URL must match the public URL");
  assert.ok(metaContent(item.html, "name", "description").length >= 60, item.path + " must have a useful search description");
  assert.ok(item.html.includes("<title>" + item.title), item.path + " must have a descriptive title");
  assert.ok(item.html.includes("<main") && item.html.includes("<h1"), item.path + " must contain real visible page content");
  assert.ok(!item.html.includes("01007044265") && !item.html.includes("tel:+201007044265"), item.path + " must not expose the outdated contact number");
  assert.ok(!item.html.includes("الشراكات"), item.path + " must not describe the platform's optional promotion as partnerships");
}

assert.ok(about.includes("دون إنشاء حساب") && about.includes("رمز تحقق"), "About page must explain guest submissions and email-code account linking");
assert.ok(terms.includes("دون إنشاء حساب") && terms.includes("رمز تحقق"), "Terms must describe guest submissions and email-code verification");
assert.ok(!terms.includes("سرية كلمة المرور") && !terms.includes("تحتاج حسابًا مؤكدًا"), "Terms must not describe the retired password-required flow");

assert.equal(canonical(genericProperty), "https://www.asyutq.com/property.html", "generic detail shell must have a self-referencing canonical");
assert.ok(genericProperty.includes('name="robots" content="noindex,follow"'), "generic property shell must be excluded from search results");
const generatedListingTemplate = makeListingIndexable(genericProperty);
assert.ok(!generatedListingTemplate.includes('name="robots" content="noindex'), "generated listing pages must not inherit noindex from the generic detail shell");
assert.ok(propertyRuntime.includes("تصفح العقارات") && propertyRuntime.includes('href="./offers.html"'), "missing listing IDs must link to the actual published listings page");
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
  const indexableHtml = makeListingIndexable(html);
  assert.ok(!indexableHtml.includes('name="robots" content="noindex'), "listing-page generator must remove the generic noindex directive: " + url);
}

console.log("Public SEO integrity passed for " + adUrls.length + " indexed listings, About and Terms pages, and the generic detail shell.");
