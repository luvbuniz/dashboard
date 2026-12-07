import test from "node:test";
import assert from "node:assert/strict";
import { classifyLead, sortNew, headcount } from "./call-layout.js";

const L = { shelved: { "1203-01": "holding co; operating subs (Accelsius etc.) not debtors; big-firm 363 sale" }, dnc: { lead_ids: ["1207-E01"], companies: {} }, phones: {} };
const ctx = { layout: L, done: {}, today: "2026-12-07" };

test("Mercor-only lead is shelved", () => {
  assert.equal(classifyLead({ id: "a", company: "X", fit: "Mercor", phone: "5551234567", employees: "200" }, ctx).section, "shelved");
});
test("micro1 lead never called is new", () => {
  assert.equal(classifyLead({ id: "b", company: "Y", fit: "micro1", phone: "5551234567", employees: "200 (WARN)" }, ctx).section, "new");
});
test("bike shop shelved as small operation", () => {
  const x = classifyLead({ id: "1116-L31", company: "Roswell Bicycles, Inc.", fit: "neither", phone: "7706424057", why: "Retail (bicycle shop)." }, ctx);
  assert.equal(x.section, "shelved");
  assert.match(x.reason, /small operation \(bike shop\)/);
});
test("manual shelf (Innventure)", () => {
  const x = classifyLead({ id: "1203-01", company: "Innventure", fit: "Both", phone: "5551234567" }, ctx);
  assert.equal(x.section, "shelved");
  assert.match(x.reason, /holding co/);
});
test("do-not-contact hidden", () => {
  assert.equal(classifyLead({ id: "1207-E01", company: "DS Restaurant Associates", fit: "micro1", phone: "5551234567" }, ctx).section, "hidden");
});
test("no phone -> email only", () => {
  assert.equal(classifyLead({ id: "c", company: "Z", fit: "Both", employees: "60" }, ctx).section, "emailonly");
});
test("new sorted by verified headcount desc, unverified last", () => {
  const list = [{ id: "1", employees: "unknown" }, { id: "2", employees: "50 (WARN)" }, { id: "3", employees: "300 (10-K)" }];
  const info = (c) => ({ hc: headcount(c), direct: false });
  assert.deepEqual(sortNew(list, info).map((c) => c.id), ["3", "2", "1"]);
});
