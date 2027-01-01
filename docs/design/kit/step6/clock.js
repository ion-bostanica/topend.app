// A fixed clock (Thu 7 Jan 2027, 07:20) and the palette named in the hash: #<state>.<dark or light>.
{
const theme = location.hash.split('.')[1], shift = new Date(2027, 0, 7, 7, 20).getTime() - Date.now(), Real = Date;
globalThis.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(Real.now() + shift); } static now() { return Real.now() + shift; } };
for (const s of document.styleSheets) for (const r of s.cssRules) if (r.media && /prefers-color-scheme: light/.test(r.conditionText || r.media.mediaText)) r.media.mediaText = theme === 'light' ? 'all' : 'not all';
addEventListener('hashchange', () => location.reload());
}
