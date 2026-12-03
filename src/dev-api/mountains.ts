import type { APIRoute } from "astro";

import { sanitizeMountainEntry } from "../lib/mountains/editor";
import {
    isMountainSourceMap,
    readAllMountainMaps,
    readMountainMap,
    writeMountainMap,
} from "../lib/mountains/files";
import {
    MOUNTAIN_MAP_DEFINITIONS,
    type MountainMapId,
} from "../lib/mountains/catalog";
import { MAP_SOURCES } from "../lib/mountains/map";
import {
    mountainContourFileExists,
    regenerateMountainContour,
} from "../lib/mountains/contour-files";
import { json } from "./_http";

const readJson = async <T>(file: string): Promise<T> => {
    const fs = await import("node:fs/promises");
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
};

export const GET: APIRoute = async () => {
    const path = await import("node:path");
    const regionsFile = path.resolve(process.cwd(), "src/map-regions.json");
    const [mountains, mapConfig] = await Promise.all([
        readAllMountainMaps(),
        readJson<{
            regions: Record<string, unknown>;
        }>(regionsFile),
    ]);

    return json({
        mountains,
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

export const POST: APIRoute = async ({ request }) => {
    let body: MountainChangeRequest & { changes?: MountainChangeRequest[] };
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
        const mapConfig = await readJson<{ regions: Record<string, unknown> }>(
            regionsFile,
        );
        const validRegions = new Set(Object.keys(mapConfig.regions));
        const mapMountains = new Map<MountainMapId, Awaited<ReturnType<typeof readMountainMap>>>();
        const originalMaps = new Map<MountainMapId, Awaited<ReturnType<typeof readMountainMap>>>();
        const changedMaps = new Set<MountainMapId>();
        const contourJobs: Array<{ map: MountainMapId; name: string }> = [];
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
                contourJobs.push({ map: change.map, name: mountain.name });
            }
            savedMountains.push({ ...mountain, map: change.map });
        }

        try {
            await Promise.all(
                [...changedMaps].map((map) =>
                    writeMountainMap(map, mapMountains.get(map)!),
                ),
            );
            for (const job of contourJobs) {
                await regenerateMountainContour(job.map, job.name);
            }
        } catch (error) {
            await Promise.all(
                [...changedMaps].map((map) =>
                    writeMountainMap(map, originalMaps.get(map)!),
                ),
            );
            throw error;
        }

        if (!Array.isArray(body.changes)) {
            return json({
                success: true,
                mountain: savedMountains[0],
                contourGenerated: contourJobs.length > 0,
            });
        }
        return json({
            success: true,
            mountains: savedMountains,
            contoursGenerated: contourJobs.length,
        });
    } catch (error) {
        return json(
            { error: error instanceof Error ? error.message : "Unable to save mountain" },
            400,
        );
    }
};
// Registered only by the local development server.
