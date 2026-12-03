// Where the elevation data (DEM) behind the contour SVGs lives, and how a
// missing piece is reported. The data stays out of git: everything sits under
// .dem/ at the project root, which .gitignore excludes. The contour generator
// only reads it there; the mountain manager downloads what is missing.
// Plain TypeScript without enums or parameter properties, so
// scripts/generate-mountain-contours.mjs can import it under Node directly.

/** Relative to the project root. */
export const DEM_ROOT = ".dem";
export const TAIWAN_DEM_FILE = ".dem/taiwan/dem_20m.tif";
export const JAPAN_TILE_ROOT = ".dem/japan";

/** Ministry of the Interior 20m DTM, whole island (data.gov.tw 35430), about 101 MB. */
export const TAIWAN_DEM_DOWNLOAD_URL =
    "https://www.tgos.tw/MDE/VirtualDir_TC/Product/9981ede9-584a-4470-8c5c-dbe579d4ecb4/" +
    encodeURIComponent("不分幅_全台及澎湖DEM.zip");
/** The raster inside that zip which the generator reads. */
export const TAIWAN_DEM_ZIP_ENTRY = "dem_20m.tif";

/** GSI DEM PNG tiles. A tile id is "z/x/y". */
export const JAPAN_TILE_URL = "https://cyberjapandata.gsi.go.jp/xyz/dem_png/{z}/{x}/{y}.png";
export const JAPAN_TILE_ZOOM = 14;

export const japanTileUrl = (tile: string) => {
    const [z, x, y] = tile.split("/");
    return JAPAN_TILE_URL.replace("{z}", z).replace("{x}", x).replace("{y}", y);
};

/** A cached tile is "<root>/z/x/y.png"; a tile GSI has no data for (open sea)
    is marked by "<root>/z/x/y.png.missing", so it is not requested again. */
export const japanTilePath = (tile: string) => `${JAPAN_TILE_ROOT}/${tile}.png`;
export const japanMissingTileMarkerPath = (tile: string) => `${japanTilePath(tile)}.missing`;

export const isJapanTileId = (value: unknown): value is string =>
    typeof value === "string" && new RegExp(`^${JAPAN_TILE_ZOOM}/\\d{1,6}/\\d{1,6}$`).test(value);

export type DemMissing =
    | { map: "taiwan" }
    | { map: "japan"; tiles: string[] };

/** The generator reports missing data on stderr as this marker followed by JSON. */
const DEM_MISSING_MARKER = "DEM_MISSING ";

export const formatDemMissing = (missing: DemMissing) =>
    `${DEM_MISSING_MARKER}${JSON.stringify(missing)}`;

export const parseDemMissing = (text: string): DemMissing | null => {
    const line = text
        .split("\n")
        .map((entry) => entry.slice(entry.indexOf(DEM_MISSING_MARKER)))
        .find((entry) => entry.startsWith(DEM_MISSING_MARKER));
    if (!line) return null;
    try {
        const value = JSON.parse(line.slice(DEM_MISSING_MARKER.length)) as Record<string, unknown>;
        if (value.map === "taiwan") return { map: "taiwan" };
        if (value.map === "japan" && Array.isArray(value.tiles) && value.tiles.every(isJapanTileId)) {
            return { map: "japan", tiles: value.tiles as string[] };
        }
    } catch {
        // Not a marker this module wrote.
    }
    return null;
};

export const describeDemMissing = (missing: DemMissing) =>
    missing.map === "taiwan"
        ? `The Taiwan elevation data is not downloaded (${TAIWAN_DEM_FILE}).`
        : `${missing.tiles.length} Japan elevation tile${missing.tiles.length === 1 ? " is" : "s are"} not downloaded.`;

export class DemMissingError extends Error {
    readonly missing: DemMissing;

    constructor(missing: DemMissing) {
        super(describeDemMissing(missing));
        this.name = "DemMissingError";
        this.missing = missing;
    }
}
