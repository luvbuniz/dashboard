import test from "node:test";
import assert from "node:assert/strict";
import { bucketOf, contactInfo, leadGroup, addedTs, filedTs, sortCalls, tzRank, tzGroupLabel, etDay } from "./lead-views.js";

const NOW = Date.parse("2026-12-04T11:30:00Z"); // 6:30 AM ET Fri Dec 4
const lead = (extra) => ({ id: "1111-E01", name: "Ada", company: "Example Co", chapter: "Ch 7", ...extra });
const tick = (id, kind, iso) => ({ ["call:" + id + ":" + kind]: iso });

test("fresh lead with only a cold email is not contacted (default)", () => {
  const c = lead({ email_status: { state: "emailed" }, attempt: "Attempt 1 of 3 (email 12/2)", tags: ["Emailed 12/2"] });
  assert.equal(bucketOf(c, {}, { now: NOW }), "new");
});
test("emailed counts only when the toggle is on", () => {
  const c = lead({ email_status: { state: "emailed" } });
  assert.equal(bucketOf(c, {}, { now: NOW, countEmail: true }), "contacted");
});
test("voicemail logged on an earlier day = contacted before", () => {
  const c = lead();
  assert.equal(bucketOf(c, tick(c.id, "voicemail", "2026-12-02T15:00:00Z"), { now: NOW }), "contacted");
});
test("outcome logged TODAY keeps the lead in the new list (calledToday)", () => {
  const c = lead();
  const d = tick(c.id, "answered", "2026-12-04T11:00:00Z");
  assert.equal(bucketOf(c, d, { now: NOW }), "new");
  assert.equal(contactInfo(c, d, NOW).calledToday, true);
});
test("dial tap, prior_called, call tags, attempt VM note, reply, call chat note", () => {
  assert.equal(bucketOf(lead({ prior_called: true }), {}, { now: NOW }), "contacted");
  assert.equal(bucketOf(lead({ tags: ["Voicemail 11/19"] }), {}, { now: NOW }), "contacted");
  assert.equal(bucketOf(lead({ tags: ["Emailed 12/1, not called yet"] }), {}, { now: NOW }), "new");
  assert.equal(bucketOf(lead({ attempt: "Attempt 2 of 3 (VM 11/20)" }), {}, { now: NOW }), "contacted");
  assert.equal(bucketOf(lead({ email_history: [{ type: "reply" }] }), {}, { now: NOW }), "contacted");
  assert.equal(bucketOf(lead({ email_history: [{ type: "chat_note", snippet: "Live call with trustee" }] }), {}, { now: NOW }), "contacted");
  assert.equal(bucketOf(lead({ email_history: [{ type: "chat_note", snippet: "Already emailed, no need to call" }] }), {}, { now: NOW }), "new");
  assert.equal(bucketOf(lead({ email_history: [{ type: "sent" }] }), {}, { now: NOW }), "new");
});
test("leadGroup maps chapters to tabs", () => {
  assert.equal(leadGroup({ chapter: "Ch 7" }), "ch7");
  assert.equal(leadGroup({ chapter: "Ch 11" }), "ch11");
  assert.equal(leadGroup({ chapter: "Sub V" }), "ch11");
  assert.equal(leadGroup({ chapter: "Ch 11 Sub V" }), "ch11");
  assert.equal(leadGroup({ chapter: "", script_tag: "Chapter 11 / Sub V" }), "ch11");
  assert.equal(leadGroup({ chapter: "" }), "other");
  assert.equal(leadGroup({ chapter: "Ch 7", tab: "prebk" }), "prebk");
  assert.equal(leadGroup({ tab: "callback" }), "callback");
});
test("date keys", () => {
  assert.equal(new Date(addedTs({ id: "1111-E05" }, NOW)).toISOString().slice(0, 10), "2026-11-11");
  assert.equal(addedTs({ id: "weird" }, NOW), 0);
  assert.ok(filedTs({ filed: "2026-11-30" }) > 0);
  assert.equal(filedTs({}), 0);
});
const deps = (kd = {}, tz = {}) => ({ callDone: (c) => !!c.done, keyDate: (c) => kd[c.id] || null, tzInfo: (c) => tz[c.id] || { tz: "" }, now: NOW });
test("urgent sort: soonest court date first, undated newest, past last, called-today bottom", () => {
  const a = lead({ id: "1110-01" }), b = lead({ id: "1111-02" }), c = lead({ id: "1112-03", filed: "2026-12-01" }), d = lead({ id: "1113-04", done: true }), e = lead({ id: "1114-05" });
  const kd = { "1110-01": { state: "up", x: { t: NOW + 5 * 864e5 } }, "1111-02": { state: "soon", x: { t: NOW + 1 * 864e5 } }, "1114-05": { state: "past", x: { t: NOW - 864e5 } } };
  const out = sortCalls([a, b, c, d, e], "urgent", deps(kd)).map((x) => x.id);
  assert.deepEqual(out, ["1111-02", "1110-01", "1112-03", "1114-05", "1113-04"]);
});
test("urgent sort: a pin does not outrank a real upcoming deadline, but beats undated leads", () => {
  const p = lead({ id: "1116-Q05", pin: 1 }), u = lead({ id: "1201-01", filed: "2026-12-01" }), s = lead({ id: "1120-02" });
  const kd = { "1120-02": { state: "soon", x: { t: NOW + 864e5 } } };
  assert.deepEqual(sortCalls([p, u, s], "urgent", deps(kd)).map((x) => x.id), ["1120-02", "1116-Q05", "1201-01"]);
});
test("filed / added sorts", () => {
  const a = lead({ id: "1110-01", filed: "2026-11-01" }), b = lead({ id: "1120-02", filed: "2026-11-20" }), c = lead({ id: "1201-03" });
  assert.deepEqual(sortCalls([a, b, c], "filed", deps()).map((x) => x.id), ["1120-02", "1110-01", "1201-03"]);
  assert.deepEqual(sortCalls([a, b, c], "added", deps()).map((x) => x.id), ["1201-03", "1120-02", "1110-01"]);
});
test("time zone sort: open now (east closes first) -> too early by open time -> after hours -> unknown", () => {
  const E = lead({ id: "e" }), C = lead({ id: "c" }), P = lead({ id: "p" }), U = lead({ id: "u" }), L = lead({ id: "l" });
  const tz = {
    e: { tz: "America/New_York", status: "now", minutes: 15 * 60 },
    c: { tz: "America/Chicago", status: "now", minutes: 14 * 60 },
    p: { tz: "America/Los_Angeles", status: "early", minutes: 7 * 60 },
    l: { tz: "America/New_York", status: "late", minutes: 18 * 60 },
    u: { tz: "" },
  };
  assert.deepEqual(sortCalls([U, L, P, C, E], "tz", deps({}, tz)).map((x) => x.id), ["e", "c", "p", "l", "u"]);
  assert.match(tzGroupLabel("America/Los_Angeles", { label: "5:12\u00a0AM\u00a0PT", status: "early", minutes: 312 }), /Pacific · 5:12 AM PT · too early \(opens in 3h 48m\)/);
});
test("etDay uses Eastern time", () => {
  assert.equal(etDay("2026-12-04T03:00:00Z"), "2026-12-03");
});
