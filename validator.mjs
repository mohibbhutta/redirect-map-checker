/**
 * Redirect map validation, without any network or browser dependency.
 * A valid map is not evidence that the live server is configured correctly.
 */
export const MAX_ROWS = 2000;
export const MAX_CHARS = 1_000_000;
const REDIRECT_CODES = new Set(['301', '302', '303', '307', '308']);

export function parseCSV(input) {
  if (typeof input !== 'string') throw new TypeError('CSV text is required.');
  if (input.length > MAX_CHARS) throw new Error('CSV exceeds the 1 MB text limit.');
  const s = input.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], field = '', quoted = false, closed = false;
  function finishField() { row.push(field); field = ''; closed = false; }
  function finishRow() {
    finishField();
    if (row.some(value => value.trim() !== '')) rows.push(row);
    row = [];
    if (rows.length > MAX_ROWS + 1) throw new Error('Maximum 2,000 redirect rows.');
  }
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else field += c;
    } else if (c === ',') {
      finishField();
    } else if (c === '\r' || c === '\n') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      finishRow();
    } else if (closed) {
      if (!/\s/.test(c)) throw new Error('Unexpected character after a quoted CSV field.');
    } else if (c === '"') {
      if (field !== '') throw new Error('Unexpected quote in an unquoted CSV field.');
      quoted = true;
    } else field += c;
  }
  if (quoted) throw new Error('Unclosed CSV quotation mark.');
  if (row.length || field || closed) finishRow();
  return rows;
}

export function validateOrigin(value) {
  let url;
  try { url = new URL(value.trim()); }
  catch { throw new Error('Enter a full site origin, e.g. https://example.com'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
    url.pathname !== '/' || url.search || url.hash)
    throw new Error('Use an HTTP(S) site origin with no credentials, path, query or fragment.');
  return url.origin;
}

function toURL(value, origin) {
  const raw = value.trim();
  if (!raw || /[\s\u0000-\u001f]/.test(raw) || raw.includes('\\')) return null;
  if (!/^https?:\/\//i.test(raw) && (!raw.startsWith('/') || raw.startsWith('//'))) return null;
  try {
    const url = new URL(raw, origin);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return url;
  } catch { return null; }
}
const keyFor = url => url.origin + url.pathname + url.search;

export function auditMap(csv, siteOrigin) {
  const origin = validateOrigin(siteOrigin);
  const parsed = parseCSV(csv);
  if (parsed.length < 2) throw new Error('Include a header row and at least one mapping.');
  const header = parsed[0].map(s => s.trim().toLowerCase());
  if (header.length < 2 || header.length > 3 || header[0] !== 'source' ||
    header[1] !== 'destination' || (header.length === 3 && header[2] !== 'status'))
    throw new Error('Expected header: source,destination,status (status is optional).');
  const rows = parsed.slice(1).map((fields, i) => ({
    row: i + 2, source: (fields[0] || '').trim(), destination: (fields[1] || '').trim(),
    status: (fields[2] || '301').trim(), issues: [], _fields: fields
  }));
  const issue = (row, code, severity, message) => {
    if (!row.issues.some(item => item.code === code)) row.issues.push({code, severity, message});
  };
  const groups = new Map();
  for (const row of rows) {
    if (row._fields.length !== header.length) issue(row, 'columns', 'error', 'Unexpected number of CSV columns.');
    const from = toURL(row.source, origin), to = toURL(row.destination, origin);
    if (!from) issue(row, 'source', 'error', 'Use a full HTTP(S) URL or a root-relative path for the source.');
    if (!to) issue(row, 'destination', 'error', 'Use a full HTTP(S) URL or a root-relative path for the destination.');
    if (!REDIRECT_CODES.has(row.status)) issue(row, 'status', 'error', 'Use 301, 302, 303, 307 or 308.');
    if (!from || !to) continue;
    row._from = keyFor(from); row._to = keyFor(to);
    if (from.hash) issue(row, 'source-fragment', 'warning', 'Source fragments are not sent to the server.');
    if (to.hash) issue(row, 'destination-fragment', 'warning', 'Review destination fragments; loop checking ignores them.');
    if (from.origin !== origin) issue(row, 'external-source', 'warning', 'Source is outside the stated site origin.');
    if (to.origin !== origin) issue(row, 'external-destination', 'warning', 'Destination is outside the stated site origin; confirm it is intended.');
    if (row._from === row._to) issue(row, 'self', 'error', 'Source redirects to itself.');
    if (!groups.has(row._from)) groups.set(row._from, []);
    groups.get(row._from).push(row);
  }
  const edges = new Map();
  for (const [from, group] of groups) {
    const targets = new Set(group.map(r => r._to + ' ' + r.status));
    if (group.length > 1) {
      for (const row of group)
        issue(row, targets.size > 1 ? 'conflict' : 'duplicate', targets.size > 1 ? 'error' : 'warning',
          targets.size > 1 ? 'Conflicting rows use the same source.' : 'Duplicate mapping; keep one row.');
    }
    if (targets.size === 1 && group.every(r => !r.issues.some(x => x.severity === 'error' && x.code !== 'self')))
      edges.set(from, group[0]._to);
  }
  // Walk each functional graph once, then classify paths that reach a cycle.
  const outcomes = new Map();
  for (const source of edges.keys()) {
    if (outcomes.has(source)) continue;
    const path = [], positions = new Map();
    let current = source;
    while (edges.has(current) && !outcomes.has(current) && !positions.has(current)) {
      positions.set(current, path.length); path.push(current); current = edges.get(current);
    }
    const loop = positions.has(current);
    let terminal = loop ? 'cycle' : outcomes.get(current) || 'terminal';
    if (loop) {
      const first = positions.get(current);
      for (let i = first; i < path.length; i++) outcomes.set(path[i], 'cycle');
      terminal = 'leads-to-cycle';
    } else if (terminal === 'cycle' || terminal === 'leads-to-cycle') terminal = 'leads-to-cycle';
    for (let i = path.length - 1; i >= 0; i--) if (!outcomes.has(path[i])) outcomes.set(path[i], terminal);
  }
  for (const row of rows) {
    if (!edges.has(row._from)) continue;
    const outcome = outcomes.get(row._from);
    if (outcome === 'cycle') issue(row, 'cycle', 'error', 'This mapping belongs to a redirect cycle.');
    else if (outcome === 'leads-to-cycle') issue(row, 'cycle-path', 'error', 'Destination ultimately leads into a cycle.');
    else if (edges.has(row._to)) issue(row, 'chain', 'warning', 'Destination is another source in this map; consider redirecting directly to the final URL.');
  }
  const cleanRows = rows.map(({_fields, _from, _to, ...row}) => row);
  return {
    origin, rows: cleanRows,
    summary: {
      total: rows.length,
      errors: rows.filter(r => r.issues.some(i => i.severity === 'error')).length,
      warnings: rows.filter(r => !r.issues.some(i => i.severity === 'error') && r.issues.length > 0).length,
      clean: rows.filter(r => r.issues.length === 0).length
    }
  };
}
