import type { APIRoute } from 'astro';

import {
    isFolderTextSlug,
    sanitizeFolderText,
    sanitizeFolderTexts,
    withFolderText,
} from '../lib/folder-text';
import { FOLDER_METADATA } from '../lib/constants';
import { json } from './_http';

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

// Saves, or with blank text removes, the single Text block above a folder's grid.
export const POST: APIRoute = async ({ request }) => {
    let input: unknown;
    try {
        input = await request.json();
    } catch {
        return json({ error: 'Invalid JSON' }, 400);
    }
    if (!isRecord(input) || !isFolderTextSlug(input.folder) || !(input.folder in FOLDER_METADATA)) {
        return json({ error: 'Unknown folder' }, 400);
    }

    let entry;
    try {
        entry = sanitizeFolderText(input);
    } catch (error) {
        return json({ error: error instanceof Error ? error.message : 'Invalid folder text' }, 400);
    }

    try {
        const fs = await import('node:fs/promises');
        const path = await import('node:path');
        const file = path.resolve(process.cwd(), 'src/folder-texts.json');
        const current = sanitizeFolderTexts(JSON.parse(await fs.readFile(file, 'utf8')));
        const next = withFolderText(current, input.folder, entry);
        const temporary = `${file}.${process.pid}.tmp`;
        await fs.writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`);
        await fs.rename(temporary, file);
        return json({ success: true, text: entry });
    } catch (error) {
        console.error('Unable to save folder text', error);
        return json({ error: 'Unable to save folder text' }, 500);
    }
};
// Registered only by the local development server.
