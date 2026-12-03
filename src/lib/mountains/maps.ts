import mapData from "../../mountain-maps.json" with { type: "json" };

export type MountainMapDefinition = {
    id: string;
    label: string;
};

export const MOUNTAIN_MAP_DEFINITIONS =
    mapData as MountainMapDefinition[];
export const MOUNTAIN_MAPS = MOUNTAIN_MAP_DEFINITIONS.map(
    (map) => map.id,
);
export type MountainMapId = string;

export const MOUNTAIN_MAP_LABELS = Object.fromEntries(
    MOUNTAIN_MAP_DEFINITIONS.map((map) => [map.id, map.label]),
) as Record<MountainMapId, string>;
