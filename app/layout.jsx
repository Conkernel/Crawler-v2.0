import './globals.css';

export const metadata = {
    title: 'CrawlerPro — búsqueda de archivos',
    description: 'Busca enlaces a archivos por palabra clave en sitios web públicos.'
};

export default function RootLayout({ children }) {
    return (
        <html lang="es" data-theme="auto">
            <body>{children}</body>
        </html>
    );
}
