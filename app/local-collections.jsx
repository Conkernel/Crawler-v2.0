import { useState } from 'react';
import { exportFiles, indexedLink } from './browser-state.mjs';

export function Favorites({ items, remove }) {
  const [filter, setFilter] = useState('');
  const [extension, setExtension] = useState('');
  const files = items.filter(item => indexedLink(item?.url) && typeof item.filename === 'string');
  const extensions = [...new Set(files.map(item => item.extension).filter(Boolean))].sort();
  const visible = files.filter(item => (!extension || item.extension === extension) &&
    (item.filename + ' ' + (item.directory ?? '')).toLowerCase().includes(filter.trim().toLowerCase()));
  return <section className="results-container local-collection">
    <h2>Favoritos</h2>
    <label>Buscar favoritos <input type="search" value={filter} onChange={event => setFilter(event.target.value)} /></label>
    <label>Filtrar por extensión <select value={extension} onChange={event => setExtension(event.target.value)}>
      <option value="">Todas</option>
      {extensions.map(value => <option key={value}>{value}</option>)}
    </select></label>
    <div className="result-tools">
      {['json', 'csv', 'txt'].map(format => <button key={format} disabled={!visible.length} onClick={() => exportFiles(visible, format, 'crawler-favoritos')}>Exportar {format.toUpperCase()}</button>)}
    </div>
    <p role="status">{visible.length} favoritos visibles</p>
    <ul className="results-grid">{visible.map(item => <li key={item.url}>
      <a href={indexedLink(item.url)} target="_blank" rel="noopener noreferrer">{item.filename}</a>
      <button onClick={() => {
        remove(item);
        if (extension && files.filter(file => file.extension === extension).length === 1) setExtension('');
      }} aria-label={'Quitar de favoritos ' + item.filename}>Quitar</button>
    </li>)}</ul>
  </section>;
}

export function SavedSearches({ entries, snapshot, apply, update }) {
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(null);
  const valid = entries.filter(entry => entry && typeof entry.name === 'string' && typeof entry.params === 'string');
  function save() {
    const params = snapshot();
    const label = name.trim();
    if (!params || !label) return;
    const id = editing ?? crypto.randomUUID();
    update(editing ? valid.map(entry => entry.id === id ? { id, name: label, params } : entry) : [...valid, { id, name: label, params }]);
    setEditing(null);
    setName('');
  }
  return <details className="advanced-filters">
    <summary>Búsquedas guardadas</summary>
    <label htmlFor="saved-search-name">Nombre de la búsqueda</label>
    <input id="saved-search-name" value={name} onChange={event => setName(event.target.value)} maxLength={80} />
    <div className="history-items">
      <button type="button" disabled={!name.trim()} onClick={save}>{editing ? 'Guardar cambios' : 'Guardar búsqueda'}</button>
      {editing && <button type="button" onClick={() => { setEditing(null); setName(''); }}>Cancelar edición</button>}
    </div>
    {valid.map(entry => <div key={entry.id} className="history-items">
      <button type="button" onClick={() => apply(entry.params, true)}>{entry.name}</button>
      <button type="button" aria-label={'Editar ' + entry.name} onClick={() => {
        if (apply(entry.params, false)) { setName(entry.name); setEditing(entry.id); }
      }}>Editar</button>
      <button type="button" aria-label={'Eliminar ' + entry.name} onClick={() => {
        update(valid.filter(item => item.id !== entry.id));
        if (editing === entry.id) { setEditing(null); setName(''); }
      }}>Eliminar</button>
    </div>)}
  </details>;
}
