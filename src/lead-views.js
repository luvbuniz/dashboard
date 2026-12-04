// Lead views for Amy's call page (added 2026-12-04).
//
// 1. Contacted-before split: every tab separates "not contacted yet" from "contacted before".
// 2. Sorts for either list: best order (the old default), most urgent, newest filed, newest added, time zone.
//
// Pure functions only (no DOM), so they are unit tested in lead-views.test.js.
//
// What counts as "contacted before" (a PHONE touch or a reply, not a first-touch email):
//   - a call outcome (answered, voicemail, gatekeeper, no answer, interested, not interested, call back)
//     or a Call/dial tap logged on an EARLIER ET day
//   - the lead's prior_called flag, a "Called / Voicemail / Gatekeeper / Interested / Live talk / Callback" tag,
//     or call words in its attempt badge ("VM", "live call", "spoke", "called")
//   - an inbound reply, or one of Amy's chat notes that describes a call
// A cold first email alone does NOT count (nearly every lead has had one, which would empty the "new" list).
// Pass countEmail = true to also treat "emailed" as contacted.
// Outcomes logged TODAY keep the lead in its current list under "Called today" so cards do not jump mid-session.
// They move to "contacted before" the next ET day.

export const CALL_OUTCOME_KEYS = ["answered", "voicemail", "gatekeeper", "no_answer", "interested", "not_interested", "call_back"];
export const SORT_MODES = [
  ["smart", "Best order"],
  ["urgent", "Most urgent"],
  ["filed", "Newest filed"],
  ["added", "Newest added"],
  ["tz", "Time zone"],
];

const ET = "America/New_York";
export const etDay = (v) => {
  const t = typeof v === "number" ? v : Date.parse(v);
  return isNaN(t) ? "" : new Date(t).toLocaleDateString("en-CA", { timeZone: ET });
};

const CALL_TAG_RE = /^(called|voicemail|gatekeeper|interested|live talk|callback|spoke|prior:\s*vm|prior:\s*called)\b/i;
const CALL_TEXT_RE = /\b(vm|voicemail|live call|called|spoke|spoken|gatekeeper|no answer|left a message|incoming call)\b/i;
const NOT_CALLED_RE = /not called|no call|don'?t call|no need to call/i;

function tickTimes(c, done) {
  const out = [];
  if (!c || !c.id || !done) return out;
  for (const k of [...CALL_OUTCOME_KEYS, "dialed"]) {
    const v = done["call:" + c.id + ":" + k];
    if (v) out.push(v);
  }
  return out;
}

export function contactInfo(c, done, now = Date.now()) {
  const today = etDay(now);
  const reasons = [];
  let calledToday = false;
  for (const v of tickTimes(c, done)) {
    const d = etDay(v);
    if (!d || d < today) { if (!reasons.includes("logged call")) reasons.push("logged call"); }
    else calledToday = true;
  }
  if (c && (c.prior_called === true || c.prior_called === "true" || (c.prior_called && c.prior_called !== "false"))) reasons.push("called earlier");
  const tags = Array.isArray(c && c.tags) ? c.tags : [];
  if (tags.some((t) => CALL_TAG_RE.test(String(t).trim()) && !NOT_CALLED_RE.test(String(t)))) reasons.push("call tag");
  const att = String((c && c.attempt) || "");
  if (att && CALL_TEXT_RE.test(att) && !NOT_CALLED_RE.test(att)) reasons.push("attempt note");
  const hist = Array.isArray(c && c.email_history) ? c.email_history : [];
  if (hist.some((e) => e && e.type === "reply")) reasons.push("replied");
  if (hist.some((e) => e && e.type === "chat_note" && CALL_TEXT_RE.test(String(e.snippet || "")) && !NOT_CALLED_RE.test(String(e.snippet || "")))) reasons.push("call note");
  const es = c && c.email_status;
  const emailed = !!((es && es.state === "emailed") || hist.some((e) => e && e.type === "sent"));
  return { reasons, calledToday, emailed };
}

// "new" | "contacted"
export function bucketOf(c, done, opts = {}) {
  const info = contactInfo(c, done, opts.now);
  if (info.reasons.length) return "contacted";
  if (opts.countEmail && info.emailed) return "contacted";
  return "new";
}

// Which tab a lead lives in: ch7 | ch11 | other | prebk | callback
export function leadGroup(c) {
  if (!c) return "other";
  if (c.tab === "callback") return "callback";
  if (c.tab === "prebk") return "prebk";
  const ch = String(c.chapter || "");
  if (/^ch(apter)?\s*7\b/i.test(ch)) return "ch7";
  if (/^(ch(apter)?\s*11|sub\s*v)/i.test(ch) || /chapter 11/i.test(String(c.script_tag || ""))) return "ch11";
  return "other";
}

// ---- date keys ----
// Added date comes from the opaque id prefix MMDD ("1111-E05" -> 11/11 of the year of `now`, or last year if that is in the future).
export function addedTs(c, now = Date.now()) {
  const m = /^(\d{2})(\d{2})-/.exec(String((c && c.id) || ""));
  if (!m) return 0;
  const mo = +m[1], da = +m[2];
  if (mo < 1 || mo > 12 || da < 1 || da > 31) return 0;
  const y = new Date(now).getUTCFullYear();
  let t = Date.UTC(y, mo - 1, da, 12);
  if (t > now + 2 * 864e5) t = Date.UTC(y - 1, mo - 1, da, 12);
  return t;
}
export function filedTs(c) {
  const s = String((c && c.filed) || "").trim();
  if (!s) return 0;
  const t = Date.parse(s.length <= 10 ? s + "T12:00:00Z" : s);
  return isNaN(t) ? 0 : t;
}

// deps: { callDone(c), keyDate(c), tzInfo(c, at) , now }
// Every comparator puts "called today / skipped" cards last, then keeps the original order for ties.
function stable(list, rankFn, deps) {
  return list.map((c, i) => ({ c, i, r: deps.callDone(c) ? [9, 0, 0] : rankFn(c) }))
    .sort((a, b) => a.r[0] - b.r[0] || a.r[1] - b.r[1] || a.r[2] - b.r[2] || a.i - b.i)
    .map((o) => o.c);
}

export function urgencyRank(c, deps) {
  const k = deps.keyDate(c);
  const tie = -(filedTs(c) || addedTs(c, deps.now));
  if (k && k.state !== "nf" && k.state !== "past" && k.x) return [0, k.x.t, tie];                            // soonest upcoming 341 / hearing / deadline (a pin does not outrank a real deadline)
  if (c && c.pin) return [1, +c.pin || 0, tie];                                                              // pinned leads with no upcoming date next
  if (k && k.state === "past" && k.x) return [3, -k.x.t, tie];                                              // court date already passed: most recent first, after undated
  return [2, tie, 0];                                                                                        // no court date: newest first
}

export function sortCalls(list, mode, deps) {
  if (mode === "urgent") return stable(list, (c) => urgencyRank(c, deps), deps);
  if (mode === "filed") return stable(list, (c) => { const f = filedTs(c); return f ? [0, -f, -addedTs(c, deps.now)] : [1, -addedTs(c, deps.now), 0]; }, deps);
  if (mode === "added") return stable(list, (c) => { const a = addedTs(c, deps.now); return a ? [0, -a, -filedTs(c)] : [1, -filedTs(c), 0]; }, deps);
  if (mode === "tz") return stable(list, (c) => tzRank(c, deps), deps);
  return list.slice();
}

// ---- time zones ----
const TZ_ORDER = ["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu", "Europe/London"];
export const TZ_NAME = {
  "America/New_York": "Eastern", "America/Chicago": "Central", "America/Denver": "Mountain", "America/Phoenix": "Arizona (no DST)",
  "America/Los_Angeles": "Pacific", "America/Anchorage": "Alaska", "Pacific/Honolulu": "Hawaii", "Europe/London": "UK",
};
// open now -> zones that close first (east) come first; too early -> opens soonest first; after hours; unknown last
export function tzRank(c, deps) {
  const info = deps.tzInfo(c);
  if (!info || !info.tz) return [4, 0, 0];
  const z = Math.max(0, TZ_ORDER.indexOf(info.tz));
  if (info.status === "now") return [0, 17 * 60 - info.minutes, z];
  if (info.status === "early") return [1, 9 * 60 - info.minutes, z];
  return [3, z, 0];
}
export function tzGroupKey(c, deps) {
  const info = deps.tzInfo(c);
  return info && info.tz ? info.tz : "";
}

// Friendly line for a header: "Eastern · 8:12 AM ET · open now" / "Pacific · 5:12 AM PT · too early (opens in 3h 48m)"
export function tzGroupLabel(tz, info) {
  if (!tz) return "Time zone unknown (state / area code missing)";
  const nm = TZ_NAME[tz] || tz;
  const clock = info && info.label ? info.label.replace(/\u00a0/g, " ") : "";
  let tail = "";
  if (info) {
    if (info.status === "now") tail = "open now";
    else if (info.status === "early") { const m = 9 * 60 - info.minutes; tail = "too early (opens in " + (m >= 60 ? Math.floor(m / 60) + "h " + (m % 60) + "m" : m + "m") + ")"; }
    else if (info.status === "late") tail = "after hours";
  }
  return nm + (clock ? " · " + clock : "") + (tail ? " · " + tail : "");
}
