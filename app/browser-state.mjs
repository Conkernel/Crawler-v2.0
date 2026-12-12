import { useEffect, useState } from 'react';

export function useLocalState(key, initial) {
  const [value, setValue] = useState(initial);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('crawler-' + key));
      if (saved !== null && typeof saved === typeof initial && Array.isArray(saved) === Array.isArray(initial)) setValue(saved);
    } catch {}
    setReady(true);
  }, [key, initial]);
  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem('crawler-' + key, JSON.stringify(value)); } catch {}
  }, [key, ready, value]);
  return [value, setValue, ready];
}

export function indexedLink(value) {
  try {
    const url = new URL(value);
    if (url.origin === 'https://elhacker.info' && !url.username && !url.password) return url.href;
  } catch {}
  return undefined;
}

export function exportFiles(items, format, filename = 'crawler-resultados') {
  const csvCell = value => {
    const cell = String(value ?? '');
    const safe = /^[\s\u0000-\u001f]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(cell) ? "'" + cell : cell;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const fields = ['filename', 'url', 'directory', 'extension', 'size_bytes', 'remote_modified'];
  const content = format === 'txt' ? items.map(item => item.url).join('\n')
    : format === 'csv' ? '\uFEFF' + [fields.join(';'), ...items.map(item => fields.map(field => csvCell(item[field])).join(';'))].join('\r\n')
    : JSON.stringify(items, null, 2);
  const type = { csv: 'text/csv', txt: 'text/plain', json: 'application/json' }[format];
  const url = URL.createObjectURL(new Blob([content], { type: type + ';charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename + '.' + format;
  link.hidden = true;
  document.body.append(link);
  try { link.click(); }
  finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
