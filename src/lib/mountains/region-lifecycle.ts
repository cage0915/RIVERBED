import type { MountainWithMap } from "./catalog.ts";

export function getMountainRegionReferences(
    mountains: readonly MountainWithMap[],
    regionId: string,
): string[] {
    return mountains
        .filter((mountain) => mountain.location?.region === regionId)
        .map((mountain) => mountain.name)
        .sort((left, right) => left.localeCompare(right, "zh-Hant"));
}
