// Centralized typed fetch client for PALIMPSEST React Studio

let csrfToken = '';

export function setCsrfToken(token) {
  csrfToken = token || '';
}

export function getCsrfToken() {
  return csrfToken;
}

export async function apiRequest(path, { method = 'GET', body = null, signal = null } = {}) {
  const headers = { Accept: 'application/json' };
  const opts = { method, headers, credentials: 'same-origin' };
  if (signal) opts.signal = signal;

  if (method !== 'GET' && method !== 'HEAD') {
    headers['Content-Type'] = 'application/json';
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
    opts.body = JSON.stringify(body ?? {});
  }

  const res = await fetch(path, opts);
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : { message: await res.text() };

  if (!res.ok) {
    const err = new Error(data?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data?.error || 'REQUEST_FAILED';
    throw err;
  }
  return data;
}

export const api = {
  get: (path, opts) => apiRequest(path, { ...opts, method: 'GET' }),
  post: (path, body, opts) => apiRequest(path, { ...opts, method: 'POST', body }),
  del: (path, body, opts) => apiRequest(path, { ...opts, method: 'DELETE', body })
};

export function countWords(str = '') {
  const t = String(str || '').trim();
  return t ? t.split(/\s+/u).length : 0;
}

export function fmtTime(iso) {
  if (!iso) return ', ';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return String(iso);
  }
}

export function money(micros = 0) {
  const n = Number(micros || 0) / 1e6;
  return `$${n.toFixed(2)}`;
}

export function formatRuleTitle(name = '') {
  const map = {
    'Ambiguous alias disambiguation': 'Shared nicknames',
    'Character liveness': 'Deceased characters',
    'Item ownership & intact state': 'Broken or missing items',
    'Arc payoff gate': 'Plot twist timing',
    'Blueprint banned phrases': 'Avoided clichés',
    'Blueprint & Scene Loom telemetry': 'Outline & style match'
  };
  return map[name] || name || 'Story rule';
}

export function formatFindingMessage(finding = {}) {
  const msg = String(finding.message || '');
  if (finding.status === 'PASS') {
    if (/ambiguous alias/i.test(msg)) return 'No confusing shared nicknames found.';
    if (/deceased character/i.test(msg)) return 'No deceased characters spoke or acted.';
    if (/destroyed item/i.test(msg)) return 'No broken or missing items were used.';
    if (/lock respected/i.test(msg)) return 'Future chapter twists stayed hidden.';
    if (/payoff gates respected/i.test(msg)) return 'Subplots stayed within their chapter schedule.';
    if (/State Gate verified/i.test(msg)) return 'All character and item states respected.';
    if (/Progression Cap verified/i.test(msg)) return 'All power levels and ranks stayed consistent.';
    if (/blueprint-banned phrase/i.test(msg)) return 'No banned clichés appeared in this draft.';
    return msg.replace(/\s+at\s+\(V=[^)]+\)/gi, '').replace(/\s+for\s+draft\s+v\d+/gi, '');
  }
  return msg
    .replace(/\s+at\s+\(V=[^)]+\)/gi, '')
    .replace(/\s+\(rev\s+\d+\)/gi, '');
}

export function formatReportSummary(report, findings = []) {
  if (!report) return '';
  const list = Array.isArray(findings) ? findings : [];
  if (report.overall_status === 'PASS') {
    return list.length ? `All ${list.length} story checks passed.` : 'All story checks passed.';
  }
  const issues = list.filter((f) => f.status !== 'PASS').length;
  return issues > 0
    ? `${issues} issue(s) to review before publishing.`
    : String(report.summary || 'Review needed.');
}
