import type { MountainMapId } from "./maps.ts";

/** A Mountain's identity: names are unique only within a map. */
export type MountainRef = { map: MountainMapId; name: string };
export type MountainFamilyRef = {
    kind: "family";
    map: MountainMapId;
    familyId: string;
};
export type MountainTagRef = MountainRef | MountainFamilyRef;

export const isMountainFamilyRef = (
    value: MountainTagRef,
): value is MountainFamilyRef => "kind" in value && value.kind === "family";

export const isSameMountain = (left: MountainRef, right: MountainRef) =>
    left.map === right.map && left.name === right.name;

export const mountainKey = ({ map, name }: MountainRef) => `${map}/${name}`;

export const mountainTagKey = (reference: MountainTagRef) =>
    isMountainFamilyRef(reference)
        ? `${reference.map}/family/${reference.familyId}`
        : mountainKey(reference);

export const isSameMountainTag = (
    left: MountainTagRef,
    right: MountainTagRef,
) => mountainTagKey(left) === mountainTagKey(right);

const TAG_PAGE_PREFIX = "/yama/tags/";

export const mountainTagHref = ({ map, name }: MountainRef) =>
    `${TAG_PAGE_PREFIX}${encodeURIComponent(map)}/${encodeURIComponent(name)}`;

export const mountainFamilyTagHref = ({
    map,
    name,
}: {
    map: MountainMapId;
    name: string;
}) => `${TAG_PAGE_PREFIX}${encodeURIComponent(map)}/${encodeURIComponent(name)}`;

export const parseMountainTagPath = (pathname: string): MountainRef | null => {
    if (!pathname.startsWith(TAG_PAGE_PREFIX)) return null;
    const segments = pathname.slice(TAG_PAGE_PREFIX.length).split("/").filter(Boolean);
    if (segments.length !== 2) return null;
    try {
        return {
            map: decodeURIComponent(segments[0]),
            name: decodeURIComponent(segments[1]),
        };
    } catch {
        return null;
    }
};
