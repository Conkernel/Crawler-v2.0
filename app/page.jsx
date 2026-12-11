'use client';
import { useEffect, useState } from 'react';
function readablePath(value) {
  try { return decodeURIComponent(new URL(value).pathname); } catch { return value; }
}
export default function HomePage() {
  const [stats,setStats]=useState(null);
  const [copyStatus,setCopyStatus]=useState('');
  async function copyLink(url) {
    try { await navigator.clipboard.writeText(url); setCopyStatus('Enlace copiado'); }
    catch { setCopyStatus('No se pudo copiar el enlace.'); }
  }
  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/stats',{signal:controller.signal}).then(r=>r.ok?r.json():null).then(data=>{if(data)setStats(data);}).catch(()=>{});
    const timer=setInterval(()=>{fetch('/api/stats',{signal:controller.signal}).then(r=>r.ok?r.json():null).then(data=>{if(data)setStats(data);}).catch(()=>{});},300000);
    return ()=>{clearInterval(timer);controller.abort();};
  },[]);
  const [keyword,setKeyword]=useState('');
  const [extension,setExtension]=useState('');
  const [query,setQuery]=useState(null);
  const [filters,setFilters]=useState({min:'',max:'',from:'',to:'',directory:'',sort:'default',includeUnknown:'true'});
  const [total,setTotal]=useState(0);
  const change=(e)=>setFilters(f=>({...f,[e.target.name]:e.target.value}));
  const [results,setResults]=useState([]);
  const [page,setPage]=useState(1);
  const [hasMore,setHasMore]=useState(false);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [searched,setSearched]=useState(false);
  async function search(q,ext,p,options) {
    setLoading(true);setError('');
    try {
      const params=new URLSearchParams({q,extension:ext,page:String(p),...options});
      const response=await fetch('/api/search?'+params,{signal:AbortSignal.timeout(30000)});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error);
      setResults(data.results);setPage(data.page);setHasMore(data.hasMore);setTotal(data.total);setQuery({q,ext,options});setSearched(true);
    } catch(e) {setError(e.message || 'Error de búsqueda');}
    finally {setLoading(false);}
  }
  return <div className="app-container">
    <aside className="sidebar">
      <div className="brand"><h1>Crawler<span className="highlight">Pro</span></h1><p>Búsqueda indexada de archivos</p></div>
      {stats && <details className="index-stats"><summary>Estado del índice · {Number(stats.files).toLocaleString('es-ES')} archivos</summary><p><strong>{Number(stats.files).toLocaleString('es-ES')}</strong> archivos indexados</p><p><strong>{Number(stats.directories).toLocaleString('es-ES')}</strong> directorios revisados</p>{Number.isFinite(Number(stats.total_directories)) && Number(stats.total_directories)>0 && <><p><strong>{Math.max(0,Number(stats.total_directories)-Number(stats.directories)).toLocaleString('es-ES')}</strong> directorios pendientes</p><progress aria-label="Progreso de indexación" value={Number(stats.directories)} max={Number(stats.total_directories)} style={{width:'100%'}}/><p>{Math.min(100,100*Number(stats.directories)/Number(stats.total_directories)).toFixed(2)}% completado</p></>}{stats.last_scan && <p>Última revisión: {new Date(stats.last_scan).toLocaleString('es-ES')}</p>}{stats.not_found>0 && <p>{stats.not_found} directorios no disponibles (404)</p>}{stats.files>0 && ['size','date'].map((field)=>(stats['files_with_'+field]!=null && <div key={field}><p>{field==='size'?'Tamaños':'Fechas'}: {Number(stats['files_with_'+field]).toLocaleString('es-ES')} / {Number(stats.files).toLocaleString('es-ES')}</p><progress aria-label={field==='size'?'Cobertura de tamaños':'Cobertura de fechas'} value={Number(stats['files_with_'+field])} max={Number(stats.files)} style={{width:'100%'}}/></div>))}</details>}
      <form className="search-form" onSubmit={e=>{e.preventDefault();search(keyword.trim(),extension.trim(),1,filters);}}>
        <div className="form-group"><label htmlFor="domain">Dominio indexado</label><input id="domain" value="elhacker.info" readOnly/></div>
        <div className="form-group"><label htmlFor="keyword">Palabra clave</label><input id="keyword" value={keyword} onChange={e=>setKeyword(e.target.value)} minLength={3} maxLength={100} required placeholder="p. ej., skills"/></div>
        <div className="form-group"><label htmlFor="extension">Extensión (opcional)</label><input id="extension" value={extension} onChange={e=>setExtension(e.target.value)} maxLength={12} pattern="[a-zA-Z0-9]*" placeholder="pdf, mp4, zip"/></div>
        <div className="search-actions"><button type="submit" disabled={loading}>{loading?'Buscando…':'Buscar archivos'}</button><button type="button" className="reset-filters" disabled={loading} onClick={()=>{setExtension('');setFilters({min:'',max:'',from:'',to:'',directory:'',sort:'default',includeUnknown:'true'});}}>Limpiar filtros</button></div>
        <details className="advanced-filters"><summary>Filtros avanzados</summary><div className="filter-grid">
        <div className="form-group"><label htmlFor="min">Tamaño mínimo (MiB)</label><input id="min" name="min" type="number" min="0" step="any" value={filters.min} onChange={change}/></div>
        <div className="form-group"><label htmlFor="max">Tamaño máximo (MiB)</label><input id="max" name="max" type="number" min="0" step="any" value={filters.max} onChange={change}/></div>
        <div className="form-group"><label htmlFor="from">Modificado desde (UTC)</label><input id="from" name="from" type="date" value={filters.from} onChange={change}/></div>
        <div className="form-group"><label htmlFor="to">Modificado hasta (UTC)</label><input id="to" name="to" type="date" value={filters.to} onChange={change}/></div>
        <div className="form-group"><label htmlFor="directory">Ruta (fragmento de URL)</label><input id="directory" name="directory" maxLength={300} value={filters.directory} onChange={change}/></div>
        <div className="form-group"><label htmlFor="sort">Ordenar por</label><select id="sort" name="sort" value={filters.sort} onChange={change}><option value="default">Orden del índice</option><option value="newest">Más recientes</option><option value="oldest">Más antiguos</option><option value="largest">Mayor tamaño</option><option value="smallest">Menor tamaño</option><option value="name">Nombre A-Z</option></select></div>
        </div><label className="unknown-toggle" style={{display:'flex',alignItems:'center',gap:'.4rem',marginTop:'.5rem'}}><input type="checkbox" style={{width:'auto',minHeight:0}} checked={filters.includeUnknown==='true'} onChange={e=>setFilters(f=>({...f,includeUnknown:String(e.target.checked)}))}/> Incluir archivos con metadatos desconocidos</label><p>{filters.includeUnknown==='true'?'Los archivos sin tamaño o fecha pueden aparecer aunque no sea posible comprobar el filtro.':'Solo se incluyen archivos que cumplen los filtros de metadatos aplicados.'}</p>
        </details>
        {error && <p className="error-message" role="alert">{error}</p>}
        <p>La indexación puede estar en curso. Solo se muestran archivos ya registrados.</p>
      </form>
    </aside>
    <main className="content-area">
      {searched?<section className="results-container" aria-live="polite">
        <div className="results-header"><h2>Resultados</h2><span className="badge">Página {page} · {Number(total).toLocaleString('es-ES')} coincidencias</span></div>
        <nav className="pagination" aria-label="Paginación"><button disabled={loading||page===1} onClick={()=>search(query.q,query.ext,page-1,query.options)}>Anterior</button><span>Página {page} de {Math.min(100,Math.max(1,Math.ceil(total/50)))}</span><button disabled={loading||!hasMore} onClick={()=>search(query.q,query.ext,page+1,query.options)}>Siguiente</button></nav>
        <p role="status" className="copy-status">{copyStatus}</p>
        {results.length?<ul className="results-grid compact-results">{results.map(item=><li key={item.url}><div className="file-info"><a href={item.url} target="_blank" rel="noopener noreferrer">{item.filename}</a><a className="directory-label" href={item.directory} target="_blank" rel="noopener noreferrer" title={readablePath(item.directory)}>{readablePath(item.directory)}</a></div><span className="file-meta">{item.extension?.toUpperCase()||'—'}</span><span className="file-meta" title={item.size_bytes==null?'Tamaño desconocido':'Tamaño aproximado'}>{item.size_bytes==null?'—':(Number(item.size_bytes)/1048576).toLocaleString('es-ES',{maximumSignificantDigits:3})+' MiB'}</span><span className="file-meta" title={item.remote_modified?'Fecha UTC':'Fecha desconocida'}>{item.remote_modified?new Date(item.remote_modified).toLocaleDateString('es-ES',{timeZone:'UTC'}):'—'}</span><button type="button" className="copy-link" onClick={()=>copyLink(item.url)} aria-label={'Copiar enlace de '+item.filename}>Copiar</button></li>)}</ul>:<div className="empty-state"><h3>No se encontraron coincidencias</h3><p>Prueba a limpiar los filtros o incluir metadatos desconocidos.</p></div>}
        <nav className="pagination" aria-label="Paginación"><button disabled={loading||page===1} onClick={()=>search(query.q,query.ext,page-1,query.options)}>Anterior</button><span>Página {page} de {Math.min(100,Math.max(1,Math.ceil(total/50)))}</span><button disabled={loading||!hasMore} onClick={()=>search(query.q,query.ext,page+1,query.options)}>Siguiente</button></nav>
      </section>:<div className="welcome-state"><div className="welcome-content"><h2>Listo para buscar</h2><p>Busca en el índice PostgreSQL sin rastrear la web en tiempo real.</p></div></div>}
    </main>
  </div>;
}
