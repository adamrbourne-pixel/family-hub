// Family Hub: multi-family version on Firebase (Google sign-in + Firestore).
import { firebaseConfig } from './firebase-config.js';
import { ico, openPicker, KID_GROUPS, CHORE_GROUPS, REWARD_GROUPS } from './icons.js';
import { openEventEditor, closeEventEditor } from './event-editor.js';
import { LEVELS, START, TOP, REASONS, levelIdx, keepDays, celebrate } from './color-chart.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { initializeFirestore, getFirestore, persistentLocalCache, persistentMultipleTabManager, doc, collection, getDoc, setDoc, updateDoc, deleteDoc, addDoc, onSnapshot, query, where, orderBy, limit, writeBatch, runTransaction, serverTimestamp, Timestamp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const fbApp = initializeApp(firebaseConfig);
const auth = getAuth(fbApp);
let db;
try { db = initializeFirestore(fbApp, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
catch (e) { db = getFirestore(fbApp); }

// ---------- helpers ----------
const $ = s => document.querySelector(s);
const root = $('#root');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ss = { get(k) { try { return sessionStorage.getItem(k) } catch (e) { return null } }, set(k, v) { try { sessionStorage.setItem(k, v) } catch (e) { } } };
const ls = { get(k) { try { return localStorage.getItem(k) } catch (e) { return null } }, set(k, v) { try { localStorage.setItem(k, v) } catch (e) { } } };
const uid = () => Math.random().toString(36).slice(2, 9);
const pad = n => String(n).padStart(2, '0');
const dkey = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => dkey(new Date());
const fmtTime = d => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const KID_COLORS = ['#ef4444', '#a855f7', '#f59e0b', '#10b981', '#ec4899', '#3b82f6', '#14b8a6', '#f97316'];
function toast(m) { const t = $('#toast'); if (!t) return; t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600); }
function errMsg(e) {
  const c = (e && e.code) || '';
  if (c === 'permission-denied') return "That isn't allowed for your account.";
  if (c === 'unavailable') return 'Offline. Try again when connected.';
  if (c === 'auth/popup-closed-by-user') return 'Sign-in was closed.';
  if (c === 'auth/unauthorized-domain') return 'This web address is not authorized in Firebase yet (see setup step 4).';
  return (e && e.message) || 'Something went wrong.';
}

// ---------- state ----------
let USER = null, HID = null, ME = null, unsubs = [], mode = 'loading', gateErr = '', busy = false;
const D = { hh: {}, cfg: { cooks: [], flex: [], rewards: [] }, kids: [], req: [], meals: {}, groceries: [], honey: [], history: [], members: [], pinHash: undefined, events: [], evCals: [], evUpdated: null, evLoaded: false, calOut: [], fam: '', rec: {}, ecol: {} };
let selKid = ss.get('fh_kid'), mgKid = ss.get('fh_mg');
let calView = ss.get('fh_cal') === 'week' ? 'week' : 'day', dayOff = 0, mealOff = 0, pinBuf = '';
const STORES = ['Kroger', 'Costco', 'Other'];
let gStore = ss.get('fh_store'); if (gStore !== 'All' && STORES.indexOf(gStore) < 0) gStore = 'All';
const joinCode = (new URLSearchParams(location.search).get('join') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
let copyText = '', hFor = ss.get('fh_hfor') || 'Either', shownCode = null, armed = null, installEvt = null, pruned = false, needRender = false, lastDay = today();

const isParent = () => ME && ME.role === 'parent';
const isTeen = () => ME && ME.role === 'teen';
const hp = (...p) => doc(db, 'households', HID, ...p);
const hc = (...p) => collection(db, 'households', HID, ...p);
const kidOf = id => D.kids.find(k => k.id === id);
const choresOf = k => (k && k.chores) || [];
const choresOn = (k, date) => { const wd = new Date(date + 'T12:00').getDay(); return choresOf(k).filter(c => !c.days || !c.days.length || c.days.indexOf(wd) >= 0); };
const todayChores = k => choresOn(k, today());
const pending = () => D.req.filter(r => r.status === 'pending');
const st = (date, kid, ref) => { const r = D.req.find(r => r.type === 'chore' && !r.flex && r.date === date && r.kid === kid && r.ref === ref); return r ? r.status : null; };
const flexOwner = fid => { const t = today(); const r = D.req.find(r => r.type === 'chore' && r.flex && r.date === t && r.ref === fid); return r ? { kid: r.kid, name: r.kidName, st: r.status, id: r.id } : null; };
const held = (k, cur) => pending().filter(p => p.type === 'reward' && p.kid === k.id && (p.cur || 'silver') === cur).reduce((a, p) => a + (p.cost || 0), 0);
const avail = (k, cur) => (cur === 'gold' ? (k.gold || 0) : (k.balance || 0)) - held(k, cur || 'silver');
const cooks = () => D.cfg.cooks || [];
const color = w => { const k = D.kids.find(k => k.name === w); if (k) return k.color; const c = cooks().find(c => c.name === w); return c ? c.color : (w === 'Either' ? '#f97316' : '#999'); };
const unlockKey = () => 'fh_unlock_' + HID;
const unlocked = () => +(ss.get(unlockKey()) || 0) > Date.now();
const saverOn = () => { const v = ls.get('fh_saver'); return v === null ? isParent() : v === '1'; };
async function hashPin(p) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(HID + ':' + p)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
function pruneDays(m) { const cut = dkey(new Date(Date.now() - 21 * 864e5)); const o = {}; Object.keys(m || {}).forEach(k => { if (k >= cut) o[k] = 1; }); return o; }
function log(text) { return addDoc(hc('history'), { ts: Date.now(), text }); }

// ---------- auth & household ----------
getRedirectResult(auth).catch(e => { gateErr = errMsg(e); render(); });

onAuthStateChanged(auth, async u => {
  stopListening(); USER = u; HID = null; ME = null;
  if (!u) { mode = 'signin'; render(); return; }
  mode = 'loading'; render();
  try {
    const us = await getDoc(doc(db, 'users', u.uid));
    const hid = us.exists() ? us.data().hid : null;
    if (hid) {
      try { const ms = await getDoc(doc(db, 'households', hid, 'members', u.uid)); if (ms.exists()) { enter(hid, ms.data()); return; } } catch (e) { }
    }
  } catch (e) { gateErr = errMsg(e); }
  mode = 'onboard'; render();
});

function enter(hid, member) {
  HID = hid; ME = member; mode = 'app'; gateErr = ''; pruned = false;
  if (isTeen()) selKid = ME.kidId;
  listen(); render(); startWake();
}

function stopListening() { closeEventEditor(); unsubs.forEach(u => { try { u() } catch (e) { } }); unsubs = []; Object.assign(D, { hh: {}, cfg: { cooks: [], flex: [], rewards: [] }, kids: [], req: [], meals: {}, groceries: [], honey: [], history: [], members: [], pinHash: undefined, events: [], evCals: [], evUpdated: null, evLoaded: false, calOut: [], fam: '', rec: {}, ecol: {} }); }

function listen() {
  const on = (ref, fn) => unsubs.push(onSnapshot(ref, fn, err => {
    console.error(err);
    if (err.code === 'permission-denied' && mode === 'app') { stopListening(); mode = 'onboard'; gateErr = 'You no longer have access to that household.'; render(); }
  }));
  const rows = s => s.docs.map(d => ({ id: d.id, ...d.data() }));
  on(hp(), s => { D.hh = s.data() || {}; go(); });
  on(hp('events', isParent() ? 'all' : 'shared'), s => { const x = s.data() || {}; D.events = x.items || []; D.evCals = x.cals || []; D.evUpdated = x.updated && x.updated.toMillis ? x.updated.toMillis() : null; D.evLoaded = s.exists(); D.fam = x.fam || ''; D.rec = x.rec || {}; D.ecol = x.ecol || {}; go(); });
  on(hp('config', 'main'), s => { const c = s.data() || {}; D.cfg = { cooks: c.cooks || [], flex: c.flex || [], rewards: c.rewards || [], calHidden: c.calHidden || [], color: c.color || {} }; go(); });
  on(query(hc('meals'), where('date', '>=', dkey(new Date(Date.now() - 21 * 864e5)))), s => { D.meals = {}; s.forEach(d => { D.meals[d.id] = d.data(); }); go(); });
  on(hc('groceries'), s => { D.groceries = rows(s).sort((a, b) => (a.ts || 0) - (b.ts || 0)); go(); });
  if (isParent()) {
    on(hc('kids'), s => { const was = D.kids; D.kids = rows(s).sort((a, b) => (a.order || 0) - (b.order || 0)); go(); dragonWatch(was); });
    on(hc('requests'), s => { D.req = rows(s).sort((a, b) => (a.ts || 0) - (b.ts || 0)); pruneOld(); go(); });
    on(hc('honey'), s => { D.honey = rows(s).sort((a, b) => (a.ts || 0) - (b.ts || 0)); go(); });
    on(query(hc('history'), orderBy('ts', 'desc'), limit(40)), s => { D.history = rows(s); go(); });
    on(hc('members'), s => { D.members = rows(s); go(); });
    on(hp('private', 'pin'), s => { D.pinHash = s.exists() ? s.data().hash : null; go(); });
    // Own error handler: until the new rules are published this is refused, and that mustn't sign anyone out.
    unsubs.push(onSnapshot(hc('calOut'), s => { D.calOut = rows(s).sort((a, b) => (a.ts || 0) - (b.ts || 0)); go(); }, err => console.warn('Calendar outbox:', err.code)));
  } else {
    on(hp('kids', ME.kidId), s => { D.kids = s.exists() ? [{ id: s.id, ...s.data() }] : []; go(); });
    let a = [], b = [];
    const merge = () => { const m = new Map(); a.concat(b).forEach(r => m.set(r.id, r)); D.req = [...m.values()].sort((x, y) => (x.ts || 0) - (y.ts || 0)); go(); };
    on(query(hc('requests'), where('kid', '==', ME.kidId)), s => { a = rows(s); merge(); });
    on(query(hc('requests'), where('flex', '==', true)), s => { b = rows(s); merge(); });
  }
}

async function pruneOld() {
  if (pruned || !isParent()) return; pruned = true;
  const cut = dkey(new Date(Date.now() - 3 * 864e5));
  const old = D.req.filter(r => r.status === 'approved' && r.date < cut).slice(0, 400);
  if (!old.length) return;
  const b = writeBatch(db); old.forEach(r => b.delete(hp('requests', r.id)));
  try { await b.commit(); } catch (e) { console.warn(e); }
}

async function doSignIn() {
  const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
  try { await signInWithPopup(auth, p); }
  catch (e) {
    if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') await signInWithRedirect(auth, p);
    else throw e;
  }
}

async function createHousehold(fd) {
  const name = String(fd.get('hname') || '').trim(), you = String(fd.get('you') || '').trim(), pin = String(fd.get('pin') || '');
  if (!name || !you) throw new Error('Fill in both names.');
  if (!/^[0-9]{4}$/.test(pin)) throw new Error('PIN must be 4 digits.');
  const hid = doc(collection(db, 'households')).id;
  const b = writeBatch(db);
  b.set(doc(db, 'households', hid), { name, createdBy: USER.uid, createdAt: serverTimestamp() });
  b.set(doc(db, 'households', hid, 'members', USER.uid), { role: 'parent', kidId: '', invite: '', name: you, email: USER.email || '', joined: Date.now() });
  b.set(doc(db, 'users', USER.uid), { hid });
  await b.commit();
  HID = hid;
  const b2 = writeBatch(db);
  b2.set(doc(db, 'households', hid, 'config', 'main'), { cooks: [{ name: you, color: '#64748b' }], flex: [], rewards: [] });
  b2.set(doc(db, 'households', hid, 'private', 'pin'), { hash: await hashPin(pin) });
  await b2.commit();
  enter(hid, { role: 'parent', kidId: '', name: you });
}

async function joinHousehold(fd) {
  const code = String(fd.get('code') || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), you = String(fd.get('you') || '').trim();
  if (!code || !you) throw new Error('Enter the code and your name.');
  let inv;
  try { const s = await getDoc(doc(db, 'invites', code)); if (!s.exists()) throw 0; inv = s.data(); }
  catch (e) { throw new Error("That code didn't work. Check it, or ask for a new one."); }
  if (inv.expiresAt && inv.expiresAt.toMillis() < Date.now()) throw new Error('That code has expired. Ask for a new one.');
  const m = { role: inv.role, kidId: inv.kidId || '', invite: code, name: you, email: USER.email || '', joined: Date.now() };
  const b = writeBatch(db);
  b.set(doc(db, 'households', inv.hid, 'members', USER.uid), m);
  b.set(doc(db, 'users', USER.uid), { hid: inv.hid });
  b.delete(doc(db, 'invites', code));
  await b.commit();
  enter(inv.hid, m);
}

// ---------- views ----------
const GC = '<span class="coin g"></span>';
const coinify = s => s.replace(/🪙/g, '<span class="coin s"></span>');
const V = {};
const evColor = c => /^#[0-9a-fA-F]{3,8}$/.test(c || '') ? c : '#999';
const calHidden = () => D.cfg.calHidden || [];
// Hidden calendars drop out; an event that sits on two visible calendars shows once.
// Prefers the family-calendar copy (the editable one). Changes waiting in the outbox show with ⏳.
const famCal = () => D.evCals.find(c => c.id === D.fam) || { name: 'the family calendar', c: '#999' };
const canAddEv = () => isParent() && !!D.fam;
const opHits = (o, e) => e.g && (o.scope === 'one' || !o.mid ? e.g.id === o.eid : e.g.m === o.mid && (o.scope === 'all' || e.g.s >= o.os));
const hhmm = t => new Date('2000-01-01T' + t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const evOn = date => {
  const hid = calHidden(), out = [], at = {};
  D.events.forEach(e => {
    if (e.d !== date || (e.cid && hid.indexOf(e.cid) >= 0)) return;
    if (e.u && at[e.u] !== undefined) { if (e.g && !out[at[e.u]].g) out[at[e.u]] = e; return; }
    if (e.u) at[e.u] = out.length; out.push(e);
  });
  const ops = D.calOut.filter(o => o.state !== 'error'), fc = famCal();
  const list = out.map(e => { const o = ops.find(o => o.op !== 'add' && opHits(o, e)); return o ? Object.assign({}, e, { pend: o.op }) : e; });
  ops.filter(o => o.op === 'add' && o.ev && o.ev.s === date).forEach(o => list.push({ title: o.ev.title || '(No title)', t: o.ev.ad ? '' : hhmm(o.ev.sT), s: o.ev.ad ? 0 : new Date(date + 'T' + o.ev.sT).getTime(), cal: fc.name, c: fc.c, loc: o.ev.loc, pend: 'add' }));
  return list.sort((a, b) => (a.s || 0) - (b.s || 0));
};
const evAttr = e => (e.g && !e.pend && isParent() ? ` tap" data-act="evOpen" data-v="${esc(e.g.id)}` : '') + (e.pend === 'del' ? ' pend del' : e.pend ? ' pend' : '');
const evT = e => (e.pend ? '⏳ ' : '') + esc(e.title);
const evDay = e => `<div class="dev${evAttr(e)}" style="--c:${evColor(e.c)}"><div class="dt">${e.t ? esc(e.t) : 'All day'}</div><div><div class="dn">${evT(e)}</div><div class="dw">${esc(e.cal)}${e.loc ? ' · ' + esc(e.loc) : ''}</div></div></div>`;
const evWeek = e => `<div class="ev${evAttr(e)}" style="--c:${evColor(e.c)}"><small>${e.t ? esc(e.t) : 'All day'}</small><div>${evT(e)}</div><i>${esc(e.cal)}</i></div>`;
const TABS_P = [['calendar', '📅', 'Calendar'], ['chores', '✅', 'Chores'], ['colors', '🌈', 'Colors'], ['rewards', '🎁', 'Rewards'], ['meals', '🍽️', 'Dinner'], ['groceries', '🛒', 'Groceries'], ['honey', '📝', 'Honey-do'], ['parent', '🔒', 'Parent']];
const TABS_T = TABS_P.filter(t => ['calendar', 'chores', 'rewards', 'meals', 'groceries'].indexOf(t[0]) >= 0);
const tabs = () => isParent() ? TABS_P : TABS_T;
const tab = () => { const h = location.hash.slice(1); return tabs().some(t => t[0] === h) ? h : 'calendar'; };
const noKids = () => `<section class="panel"><p class="empty">${isParent() ? 'No kids yet. Add them in the Parent tab under Family &amp; sharing.' : 'Your profile is not set up yet. Ask a parent.'}</p></section>`;
const visKids = () => isTeen() ? D.kids.filter(k => k.id === ME.kidId) : D.kids;
function curKid() { if (isTeen()) return kidOf(ME.kidId); if (!kidOf(selKid) && D.kids[0]) selKid = D.kids[0].id; return kidOf(selKid); }

function goldHint(k) {
  const t = today(), n = todayChores(k).length; if (!n) return '';
  if (k.goldDays && k.goldDays[t]) return `<div class="ghint got">${GC} Gold coin earned today. Great job!</div>`;
  return `<div class="ghint">Finish all ${n} of today's chores to earn a ${GC} gold coin</div>`;
}
function kidStrip(m) {
  if (isTeen()) return '';
  const t = today();
  return '<div class="kids">' + D.kids.map(k => { const ch = todayChores(k); const dn = ch.filter(c => st(t, k.id, c.id)).length; return `<button class="kid ${k.id === selKid ? 'on' : ''}" style="--c:${k.color}" data-act="kid" data-v="${esc(k.id)}"><span class="av">${ico(k.emoji)}</span><span class="kn">${esc(k.name)}</span><span class="kt">🪙 ${m === 'rewards' ? avail(k, 'silver') : (k.balance || 0)} ${GC} ${m === 'rewards' ? avail(k, 'gold') : (k.gold || 0)}${m === 'chores' ? ` · ${dn}/${ch.length} done` : ''}</span></button>`; }).join('') + '</div>';
}
function choreStat(k) { const ch = todayChores(k), t = today(); const ap = ch.filter(c => st(t, k.id, c.id) === 'approved').length, pe = ch.filter(c => st(t, k.id, c.id) === 'pending').length; return { n: ch.length, ap, pe, all: ch.length > 0 && ap === ch.length, wait: pe > 0 && ap + pe === ch.length }; }
function choreRow() { return '<div class="crow">' + visKids().map(k => { const s = choreStat(k); return `<button class="cchip ${s.all ? 'done' : s.wait ? 'wait' : ''}" style="--c:${k.color}" data-act="goChores" data-v="${esc(k.id)}">${onChart(k) ? `<span class="cring" style="--ring:${LEVELS[lvOf(k)].c}" title="${LEVELS[lvOf(k)].name}">${ico(k.emoji)}</span>` : `<span>${ico(k.emoji)}</span>`}<span class="ct">${esc(k.name)}'s chores</span><small>${s.all ? '✅' : s.wait ? '⏳' : (s.ap + s.pe) + '/' + s.n}</small></button>`; }).join('') + '</div>'; }
function choreMini() { return visKids().map(k => { const s = choreStat(k); return `<div class="ev cm ${s.all ? 'done' : s.wait ? 'wait' : ''}" style="--c:${k.color}" data-act="goChores" data-v="${esc(k.id)}"><div>${esc(k.name)}'s chores</div></div>`; }).join(''); }
function mealLine(k) { const m = D.meals[k]; if (!m || !m.cook) return ''; return `<div class="dev" style="--c:${color(m.cook)}"><div class="dt">Dinner</div><div><div class="dn">🍳 ${esc(m.cook)} to cook dinner</div>${m.d ? `<div class="dw">${esc(m.d)}</div>` : ''}</div></div>`; }

V.calendar = () => {
  const now = new Date(), dow = (now.getDay() + 6) % 7;
  const seg = `<div class="seg"><button class="${calView === 'day' ? 'on' : ''}" data-act="calView" data-v="day">Day</button><button class="${calView === 'week' ? 'on' : ''}" data-act="calView" data-v="week">Week</button></div>`;
  const banner = (!D.evLoaded && isParent() ? '<div class="banner">Google Calendar isn\'t connected yet. See CALENDAR-SETUP.md in the repo.</div>' : '') +
    (isParent() ? D.calOut.filter(o => o.state === 'error').map(o => `<div class="banner">⚠️ Couldn't ${o.op === 'del' ? 'delete' : o.op === 'edit' ? 'change' : 'add'} ${o.ev && o.ev.title ? '“' + esc(o.ev.title) + '”' : 'an event'} in Google Calendar: ${esc(o.err || 'unknown error')} <button class="mini" data-act="evRetry" data-v="${esc(o.id)}">Retry</button> <button class="mini" data-act="evDismiss" data-v="${esc(o.id)}">Dismiss</button></div>`).join('') : '');
  const addBtn = d => canAddEv() ? `<button class="btn" data-act="evNew" data-v="${d}">+ Event</button>` : '';
  if (calView === 'day') {
    const d = new Date(now); d.setDate(now.getDate() + dayOff);
    const label = dayOff === 0 ? 'Today' : dayOff === 1 ? 'Tomorrow' : dayOff === -1 ? 'Yesterday' : d.toLocaleDateString([], { weekday: 'long' });
    const body = (dayOff === 0 ? choreRow() : '') + mealLine(dkey(d)) + evOn(dkey(d)).map(evDay).join('');
    return banner + `<div class="calbar">${seg}<div class="daynav"><button class="mini" data-act="calDay" data-v="-1">◀</button><div class="dl"><b>${label}</b><span>${d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</span></div><button class="mini" data-act="calDay" data-v="1">▶</button>${dayOff ? '<button class="mini" data-act="calDay" data-v="0">Today</button>' : ''}</div>${addBtn(dkey(d))}</div><section class="panel">` + (body || '<p class="empty">Nothing scheduled.</p>') + '</section>';
  }
  const mon = new Date(now); mon.setDate(now.getDate() - dow); let cols = '';
  for (let i = 0; i < 7; i++) {
    const d = new Date(mon); d.setDate(mon.getDate() + i); const m = D.meals[dkey(d)];
    cols += `<div class="day ${i === dow ? 'today' : ''}"><div class="dh${canAddEv() ? ` tap" data-act="evNew" data-v="${dkey(d)}` : ''}"><span>${d.toLocaleDateString([], { weekday: 'short' })}</span><b>${d.getDate()}</b></div>` + (i === dow ? choreMini() : '') + (m && m.cook ? `<div class="ev" style="--c:${color(m.cook)}"><small>Dinner</small><div>🍳 ${esc(m.cook)} to cook</div>${m.d ? `<i>${esc(m.d)}</i>` : ''}</div>` : '') + evOn(dkey(d)).map(evWeek).join('') + '</div>';
  }
  return banner + '<div class="calbar">' + seg + addBtn(today()) + '</div><div class="week">' + cols + '</div>';
};

V.chores = () => {
  const k = curKid(); if (!k) return noKids();
  const ch = todayChores(k), t = today();
  return kidStrip('chores') + `<section class="panel" style="--c:${k.color}"><div class="ph"><h2>${ico(k.emoji)} ${esc(k.name)}'s chores</h2><div class="bal">🪙 <b>${k.balance || 0}</b> silver · ${GC} <b>${k.gold || 0}</b> gold</div></div>${goldHint(k)}<div class="grid">` + (ch.length ? ch.map(c => { const s = st(t, k.id, c.id); return `<div class="card ${s || ''}"><div class="ic">${ico(c.icon)}</div><div class="nm">${esc(c.name)}</div><div class="tk">+${c.tokens} 🪙</div>` + (!s ? `<button class="big" data-act="done" data-v="${esc(c.id)}">I did it!</button>` : s === 'pending' ? `<button class="big wait" data-act="undo" data-v="${esc(t + '_' + k.id + '_' + c.id)}">⏳ Waiting for parent<small>tap to undo</small></button>` : '<div class="big ok">✅ Earned!</div>') + '</div>'; }).join('') : '<p class="empty">No chores today.</p>') + '</div></section>' + flexSection(k);
};
function flexSection(k) {
  const fl = D.cfg.flex.filter(f => !f.who || f.who.indexOf(k.id) >= 0); if (!fl.length) return '';
  return `<section class="panel" style="--c:#f97316"><div class="ph"><h2>⭐ Flex chores</h2><span class="fsub">First come, first served.</span></div><div class="grid">` + fl.map(f => { const o = flexOwner(f.id), mine = o && o.kid === k.id; return `<div class="card ${mine ? o.st : o ? 'taken' : ''}"><div class="ic">${ico(f.icon)}</div><div class="nm">${esc(f.name)}</div><div class="tk">+${f.tokens} ${f.cur === 'gold' ? GC : '🪙'}</div>` + (!o ? `<button class="big" data-act="fDone" data-v="${esc(f.id)}">I did it!</button>` : !mine ? `<div class="big need">Done by ${esc(o.name)}</div>` : o.st === 'pending' ? `<button class="big wait" data-act="undo" data-v="${esc(o.id)}">⏳ Waiting for parent<small>tap to undo</small></button>` : '<div class="big ok">✅ Earned!</div>') + '</div>'; }).join('') + '</div></section>';
}

// Color chart. A kid's color for the day sits on their record; no entry for today means START.
const cc = () => D.cfg.color || {};
const onChart = k => (cc().who || []).indexOf(k.id) >= 0;
const lvOf = k => levelIdx((k.colorDays || {})[today()] || START);
const cNote = id => (cc().notes || {})[id] || '';
const dGold = () => cc().gold === undefined ? 5 : cc().gold;
const dFree = () => cc().free !== false;
const dPrize = () => [dGold() ? `${dGold()} ${GC} gold` : '', dFree() ? 'a free silver prize' : ''].filter(Boolean).join(' and ');
const freeLeft = k => (k.freebies || 0) - pending().filter(p => p.type === 'reward' && p.kid === k.id && p.free).length;
let cSel = null, cMove = null, cAsk = null, cPin = false, cPick = false, dragging = false, dragEnd = 0;
const chartChips = () => '<div class="chips">' + D.kids.map(k => `<button class="chip ${onChart(k) ? 'on' : ''}" style="--c:${k.color}" data-act="cWho" data-v="${esc(k.id)}">${onChart(k) ? '✓ ' : ''}${ico(k.emoji)} ${esc(k.name)}</button>`).join('') + '</div>';
V.colors = () => {
  if (cPin && !unlocked()) return V.pin();
  if (!D.kids.length) return noKids();
  const ks = D.kids.filter(onChart);
  if (!ks.length) cPick = true;
  if (cPick) return `<section class="panel"><h2>🌈 Color chart</h2>${unlocked() ? '<p class="empty">Tap the kids who are on the chart. You can change this later in the Parent tab.</p>' + chartChips() + (ks.length ? '<button class="btn" data-act="cDone">Done</button>' : '') : '<p class="empty">Nobody is on the chart yet.</p><button class="btn" data-act="cUnlock">Pick kids</button>'}</section>`;
  const bands = LEVELS.map(l => `<div class="cband" style="--b:${l.c};--ink:${l.ink}"><span class="cbi">${l.icon}</span><div class="cbt"><b>${l.name}</b><span>${esc(cNote(l.id) || l.tag)}</span></div></div>`).join('');
  const w = 100 / ks.length;
  const pins = ks.map((k, i) => `<button class="cpin ${cSel === k.id ? 'sel' : ''}" style="--c:${k.color};left:calc(${w * i}% + 8px);max-width:calc(${w}% - 12px);top:calc(${lvOf(k)} * var(--h) + 6px)" data-pin="${esc(k.id)}" data-act="cSel" data-v="${esc(k.id)}" aria-label="${esc(k.name)}, ${LEVELS[lvOf(k)].name}"><span class="cav">${ico(k.emoji)}</span><span class="cnm">${esc(k.name)}</span></button>`).join('');
  return `<section class="panel"><div class="ph"><h2>🌈 Color chart</h2>${unlocked() ? '<button class="btn ghost" data-act="lock">Lock</button>' : '<button class="btn ghost" data-act="cUnlock">🔒 Move kids</button>'}</div><div class="cwrap ${unlocked() ? '' : 'solo'}"><div class="cboard">${bands}<div class="clanes">${pins}</div></div>${unlocked() ? colorSheet(ks) : ''}</div></section>`;
};
function colorSheet(ks) {
  const k = ks.find(k => k.id === cSel); if (!k) return '<p class="hint">Drag a kid up or down one color, or tap them for buttons. Everyone starts on green each day.</p>';
  const i = lvOf(k), up = LEVELS[i - 1], dn = LEVELS[i + 1], x = `<button class="mini" data-act="cSel" data-v="" aria-label="Close">✕</button>`;
  if (cAsk === k.id) { const paid = (k.dragonDays || {})[today()], pz = dPrize(); return `<div class="csheet"><div class="cst">🐉 Give ${esc(k.name)} a Super Pink Dragon Day?</div><p class="hint">${paid ? 'Already paid out today, so nothing extra this time.' : pz ? 'Pays ' + pz + ' right away.' : ''}</p><div class="cmv"><button class="btn ghost" data-act="cNo">Not yet</button><button class="btn" data-act="cYes" data-v="${esc(k.id)}">Yes, Dragon Day!</button></div></div>`; }
  const why = cMove && cMove.kid === k.id ? `<p class="hint">Why? (optional)</p><div class="chips">${REASONS[cMove.dir].map(t => `<button class="chip ${cMove.why === t ? 'on' : ''}" style="--c:#2b2622" data-act="cWhy" data-v="${t}">${t}</button>`).join('')}</div>` : '';
  return `<div class="csheet"><div class="cst"><span class="csw" style="--b:${LEVELS[i].c}"></span>${esc(k.name)} is on ${LEVELS[i].name}${x}</div><div class="cmv"><button class="btn" ${dn ? '' : 'disabled'} data-act="cStep" data-v="${esc(k.id)}|1">▼ ${dn ? dn.name : 'Bottom'}</button><button class="btn" ${up ? '' : 'disabled'} data-act="cStep" data-v="${esc(k.id)}|-1">▲ ${up ? (up.id === TOP ? 'Dragon Day' : up.name) : 'Top'}</button></div>${why}</div>`;
}
// One band at a time. Reaching the top asks first, because it pays out.
function stepColor(id, d, sure) {
  const k = kidOf(id); if (!k) return; cSel = id;
  if (!unlocked()) { cPin = true; render(); return; }
  const from = lvOf(k), to = from + d; if (!LEVELS[to]) return;
  if (LEVELS[to].id === TOP && !sure) { cAsk = id; cMove = null; setTimeout(() => { render(); const el = $('.csheet'); if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 0); return; }
  cAsk = null;
  const t = today(), h = doc(hc('history')), text = `${k.name} moved ${d < 0 ? 'up' : 'down'} to ${LEVELS[to].name}`;
  cMove = { kid: id, dir: d < 0 ? 'up' : 'down', h: h.id, text, why: '' };
  const cut = dkey(new Date(Date.now() - 60 * 864e5)), days = kd => ({ ...keepDays(kd.colorDays, cut), [t]: LEVELS[to].id });
  if (LEVELS[to].id !== TOP) { const b = writeBatch(db); b.update(hp('kids', id), { colorDays: days(k) }); b.set(h, { ts: Date.now(), text }); return b.commit(); }
  const gold = dGold(), free = dFree();
  // Transaction so two phones can't pay the same Dragon Day twice.
  return runTransaction(db, async tx => {
    const s = await tx.get(hp('kids', id)); if (!s.exists()) return;
    const kd = s.data(), up = { colorDays: days(kd) }, pay = !(kd.dragonDays || {})[t];
    if (pay) { up.dragonDays = { ...keepDays(kd.dragonDays, cut), [t]: 1 }; if (gold) up.gold = (kd.gold || 0) + gold; if (free) up.freebies = (kd.freebies || 0) + 1; }
    tx.update(hp('kids', id), up); tx.set(h, { ts: Date.now(), text });
    if (pay && (gold || free)) tx.set(doc(hc('history')), { ts: Date.now() + 1, text: `${k.name} earned ${[gold ? gold + ' gold' : '', free ? 'a free silver prize' : ''].filter(Boolean).join(' and ')} for Dragon Day` });
  }).catch(e => { cMove = null; render(); throw e; });
}
// Plays on every open parent device (the kitchen tablet too) when a kid reaches the top.
function dragonWatch(was) {
  const t = today();
  D.kids.forEach(k => { const o = was.find(x => x.id === k.id); if (o && onChart(k) && (k.colorDays || {})[t] === TOP && (o.colorDays || {})[t] !== TOP) celebrate(k.name, ico(k.emoji), (k.dragonDays || {})[t] && !(o.dragonDays || {})[t] ? dPrize() : ''); });
}
root.addEventListener('pointerdown', e => {
  const pin = e.target.closest('[data-pin]'); if (!pin || dragging || e.button) return;
  // Locked: trying to drag asks for the PIN, same as a tap.
  if (!unlocked()) { addEventListener('pointerup', () => setTimeout(() => { if (tab() === 'colors' && !unlocked()) { cSel = pin.dataset.pin; cPin = true; render(); } }, 0), { once: true }); return; }
  const id = pin.dataset.pin, i = lvOf(kidOf(id)), bands = [...root.querySelectorAll('.cband')], h = bands[0].offsetHeight, y0 = e.clientY; let dy = 0, to = 0, moved = false;
  dragging = true; try { pin.setPointerCapture(e.pointerId); } catch (x) { }
  const move = ev => {
    if (ev.pointerId !== e.pointerId) return;
    dy = ev.clientY - y0; if (!moved && Math.abs(dy) < 8) return; moved = true; pin.classList.add('drag');
    dy = Math.max(i > 0 ? -h : 0, Math.min(i < bands.length - 1 ? h : 0, dy)); pin.style.transform = `translateY(${dy}px)`;
    to = Math.abs(dy) > h * .45 ? Math.sign(dy) : 0; bands.forEach((b, n) => b.classList.toggle('aim', n === i + to));
  };
  const end = ev => {
    if (ev.pointerId !== e.pointerId) return;
    removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
    dragging = false; if (!moved) { if (needRender) setTimeout(go, 0); return; }
    dragEnd = Date.now(); needRender = false;
    if (to && ev.type === 'pointerup') safe(stepColor(id, to)); render();
  };
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
});

V.rewards = () => {
  const k = curKid(); if (!k) return noKids();
  const mine = pending().filter(p => p.type === 'reward' && p.kid === k.id), mineR = D.cfg.rewards.filter(r => !r.who || r.who.indexOf(k.id) >= 0);
  const sec = (cur, title) => { const list = mineR.filter(r => (r.cur || 'silver') === cur); if (!list.length) return ''; const a = avail(k, cur), cn = cur === 'gold' ? GC : '🪙'; return `<h3 class="rh">${cn} ${title}</h3><div class="grid">` + list.map(r => { const ok = a >= r.cost; return `<div class="card ${ok || (free && cur === 'silver') ? '' : 'locked'} ${cur}"><div class="ic">${ico(r.icon)}</div><div class="nm">${esc(r.name)}</div><div class="tk">${r.cost} ${cn}</div>` + (ok ? `<button class="big" data-act="redeem" data-v="${esc(r.id)}">Trade in</button>` : `<div class="big need">Need ${r.cost - a} more</div>`) + (free && cur === 'silver' ? `<button class="big pinkb" data-act="redeemFree" data-v="${esc(r.id)}">🐉 Get it free</button>` : '') + '</div>'; }).join('') + '</div>'; };
  const free = freeLeft(k) > 0, hs = held(k, 'silver'), hg = held(k, 'gold');
  return kidStrip('rewards') + `<section class="panel" style="--c:${k.color}"><div class="ph"><h2>${ico(k.emoji)} ${esc(k.name)}'s rewards</h2><div class="bal">🪙 <b>${avail(k, 'silver')}</b> silver · ${GC} <b>${avail(k, 'gold')}</b> gold${hs || hg ? ` <small>(${[hs ? hs + ' silver' : '', hg ? hg + ' gold' : ''].filter(Boolean).join(', ')} on hold)</small>` : ''}</div></div>` + (mine.length ? '<div class="holds">' + mine.map(p => `<div class="hold"><span>${ico(p.icon)} ${esc(p.name)} · waiting for parent</span><button class="mini" data-act="cancelRedeem" data-v="${esc(p.id)}">Cancel</button></div>`).join('') + '</div>' : '') + (free ? `<div class="dfree">🐉 Dragon Day prize! Pick any silver reward for free${freeLeft(k) > 1 ? ` (${freeLeft(k)} left)` : ''}.</div>` : '') + (sec('silver', 'Silver rewards') + sec('gold', 'Gold rewards · 1 gold = $1') || '<p class="empty">No rewards on the menu yet.</p>') + '</section>';
};

const gItem = g => `<div class="gi ${g.done ? 'got' : ''}">${isParent() ? `<button class="gc" data-act="gToggle" data-v="${g.id}">${g.done ? '✓' : ''}</button>` : ''}<span>${esc(g.name)}</span>${isParent() ? `<button class="sb s-${(g.store || 'Other').toLowerCase()}" data-act="gStore" data-v="${g.id}">${esc(g.store || 'Other')}</button><button class="mini no" data-act="gDel" data-v="${g.id}">✕</button>` : `<span class="sb s-${(g.store || 'Other').toLowerCase()}">${esc(g.store || 'Other')}</span>`}</div>`;
V.groceries = () => {
  const open = D.groceries.filter(g => !g.done), got = D.groceries.filter(g => g.done && (gStore === 'All' || (g.store || 'Other') === gStore));
  return `<section class="panel"><div class="ph"><h2>🛒 Grocery list</h2><div>${open.length ? '<button class="btn" data-act="gCopy" data-v="">📋 Copy all</button> ' : ''}${got.length && isParent() ? '<button class="btn ghost" data-act="gClear">Clear checked</button>' : ''}</div></div>${copyText ? `<textarea class="copybox" readonly>${esc(copyText)}</textarea>` : ''}<form class="add" data-form="gAdd"><div class="seg">${['All'].concat(STORES).map(s => `<button type="button" class="${s === gStore ? 'on' : ''}" data-act="gSel" data-v="${s}">${s}</button>`).join('')}</div><input name="name" id="gin" placeholder="Add to ${gStore === 'All' ? 'Other' : gStore}…" required autocomplete="off"><button class="btn">Add</button></form><div class="glist">` + (open.length ? STORES.filter(s => gStore === 'All' || s === gStore).map(s => { const it = open.filter(g => (g.store || 'Other') === s); return it.length ? `<div class="gh"><h3>${s}</h3><button class="mini" data-act="gCopy" data-v="${s}">📋 Copy</button></div>` + it.map(gItem).join('') : ''; }).join('') || '<p class="empty">Nothing on this list.</p>' : '<p class="empty">List is empty.</p>') + (got.length ? '<h3>In the cart</h3>' + got.map(gItem).join('') : '') + '</div></section>';
};

V.meals = () => {
  const now = new Date(), dow = (now.getDay() + 6) % 7, mon = new Date(now); mon.setDate(now.getDate() - dow + mealOff * 7); const t = today(); let rows = '';
  for (let i = 0; i < 7; i++) {
    const d = new Date(mon); d.setDate(mon.getDate() + i); const k = dkey(d), m = D.meals[k] || {};
    rows += `<div class="mday ${k === t ? 'today' : ''}"><div class="dh"><span>${d.toLocaleDateString([], { weekday: 'short' })}</span><b>${d.getDate()}</b></div>`;
    if (isParent()) rows += `<label class="ms"><small>Dinner</small><textarea rows="4" id="meal_${k}" placeholder="What's for dinner?" data-change="meal" data-v="${k}">${esc(m.d || '')}</textarea></label><div class="ms"><small>Who's cooking</small><div class="cooks">` + cooks().map(c => `<button class="ck ${m.cook === c.name ? 'on' : ''}" style="--c:${c.color}" data-act="cook" data-v="${k}|${esc(c.name)}">${esc(c.name)}</button>`).join('') + '</div></div>';
    else rows += `<div class="ms"><small>Dinner</small><div class="ro">${esc(m.d || '—')}</div></div><div class="ms"><small>Who's cooking</small><div class="ro">${esc(m.cook || '—')}</div></div>`;
    rows += '</div>';
  }
  const lbl = mealOff === 0 ? 'This week' : mealOff === 1 ? 'Next week' : mealOff === -1 ? 'Last week' : 'Week of ' + mon.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `<div class="calbar"><div class="daynav"><button class="mini" data-act="mealWk" data-v="-1">◀</button><div class="dl"><b>🍽️ ${lbl}</b><span>Week of ${mon.toLocaleDateString([], { month: 'long', day: 'numeric' })}</span></div><button class="mini" data-act="mealWk" data-v="1">▶</button>${mealOff ? '<button class="mini" data-act="mealWk" data-v="0">This week</button>' : ''}</div></div>${isParent() && !cooks().length ? '<div class="banner">Add grown-ups in Parent → Family &amp; sharing to pick a cook.</div>' : ''}<div class="week">` + rows + '</div>';
};

const hOpts = () => cooks().map(c => c.name).concat('Either');
V.honey = () => {
  if (!unlocked()) return V.pin();
  const opts = hOpts(); if (opts.indexOf(hFor) < 0) hFor = 'Either';
  const col = w => { const it = D.honey.filter(h => h.to === w); return `<section class="panel" style="--c:${color(w)}"><h2>${w === 'Either' ? 'Either of us' : 'For ' + esc(w)}</h2>` + (it.length ? it.map(h => `<div class="gi ${h.done ? 'got' : ''}"><button class="gc" data-act="hToggle" data-v="${h.id}">${h.done ? '✓' : ''}</button><span>${esc(h.text)}</span><button class="mini no" data-act="hDel" data-v="${h.id}">✕</button></div>`).join('') : '<p class="empty">Nothing here.</p>') + '</section>'; };
  return `<section class="panel"><div class="ph"><h2>📝 Honey-do list</h2>${D.honey.some(h => h.done) ? '<button class="btn ghost" data-act="hClear">Clear done</button>' : ''}</div><form class="add" data-form="hAdd"><div class="seg">${opts.map(w => `<button type="button" class="${w === hFor ? 'on' : ''}" data-act="hFor" data-v="${esc(w)}">${esc(w)}</button>`).join('')}</div><input name="text" id="hin" placeholder="Add something for ${hFor === 'Either' ? 'either of you' : esc(hFor)}…" required autocomplete="off"><button class="btn">Add</button></form></section><div class="hcols">` + opts.map(col).join('') + '</div>';
};

V.pin = () => {
  if (D.pinHash === undefined) return '<section class="panel pinbox"><p class="empty">Loading…</p></section>';
  if (D.pinHash === null) return `<section class="panel pinbox"><h2>Set a parent PIN</h2><form class="add" data-form="pin"><input name="pin" inputmode="numeric" maxlength="4" placeholder="4-digit PIN" required><button class="btn">Save PIN</button></form></section>`;
  return `<section class="panel pinbox"><h2>Parent PIN</h2><div class="dots">${[0, 1, 2, 3].map(i => `<i class="${i < pinBuf.length ? 'f' : ''}"></i>`).join('')}</div><div class="pad">` + [1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'].map(d => d === '' ? '<span></span>' : `<button data-act="${d === '⌫' ? 'pinDel' : 'pin'}" data-v="${d}">${d}</button>`).join('') + '</div><p class="hint">Unlocks the Parent tab, honey-do list and color chart on this device for 10 minutes.</p></section>';
};

const armBtn = (key, label, act, v) => armed === key ? `<button class="mini no" data-act="${act}" data-v="${esc(v)}">Tap again to confirm</button>` : `<button class="mini no" data-act="arm" data-v="${esc(key)}">${label}</button>`;
function dayChips(c) { return '<span class="days">' + WD.map((d, i) => `<button class="chip ${!c.days || !c.days.length || c.days.indexOf(i) >= 0 ? 'on' : ''}" data-act="cDay" data-v="${esc(c.id)}|${i}">${d}</button>`).join('') + '</span>'; }
function whoChips(list, act, item) { return `<span class="fwho">${D.kids.map(kk => `<button class="chip ${!item.who || item.who.indexOf(kk.id) >= 0 ? 'on' : ''}" style="--c:${kk.color}" data-act="${act}" data-v="${esc(item.id)}|${esc(kk.id)}">${ico(kk.emoji)} ${esc(kk.name)}</button>`).join('')}</span>`; }

V.parent = () => {
  if (!unlocked()) return V.pin();
  if (!kidOf(mgKid) && D.kids[0]) mgKid = D.kids[0].id;
  const mk = kidOf(mgKid), P = pending();
  let h = `<section class="panel"><div class="ph"><h2>Approvals</h2><div>${P.length > 1 ? '<button class="btn" data-act="approveAll">Approve all</button> ' : ''}<button class="btn ghost" data-act="lock">Lock</button></div></div>` + (P.length ? P.map(p => { const k = kidOf(p.kid); if (!k) return ''; return `<div class="row"><span class="dot" style="background:${k.color}"></span><b>${esc(k.name)}</b><span class="what">${ico(p.icon)} ${esc(p.name)}${p.date !== today() ? ` <small>(${esc(p.date)})</small>` : ''}</span><span class="amt ${p.type}">${p.free ? '🐉 Free' : `${p.type === 'chore' ? '+' + p.tokens : '−' + p.cost} ${p.cur === 'gold' ? GC : '🪙'}`}</span><button class="btn ok" data-act="approve" data-v="${esc(p.id)}">Approve</button><button class="btn no" data-act="deny" data-v="${esc(p.id)}">Deny</button></div>`; }).join('') : '<p class="empty">Nothing waiting. 🎉</p>') + '</section>';
  h += '<section class="panel"><h2>Balances</h2>' + (D.kids.length ? '<div class="bals">' + D.kids.map(k => `<div class="balrow"><span class="dot" style="background:${k.color}"></span>${ico(k.emoji)} ${esc(k.name)}<b>🪙 ${k.balance || 0}</b><button class="mini" data-act="adj" data-v="${esc(k.id)}|-1">−1</button><button class="mini" data-act="adj" data-v="${esc(k.id)}|1">+1</button><b class="gb">${GC} ${k.gold || 0}</b><button class="mini" data-act="adjG" data-v="${esc(k.id)}|-1">−1</button><button class="mini" data-act="adjG" data-v="${esc(k.id)}|1">+1</button>${k.freebies ? `<span>🐉 ${k.freebies} free</span><button class="mini" data-act="freeDn" data-v="${esc(k.id)}">−1</button>` : ''}</div>`).join('') + '</div>' : '<p class="empty">No kids yet.</p>') + '</section>';
  if (mk) h += '<section class="panel"><h2>Chore charts</h2><div class="chips">' + D.kids.map(k => `<button class="chip ${k.id === mgKid ? 'on' : ''}" style="--c:${k.color}" data-act="mg" data-v="${esc(k.id)}">${ico(k.emoji)} ${esc(k.name)}</button>`).join('') + '</div>' + choresOf(mk).map(c => `<div class="row"><span class="what"><button class="pkb" data-act="pickChore" data-v="${esc(c.id)}">${ico(c.icon)}</button> ${esc(c.name)}</span><input class="num" type="number" min="0" value="${c.tokens}" data-change="choreTok" data-v="${esc(c.id)}"> 🪙<button class="mini no" data-act="delChore" data-v="${esc(c.id)}">Remove</button><span class="fwho">${dayChips(c)}</span></div>`).join('') + `<form class="add" data-form="addChore"><input type="hidden" name="icon" value=""><button type="button" class="emo pkb" data-act="pickField" data-v="chore">🧹</button><input name="name" placeholder="New chore for ${esc(mk.name)}" required><input name="tokens" type="number" min="0" value="1" class="num"><button class="btn">Add</button></form><p class="hint">Tap the days to make a chore day-specific. All days lit means every day.</p></section>`;
  h += '<section class="panel"><h2>⭐ Flex chores</h2>' + D.cfg.flex.map(f => `<div class="row"><span class="what"><button class="pkb" data-act="pickFlex" data-v="${esc(f.id)}">${ico(f.icon)}</button> ${esc(f.name)}</span>${whoChips(D.kids, 'fWho', f)}<input class="num" type="number" min="0" value="${f.tokens}" data-change="flexTok" data-v="${esc(f.id)}"><button class="mini" data-act="fCur" data-v="${esc(f.id)}">${f.cur === 'gold' ? GC + ' Gold' : '🪙 Silver'}</button><button class="mini no" data-act="delFlex" data-v="${esc(f.id)}">Remove</button></div>`).join('') + '<form class="add" data-form="addFlex"><input type="hidden" name="icon" value=""><button type="button" class="emo pkb" data-act="pickField" data-v="flex">⭐</button><input name="name" placeholder="New flex chore" required><input name="tokens" type="number" min="0" value="2" class="num"><button class="btn">Add</button></form></section>';
  h += '<section class="panel"><h2>Rewards menu</h2>' + D.cfg.rewards.map(r => `<div class="row"><span class="what"><button class="pkb" data-act="pickReward" data-v="${esc(r.id)}">${ico(r.icon)}</button> ${esc(r.name)}</span>${whoChips(D.kids, 'rWho', r)}<input class="num" type="number" min="0" value="${r.cost}" data-change="rewardCost" data-v="${esc(r.id)}"><button class="mini" data-act="rCur" data-v="${esc(r.id)}">${r.cur === 'gold' ? GC + ' Gold' : '🪙 Silver'}</button><button class="mini no" data-act="delReward" data-v="${esc(r.id)}">Remove</button></div>`).join('') + '<form class="add" data-form="addReward"><input type="hidden" name="icon" value=""><button type="button" class="emo pkb" data-act="pickField" data-v="reward">🎁</button><input name="name" placeholder="New reward" required><input name="cost" type="number" min="0" value="2" class="num"><button class="btn">Add</button></form></section>';
  h += '<section class="panel"><h2>🌈 Color chart</h2><p class="hint">Tap who is on the chart.</p>' + chartChips() + '<p class="hint">Write what each color earns or costs. It shows on the chart.</p>' + LEVELS.map(l => `<div class="row"><span class="csw" style="--b:${l.c}"></span><b style="flex:1 1 130px">${l.name}</b><input class="cnote" maxlength="60" value="${esc(cNote(l.id))}" placeholder="${levelIdx(l.id) > levelIdx(START) ? 'Consequence' : l.id === START ? 'What it means' : 'Benefit'} (blank shows “${l.tag}”)" data-change="colNote" data-v="${l.id}" aria-label="${l.name}"></div>`).join('') + `<div class="row"><span class="what">🐉 Dragon Day pays</span><input class="num" type="number" min="0" value="${dGold()}" data-change="colGold" aria-label="Dragon Day gold"> ${GC} gold</div><label class="tg"><input type="checkbox" data-change="colFree" ${dFree() ? 'checked' : ''}> Dragon Day also gives a free silver prize</label></section>`;
  // Family & sharing
  const teenOf = kid => D.members.find(m => m.role === 'teen' && m.kidId === kid);
  h += `<section class="panel"><h2>Family &amp; sharing</h2><form class="add" data-form="hhName"><input name="name" value="${esc(D.hh.name || '')}" placeholder="Household name" required><button class="btn ghost">Rename</button></form><p class="hint">Household ID (for calendar sync): <b>${esc(HID)}</b> <button class="mini" data-act="copyHid">Copy</button></p>`;
  h += '<h3 class="rh">Kids</h3>' + D.kids.map(k => { const t = teenOf(k.id); return `<div class="row"><span class="dot" style="background:${k.color}"></span><span class="what"><button class="pkb" data-act="pickKid" data-v="${esc(k.id)}">${ico(k.emoji)}</button> <input class="kname" value="${esc(k.name)}" maxlength="30" data-change="kidName" data-v="${esc(k.id)}" aria-label="Name">${t ? ` <small>· own phone: ${esc(t.email || t.name)}</small>` : ''}</span>${t ? '' : `<button class="mini" data-act="inviteTeen" data-v="${esc(k.id)}">📱 Invite to own phone</button>`}${armBtn('kid_' + k.id, 'Remove', 'delKid', k.id)}</div>`; }).join('') + '<p class="hint">Tap a picture to change it. Tap a name to edit it.</p>' + `<form class="add" data-form="addKid"><input type="hidden" name="emoji" value=""><button type="button" class="emo pkb" data-act="pickField" data-v="kid">🦊</button><input name="name" placeholder="Kid's name" required><input name="color" type="color" value="${KID_COLORS[D.kids.length % KID_COLORS.length]}"><button class="btn">Add kid</button></form>`;
  h += '<h3 class="rh">Grown-ups <small class="hint">(dinner cooks and honey-do)</small></h3>' + cooks().map((c, i) => `<div class="row"><span class="dot" style="background:${c.color}"></span><span class="what">${esc(c.name)}</span><button class="mini no" data-act="delCook" data-v="${i}">Remove</button></div>`).join('') + '<form class="add" data-form="addCook"><input name="name" placeholder="Name (e.g. Coffee)" required><input name="color" type="color" value="#0ea5e9"><button class="btn">Add</button></form>';
  h += '<h3 class="rh">Who can sign in</h3>' + D.members.map(m => `<div class="row"><span class="what">${esc(m.name)} <small>${esc(m.email || '')} · ${m.role === 'teen' ? 'teen (' + esc((kidOf(m.kidId) || {}).name || '?') + ')' : 'parent'}</small></span>${m.id === USER.uid ? '<small class="hint">you</small>' : armBtn('mem_' + m.id, 'Remove access', 'delMember', m.id)}</div>`).join('') + '<div class="add"><button class="btn" data-act="inviteParent">Invite a parent</button></div>' + (shownCode ? `<div class="banner" id="invbox" style="margin-top:12px">Invite code for ${esc(shownCode.label)}: <span class="code">${esc(shownCode.code)}</span><br>Send them the link below. They sign in with Google and the code is filled in for them. Works once, expires in 7 days.<div class="add"><button class="btn" data-act="shareCode">📤 Send invite</button><button class="mini" data-act="hideCode">Done</button></div>${copyText && shownCode.msg === copyText ? `<textarea class="copybox" readonly>${esc(copyText)}</textarea>` : ''}</div>` : '') + '</section>';
  // Calendars (filled in by the Google Calendar sync script)
  h += '<section class="panel"><h2>📅 Calendars</h2>' + (D.evCals.length ? '<p class="hint">Every calendar shared with the hub\'s Google account shows up here on its own. Tap one to hide or show it everywhere, including teens\' phones.</p><div class="chips">' + D.evCals.map(c => `<button class="chip ${calHidden().indexOf(c.id) < 0 ? 'on' : ''}" style="--c:${evColor(c.c)}" data-act="calHide" data-v="${esc(c.id)}">${calHidden().indexOf(c.id) < 0 ? '👁' : '🚫'} ${esc(c.name)}</button>`).join('') + '</div>' : '<p class="empty">No calendars synced yet. See CALENDAR-SETUP.md in the repo.</p>') + (D.evUpdated ? `<p class="hint">Last synced ${new Date(D.evUpdated).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}${Date.now() - D.evUpdated > 45 * 6e4 ? ' ⚠️ That\'s over 45 minutes ago. Check the script\'s Executions page.' : ''}</p>` : '') + (D.fam ? `<p class="hint">Events added or changed in the hub go to <b>${esc(famCal().name)}</b>.</p>` : D.evLoaded ? '<p class="hint">To add and edit events from the hub, update the sync script (CALENDAR-SETUP.md, “Two-way”).</p>' : '') + '</section>';
  // Settings
  h += `<section class="panel"><h2>Settings &amp; history</h2><div class="add"><button class="btn ghost" data-act="pvSaver" data-v="photo">Preview screensaver</button><button class="btn ghost" data-act="pvSaver" data-v="night">Preview night clock</button></div><p class="hint">Screensaver starts after 3 minutes untouched. Night clock runs 9 PM to 6 AM. Tap to wake.</p><label class="tg"><input type="checkbox" data-change="devSaver" ${saverOn() ? 'checked' : ''}> Screensaver and night clock on this device</label>${'wakeLock' in navigator ? `<label class="tg"><input type="checkbox" data-change="devWake" ${ls.get('fh_wake') === '1' ? 'checked' : ''}> Keep this screen on (wall tablet)</label>` : ''}<form class="add" data-form="pin"><input name="pin" inputmode="numeric" maxlength="4" placeholder="New 4-digit PIN" required><button class="btn">Change PIN</button></form><details style="margin-top:12px"><summary class="hint" style="cursor:pointer;font-weight:800">Import a starter setup (JSON)</summary><form class="add" data-form="import"><textarea name="json" class="copybox" placeholder="Paste the starter JSON here"></textarea><button class="btn">Import</button></form><p class="hint">Adds or replaces kids, chore charts, flex chores, rewards and grown-ups. Also adds any groceries, dinners and history in the file.</p></details><div class="hist">` + (D.history.length ? D.history.map(x => `<div><small>${new Date(x.ts).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</small>${esc(x.text)}</div>`).join('') : '<p class="empty">No activity yet.</p>') + '</div></section>';
  return h;
};

const G_ICON = '<svg viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
function gateView() {
  const e = gateErr ? `<p class="err">${esc(gateErr)}</p>` : '';
  if (mode === 'loading') return '<div class="splash">Loading Family Hub…</div>';
  if (mode === 'signin') return `<div class="gate"><h1>🏡 Family Hub</h1><p>Your family's calendar, chores, rewards, dinner and groceries in one place.</p><section class="panel stack"><button class="gbtn" data-act="signIn" ${busy ? 'disabled' : ''}>${G_ICON} Sign in with Google</button>${e}${installEvt ? '<button class="btn ghost" data-act="install">Install the app</button>' : ''}</section></div>`;
  const first = ((USER && USER.displayName) || '').split(' ')[0];
  return `<div class="gate"><h1>🏡 Welcome${first ? ', ' + esc(first) : ''}</h1><p>Join your family with a code, or set up a new household.</p>${e}
  <section class="panel"><h2>Join with a code</h2><form class="stack" data-form="join"><label><small>Invite code</small><input name="code" value="${esc(joinCode)}" autocomplete="off" autocapitalize="characters" placeholder="ABCD2345" required></label><label><small>Your first name</small><input name="you" value="${esc(first)}" required></label><button class="btn" ${busy ? 'disabled' : ''}>Join</button></form></section>
  <section class="panel"><h2>Start a new household</h2><form class="stack" data-form="create"><label><small>Household name</small><input name="hname" placeholder="The Smith Family" required></label><label><small>Your first name</small><input name="you" value="${esc(first)}" required></label><label><small>Parent PIN (4 digits)</small><input name="pin" inputmode="numeric" maxlength="4" required></label><button class="btn" ${busy ? 'disabled' : ''}>Create household</button></form></section>
  <div class="foot">Signed in as ${esc(USER && USER.email)} <button data-act="signOut">Sign out</button></div></div>`;
}

function render() {
  const ae = document.activeElement, focusId = ae && root.contains(ae) ? ae.id : '';
  if (mode !== 'app') { root.innerHTML = gateView(); return; }
  const t = tab(), now = new Date(), P = isParent() ? pending().length : 0;
  root.innerHTML = coinify(`<header><div><div class="time" id="time">${fmtTime(now)}</div><div class="date">${now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</div></div><nav>` + tabs().map(([id, ic, lb]) => `<button class="tab ${id === t ? 'on' : ''}" data-act="tab" data-v="${id}"><span>${id === 'parent' && unlocked() ? '🔓' : ic}</span>${lb}${id === 'parent' && P ? `<b class="badge">${P}</b>` : ''}</button>`).join('') + '</nav></header><main>' + V[t]() + `</main><div class="foot">${esc(D.hh.name || '')} · ${esc(USER.email || '')} <button data-act="signOut">Sign out</button>${installEvt ? '<button data-act="install">Install app</button>' : ''}</div>`);
  if (focusId) { const el = document.getElementById(focusId); if (el) el.focus(); }
}
const typing = () => { const ae = document.activeElement; return ae && root.contains(ae) && (ae.tagName === 'TEXTAREA' || (ae.tagName === 'INPUT' && ae.type !== 'checkbox' && ae.type !== 'color')) && ae.value; };
function go() { if (typing() || dragging) { needRender = true; return; } render(); }
root.addEventListener('focusout', () => { if (needRender) setTimeout(() => { if (!typing()) { needRender = false; render(); } }, 0); });

// ---------- actions ----------
async function markChore(k, c, flex) {
  const t = today(), id = flex ? `${t}_flex_${c.id}` : `${t}_${k.id}_${c.id}`;
  await setDoc(hp('requests', id), { type: 'chore', kid: k.id, kidName: k.name, ref: c.id, name: c.name, icon: c.icon, tokens: c.tokens, cur: flex && c.cur === 'gold' ? 'gold' : 'silver', date: t, flex: !!flex, status: 'pending', by: USER.uid, ts: Date.now() });
  toast('Nice! Waiting for a parent to approve.');
}
async function approve(r, extra) {
  const k = kidOf(r.kid), rr = hp('requests', r.id);
  if (!k) { await deleteDoc(rr); return false; }
  const kr = hp('kids', k.id);
  if (r.type === 'reward') {
    await runTransaction(db, async tx => {
      const rs = await tx.get(rr), ks = await tx.get(kr); if (!rs.exists()) return;
      if (r.free) {
        const n = ks.exists() ? ks.data().freebies || 0 : 0; if (n < 1) throw new Error(`${k.name} has no free prize left. Deny this one.`);
        tx.update(kr, { freebies: n - 1 }); tx.delete(rr); tx.set(doc(hc('history')), { ts: Date.now(), text: `${k.name} used a Dragon Day free prize for "${r.name}"` }); return;
      }
      if (ks.exists()) { const kd = ks.data(); if (r.cur === 'gold') tx.update(kr, { gold: Math.max(0, (kd.gold || 0) - r.cost) }); else tx.update(kr, { balance: Math.max(0, (kd.balance || 0) - r.cost) }); }
      tx.delete(rr); tx.set(doc(hc('history')), { ts: Date.now(), text: `${k.name} traded ${r.cost} ${r.cur === 'gold' ? 'gold' : 'silver'} for "${r.name}"` });
    });
    return false;
  }
  const def = r.flex ? D.cfg.flex.find(f => f.id === r.ref) : choresOf(k).find(c => c.id === r.ref);
  const tokens = def ? def.tokens : (r.tokens || 0);
  const ok = extra || new Set();
  const ch = choresOn(k, r.date);
  const all = !r.flex && ch.length > 0 && ch.every(c => c.id === r.ref || ok.has(r.date + '|' + k.id + '|' + c.id) || st(r.date, k.id, c.id) === 'approved');
  let gold = false;
  await runTransaction(db, async tx => {
    gold = false;
    const rs = await tx.get(rr), ks = await tx.get(kr);
    if (!rs.exists() || rs.data().status !== 'pending' || !ks.exists()) return;
    const kd = ks.data(), payGold = r.flex && def && def.cur === 'gold', up = payGold ? { gold: (kd.gold || 0) + tokens } : { balance: (kd.balance || 0) + tokens };
    if (all) { const gd = pruneDays(kd.goldDays); if (!gd[r.date]) { gd[r.date] = 1; up.gold = (kd.gold || 0) + 1; gold = true; } up.goldDays = gd; }
    tx.update(kr, up); tx.update(rr, { status: 'approved', tokens });
    tx.set(doc(hc('history')), { ts: Date.now(), text: `${k.name} earned ${tokens}${payGold ? ' gold' : ''} for "${r.name}"` });
    if (gold) tx.set(doc(hc('history')), { ts: Date.now() + 1, text: `${k.name} earned a gold coin for finishing all chores` });
  });
  if (!r.flex) ok.add(r.date + '|' + k.id + '|' + r.ref);
  if (gold) toast('🥇 ' + k.name + ' earned a gold coin!');
  return gold;
}
const cfgSet = patch => updateDoc(hp('config', 'main'), patch);
const kidSet = (id, patch) => updateDoc(hp('kids', id), patch);
function toggleWho(list, id, kid) {
  const it = list.find(x => x.id === id); if (!it) return null;
  const w = it.who ? it.who.slice() : D.kids.map(k => k.id), i = w.indexOf(kid);
  if (i >= 0) w.splice(i, 1); else w.push(kid);
  if (!w.length) { toast('At least one kid has to be included'); return null; }
  if (D.kids.every(k => w.indexOf(k.id) >= 0)) delete it.who; else it.who = w;
  return list;
}
function newCode() { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; const r = crypto.getRandomValues(new Uint8Array(8)); return [...r].map(x => a[x % a.length]).join(''); }
async function makeInvite(role, kidId, label) {
  const code = newCode();
  await setDoc(doc(db, 'invites', code), { hid: HID, role, kidId: kidId || '', createdBy: USER.uid, label, expiresAt: Timestamp.fromMillis(Date.now() + 7 * 864e5) });
  const link = location.origin + location.pathname + '?join=' + code;
  shownCode = { code, label, link, msg: `Join our Family Hub: ${link}\nSign in with Google. If it asks for a code, enter ${code}.` }; copyText = ''; render();
  const box = $('#invbox'); if (box) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

const A = {
  signIn: async () => { busy = true; gateErr = ''; render(); try { await doSignIn(); } finally { busy = false; render(); } },
  signOut: async () => { ss.set(unlockKey(), '0'); await signOut(auth); },
  install: async () => { if (!installEvt) return; installEvt.prompt(); try { await installEvt.userChoice; } catch (e) { } installEvt = null; render(); },
  tab: v => { if (location.hash.slice(1) === v) render(); else location.hash = v; },
  evNew: v => { if (!pinFirst()) editEvent(null, v); },
  evOpen: v => { if (pinFirst()) return; const e = D.events.find(x => x.g && x.g.id === v); if (e) editEvent(e); },
  evRetry: v => updateDoc(hp('calOut', v), { state: 'pending', err: '' }),
  evDismiss: v => deleteDoc(hp('calOut', v)),
  kid: v => { selKid = v; ss.set('fh_kid', v); render(); },
  calView: v => { calView = v === 'week' ? 'week' : 'day'; ss.set('fh_cal', calView); render(); },
  calHide: v => { const h = calHidden().slice(), i = h.indexOf(v); if (i >= 0) h.splice(i, 1); else h.push(v); return cfgSet({ calHidden: h }); },
  calDay: v => { dayOff = v === '0' ? 0 : dayOff + (+v); render(); },
  goChores: v => { if (!isTeen() && kidOf(v)) { selKid = v; ss.set('fh_kid', v); } location.hash = 'chores'; },
  done: async v => { const k = curKid(), c = choresOf(k).find(c => c.id === v); if (!k || !c || st(today(), k.id, c.id)) return; await markChore(k, c, false); },
  fDone: async v => { const k = curKid(), f = D.cfg.flex.find(f => f.id === v); if (!k || !f) return; if (flexOwner(v)) { toast('Someone already grabbed that one'); return; } try { await markChore(k, f, true); } catch (e) { if (e.code === 'permission-denied') toast('Someone already grabbed that one'); else throw e; } },
  undo: async v => { const r = D.req.find(r => r.id === v); if (!r || r.status !== 'pending') return; await deleteDoc(hp('requests', v)); },
  redeem: async v => { const k = curKid(), r = D.cfg.rewards.find(r => r.id === v); if (!k || !r) return; const cur = r.cur || 'silver'; if (avail(k, cur) < r.cost) return; await addDoc(hc('requests'), { type: 'reward', kid: k.id, kidName: k.name, ref: r.id, name: r.name, icon: r.icon, cost: r.cost, cur, date: today(), flex: false, status: 'pending', by: USER.uid, ts: Date.now() }); toast('Request sent to a parent.'); },
  redeemFree: async v => { const k = curKid(), r = D.cfg.rewards.find(r => r.id === v); if (!k || !r || r.cur === 'gold' || freeLeft(k) < 1) return; await addDoc(hc('requests'), { type: 'reward', kid: k.id, kidName: k.name, ref: r.id, name: r.name, icon: r.icon, cost: 0, cur: 'silver', free: true, date: today(), flex: false, status: 'pending', by: USER.uid, ts: Date.now() }); toast('Request sent to a parent.'); },
  cSel: v => { if (Date.now() - dragEnd < 400) return; cAsk = null; cMove = null; if (v && !unlocked()) { cSel = v; cPin = true; } else cSel = v && cSel !== v ? v : null; render(); const el = $('.csheet'); if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); },
  cDone: () => { cPick = false; render(); },
  cUnlock: () => { cPin = true; render(); },
  cStep: v => { const [id, d] = v.split('|'); return stepColor(id, +d); },
  cYes: v => stepColor(v, -1, true),
  cNo: () => { cAsk = null; render(); },
  cWhy: v => { if (!cMove) return; cMove.why = cMove.why === v ? '' : v; const m = cMove; render(); return updateDoc(hp('history', m.h), { text: m.text + (m.why ? ' (' + m.why.toLowerCase() + ')' : '') }); },
  cWho: v => { if (pinFirst()) return; const w = (cc().who || []).slice(), i = w.indexOf(v); if (i >= 0) w.splice(i, 1); else w.push(v); return cfgSet({ 'color.who': w }); },
  freeDn: v => { const k = kidOf(v); if (!k || !(k.freebies > 0)) return; return kidSet(v, { freebies: k.freebies - 1 }).then(() => log(`${k.name}: free prize removed`)); },
  cancelRedeem: v => deleteDoc(hp('requests', v)),
  pin: async v => { if (pinBuf.length >= 4) return; pinBuf += v; if (pinBuf.length < 4) { render(); return; } const h = await hashPin(pinBuf); pinBuf = ''; if (h === D.pinHash) ss.set(unlockKey(), String(Date.now() + 600000)); else toast('Wrong PIN'); render(); },
  pinDel: () => { pinBuf = pinBuf.slice(0, -1); render(); },
  lock: () => { ss.set(unlockKey(), '0'); cPin = false; cSel = cMove = cAsk = null; render(); },
  approve: async v => { const r = D.req.find(r => r.id === v); if (r) await approve(r); },
  deny: async v => { const r = D.req.find(r => r.id === v); if (!r) return; const k = kidOf(r.kid); await deleteDoc(hp('requests', v)); if (k) await log(r.type === 'chore' ? `${k.name}: "${r.name}" not approved` : `${k.name}: "${r.name}" request denied`); },
  approveAll: async () => { const s = new Set(); for (const r of pending().slice()) await approve(r, s); },
  adj: async v => { const [id, d] = v.split('|'), k = kidOf(id); if (!k) return; await kidSet(id, { balance: Math.max(0, (k.balance || 0) + (+d)) }); await log(`${k.name}: balance adjusted ${+d > 0 ? '+' : ''}${d}`); },
  adjG: async v => { const [id, d] = v.split('|'), k = kidOf(id); if (!k) return; await kidSet(id, { gold: Math.max(0, (k.gold || 0) + (+d)) }); await log(`${k.name}: gold adjusted ${+d > 0 ? '+' : ''}${d}`); },
  mg: v => { mgKid = v; ss.set('fh_mg', v); render(); },
  delChore: v => kidSet(mgKid, { chores: choresOf(kidOf(mgKid)).filter(c => c.id !== v) }),
  cDay: v => { const [cid, ds] = v.split('|'), d = +ds, k = kidOf(mgKid); const list = choresOf(k).map(c => ({ ...c })); const c = list.find(c => c.id === cid); if (!c) return; let days = c.days && c.days.length ? c.days.slice() : [0, 1, 2, 3, 4, 5, 6]; const i = days.indexOf(d); if (i >= 0) days.splice(i, 1); else days.push(d); if (!days.length) { toast('Pick at least one day'); return; } days.sort(); if (days.length === 7) delete c.days; else c.days = days; return kidSet(mgKid, { chores: list }); },
  fCur: v => cfgSet({ flex: D.cfg.flex.map(f => f.id === v ? { ...f, cur: f.cur === 'gold' ? 'silver' : 'gold' } : f) }),
  fWho: v => { const [id, kid] = v.split('|'); const l = toggleWho(D.cfg.flex.map(x => ({ ...x })), id, kid); if (l) return cfgSet({ flex: l }); },
  rWho: v => { const [id, kid] = v.split('|'); const l = toggleWho(D.cfg.rewards.map(x => ({ ...x })), id, kid); if (l) return cfgSet({ rewards: l }); },
  delFlex: v => cfgSet({ flex: D.cfg.flex.filter(f => f.id !== v) }),
  delReward: v => cfgSet({ rewards: D.cfg.rewards.filter(r => r.id !== v) }),
  rCur: v => cfgSet({ rewards: D.cfg.rewards.map(r => { if (r.id !== v) return r; const n = { ...r }; if (n.cur === 'gold') delete n.cur; else n.cur = 'gold'; return n; }) }),
  gSel: v => { const i = $('#gin'), val = i ? i.value : ''; gStore = v; ss.set('fh_store', v); render(); const j = $('#gin'); if (j) j.value = val; },
  gToggle: v => { const g = D.groceries.find(g => g.id === v); if (g) return updateDoc(hp('groceries', v), { done: !g.done }); },
  gStore: v => { const g = D.groceries.find(g => g.id === v); if (g) return updateDoc(hp('groceries', v), { store: STORES[(STORES.indexOf(g.store || 'Other') + 1) % STORES.length] }); },
  gDel: v => deleteDoc(hp('groceries', v)),
  gClear: async () => { const b = writeBatch(db); D.groceries.filter(g => g.done).forEach(g => b.delete(hp('groceries', g.id))); await b.commit(); },
  gCopy: v => { const open = D.groceries.filter(g => !g.done); const txt = STORES.filter(s => !v || s === v).map(s => { const it = open.filter(g => (g.store || 'Other') === s); return it.length ? s + ':\n' + it.map(g => '- ' + g.name).join('\n') : ''; }).filter(Boolean).join('\n\n'); if (!txt) return; const ok = () => { copyText = ''; render(); toast('Copied! Paste it into a text.'); }; const fail = () => { copyText = txt; render(); const b = $('.copybox'); if (b) { b.focus(); b.select(); } toast('Select and copy the text below'); }; try { navigator.clipboard.writeText(txt).then(ok, fail); } catch (e) { fail(); } },
  cook: v => { const [k, n] = v.split('|'), m = D.meals[k] || {}, ta = document.getElementById('meal_' + k); const up = { date: k, cook: m.cook === n ? '' : n }; if (ta) up.d = ta.value.trim(); return setDoc(hp('meals', k), up, { merge: true }); },
  mealWk: v => { mealOff = v === '0' ? 0 : mealOff + (+v); render(); },
  hFor: v => { const i = $('#hin'), val = i ? i.value : ''; hFor = v; ss.set('fh_hfor', v); render(); const j = $('#hin'); if (j) j.value = val; },
  hToggle: v => { const x = D.honey.find(h => h.id === v); if (x) return updateDoc(hp('honey', v), { done: !x.done }); },
  hDel: v => deleteDoc(hp('honey', v)),
  hClear: async () => { const b = writeBatch(db); D.honey.filter(h => h.done).forEach(h => b.delete(hp('honey', h.id))); await b.commit(); },
  arm: v => { armed = v; render(); setTimeout(() => { if (armed === v) { armed = null; render(); } }, 4000); },
  delKid: async v => { armed = null; await deleteDoc(hp('kids', v)); toast('Kid removed'); },
  delMember: async v => { armed = null; await deleteDoc(hp('members', v)); toast('Access removed'); },
  delCook: v => cfgSet({ cooks: cooks().filter((c, i) => i !== +v) }),
  inviteTeen: v => { const k = kidOf(v); if (k) return makeInvite('teen', k.id, k.name); },
  inviteParent: () => makeInvite('parent', '', 'a parent'),
  hideCode: () => { shownCode = null; copyText = ''; render(); },
  shareCode: async () => {
    if (!shownCode) return; const msg = shownCode.msg;
    const showBox = () => { copyText = msg; render(); const b = $('#invbox .copybox'); if (b) { b.focus(); b.select(); } toast('Select and copy the invite below'); };
    if (navigator.share) { try { await navigator.share({ title: 'Family Hub invite', text: msg }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(msg); toast('Invite copied. Paste it into a text.'); } catch (e) { showBox(); }
  },
  pickKid: v => { const k = kidOf(v); if (k) openPicker('Pick a picture for ' + k.name, KID_GROUPS, k.emoji, val => kidSet(k.id, { emoji: val }).catch(e => toast(errMsg(e))), true); },
  pickChore: v => { const k = kidOf(mgKid), c = choresOf(k).find(c => c.id === v); if (c) openPicker('Chore icon', CHORE_GROUPS, c.icon, val => kidSet(k.id, { chores: choresOf(kidOf(k.id)).map(x => x.id === v ? { ...x, icon: val } : x) }).catch(e => toast(errMsg(e))), true); },
  pickFlex: v => { const f = D.cfg.flex.find(f => f.id === v); if (f) openPicker('Flex chore icon', CHORE_GROUPS, f.icon, val => cfgSet({ flex: D.cfg.flex.map(x => x.id === v ? { ...x, icon: val } : x) }).catch(e => toast(errMsg(e))), true); },
  pickReward: v => { const r = D.cfg.rewards.find(r => r.id === v); if (r) openPicker('Reward icon', REWARD_GROUPS, r.icon, val => cfgSet({ rewards: D.cfg.rewards.map(x => x.id === v ? { ...x, icon: val } : x) }).catch(e => toast(errMsg(e))), true); },
  pickField: (v, b) => { const g = v === 'kid' ? KID_GROUPS : v === 'reward' ? REWARD_GROUPS : CHORE_GROUPS; const inp = b && b.previousElementSibling; openPicker('Pick an icon', g, inp ? inp.value : '', val => { if (inp) inp.value = val; b.innerHTML = ico(val); }, true); },
  copyHid: () => { try { navigator.clipboard.writeText(HID).then(() => toast('Household ID copied'), () => toast(HID)); } catch (e) { toast(HID); } },
  pvSaver: v => { pinned = true; showSaver(v === 'night' ? 'night' : 'photo'); }
};
const F = {
  create: async fd => { busy = true; gateErr = ''; render(); try { await createHousehold(fd); } catch (e) { gateErr = errMsg(e); } busy = false; render(); },
  join: async fd => { busy = true; gateErr = ''; render(); try { await joinHousehold(fd); } catch (e) { gateErr = errMsg(e); } busy = false; render(); },
  addChore: fd => { const n = String(fd.get('name') || '').trim(); if (!n || !kidOf(mgKid)) return; return kidSet(mgKid, { chores: choresOf(kidOf(mgKid)).concat({ id: uid(), name: n, icon: String(fd.get('icon') || '').trim() || '⭐', tokens: Math.max(0, parseInt(fd.get('tokens')) || 0) }) }); },
  addFlex: fd => { const n = String(fd.get('name') || '').trim(); if (!n) return; return cfgSet({ flex: D.cfg.flex.concat({ id: 'f' + uid(), name: n, icon: String(fd.get('icon') || '').trim() || '⭐', tokens: Math.max(0, parseInt(fd.get('tokens')) || 0) }) }); },
  addReward: fd => { const n = String(fd.get('name') || '').trim(); if (!n) return; return cfgSet({ rewards: D.cfg.rewards.concat({ id: 'r' + uid(), name: n, icon: String(fd.get('icon') || '').trim() || '🎁', cost: Math.max(0, parseInt(fd.get('cost')) || 0) }) }); },
  gAdd: async fd => { const n = String(fd.get('name') || '').trim(); if (!n) return; const i = $('#gin'); if (i) i.value = ''; await addDoc(hc('groceries'), { name: n.slice(0, 110), store: gStore === 'All' ? 'Other' : gStore, done: false, ts: Date.now(), by: USER.uid }); },
  hAdd: async fd => { const t = String(fd.get('text') || '').trim(); if (!t) return; const i = $('#hin'); if (i) i.value = ''; await addDoc(hc('honey'), { text: t, to: hFor, done: false, ts: Date.now() }); },
  pin: async fd => { const p = String(fd.get('pin') || ''); if (!/^[0-9]{4}$/.test(p)) { toast('PIN must be 4 digits'); return; } await setDoc(hp('private', 'pin'), { hash: await hashPin(p) }); toast('PIN saved'); },
  hhName: fd => { const n = String(fd.get('name') || '').trim(); if (n) return updateDoc(hp(), { name: n }).then(() => toast('Renamed')); },
  addKid: fd => { const n = String(fd.get('name') || '').trim(); if (!n) return; const id = n.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) + '_' + uid().slice(0, 4); return setDoc(hp('kids', id), { name: n, emoji: String(fd.get('emoji') || '').trim() || '🙂', color: String(fd.get('color') || '#3b82f6'), order: D.kids.reduce((a, k) => Math.max(a, (k.order || 0) + 1), 0), balance: 0, gold: 0, goldDays: {}, chores: [] }); },
  addCook: fd => { const n = String(fd.get('name') || '').trim(); if (!n) return; return cfgSet({ cooks: cooks().concat({ name: n, color: String(fd.get('color') || '#0ea5e9') }) }); },
  import: async fd => {
    let S; try { S = JSON.parse(String(fd.get('json') || '')); } catch (e) { toast("That isn't valid JSON"); return; }
    const b = writeBatch(db); let n = 0;
    (S.kids || []).forEach((k, i) => { b.set(hp('kids', k.id), { name: k.name, emoji: k.emoji || '🙂', color: k.color || KID_COLORS[i % KID_COLORS.length], order: i, balance: k.balance || 0, gold: k.gold || 0, goldDays: {}, chores: (S.chores && S.chores[k.id]) || [] }); n++; });
    const cfg = {}; if (S.flex) cfg.flex = S.flex; if (S.rewards) cfg.rewards = S.rewards; if (S.cooks) cfg.cooks = S.cooks;
    if (Object.keys(cfg).length) b.set(hp('config', 'main'), cfg, { merge: true });
    (S.groceries || []).forEach((g, i) => { b.set(doc(hc('groceries')), { name: g.name, store: g.store || 'Other', done: !!g.done, ts: Date.now() + i, by: USER.uid }); });
    Object.keys(S.meals || {}).forEach(d => { const m = S.meals[d]; b.set(hp('meals', d), { date: d, d: m.d || '', cook: m.cook || '' }); });
    (S.history || []).slice(0, 40).forEach(h => b.set(doc(hc('history')), { ts: h.ts || Date.now(), text: h.text || '' }));
    await b.commit(); toast(`Imported ${n} kids and your menus`);
  }
};
const C = {
  kidName: (v, val) => { const k = kidOf(v), n = String(val || '').trim().slice(0, 30); if (!k || !n || n === k.name) return; return kidSet(v, { name: n }).then(() => { log(`Renamed ${k.name} to ${n}`); toast('Name saved'); }); },
  meal: (v, val) => setDoc(hp('meals', v), { date: v, d: String(val).trim() }, { merge: true }),
  choreTok: (v, val) => kidSet(mgKid, { chores: choresOf(kidOf(mgKid)).map(c => c.id === v ? { ...c, tokens: Math.max(0, parseInt(val) || 0) } : c) }),
  flexTok: (v, val) => cfgSet({ flex: D.cfg.flex.map(f => f.id === v ? { ...f, tokens: Math.max(0, parseInt(val) || 0) } : f) }),
  rewardCost: (v, val) => cfgSet({ rewards: D.cfg.rewards.map(r => r.id === v ? { ...r, cost: Math.max(0, parseInt(val) || 0) } : r) }),
  colNote: (v, val) => cfgSet({ ['color.notes.' + v]: String(val).trim() }),
  colGold: (v, val) => cfgSet({ 'color.gold': Math.max(0, parseInt(val) || 0) }),
  colFree: (v, val, el) => cfgSet({ 'color.free': el.checked }),
  devSaver: (v, val, el) => { ls.set('fh_saver', el.checked ? '1' : '0'); if (!el.checked) hideSaver(); },
  devWake: (v, val, el) => { ls.set('fh_wake', el.checked ? '1' : '0'); startWake(); }
};
// Calendar changes go to an outbox; the Apps Script in the family Google account applies them.
function pinFirst() { if (unlocked()) return false; toast('Enter the parent PIN first.'); location.hash = 'parent'; return true; }
function editEvent(e, date) {
  const fc = famCal();
  openEventEditor({ date, item: e, rules: e && e.g.m ? D.rec[e.g.m] || null : null, palette: D.ecol, calName: fc.name, calColor: evColor(fc.c),
    onSave: op => { addDoc(hc('calOut'), Object.assign(op, { by: USER.uid, ts: Date.now(), state: 'pending' })).catch(err => toast(errMsg(err))); toast(op.op === 'del' ? 'Deleting… it\'ll be gone from Google Calendar in about a minute.' : 'Saved. It\'ll be in Google Calendar in about a minute.'); } });
}
const safe = p => Promise.resolve(p).catch(e => { console.error(e); toast(errMsg(e)); });
root.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && A[b.dataset.act]) safe(A[b.dataset.act](b.dataset.v, b)); });
root.addEventListener('submit', e => { e.preventDefault(); const f = e.target; if (F[f.dataset.form]) safe(F[f.dataset.form](new FormData(f))); });
root.addEventListener('change', e => { const i = e.target; if (i.dataset && C[i.dataset.change]) safe(C[i.dataset.change](i.dataset.v, i.value, i)); });
addEventListener('hashchange', () => { pinBuf = ''; copyText = ''; cPin = cPick = false; cSel = cMove = cAsk = null; render(); });

// ---------- install, wake lock ----------
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; render(); });
addEventListener('appinstalled', () => { installEvt = null; render(); });
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
let wakeLock = null;
async function startWake() {
  try {
    if (ls.get('fh_wake') === '1' && 'wakeLock' in navigator && document.visibilityState === 'visible') { if (!wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } }
    else if (wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { wakeLock = null; }
}
document.addEventListener('visibilitychange', startWake);

// ---------- screensaver & night clock ----------
const pines = [60, 150, 230, 330, 1240, 1330, 1420, 1510].map((x, i) => { const h = 140 + (i % 3) * 30; return `<polygon points="${x - 40},660 ${x},${660 - h} ${x + 40},660" fill="#24492e"/>`; }).join('');
const SCENES = [
  `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b3a67"/><stop offset=".55" stop-color="#f08a5d"/><stop offset="1" stop-color="#fbd46d"/></linearGradient></defs><rect width="1600" height="900" fill="url(#g1)"/><circle cx="1150" cy="520" r="90" fill="#fff3c4"/><polygon points="0,900 0,560 260,330 520,600 760,380 1040,640 1300,420 1600,620 1600,900" fill="#5b4b8a"/><polygon points="0,900 0,700 300,520 600,720 900,560 1200,740 1600,600 1600,900" fill="#3b2f63"/><polygon points="0,900 0,800 400,690 800,820 1200,700 1600,800 1600,900" fill="#231c3d"/></svg>`,
  `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6bb3ea"/><stop offset="1" stop-color="#dff1ff"/></linearGradient></defs><rect width="1600" height="900" fill="url(#g2)"/><polygon points="0,660 0,470 350,330 700,520 1000,360 1300,500 1600,400 1600,660" fill="#8fb9a8"/><polygon points="0,660 0,560 400,470 800,600 1200,500 1600,580 1600,660" fill="#5d8f5f"/><rect y="640" width="1600" height="260" fill="#3f7fb0"/><rect y="700" width="1600" height="6" fill="#7fb3da" opacity=".6"/><rect y="760" x="200" width="1200" height="5" fill="#7fb3da" opacity=".5"/>${pines}</svg>`,
  `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a1c71"/><stop offset=".5" stop-color="#d76d77"/><stop offset="1" stop-color="#ffaf7b"/></linearGradient></defs><rect width="1600" height="900" fill="url(#g3)"/><circle cx="800" cy="600" r="130" fill="#ffd89b"/><rect y="600" width="1600" height="300" fill="#2c3e6b"/><rect x="700" y="625" width="200" height="8" fill="#ffd89b" opacity=".7"/><rect x="740" y="660" width="120" height="6" fill="#ffd89b" opacity=".5"/><rect x="770" y="695" width="60" height="5" fill="#ffd89b" opacity=".4"/><path d="M0,800 Q400,740 800,790 T1600,770 L1600,900 L0,900Z" fill="#e7c08f"/></svg>`];
const ticks = Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6, r1 = i % 3 ? 80 : 72; return `<line x1="${100 + r1 * Math.sin(a)}" y1="${100 - r1 * Math.cos(a)}" x2="${100 + 86 * Math.sin(a)}" y2="${100 - 86 * Math.cos(a)}" stroke="#444" stroke-width="${i % 3 ? 2 : 4}"/>`; }).join('');
const sv = document.createElement('div'); sv.id = 'saver';
sv.innerHTML = SCENES.map((s, i) => `<div class="scene${i ? '' : ' on'}">${s}</div>`).join('') + '<div class="sinfo"><div class="st"></div><div class="sd"></div><div class="sp"></div></div><div class="night"><svg viewBox="0 0 200 200" class="aclock"><circle cx="100" cy="100" r="92" fill="none" stroke="#333" stroke-width="3"/>' + ticks + '<line class="hh" x1="100" y1="100" x2="100" y2="52" stroke="#777" stroke-width="6" stroke-linecap="round"/><line class="mh" x1="100" y1="100" x2="100" y2="30" stroke="#777" stroke-width="4" stroke-linecap="round"/><line class="sh" x1="100" y1="112" x2="100" y2="22" stroke="#7a3b2e" stroke-width="1.5"/><circle cx="100" cy="100" r="4" fill="#777"/></svg><div class="ndig"></div></div>';
document.body.appendChild(sv);
const IDLE_MS = 180000, NIGHT_IDLE = 30000, SLIDE_MS = 10000; let lastAct = Date.now(), saverMode = null, pinned = false, slideI = 0, slideT = 0;
const isNight = () => { const h = new Date().getHours(); return h >= 21 || h < 6; };
function showSaver(m) { saverMode = m; sv.className = 'show ' + m; slideT = Date.now(); tickSaver(); }
function hideSaver() { saverMode = null; pinned = false; sv.className = ''; lastAct = Date.now(); }
function tickSaver() {
  if (!saverMode) return; const n = new Date();
  if (saverMode === 'photo') {
    sv.querySelector('.st').textContent = fmtTime(n); sv.querySelector('.sd').textContent = n.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
    const P = isParent() ? pending().length : 0; sv.querySelector('.sp').textContent = P ? '🔔 ' + P + ' waiting for approval' : '';
    if (Date.now() - slideT > SLIDE_MS) { slideT = Date.now(); const sc = sv.querySelectorAll('.scene'); sc[slideI].classList.remove('on'); slideI = (slideI + 1) % sc.length; sc[slideI].classList.add('on'); }
  } else {
    const s = n.getSeconds(), m = n.getMinutes() + s / 60, h = (n.getHours() % 12) + m / 60;
    sv.querySelector('.hh').setAttribute('transform', `rotate(${h * 30} 100 100)`); sv.querySelector('.mh').setAttribute('transform', `rotate(${m * 6} 100 100)`); sv.querySelector('.sh').setAttribute('transform', `rotate(${s * 6} 100 100)`); sv.querySelector('.ndig').textContent = fmtTime(n);
  }
}
sv.addEventListener('click', e => { e.stopPropagation(); hideSaver(); });
['pointerdown', 'touchstart'].forEach(ev => addEventListener(ev, () => { if (!saverMode) lastAct = Date.now(); }, { capture: true, passive: true }));
addEventListener('keydown', () => { lastAct = Date.now(); if (saverMode) hideSaver(); }, true);
setInterval(() => {
  const ok = mode === 'app' && saverOn();
  if (!ok) { if (saverMode && !pinned) hideSaver(); else tickSaver(); return; }
  const idle = Date.now() - lastAct, nt = isNight();
  if (!saverMode) { if (nt && idle > NIGHT_IDLE) showSaver('night'); else if (!nt && idle > IDLE_MS) showSaver('photo'); }
  else if (!pinned) { if (saverMode === 'photo' && nt) showSaver('night'); else if (saverMode === 'night' && !nt) showSaver('photo'); }
  tickSaver();
}, 1000);
setInterval(() => { const el = $('#time'); if (el) el.textContent = fmtTime(new Date()); const d = today(); if (d !== lastDay) { lastDay = d; go(); } }, 20000);

render();
