document.getElementById('searchForm').addEventListener('submit', async (e) => {
    e.preventDefault();

    const url = document.getElementById('url').value;
    const keyword = document.getElementById('keyword').value;
    const searchBtn = document.getElementById('searchBtn');
    const resultsArea = document.getElementById('resultsArea');
    const loading = document.getElementById('loading');
    const resultsList = document.getElementById('resultsList');
    const noResults = document.getElementById('noResults');
    const welcomeState = document.getElementById('welcomeState');
    const resultCount = document.getElementById('resultCount');

    // Reset UI
    resultsList.innerHTML = '';
    resultsArea.classList.add('hidden');
    welcomeState.classList.add('hidden');
    loading.classList.remove('hidden');
    noResults.classList.add('hidden');

    searchBtn.disabled = true;
    const originalBtnText = searchBtn.innerHTML;
    searchBtn.innerHTML = '<span>Scanning...</span>';

    try {
        const response = await fetch(`${window.CRAWLER_API_URL}/api/crawl`, {
          method: 'POST',
          headers: {
          'Content-Type': 'application/json'
    },
            body: JSON.stringify({ targetUrl: url, keyword })
        });

        const data = await response.json();

        loading.classList.add('hidden');
        searchBtn.disabled = false;
        searchBtn.innerHTML = originalBtnText;
        resultsArea.classList.remove('hidden');

        if (data.results && data.results.length > 0) {
            resultCount.textContent = `${data.results.length} found`;
            resultCount.classList.remove('hidden');

            data.results.forEach(item => {
                const li = document.createElement('li');

                const link = document.createElement('a');
                link.href = item.url;
                // Decode the URL for display purposes
                try {
                    link.textContent = decodeURIComponent(item.url);
                } catch (e) {
                    link.textContent = item.url;
                }
                link.target = '_blank';

                const dirSpan = document.createElement('span');
                // Decode the directory for display purposes
                try {
                    dirSpan.textContent = ` (Found in: ${decodeURIComponent(item.directory)})`;
                } catch (e) {
                    dirSpan.textContent = ` (Found in: ${item.directory})`;
                }

                li.appendChild(link);
                li.appendChild(dirSpan);
                resultsList.appendChild(li);
            });
        } else {
            resultCount.classList.add('hidden');
            noResults.classList.remove('hidden');
        }

    } catch (error) {
        console.error('Error:', error);
        loading.classList.add('hidden');
        searchBtn.disabled = false;
        searchBtn.innerHTML = originalBtnText;
        alert('An error occurred while searching. Please check the console for details.');
    }
});
