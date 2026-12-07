// Call-list layout for Amy's call page (added 2026-12-07, Amy).
//
// Replaces the chapter tabs + "Not contacted yet / Contacted before" toggle with stacked sections:
//   1. new        🆕 New / not yet called   (open)       active, micro1-fit, has a phone, never called/emailed
//   2. worked     📞 Worked                 (collapsed)  active, called / voicemailed / emailed before
//   3. emailonly  ✉ Email only (no phone)   (collapsed)  active but no dialable number
//   4. shelved    ⏸ Shelved (long shots)    (collapsed)  long shots, under 30, small shops, Mercor-only / not micro1-fit, manual shelves
//   5. old        🗄 Old                     (collapsed)  archived / dead / off-list sections / do-not-contact
// Chapter (Ch 7 / Ch 11 / Sub V) stays a badge on every card and is a filter chip, never a grouping.
//
// Pure functions only (no DOM). Tested in call-layout.test.js.

export const LAYOUT_SECTIONS = [
  ["new", "🆕 New / not yet called"],
  ["worked", "📞 Worked"],
  ["emailonly", "✉ Email only (no phone)"],
  ["shelved", "⏸ Shelved (long shots)"],
  ["old", "🗄 Old"],
];

const ET = "America/New_York";
export const etDayOf = (v) => {
  if (v == null || v === "") return "";
  let t;
  if (typeof v === "number") t = v;
  else {
    const s = String(v);
    t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(s) ? s + "T12:00:00Z" : s);
  }
  return isNaN(t) ? "" : new Date(t).toLocaleDateString("en-CA", { timeZone: ET });
};
export const mdLabel = (day) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day || ""));
  return m ? +m[2] + "/" + +m[3] : "";
};

// ---- phones ----
const digits = (p) => String(p || "").replace(/\D/g, "");
export function hasDialablePhone(c) {
  if (!c) return false;
  const bad = digits(c.unusable_phone);
  const ok = (p) => digits(p).length >= 7 && !(bad && digits(p) === bad);
  const ps = [c.phone, c.direct_phone, c.phone_alt, c.trustee && c.trustee.phone, c.counsel && c.counsel.phone];
  if (Array.isArray(c.contacts_extra)) for (const x of c.contacts_extra) ps.push(x && (x.phone || x.direct_phone));
  return ps.some(ok);
}
export function hasDirectLine(c) {
  if (!c) return false;
  if (digits(c.direct_phone).length >= 7) return true;
  const txt = [c.role, c.time, Array.isArray(c.tags) ? c.tags.join(" ") : ""].join(" ");
  return /\b(direct line|cell( ?phone)?|mobile)\b/i.test(txt) && !/no direct line/i.test(txt);
}

// ---- do-not-contact (archive-do-not-contact.csv, embedded by publish-calls.py as sd.dnc) ----
const normCo = (s) => {
  let x = String(s || "").toLowerCase();
  x = x.replace(/\(.*?\)/g, " ");
  x = x.replace(/\b(incorporated|inc|llc|l\.l\.c|corp|corporation|co|company|ltd|lp|the|pbc)\b\.?/g, " ");
  return x.replace(/[^a-z0-9]/g, "");
};
export function dncMatch(c, dnc) {
  if (!c || !dnc) return null;
  const ids = new Set(dnc.lead_ids || []);
  if (ids.has(c.id)) return (dnc.by_lead_id && dnc.by_lead_id[c.id]) || "do-not-contact";
  const n = normCo(c.company);
  const cos = dnc.companies || {};
  if (n && cos[n]) return cos[n];
  return null;
}

// ---- old (archived / dead / off-list) ----
const OLD_SECTION_RE = /^(archived|healthcare practices|not now)/i;
export function isOldLead(c, archivedNow) {
  if (!c) return false;
  if (archivedNow) return true;
  if (c.archived === true || c.archived === "true") return true;
  if (/^(archived|closed)\b/i.test(String(c.status || ""))) return true;
  return OLD_SECTION_RE.test(String(c.section || ""));
}

// ---- headcount ----
const num = (s) => parseInt(String(s).replace(/,/g, ""), 10);
// Returns {verified, value, hi, label, source}. "value" is the upper end of the first figure (sort key).
const STRONG_SRC = /warn|sbir|10-k|10k|declaration|affidavit|ppp|5500|census/i;
const EST_RE = /\b(unverified|unconfirmed|estimates?|estimated)\b|\best\.(?![a-z])/i;
export function headcount(c) {
  const raw = String((c && c.employees) || "").trim();
  const none = { verified: false, value: 0, hi: 0, label: "headcount unverified", source: "" };
  if (!raw) return none;
  if (/^(unknown|not public|not looked up|n\/a|none|\?|small\b|unverified|est\.)/i.test(raw)) return none;
  if (/^per estate/i.test(raw)) return none;                                   // multi-estate cards: no single count
  if (/^peak\b/i.test(raw)) return none;
  // "ESS Tech 240 peak; Engineer.ai 501-1000; ..." multi-company cards
  if (/^[A-Za-z]/.test(raw) && !/^(about|approx|around|over|nearly)\b/i.test(raw) && /;/.test(raw)) return none;
  const m = /^[~≈]?\s*(?:about\s+|approx\.?\s+|around\s+)?(\d[\d,]*)(\+)?(?:\s*[–—-]\s*(\d[\d,]*))?(\+)?/i.exec(raw);
  if (!m) return none;
  const lo = num(m[1]);
  const hi = m[3] ? num(m[3]) : lo;
  const rest = raw.slice(m[0].length);
  const firstSeg = rest.split(";")[0];
  const parens = [...firstSeg.matchAll(/\(([^()]*(?:\([^()]*\)[^()]*)*)\)?/g)].map((x) => x[1].trim());
  const allParens = [...rest.matchAll(/\(([^()]*(?:\([^()]*\)[^()]*)*)\)?/g)].map((x) => x[1].trim());
  const beforeParen = firstSeg.split("(")[0];
  if (EST_RE.test(beforeParen) && !STRONG_SRC.test(beforeParen)) return none;
  const segParens = [...firstSeg.matchAll(/\(([^()]*(?:\([^()]*\)[^()]*)*)\)?/g)].map((x) => x[1].trim());
  if ((segParens.some((p) => EST_RE.test(p)) || EST_RE.test(beforeParen)) && !STRONG_SRC.test(firstSeg.replace(EST_RE, ""))) return none;
  let source = parens.find((p) => !/^long shot$/i.test(p)) || allParens.find((p) => !/^long shot$/i.test(p)) || beforeParen.replace(/^\s*(at|on|now|company-wide)\b/i, "").trim();
  source = source.replace(/\s+/g, " ").replace(/^[,\s]+|[,\s]+$/g, "").slice(0, 70);
  const label = (lo === hi ? lo.toLocaleString("en-US") : lo.toLocaleString("en-US") + "–" + hi.toLocaleString("en-US")) + (m[2] || m[4] ? "+" : "");
  return { verified: true, value: hi, hi, lo, label, source };
}

// ---- small / long shot ----
const SMALL_BIZ_RE = /\b(bike shop|bicycle shop|bicycles?|poke shop|pub|supermarket|bakery|bakers|taqueria|coffee shop|barber|nail salon|laundromat)\b/i;
export function longShotReason(c, hc) {
  if (!c) return "";
  const tags = Array.isArray(c.tags) ? c.tags.map(String) : [];
  const tagTxt = tags.join(" ; ");
  const sec = String(c.section || "");
  const badge = String(c.emp_badge || "");
  const isLS = /long shots/i.test(sec) || /(^|;)\s*long shot\s*(;|$)/i.test(tagTxt) || /long shot/i.test(badge) || /(^|;)\s*under 30\s*(;|$)/i.test(tagTxt);
  if (isLS) {
    if (/under 5/i.test(badge)) return "long shot: under 5 employees, not Mercor-eligible";
    if (hc && hc.verified && hc.hi < 30) return "long shot: under 30 employees (" + hc.label + ")";
    if (/under 30|under ~?25/i.test(sec + " " + tagTxt + " " + String(c.employees || ""))) return "long shot: under 30 employees";
    return "long shot";
  }
  if (/long shot/i.test(badge)) return "small, long shot";
  return "";
}
export function smallReason(c, hc) {
  if (!c) return "";
  if (hc && hc.verified && hc.hi > 0 && hc.hi < 30) return "under 30 employees (" + hc.label + (hc.source ? ", " + hc.source : "") + ")";
  const txt = [c.company, Array.isArray(c.tags) ? c.tags.join(" ") : "", c.industry || "", c.why || "", c.signal_detail || ""].join(" ");
  const m = SMALL_BIZ_RE.exec(txt);
  if (m && !(hc && hc.verified && hc.hi >= 30)) return "small operation (" + (/^bicycles?$/i.test(m[0]) ? "bike shop" : m[0].toLowerCase()) + ")";
  return "";
}

// ---- buyer routing ----
// micro1-fit = fit "micro1" or "Both", or buyer "micro1". Mercor-only = fit "Mercor" (or buyer mercor).
export function buyerRoute(c) {
  const fit = String((c && c.fit) || "").trim().toLowerCase();
  const buyer = String((c && c.buyer) || "").trim().toLowerCase();
  if (fit === "micro1" || fit === "both" || buyer === "micro1") return "micro1";
  if (fit === "mercor" || buyer === "mercor") return "mercor";
  return "unknown";
}

// ---- worked (called / voicemailed / emailed) ----
const OUT = ["answered", "voicemail", "gatekeeper", "no_answer", "interested", "not_interested", "call_back"];
const OUT_LABEL = { answered: "Answered", voicemail: "Voicemail", gatekeeper: "Gatekeeper", no_answer: "No answer", interested: "Interested", not_interested: "Not interested", call_back: "Call back" };
const CALL_TAG_RE = /^(called|voicemail|vm|gatekeeper|live talk|spoke|incoming call|prior:\s*vm|prior:\s*called)\b/i;
const EMAIL_TAG_RE = /^(✉\s*)?(emailed|follow-up emailed|intake sent|micro1 link sent|permission asked|call asked|bounce alt sent)\b/i;
const NOT_RE = /not called|no call|don'?t call|no need to call|not emailed/i;
const tagDate = (t) => {
  const m = /\b(\d{1,2})\/(\d{1,2})\b/.exec(String(t || ""));
  if (!m) return "";
  return "2026-" + String(+m[1]).padStart(2, "0") + "-" + String(+m[2]).padStart(2, "0");
};

// ctx: { done, today, layout, hotIds:Set, contactInfo(c) }
export function workedInfo(c, ctx) {
  const done = ctx.done || {};
  const today = ctx.today || etDayOf(Date.now());
  const events = [];   // {day, label, kind:'call'|'email'|'reply'}
  let calledToday = false;
  for (const k of [...OUT, "dialed", "skip"]) {
    const v = done["call:" + c.id + ":" + k];
    if (!v) continue;
    const d = etDayOf(v);
    if (d && d >= today) { calledToday = true; continue; }
    events.push({ day: d, label: k === "dialed" ? "Dialed" : k === "skip" ? "Skipped" : OUT_LABEL[k] || k, kind: "call" });
  }
  const info = ctx.contactInfo ? ctx.contactInfo(c) : { reasons: [] };
  const priorReasons = (info.reasons || []).filter((r) => r !== "logged call");
  const tags = Array.isArray(c.tags) ? c.tags.map(String) : [];
  for (const t of tags) {
    if (NOT_RE.test(t)) continue;
    if (CALL_TAG_RE.test(t.trim())) events.push({ day: tagDate(t), label: t.replace(/\s*\(.*$/, "").trim(), kind: "call" });
    else if (EMAIL_TAG_RE.test(t.trim())) events.push({ day: tagDate(t), label: t.replace(/\s*\(.*$/, "").trim(), kind: "email" });
  }
  for (const e of Array.isArray(c.email_history) ? c.email_history : []) {
    if (!e) continue;
    if (e.type === "sent") events.push({ day: etDayOf(e.at), label: "Emailed", kind: "email" });
    else if (e.type === "reply") events.push({ day: etDayOf(e.at), label: "Reply received", kind: "reply" });
    else if (e.type === "chat_note" && /\b(called|voicemail|vm|spoke|live call|gatekeeper|incoming call)\b/i.test(String(e.snippet || "")) && !NOT_RE.test(String(e.snippet || "")))
      events.push({ day: etDayOf(e.at), label: "Call note", kind: "call" });
  }
  const es = c.email_status;
  if (es && es.state === "emailed") events.push({ day: es.date ? etDayOf(es.date) : "", label: "Emailed", kind: "email" });
  if (c.prior_called) events.push({ day: "", label: "Called earlier", kind: "call" });
  if (priorReasons.length && !events.some((e) => e.kind === "call" || e.kind === "reply")) events.push({ day: "", label: "Contacted earlier", kind: "call" });
  const worked = events.length > 0;
  // latest event: newest day; on the same day prefer call > reply > email
  const pri = { call: 3, reply: 2, email: 1 };
  const sorted = events.slice().sort((a, b) => String(b.day).localeCompare(String(a.day)) || pri[b.kind] - pri[a.kind]);
  const last = sorted[0];
  let latest = "";
  if (last) latest = last.label + (last.day ? " · " + mdLabel(last.day) : "");
  return { worked, calledToday, latest, lastDay: last ? last.day : "" };
}

// ---- main classification ----
// returns {section, reason, latest, hc, direct, chapter}
export function classifyLead(c, ctx = {}) {
  const layout = ctx.layout || {};
  const hc = headcount(c);
  const direct = hasDirectLine(c);
  const base = { hc, direct };
  const dnc = dncMatch(c, layout.dnc);
  // Do-not-contact leads are never shown in any section (not even Old), except ids listed in keep_visible,
  // which stay only in their pinned hot-leads panel.
  if (dnc && !(layout.keep_visible || {})[c.id]) return { ...base, section: "hidden", reason: "do-not-contact: " + dnc };
  if (isOldLead(c, ctx.archivedNow)) {
    const st = String(c.status || "");
    const why = /archived/i.test(st) ? st.replace(/^archived\s*/i, "archived ").slice(0, 90) : OLD_SECTION_RE.test(String(c.section || "")) && !/^archived/i.test(c.section) ? String(c.section).replace(/ – .*$/, "") : "archived";
    return { ...base, section: "old", reason: why };
  }
  const w = workedInfo(c, ctx);
  const shelvedManual = (layout.shelved || {})[c.id];
  const shelve = (reason) => ({ ...base, section: "shelved", reason, latest: w.latest, calledToday: w.calledToday });
  if (shelvedManual) return shelve(shelvedManual);
  const route = buyerRoute(c);
  const hot = ctx.hotIds && ctx.hotIds.has(c.id);
  const sm = smallReason(c, hc);
  if (sm && !hot) return shelve(sm + (route === "mercor" ? "; Mercor-routed" : route === "unknown" ? "; not tagged micro1-fit" : ""));
  if (route === "mercor" && !hot) return shelve("Mercor-only (Mercor not available right now)");
  const ls = longShotReason(c, hc);
  if (ls && !hot) return shelve(ls);
  if (route === "unknown" && !hot) return shelve("not tagged micro1-fit (buyer fit unverified)");
  const phone = hasDialablePhone(c) || !!(layout.phones || {})[c.id];
  if (!phone) return { ...base, section: "emailonly", reason: "no phone number found", latest: w.latest, calledToday: w.calledToday };
  if (w.worked && !w.calledToday) return { ...base, section: "worked", reason: "", latest: w.latest };
  return { ...base, section: "new", reason: "", latest: w.latest, calledToday: w.calledToday };
}

// New section order: verified headcount largest first; unverified at the bottom.
// Ties: direct lines / cells first, then Ch 7, then original order.
export function sortNew(list, infoOf) {
  const chRank = (c) => (/^ch(apter)?\s*7\b/i.test(String(c.chapter || "")) ? 0 : 1);
  return list.map((c, i) => ({ c, i, x: infoOf(c) }))
    .sort((a, b) => {
      const av = a.x.hc.verified ? 1 : 0, bv = b.x.hc.verified ? 1 : 0;
      if (av !== bv) return bv - av;
      if (av && a.x.hc.value !== b.x.hc.value) return b.x.hc.value - a.x.hc.value;
      if (a.x.direct !== b.x.direct) return a.x.direct ? -1 : 1;
      if (chRank(a.c) !== chRank(b.c)) return chRank(a.c) - chRank(b.c);
      return a.i - b.i;
    }).map((o) => o.c);
}

// Worked order: most recent touch first.
export function sortWorked(list, infoOf) {
  return list.map((c, i) => ({ c, i, d: infoOf(c).lastDay || "" }))
    .sort((a, b) => String(b.d).localeCompare(String(a.d)) || a.i - b.i).map((o) => o.c);
}

export function chapterKey(c) {
  const ch = String((c && c.chapter) || "");
  if (/^ch(apter)?\s*7\b/i.test(ch)) return "ch7";
  if (/^(ch(apter)?\s*11|sub\s*v)/i.test(ch)) return "ch11";
  if (/^ch(apter)?\s*13\b/i.test(ch)) return "ch13";
  if ((c && c.tab) === "prebk") return "prebk";
  return "other";
}
