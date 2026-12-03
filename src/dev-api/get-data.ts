import type { APIRoute } from 'astro';
import {
    allMountains as mountains,
    allMountainFamilies as families,
    MOUNTAIN_MAP_DEFINITIONS as maps,
} from '../lib/mountains/catalog';
import { MAP_REGIONS } from '../lib/mountains/map';
import { readAllAlbumManifestFiles } from '../lib/albums/manifest-files';
import { json } from './_http';

export const GET: APIRoute = async () => {
    const manifests = await readAllAlbumManifestFiles(process.cwd());
    const allTags = Object.fromEntries(
        Object.entries(manifests).map(([slug, manifest]) => [
            slug,
            Object.fromEntries(
                manifest.photos
                    .filter((photo) => photo.tags.length > 0)
                    .map((photo) => [photo.filename, photo.tags]),
            ),
        ]),
    );

    const regions = Object.values(MAP_REGIONS).map(({ id, label, source, protected: isProtected }) => ({
        id,
        label,
        map: source,
        protected: Boolean(isProtected),
    }));

    return json({ mountains, families, maps, regions, allTags });
};
// Registered only by the local development server.
