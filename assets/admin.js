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
    let batch = 1, busy = false, totals = {}, totalItems = 0, totalLinks = 0;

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
        const line = el('div', undefined, 'mlpc-candidate-title');
        line.append(langBadge(candidate.lang_slug || '', candidate.lang), el('strong', candidate.title), el('span', candidate.status, 'mlpc-muted'));
        const reasons = el('ul', undefined, 'mlpc-reasons');
        candidate.reasons.forEach(reason => {
            const li = el('li');
            li.append(icon('dashicons-yes'), document.createTextNode(reason));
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
            content.append(el('strong', row.title, 'mlpc-item-title'));
            const meta = el('div', undefined, 'mlpc-item-meta');
            meta.append(el('span', row.status, 'mlpc-state mlpc-state-' + (row.post_status || 'other')));
            const edit = editLink(row.edit);
            if (edit) meta.append(edit);
            content.append(meta);
            const lang = cell(MLPC.text.labels.lang, 'mlpc-cell-lang');
            lang.append(langBadge(row.lang_slug, row.lang_slug ? row.lang : ''));
            const finding = cell(MLPC.text.labels.finding, 'mlpc-cell-finding');
            finding.append(badge(row.code), el('div', row.message, 'mlpc-message'));
            const fix = safeUrl(row.fix_url);
            if (fix) {
                const a = el('a', undefined, 'mlpc-fix');
                a.href = fix;
                a.append(icon('dashicons-external'), document.createTextNode(MLPC.text.open + ': ' + (row.fix_title || fix)));
                finding.append(a);
            }
            if (row.coverage && row.coverage.length) finding.append(coverage(row.coverage));
            if (row.code === 'missing') {
                if (row.candidates.length) row.candidates.forEach(c => finding.append(candidateBlock(row, c)));
                else finding.append(el('div', MLPC.text.none, 'mlpc-none'));
            }
            tr.append(content, lang, finding);
            body.append(tr);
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
            const chip = badge(code);
            chip.append(el('span', String(counts[code]), 'mlpc-chip-count'));
            wrap.append(chip);
        });
        if (!any) {
            const ok = el('span', undefined, 'mlpc-badge mlpc-code-ok');
            ok.append(icon('dashicons-yes-alt'), document.createTextNode('0'));
            wrap.append(ok);
        }
        return wrap;
    }

    function setBusy(on) {
        busy = on;
        start.disabled = on;
        if (on) next.disabled = true;
        spinner.classList.toggle('is-active', on);
        table.setAttribute('aria-busy', on ? 'true' : 'false');
    }

    async function scan(number) {
        if (busy) return;
        if (number === 1) { totals = {}; totalItems = 0; totalLinks = 0; }
        setBusy(true);
        let more = false;
        body.replaceChildren();
        status.replaceChildren(el('p', MLPC.text.loading, 'mlpc-loading'));
        try {
            const result = await post({action: 'mlpc_scan', batch: String(number), post_type: type.value});
            batch = number;
            more = !!result.more;
            render(result.rows);
            result.rows.forEach(row => { totals[row.code] = (totals[row.code] || 0) + 1; });
            totalItems += result.posts;
            totalLinks += result.links;
            if (!result.rows.length) {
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
            summary.replaceChildren(chips(totals, MLPC.text.total + ' (' + MLPC.text.posts + ' ' + totalItems + ', ' + MLPC.text.links + ' ' + totalLinks + '):'));
            summary.hidden = false;
        } catch (error) {
            status.replaceChildren(notice('error', [icon('dashicons-warning'), document.createTextNode(error.message)]));
        } finally {
            setBusy(false);
            next.disabled = !more;
        }
    }

    function reset() {
        body.replaceChildren(...(placeholder ? [placeholder] : []));
        status.replaceChildren();
        summary.hidden = true;
        next.disabled = true;
    }

    start.addEventListener('click', () => scan(1));
    next.addEventListener('click', () => scan(batch + 1));
    type.addEventListener('change', reset);
}());
