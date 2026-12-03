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
    isMountainRegion,
    readAllMountainRegions,
    readMountainRegion,
    writeMountainRegion,
} from '../lib/mountains/files';
import { isSameMountain } from '../lib/mountains/ref';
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
    const invalidRegions = newlyTagged.filter((mountain) => !isMountainRegion(mountain.region));
    if (invalidRegions.length > 0) {
        return json({
            error: `Choose a region for: ${invalidRegions.map((mountain) => mountain.name).join(', ')}`,
        }, 400);
    }
    const allMountains = await readAllMountainRegions();
    const newMountains = newlyTagged.filter(
        (tagged) => !allMountains.some((mountain) => isSameMountain(mountain, tagged)),
    );

    try {
        await replaceAlbumPhotoTags(cwd, albumSlug, normalizedTagMap);
    } catch (error) {
        return json({ error: error instanceof Error ? error.message : 'Unable to save Album tags' }, 400);
    }

    for (const region of new Set(newMountains.map((mountain) => mountain.region))) {
        const mountains = await readMountainRegion(region);
        mountains.push(
            ...newMountains
                .filter((mountain) => mountain.region === region)
                .map(({ name }) => ({ name, elevation: null, description: '' })),
        );
        await writeMountainRegion(region, mountains);
    }

    return json({ success: true });
};
// Registered only by the local development server.
