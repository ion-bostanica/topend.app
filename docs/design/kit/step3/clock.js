// A fixed clock (Wed 23 Dec 2026, 13:20) and the palette named in the hash: #<state>.<dark or light>.
{
const theme = location.hash.split('.')[1], shift = new Date(2026, 11, 23, 13, 20).getTime() - Date.now(), Real = Date;
globalThis.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(Real.now() + shift); } static now() { return Real.now() + shift; } };
for (const s of document.styleSheets) for (const r of s.cssRules) if (r.media && /prefers-color-scheme: light/.test(r.conditionText || r.media.mediaText)) r.media.mediaText = theme === 'light' ? 'all' : 'not all';
addEventListener('hashchange', () => location.reload());
}
