import { MAP_REGIONS } from "./map.ts";
import {
    MOUNTAIN_MAP_DEFINITIONS,
    type MountainMapId,
} from "./maps.ts";
import type { Mountain } from "./schema.ts";
import {
    parseMountainFamilies,
    type MountainFamily,
} from "./family-schema.ts";
import mountainFamiliesData from "../../mountain-families.json";
import {
    isSameMountain,
    mountainFamilyTagHref,
    mountainTagHref,
    type MountainRef,
} from "./ref.ts";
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

export const allMountainFamilies: MountainFamily[] = parseMountainFamilies(
    mountainFamiliesData,
    regionIds,
);

const familiesByKey = new Map(
    allMountainFamilies.map((family) => [`${family.map}\0${family.id}`, family]),
);

for (const mountain of allMountains) {
    if (!mountain.familyId) continue;
    const family = familiesByKey.get(`${mountain.map}\0${mountain.familyId}`);
    if (!family) {
        throw new Error(`Unknown Mountain family ${mountain.map}/${mountain.familyId} on ${mountain.name}`);
    }
    if (mountain.location && mountain.location.region !== family.region) {
        throw new Error(`${mountain.name} must use family region ${family.region}`);
    }
}

for (const family of allMountainFamilies) {
    if (allMountains.some((mountain) => mountain.map === family.map && mountain.name === family.name && mountain.familyId !== family.id)) {
        throw new Error(`Mountain family name collides with Mountain ${family.map}/${family.name}`);
    }
}

export const getMountainFamily = (map: string, familyId: string) =>
    familiesByKey.get(`${map}\0${familyId}`);

export const getMountainFamilyByName = (map: string, name: string) =>
    allMountainFamilies.find((family) => family.map === map && family.name === name);

export const getMountainFamilyMembers = (family: MountainFamily) =>
    allMountains.filter(
        (mountain) => mountain.map === family.map && mountain.familyId === family.id,
    );

export const getMountainPageHref = (mountain: MountainRef) => {
    const entry = allMountains.find((candidate) => isSameMountain(candidate, mountain));
    const family = entry?.familyId
        ? getMountainFamily(entry.map, entry.familyId)
        : undefined;
    return family
        ? mountainFamilyTagHref(family)
        : mountainTagHref(mountain);
};
