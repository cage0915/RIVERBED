import type { APIRoute } from "astro";

import { sanitizeMountainEntry } from "../lib/mountains/editor";
import {
    createMountainMapProposal,
    isMountainSourceMap,
    readAllMountainMaps,
    readMountainMap,
} from "../lib/mountains/files";
import {
    createMountainFamilyProposal,
    readMountainFamilies,
} from "../lib/mountains/family-files";
import { parseMountainFamilies } from "../lib/mountains/family-schema";
import { commitTextFiles } from "../lib/source-transaction";
import {
    MOUNTAIN_MAP_DEFINITIONS,
    type MountainMapId,
} from "../lib/mountains/catalog";
import { MAP_SOURCES } from "../lib/mountains/map";
import {
    generateMountainContourPreview,
    mountainContourFileExists,
    generateMountainFamilyContours,
    taiwanDemExists,
    writeContourFile,
    writeMountainContour,
} from "../lib/mountains/contour-files";
import { DemMissingError } from "../lib/mountains/dem";
import { json } from "./_http";
import { readAllAlbumManifestFiles } from "../lib/albums/manifest-files";
import { isMountainFamilyRef } from "../lib/mountains/ref";

const familyTagsInAlbums = async () => {
    const manifests = await readAllAlbumManifestFiles(process.cwd());
    return Object.values(manifests).flatMap((manifest) =>
        manifest.photos.flatMap((photo) => photo.tags.flatMap((tag) =>
            isMountainFamilyRef(tag) ? [tag] : [],
        )),
    );
};

const readJson = async <T>(file: string): Promise<T> => {
    const fs = await import("node:fs/promises");
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
};

export const GET: APIRoute = async () => {
    const path = await import("node:path");
    const regionsFile = path.resolve(process.cwd(), "src/map-regions.json");
    const [mountains, families, familyTags, mapConfig] = await Promise.all([
        readAllMountainMaps(),
        readMountainFamilies(),
        familyTagsInAlbums(),
        readJson<{
            regions: Record<string, unknown>;
        }>(regionsFile),
    ]);

    return json({
        mountains,
        families,
        familyTagCounts: Object.fromEntries(families.map((family) => [
            `${family.map}\0${family.id}`,
            familyTags.filter(
                (tag) => tag.map === family.map && tag.familyId === family.id,
            ).length,
        ])),
        maps: MOUNTAIN_MAP_DEFINITIONS,
        regions: mapConfig.regions,
        sources: MAP_SOURCES,
    });
};

type MountainChangeRequest = {
    originalName?: string;
    map?: MountainMapId;
    mountain?: unknown;
    forceContour?: boolean;
};

const validateFamilyMembership = (
    mountains: Awaited<ReturnType<typeof readAllMountainMaps>>,
    families: ReturnType<typeof parseMountainFamilies>,
) => {
    for (const family of families) {
        if (mountains.some((mountain) =>
            mountain.map === family.map && mountain.name === family.name && mountain.familyId !== family.id
        )) {
            throw new Error(`Family name collides with mountain: ${family.name}`);
        }
    }
    for (const mountain of mountains) {
        if (!mountain.familyId) continue;
        const family = families.find(
            (candidate) =>
                candidate.map === mountain.map && candidate.id === mountain.familyId,
        );
        if (!family) throw new Error(`Unknown family for ${mountain.name}`);
        if (mountain.location && mountain.location.region !== family.region) {
            throw new Error(`${mountain.name} must use family region ${family.region}`);
        }
    }
};

export const POST: APIRoute = async ({ request }) => {
    let body: MountainChangeRequest & {
        changes?: MountainChangeRequest[];
        families?: unknown;
    };
    try {
        body = await request.json();
    } catch {
        return json({ error: "Invalid JSON body" }, 400);
    }

    const changes = Array.isArray(body.changes) ? body.changes : [body];
    if (!changes.length) {
        return json({ error: "Missing mountain data" }, 400);
    }

    const path = await import("node:path");
    const regionsFile = path.resolve(process.cwd(), "src/map-regions.json");

    try {
        const [mapConfig, originalFamilies] = await Promise.all([
            readJson<{ regions: Record<string, unknown> }>(regionsFile),
            readMountainFamilies(),
        ]);
        const validRegions = new Set(Object.keys(mapConfig.regions));
        const mapMountains = new Map<MountainMapId, Awaited<ReturnType<typeof readMountainMap>>>();
        const originalMaps = new Map<MountainMapId, Awaited<ReturnType<typeof readMountainMap>>>();
        const changedMaps = new Set<MountainMapId>();
        const contourJobs: Array<{
            map: MountainMapId;
            name: string;
            location: { latitude: number; longitude: number };
        }> = [];
        const familyContourJobs = new Set<string>();
        const savedMountains = [];
        const seen = new Set<string>();

        for (const change of changes) {
            const originalName = change.originalName?.trim();
            if (
                !originalName ||
                !change.mountain ||
                !isMountainSourceMap(change.map)
            ) {
                return json({ error: "Missing mountain data" }, 400);
            }
            const key = `${change.map}\u0000${originalName}`;
            if (seen.has(key)) return json({ error: "Duplicate mountain change" }, 400);
            seen.add(key);

            let mountains = mapMountains.get(change.map);
            if (!mountains) {
                mountains = await readMountainMap(change.map);
                mapMountains.set(change.map, mountains);
                originalMaps.set(change.map, structuredClone(mountains));
            }
            const mountain = sanitizeMountainEntry(change.mountain, validRegions);
            if (mountain.name !== originalName) {
                return json({ error: "Renaming mountains is not supported yet" }, 400);
            }
            const index = mountains.findIndex((entry) => entry.name === originalName);
            if (index < 0) return json({ error: "Mountain not found" }, 404);
            const previousMountain = mountains[index];
            const mountainChanged =
                JSON.stringify(previousMountain) !== JSON.stringify(mountain);
            const coordinatesChanged =
                previousMountain.location?.latitude !== mountain.location?.latitude ||
                previousMountain.location?.longitude !== mountain.location?.longitude;
            const hasCoordinates =
                Number.isFinite(mountain.location?.latitude) &&
                Number.isFinite(mountain.location?.longitude);
            const contourMissing = hasCoordinates
                ? !(await mountainContourFileExists(change.map, mountain.name))
                : false;

            mountains[index] = mountain;
            if (mountainChanged) changedMaps.add(change.map);
            if (
                hasCoordinates &&
                (change.forceContour === true || coordinatesChanged || contourMissing)
            ) {
                contourJobs.push({
                    map: change.map,
                    name: mountain.name,
                    location: mountain.location!,
                });
            }
            if (
                coordinatesChanged ||
                previousMountain.familyId !== mountain.familyId ||
                change.forceContour === true
            ) {
                for (const familyId of [previousMountain.familyId, mountain.familyId]) {
                    if (familyId) familyContourJobs.add(`${change.map}\0${familyId}`);
                }
            }
            savedMountains.push({ ...mountain, map: change.map });
        }

        const maps = MOUNTAIN_MAP_DEFINITIONS.map((definition) => definition.id);
        const finalMountains = (await Promise.all(
            maps.map(async (map) => ({
                map,
                mountains: mapMountains.get(map) ?? await readMountainMap(map),
            })),
        )).flatMap(({ map, mountains }) =>
            mountains.map((mountain) => ({ ...mountain, map })),
        );
        // A family's cover is set from its page through /api/mountain-cover, so
        // it always comes from the saved file: a manager opened before that
        // save cannot wipe it.
        const proposedFamilies = (body.families === undefined
            ? originalFamilies
            : parseMountainFamilies(body.families, validRegions)
        ).map(({ coverKey: _coverKey, ...family }) => {
            const savedCoverKey = originalFamilies.find(
                (candidate) => candidate.map === family.map && candidate.id === family.id,
            )?.coverKey;
            return savedCoverKey ? { ...family, coverKey: savedCoverKey } : family;
        });
        const families = proposedFamilies.filter((family) =>
            finalMountains.some(
                (mountain) =>
                    mountain.map === family.map && mountain.familyId === family.id,
            ),
        );
        validateFamilyMembership(finalMountains, families);
        // A same-named member shares the family's contour file. Only the
        // family geometry should be published at that path.
        for (let index = contourJobs.length - 1; index >= 0; index--) {
            const job = contourJobs[index];
            if (families.some((family) => family.map === job.map && family.name === job.name)) {
                contourJobs.splice(index, 1);
            }
        }
        const familyTags = await familyTagsInAlbums();
        const orphanedTag = familyTags.find((tag) => !families.some(
            (family) => family.map === tag.map && family.id === tag.familyId,
        ));
        if (orphanedTag) {
            throw new Error("Remove photo tags for this family before deleting its last mountain");
        }
        const familiesChanged = JSON.stringify(originalFamilies) !== JSON.stringify(families);
        for (const family of families) {
            const previous = originalFamilies.find(
                (candidate) => candidate.map === family.map && candidate.id === family.id,
            );
            if (!previous || previous.name !== family.name) {
                familyContourJobs.add(`${family.map}\0${family.id}`);
            }
        }

        // Draw every new contour before writing anything. A failure, such as
        // elevation data not downloaded yet, then leaves the source files
        // untouched, so the dev server does not reload the page and the
        // manager keeps the unsaved edits beside the error.
        if (
            [...familyContourJobs].some((key) => key.startsWith("taiwan\0")) &&
            !(await taiwanDemExists())
        ) {
            throw new DemMissingError({ map: "taiwan" });
        }
        const contourSvgs = [];
        for (const job of contourJobs) {
            contourSvgs.push({
                ...job,
                svg: await generateMountainContourPreview(job.map, job.name, job.location),
            });
        }
        const familyJobs = [...familyContourJobs]
            .map((key) => {
                const [map, familyId] = key.split("\0") as [MountainMapId, string];
                return { map, familyId };
            })
            .filter(({ map, familyId }) =>
                families.some((family) => family.map === map && family.id === familyId),
            );
        const familyMaps = new Set(familyJobs.map((job) => job.map));
        const mapProposals = new Map(await Promise.all(
            [...new Set([...changedMaps, ...familyMaps])].map(async (map) => [
                map,
                await createMountainMapProposal(
                    map,
                    mapMountains.get(map) ?? await readMountainMap(map),
                    validRegions,
                ),
            ] as const),
        ));
        const familyProposal = await createMountainFamilyProposal(families, validRegions);
        // Family contours read the proposed files, so they too are drawn
        // before anything is written.
        const familyContourSvgs = await generateMountainFamilyContours(familyJobs, {
            families: familyProposal.contents,
            maps: Object.fromEntries(
                [...familyMaps].map((map) => [map, mapProposals.get(map)!.contents]),
            ),
        });

        try {
            await commitTextFiles([
                ...[...changedMaps].map((map) => mapProposals.get(map)!),
                ...(familiesChanged ? [familyProposal] : []),
            ]);
            for (const job of contourSvgs) {
                await writeMountainContour(job.map, job.name, job.svg);
            }
            for (const contour of familyContourSvgs) {
                await writeContourFile(contour.map, contour.fileName, contour.svg);
            }
        } catch (error) {
            await commitTextFiles([
                ...await Promise.all(
                    [...changedMaps].map((map) =>
                        createMountainMapProposal(map, originalMaps.get(map)!, validRegions),
                    ),
                ),
                ...(familiesChanged
                    ? [await createMountainFamilyProposal(originalFamilies, validRegions)]
                    : []),
            ]);
            throw error;
        }

        if (!Array.isArray(body.changes)) {
            return json({
                success: true,
                mountain: savedMountains[0],
                contourGenerated: contourJobs.length > 0,
                families,
            });
        }
        return json({
            success: true,
            mountains: savedMountains,
            contoursGenerated: contourJobs.length,
            familyContoursGenerated: familyContourJobs.size,
            families,
        });
    } catch (error) {
        if (error instanceof DemMissingError) {
            return json({ error: error.message, dem: error.missing }, 409);
        }
        return json(
            { error: error instanceof Error ? error.message : "Unable to save mountain" },
            400,
        );
    }
};
// Registered only by the local development server.
