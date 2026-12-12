import { parseSearch } from './search-syntax.mjs';

export const defaultFilters = Object.freeze({ min: '', max: '', from: '', to: '', directory: '', sort: 'default', includeUnknown: 'true', scope: 'name', fuzzy: 'false' });
const sorts = new Set(['default', 'newest', 'oldest', 'largest', 'smallest', 'name', 'relevance']);
const bytes = value => value === '' ? null : Math.round(Number(value) * 1048576);
const validSize = value => value === '' || (/^\d+(?:\.\d+)?$/.test(value) && Number.isSafeInteger(bytes(value)));
const validDate = value => !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000') && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value);

export function searchParams(q, extension, page, options) {
  return new URLSearchParams({ q, extension, page: String(page), ...options });
}

export function readSearch(params) {
  for (const key of ['q', 'extension', 'page', ...Object.keys(defaultFilters)]) {
    if (params.getAll(key).length > 1) throw new Error('Hay parámetros de búsqueda repetidos.');
  }
  const q = (params.get('q') ?? '').trim();
  const ext = (params.get('extension') ?? '').trim().toLowerCase().replace(/\s*,\s*/g, ',');
  const rawPage = params.get('page') || '1';
  const page = Number(rawPage);
  if (q.length < 3 || q.length > 100) throw new Error('Introduce una consulta de entre 3 y 100 caracteres.');
  if (!/^(?:[a-z0-9]{1,12}(?:,[a-z0-9]{1,12}){0,7})?$/.test(ext)) throw new Error('Introduce hasta ocho extensiones válidas separadas por comas.');
  if (!/^\d{1,3}$/.test(rawPage) || page < 1 || page > 100) throw new Error('La página debe estar entre 1 y 100.');
  const options = Object.fromEntries(Object.entries(defaultFilters).map(([key, fallback]) => [key, params.get(key) || fallback]));
  options.directory = options.directory.trim();
  const { min, max, from, to, directory, sort, includeUnknown } = options;
  if (!['name', 'path', 'both'].includes(options.scope) || !['true', 'false'].includes(options.fuzzy)) throw new Error('Modalidad de búsqueda no válida.');
  if (q.includes('\0') || directory.includes('\0')) throw new Error('La consulta contiene caracteres no válidos.');
  if (!validSize(min) || !validSize(max) || (min && max && bytes(min) > bytes(max)) || !validDate(from) || !validDate(to) || (from && to && from > to) || directory.length > 300 || !sorts.has(sort) || !['true', 'false'].includes(includeUnknown)) {
    throw new Error('Revisa los rangos de tamaño y fecha, la ruta y el criterio de ordenación.');
  }
  const groups = parseSearch(q);
  return { q, ext, page, options, args: { p_include_unknown: includeUnknown === 'true', p_query: q, p_groups: groups, p_extension: ext, p_page: page, p_min_bytes: bytes(min), p_max_bytes: bytes(max), p_from: from || null, p_to: to || null, p_directory: directory, p_sort: sort } };
}
