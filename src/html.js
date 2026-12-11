'use strict';
/**
 * Auto-escaping HTML templates. Every interpolated value is escaped unless it
 * is itself the result of html`` or raw(). This is the only way views emit markup.
 */
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);
const raw = s => new Safe(String(s ?? ''));
function value(v) {
  if (v === null || v === undefined || v === false) return '';
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(value).join('');
  return esc(v);
}
function html(strings, ...vals) {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += value(vals[i]) + strings[i + 1];
  return new Safe(out);
}
module.exports = { html, raw, esc, Safe };
