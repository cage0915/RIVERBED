import type { APIRoute } from 'astro';

import {
    findNewlyTaggedMountains,
    parseTagMapInput,
    type TagMap,
} from '../lib/dev-tag-state';
import {
    readAlbumManifestFile,
    replaceAlbumPhotoTags,
} from '../lib/albums/manifest-files';
import {
    isMountainMap,
    readAllMountainMaps,
    readMountainMap,
    writeMountainMap,
} from '../lib/mountains/files';
import { isSameMountain } from '../lib/mountains/ref';
import { isMountainFamilyRef } from '../lib/mountains/ref';
import { readMountainFamilies } from '../lib/mountains/family-files';
import { json } from './_http';

export const POST: APIRoute = async ({ request }) => {
    let body: { albumSlug?: string; tagsMap?: unknown };
    try {
        body = await request.json();
    } catch {
        return json({ error: 'Invalid JSON body' }, 400);
    }

    const { albumSlug, tagsMap } = body;
    if (!albumSlug) {
        return json({ error: 'Missing required fields' }, 400);
    }

    const cwd = process.cwd();
    let normalizedTagMap: TagMap;
    let previousTagMap: TagMap;
    try {
        normalizedTagMap = parseTagMapInput(tagsMap);
        const manifest = await readAlbumManifestFile(cwd, albumSlug);
        previousTagMap = Object.fromEntries(
            manifest.photos
                .filter((photo) => photo.tags.length > 0)
                .map((photo) => [photo.filename, photo.tags]),
        );
    } catch (error) {
        return json({ error: error instanceof Error ? error.message : 'Invalid Album tags' }, 400);
    }

    const newlyTagged = findNewlyTaggedMountains(previousTagMap, normalizedTagMap);
    const taggedFamilies = Object.values(normalizedTagMap)
        .flat()
        .flatMap((tag) => isMountainFamilyRef(tag) ? [tag] : []);
    const invalidMaps = newlyTagged.filter((mountain) => !isMountainMap(mountain.map));
    if (invalidMaps.length > 0) {
        return json({
            error: `Choose a map for: ${invalidMaps.map((mountain) => mountain.name).join(', ')}`,
        }, 400);
    }
    const allMountains = await readAllMountainMaps();
    const families = await readMountainFamilies();
    const unknownFamilies = taggedFamilies.filter(
        (tagged) => !families.some(
            (family) => family.map === tagged.map && family.id === tagged.familyId,
        ),
    );
    if (unknownFamilies.length > 0) {
        return json({ error: 'Unknown mountain family tag' }, 400);
    }
    const newMountains = newlyTagged.filter(
        (tagged) => !allMountains.some((mountain) => isSameMountain(mountain, tagged)),
    );

    try {
        await replaceAlbumPhotoTags(cwd, albumSlug, normalizedTagMap);
    } catch (error) {
        return json({ error: error instanceof Error ? error.message : 'Unable to save Album tags' }, 400);
    }

    for (const map of new Set(newMountains.map((mountain) => mountain.map))) {
        const mountains = await readMountainMap(map);
        mountains.push(
            ...newMountains
                .filter((mountain) => mountain.map === map)
                .map(({ name }) => ({ name, elevation: null, description: '' })),
        );
        await writeMountainMap(map, mountains);
    }

    return json({ success: true });
};
// Registered only by the local development server.
