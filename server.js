const express = require('express');
const axios = require('axios');
const cheerio = require('cheerio');
const path = require('path');
const url = require('url');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

const allowedOrigins = (process.env.FRONTEND_ORIGIN || '')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean);

app.use(cors({ origin: allowedOrigins }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

app.post('/api/crawl', async (req, res) => {
    const { targetUrl, keyword } = req.body;

    if (!targetUrl || !keyword) {
        return res.status(400).json({ error: 'URL and keyword are required' });
    }

    try {
        const results = await crawl(targetUrl, keyword);
        res.json({ results });
    } catch (error) {
        console.error('Crawling error:', error.message);
        res.status(500).json({ error: 'Failed to crawl the website', details: error.message });
    }
});

async function crawl(startUrl, keyword) {
    const visited = new Set();
    const results = [];
    const queue = [startUrl];
    const host = new url.URL(startUrl).host;

    // Limit recursion to avoid infinite loops and long wait times for this demo
    const MAX_PAGES = 50;
    let pagesVisited = 0;

    while (queue.length > 0 && pagesVisited < MAX_PAGES) {
        const currentUrl = queue.shift();

        if (visited.has(currentUrl)) continue;
        visited.add(currentUrl);
        pagesVisited++;

        try {
            const response = await axios.get(currentUrl);
            const html = response.data;
            const $ = cheerio.load(html);

            // Check for files/links matching the keyword
            $('a').each((i, element) => {
                const href = $(element).attr('href');
                if (!href) return;

                const absoluteUrl = url.resolve(currentUrl, href);

                // Check if the file name (last part of path) contains the keyword
                const pathname = new url.URL(absoluteUrl).pathname;
                const filename = path.basename(pathname);

                if (filename.toLowerCase().includes(keyword.toLowerCase())) {
                    // Check if we already have this result (based on URL)
                    const alreadyFound = results.some(r => r.url === absoluteUrl);
                    if (!alreadyFound) {
                        results.push({
                            url: absoluteUrl,
                            directory: path.dirname(pathname)
                        });
                    }
                }

                // Add internal links to queue for crawling
                if (new url.URL(absoluteUrl).host === host && !visited.has(absoluteUrl)) {
                    // Basic filtering to avoid non-html resources in queue if possible, 
                    // but for now we just add everything that looks like a link on the same domain
                    // We might want to exclude common image extensions from being crawled as pages
                    const ext = path.extname(pathname).toLowerCase();
                    if (!['.jpg', '.png', '.gif', '.pdf', '.zip', '.css', '.js'].includes(ext)) {
                        queue.push(absoluteUrl);
                    }
                }
            });

        } catch (err) {
            console.log(`Error visiting ${currentUrl}: ${err.message}`);
            // Continue to next url
        }
    }

    return results;
}

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
});
