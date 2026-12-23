import { isMountainTagIndex } from "../../lib/dev-route-state";
import { parseRichText } from "../../lib/rich-text";
import type { FolderTextAlign, FolderTextSize } from "../../lib/folder-text";
import { ICONS, showToast } from "./ui";
import { isFolderPage } from "./routes";

// The folder page holds at most one Text block above its grid. While it has
// none, hovering a top-row card on desktop shows the post editor's + button.

type FolderTextState = { text: string; align: FolderTextAlign; size: FolderTextSize };

const renderRichText = (container: HTMLElement, value: string) => {
    const richText = document.createElement('span');
    richText.className = 'rich-text';
    parseRichText(value).forEach((token) => {
        if (token.type === 'break') richText.appendChild(document.createElement('br'));
        else if (token.type === 'text') richText.appendChild(document.createTextNode(token.value));
        else if (token.type === 'strong' || token.type === 'emphasis') {
            const element = document.createElement(token.type === 'strong' ? 'strong' : 'em');
            element.textContent = token.value;
            richText.appendChild(element);
        } else {
            const link = document.createElement('a');
            link.className = 'rich-text__link';
            link.href = token.href;
            link.textContent = token.label;
            if (token.external) {
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
            }
            richText.appendChild(link);
        }
    });
    container.replaceChildren(richText);
};

export const initFolderTextEditor = () => {
    if (!isFolderPage() || isMountainTagIndex(window.location.pathname)) return;
    const host = document.querySelector<HTMLElement>('[data-folder-text]');
    const block = host?.querySelector<HTMLElement>('.text-block');
    const paragraph = block?.querySelector<HTMLElement>('.text-block__content > p');
    if (!host || !block || !paragraph || host.dataset.folderTextEditor === 'true') return;
    host.dataset.folderTextEditor = 'true';
    const folder = host.dataset.folderText || '';
    const editorHost: HTMLElement = host;

    let state: FolderTextState = {
        text: host.dataset.text || '',
        align: (block.dataset.devTextAlign || 'center') as FolderTextAlign,
        size: (block.dataset.devTextType || 'caption') as FolderTextSize,
    };
    let saving = false;

    const cards = () => Array.from(document.querySelectorAll<HTMLElement>('[data-catalog-grid] > .album-card'));

    const applyState = () => {
        if (state.text) renderRichText(paragraph, state.text);
        else paragraph.replaceChildren();
        block.style.textAlign = state.align;
        block.classList.toggle('text-block--caption', state.size === 'caption');
        block.classList.toggle('text-block--title', state.size === 'title');
        block.dataset.devTextAlign = state.align;
        block.dataset.devTextType = state.size;
        host.dataset.text = state.text;
        host.hidden = !state.text && !host.querySelector('.dev-inline-text-editor');
        syncAddZones();
    };

    const closeEditor = () => {
        host.querySelector('.dev-inline-text-editor')?.remove();
        block.classList.remove('dev-text-preview-hidden');
        applyState();
    };

    const save = async (next: FolderTextState) => {
        if (saving) return;
        saving = true;
        try {
            const response = await fetch('/api/save-folder-text', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ folder, ...next }),
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);
            state = result.text ?? { ...next, text: '' };
            closeEditor();
            showToast(state.text ? '✅ Folder text saved' : '🗑️ Folder text removed');
        } catch (error) {
            showToast(`❌ ${error instanceof Error ? error.message : 'Unable to save folder text'}`);
        } finally {
            saving = false;
        }
    };

    const openEditor = () => {
        if (host.querySelector('.dev-inline-text-editor')) return;
        const editor = document.createElement('div');
        editor.className = 'dev-inline-caption-editor dev-inline-text-editor';
        editor.innerHTML = `
            <div class="dev-inline-caption-editor__content">
                <textarea class="dev-inline-text-input" rows="4" wrap="soft" placeholder="Text, **bold**, *italic*, or [text](link)..."></textarea>
                <div class="dev-inline-caption-editor__side-controls">
                    <div class="dev-inline-caption-editor__actions">
                        <button class="dev-inline-text-delete" type="button" title="Delete Text block" aria-label="Delete Text block">${ICONS.trash}</button>
                        <button class="dev-inline-text-cancel" type="button" title="Cancel" aria-label="Cancel">${ICONS.close}</button>
                        <button class="dev-inline-caption-save dev-inline-text-save" type="button" title="Save Text" aria-label="Save Text">${ICONS.check}</button>
                    </div>
                    <select class="dev-inline-text-align" aria-label="Text alignment">
                        <option value="left">Left</option>
                        <option value="center">Center</option>
                        <option value="right">Right</option>
                    </select>
                    <select class="dev-inline-text-type" aria-label="Text type">
                        <option value="caption">Caption</option>
                        <option value="title">Title</option>
                    </select>
                </div>
            </div>
        `;
        const input = editor.querySelector<HTMLTextAreaElement>('.dev-inline-text-input')!;
        const alignSelect = editor.querySelector<HTMLSelectElement>('.dev-inline-text-align')!;
        const typeSelect = editor.querySelector<HTMLSelectElement>('.dev-inline-text-type')!;
        input.value = state.text;
        alignSelect.value = state.align;
        typeSelect.value = state.size;
        const read = (): FolderTextState => ({
            text: input.value.trim(),
            align: alignSelect.value as FolderTextAlign,
            size: typeSelect.value as FolderTextSize,
        });

        editor.querySelector('.dev-inline-text-cancel')?.addEventListener('click', closeEditor);
        editor.querySelector('.dev-inline-text-delete')?.addEventListener('click', () => {
            if (state.text) void save({ ...read(), text: '' });
            else closeEditor();
        });
        editor.querySelector('.dev-inline-text-save')?.addEventListener('click', () => {
            const next = read();
            if (next.text === state.text && next.align === state.align && next.size === state.size) {
                closeEditor();
                showToast('ℹ️ Text unchanged');
                return;
            }
            if (!next.text && !state.text) {
                closeEditor();
                return;
            }
            void save(next);
        });
        editor.addEventListener('click', (event) => event.stopPropagation());
        editor.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                closeEditor();
            }
        });

        block.classList.add('dev-text-preview-hidden');
        host.appendChild(editor);
        host.hidden = false;
        syncAddZones();
        input.focus();
    };

    // One + centered on the grid's top edge; CSS shows it while a top-row
    // card (or the + itself) is hovered, on devices with a hover pointer.
    function syncAddZones() {
        const grid = document.querySelector<HTMLElement>('[data-catalog-grid]');
        if (!grid) return;
        const allowAdd = !state.text && !editorHost.querySelector('.dev-inline-text-editor');
        let zone = grid.querySelector<HTMLElement>(':scope > .dev-folder-text-add-zone');
        if (!allowAdd) {
            zone?.remove();
            return;
        }
        if (zone) return;
        grid.style.position = 'relative';
        zone = document.createElement('div');
        zone.className = 'dev-page-inline-add-zone dev-page-inline-add-zone--before dev-folder-text-add-zone';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'dev-page-inline-add-button';
        button.title = 'Add Text block';
        button.setAttribute('aria-label', button.title);
        button.innerHTML = ICONS.plus;
        button.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            openEditor();
        });
        zone.appendChild(button);
        grid.appendChild(zone);
    }

    const markTopRow = (card: HTMLElement) => {
        const first = cards()[0];
        card.classList.toggle('dev-folder-top-row', Boolean(first) && card.offsetTop === first.offsetTop);
    };
    cards().forEach((card) => card.addEventListener('mouseenter', () => markTopRow(card)));

    block.addEventListener('dblclick', (event) => {
        if (!state.text) return;
        event.preventDefault();
        openEditor();
    });

    applyState();
};
