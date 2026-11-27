/* Multilingual Publishing Check: admin-only presentation. All values are inserted as text. */
(function () {
    'use strict';
    const start = document.getElementById('mlpc-start');
    if (!start || typeof MLPC === 'undefined') return;
    const next = document.getElementById('mlpc-next');
    const type = document.getElementById('mlpc-type');
    const status = document.getElementById('mlpc-status');
    const summary = document.getElementById('mlpc-summary');
    const spinner = document.getElementById('mlpc-spinner');
    const table = document.getElementById('mlpc-table');
    const body = document.getElementById('mlpc-results');
    const placeholder = body.querySelector('.mlpc-placeholder');
    const codes = MLPC.text.codes || {};
    const order = ['missing', 'status', 'nolang', 'wronglang', 'limit'];
    const allButton = document.getElementById('mlpc-all');
    const stopButton = document.getElementById('mlpc-stop');
    const progress = document.getElementById('mlpc-progress');
    const progressFill = document.getElementById('mlpc-progress-fill');
    const progressText = document.getElementById('mlpc-progress-text');
    const langsBox = document.getElementById('mlpc-langs');
    const langsList = document.getElementById('mlpc-langs-list');
    const filterBox = document.getElementById('mlpc-filter');
    const search = document.getElementById('mlpc-search');
    const shown = document.getElementById('mlpc-shown');
    const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let batch = 1, busy = false, totals = {}, totalItems = 0, totalLinks = 0;
    let total = 0, langs = {}, entries = [], kind = '', running = false, stopAsked = false;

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
        if (text !== undefined && text !== null) node.textContent = text;
        if (className) node.className = className;
        return node;
    }

    function icon(name) {
        const span = el('span', undefined, 'dashicons ' + name);
        span.setAttribute('aria-hidden', 'true');
        return span;
    }

    function safeUrl(href) {
        if (!href) return null;
        const url = new URL(href, location.href);
        if (url.origin !== location.origin || !['http:', 'https:'].includes(url.protocol)) return null;
        return url.href;
    }

    function editLink(href) {
        const url = safeUrl(href);
        if (!url) return null;
        const a = el('a', MLPC.text.edit, 'mlpc-edit');
        a.href = url;
        return a;
    }

    function fmt(text) {
        const args = Array.prototype.slice.call(arguments, 1);
        let next = 0;
        return String(text || '').replace(/%(?:(\d)\$)?[sd]/g, (_, n) => String(args[n ? n - 1 : next++]));
    }

    /* Address without the own origin, shortened in the middle; the full address goes into the title. */
    function shortUrl(href) {
        let text = href || '';
        try {
            const url = new URL(href, location.href);
            if (url.origin === location.origin) text = url.pathname + url.search + url.hash;
        } catch (_) { /* keep as written */ }
        return text.length > 52 ? text.slice(0, 26) + '…' + text.slice(-22) : text;
    }

    function address(href) {
        const code = el('code', shortUrl(href), 'mlpc-url');
        code.title = href;
        return code;
    }

    function copyButton(text) {
        const button = el('button', undefined, 'button-link mlpc-copy');
        button.type = 'button';
        const label = el('span', MLPC.text.copyUrl);
        button.append(icon('dashicons-clipboard'), label);
        button.addEventListener('click', () => {
            if (!navigator.clipboard || !window.isSecureContext) return;
            navigator.clipboard.writeText(text).then(() => {
                label.textContent = MLPC.text.copied;
                button.classList.add('is-done');
                setTimeout(() => { label.textContent = MLPC.text.copyUrl; button.classList.remove('is-done'); }, 2000);
            }, () => {});
        });
        // Without the Clipboard API (plain http) the button is left out; the address stays selectable.
        return navigator.clipboard && window.isSecureContext ? button : null;
    }

    function langName(slug) {
        return slug && langs[slug] ? langs[slug].name : (slug || '');
    }

    /* Before and after of a link to the wrong language: the address in the content and the translation to use. */
    function swap(row) {
        const box = el('div', undefined, 'mlpc-swap');
        const from = el('div', undefined, 'mlpc-swap-side is-from');
        from.append(el('span', MLPC.text.now, 'mlpc-swap-kicker'));
        const fromLine = el('div', undefined, 'mlpc-swap-line');
        fromLine.append(langBadge(row.link_lang || '', langName(row.link_lang)), address(row.link_url || ''));
        from.append(fromLine);
        const arrow = icon('dashicons-arrow-right-alt');
        arrow.classList.add('mlpc-swap-arrow');
        const to = el('div', undefined, 'mlpc-swap-side is-to');
        to.append(el('span', MLPC.text.better, 'mlpc-swap-kicker'));
        const fix = safeUrl(row.fix_url);
        const toLine = el('div', undefined, 'mlpc-swap-line');
        toLine.append(langBadge(row.fix_lang || row.lang_slug || '', row.lang));
        if (fix) {
            const a = el('a', undefined, 'mlpc-fix');
            a.href = fix;
            a.append(document.createTextNode(MLPC.text.open + ': ' + (row.fix_title || fix)));
            toLine.append(a);
        }
        to.append(toLine);
        if (fix) {
            const addr = el('div', undefined, 'mlpc-swap-addr');
            addr.append(address(fix));
            const copy = copyButton(fix);
            if (copy) addr.append(copy);
            to.append(addr);
        }
        box.append(from, arrow, to);
        return box;
    }

    /* Bars per language: published, not yet published and missing, over all groups inspected so far. */
    function renderLangs() {
        const slugs = Object.keys(langs);
        langsBox.hidden = !slugs.length || !slugs.some(k => langs[k].published + langs[k].pending + langs[k].missing);
        langsList.replaceChildren();
        slugs.forEach(slug => {
            const l = langs[slug];
            const sum = l.published + l.pending + l.missing;
            const li = el('li', undefined, 'mlpc-lang-row');
            const head = el('div', undefined, 'mlpc-lang-head');
            head.append(langBadge(slug, l.name), el('span', sum ? Math.round(l.published / sum * 100) + ' %' : '–', 'mlpc-lang-share'));
            const bar = el('div', undefined, 'mlpc-lang-bar');
            bar.setAttribute('role', 'img');
            bar.setAttribute('aria-label', fmt(MLPC.text.langLine, l.name, l.published, l.pending, l.missing));
            [['published', 'is-pub'], ['pending', 'is-pending'], ['missing', 'is-missing']].forEach(([key, cls]) => {
                if (!l[key]) return;
                const part = el('span', undefined, 'mlpc-lang-part ' + cls);
                part.style.flexGrow = String(l[key]);
                part.title = (key === 'published' ? MLPC.text.published : key === 'pending' ? MLPC.text.notPub : MLPC.text.missing) + ': ' + l[key];
                bar.append(part);
            });
            const legend = el('div', undefined, 'mlpc-lang-legend');
            legend.setAttribute('aria-hidden', 'true');
            legend.append(
                el('span', MLPC.text.published + ' ' + l.published, 'is-pub'),
                el('span', MLPC.text.notPub + ' ' + l.pending, 'is-pending'),
                el('span', MLPC.text.missing + ' ' + l.missing, 'is-missing')
            );
            li.append(head, bar, legend);
            langsList.append(li);
        });
    }

    /* Kind filter (the counters above the list) and search with marked hits. */
    function markText(node, text, query) {
        node.replaceChildren();
        const low = text.toLowerCase();
        let i = 0, at;
        while (query && (at = low.indexOf(query, i)) !== -1) {
            node.append(text.slice(i, at), el('mark', text.slice(at, at + query.length), 'mlpc-hit'));
            i = at + query.length;
        }
        node.append(text.slice(i));
    }

    function applyFilter() {
        const query = search.value.trim().toLowerCase();
        let count = 0;
        entries.forEach(entry => {
            const hay = (entry.row.title + ' ' + entry.row.message + ' ' + (entry.row.fix_title || '') + ' ' + (entry.row.link_url || '')).toLowerCase();
            const show = (!kind || entry.row.code === kind) && (!query || hay.indexOf(query) !== -1);
            entry.tr.hidden = !show;
            if (show) count++;
            markText(entry.title, entry.row.title, show ? query : '');
            markText(entry.message, entry.row.message, show ? query : '');
        });
        summary.querySelectorAll('[data-kind]').forEach(b => b.setAttribute('aria-pressed', b.dataset.kind === kind ? 'true' : 'false'));
        shown.textContent = !entries.length ? '' : (count ? (count < entries.length ? fmt(MLPC.text.shown, count, entries.length) : '') : MLPC.text.noMatch);
    }

    function badge(code) {
        const info = codes[code] || {label: code, icon: 'dashicons-flag'};
        const span = el('span', undefined, 'mlpc-badge mlpc-code-' + code);
        span.append(icon(info.icon), document.createTextNode(info.label));
        return span;
    }

    function langBadge(slug, name) {
        const span = el('span', undefined, 'mlpc-lang' + (slug ? '' : ' is-none'));
        const code = el('abbr', slug ? slug.toUpperCase() : '?', 'mlpc-lang-code');
        code.title = name || MLPC.text.noLang;
        span.append(code, el('span', name || MLPC.text.noLang, 'mlpc-lang-name'));
        return span;
    }

    /* One mark per site language: filled = published, ring = not published yet, dashed = missing. */
    function coverage(list) {
        const wrap = el('div', undefined, 'mlpc-coverage');
        wrap.append(el('span', MLPC.text.groupOf + ':', 'mlpc-coverage-label'));
        const items = el('ul', undefined, 'mlpc-coverage-list');
        list.forEach(item => {
            const li = el('li', undefined, 'mlpc-cov mlpc-cov-' + item.state);
            const code = el('span', item.slug.toUpperCase(), 'mlpc-cov-code');
            code.setAttribute('aria-hidden', 'true');
            li.append(code, el('span', item.name + ': ' + item.label, 'screen-reader-text'));
            li.title = item.name + ': ' + item.label;
            items.append(li);
        });
        wrap.append(items);
        return wrap;
    }

    function strength(match) {
        if (match >= 5) return 'strong';
        if (match >= 3) return 'likely';
        return 'possible';
    }

    /* Confirmation in a modal dialog of the page, with both items. The native dialog keeps the focus inside, closes
       on Escape and returns the focus to the button that opened it; Enter activates the focused button. */
    function confirmDialog(items, opener, onConfirm) {
        const dialog = el('dialog', undefined, 'mlpc-dialog');
        const heading = el('h2', MLPC.text.title);
        heading.id = 'mlpc-dialog-title';
        const message = el('p', MLPC.text.confirm);
        message.id = 'mlpc-dialog-text';
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-labelledby', heading.id);
        dialog.setAttribute('aria-describedby', message.id);
        const pair = el('div', undefined, 'mlpc-dialog-pair');
        items.forEach((item, i) => {
            const card = el('div', undefined, 'mlpc-dialog-item');
            card.append(langBadge(item.slug, item.lang), el('strong', item.title));
            pair.append(card);
            if (i === 0) {
                const join = icon('dashicons-leftright');
                join.classList.add('mlpc-dialog-join');
                pair.append(join);
            }
        });
        const actions = el('p', undefined, 'mlpc-dialog-actions');
        const cancel = el('button', MLPC.text.cancel, 'button');
        cancel.type = 'button';
        const ok = el('button', MLPC.text.link, 'button button-primary');
        ok.type = 'button';
        actions.append(cancel, ok);
        dialog.append(heading, message, pair, actions);
        cancel.addEventListener('click', () => dialog.close('cancel'));
        ok.addEventListener('click', () => dialog.close('ok'));
        // Tab and Shift+Tab stay on the two buttons.
        dialog.addEventListener('keydown', event => {
            if (event.key !== 'Tab') return;
            if (event.shiftKey && document.activeElement === cancel) { event.preventDefault(); ok.focus(); }
            else if (!event.shiftKey && document.activeElement === ok) { event.preventDefault(); cancel.focus(); }
        });
        dialog.addEventListener('close', () => {
            dialog.remove();
            if (dialog.returnValue === 'ok') onConfirm();
            else if (opener && opener.isConnected) opener.focus();
        });
        document.body.append(dialog);
        dialog.showModal();
        ok.focus();
    }

    function candidateBlock(row, candidate) {
        const level = strength(candidate.match || 0);
        const box = el('div', undefined, 'mlpc-candidate is-' + level);
        const head = el('div', undefined, 'mlpc-candidate-head');
        head.append(el('span', MLPC.text.suggest, 'mlpc-candidate-kicker'), el('span', MLPC.text.match[level], 'mlpc-match mlpc-match-' + level));
        // Score as six segments: date 1 or 2 points, same featured image 3, same number 1.
        const meter = el('span', undefined, 'mlpc-meter is-' + level);
        meter.setAttribute('role', 'img');
        meter.setAttribute('aria-label', fmt(MLPC.text.points, candidate.match || 0));
        let seg = 0;
        (candidate.points || [candidate.match || 0]).forEach((p, i) => {
            for (let k = 0; k < p && seg < 6; k++, seg++) {
                const s = el('span', undefined, 'mlpc-meter-seg is-on is-reason-' + i);
                s.style.animationDelay = (seg * 70) + 'ms';
                meter.append(s);
            }
        });
        for (; seg < 6; seg++) meter.append(el('span', undefined, 'mlpc-meter-seg'));
        head.append(meter);
        const line = el('div', undefined, 'mlpc-candidate-title');
        line.append(langBadge(candidate.lang_slug || '', candidate.lang), el('strong', candidate.title), el('span', candidate.status, 'mlpc-muted'));
        const reasons = el('ul', undefined, 'mlpc-reasons');
        candidate.reasons.forEach((reason, i) => {
            const li = el('li', undefined, 'is-reason-' + i);
            li.append(icon('dashicons-yes'), document.createTextNode(reason));
            if (candidate.points && candidate.points[i]) li.append(el('span', '+' + candidate.points[i], 'mlpc-points'));
            reasons.append(li);
        });
        box.append(head, line, reasons);
        const actions = el('div', undefined, 'mlpc-candidate-actions');
        const button = el('button', undefined, 'button button-small');
        button.append(icon('dashicons-admin-links'), document.createTextNode(MLPC.text.link));
        button.type = 'button';
        button.addEventListener('click', () => confirmDialog([
            {title: row.title, lang: row.lang, slug: row.lang_slug},
            {title: candidate.title, lang: candidate.lang, slug: candidate.lang_slug || ''}
        ], button, async () => {
            button.disabled = true;
            try {
                const data = await post({action: 'mlpc_link', source: String(candidate.source), candidate: String(candidate.id)});
                const done = el('div', undefined, 'mlpc-done');
                done.append(icon('dashicons-yes-alt'), document.createTextNode(data.message));
                box.replaceChildren(done);
                box.className = 'mlpc-candidate is-linked';
                done.tabIndex = -1;
                done.focus();
            } catch (error) {
                button.disabled = false;
                const fail = el('div', undefined, 'mlpc-error');
                fail.setAttribute('role', 'alert');
                fail.append(icon('dashicons-warning'), document.createTextNode(error.message));
                actions.append(fail);
                button.focus();
            }
        }));
        actions.append(button);
        const edit = editLink(candidate.edit);
        if (edit) actions.append(edit);
        box.append(actions);
        return box;
    }

    function cell(label, className) {
        const td = el('td', undefined, className);
        td.setAttribute('data-label', label);
        return td;
    }

    function render(rows) {
        rows.forEach(row => {
            const tr = document.createElement('tr');
            tr.className = 'mlpc-row mlpc-row-' + row.code;
            const content = cell(MLPC.text.labels.content, 'mlpc-cell-content');
            const titleNode = el('strong', row.title, 'mlpc-item-title');
            content.append(titleNode);
            const meta = el('div', undefined, 'mlpc-item-meta');
            meta.append(el('span', row.status, 'mlpc-state mlpc-state-' + (row.post_status || 'other')));
            const edit = editLink(row.edit);
            if (edit) meta.append(edit);
            content.append(meta);
            const lang = cell(MLPC.text.labels.lang, 'mlpc-cell-lang');
            lang.append(langBadge(row.lang_slug, row.lang_slug ? row.lang : ''));
            const finding = cell(MLPC.text.labels.finding, 'mlpc-cell-finding');
            const messageNode = el('div', row.message, 'mlpc-message');
            finding.append(badge(row.code), messageNode);
            if (row.code === 'wronglang' && row.fix_url) finding.append(swap(row));
            if (row.coverage && row.coverage.length) finding.append(coverage(row.coverage));
            if (row.code === 'missing') {
                if (row.candidates.length) row.candidates.forEach(c => finding.append(candidateBlock(row, c)));
                else finding.append(el('div', MLPC.text.none, 'mlpc-none'));
            }
            tr.append(content, lang, finding);
            if (!still) tr.classList.add('is-new');
            body.append(tr);
            entries.push({row, tr, title: titleNode, message: messageNode});
        });
    }

    function notice(kind, children) {
        const box = el('div', undefined, 'notice inline notice-' + kind + ' mlpc-notice');
        const p = el('p');
        p.append(...children);
        box.append(p);
        return box;
    }

    function chips(counts, label) {
        const wrap = el('div', undefined, 'mlpc-chips');
        wrap.append(el('span', label, 'mlpc-chips-label'));
        let any = false;
        order.forEach(code => {
            if (!counts[code]) return;
            any = true;
            const button = el('button', undefined, 'mlpc-chip-button');
            button.type = 'button';
            button.dataset.kind = code;
            button.setAttribute('aria-pressed', kind === code ? 'true' : 'false');
            button.setAttribute('aria-controls', 'mlpc-table');
            const chip = badge(code);
            chip.append(el('span', String(counts[code]), 'mlpc-chip-count'));
            button.append(chip);
            button.addEventListener('click', () => {
                kind = kind === code ? '' : code;
                applyFilter();
            });
            wrap.append(button);
        });
        if (any && kind) {
            const reset = el('button', MLPC.text.filterAll, 'button-link mlpc-chip-reset');
            reset.type = 'button';
            reset.addEventListener('click', () => { kind = ''; applyFilter(); summary.replaceChildren(chips(totals, label)); });
            wrap.append(reset);
        }
        if (!any) {
            const ok = el('span', undefined, 'mlpc-badge mlpc-code-ok');
            ok.append(icon('dashicons-yes-alt'), document.createTextNode('0'));
            wrap.append(ok);
        }
        return wrap;
    }

    function setBusy(on) {
        busy = on;
        start.disabled = on || running;
        type.disabled = on || running;
        if (on) next.disabled = true;
        spinner.classList.toggle('is-active', on);
        table.setAttribute('aria-busy', on ? 'true' : 'false');
    }

    function updateProgress() {
        if (!total) return;
        const share = Math.min(1, totalItems / total);
        progress.hidden = false;
        progressFill.style.width = (share * 100).toFixed(1) + '%';
        progressText.textContent = fmt(MLPC.text.progress, Math.min(totalItems, total), total);
    }

    async function scan(number, append) {
        if (busy) return false;
        if (number === 1) { totals = {}; totalItems = 0; totalLinks = 0; total = 0; langs = {}; entries = []; kind = ''; }
        setBusy(true);
        let more = false;
        if (!append || number === 1) {
            body.replaceChildren();
            entries = [];
        }
        status.replaceChildren(el('p', MLPC.text.loading, 'mlpc-loading'));
        try {
            const result = await post({action: 'mlpc_scan', batch: String(number), post_type: type.value});
            batch = number;
            more = !!result.more;
            if (result.total) total = result.total;
            Object.keys(result.langs || {}).forEach(slug => {
                const add = result.langs[slug];
                const l = langs[slug] || (langs[slug] = {name: add.name, published: 0, pending: 0, missing: 0});
                l.published += add.published;
                l.pending += add.pending;
                l.missing += add.missing;
            });
            body.querySelectorAll('.mlpc-placeholder').forEach(p => p.remove());
            render(result.rows);
            result.rows.forEach(row => { totals[row.code] = (totals[row.code] || 0) + 1; });
            totalItems += result.posts;
            totalLinks += result.links;
            if (!result.rows.length && !entries.length) {
                const tr = el('tr', undefined, 'mlpc-placeholder is-clean');
                const td = el('td');
                td.colSpan = 3;
                td.append(icon('dashicons-yes-alt'), el('strong', MLPC.text.allOk));
                tr.append(td);
                body.append(tr);
            }
            const line = [MLPC.text.page, batch, '—', MLPC.text.posts, result.posts, '—', MLPC.text.links, result.links].join(' ');
            status.replaceChildren(notice(result.rows.length ? 'warning' : 'success', [
                icon(result.rows.length ? 'dashicons-flag' : 'dashicons-yes-alt'),
                el('strong', line),
                el('span', ' ' + (result.more ? MLPC.text.more : MLPC.text.done), 'mlpc-status-more')
            ]));
            label = (!more && (!total || totalItems >= total) ? MLPC.text.totalAll : MLPC.text.total) + ' (' + MLPC.text.posts + ' ' + totalItems + ', ' + MLPC.text.links + ' ' + totalLinks + '):';
            summary.replaceChildren(chips(totals, label));
            summary.hidden = false;
            filterBox.hidden = !entries.length;
            allButton.hidden = !more;
            renderLangs();
            updateProgress();
            applyFilter();
        } catch (error) {
            status.replaceChildren(notice('error', [icon('dashicons-warning'), document.createTextNode(error.message)]));
            more = false;
        } finally {
            setBusy(false);
            next.disabled = !more;
        }
        return more;
    }

    let label = '';

    /* "Scan all items": batch after batch into one list, until the end or Stop. */
    async function scanAll() {
        if (busy || running) return;
        running = true;
        stopAsked = false;
        allButton.hidden = true;
        stopButton.hidden = false;
        stopButton.disabled = false;
        progress.classList.add('is-running');
        let more = true;
        let number = batch + 1;
        if (!entries.length && !totalItems) number = 1;
        while (more && !stopAsked) {
            more = await scan(number, true);
            number++;
        }
        running = false;
        start.disabled = false;
        type.disabled = false;
        stopButton.hidden = true;
        progress.classList.remove('is-running');
        allButton.hidden = !more;
        if (stopAsked && more) {
            status.replaceChildren(notice('info', [icon('dashicons-controls-pause'), document.createTextNode(MLPC.text.stopped)]));
        } else if (!more) {
            const findings = Object.keys(totals).reduce((sum, k) => sum + totals[k], 0);
            const box = notice(findings ? 'warning' : 'success', [
                icon(findings ? 'dashicons-flag' : 'dashicons-yes-alt'),
                el('strong', findings ? fmt(MLPC.text.finished, totalItems, findings) : fmt(MLPC.text.clean, totalItems))
            ]);
            if (!findings) box.classList.add('mlpc-celebrate');
            status.replaceChildren(box);
        }
        // The focus goes to the result line; the Stop button that had it is gone.
        const line = status.firstElementChild;
        if (line && (!more || stopAsked)) {
            line.tabIndex = -1;
            line.focus();
        } else if (more) {
            allButton.focus();
        }
    }

    function reset() {
        body.replaceChildren(...(placeholder ? [placeholder] : []));
        status.replaceChildren();
        summary.hidden = true;
        filterBox.hidden = true;
        langsBox.hidden = true;
        progress.hidden = true;
        allButton.hidden = true;
        next.disabled = true;
        entries = [];
    }

    start.addEventListener('click', () => scan(1));
    next.addEventListener('click', () => scan(batch + 1));
    allButton.addEventListener('click', scanAll);
    stopButton.addEventListener('click', () => { stopAsked = true; stopButton.disabled = true; });
    type.addEventListener('change', reset);
    search.addEventListener('input', applyFilter);
    search.addEventListener('keydown', e => {
        if (e.key === 'Escape' && search.value) {
            e.preventDefault();
            search.value = '';
            applyFilter();
        }
    });
    document.addEventListener('keydown', e => {
        const t = e.target;
        const typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
        if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && !filterBox.hidden && !document.querySelector('.mlpc-dialog')) {
            e.preventDefault();
            search.focus();
            search.select();
        }
    });
}());
