import { MAP_REGIONS } from "./map.ts";
import {
    MOUNTAIN_MAP_DEFINITIONS,
    type MountainMapId,
} from "./maps.ts";
import type { Mountain } from "./schema.ts";
import { parseMountainMapSource } from "./source.ts";

export {
    MOUNTAIN_MAP_DEFINITIONS,
    MOUNTAIN_MAP_LABELS,
    MOUNTAIN_MAPS,
} from "./maps.ts";
export type {
    MountainMapId,
    MountainMapDefinition,
} from "./maps.ts";

export type MountainWithMap = Mountain & {
    map: MountainMapId;
};

const mountainFiles = import.meta.glob("../../mountains/*.json", {
    eager: true,
}) as Record<string, { default?: unknown } | unknown>;
const regionIds = new Set(Object.keys(MAP_REGIONS));

export const mountainsByMap = Object.fromEntries(
    MOUNTAIN_MAP_DEFINITIONS.map((map) => {
        const sourcePath = `../../mountains/${map.id}.json`;
        const module = mountainFiles[sourcePath];
        if (module === undefined) {
            throw new Error(`Missing Mountain source ${sourcePath}`);
        }
        const input =
            typeof module === "object" &&
            module !== null &&
            "default" in module
                ? module.default
                : module;
        return [
            map.id,
            parseMountainMapSource(input, sourcePath, regionIds),
        ];
    }),
) as Record<MountainMapId, Mountain[]>;

export const allMountains: MountainWithMap[] = Object.entries(
    mountainsByMap,
).flatMap(([map, mountains]) =>
    mountains.map((mountain) => ({
        ...mountain,
        map: map as MountainMapId,
    })),
);
