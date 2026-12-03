import type { Mountain } from "./schema.ts";
import { parseMountainMapSource } from "./source.ts";
import {
    commitTextFiles,
    type TextFileProposal,
} from "../source-transaction.ts";
import {
    MOUNTAIN_MAPS,
    type MountainMapId,
} from "./maps.ts";
import type { MountainWithMap } from "./catalog.ts";

export const isMountainMap = (value: unknown): value is MountainMapId =>
    typeof value === "string" &&
    MOUNTAIN_MAPS.includes(value as MountainMapId);

export const isMountainSourceMap = (
    value: unknown,
): value is MountainMapId =>
    isMountainMap(value);

const mapFile = async (map: MountainMapId) => {
    const path = await import("node:path");
    return path.resolve(process.cwd(), "src/mountains", `${map}.json`);
};

const readJsonSource = async (file: string): Promise<unknown> => {
    const fs = await import("node:fs/promises");
    try {
        return JSON.parse(await fs.readFile(file, "utf8"));
    } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);
        throw new Error(`Invalid Mountain source ${file}: ${message}`, { cause });
    }
};

const readConfiguredRegionIds = async (): Promise<ReadonlySet<string>> => {
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    const configFile = path.resolve(process.cwd(), "src/map-regions.json");
    const input = JSON.parse(await fs.readFile(configFile, "utf8")) as {
        regions?: unknown;
    };
    if (
        typeof input !== "object" ||
        input === null ||
        typeof input.regions !== "object" ||
        input.regions === null ||
        Array.isArray(input.regions)
    ) {
        throw new Error(`Invalid map region source ${configFile}`);
    }
    return new Set(Object.keys(input.regions));
};

export const readMountainMap = async (
    map: MountainMapId,
    regionIds?: ReadonlySet<string>,
): Promise<Mountain[]> => {
    const file = await mapFile(map);
    const input = await readJsonSource(file);
    return parseMountainMapSource(
        input,
        file,
        regionIds ?? (await readConfiguredRegionIds()),
    );
};

export const readAllMountainMaps = async (
    regionIds?: ReadonlySet<string>,
): Promise<MountainWithMap[]> => {
    const maps: MountainMapId[] = [...MOUNTAIN_MAPS];
    const resolvedRegionIds = regionIds ?? (await readConfiguredRegionIds());
    const groups = await Promise.all(
        maps.map(async (map) => ({
            map,
            mountains: await readMountainMap(map, resolvedRegionIds),
        })),
    );
    return groups.flatMap(({ map, mountains }) =>
        mountains.map((mountain) => ({ ...mountain, map })),
    );
};

export const createMountainMapProposal = async (
    map: MountainMapId,
    mountains: Mountain[],
    regionIds?: ReadonlySet<string>,
): Promise<TextFileProposal> => {
    const file = await mapFile(map);
    const validated = parseMountainMapSource(
        mountains,
        file,
        regionIds ?? (await readConfiguredRegionIds()),
    );
    const sorted = validated.sort((left, right) =>
        left.name.localeCompare(right.name, "zh-Hant"),
    );
    return {
        target: file,
        contents: `${JSON.stringify(sorted, null, 2)}\n`,
    };
};

export const writeMountainMap = async (
    map: MountainMapId,
    mountains: Mountain[],
    regionIds?: ReadonlySet<string>,
) => {
    await commitTextFiles([
        await createMountainMapProposal(map, mountains, regionIds),
    ]);
};

export const createAllMountainMapProposals = async (
    mountains: MountainWithMap[],
    regionIds?: ReadonlySet<string>,
): Promise<TextFileProposal[]> => {
    const maps: MountainMapId[] = [...MOUNTAIN_MAPS];
    const resolvedRegionIds = regionIds ?? (await readConfiguredRegionIds());
    return Promise.all(
        maps.map((map) =>
            createMountainMapProposal(
                map,
                mountains
                    .filter((mountain) => mountain.map === map)
                    .map(({ map: _map, ...mountain }) => mountain),
                resolvedRegionIds,
            ),
        ),
    );
};

export const writeAllMountainMaps = async (
    mountains: MountainWithMap[],
    regionIds?: ReadonlySet<string>,
) => {
    await commitTextFiles(
        await createAllMountainMapProposals(mountains, regionIds),
    );
};
