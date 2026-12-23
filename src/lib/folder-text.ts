// One optional Text block shown above a folder's post grid. Stored per folder
// in src/folder-texts.json with the same fields as a post's Text block.

export type FolderTextAlign = "left" | "center" | "right";
export type FolderTextSize = "caption" | "title";

export type FolderText = {
    text: string;
    align: FolderTextAlign;
    size: FolderTextSize;
};

export type FolderTexts = Record<string, FolderText>;

const ALIGNS: readonly FolderTextAlign[] = ["left", "center", "right"];
const SIZES: readonly FolderTextSize[] = ["caption", "title"];
const FOLDER_SLUG = /^[a-z0-9][a-z0-9-]*$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

export function isFolderTextSlug(value: unknown): value is string {
    return typeof value === "string" && FOLDER_SLUG.test(value);
}

/** A stored or submitted entry; null when it has no text to show. */
export function sanitizeFolderText(input: unknown): FolderText | null {
    if (!isRecord(input)) throw new Error("Folder text must be an object");
    const text = typeof input.text === "string" ? input.text.trim() : "";
    const align = input.align ?? "center";
    const size = input.size ?? "caption";
    if (!ALIGNS.includes(align as FolderTextAlign)) throw new Error(`Invalid folder text align: ${String(align)}`);
    if (!SIZES.includes(size as FolderTextSize)) throw new Error(`Invalid folder text size: ${String(size)}`);
    if (!text) return null;
    return { text, align: align as FolderTextAlign, size: size as FolderTextSize };
}

export function sanitizeFolderTexts(input: unknown): FolderTexts {
    if (!isRecord(input)) throw new Error("Folder texts must be an object");
    const result: FolderTexts = {};
    for (const [folder, entry] of Object.entries(input)) {
        if (!isFolderTextSlug(folder)) throw new Error(`Invalid folder slug: ${folder}`);
        const text = sanitizeFolderText(entry);
        if (text) result[folder] = text;
    }
    return result;
}

/** Sets or, with a null entry, removes one folder's text; keys stay sorted. */
export function withFolderText(texts: FolderTexts, folder: string, entry: FolderText | null): FolderTexts {
    const next: FolderTexts = { ...texts };
    if (entry) next[folder] = entry;
    else delete next[folder];
    return Object.fromEntries(Object.entries(next).sort(([left], [right]) => left.localeCompare(right)));
}
