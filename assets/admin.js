/* Multilingual Publishing Check: admin-only presentation. All values are inserted as text. */
(function () {
    'use strict';
    const start = document.getElementById('mlpc-start');
    if (!start || typeof MLPC === 'undefined') return;
    const next = document.getElementById('mlpc-next');
    const type = document.getElementById('mlpc-type');
    const status = document.getElementById('mlpc-status');
    const body = document.getElementById('mlpc-results');
    let batch = 1, busy = false;

    async function post(data) {
        const response = await fetch(MLPC.url, {
            method: 'POST', credentials: 'same-origin',
            // pll_ajax_backend: without it Polylang treats admin-ajax.php as a front-end request and rewrites slug queries.
            body: new URLSearchParams(Object.assign({nonce: MLPC.nonce, pll_ajax_backend: '1'}, data))
        });
        const json = await response.json().catch(() => null);
        if (!json) throw new Error(MLPC.text.error);
        if (!response.ok || !json.success) throw new Error((json.data && json.data.message) || MLPC.text.error);
        return json.data;
    }

    function el(tag, text, className) {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (className) node.className = className;
        return node;
    }

    function editLink(href) {
        if (!href) return null;
        const url = new URL(href, location.href);
        if (url.origin !== location.origin || !['http:', 'https:'].includes(url.protocol)) return null;
        const a = el('a', MLPC.text.edit);
        a.href = url.href;
        return a;
    }

    function candidateBlock(row, candidate) {
        const box = el('div', undefined, 'mlpc-candidate');
        const line = el('div');
        line.append(el('strong', MLPC.text.suggest + ' (' + candidate.lang + '): '), el('span', candidate.title + ' — ' + candidate.status));
        box.append(line, el('div', candidate.reasons.join(', '), 'mlpc-reasons'));
        const actions = el('div', undefined, 'mlpc-candidate-actions');
        const button = el('button', MLPC.text.link, 'button button-small');
        button.type = 'button';
        button.addEventListener('click', async () => {
            if (!window.confirm(MLPC.text.confirm + '\n\n' + row.title + ' (' + row.lang + ')\n' + candidate.title + ' (' + candidate.lang + ')')) return;
            button.disabled = true;
            try {
                const data = await post({action: 'mlpc_link', source: String(candidate.source), candidate: String(candidate.id)});
                box.replaceChildren(el('div', data.message, 'mlpc-done'));
            } catch (error) {
                button.disabled = false;
                actions.append(el('div', error.message, 'mlpc-error'));
            }
        });
        actions.append(button);
        const edit = editLink(candidate.edit);
        if (edit) actions.append(edit);
        box.append(actions);
        return box;
    }

    function render(rows) {
        rows.forEach(row => {
            const tr = document.createElement('tr');
            const content = el('td');
            content.append(el('div', row.title), el('div', row.status, 'mlpc-muted'));
            const edit = editLink(row.edit);
            if (edit) content.append(edit);
            const finding = el('td');
            finding.append(el('div', row.message));
            if (row.code === 'missing') {
                if (row.candidates.length) row.candidates.forEach(c => finding.append(candidateBlock(row, c)));
                else finding.append(el('div', MLPC.text.none, 'mlpc-muted'));
            }
            tr.append(content, el('td', row.lang), finding);
            body.append(tr);
        });
    }

    async function scan(number) {
        if (busy) return;
        busy = true; start.disabled = true; next.disabled = true;
        body.replaceChildren(); status.textContent = MLPC.text.loading;
        try {
            const result = await post({action: 'mlpc_scan', batch: String(number), post_type: type.value});
            batch = number;
            render(result.rows);
            status.replaceChildren(
                el('span', [MLPC.text.page, batch, '—', MLPC.text.posts, result.posts, '—', MLPC.text.links, result.links].join(' ')),
                el('span', [result.more ? MLPC.text.more : MLPC.text.done, result.rows.length ? '' : MLPC.text.empty].join(' ').trim())
            );
            next.disabled = !result.more;
        } catch (error) {
            status.textContent = error.message;
        } finally {
            busy = false; start.disabled = false;
        }
    }

    start.addEventListener('click', () => scan(1));
    next.addEventListener('click', () => scan(batch + 1));
    type.addEventListener('change', () => { body.replaceChildren(); status.textContent = ''; next.disabled = true; });
}());
