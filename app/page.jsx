'use client';

import { useRef, useState } from 'react';

export default function HomePage() {
    const [targetUrl, setTargetUrl] = useState('https://elhacker.info/');
    const [keyword, setKeyword] = useState('');
    const [results, setResults] = useState([]);
    const [loading, setLoading] = useState(false);
    const [searched, setSearched] = useState(false);
    const [error, setError] = useState('');
    const [progress, setProgress] = useState('');
    const [truncated, setTruncated] = useState(false);
    const [scanMode, setScanMode] = useState('crawl');
    const controllerRef = useRef(null);

    async function handleSubmit(event) {
        event.preventDefault();
        setLoading(true);
        setError('');
        setResults([]);
        setSearched(false);
        setTruncated(false);

        const controller = new AbortController();
        controllerRef.current = controller;
        let cursor = null;
        const found = new Map();

        try {
            let completed = false;
            while (!completed) {
                const response = await fetch('/api/crawl', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    signal: controller.signal,
                    body: JSON.stringify({ targetUrl: targetUrl.trim(), keyword: keyword.trim(), cursor })
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || 'No se pudo completar la búsqueda.');

                for (const result of data.results || []) found.set(result.url, result);
                setResults(Array.from(found.values()));
                setScanMode(data.mode || 'crawl');
                const unit = data.mode === 'directory-index' ? 'Directorios' : 'Páginas';
                setProgress(`${unit} revisados: ${data.scanned}${data.queued ? ` · pendientes: ${data.queued}` : ''}`);
                cursor = data.cursor;
                completed = data.done;
                if (completed) setTruncated(Boolean(data.truncated));
            }
            setSearched(true);
        } catch (requestError) {
            if (requestError.name === 'AbortError') {
                setSearched(true);
                setError('Búsqueda cancelada. Se muestran los resultados encontrados hasta ahora.');
            } else {
                setError(requestError.message || 'Se produjo un error durante la búsqueda.');
                if (found.size) setSearched(true);
            }
        } finally {
            setLoading(false);
            controllerRef.current = null;
        }
    }

    return (
        <div className="app-container">
            <aside className="sidebar">
                <div className="brand">
                    <h1>Crawler<span className="highlight">Pro</span></h1>
                    <p>Búsqueda avanzada de archivos</p>
                </div>

                <form className="search-form" onSubmit={handleSubmit}>
                    <div className="form-group">
                        <label htmlFor="url">URL de destino</label>
                        <input
                            type="url"
                            id="url"
                            placeholder="https://ejemplo.com"
                            value={targetUrl}
                            onChange={event => setTargetUrl(event.target.value)}
                            maxLength={2048}
                            required
                        />
                    </div>
                    <div className="form-group">
                        <label htmlFor="keyword">Palabra clave</label>
                        <input
                            type="text"
                            id="keyword"
                            placeholder="p. ej., informe, datos"
                            value={keyword}
                            onChange={event => setKeyword(event.target.value)}
                            maxLength={100}
                            required
                        />
                    </div>
                    <button type="submit" disabled={loading}>
                        <span>{loading ? 'Buscando…' : 'Iniciar búsqueda'}</span>
                    </button>
                    {loading && (
                        <div className="status-panel" role="status">
                            <div className="spinner" />
                            <p>{progress || 'Preparando el rastreo…'}</p>
                            <button type="button" className="cancel-button" onClick={() => controllerRef.current?.abort()}>
                                Cancelar
                            </button>
                        </div>
                    )}
                    {error && <p className="error-message" role="alert">{error}</p>}
                </form>
            </aside>

            <main className="content-area">
                {searched ? (
                    <section className="results-container" aria-live="polite">
                        <div className="results-header">
                            <h2>Resultados</h2>
                            <span className="badge">{results.length} encontrados</span>
                        </div>
                        {results.length ? (
                            <ul className="results-grid">
                                {results.map(item => (
                                    <li key={item.url}>
                                        <a href={item.url} target="_blank" rel="noopener noreferrer">{item.url}</a>
                                        <a className="directory-label" href={new URL(".", item.url).href} target="_blank" rel="noopener noreferrer" title="Abrir carpeta">Carpeta: {item.directory}</a>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <div className="empty-state">
                                <div className="empty-icon" aria-hidden="true">🔎</div>
                                <h3>No se encontraron coincidencias</h3>
                                <p>Prueba con otra palabra clave o URL.</p>
                            </div>
                        )}
                        {truncated && <p className="error-message">Se alcanzó el límite de {scanMode === 'directory-index' ? '10 directorios' : '5.000 páginas'}. {scanMode === 'directory-index' ? 'Puede haber coincidencias en otras carpetas.' : 'Refina la URL para acotar la búsqueda.'}</p>}
                    </section>
                ) : (
                    <div className="welcome-state">
                        <div className="welcome-content">
                            <h2>Listo para buscar</h2>
                            <p>Introduce una URL y una palabra clave para comenzar.</p>
                        </div>
                    </div>
                )}
            </main>
        </div>
    );
}
