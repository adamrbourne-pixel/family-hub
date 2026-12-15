// Family Hub icon library and picker.
// An icon value is either a plain emoji ("🐒") or a drawn picture key ("a:robot1").
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const robot = (c, d, eye, ant) => `<svg viewBox="0 0 64 64"><line x1="32" y1="5" x2="32" y2="14" stroke="#555" stroke-width="3"/>${ant === 'ball' ? `<circle cx="32" cy="6" r="4.5" fill="${d}"/>` : `<path d="M26 4h12l-6 8z" fill="${d}"/>`}<rect x="7" y="21" width="7" height="12" rx="3" fill="${d}"/><rect x="50" y="21" width="7" height="12" rx="3" fill="${d}"/><rect x="13" y="13" width="38" height="29" rx="9" fill="${c}"/><rect x="18" y="19" width="28" height="16" rx="6" fill="#1f2937"/>${eye === 'round' ? '<circle cx="26" cy="27" r="3.6" fill="#67e8f9"/><circle cx="38" cy="27" r="3.6" fill="#67e8f9"/>' : eye === 'visor' ? '<rect x="21" y="24.5" width="22" height="5" rx="2.5" fill="#f87171"/>' : '<rect x="22.5" y="24" width="7" height="6" rx="1.5" fill="#a3e635"/><rect x="34.5" y="24" width="7" height="6" rx="1.5" fill="#a3e635"/>'}<rect x="18" y="44" width="28" height="17" rx="6" fill="${d}"/><circle cx="27" cy="52" r="2.5" fill="#fde047"/><circle cx="37" cy="52" r="2.5" fill="#f87171"/></svg>`;

const car = (c, n) => `<svg viewBox="0 0 64 64"><rect x="3" y="23" width="10" height="4" rx="1" fill="#333"/><rect x="6" y="26" width="3" height="8" fill="#333"/><path d="M4 44V36l10-4 12-2 9-9h10l6 9 8 2 2 8z" fill="${c}"/><path d="M37 23h7l4.5 7H31z" fill="#bfe3ff"/><circle cx="31" cy="35" r="5.5" fill="#fff"/><text x="31" y="38.3" font-size="9" font-weight="800" text-anchor="middle" font-family="sans-serif" fill="#111">${n}</text><circle cx="17" cy="45" r="8" fill="#222"/><circle cx="17" cy="45" r="3.5" fill="#bbb"/><circle cx="49" cy="45" r="8" fill="#222"/><circle cx="49" cy="45" r="3.5" fill="#bbb"/></svg>`;

const princess = (hair, dress, skin) => `<svg viewBox="0 0 64 64"><path d="M32 36 12 63h40z" fill="${dress}"/><path d="M26 36h12l-2 8h-8z" fill="${dress}" opacity=".75"/><path d="M19 27c0-10 5-16 13-16s13 6 13 16c0 9 2 15 4 19l-7-3c1-7 0-14-2-19-4 3-12 3-16 0-2 5-3 12-2 19l-7 3c2-4 4-10 4-19z" fill="${hair}"/><circle cx="32" cy="27" r="10" fill="${skin}"/><path d="M22 24c3-6 17-6 20 0-4-2-16-2-20 0z" fill="${hair}"/><circle cx="28" cy="27" r="1.4" fill="#222"/><circle cx="36" cy="27" r="1.4" fill="#222"/><path d="M28.5 31.5q3.5 2.5 7 0" stroke="#b4535b" stroke-width="1.4" fill="none" stroke-linecap="round"/><path d="M24 15l2-9 3.5 5L32 3l2.5 8L38 6l2 9z" fill="#facc15" stroke="#d4a017" stroke-width=".8"/><circle cx="32" cy="10" r="1.5" fill="#ef4444"/></svg>`;

export const ART = {
  robot1: robot('#94a3b8', '#64748b', 'round', 'ball'),
  robot2: robot('#60a5fa', '#2563eb', 'visor', 'tri'),
  robot3: robot('#f87171', '#dc2626', 'square', 'ball'),
  robot4: robot('#4ade80', '#16a34a', 'round', 'tri'),
  robot5: robot('#c084fc', '#9333ea', 'visor', 'ball'),
  car1: car('#ef4444', 1), car2: car('#3b82f6', 7), car3: car('#facc15', 3), car4: car('#22c55e', 9), car5: car('#111827', 5),
  princess1: princess('#f5d061', '#f472b6', '#fde3cf'),
  princess2: princess('#5b3a1e', '#a78bfa', '#e8b48c'),
  princess3: princess('#1f1a17', '#38bdf8', '#8d5a3b'),
  princess4: princess('#c2410c', '#34d399', '#fbd9c4'),
  princess5: princess('#2b1d14', '#facc15', '#c68863')
};

export const KID_GROUPS = [
  ['Animals', ['🐒', '🦁', '🐯', '🐻', '🐘', '🦒', '🐼', '🦊', '🦉', '🐧', '🦈', '🐬', '🐶', '🐱', '🐸']],
  ['Robots', ['a:robot1', 'a:robot2', 'a:robot3', 'a:robot4', 'a:robot5']],
  ['Racecars', ['a:car1', 'a:car2', 'a:car3', 'a:car4', 'a:car5']],
  ['Princesses', ['a:princess1', 'a:princess2', 'a:princess3', 'a:princess4', 'a:princess5']]
];
export const CHORE_GROUPS = [['Chores', ['🧹', '🧺', '🧽', '🧼', '🗑️', '🍽️', '🛏️', '🐕', '💩', '🐈', '🐟', '🪴', '🌱', '🍂', '🧸', '👕', '🧦', '🛁', '🚽', '🪥', '📚', '✏️', '🎒', '🚗', '⭐']]];
export const REWARD_GROUPS = [['Rewards', ['📱', '🎮', '📺', '🎬', '🍿', '🍦', '🍕', '🍩', '🍔', '🛒', '🛍️', '🎁', '🧸', '🎯', '🎨', '🎳', '🏊', '🚲', '🎟️', '🎧', '🌙', '👫', '💵', '⭐']]];

// Render an icon value as HTML (already escaped).
export function ico(v) {
  v = String(v == null ? '' : v);
  if (v.startsWith('a:') && ART[v.slice(2)]) return `<span class="art">${ART[v.slice(2)]}</span>`;
  return esc(v);
}

// Opens a picker sheet outside the app's re-rendered area, so typed form text is kept.
export function openPicker(title, groups, current, onPick, allowCustom) {
  closePicker();
  const el = document.createElement('div');
  el.id = 'picker';
  el.innerHTML = `<div class="pk"><div class="pkh"><h2>${esc(title)}</h2><button class="mini" data-pk="x">Close</button></div>` +
    groups.map(([name, list]) => `<h3 class="rh">${esc(name)}</h3><div class="pkg">` + list.map(v => `<button class="pki ${v === current ? 'on' : ''}" data-pk="v" data-v="${esc(v)}">${ico(v)}</button>`).join('') + '</div>').join('') +
    (allowCustom ? `<form class="add pkc"><input name="e" maxlength="4" placeholder="Or type any emoji" class="emo" style="flex:1"><button class="btn">Use</button></form>` : '') + '</div>';
  el.addEventListener('click', e => {
    if (e.target === el) return closePicker();
    const b = e.target.closest('[data-pk]'); if (!b) return;
    if (b.dataset.pk === 'v') { closePicker(); onPick(b.dataset.v); } else closePicker();
  });
  el.addEventListener('submit', e => { e.preventDefault(); const v = String(new FormData(e.target).get('e') || '').trim(); if (v) { closePicker(); onPick(v); } });
  document.body.appendChild(el);
}
export function closePicker() { const p = document.getElementById('picker'); if (p) p.remove(); }
