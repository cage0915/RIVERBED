import { mountainKey, mountainTagHref, type MountainRef } from "./mountains/ref.ts";

type StaticPath<P extends Record<string, string>> = {
    params: P;
};

export function folderPathParams(
    albumSlugs: string[],
    configuredFolders: string[] = [],
): StaticPath<{ folder: string }>[] {
    const folders = new Set(configuredFolders);

    for (const slug of albumSlugs) {
        const [folder] = slug.split("/");
        if (folder) folders.add(folder);
    }

    return [...folders]
        .sort((a, b) => a.localeCompare(b))
        .map((folder) => ({ params: { folder } }));
}

export function albumPathParams(
    albumSlugs: string[],
): StaticPath<{ folder: string; album: string }>[] {
    return albumSlugs.map((slug) => {
        const parts = slug.split("/");
        if (parts.length !== 2 || !parts[0] || !parts[1]) {
            throw new Error(`Invalid album slug: ${slug}`);
        }

        return {
            params: { folder: parts[0], album: parts[1] },
        };
    });
}

export function tagPathParams(
    mountains: MountainRef[],
    photoTags: MountainRef[],
): StaticPath<{ map: string; tag: string }>[] {
    const unique = new Map(
        [...mountains, ...photoTags].map(({ map, name }) => [
            mountainKey({ map, name }),
            { map, tag: name },
        ]),
    );
    return [...unique.keys()].sort().map((key) => ({ params: unique.get(key)! }));
}

/**
 * Tag pages used to live at /yama/tags/<name>. Keep those links working for
 * every name that belongs to exactly one map; a name shared across maps
 * has no single destination.
 */
export function legacyTagRedirectPaths(
    mountains: MountainRef[],
): { params: { tag: string }; props: { href: string } }[] {
    const mapsByName = new Map<string, Set<string>>();
    for (const { map, name } of mountains) {
        mapsByName.set(name, (mapsByName.get(name) ?? new Set()).add(map));
    }
    return [...mapsByName]
        .filter(([, maps]) => maps.size === 1)
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([name, maps]) => ({
            params: { tag: name },
            props: { href: mountainTagHref({ map: [...maps][0], name }) },
        }));
}
