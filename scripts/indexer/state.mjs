const day = 86_400_000;

export function conditionalHeaders(previous, now = Date.now()) {
  const age = now - Date.parse(previous?.http_full_scan);
  if (!previous?.last_scanned || !(age >= 0 && age < 7 * day)) return {};
  const headers = {};
  if (previous.http_etag) headers['If-None-Match'] = previous.http_etag;
  if (previous.http_last_modified) headers['If-Modified-Since'] = previous.http_last_modified;
  return headers;
}

export function review(previous, unchanged, now) {
  const previousDays = previous?.review_days ??
    (Date.parse(previous?.next_scan) - Date.parse(previous?.last_scanned)) / day;
  const days = unchanged ? Math.min(7, Math.max(2, Math.ceil(previousDays * 2) || 7))
    : previous?.last_scanned ? 1 : 7;
  return { days, next: new Date(Date.parse(now) + days * day).toISOString() };
}

export function observation(previous, outcome, now, validators = {}) {
  const calendar = review(previous, outcome !== 'changed', now);
  if (outcome === 'not-modified') {
    calendar.next = new Date(Math.min(Date.parse(calendar.next), Date.parse(previous.http_full_scan) + 7 * day)).toISOString();
  }
  const base = { last_scanned: now, next_scan: calendar.next, error_count: 0, last_error: null };
  const history = {
    review_days: calendar.days,
    changed_scans: Number(previous?.changed_scans ?? 0) + Number(outcome === 'changed'),
    unchanged_scans: Number(previous?.unchanged_scans ?? 0) + Number(outcome !== 'changed'),
    last_changed_at: outcome === 'changed' ? now : previous?.last_changed_at ?? null,
  };
  if (outcome !== 'not-modified') {
    history.http_full_scan = now;
    history.http_etag = validators.etag ?? null;
    history.http_last_modified = validators.lastModified ?? null;
  }
  return { base, history };
}

export function shouldReconcile(enabled, listing, notModified = false) {
  return enabled && !notModified && listing?.canReconcile === true;
}
