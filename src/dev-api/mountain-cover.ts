import type { APIRoute } from "astro";

import { parseMountainCoverKey } from "../lib/mountains/schema";
import { readAlbumManifestFile } from "../lib/albums/manifest-files";
import {
    isMountainMap,
    readMountainMap,
    writeMountainMap,
} from "../lib/mountains/files";
import { isMountainFamilyRef, isSameMountain } from "../lib/mountains/ref";
import {
    readMountainFamilies,
    writeMountainFamilies,
} from "../lib/mountains/family-files";
import { getTaggedPhotos } from "../lib/albums/catalog";
import { json } from "./_http";

/** The photos a mountain's cover can be chosen from: every content photo
    tagged with it, in the order its tag page shows them. */
export const GET: APIRoute = async ({ url }) => {
    const map = url.searchParams.get("map");
    const name = url.searchParams.get("name")?.trim();
    if (!name || !isMountainMap(map)) {
        return json({ error: "Invalid mountain" }, 400);
    }
    const photos = await getTaggedPhotos({ map, name });
    return json({
        photos: photos.map((photo) => ({
            assetKey: photo.assetKey,
            albumTitle: photo.sourceAlbumTitle,
            width: photo.width,
            height: photo.height,
            color: photo.color,
            tags: photo.tags,
        })),
    });
};

/** Saves a cover: a family's when the body names `familyId`, else a mountain's.
    A family member has no cover of its own, so its family takes the cover. */
export const POST: APIRoute = async ({ request }) => {
    let body: { map?: string; mountainName?: string; familyId?: string; coverKey?: string };
    try {
        body = await request.json();
    } catch {
        return json({ error: "Invalid JSON body" }, 400);
    }

    const mountainName = body.mountainName?.trim();
    const familyId = body.familyId?.trim();
    const parsedCoverKey = parseMountainCoverKey(body.coverKey);
    const map = body.map;
    if ((!mountainName && !familyId) || !isMountainMap(map) || !parsedCoverKey) {
        return json({ error: "Invalid mountain or cover photo" }, 400);
    }

    const { coverKey, folder, albumId, photoKey } = parsedCoverKey;
    if (familyId) {
        try {
            const [families, mountains, manifest] = await Promise.all([
                readMountainFamilies(),
                readMountainMap(map),
                readAlbumManifestFile(process.cwd(), `${folder}/${albumId}`),
            ]);
            const family = families.find(
                (candidate) => candidate.map === map && candidate.id === familyId,
            );
            if (!family) return json({ error: "Family not found" }, 404);
            // The family page lists photos tagged with the family or any member.
            const memberNames = new Set(
                mountains
                    .filter((mountain) => mountain.familyId === familyId)
                    .map((mountain) => mountain.name),
            );
            const sourcePhoto = manifest.photos.find((photo) => photo.filename === photoKey);
            if (!sourcePhoto?.tags.some((tag) =>
                tag.map === map &&
                (isMountainFamilyRef(tag) ? tag.familyId === familyId : memberNames.has(tag.name)),
            )) {
                return json({ error: "Photo does not contain this family or its mountains" }, 400);
            }
            family.coverKey = coverKey;
            await writeMountainFamilies(families);
            return json({ success: true, coverKey });
        } catch (error) {
            return json(
                { error: error instanceof Error ? error.message : "Unable to save family cover" },
                400,
            );
        }
    }

    try {
        const [mountains, manifest] = await Promise.all([
            readMountainMap(map),
            readAlbumManifestFile(process.cwd(), `${folder}/${albumId}`),
        ]);
        const mountain = mountains.find((entry) => entry.name === mountainName);
        if (!mountain) return json({ error: "Mountain not found" }, 404);
        if (mountain.familyId) {
            return json({ error: `${mountainName} is in a family; set the cover on the family page` }, 400);
        }
        const sourcePhoto = manifest.photos.find((photo) => photo.filename === photoKey);
        if (!sourcePhoto?.tags.some((tag) =>
            !isMountainFamilyRef(tag) && isSameMountain(tag, { map, name: mountainName! }),
        )) {
            return json({ error: "Photo does not contain this mountain tag" }, 400);
        }

        mountain.coverKey = coverKey;
        await writeMountainMap(map, mountains);
        return json({ success: true, coverKey });
    } catch (error) {
        return json(
            {
                error:
                    error instanceof Error
                        ? error.message
                        : "Unable to save mountain cover",
            },
            400,
        );
    }
};
// Registered only by the local development server.
