import type { MountainRef, MountainTagRef } from "../mountains/ref.ts";
import type { AlbumCatalog } from "./catalog-core.ts";
import {
    buildAlbumCatalogFromManifests,
    createAlbumSummaryReader,
} from "./catalog-source.ts";
import type { AlbumSummary, JsonModule } from "./catalog-source.ts";
import type { NormalizedAlbum, TaggedPhoto } from "./types.ts";

export type { AlbumSummary } from "./catalog-source.ts";

const manifestModules = import.meta.glob(
    "/src/albums/**/*.json",
    { eager: true },
) as Record<string, JsonModule>;

type CatalogState = {
    catalog: AlbumCatalog;
    readSummaries: () => AlbumSummary[];
};

let catalogStatePromise: Promise<CatalogState> | undefined;

async function loadCatalogState(): Promise<CatalogState> {
    const catalog = buildAlbumCatalogFromManifests(manifestModules);
    return { catalog, readSummaries: createAlbumSummaryReader(catalog) };
}

function getCatalogState(): Promise<CatalogState> {
    catalogStatePromise ??= loadCatalogState();
    return catalogStatePromise;
}

export async function getAlbumCatalog(): Promise<AlbumCatalog> {
    return (await getCatalogState()).catalog;
}

export async function getAlbumSummaries(): Promise<AlbumSummary[]> {
    return (await getCatalogState()).readSummaries();
}

export async function getAlbumBySlug(slug: string): Promise<NormalizedAlbum | null> {
    return (await getAlbumCatalog()).getAlbum(slug);
}

export async function getTaggedPhotos(mountain: MountainRef): Promise<TaggedPhoto[]> {
    return (await getAlbumCatalog()).getTaggedPhotos(mountain);
}

export async function getTaggedPhotosForTags(tags: MountainTagRef[]): Promise<TaggedPhoto[]> {
    return (await getAlbumCatalog()).getTaggedPhotosForTags(tags);
}
