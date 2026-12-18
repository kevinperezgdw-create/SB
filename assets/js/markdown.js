export function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function isSafeExternalUrl(rawUrl) {
    const trimmed = String(rawUrl || '').trim();
    return /^(https?:\/\/|mailto:)/i.test(trimmed);
}

function formatInline(rawText) {
    const inlineCodes = [];
    let text = escapeHtml(rawText);

    // Proteger código inline antes de aplicar negritas, cursivas o enlaces
    text = text.replace(/`([^`\n]+)`/g, (_, code) => {
        const index = inlineCodes.length;
        inlineCodes.push(`<code class="md-inline-code">${code}</code>`);
        return `\u0001IC${index}\u0002`;
    });

    // Enlaces externos [texto](url)
    text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label, url) => {
        const decodedUrl = url.replace(/&amp;/g, '&');
        if (!isSafeExternalUrl(decodedUrl)) {
            return label;
        }
        return `<a href="${escapeHtml(decodedUrl)}" class="md-external-link" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });

    // Enlaces internos estilo Obsidian [[Nombre]] o [[Nombre|Alias]]
    text = text.replace(/\[\[([^\]|\n]+?)(?:\|([^\]\n]+?))?\]\]/g, (_, target, alias) => {
        const cleanTarget = target.trim();
        const label = (alias || target).trim();
        if (!cleanTarget) {
            return '';
        }
        return `<a href="#" class="md-wikilink" data-wikilink="${cleanTarget}">[[${label}]]</a>`;
    });

    // Tachado, negrita y cursiva
    text = text.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
    text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');

    // Restaurar código inline
    text = text.replace(/\u0001IC(\d+)\u0002/g, (_, idx) => inlineCodes[Number(idx)] || '');

    return text;
}

export function renderMarkdown(markdownText) {
    const normalized = String(markdownText || '').replace(/\r\n?/g, '\n');
    if (normalized.trim() === '') {
        return '<p class="md-empty">Sin contenido todavía. Empieza a escribir en Markdown o enlaza otra nota con <code>[[Nombre de la nota]]</code>.</p>';
    }

    const codeBlocks = [];
    const withPlaceholders = normalized.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
        const index = codeBlocks.length;
        const langAttr = lang ? ` data-lang="${escapeHtml(lang)}"` : '';
        codeBlocks.push(
            `<pre class="md-pre"><code class="md-code-block"${langAttr}>${escapeHtml(code.replace(/\n$/, ''))}</code></pre>`
        );
        return `\n\u0001CB${index}\u0002\n`;
    });

    const lines = withPlaceholders.split('\n');
    const htmlParts = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];
        const trimmed = line.trim();

        if (trimmed === '') {
            i++;
            continue;
        }

        const blockMatch = trimmed.match(/^\u0001CB(\d+)\u0002$/);
        if (blockMatch) {
            htmlParts.push(codeBlocks[Number(blockMatch[1])] || '');
            i++;
            continue;
        }

        if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
            htmlParts.push('<hr class="md-hr">');
            i++;
            continue;
        }

        const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
        if (headingMatch) {
            const level = headingMatch[1].length;
            htmlParts.push(`<h${level} class="md-h${level}">${formatInline(headingMatch[2])}</h${level}>`);
            i++;
            continue;
        }

        if (/^>\s?/.test(line)) {
            const quoteLines = [];
            while (i < lines.length && /^>\s?/.test(lines[i])) {
                quoteLines.push(formatInline(lines[i].replace(/^>\s?/, '')));
                i++;
            }
            htmlParts.push(`<blockquote class="md-quote">${quoteLines.join('<br>')}</blockquote>`);
            continue;
        }

        if (/^\s*[-*]\s+\[[ xX]\]\s+/.test(line)) {
            const items = [];
            while (i < lines.length) {
                const checkMatch = lines[i].match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
                if (!checkMatch) {
                    break;
                }
                const checked = checkMatch[1].toLowerCase() === 'x';
                items.push(
                    `<li class="md-check-item${checked ? ' is-checked' : ''}">` +
                    `<input type="checkbox" disabled${checked ? ' checked' : ''}>` +
                    `<span>${formatInline(checkMatch[2])}</span></li>`
                );
                i++;
            }
            htmlParts.push(`<ul class="md-checklist">${items.join('')}</ul>`);
            continue;
        }

        if (/^\s*[-*]\s+/.test(line)) {
            const items = [];
            while (i < lines.length) {
                const ulMatch = lines[i].match(/^\s*[-*]\s+(.*)$/);
                if (!ulMatch || /^\s*[-*]\s+\[[ xX]\]\s+/.test(lines[i])) {
                    break;
                }
                items.push(`<li>${formatInline(ulMatch[1])}</li>`);
                i++;
            }
            htmlParts.push(`<ul class="md-list">${items.join('')}</ul>`);
            continue;
        }

        if (/^\s*\d+\.\s+/.test(line)) {
            const items = [];
            while (i < lines.length) {
                const olMatch = lines[i].match(/^\s*\d+\.\s+(.*)$/);
                if (!olMatch) {
                    break;
                }
                items.push(`<li>${formatInline(olMatch[1])}</li>`);
                i++;
            }
            htmlParts.push(`<ol class="md-list">${items.join('')}</ol>`);
            continue;
        }

        const paragraphLines = [];
        while (i < lines.length) {
            const curr = lines[i];
            const currTrim = curr.trim();
            if (
                currTrim === '' ||
                /^\u0001CB\d+\u0002$/.test(currTrim) ||
                /^(-{3,}|\*{3,})$/.test(currTrim) ||
                /^(#{1,3})\s+/.test(curr) ||
                /^>\s?/.test(curr) ||
                /^\s*[-*]\s+/.test(curr) ||
                /^\s*\d+\.\s+/.test(curr)
            ) {
                break;
            }
            paragraphLines.push(formatInline(curr));
            i++;
        }
        htmlParts.push(`<p class="md-p">${paragraphLines.join('<br>')}</p>`);
    }

    return htmlParts.join('\n');
}
