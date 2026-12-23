// Family Hub color chart: the seven bands, the dragon, and the Dragon Day celebration.
// Top to bottom. Everyone starts each day on START.
export const START = 'green', TOP = 'pink';
export const LEVELS = [
  { id: 'pink', name: 'Super Pink Dragon Day', tag: 'The very best day', icon: '🐉', c: '#ff7cc0', ink: '#4a0a2c' },
  { id: 'red', name: 'Red', tag: 'Red hot! Amazing', icon: '🔥', c: '#d92d2d', ink: '#fff' },
  { id: 'orange', name: 'Orange', tag: 'Great', icon: '🌟', c: '#fb9a3c', ink: '#3d1c00' },
  { id: 'yellow', name: 'Yellow', tag: 'Good', icon: '😊', c: '#fddf47', ink: '#3b2f00' },
  { id: 'green', name: 'Green', tag: 'Start here', icon: '👍', c: '#58cf7f', ink: '#06301a' },
  { id: 'blue', name: 'Blue', tag: 'Heads up', icon: '⚠️', c: '#2f6fe0', ink: '#fff' },
  { id: 'purple', name: 'Purple', tag: 'Rough day', icon: '⛈️', c: '#6a2fc4', ink: '#fff' }
];
export const levelIdx = id => { const i = LEVELS.findIndex(l => l.id === id); return i < 0 ? LEVELS.findIndex(l => l.id === START) : i; };
export const REASONS = {
  up: ['Helped out', 'Was kind', 'Good listening', 'Shared', 'Tried hard', 'Good manners'],
  down: ['Not listening', 'Hitting', 'Mean words', 'Not sharing', 'Tantrum', 'Made a mess']
};
// Keeps about two months of days on the kid's record.
export function keepDays(m, cut) { const o = {}; Object.keys(m || {}).forEach(d => { if (d >= cut) o[d] = m[d]; }); return o; }

export const DRAGON = `<svg viewBox="0 0 220 170" aria-hidden="true"><path d="M58 118C30 124 12 112 10 92c12 10 26 10 44 0z" fill="#ec4899"/><path d="M10 92 2 78l18 4z" fill="#a21caf"/><g class="wing"><path d="M98 74C84 30 52 14 26 18c10 10 8 20 4 28 12-2 18 4 20 14 10-4 18 0 22 10 8-4 18-2 26 4z" fill="#c026d3"/><path d="M96 72C80 46 58 28 34 22M94 74C76 58 60 48 38 46M92 76C80 68 68 62 54 60" stroke="#f5d0fe" stroke-width="2.5" fill="none" stroke-linecap="round"/></g><ellipse cx="96" cy="108" rx="50" ry="36" fill="#f472b6"/><ellipse cx="102" cy="120" rx="34" ry="22" fill="#fce7f3"/><path d="M78 118q24 8 48 0M82 128q20 7 40 0" stroke="#f9a8d4" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M60 82l6-16 12 10 8-16 11 14 11-12 6 16z" fill="#a21caf"/><rect x="66" y="132" width="20" height="26" rx="10" fill="#ec4899"/><rect x="108" y="132" width="20" height="26" rx="10" fill="#ec4899"/><path d="M126 96c4-20 6-26 14-36l26 18c-10 12-14 24-24 38z" fill="#f472b6"/><path d="M140 32l-6-22 18 14zM168 28l8-20 8 20z" fill="#fde68a"/><rect x="128" y="24" width="68" height="54" rx="26" fill="#f472b6"/><ellipse cx="188" cy="60" rx="22" ry="16" fill="#f9a8d4"/><circle cx="194" cy="54" r="2.6" fill="#9d174d"/><circle cx="202" cy="56" r="2.6" fill="#9d174d"/><path d="M176 67q12 9 26 0" stroke="#9d174d" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="160" cy="46" r="10" fill="#fff"/><circle cx="163" cy="47" r="6" fill="#3b0764"/><circle cx="165" cy="44.5" r="2" fill="#fff"/><circle cx="148" cy="62" r="6" fill="#fb7185" opacity=".55"/></svg>`;

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Full-screen moment. Lives outside the app's re-rendered area. avatar is ready-made HTML.
export function celebrate(name, avatar, prize) {
  const old = document.getElementById('dday'); if (old) old.remove();
  const el = document.createElement('div'); el.id = 'dday'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Super Pink Dragon Day');
  const bits = Array.from({ length: 36 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${['#fff', '#fde047', '#c026d3', '#f472b6', '#67e8f9'][i % 5]};animation-delay:${(i % 12) * .22}s;animation-duration:${2.6 + (i % 5) * .4}s"></i>`).join('');
  el.innerHTML = `<div class="dbits">${bits}</div><div class="dfly">${DRAGON}</div><div class="dtxt"><div class="dav">${avatar}</div><h2>${esc(name)}</h2><p>Super Pink Dragon Day!</p>${prize ? `<small>${prize}</small>` : ''}<button class="btn">Hooray!</button></div>`;
  const close = () => { clearTimeout(t); el.remove(); };
  const t = setTimeout(close, 15000);
  el.addEventListener('click', close); document.body.appendChild(el);
}
