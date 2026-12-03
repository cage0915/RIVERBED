import { DEFAULT_MOUNTAIN_VIEW_SETTINGS, type MountainViewSettings } from "../../lib/mountains/view-settings";
import { ICONS, showToast, escapeHtml, loadSortable } from "./ui";

// Map Manager
export async function openMapManager() {
    showToast("⌛ Loading maps...");
    const response = await fetch("/api/mountain-maps", {
        cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        return showToast(`❌ ${data.error || "Failed to load maps"}`);
    }
    const Sortable = (window as any).Sortable
        ? (window as any).Sortable
        : await loadSortable();

    document.getElementById("dev-map-manager")?.remove();
    const dialog = document.createElement("dialog");
    dialog.id = "dev-map-manager";
    dialog.style.cssText = `
        border:none;border-radius:12px;padding:0;
        box-shadow:0 20px 50px rgba(0,0,0,0.3);overflow:hidden;
    `;
    dialog.innerHTML = `
        <div style="display:flex;flex-direction:column;width:560px;max-width:92vw;max-height:80vh;background:#fff;font-family:sans-serif;">
            <header style="display:flex;align-items:center;justify-content:space-between;padding:0.65rem 1rem;border-bottom:1px solid #e5e7eb;background:#fafafa;">
                <h3 style="margin:0;color:#333;font-size:1rem;">Map Manager</h3>
                <div class="dev-manager-header-actions">
                    <button type="button" data-map-action="add" class="dev-manager-header-button" title="Add Map" aria-label="Add Map">${ICONS.plus}</button>
                    <button type="button" data-map-action="save" class="dev-manager-header-button dev-manager-header-button--save" title="No pending changes" aria-label="Save Maps" disabled>${ICONS.check}</button>
                    <button type="button" data-map-action="close" class="dev-manager-header-button" title="Close" aria-label="Close">${ICONS.close}</button>
                </div>
            </header>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:0.55rem 1rem;border-bottom:1px solid #e5e7eb;background:#f8fafc;">
                <label for="dev-map-tag-columns" style="color:#475569;font-size:0.78rem;">Tags per row</label>
                <input id="dev-map-tag-columns" data-map-setting="tagColumns" type="number" min="1" max="8" step="1" value="${Number(data.settings?.tagColumns) || DEFAULT_MOUNTAIN_VIEW_SETTINGS.tagColumns}" style="width:5rem;padding:0.4rem 0.55rem;border:1px solid #cbd5e1;border-radius:5px;background:#fff;color:#334155;text-align:center;" />
            </div>
            <div data-map-list style="display:flex;flex-direction:column;gap:0.4rem;overflow-y:auto;padding:0.75rem 1rem;"></div>
        </div>
    `;
    document.body.appendChild(dialog);

    const originalIds = new Set<string>(
        (data.maps || []).map((map: { id: string }) => map.id),
    );
    let maps: { id: string; label: string }[] = (data.maps || []).map(
        (map: { id: string; label: string }) => ({ ...map }),
    );
    const settings: MountainViewSettings = {
        tagColumns:
            Number(data.settings?.tagColumns) ||
            DEFAULT_MOUNTAIN_VIEW_SETTINGS.tagColumns,
    };
    let selectedMap: number | null = null;
    let didDragMap = false;
    const list = dialog.querySelector<HTMLElement>("[data-map-list]")!;
    const saveMapBtn = dialog.querySelector<HTMLButtonElement>('[data-map-action="save"]')!;
    const initialMapSnapshot = JSON.stringify({ maps, settings });
    const updateMapDirtyState = () => {
        const dirty = JSON.stringify({ maps, settings }) !== initialMapSnapshot;
        saveMapBtn.disabled = !dirty;
        saveMapBtn.title = dirty ? 'Save Maps' : 'No pending changes';
    };

    const render = () => {
        list.innerHTML = maps.map((map, index) => `
            <div data-map-index="${index}" style="position:relative;display:grid;grid-template-columns:2.5rem minmax(0,1fr) 2rem;gap:0.45rem;align-items:center;padding:0.45rem;border:1px solid #e2e8f0;border-radius:8px;background:${selectedMap === index ? "#eff6ff" : "#f8fafc"};outline:${selectedMap === index ? "2px solid #2563eb" : "none"};outline-offset:1px;">
                ${selectedMap === index
                    ? `<button type="button" data-map-action="select" title="Cancel move" style="display:flex;height:2rem;align-items:center;justify-content:center;border:0;background:none;color:#2563eb;cursor:pointer;">${ICONS.drag}</button>`
                    : `<button type="button" data-map-action="select" title="Click to move" style="display:flex;height:2rem;align-items:center;justify-content:center;border:0;background:none;color:#94a3b8;cursor:pointer;">${ICONS.drag}</button>`}
                <div style="display:grid;grid-template-columns:minmax(0,0.8fr) minmax(0,1.2fr);gap:0.5rem;min-width:0;">
                    <input data-map-field="id" value="${escapeHtml(map.id)}" ${originalIds.has(map.id) ? "readonly" : ""} placeholder="Map ID" aria-label="Map ID" style="min-width:0;padding:0.35rem 0.5rem;border:1px solid #cbd5e1;border-radius:5px;background:${originalIds.has(map.id) ? "#f1f5f9" : "#fff"};color:#334155;" />
                    <input data-map-field="label" value="${escapeHtml(map.label)}" placeholder="Map label" aria-label="Map label" style="min-width:0;padding:0.35rem 0.5rem;border:1px solid #cbd5e1;border-radius:5px;background:#fff;color:#334155;" />
                </div>
                <button type="button" data-map-action="delete" title="Delete map" style="display:flex;height:2rem;align-items:center;justify-content:center;border:0;border-radius:5px;background:#fee2e2;color:#dc2626;cursor:pointer;">${ICONS.trash}</button>
                ${selectedMap !== null && index === 0 ? `<div class="dev-pm-inline-add-zone dev-pm-inline-add-zone--before is-active"><button type="button" class="dev-pm-inline-add-button" data-map-action="move-gap" data-map-gap-index="0" title="Move here">${ICONS.arrowRight}</button></div>` : ''}
                ${selectedMap !== null ? `<div class="dev-pm-inline-add-zone is-active"><button type="button" class="dev-pm-inline-add-button" data-map-action="move-gap" data-map-gap-index="${index + 1}" title="Move here">${ICONS.arrowRight}</button></div>` : ''}
            </div>
        `).join("");
        updateMapDirtyState();
    };

    list.addEventListener("input", (event) => {
        const input = event.target as HTMLInputElement;
        const row = input.closest<HTMLElement>("[data-map-index]");
        const index = Number(row?.dataset.mapIndex);
        const field = input.dataset.mapField as "id" | "label" | undefined;
        if (!Number.isInteger(index) || !field) return;
        maps[index][field] = input.value;
        updateMapDirtyState();
    });
    dialog
        .querySelector<HTMLInputElement>("[data-map-setting='tagColumns']")
        ?.addEventListener("input", (event) => {
            settings.tagColumns = Number(
                (event.target as HTMLInputElement).value,
            );
            updateMapDirtyState();
        });

    dialog.addEventListener("click", async (event) => {
        const button = (event.target as Element).closest<HTMLButtonElement>(
            "button[data-map-action]",
        );
        const action = button?.dataset.mapAction;
        if (!action) return;
        if (action === "close") {
            if (!saveMapBtn.disabled && !confirm('Discard unsaved Map Manager changes?')) return;
            return dialog.close();
        }
        if (action === "add") {
            maps.push({ id: "", label: "" });
            render();
            list.querySelector<HTMLInputElement>(
                '[data-map-index]:last-child input[data-map-field="id"]',
            )?.focus();
            return;
        }
        if (action === "save") {
            button!.disabled = true;
            const saveResponse = await fetch("/api/mountain-maps", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ maps, settings }),
            });
            const result = await saveResponse.json().catch(() => ({}));
            if (!saveResponse.ok) {
                button!.disabled = false;
                return showToast(`❌ ${result.error || "Save failed"}`);
            }
            showToast("✅ Maps updated");
            dialog.close();
            window.setTimeout(() => window.location.reload(), 300);
            return;
        }

        if (action === "move-gap" && selectedMap !== null) {
            const gapIndex = Number(button?.dataset.mapGapIndex);
            if (!Number.isInteger(gapIndex)) return;
            const from = selectedMap;
            const [moved] = maps.splice(from, 1);
            const target = from < gapIndex ? gapIndex - 1 : gapIndex;
            maps.splice(target, 0, moved);
            selectedMap = null;
            render();
            return;
        }

        const row = button?.closest<HTMLElement>("[data-map-index]");
        const index = Number(row?.dataset.mapIndex);
        if (!Number.isInteger(index)) return;
        if (action === "select") {
            if (didDragMap) {
                didDragMap = false;
                return;
            }
            selectedMap = selectedMap === index ? null : index;
        }
        if (action === "delete") {
            maps.splice(index, 1);
            selectedMap = null;
        }
        render();
    });

    const sortable = new (Sortable as any)(list, {
        animation: 150,
        ghostClass: "dev-pm-ghost",
        handle: '[data-map-action="select"]',
        onStart: () => {
            didDragMap = true;
        },
        onEnd: (event: { oldIndex?: number; newIndex?: number }) => {
            const from = event.oldIndex;
            const to = event.newIndex;
            if (from === undefined || to === undefined || from === to) {
                didDragMap = false;
                return;
            }
            const [moved] = maps.splice(from, 1);
            maps.splice(to, 0, moved);
            selectedMap = null;
            window.setTimeout(() => {
                render();
                didDragMap = false;
            }, 0);
        },
    });

    dialog.addEventListener("close", () => {
        sortable.destroy();
        dialog.remove();
    }, { once: true });
    render();
    dialog.showModal();
}
