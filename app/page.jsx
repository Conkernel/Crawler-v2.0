'use client';

import { useState } from 'react';

export default function HomePage() {
    const [targetUrl, setTargetUrl] = useState('');
    const [keyword, setKeyword] = useState('');
    const [results, setResults] = useState([]);
    const [loading, setLoading] = useState(false);
    const [searched, setSearched] = useState(false);
    const [error, setError] = useState('');

    async function handleSubmit(event) {
        event.preventDefault();
        setLoading(true);
        setError('');
        setResults([]);
        setSearched(false);

        try {
            const response = await fetch('/api/crawl', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ targetUrl: targetUrl.trim(), keyword: keyword.trim() })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'No se pudo completar la búsqueda.');
            setResults(data.results || []);
            setSearched(true);
        } catch (requestError) {
            setError(requestError.message || 'Se produjo un error durante la búsqueda.');
        } finally {
            setLoading(false);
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
                            <p>Analizando páginas…</p>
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
                                        <span className="directory-label">Carpeta: {item.directory}</span>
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
