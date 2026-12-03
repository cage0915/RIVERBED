import type { MountainRegion } from "./regions.ts";

/** A Mountain's identity: names are unique only within a region. */
export type MountainRef = { region: MountainRegion; name: string };

export const isSameMountain = (left: MountainRef, right: MountainRef) =>
    left.region === right.region && left.name === right.name;

export const mountainKey = ({ region, name }: MountainRef) => `${region}/${name}`;

const TAG_PAGE_PREFIX = "/yama/tags/";

export const mountainTagHref = ({ region, name }: MountainRef) =>
    `${TAG_PAGE_PREFIX}${encodeURIComponent(region)}/${encodeURIComponent(name)}`;

export const parseMountainTagPath = (pathname: string): MountainRef | null => {
    if (!pathname.startsWith(TAG_PAGE_PREFIX)) return null;
    const segments = pathname.slice(TAG_PAGE_PREFIX.length).split("/").filter(Boolean);
    if (segments.length !== 2) return null;
    try {
        return {
            region: decodeURIComponent(segments[0]),
            name: decodeURIComponent(segments[1]),
        };
    } catch {
        return null;
    }
};
