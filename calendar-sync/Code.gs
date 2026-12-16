// Family Hub calendar sync.
// Runs inside the Google account the calendars are shared with (bournfamily6@gmail.com).
// Every 15 minutes it reads EVERY calendar in that account's calendar list (its own plus
// any shared with it), and writes the next 30 days of events into the Family Hub's Firestore.
// Calendars are picked up automatically. Hide ones you don't want in the hub: Parent tab → Calendars.
//
// Two-way: every minute it also checks the hub's outbox for events parents added, changed or
// deleted in the hub, applies them to the family calendar, then syncs again.

const HOUSEHOLD_ID = 'PASTE_HOUSEHOLD_ID_HERE';   // Parent tab → Family & sharing → Household ID
const PROJECT_ID = 'family-hub-bsc';
const FAMILY_CAL_ID = '';                         // Calendar the hub writes to. Blank = this account's own calendar.
const DAYS_AHEAD = 30;
const MAX_EVENTS = 1500;                          // keeps the Firestore doc well under its 1 MB limit
const MAX_DESC = 2000;                            // longer descriptions stay read-only in the hub

// Run once by hand: starts the timers and does a first sync.
function setup() {
  stop();
  ScriptApp.newTrigger('sync').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('push').timeBased().everyMinutes(1).create();
  sync();
}

// Run by hand to turn the sync off.
function stop() {
  ScriptApp.getProjectTriggers()
    .filter(t => ['sync', 'push'].indexOf(t.getHandlerFunction()) >= 0)
    .forEach(t => ScriptApp.deleteTrigger(t));
}

// Optional: run by hand to see which calendars this account can read.
function listCalendars() {
  CalendarApp.getAllCalendars().forEach(c => console.log(c.getName() + '  →  ' + c.getId()));
}

const famId_ = () => FAMILY_CAL_ID || Session.getEffectiveUser().getEmail();

function sync() {
  const lock = LockService.getScriptLock(); lock.waitLock(60000);
  try { syncNow_(); } finally { lock.releaseLock(); }
}

function syncNow_() {
  if (!/^[A-Za-z0-9]{12,}$/.test(HOUSEHOLD_ID)) throw new Error('Paste your Household ID into HOUSEHOLD_ID at the top of the script first.');
  const tz = Session.getScriptTimeZone();
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - 1);
  const end = new Date(start); end.setDate(end.getDate() + DAYS_AHEAD + 2);
  const dk = d => Utilities.formatDate(d, tz, 'yyyy-MM-dd');
  const startKey = dk(start), endKey = dk(end);
  const famId = famId_();
  const emit = (base, s, e, allDay) => {
    if (allDay) {
      const d = new Date(s), last = new Date(e); // end is exclusive
      for (; d < last; d.setDate(d.getDate() + 1)) { const k = dk(d); if (k >= startKey && k < endKey) items.push(Object.assign({ d: k, t: '', s: 0 }, base)); }
    } else {
      items.push(Object.assign({ d: dk(s), t: Utilities.formatDate(s, tz, 'h:mm a'), s: s.getTime() }, base));
      // Events that run past midnight also show on the following days.
      const d = new Date(s); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 1);
      for (; d < e && dk(d) < endKey; d.setDate(d.getDate() + 1)) items.push(Object.assign({ d: dk(d), t: '', s: 0 }, base));
    }
  };

  const hidden = readHidden_();
  let ecol = {};
  try { const ev = Calendar.Colors.get().event || {}; Object.keys(ev).forEach(k => { ecol[k] = ev[k].background; }); } catch (e) { }
  const cals = [], items = [], rec = {};
  CalendarApp.getAllCalendars().forEach(cal => {
    const cid = cal.getId(), name = cal.getName(), c = cal.getColor();
    cals.push({ id: cid, name: name, c: c });
    if (cid === famId) { famEvents_(cid, name, c, start, end, ecol, rec, emit); return; }
    let evs;
    try { evs = cal.getEvents(start, end); }
    catch (e) { console.warn(name + ': could not read events (' + e.message + ')'); return; }
    evs.forEach(ev => {
      try { if (ev.getMyStatus() === CalendarApp.GuestStatus.NO) return; } catch (e) { }
      const base = { title: ev.getTitle() || '(busy)', cal: name, cid: cid, c: c, loc: (ev.getLocation() || '').slice(0, 80), u: ev.getId() };
      if (ev.isAllDayEvent()) emit(base, ev.getAllDayStartDate(), ev.getAllDayEndDate(), true);
      else emit(base, ev.getStartTime(), ev.getEndTime(), false);
    });
  });

  // All-day first, then by start time.
  items.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : (a.s - b.s) || a.title.localeCompare(b.title));
  const all = items.slice(0, MAX_EVENTS);
  // Teens' phones only ever receive calendars that aren't hidden.
  const shared = all.filter(e => hidden.indexOf(e.cid) < 0);
  const now = new Date().toISOString();
  const famOn = cals.some(c => c.id === famId);
  writeDoc_('events/all', { items: all, cals: cals, updated: { __ts: now }, fam: famOn ? famId : '', rec: rec, ecol: ecol });
  writeDoc_('events/shared', { items: shared, cals: cals.filter(c => hidden.indexOf(c.id) < 0), updated: { __ts: now } });
  console.log('Synced ' + all.length + ' events from ' + cals.length + ' calendars (' + hidden.length + ' hidden).' + (famOn ? '' : ' Family calendar ' + famId + ' not found, so the hub can\'t add events.'));
}

// The family calendar is read with the full Calendar API so the hub gets everything it needs to edit events.
function famEvents_(cid, name, calColor, start, end, ecol, rec, emit) {
  const masters = {};
  let token;
  do {
    const r = Calendar.Events.list(cid, { timeMin: start.toISOString(), timeMax: end.toISOString(), singleEvents: true, maxResults: 2500, pageToken: token });
    (r.items || []).forEach(ev => {
      if (ev.status === 'cancelled') return;
      const ad = !!ev.start.date, desc = ev.description || '';
      if (ev.recurringEventId) masters[ev.recurringEventId] = 1;
      const g = {
        id: ev.id, m: ev.recurringEventId || '', ad: ad,
        s: ad ? ev.start.date : ev.start.dateTime, e: ad ? ev.end.date : ev.end.dateTime,
        desc: desc.slice(0, MAX_DESC), dt: desc.length > MAX_DESC, loc: ev.location || '', col: ev.colorId || '',
        rem: ev.reminders && !ev.reminders.useDefault ? (ev.reminders.overrides || []).map(x => ({ m: x.method, n: x.minutes })) : null,
        att: (ev.attendees || []).filter(a => !a.self && !a.resource).map(a => a.email),
        tr: ev.transparency || '', vis: ev.visibility || ''
      };
      const base = { title: ev.summary || '(No title)', cal: name, cid: cid, c: (ev.colorId && ecol[ev.colorId]) || calColor, loc: (ev.location || '').slice(0, 80), u: ev.iCalUID || ev.id, g: g };
      if (ad) emit(base, new Date(ev.start.date + 'T00:00:00'), new Date(ev.end.date + 'T00:00:00'), true);
      else emit(base, new Date(ev.start.dateTime), new Date(ev.end.dateTime), false);
    });
    token = r.nextPageToken;
  } while (token);
  // Repeat rules live on the series, not on each occurrence.
  Object.keys(masters).forEach(m => { try { const me = Calendar.Events.get(cid, m); if (me.recurrence) rec[m] = me.recurrence; } catch (e) { } });
}

// ---------- hub outbox → Google Calendar ----------
function push() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;   // a sync is running; the next minute picks it up
  try {
    const r = call_(docUrl_('calOut') + '?pageSize=50');
    if (r.code !== 200) throw new Error('Reading the hub outbox failed (' + r.code + '): ' + r.body);
    const docs = (JSON.parse(r.body).documents || []).map(d => ({ id: d.name.split('/').pop(), o: fromFv_({ mapValue: { fields: d.fields || {} } }) }))
      .filter(d => d.o.state === 'pending').sort((a, b) => (a.o.ts || 0) - (b.o.ts || 0));
    if (!docs.length) return;
    docs.forEach(d => {
      try { apply_(d.o); call_(docUrl_('calOut/' + d.id), { method: 'delete' }); }
      catch (e) {
        console.warn('Outbox ' + d.id + ': ' + e.message);
        call_(docUrl_('calOut/' + d.id) + '?updateMask.fieldPaths=state&updateMask.fieldPaths=err', { method: 'patch', contentType: 'application/json', payload: JSON.stringify({ fields: { state: fv_('error'), err: fv_(String(e.message).slice(0, 300)) } }) });
      }
    });
    syncNow_();
  } finally { lock.releaseLock(); }
}

function apply_(o) {
  const cal = famId_(), tz = Session.getScriptTimeZone(), ev = o.ev || {};
  const opt = { sendUpdates: o.mail ? 'all' : 'none' };
  const series = !!o.mid;
  if (o.op === 'add') { Calendar.Events.insert(fill_({}, ev, tz, true), cal, opt); return; }

  if (o.op === 'del') {
    if (!series || o.scope === 'one') { Calendar.Events.remove(cal, o.eid, opt); return; }
    const m = Calendar.Events.get(cal, o.mid);
    if (o.scope === 'all' || firstOf_(m, o.os)) { Calendar.Events.remove(cal, o.mid, opt); return; }
    m.recurrence = cut_(m.recurrence, o.os, !!m.start.date, tz);
    Calendar.Events.update(m, cal, o.mid, opt); return;
  }

  // edit
  if (!series) { Calendar.Events.update(fill_(Calendar.Events.get(cal, o.eid), ev, tz, true), cal, o.eid, opt); return; }
  if (o.scope === 'one') { Calendar.Events.update(fill_(Calendar.Events.get(cal, o.eid), ev, tz, false), cal, o.eid, opt); return; }
  const m = Calendar.Events.get(cal, o.mid);
  if (o.scope === 'all' || firstOf_(m, o.os)) {
    Calendar.Events.update(fill_(m, shift_(m, ev, o.os, tz), tz, true), cal, o.mid, opt); return;
  }
  // This and following: end the old series just before this occurrence, start a new one here.
  m.recurrence = cut_(m.recurrence, o.os, !!m.start.date, tz);
  Calendar.Events.update(m, cal, o.mid, opt);
  Calendar.Events.insert(fill_({}, ev, tz, true), cal, opt);
}

// Copies the hub's form onto a Calendar API event resource.
function fill_(r, ev, tz, withRec) {
  r.summary = ev.title || '';
  r.location = ev.loc || '';
  if (ev.desc !== null && ev.desc !== undefined) r.description = ev.desc;
  r.start = ev.ad ? { date: ev.s } : { dateTime: ev.s + 'T' + ev.sT + ':00', timeZone: tz };
  r.end = ev.ad ? { date: ev.e } : { dateTime: ev.e + 'T' + ev.eT + ':00', timeZone: tz };
  if (ev.col) r.colorId = ev.col; else delete r.colorId;
  r.reminders = ev.rem ? { useDefault: false, overrides: ev.rem.map(x => ({ method: x.m, minutes: x.n })) } : { useDefault: true };
  const keep = {}; (r.attendees || []).forEach(a => { keep[String(a.email).toLowerCase()] = a; });
  r.attendees = (r.attendees || []).filter(a => a.self || a.resource)
    .concat((ev.att || []).map(e => keep[e.toLowerCase()] || { email: e }));
  r.transparency = ev.tr || 'opaque';
  r.visibility = ev.vis || 'default';
  if (withRec) { if (ev.rec && ev.rec.length) r.recurrence = ev.rec; else delete r.recurrence; }
  return r;
}

const ms_ = (s, tz) => s.length === 10 ? Utilities.parseDate(s, tz, 'yyyy-MM-dd').getTime() : new Date(s).getTime();
function firstOf_(m, os) { return ms_(m.start.date || m.start.dateTime, Session.getScriptTimeZone()) === ms_(os, Session.getScriptTimeZone()); }

// "All events": move the whole series by however far this occurrence moved.
function shift_(m, ev, os, tz) {
  const fmt = (t, f) => Utilities.formatDate(new Date(t), tz, f);
  const out = Object.assign({}, ev);
  const mStart = ms_(m.start.date || m.start.dateTime, tz);
  if (ev.ad) {
    const days = Math.round((ms_(ev.s, tz) - ms_(os.slice(0, 10), tz)) / 864e5), len = Math.round((ms_(ev.e, tz) - ms_(ev.s, tz)) / 864e5);
    const ns = mStart + days * 864e5 + 432e5;   // noon, so daylight-saving changes can't tip it into another day
    out.s = fmt(ns, 'yyyy-MM-dd'); out.e = fmt(ns + len * 864e5, 'yyyy-MM-dd');
  } else {
    const nStart = ms_(ev.s + 'T' + ev.sT + ':00', tz), nEnd = ms_(ev.e + 'T' + ev.eT + ':00', tz);
    const ns = mStart + (nStart - ms_(os, tz));
    out.s = fmt(ns, 'yyyy-MM-dd'); out.sT = fmt(ns, 'HH:mm'); out.e = fmt(ns + nEnd - nStart, 'yyyy-MM-dd'); out.eT = fmt(ns + nEnd - nStart, 'HH:mm');
  }
  return out;
}

// Ends a repeat rule just before the occurrence at `os`.
function cut_(rules, os, allDay, tz) {
  const until = allDay ? Utilities.formatDate(new Date(ms_(os.slice(0, 10), tz) - 432e5), tz, 'yyyyMMdd')
    : Utilities.formatDate(new Date(ms_(os, tz) - 1000), 'UTC', "yyyyMMdd'T'HHmmss'Z'");
  return (rules || []).map(r => r.indexOf('RRULE:') === 0 ? r.replace(/;(UNTIL|COUNT)=[^;]*/g, '') + ';UNTIL=' + until : r);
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

function fromFv_(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFv_);
  if ('mapValue' in v) { const o = {}, f = v.mapValue.fields || {}; Object.keys(f).forEach(k => { o[k] = fromFv_(f[k]); }); return o; }
  return null;
}
