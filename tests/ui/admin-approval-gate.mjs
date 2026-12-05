#!/usr/bin/env node
/**
 * Browser-wrapper regression tests for admin-approval.js.
 * Runs with mocked fetch only; no network, credentials, or hosted Supabase access.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../../admin-approval.js", import.meta.url), "utf8");
const base = "https://supabase.test";

const consoleSource = await readFile(new URL("../../admin-console.js", import.meta.url), "utf8");
assert.ok(source.includes("layan_admin_crm_archive_lead") && source.includes("directory_admin_mutate_with_audit") && source.includes("layan_admin_review_edit") && source.includes("allowedResources") && source.includes("allowedMethods") && source.includes("directory_entities"),
  "Approved writes must be restricted to explicit table and all existing owner-review RPC allowlists.");
assert.ok(source.includes('redirect: "error"'),
  "Approved REST writes must reject redirects.");
assert.ok(consoleSource.includes('rpc("layan_admin_claim_change"'),
  "The owner must reserve a change request before performing its side effect.");
assert.ok(consoleSource.includes("p_execution_token: claim.execution_token"),
  "The completion RPC must prove possession of the exact execution token.");
assert.ok(consoleSource.includes('if (!details?.open)'),
  "The owner must open and review the complete change details before approval.");
assert.ok(consoleSource.includes('executing: "محجوز'),
  "Requests stranded during a network interruption must remain visible for manual reconciliation.");

async function scenario({ role = "owner", roleStatus = 200, roleThrows = false } = {}) {
  const calls = [];
  const elements = new Map();
  const document = {
    getElementById(id) { return elements.get(id) || null; },
    createElement() {
      return {
        id: "",
        hidden: false,
        style: {},
        setAttribute() {},
        textContent: "",
      };
    },
    body: {
      appendChild(element) { elements.set(element.id, element); },
    },
  };
  const nativeFetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (String(url).endsWith("/rest/v1/rpc/layan_admin_whoami")) {
      if (roleThrows) throw new Error("mock role lookup network error");
      return new Response(roleStatus === 200 ? JSON.stringify(role) : "role lookup unavailable", {
        status: roleStatus,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (String(url).endsWith("/rest/v1/rpc/layan_admin_request_change")) {
      return new Response('"pending"', {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response('{"ok":true}', {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  const window = {
    __asyutApprovalGate: false,
    LAYAN_CONFIG: { SUPABASE_URL: base, SUPABASE_PUBLISHABLE_KEY: "public-key" },
    fetch: nativeFetch,
    dispatchEvent() {},
  };
  class MockCustomEvent {
    constructor(type, init = {}) { this.type = type; this.detail = init.detail; }
  }
  vm.runInNewContext(source, {
    window,
    document,
    Headers,
    Response,
    CustomEvent: MockCustomEvent,
    clearTimeout() {},
    setTimeout() { return 1; },
  }, { filename: "admin-approval.js" });

  const result = await window.fetch(base + "/rest/v1/rpc/layan_admin_crm_save_lead", {
    method: "POST",
    headers: { Authorization: "Bearer test-session", "Content-Type": "application/json" },
    body: JSON.stringify({ p_name: "CRM wrapper test" }),
  });
  let companyListResult = null;
  let companyLinkResult = null;
  if (roleStatus === 200 && !roleThrows) {
    companyListResult = await window.fetch(base + "/rest/v1/rpc/layan_admin_companies_for_sponsored_ads", {
      method: "POST",
      headers: { Authorization: "Bearer test-session", "Content-Type": "application/json" },
      body: "{}",
    });
    companyLinkResult = await window.fetch(base + "/rest/v1/rpc/layan_admin_set_supplier_ad_company_link", {
      method: "POST",
      headers: { Authorization: "Bearer test-session", "Content-Type": "application/json" },
      body: JSON.stringify({
        p_supplier_ad_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        p_company_profile_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        p_directory_entity_id: null,
      }),
    });
  }
  return { result, body: await result.json(), companyListResult, companyLinkResult, calls };
}

const unavailable = await scenario({ roleStatus: 503 });
assert.equal(unavailable.result.status, 503, "Role lookup HTTP failures must stop the attempted write.");
assert.equal(unavailable.body.code, "ROLE_CHECK_FAILED");
assert.equal(unavailable.calls.length, 1, "No write or approval request may be sent after role lookup fails.");

const networkFailure = await scenario({ roleThrows: true });
assert.equal(networkFailure.result.status, 503, "Role lookup network failures must stop the attempted write.");
assert.equal(networkFailure.body.code, "ROLE_CHECK_FAILED");
assert.equal(networkFailure.calls.length, 1, "No write or approval request may be sent after role lookup throws.");

const addedAdmin = await scenario({ role: "admin" });
assert.equal(addedAdmin.result.status, 409, "An added administrator's change must become an approval request.");
assert.equal(addedAdmin.body.code, "PENDING_APPROVAL");
assert.equal(addedAdmin.calls.length, 4);
assert.ok(addedAdmin.calls[1].url.endsWith("/rest/v1/rpc/layan_admin_request_change"));
const queued = JSON.parse(addedAdmin.calls[1].init.body);
assert.equal(queued.p_payload.path, "/rest/v1/rpc/layan_admin_crm_save_lead");
assert.equal(addedAdmin.companyListResult.status, 200,
  "The admin-only sponsored-company lookup must bypass the generic write gate and enforce its own server-side admin check.");
assert.equal(addedAdmin.companyLinkResult.status, 200,
  "The sponsored-ad company-link RPC must pass through because it queues owner approval itself.");
assert.equal(addedAdmin.calls.length, 4,
  "Both company RPCs must reach their own database handlers without generic approval wrapping.");
assert.ok(addedAdmin.calls[2].url.endsWith("/rest/v1/rpc/layan_admin_companies_for_sponsored_ads"),
  "The admin-only company lookup RPC must be called directly.");
assert.ok(addedAdmin.calls[3].url.endsWith("/rest/v1/rpc/layan_admin_set_supplier_ad_company_link"),
  "The owner-approval-aware company-link RPC must be called directly.");

const owner = await scenario({ role: "owner" });
assert.equal(owner.result.status, 200, "An owner should continue to perform the write directly.");
assert.equal(owner.calls.length, 4);
assert.ok(owner.calls[1].url.endsWith("/rest/v1/rpc/layan_admin_crm_save_lead"));
assert.ok(owner.calls[2].url.endsWith("/rest/v1/rpc/layan_admin_companies_for_sponsored_ads"));
assert.ok(owner.calls[3].url.endsWith("/rest/v1/rpc/layan_admin_set_supplier_ad_company_link"));
assert.equal(owner.companyListResult.status, 200);
assert.equal(owner.companyLinkResult.status, 200);

console.log("PASS: admin approval wrapper fails closed on HTTP/network role lookup errors; added-admin writes are queued; owner writes remain direct.");
