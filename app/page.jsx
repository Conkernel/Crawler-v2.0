'use client';
import { useEffect, useRef, useState } from 'react';
import { defaultFilters, readSearch, searchParams } from './search-parameters.mjs';
import { exportFiles, indexedLink, useLocalState } from './browser-state.mjs';
import { Favorites, SavedSearches } from './local-collections';
const emptyList = [];
const initialPreferences = { extension: '', options: defaultFilters };
const advancedSearch = process.env.NEXT_PUBLIC_CRAWLER_SEARCH_V5 === 'true';
function readablePath(value) {
  try { return decodeURIComponent(new URL(value).pathname); } catch { return value; }
}
const sortLabels={relevance:'Relevancia',default:'Orden del índice',name:'Nombre A-Z',newest:'Más recientes',oldest:'Más antiguos',largest:'Mayor tamaño',smallest:'Menor tamaño'};
function Highlight({ text, groups }) {
  const terms = [...new Set(groups.flat().filter(term => !term.exclude).map(term => term.text))].sort((a,b) => b.length-a.length);
  return text.split(new RegExp('(' + terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'giu')).map((part, index) => index % 2 ? <mark key={index}>{part}</mark> : part);
}
export default function HomePage() {
  const [history,setHistory]=useState([]);
  useEffect(()=>{
    try {const saved=JSON.parse(localStorage.getItem('crawler-history')||'[]');if(Array.isArray(saved))setHistory(saved.filter(x=>typeof x==='string').slice(0,10));}catch{}
  },[]);
  function remember(q){
    setHistory(previous=>{const next=[q,...previous.filter(x=>x!==q)].slice(0,10);try{localStorage.setItem('crawler-history',JSON.stringify(next));}catch{}return next;});
  }
  const [favorites, setFavorites] = useLocalState('favorites', emptyList);
  const [saved, setSaved] = useLocalState('saved-searches', emptyList);
  const [preferences, setPreferences, preferencesReady] = useLocalState('preferences', initialPreferences);
  const [theme, setTheme] = useLocalState('theme', 'auto');
  const [density, setDensity] = useLocalState('density', 'compact');
  const [showFavorites, setShowFavorites] = useState(false);
  const [stats,setStats]=useState(null);
  const activeRequest=useRef(null);
  const [elapsed,setElapsed]=useState(null);
  const [copyStatus,setCopyStatus]=useState('');
  async function copyLink(url,count=1) {
    try { await navigator.clipboard.writeText(url); setCopyStatus(count===1?'Enlace copiado':count+' enlaces copiados'); }
    catch { setCopyStatus('No se pudo copiar el enlace.'); }
  }
  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/stats',{signal:controller.signal}).then(r=>r.ok?r.json():null).then(data=>{if(data)setStats(data);}).catch(()=>{});
    return ()=>controller.abort();
  },[]);
  const [keyword,setKeyword]=useState('');
  const [extension,setExtension]=useState('');
  const [query,setQuery]=useState(null);
  const [filters,setFilters]=useState(defaultFilters);
  const [total,setTotal]=useState(0);
  const change=(e)=>setFilters(f=>({...f,[e.target.name]:e.target.value}));
  const [results,setResults]=useState([]);
  const [selected,setSelected]=useState([]);
  const selectedResults=results.filter(x=>selected.includes(x.url));
  const [page,setPage]=useState(1);
  const [hasMore,setHasMore]=useState(false);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [searched,setSearched]=useState(false);
  const dirty=query && (query.q!==keyword.trim()||query.ext!==extension.trim()||JSON.stringify(query.options)!==JSON.stringify(filters));
  useEffect(()=>()=>activeRequest.current?.abort(),[]);
  useEffect(() => {
    if (!preferencesReady) return;
    function restore() {
      if (new URLSearchParams(location.search).has('q')) applySearch(location.search, true);
      else {
        try {
          const value = readSearch(searchParams('archivo', preferences.extension ?? '', 1, preferences.options));
          setExtension(value.ext);
          setFilters(advancedSearch ? value.options : { ...value.options, scope: 'name', fuzzy: 'false' });
        } catch { setExtension(''); setFilters(defaultFilters); }
      }
    }
    restore();
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [preferencesReady]);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  function snapshot() {
    try {
      const value = readSearch(searchParams(keyword, extension, 1, filters));
      return searchParams(value.q, value.ext, 1, value.options).toString();
    } catch (error) { setError(error.message); return null; }
  }
  function applySearch(params, run) {
    try {
      if (params.length > 4000) throw new Error('El enlace de búsqueda es demasiado largo.');
      const value = readSearch(new URLSearchParams(params));
      setKeyword(value.q); setExtension(value.ext); setFilters(value.options);
      if (run) { setShowFavorites(false); search(value.q, value.ext, value.page, value.options); }
      return true;
    } catch (error) { setError(error.message); return false; }
  }
  function toggleFavorite(item) {
    const url = indexedLink(item.url);
    if (!url) return;
    setFavorites(previous => previous.some(entry => indexedLink(entry?.url) === url)
      ? previous.filter(entry => indexedLink(entry?.url) !== url) : [...previous, { ...item, url }]);
  }
  async function search(q,ext,p,options) {
    let normalized;
    try { normalized = readSearch(searchParams(q, ext, p, options)); }
    catch (error) { setError(error.message); return; }
    ({ q, ext, options } = normalized);
    setExtension(ext); setFilters(options); setShowFavorites(false);
    activeRequest.current?.abort();
    const controller=new AbortController();
    activeRequest.current=controller;
    const start=performance.now();
    setLoading(true);setError('');setCopyStatus('');
    const timeout=setTimeout(()=>controller.abort(),30000);
    try {
      const params=searchParams(q, ext, p, options);
      const response=await fetch('/api/search?'+params,{signal:controller.signal,cache:'no-store'});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error);
      if(activeRequest.current!==controller||controller.signal.aborted)return;
      setElapsed(Math.round(performance.now()-start));
      if(p===1)remember(q);
      setPreferences({ extension: ext, options });
      window.history.replaceState(null, '', '?' + params);
      setSelected([]);setResults(data.results.filter(item => indexedLink(item?.url) && typeof item.filename === 'string'));setPage(data.page);setHasMore(data.hasMore);setTotal(data.total);setQuery({q,ext,options,groups:normalized.args.p_groups});setSearched(true);
    } catch(e) {if(activeRequest.current===controller)setError(controller.signal.aborted?'Búsqueda cancelada o tiempo agotado.':e.message || 'Error de búsqueda');}
    finally {clearTimeout(timeout);if(activeRequest.current===controller){activeRequest.current=null;setLoading(false);}}
  }
  function sortBy(sort){
    const options={...query.options,sort};
    setFilters(options);
    search(query.q,query.ext,1,options);
  }
  const exportResults = (items = results, format = 'json') => exportFiles(items, format);
  return <div className="app-container" data-density={["compact","normal","wide"].includes(density) ? density : "compact"}>
    <aside className="sidebar">
      <div className="brand"><h1>Crawler<span className="highlight">Pro</span></h1><p>Búsqueda indexada de archivos</p></div>
      <nav className="history-items" aria-label="Vistas"><button aria-pressed={!showFavorites} onClick={()=>setShowFavorites(false)}>Búsqueda</button><button aria-pressed={showFavorites} onClick={()=>setShowFavorites(true)}>Favoritos</button></nav>
      {stats && <details className="index-stats"><summary>Estado del índice · {Number(stats.files).toLocaleString('es-ES')} archivos</summary><p><strong>{Number(stats.files).toLocaleString('es-ES')}</strong> archivos indexados</p><p><strong>{Number(stats.directories).toLocaleString('es-ES')}</strong> directorios revisados</p>{Number.isFinite(Number(stats.total_directories)) && Number(stats.total_directories)>0 && <><p><strong>{Math.max(0,Number(stats.total_directories)-Number(stats.directories)).toLocaleString('es-ES')}</strong> directorios pendientes</p><progress aria-label="Progreso de indexación" value={Number(stats.directories)} max={Number(stats.total_directories)} style={{width:'100%'}}/><p>{Math.min(100,100*Number(stats.directories)/Number(stats.total_directories)).toFixed(2)}% completado</p></>}{stats.last_scan && <p>Última revisión: {new Date(stats.last_scan).toLocaleString('es-ES')}</p>}{stats.not_found>0 && <p>{stats.not_found} directorios no disponibles (404)</p>}{stats.files>0 && ['size','date'].map((field)=>(stats['files_with_'+field]!=null && <div key={field}><p>{field==='size'?'Tamaños':'Fechas'}: {Number(stats['files_with_'+field]).toLocaleString('es-ES')} / {Number(stats.files).toLocaleString('es-ES')}</p><progress aria-label={field==='size'?'Cobertura de tamaños':'Cobertura de fechas'} value={Number(stats['files_with_'+field])} max={Number(stats.files)} style={{width:'100%'}}/></div>))}</details>}
      <form className="search-form" onSubmit={e=>{e.preventDefault();search(keyword.trim(),extension.trim(),1,filters);}}>
        <div className="form-group"><label htmlFor="domain">Dominio indexado</label><input id="domain" value="elhacker.info" readOnly/></div>
        <div className="form-group"><label htmlFor="keyword">Palabra clave</label><input id="keyword" value={keyword} onChange={e=>setKeyword(e.target.value)} minLength={3} maxLength={100} required placeholder="java -javascript"/></div>
        <div className="form-group"><label htmlFor="extension">Extensiones (opcional)</label><input id="extension" value={extension} onChange={e=>setExtension(e.target.value)} maxLength={120} placeholder="pdf, mp4, epub"/></div>
        <details className="advanced-filters"><summary>Sintaxis de búsqueda</summary><p>java spring: ambas palabras. java -javascript: exclusión. &quot;spring boot&quot;: frase exacta. linux OR debian: cualquiera de las dos (OR en mayúsculas). {advancedSearch ? 'Selecciona los campos en los filtros avanzados.' : 'Se busca en el nombre del archivo.'}</p></details>
        <div className="search-actions"><button type="submit" disabled={loading}>{loading?'Buscando…':'Buscar archivos'}</button><button type="button" className="reset-filters" disabled={loading} onClick={()=>{setExtension('');setFilters(defaultFilters);}}>Limpiar filtros</button></div>
        <details className="advanced-filters"><summary>Preferencias</summary>
          <label htmlFor="theme">Tema</label><select id="theme" value={theme} onChange={event => setTheme(event.target.value)}><option value="auto">Automático</option><option value="light">Claro</option><option value="dark">Oscuro</option></select>
          <label htmlFor="density">Densidad de resultados</label><select id="density" value={["compact","normal","wide"].includes(density) ? density : "compact"} onChange={event=>setDensity(event.target.value)}><option value="compact">Compacta</option><option value="normal">Normal</option><option value="wide">Amplia</option></select>
          <button type="button" className="reset-filters" onClick={()=>{setDensity("compact");setTheme("auto");setExtension("");setFilters(defaultFilters);setPreferences(initialPreferences);}}>Restablecer preferencias</button>
        </details>
        <SavedSearches entries={saved} snapshot={snapshot} apply={applySearch} update={setSaved} />
        {history.length>0 && <details className="search-history"><summary>Historial local</summary><div className="history-items">{history.map(q=><button type="button" key={q} disabled={loading} onClick={()=>setKeyword(q)}>{q}</button>)}</div><button type="button" className="reset-filters" onClick={()=>{setHistory([]);try{localStorage.removeItem('crawler-history');}catch{}}}>Borrar historial</button></details>}
        <details className="advanced-filters"><summary>Filtros avanzados</summary><div className="filter-grid">
        {advancedSearch && <>
          <div className="form-group"><label htmlFor="scope">Buscar en</label><select id="scope" name="scope" value={filters.scope} onChange={change}><option value="name">Nombre del archivo</option><option value="path">Ruta de la carpeta</option><option value="both">Nombre y ruta</option></select></div>
          <div className="form-group"><label htmlFor="fuzzy">Coincidencia aproximada</label><select id="fuzzy" name="fuzzy" value={filters.fuzzy} onChange={change}><option value="false">Desactivada</option><option value="true">Activada</option></select></div>
        </>}
        <div className="form-group"><label htmlFor="min">Tamaño mínimo (MiB)</label><input id="min" name="min" type="number" min="0" step="any" value={filters.min} onChange={change}/></div>
        <div className="form-group"><label htmlFor="max">Tamaño máximo (MiB)</label><input id="max" name="max" type="number" min="0" step="any" value={filters.max} onChange={change}/></div>
        <div className="form-group"><label htmlFor="from">Modificado desde (UTC)</label><input id="from" name="from" type="date" value={filters.from} onChange={change}/></div>
        <div className="form-group"><label htmlFor="to">Modificado hasta (UTC)</label><input id="to" name="to" type="date" value={filters.to} onChange={change}/></div>
        <div className="form-group"><label htmlFor="directory">Ruta (fragmento de URL)</label><input id="directory" name="directory" maxLength={300} value={filters.directory} onChange={change}/></div>
        <div className="form-group"><label htmlFor="sort">Ordenar por</label><select id="sort" name="sort" value={filters.sort} onChange={change}><option value="default">Orden del índice</option><option value="relevance">Relevancia</option><option value="newest">Más recientes</option><option value="oldest">Más antiguos</option><option value="largest">Mayor tamaño</option><option value="smallest">Menor tamaño</option><option value="name">Nombre A-Z</option></select></div>
        </div><label className="unknown-toggle" style={{display:'flex',alignItems:'center',gap:'.4rem',marginTop:'.5rem'}}><input type="checkbox" style={{width:'auto',minHeight:0}} checked={filters.includeUnknown==='true'} onChange={e=>setFilters(f=>({...f,includeUnknown:String(e.target.checked)}))}/> Incluir archivos con metadatos desconocidos</label><p>{filters.includeUnknown==='true'?'Los archivos sin tamaño o fecha pueden aparecer aunque no sea posible comprobar el filtro.':'Solo se incluyen archivos con tamaño y fecha conocidos que cumplen los filtros.'}</p>
        </details>
        {loading && <button type="button" className="cancel-button" onClick={()=>activeRequest.current?.abort()}>Cancelar búsqueda</button>}
        {dirty && <p role="status">Filtros modificados: pulsa Buscar archivos para aplicarlos.</p>}
        {error && <p className="error-message" role="alert">{error}</p>}
        <p>La indexación puede estar en curso. Solo se muestran archivos ya registrados.</p>
      </form>
    </aside>
    <main className="content-area">
      {showFavorites?<Favorites items={favorites} remove={toggleFavorite}/>:searched?<section className="results-container" aria-live="polite" aria-busy={loading}>
        <div className="results-header"><h2>Resultados</h2><span className="badge">Página {page} · {Number(total).toLocaleString('es-ES')} coincidencias</span></div>
        <nav className="pagination" aria-label="Paginación"><button disabled={loading||dirty||page===1} onClick={()=>search(query.q,query.ext,page-1,query.options)}>Anterior</button><span>Página {page} de {Math.min(100,Math.max(1,Math.ceil(total/50)))}</span><button disabled={loading||dirty||!hasMore} onClick={()=>search(query.q,query.ext,page+1,query.options)}>Siguiente</button></nav>
        <button type="button" onClick={()=>copyLink(new URL("?" + searchParams(query.q, query.ext, page, query.options), location.href).href)}>Copiar enlace de búsqueda</button>
        <p className="applied-filters">Orden aplicado: {sortLabels[query.options.sort]} · {elapsed} ms · {query.options.includeUnknown==='true'?'Incluye metadatos desconocidos':'Solo metadatos completos'}</p>
        {['newest','oldest','largest','smallest'].includes(query.options.sort) && <p className="applied-filters">Los valores desconocidos aparecen al final; su orden puede no cambiar.</p>}
        {results.length>0 && <div className="result-columns"><button disabled={loading||dirty} onClick={()=>sortBy('name')}>Archivo / carpeta</button><span>Ext.</span><button disabled={loading||dirty} onClick={()=>sortBy(query.options.sort==='largest'?'smallest':'largest')}>Tamaño</button><button disabled={loading||dirty} onClick={()=>sortBy(query.options.sort==='newest'?'oldest':'newest')}>Fecha UTC</button><span>Enlace</span></div>}
        {results.length>0 && <div className="result-tools"><button disabled={loading} onClick={()=>exportResults()}>Exportar página JSON</button><button disabled={loading} onClick={()=>copyLink(results.map(x=>x.url).join('\n'),results.length)}>Copiar todos los enlaces visibles</button><button disabled={loading} onClick={()=>setSelected(selected.length===results.length?[]:results.map(x=>x.url))}>{selected.length===results.length?'Deseleccionar todos':'Seleccionar todos'}</button><button disabled={loading||!selected.length} onClick={()=>copyLink(selectedResults.map(x=>x.url).join('\n'),selected.length)}>Copiar selección ({selected.length})</button><button disabled={loading||!selected.length} onClick={()=>exportResults(selectedResults)}>Exportar selección JSON</button><button disabled={loading} onClick={()=>exportResults(selected.length?selectedResults:results,'csv')}>Exportar CSV ({selected.length||results.length})</button><button disabled={loading} onClick={()=>exportResults(selected.length?selectedResults:results,'txt')}>Exportar TXT ({selected.length||results.length})</button></div>}
        <p role="status" className="copy-status">{copyStatus}</p>
        {results.length?<ul className="results-grid compact-results">{results.map(item=><li key={item.url}><div className="file-info"><label className="result-select"><input type="checkbox" aria-label={'Seleccionar '+item.filename} checked={selected.includes(item.url)} onChange={e=>setSelected(prev=>e.target.checked?[...prev,item.url]:prev.filter(x=>x!==item.url))}/></label><button type="button" className="favorite-toggle" aria-label={"Favorito: " + item.filename} aria-pressed={favorites.some(entry=>indexedLink(entry?.url)===indexedLink(item.url))} onClick={()=>toggleFavorite(item)}>★</button><div className="file-text"><a href={indexedLink(item.url)} target="_blank" rel="noopener noreferrer"><Highlight text={item.filename} groups={query.groups}/></a><a className="directory-label" href={indexedLink(item.directory)} target="_blank" rel="noopener noreferrer" title={readablePath(item.directory)}>{readablePath(item.directory)}</a></div></div><span className="file-meta">{item.extension?.toUpperCase()||'—'}</span><span className="file-meta" title={item.size_bytes==null?'Tamaño desconocido':'Tamaño aproximado'}>{item.size_bytes==null?'—':(Number(item.size_bytes)/1048576).toLocaleString('es-ES',{maximumSignificantDigits:3})+' MiB'}</span><span className="file-meta" title={item.remote_modified?'Fecha UTC':'Fecha desconocida'}>{item.remote_modified?new Date(item.remote_modified).toLocaleDateString('es-ES',{timeZone:'UTC'}):'—'}</span><button type="button" className="copy-link" onClick={()=>copyLink(item.url)} aria-label={'Copiar enlace de '+item.filename}>Copiar</button></li>)}</ul>:<div className="empty-state"><h3>No se encontraron coincidencias</h3><p>Prueba a limpiar los filtros o incluir metadatos desconocidos.</p></div>}
        <nav className="pagination" aria-label="Paginación"><button disabled={loading||dirty||page===1} onClick={()=>search(query.q,query.ext,page-1,query.options)}>Anterior</button><span>Página {page} de {Math.min(100,Math.max(1,Math.ceil(total/50)))}</span><button disabled={loading||dirty||!hasMore} onClick={()=>search(query.q,query.ext,page+1,query.options)}>Siguiente</button></nav>
      </section>:<div className="welcome-state" aria-busy={loading}><div className="welcome-content"><h2 role="status">{loading?'Buscando archivos…':'Listo para buscar'}</h2><p>Busca en el índice PostgreSQL sin rastrear la web en tiempo real.</p></div></div>}
    </main>
  </div>;
}
