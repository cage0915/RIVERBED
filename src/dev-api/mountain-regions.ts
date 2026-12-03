import type { APIRoute } from "astro";

import { sanitizeMountainEntry } from "../lib/mountains/editor";
import { getMountainRegionReferences } from "../lib/mountains/region-lifecycle";
import { isValidMapBounds, type MapBounds } from "../lib/mountains/map";
import type { Mountain } from "../lib/mountains/schema";
import {
    createAllMountainMapProposals,
    createMountainMapProposal,
    isMountainSourceMap,
    readAllMountainMaps,
    readMountainMap,
} from "../lib/mountains/files";
import type { MountainMapId } from "../lib/mountains/catalog";
import {
    commitTextFiles,
    type TextFileProposal,
} from "../lib/source-transaction";
import { json } from "./_http";

type RegionConfig = {
    id: string;
    label: string;
    level: "country" | "admin1" | "region";
    source: string;
    bounds: MapBounds;
    protected?: boolean;
};

type MapConfigFile = {
    regions: Record<string, RegionConfig>;
};

type RegionRequestBody = {
    id?: string;
    label?: string;
    baseRegionId?: string;
    originalId?: string;
    bounds?: unknown;
    originalName?: string;
    map?: MountainMapId;
    mountain?: unknown;
};

const readBody = async (request: Request): Promise<RegionRequestBody | null> => {
    try {
        return await request.json() as RegionRequestBody;
    } catch {
        return null;
    }
};

const normalizeRegionFields = (body: RegionRequestBody) => {
    const id = body.id?.trim();
    const label = body.label?.trim();
    if (!id || !/^[a-z0-9][a-z0-9-]{1,63}$/.test(id)) {
        throw new Error("Region ID must use lowercase letters, numbers and hyphens");
    }
    if (!label || label.length > 80) throw new Error("Invalid region label");
    if (!isValidMapBounds(body.bounds)) throw new Error("Invalid region bounds");
    return { id, label, bounds: roundedBounds(body.bounds) };
};

const roundedBounds = (bounds: MapBounds): MapBounds => ({
    west: Number(bounds.west.toFixed(6)),
    south: Number(bounds.south.toFixed(6)),
    east: Number(bounds.east.toFixed(6)),
    north: Number(bounds.north.toFixed(6)),
});

const configProposal = (
    configFile: string,
    config: MapConfigFile,
): TextFileProposal => ({
    target: configFile,
    contents: `${JSON.stringify(config, null, 2)}\n`,
});

const saveMountainDraft = (
    body: RegionRequestBody,
    config: MapConfigFile,
    mountains: Mountain[],
) => {
    if (body.mountain === undefined) return undefined;
    const originalName = body.originalName?.trim();
    if (!originalName) throw new Error("Missing original mountain name");
    const mountain = sanitizeMountainEntry(
        body.mountain,
        new Set(Object.keys(config.regions)),
    );
    if (mountain.name !== originalName) throw new Error("Renaming mountains is not supported yet");
    const mountainIndex = mountains.findIndex((entry) => entry.name === originalName);
    if (mountainIndex < 0) throw new Error("Mountain not found");
    mountains[mountainIndex] = mountain;
    return mountain;
};

const getFiles = async () => {
    const path = await import("node:path");
    return {
        configFile: path.resolve(process.cwd(), "src/map-regions.json"),
    };
};

export const POST: APIRoute = async ({ request }) => {
    const body = await readBody(request);
    if (!body) return json({ error: "Invalid JSON body" }, 400);

    try {
        const fields = normalizeRegionFields(body);
        const baseRegionId = body.baseRegionId?.trim();
        if (!baseRegionId) return json({ error: "Missing base region" }, 400);
        const fs = await import("node:fs/promises");
        if (body.mountain !== undefined && !isMountainSourceMap(body.map)) {
            return json({ error: "Missing mountain map" }, 400);
        }
        const { configFile } = await getFiles();
        const config = await fs
            .readFile(configFile, "utf8")
            .then((value) => JSON.parse(value) as MapConfigFile);
        const mountains = isMountainSourceMap(body.map)
            ? await readMountainMap(body.map)
            : [];
        if (config.regions[fields.id]) {
            return json({ error: `Region ID "${fields.id}" already exists` }, 409);
        }
        const baseRegion = config.regions[baseRegionId];
        if (!baseRegion) return json({ error: "Base region not found" }, 404);

        const region: RegionConfig = {
            id: fields.id,
            label: fields.label,
            level: "region",
            source: baseRegion.source,
            bounds: fields.bounds,
        };
        config.regions[fields.id] = region;
        const proposedRegionIds = new Set(Object.keys(config.regions));
        const mountain = saveMountainDraft(body, config, mountains);
        await commitTextFiles([
            configProposal(configFile, config),
            ...(isMountainSourceMap(body.map)
                ? [await createMountainMapProposal(
                    body.map,
                    mountains,
                    proposedRegionIds,
                )]
                : []),
        ]);
        return json({
            success: true,
            region,
            ...(mountain ? { mountain: { ...mountain, map: body.map } } : {}),
        });
    } catch (error) {
        return json({ error: error instanceof Error ? error.message : "Unable to save region" }, 400);
    }
};

export const PUT: APIRoute = async ({ request }) => {
    const body = await readBody(request);
    if (!body) return json({ error: "Invalid JSON body" }, 400);

    try {
        const fields = normalizeRegionFields(body);
        const originalId = body.originalId?.trim();
        if (!originalId) return json({ error: "Missing original region ID" }, 400);
        const fs = await import("node:fs/promises");
        if (body.mountain !== undefined && !isMountainSourceMap(body.map)) {
            return json({ error: "Missing mountain map" }, 400);
        }
        const { configFile } = await getFiles();
        const [config, mountains] = await Promise.all([
            fs.readFile(configFile, "utf8").then((value) => JSON.parse(value) as MapConfigFile),
            readAllMountainMaps(),
        ]);
        const region = config.regions[originalId];
        if (!region) return json({ error: `Region ID "${originalId}" was not found` }, 404);
        if (fields.id !== originalId && config.regions[fields.id]) {
            return json({ error: `Region ID "${fields.id}" already exists` }, 409);
        }

        const updatedRegion = {
            ...region,
            id: fields.id,
            label: fields.label,
            bounds: fields.bounds,
        };
        if (fields.id !== originalId) delete config.regions[originalId];
        config.regions[fields.id] = updatedRegion;
        const proposedRegionIds = new Set(Object.keys(config.regions));

        let affectedMountains = 0;
        for (const mountain of mountains) {
            if (mountain.location?.region !== originalId) continue;
            mountain.location.region = fields.id;
            delete mountain.location.initialBounds;
            affectedMountains += 1;
        }
        let mountain: Mountain | undefined;
        if (body.mountain !== undefined && body.map) {
            const group = mountains.filter((entry) => entry.map === body.map);
            mountain = saveMountainDraft(body, config, group);
            if (mountain) {
                const index = mountains.findIndex(
                    (entry) =>
                        entry.map === body.map &&
                        entry.name === mountain?.name,
                );
                mountains[index] = { ...mountain, map: body.map };
            }
        }
        await commitTextFiles([
            configProposal(configFile, config),
            ...(await createAllMountainMapProposals(
                mountains,
                proposedRegionIds,
            )),
        ]);
        return json({
            success: true,
            region: updatedRegion,
            affectedMountains,
            ...(mountain ? { mountain: { ...mountain, map: body.map } } : {}),
        });
    } catch (error) {
        return json({ error: error instanceof Error ? error.message : "Unable to update region" }, 400);
    }
};

export const DELETE: APIRoute = async ({ request }) => {
    const body = await readBody(request);
    if (!body) return json({ error: "Invalid JSON body" }, 400);
    const id = body.id?.trim();
    if (!id) return json({ error: "Missing region ID" }, 400);

    try {
        const fs = await import("node:fs/promises");
        const { configFile } = await getFiles();
        const [config, mountains] = await Promise.all([
            fs.readFile(configFile, "utf8").then((value) => JSON.parse(value) as MapConfigFile),
            readAllMountainMaps(),
        ]);
        const region = config.regions[id];
        if (!region) return json({ error: `Region ID "${id}" was not found` }, 404);
        if (region.protected) {
            return json({ error: `Region ID "${id}" is code-owned and cannot be deleted in DevTool` }, 403);
        }
        const affectedMountains = getMountainRegionReferences(mountains, id);
        if (affectedMountains.length > 0) {
            return json({
                error: `Region ID "${id}" is still referenced by ${affectedMountains.length} Mountains`,
                affectedMountains,
                affectedCount: affectedMountains.length,
            }, 409);
        }
        delete config.regions[id];

        await commitTextFiles([configProposal(configFile, config)]);
        return json({
            success: true,
            deletedRegionId: id,
            affectedMountains,
            affectedCount: affectedMountains.length,
        });
    } catch (error) {
        return json({ error: error instanceof Error ? error.message : "Unable to delete region" }, 400);
    }
};
// Registered only by the local development server.
