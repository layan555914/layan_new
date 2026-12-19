import fs from "node:fs";
import path from "node:path";

const errors = [];
const ignoredDirs = new Set([".git", "node_modules", ".vercel"]);
const ignoredPages = new Set([
  "404.html",
  "admin.html",
  "directory-admin.html",
  "company-project-requests-admin.html",
  "project-units-admin.html",
  "email-unsubscribe.html",
  "reset-password.html",
  "golden-ratio/index.html"
]);

function walk(directory) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!ignoredDirs.has(entry.name)) files.push(...walk(path.join(directory, entry.name)));
    } else if (entry.isFile()) {
      files.push(path.join(directory, entry.name).replaceAll(path.sep, "/"));
    }
  }
  return files;
}

const htmlFiles = walk(".").filter(file =>
  file.endsWith(".html") &&
  !file.startsWith("supabase/email-templates/") &&
  !ignoredPages.has(file)
);

for (const file of htmlFiles) {
  const source = fs.readFileSync(file, "utf8");
  const configAt = source.search(/<script\b[^>]*src=["'][^"']*config\.js(?:[?#][^"']*)?["']/i);
  const trackingAt = source.search(/<script\b[^>]*src=["'][^"']*tracking\.js(?:[?#][^"']*)?["']/i);
  if (trackingAt < 0) errors.push(file + " is missing tracking.js");
  else if (configAt < 0 || configAt > trackingAt) errors.push(file + " must load config.js before tracking.js");
}

const tracking = fs.readFileSync("tracking.js", "utf8");
const admin = fs.readFileSync("admin-console.js", "utf8");
const migration = fs.readFileSync(
  "supabase/migrations/20261219134500_complete_visitor_activity_pagination_and_cairo_days.sql",
  "utf8"
);

if (!tracking.includes('send("page_view")') || !tracking.includes('send("listing_view"')) {
  errors.push("Tracking must continue recording page and listing views");
}
if (!admin.includes('rpc("layan_admin_activity_page"') ||
    !admin.includes("p_before_created_at") ||
    !admin.includes("p_before_id") ||
    !admin.includes("fetchAllActivity")) {
  errors.push("Admin activity history must use stable cursor pagination");
}
if (!admin.includes('?.value ?? "all"') || !admin.includes('data-activity-more')) {
  errors.push("All activity must be the default filter and older event rows must be browseable");
}
if (!migration.includes("CREATE INDEX IF NOT EXISTS layan_activity_events_created_id_idx") ||
    !migration.includes("CREATE OR REPLACE FUNCTION public.layan_admin_activity_page") ||
    !migration.includes("ORDER BY e.created_at DESC, e.id DESC") ||
    !migration.includes("(e.created_at, e.id) < (p_before_created_at, p_before_id)")) {
  errors.push("The activity migration must preserve stable keyset pagination");
}
if (!migration.includes("(created_at AT TIME ZONE 'Africa/Cairo')::date")) {
  errors.push("Daily analytics must use Cairo calendar dates");
}
if (migration.includes("DROP FUNCTION public.layan_admin_activity")) {
  errors.push("The legacy activity RPC must remain available during rollout");
}

if (errors.length) {
  console.error("Visitor analytics contract failed:");
  for (const error of errors) console.error(" - " + error);
  process.exit(1);
}
console.log("Visitor analytics contract passed: public-page tracking, config order, cursor pagination and Cairo daily grouping.");
