// Family Hub calendar sync.
// Runs inside the Google account the calendars are shared with (bournfamily6@gmail.com).
// Every 15 minutes it reads EVERY calendar in that account's calendar list (its own plus
// any shared with it), and writes the next 30 days of events into the Family Hub's Firestore.
// Calendars are picked up automatically. Hide ones you don't want in the hub: Parent tab → Calendars.

const HOUSEHOLD_ID = 'PASTE_HOUSEHOLD_ID_HERE';   // Parent tab → Family & sharing → Household ID
const PROJECT_ID = 'family-hub-bsc';
const DAYS_AHEAD = 30;
const MAX_EVENTS = 1500;                          // keeps the Firestore doc well under its 1 MB limit

// Run once by hand: starts the 15-minute timer and does a first sync.
function setup() {
  stop();
  ScriptApp.newTrigger('sync').timeBased().everyMinutes(15).create();
  sync();
}

// Run by hand to turn the sync off.
function stop() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'sync')
    .forEach(t => ScriptApp.deleteTrigger(t));
}

// Optional: run by hand to see which calendars this account can read.
function listCalendars() {
  CalendarApp.getAllCalendars().forEach(c => console.log(c.getName() + '  →  ' + c.getId()));
}

function sync() {
  if (!/^[A-Za-z0-9]{12,}$/.test(HOUSEHOLD_ID)) throw new Error('Paste your Household ID into HOUSEHOLD_ID at the top of the script first.');
  const tz = Session.getScriptTimeZone();
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - 1);
  const end = new Date(start); end.setDate(end.getDate() + DAYS_AHEAD + 2);
  const dk = d => Utilities.formatDate(d, tz, 'yyyy-MM-dd');
  const endKey = dk(end);

  const hidden = readHidden_();
  const cals = [], items = [];
  CalendarApp.getAllCalendars().forEach(cal => {
    const cid = cal.getId(), name = cal.getName(), c = cal.getColor();
    cals.push({ id: cid, name: name, c: c });
    let evs;
    try { evs = cal.getEvents(start, end); }
    catch (e) { console.warn(name + ': could not read events (' + e.message + ')'); return; }
    evs.forEach(ev => {
      try { if (ev.getMyStatus() === CalendarApp.GuestStatus.NO) return; } catch (e) { }
      const base = { title: ev.getTitle() || '(busy)', cal: name, cid: cid, c: c, loc: (ev.getLocation() || '').slice(0, 80), u: ev.getId() };
      if (ev.isAllDayEvent()) {
        const d = new Date(ev.getAllDayStartDate()), last = new Date(ev.getAllDayEndDate()); // end is exclusive
        for (; d < last; d.setDate(d.getDate() + 1)) {
          const k = dk(d); if (k >= dk(start) && k < endKey) items.push(Object.assign({ d: k, t: '', s: 0 }, base));
        }
      } else {
        const s = ev.getStartTime(), e = ev.getEndTime();
        items.push(Object.assign({ d: dk(s), t: Utilities.formatDate(s, tz, 'h:mm a'), s: s.getTime() }, base));
        // Events that run past midnight also show on the following days.
        const d = new Date(s); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 1);
        for (; d < e && dk(d) < endKey; d.setDate(d.getDate() + 1)) items.push(Object.assign({ d: dk(d), t: '', s: 0 }, base));
      }
    });
  });

  // All-day first, then by start time.
  items.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : (a.s - b.s) || a.title.localeCompare(b.title));
  const all = items.slice(0, MAX_EVENTS);
  // Teens' phones only ever receive calendars that aren't hidden.
  const shared = all.filter(e => hidden.indexOf(e.cid) < 0);
  const now = new Date().toISOString();
  writeDoc_('events/all', { items: all, cals: cals, updated: { __ts: now } });
  writeDoc_('events/shared', { items: shared, cals: cals.filter(c => hidden.indexOf(c.id) < 0), updated: { __ts: now } });
  console.log('Synced ' + all.length + ' events from ' + cals.length + ' calendars (' + hidden.length + ' hidden).');
}

// ---------- Firestore REST ----------
function docUrl_(path) {
  return 'https://firestore.googleapis.com/v1/projects/' + PROJECT_ID + '/databases/(default)/documents/households/' + HOUSEHOLD_ID + '/' + path;
}

function call_(url, opts) {
  const res = UrlFetchApp.fetch(url, Object.assign({ muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } }, opts || {}));
  const code = res.getResponseCode();
  if (code === 403) throw new Error('Firebase refused this Google account. In the Firebase console (project ' + PROJECT_ID + '), go to Project settings → Users and permissions and add ' + Session.getEffectiveUser().getEmail() + ' as an Editor. Then run setup again.');
  return { code: code, body: res.getContentText() };
}

function readHidden_() {
  const r = call_(docUrl_('config/main') + '?mask.fieldPaths=calHidden');
  if (r.code === 404) throw new Error('Household not found. Check HOUSEHOLD_ID.');
  if (r.code !== 200) throw new Error('Reading settings failed (' + r.code + '): ' + r.body);
  const f = (JSON.parse(r.body).fields || {}).calHidden;
  return f && f.arrayValue && f.arrayValue.values ? f.arrayValue.values.map(v => v.stringValue) : [];
}

function writeDoc_(path, obj) {
  const fields = {}; Object.keys(obj).forEach(k => { fields[k] = fv_(obj[k]); });
  const r = call_(docUrl_(path), { method: 'patch', contentType: 'application/json', payload: JSON.stringify({ fields: fields }) });
  if (r.code !== 200) throw new Error('Writing ' + path + ' failed (' + r.code + '): ' + r.body);
}

function fv_(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: v.length ? { values: v.map(fv_) } : {} };
  if (v.__ts) return { timestampValue: v.__ts };
  const f = {}; Object.keys(v).forEach(k => { f[k] = fv_(v[k]); });
  return { mapValue: { fields: f } };
}
