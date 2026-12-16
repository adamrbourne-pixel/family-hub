// Family Hub: add / edit / delete a Google Calendar event, with the same options as Google's own editor.
// The hub never talks to Google directly. onSave gets an outbox entry that the Apps Script applies.

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const dk = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const tk = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
const pd = s => new Date(s + 'T12:00');
const addD = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return dk(d); };
const wd = s => pd(s).getDay();
const nth = s => Math.ceil(pd(s).getDate() / 7);
const isLast = s => pd(addD(s, 7)).getMonth() !== pd(s).getMonth();
const at = (d, t) => new Date(d + 'T' + (t || '00:00')).getTime();
const WDS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const WDN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORD = ['first', 'second', 'third', 'fourth', 'fifth'];
const UNITS = [['minutes', 1], ['hours', 60], ['days', 1440], ['weeks', 10080]];
const FREQ = [['DAILY', 'day'], ['WEEKLY', 'week'], ['MONTHLY', 'month'], ['YEARLY', 'year']];

// ---------- repeat rules (RFC 5545 RRULE, as Google stores them) ----------
const blank = () => ({ freq: 'WEEKLY', interval: 1, days: [], mon: 'day', end: 'never', until: '', count: 13 });
const PRESETS = {
  daily: () => ({ freq: 'DAILY' }), weekly: s => ({ freq: 'WEEKLY', days: [wd(s)] }), monthly: () => ({ freq: 'MONTHLY', mon: 'nth' }),
  monthlyLast: () => ({ freq: 'MONTHLY', mon: 'last' }), yearly: () => ({ freq: 'YEARLY' }), weekdays: () => ({ freq: 'WEEKLY', days: [1, 2, 3, 4, 5] })
};
function untilDate(u) {
  const m = u.match(/^(\d{4})(\d\d)(\d\d)(T(\d\d)(\d\d)(\d\d)Z)?$/); if (!m) return '';
  return m[4] ? dk(new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[5], +m[6], +m[7]))) : `${m[1]}-${m[2]}-${m[3]}`;
}
// Returns null for anything the form can't show faithfully; the editor then keeps the rule as it is.
function parseRule(r, sd) {
  const p = {}; r.replace(/^RRULE:/, '').split(';').forEach(kv => { const i = kv.indexOf('='); if (i > 0) p[kv.slice(0, i)] = kv.slice(i + 1); });
  if (Object.keys(p).some(k => ['FREQ', 'INTERVAL', 'BYDAY', 'BYMONTHDAY', 'BYMONTH', 'COUNT', 'UNTIL', 'WKST'].indexOf(k) < 0)) return null;
  const c = blank(); c.freq = p.FREQ; c.interval = +(p.INTERVAL || 1);
  if (!FREQ.some(f => f[0] === c.freq) || !(c.interval >= 1)) return null;
  if (p.BYMONTH && !(c.freq === 'YEARLY' && +p.BYMONTH === pd(sd).getMonth() + 1)) return null;
  if (p.BYMONTHDAY && !(c.freq !== 'DAILY' && c.freq !== 'WEEKLY' && +p.BYMONTHDAY === pd(sd).getDate())) return null;
  if (p.BYDAY) {
    const ds = p.BYDAY.split(',');
    if (c.freq === 'WEEKLY') { if (ds.some(d => WDS.indexOf(d) < 0)) return null; c.days = ds.map(d => WDS.indexOf(d)); }
    else if (c.freq === 'MONTHLY' && ds.length === 1) {
      const m = ds[0].match(/^(-?\d)(\w\w)$/); if (!m || WDS.indexOf(m[2]) !== wd(sd)) return null;
      if (m[1] === '-1' && isLast(sd)) c.mon = 'last'; else if (+m[1] === nth(sd)) c.mon = 'nth'; else return null;
    } else return null;
  }
  if (p.COUNT) { c.end = 'after'; c.count = +p.COUNT; }
  if (p.UNTIL) { c.end = 'on'; c.until = untilDate(p.UNTIL); if (!c.until) return null; }
  return c;
}
function buildRule(c, sd, ad) {
  let r = 'RRULE:FREQ=' + c.freq + (c.interval > 1 ? ';INTERVAL=' + c.interval : '');
  if (c.freq === 'WEEKLY') r += ';BYDAY=' + (c.days.length ? c.days : [wd(sd)]).slice().sort().map(i => WDS[i]).join(',');
  if (c.freq === 'MONTHLY' && c.mon !== 'day') r += ';BYDAY=' + (c.mon === 'last' ? '-1' : nth(sd)) + WDS[wd(sd)];
  if (c.end === 'after') r += ';COUNT=' + Math.max(1, c.count | 0);
  if (c.end === 'on' && c.until) r += ';UNTIL=' + (ad ? c.until.replace(/-/g, '') : new Date(c.until + 'T23:59:59').toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''));
  return r;
}
const full = c => Object.assign(blank(), c);
const presetOf = (c, sd) => Object.keys(PRESETS).find(k => (k !== 'monthlyLast' || isLast(sd)) && buildRule(full(PRESETS[k](sd)), sd) === buildRule(c, sd)) || 'custom';
function repeatOptions(S) {
  const s = S.sd, o = [['none', 'Does not repeat'], ['daily', 'Daily'], ['weekly', 'Weekly on ' + WDN[wd(s)]], ['monthly', `Monthly on the ${ORD[nth(s) - 1]} ${WDN[wd(s)]}`]];
  if (isLast(s)) o.push(['monthlyLast', 'Monthly on the last ' + WDN[wd(s)]]);
  o.push(['yearly', 'Annually on ' + pd(s).toLocaleDateString([], { month: 'long', day: 'numeric' })], ['weekdays', 'Every weekday (Monday to Friday)'], ['custom', 'Custom…']);
  if (S.keepRaw) o.push(['keep', 'Keep current repeat (set in Google Calendar)']);
  return o;
}

// ---------- state ----------
function fromItem(o) {
  const g = o.item && o.item.g;
  if (!g) {
    const now = new Date(), sd = o.date || dk(now);
    let s = new Date(sd + 'T09:00');
    if (sd === dk(now)) { s = new Date(now); s.setMinutes(0, 0, 0); s.setHours(s.getHours() + 1); }
    const e = new Date(s.getTime() + 36e5);
    return { title: '', ad: false, sd: dk(s), sT: tk(s), ed: dk(e), eT: tk(e), loc: '', desc: '', dt: false, col: '', rem: null, att: [], tr: '', vis: '', mail: true, rec: 'none', c: blank(), ex: [], keepRaw: null, orig: [], rec0: 'none' };
  }
  const S = { title: o.item.title === '(No title)' ? '' : o.item.title, ad: g.ad, loc: g.loc, desc: g.desc, dt: !!g.dt, col: g.col, rem: g.rem ? g.rem.map(r => ({ ...r })) : null, att: (g.att || []).slice(), tr: g.tr, vis: g.vis, mail: true };
  if (g.ad) { S.sd = g.s; S.ed = addD(g.e, -1); S.sT = '09:00'; S.eT = '10:00'; }
  else { const s = new Date(g.s), e = new Date(g.e); S.sd = dk(s); S.sT = tk(s); S.ed = dk(e); S.eT = tk(e); }
  const rules = o.rules || [];
  S.orig = rules; S.ex = rules.filter(r => r.indexOf('RRULE:') !== 0); S.c = blank(); S.keepRaw = null;
  const rr = rules.filter(r => r.indexOf('RRULE:') === 0);
  if (!g.m) S.rec = 'none';
  else if (!rules.length) { S.keepRaw = []; S.rec = 'keep'; }   // series rule not synced yet: leave it alone
  else {
    const c = rr.length === 1 && !rules.some(r => /^(RDATE|EXRULE)/.test(r)) ? parseRule(rr[0], S.sd) : null;
    if (c) { S.c = c; S.rec = presetOf(c, S.sd); } else { S.keepRaw = rules; S.rec = 'keep'; }
  }
  S.rec0 = S.rec; S.c0 = JSON.stringify(S.c); S.sd0 = S.sd;
  return S;
}
function recOut(S) {
  if (S.rec === 'none') return [];
  if (S.rec === 'keep') return S.keepRaw;
  // Untouched: send Google's own rule back exactly as it was.
  if (S.orig.length && S.rec === S.rec0 && S.sd === S.sd0 && JSON.stringify(S.c) === S.c0) return S.orig;
  const c = S.rec === 'custom' ? S.c : full(PRESETS[S.rec](S.sd));
  return [buildRule(c, S.sd, S.ad)].concat(S.ex);
}

// ---------- view ----------
const remRow = (r, i) => { const u = UNITS.slice().reverse().find(x => r.n && r.n % x[1] === 0) || UNITS[0];
  return `<div class="exrow"><select data-k="remM" data-i="${i}"><option value="popup" ${r.m !== 'email' ? 'selected' : ''}>Notification</option><option value="email" ${r.m === 'email' ? 'selected' : ''}>Email</option></select><input type="number" min="0" data-k="remN" data-i="${i}" value="${r.n / u[1]}"><select data-k="remU" data-i="${i}">${UNITS.map(x => `<option value="${x[1]}" ${x === u ? 'selected' : ''}>${x[0]}</option>`).join('')}</select><span>before</span><button type="button" class="mini no" data-x="remDel" data-i="${i}">✕</button></div>`; };

function view(o, S, err) {
  const c = S.c, rep = repeatOptions(S), edit = !!(o.item && o.item.g);
  const custom = S.rec !== 'custom' ? '' : `<div class="exbox"><div class="exrow"><span>Repeat every</span><input type="number" min="1" name="ci" value="${c.interval}"><select name="cf">${FREQ.map(f => `<option value="${f[0]}" ${c.freq === f[0] ? 'selected' : ''}>${f[1]}${c.interval > 1 ? 's' : ''}</option>`).join('')}</select></div>` +
    (c.freq === 'WEEKLY' ? '<div class="exrow wds">' + WDS.map((d, i) => `<label class="wd ${(c.days.length ? c.days : [wd(S.sd)]).indexOf(i) >= 0 ? 'on' : ''}"><input type="checkbox" name="cd" value="${i}" ${(c.days.length ? c.days : [wd(S.sd)]).indexOf(i) >= 0 ? 'checked' : ''}>${WDN[i][0]}</label>`).join('') + '</div>' : '') +
    (c.freq === 'MONTHLY' ? `<div class="exrow"><select name="cm"><option value="day" ${c.mon === 'day' ? 'selected' : ''}>Monthly on day ${pd(S.sd).getDate()}</option><option value="nth" ${c.mon === 'nth' ? 'selected' : ''}>Monthly on the ${ORD[nth(S.sd) - 1]} ${WDN[wd(S.sd)]}</option>${isLast(S.sd) ? `<option value="last" ${c.mon === 'last' ? 'selected' : ''}>Monthly on the last ${WDN[wd(S.sd)]}</option>` : ''}</select></div>` : '') +
    `<div class="exends"><b>Ends</b><label><input type="radio" name="ce" value="never" ${c.end === 'never' ? 'checked' : ''}> Never</label><label><input type="radio" name="ce" value="on" ${c.end === 'on' ? 'checked' : ''}> On <input type="date" name="cu" value="${esc(c.until || addD(S.sd, 90))}"></label><label><input type="radio" name="ce" value="after" ${c.end === 'after' ? 'checked' : ''}> After <input type="number" min="1" name="cc" value="${c.count}"> occurrences</label></div></div>`;
  const pal = Object.keys(o.palette || {});
  return `<div class="pk"><form class="exf" novalidate><div class="pkh"><h2>${edit ? 'Edit event' : 'New event'}</h2><button type="button" class="mini" data-x="close">Close</button></div>` +
    (err ? `<div class="banner">${esc(err)}</div>` : '') +
    `<input name="title" class="extitle" placeholder="Add title" value="${esc(S.title)}" maxlength="200">` +
    `<label class="excheck"><input type="checkbox" name="ad" ${S.ad ? 'checked' : ''}> All day</label>` +
    `<div class="exgrid"><label>Starts<span><input type="date" name="sd" value="${S.sd}">${S.ad ? '' : `<input type="time" name="sT" value="${S.sT}">`}</span></label><label>Ends<span><input type="date" name="ed" value="${S.ed}">${S.ad ? '' : `<input type="time" name="eT" value="${S.eT}">`}</span></label></div>` +
    `<label class="exlab">Repeat<select name="rec">${rep.map(r => `<option value="${r[0]}" ${S.rec === r[0] ? 'selected' : ''}>${esc(r[1])}</option>`).join('')}</select></label>` + custom +
    `<label class="exlab">Location<input name="loc" value="${esc(S.loc)}" placeholder="Add location"></label>` +
    `<label class="exlab">Description${S.dt ? ' <small>(too long to edit here — change it in Google Calendar)</small>' : ''}<textarea name="desc" rows="3" ${S.dt ? 'readonly' : ''} placeholder="Add description">${esc(S.desc)}</textarea></label>` +
    `<div class="exlab">Notifications<div class="exrow"><select name="remMode"><option value="def" ${!S.rem ? 'selected' : ''}>Calendar default</option><option value="custom" ${S.rem ? 'selected' : ''}>Custom</option></select></div>` +
    (S.rem ? S.rem.map(remRow).join('') + (S.rem.length < 5 ? '<button type="button" class="btn ghost" data-x="remAdd">+ Add notification</button>' : '') : '') + '</div>' +
    (pal.length ? `<div class="exlab">Color<div class="excols"><button type="button" class="exc ${!S.col ? 'on' : ''}" style="--c:${esc(o.calColor)}" data-x="col" data-v="" title="Calendar color"></button>${pal.map(id => `<button type="button" class="exc ${S.col === id ? 'on' : ''}" style="--c:${esc(o.palette[id])}" data-x="col" data-v="${esc(id)}"></button>`).join('')}</div></div>` : '') +
    `<div class="exlab">Guests<div class="exrow"><input type="email" name="guest" placeholder="Add guest email"><button type="button" class="btn ghost" data-x="gAdd">Add</button></div>${S.att.length ? '<div class="excols">' + S.att.map((a, i) => `<span class="exg">${esc(a)} <button type="button" class="mini" data-x="gDel" data-i="${i}">✕</button></span>`).join('') + `</div><label class="excheck"><input type="checkbox" name="mail" ${S.mail ? 'checked' : ''}> Email guests about this change</label>` : ''}</div>` +
    `<div class="exgrid"><label>Show as<select name="tr"><option value="" ${S.tr !== 'transparent' ? 'selected' : ''}>Busy</option><option value="transparent" ${S.tr === 'transparent' ? 'selected' : ''}>Free</option></select></label><label>Visibility<select name="vis">${[['', 'Default'], ['public', 'Public'], ['private', 'Private']].map(v => `<option value="${v[0]}" ${(S.vis === 'confidential' ? 'private' : S.vis === 'default' ? '' : S.vis) === v[0] ? 'selected' : ''}>${v[1]}</option>`).join('')}</select></label></div>` +
    `<p class="hint">Saves to ${esc(o.calName)} in Google Calendar, usually within a minute.</p>` +
    `<div class="exbtns">${edit ? '<button type="button" class="btn ghost no" data-x="del">Delete</button>' : '<span></span>'}<button class="btn">Save</button></div></form></div>`;
}
function scopeView(kind, recChanged) {
  const opts = [['one', 'This event'], ['following', 'This and following events'], ['all', 'All events']].filter(x => !(recChanged && x[0] === 'one'));
  return `<div class="pk"><form class="exf exscope"><div class="pkh"><h2>${kind === 'del' ? 'Delete recurring event' : 'Edit recurring event'}</h2><button type="button" class="mini" data-x="back">Back</button></div>` +
    opts.map((x, i) => `<label class="excheck"><input type="radio" name="scope" value="${x[0]}" ${i === 0 ? 'checked' : ''}> ${x[1]}</label>`).join('') +
    `<div class="exbtns"><span></span><button class="btn ${kind === 'del' ? 'no' : ''}">${kind === 'del' ? 'Delete' : 'OK'}</button></div></form></div>`;
}

// ---------- controller ----------
export function closeEventEditor() { const p = document.getElementById('evx'); if (p) p.remove(); }

export function openEventEditor(o) {
  closeEventEditor();
  const S = fromItem(o), g = o.item && o.item.g;
  const el = document.createElement('div'); el.id = 'evx';
  let err = '', step = null;   // step: null = form, 'edit' / 'del' = asking which occurrences
  const draw = () => { el.innerHTML = step ? scopeView(step, JSON.stringify(recOut(S)) !== JSON.stringify(S.orig)) : view(o, S, err); };
  const read = () => {
    const f = el.querySelector('form'); if (!f || step) return;
    const v = n => { const i = f.elements[n]; return i ? i.value : undefined; };
    const before = { sd: S.sd, sT: S.sT, ed: S.ed, eT: S.eT, ad: S.ad };
    S.title = v('title'); S.ad = f.elements.ad.checked; S.sd = v('sd') || S.sd; S.ed = v('ed') || S.ed;
    if (v('sT') !== undefined) S.sT = v('sT') || S.sT; if (v('eT') !== undefined) S.eT = v('eT') || S.eT;
    // Moving the start keeps the length, like Google does.
    if (S.sd !== before.sd || S.sT !== before.sT) {
      if (S.ad || before.ad) { const days = Math.round((pd(before.ed) - pd(before.sd)) / 864e5); S.ed = addD(S.sd, days); }
      else { const len = at(before.ed, before.eT) - at(before.sd, before.sT), e = new Date(at(S.sd, S.sT) + len); S.ed = dk(e); S.eT = tk(e); }
    }
    const rec = v('rec');
    if (rec === 'custom' && S.rec !== 'custom') S.c = S.rec !== 'none' && S.rec !== 'keep' ? full(PRESETS[S.rec](S.sd)) : full({ freq: 'WEEKLY', days: [wd(S.sd)] });
    S.rec = rec;
    if (S.rec === 'custom' && f.elements.ci) {
      S.c.interval = Math.max(1, parseInt(v('ci')) || 1); S.c.freq = v('cf');
      if (f.elements.cd) S.c.days = [...f.querySelectorAll('[name=cd]:checked')].map(i => +i.value);
      if (f.elements.cm) S.c.mon = v('cm');
      S.c.end = (f.querySelector('[name=ce]:checked') || {}).value || 'never'; S.c.until = v('cu'); S.c.count = Math.max(1, parseInt(v('cc')) || 1);
    }
    S.loc = v('loc'); if (!S.dt) S.desc = v('desc');
    const rm = v('remMode');
    if (rm === 'def') S.rem = null;
    else { if (!S.rem) S.rem = [{ m: 'popup', n: 10 }];
      f.querySelectorAll('[data-k=remN]').forEach(i => { const k = +i.dataset.i, u = +f.querySelector(`[data-k=remU][data-i="${k}"]`).value; S.rem[k].n = Math.min(40320, Math.max(0, Math.round((+i.value || 0) * u))); S.rem[k].m = f.querySelector(`[data-k=remM][data-i="${k}"]`).value; }); }
    if (f.elements.mail) S.mail = f.elements.mail.checked;
    S.tr = v('tr'); S.vis = v('vis');
  };
  const check = () => {
    if (S.ad ? S.ed < S.sd : at(S.ed, S.eT) <= at(S.sd, S.sT)) return 'The end has to be after the start.';
    if (S.rec === 'custom' && S.c.end === 'on' && (!S.c.until || S.c.until < S.sd)) return 'Pick an end date for the repeat that comes after the start.';
    return '';
  };
  const evOut = () => ({ title: S.title.trim(), ad: S.ad, s: S.sd, sT: S.ad ? '' : S.sT, e: S.ad ? addD(S.ed, 1) : S.ed, eT: S.ad ? '' : S.eT, loc: S.loc.trim(), desc: S.dt ? null : S.desc, col: S.col, rem: S.rem, att: S.att, tr: S.tr, vis: S.vis, rec: recOut(S) });
  const finish = (op, scope) => {
    const out = { op, scope: scope || 'all', eid: g ? g.id : '', mid: g ? g.m : '', os: g ? g.s : '', mail: S.att.length ? S.mail : false };
    if (op !== 'del') out.ev = evOut();
    closeEventEditor(); o.onSave(out);
  };
  const save = () => {
    read(); err = check(); if (err) { draw(); el.querySelector('.pk').scrollTop = 0; return; }
    if (g && g.m) { step = 'edit'; draw(); return; }
    finish(g ? 'edit' : 'add');
  };

  el.addEventListener('click', e => {
    if (e.target === el) return closeEventEditor();
    const b = e.target.closest('[data-x]'); if (!b) return;
    const x = b.dataset.x, i = +b.dataset.i;
    if (x === 'close') return closeEventEditor();
    if (x === 'back') { step = null; draw(); return; }
    read();
    if (x === 'remAdd') S.rem.push({ m: 'popup', n: 30 });
    if (x === 'remDel') { S.rem.splice(i, 1); if (!S.rem.length) S.rem = null; }
    if (x === 'col') S.col = b.dataset.v;
    if (x === 'gAdd') { const inp = el.querySelector('[name=guest]'), a = inp.value.trim().toLowerCase(); if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a) && S.att.indexOf(a) < 0) S.att.push(a); }
    if (x === 'gDel') S.att.splice(i, 1);
    if (x === 'del') {
      if (g.m) { step = 'del'; draw(); return; }
      if (b.dataset.armed) return finish('del');
      b.dataset.armed = '1'; b.textContent = 'Tap again to delete'; return;
    }
    draw();
  });
  // Structural choices redraw the form; typing doesn't.
  el.addEventListener('change', e => { if (!step && e.target.matches('[name=ad],[name=rec],[name=remMode],[name=cf],[name=sd],[name=sT],[name=ci],[name=cd]')) { read(); draw(); } });
  el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.name === 'guest') { e.preventDefault(); el.querySelector('[data-x=gAdd]').click(); } });
  el.addEventListener('submit', e => {
    e.preventDefault();
    if (!step) return save();
    const scope = (el.querySelector('[name=scope]:checked') || {}).value || 'all';
    finish(step === 'del' ? 'del' : 'edit', scope);
  });
  draw(); document.body.appendChild(el);
  if (!g) { const t = el.querySelector('[name=title]'); if (t) t.focus(); }
}

// Exposed for tests.
export const _t = { parseRule, buildRule, presetOf, fromItem, recOut, untilDate };
