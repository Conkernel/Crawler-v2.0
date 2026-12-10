'use client';
import { useState } from 'react';
export default function HomePage() {
  const [keyword,setKeyword]=useState('');
  const [extension,setExtension]=useState('');
  const [query,setQuery]=useState(null);
  const [results,setResults]=useState([]);
  const [page,setPage]=useState(1);
  const [hasMore,setHasMore]=useState(false);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [searched,setSearched]=useState(false);
  async function search(q,ext,p) {
    setLoading(true);setError('');
    try {
      const params=new URLSearchParams({q,extension:ext,page:String(p)});
      const response=await fetch('/api/search?'+params,{signal:AbortSignal.timeout(30000)});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error);
      setResults(data.results);setPage(data.page);setHasMore(data.hasMore);setQuery({q,ext});setSearched(true);
    } catch(e) {setError(e.message || 'Error de búsqueda');}
    finally {setLoading(false);}
  }
  return <div className="app-container">
    <aside className="sidebar">
      <div className="brand"><h1>Crawler<span className="highlight">Pro</span></h1><p>Búsqueda indexada de archivos</p></div>
      <form className="search-form" onSubmit={e=>{e.preventDefault();search(keyword.trim(),extension.trim(),1);}}>
        <div className="form-group"><label htmlFor="domain">Dominio indexado</label><input id="domain" value="elhacker.info" readOnly/></div>
        <div className="form-group"><label htmlFor="keyword">Palabra clave</label><input id="keyword" value={keyword} onChange={e=>setKeyword(e.target.value)} minLength={3} maxLength={100} required placeholder="p. ej., skills"/></div>
        <div className="form-group"><label htmlFor="extension">Extensión (opcional)</label><input id="extension" value={extension} onChange={e=>setExtension(e.target.value)} maxLength={12} pattern="[a-zA-Z0-9]*" placeholder="pdf, mp4, zip"/></div>
        <button type="submit" disabled={loading}>{loading?'Buscando…':'Buscar archivos'}</button>
        {error && <p className="error-message" role="alert">{error}</p>}
        <p>La indexación puede estar en curso. Solo se muestran archivos ya registrados.</p>
      </form>
    </aside>
    <main className="content-area">
      {searched?<section className="results-container" aria-live="polite">
        <div className="results-header"><h2>Resultados</h2><span className="badge">Página {page} · {results.length} archivos</span></div>
        {results.length?<ul className="results-grid">{results.map(item=><li key={item.url}><a href={item.url} target="_blank" rel="noopener noreferrer">{item.filename}</a><a className="directory-label" href={item.directory} target="_blank" rel="noopener noreferrer">Carpeta: {item.directory}</a></li>)}</ul>:<div className="empty-state"><h3>No se encontraron coincidencias</h3></div>}
        <div style={{display:'flex',gap:'1rem',marginTop:'1rem'}}><button disabled={loading||page===1} onClick={()=>search(query.q,query.ext,page-1)}>Anterior</button><button disabled={loading||!hasMore} onClick={()=>search(query.q,query.ext,page+1)}>Siguiente</button></div>
      </section>:<div className="welcome-state"><div className="welcome-content"><h2>Listo para buscar</h2><p>Busca en el índice PostgreSQL sin rastrear la web en tiempo real.</p></div></div>}
    </main>
  </div>;
}
