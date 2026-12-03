import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { contours } from "d3-contour";
import { fromFile as openGeoTiff } from "geotiff";
import polygonClipping from "polygon-clipping";
import sharp from "sharp";
import { feature } from "topojson-client";
import { topology } from "topojson-server";
import { presimplify, simplify } from "topojson-simplify";

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WORLD_SIZE = 10_000;
// Each layer covers the land at or above its level, so stacking them in order
// paints elevation bands without gaps between neighbouring bands.
const LEVELS = [100, 500, 1000, 2000, 3000];
// Visvalingam threshold as a multiple of the squared grid cell, so every
// map is simplified to the same relative detail (0.03 at Taiwan's cell).
const SIMPLIFICATION_PER_SQUARED_CELL = 12;

// Each map's grid cell is in world units, sized so its grid stays a few
// thousand cells across: about 190 m in Taiwan and 490 m in Japan.
const MAPS = {
    taiwan: {
        cellSize: 0.05,
        createSampler: ({ dtm }) => createTaiwanSampler(dtm),
    },
    japan: {
        cellSize: 0.15,
        createSampler: ({ cache }) => createJapanSampler(cache),
    },
};

const args = process.argv.slice(2);
const option = (name) => {
    const index = args.indexOf(name);
    return index === -1 ? undefined : args[index + 1];
};
const mapName = args[0];
const map = MAPS[mapName];

if (!map) {
    console.error(
        "Usage: node scripts/generate-mountain-relief-svg.mjs <taiwan|japan> [--dtm <moi-dtm-dir>] [--cache <gsi-tile-cache-dir>]",
    );
    process.exit(1);
}

const outlinePath = path.join(PROJECT_ROOT, "public/maps", `${mapName}-outline.svg`);
const outputPath = path.join(PROJECT_ROOT, "public/maps", `${mapName}-relief.svg`);

// Taiwan: MOI 20m DTM (data.gov.tw dataset 35430) in TWD97 TM2, central
// meridian 121°. The main island and Penghu come as separate rasters; Kinmen
// and Matsu are not covered and keep the base land colour.
async function createTaiwanSampler(directory) {
    if (!directory) {
        throw new Error("Taiwan needs --dtm <directory holding dem_20m.tif and phDEM_20m_121.tif>");
    }
    const spacingMetres = 20;
    const rasters = await Promise.all(
        ["dem_20m.tif", "phDEM_20m_121.tif"].map(async (file) => {
            const image = await (await openGeoTiff(path.join(directory, file))).getImage();
            const [samples] = await image.readRasters();
            // The .tfw world file gives the centre of the top-left sample.
            const worldFile = fs
                .readFileSync(path.join(directory, file.replace(/\.tif$/, ".tfw")), "utf8")
                .trim()
                .split(/\s+/)
                .map(Number);
            return {
                samples,
                width: image.getWidth(),
                height: image.getHeight(),
                easting: worldFile[4],
                northing: worldFile[5],
            };
        }),
    );

    return (longitude, latitude) => {
        const { easting, northing } = wgs84ToTwd97(latitude, longitude);
        for (const raster of rasters) {
            const value = bilinear(
                (easting - raster.easting) / spacingMetres,
                (raster.northing - northing) / spacingMetres,
                raster.width,
                raster.height,
                (column, row) => {
                    const sample = raster.samples[row * raster.width + column];
                    return sample > -1_000 ? sample : 0;
                },
            );
            if (value !== undefined) return value;
        }
        return 0;
    };
}

// WGS84 and TWD97 use practically identical ellipsoids at this display scale.
function wgs84ToTwd97(latitude, longitude) {
    const a = 6_378_137;
    const flattening = 1 / 298.257222101;
    const e2 = 2 * flattening - flattening * flattening;
    const ep2 = e2 / (1 - e2);
    const phi = (latitude * Math.PI) / 180;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    const tanPhi = Math.tan(phi);
    const n = a / Math.sqrt(1 - e2 * sinPhi ** 2);
    const t = tanPhi ** 2;
    const c = ep2 * cosPhi ** 2;
    const A = ((longitude - 121) * Math.PI * cosPhi) / 180;
    const meridionalArc =
        a *
        ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * phi -
            ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * phi) +
            ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * phi) -
            ((35 * e2 ** 3) / 3072) * Math.sin(6 * phi));
    const scale = 0.9999;
    return {
        easting:
            250_000 +
            scale *
                n *
                (A + ((1 - t + c) * A ** 3) / 6 +
                    ((5 - 18 * t + t ** 2 + 72 * c - 58 * ep2) * A ** 5) / 120),
        northing:
            scale *
            (meridionalArc +
                n *
                    tanPhi *
                    (A ** 2 / 2 +
                        ((5 - t + 9 * c + 4 * c ** 2) * A ** 4) / 24 +
                        ((61 - 58 * t + t ** 2 + 600 * c - 330 * ep2) * A ** 6) / 720)),
    };
}

// Japan: GSI DEM PNG tiles, the source of the Japan contour assets, at zoom 8
// where one tile pixel is about the size of Japan's grid cell. Tiles are Web
// Mercator, so world units map straight to tile pixels. Missing tiles are sea.
// Shares .dem/japan with the contour generator (see src/lib/mountains/dem.ts).
async function createJapanSampler(cacheDirectory = path.join(PROJECT_ROOT, ".dem/japan")) {
    const zoom = 8;
    const tileSize = 256;
    const pixelsPerWorldUnit = (tileSize * 2 ** zoom) / WORLD_SIZE;
    const [left, top] = [originX, originY].map((value) =>
        Math.floor((value * pixelsPerWorldUnit) / tileSize),
    );
    const [right, bottom] = [originX + width, originY + height].map((value) =>
        Math.floor((value * pixelsPerWorldUnit) / tileSize),
    );

    const tiles = new Map();
    const queue = [];
    for (let x = left; x <= right; x += 1) {
        for (let y = top; y <= bottom; y += 1) queue.push([x, y]);
    }
    // A few requests at a time keeps the load on the GSI server modest.
    await Promise.all(
        Array.from({ length: 4 }, async () => {
            for (let next = queue.shift(); next; next = queue.shift()) {
                const [x, y] = next;
                const pixels = await loadGsiTile(cacheDirectory, zoom, x, y);
                if (pixels) tiles.set(`${x}/${y}`, pixels);
            }
        }),
    );

    // GSI encodes elevation as 0.01 m steps in 24-bit RGB; 2^23 marks no data.
    const sampleAt = (column, row) => {
        const pixels = tiles.get(`${Math.floor(column / tileSize)}/${Math.floor(row / tileSize)}`);
        if (!pixels) return 0;
        const offset = ((row % tileSize) * tileSize + (column % tileSize)) * 3;
        const encoded = (pixels[offset] << 16) | (pixels[offset + 1] << 8) | pixels[offset + 2];
        if (encoded === 2 ** 23) return 0;
        return Math.max(0, (encoded < 2 ** 23 ? encoded : encoded - 2 ** 24) * 0.01);
    };
    const worldPixels = tileSize * 2 ** zoom;

    return (longitude, latitude) => {
        const latitudeRadians = (latitude * Math.PI) / 180;
        // Tile pixels are areas; their centres sit half a pixel in.
        const x = ((longitude + 180) / 360) * worldPixels - 0.5;
        const y = ((1 - Math.asinh(Math.tan(latitudeRadians)) / Math.PI) / 2) * worldPixels - 0.5;
        return bilinear(x, y, worldPixels, worldPixels, sampleAt) ?? 0;
    };
}

async function loadGsiTile(cacheDirectory, zoom, x, y) {
    const cachePath = path.join(cacheDirectory, String(zoom), String(x), `${y}.png`);
    const missingPath = `${cachePath}.missing`;
    if (fs.existsSync(missingPath)) return null;
    let data;
    if (fs.existsSync(cachePath)) {
        data = fs.readFileSync(cachePath);
    } else {
        const response = await fetch(`https://cyberjapandata.gsi.go.jp/xyz/dem_png/${zoom}/${x}/${y}.png`);
        fs.mkdirSync(path.dirname(cachePath), { recursive: true });
        if (response.status === 404) {
            fs.writeFileSync(missingPath, "");
            return null;
        }
        if (!response.ok) throw new Error(`GSI tile ${zoom}/${x}/${y}: HTTP ${response.status}`);
        data = Buffer.from(await response.arrayBuffer());
        fs.writeFileSync(cachePath, data);
    }
    const { data: pixels } = await sharp(data).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return pixels;
}

// Bilinear interpolation at fractional sample (x, y); undefined outside the grid.
function bilinear(x, y, columns, rows, sampleAt) {
    const left = Math.floor(x);
    const top = Math.floor(y);
    if (left < 0 || top < 0 || left + 1 >= columns || top + 1 >= rows) return undefined;
    const fx = x - left;
    const fy = y - top;
    return (
        (sampleAt(left, top) * (1 - fx) + sampleAt(left + 1, top) * fx) * (1 - fy) +
        (sampleAt(left, top + 1) * (1 - fx) + sampleAt(left + 1, top + 1) * fx) * fy
    );
}

const outline = fs.readFileSync(outlinePath, "utf8");
const [originX, originY, width, height] = outline
    .match(/viewBox="([^"]+)"/)[1]
    .split(" ")
    .map(Number);

// Clip to the land exactly as the outline map draws it, so tint never spills
// past the coastline at any zoom.
const land = [...outline.matchAll(/ d="([^"]+)"/g)].flatMap(([, d]) =>
    d
        .split("Z")
        .filter(Boolean)
        .map((ring) => {
            const points = ring
                .slice(1)
                .split("L")
                .map((point) => point.split(" ").map(Number));
            return [[...points, points[0]]];
        }),
);
const landArea = polygonClipping.union(...land.map((polygon) => [polygon]));

const elevation = await map.createSampler({ dtm: option("--dtm"), cache: option("--cache") });

const cellSize = map.cellSize;
const columns = Math.ceil(width / cellSize);
const rows = Math.ceil(height / cellSize);
const grid = new Float32Array(columns * rows);
for (let row = 0; row < rows; row += 1) {
    const y = originY + (row + 0.5) * cellSize;
    const latitude =
        (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / WORLD_SIZE))) * 180) / Math.PI;
    for (let column = 0; column < columns; column += 1) {
        const longitude = ((originX + (column + 0.5) * cellSize) / WORLD_SIZE) * 360 - 180;
        grid[row * columns + column] = elevation(longitude, latitude);
    }
}

const layers = contours()
    .size([columns, rows])
    .thresholds(LEVELS)(grid)
    .map((layer) => ({
        type: "Feature",
        properties: { level: layer.value },
        geometry: {
            type: "MultiPolygon",
            coordinates: layer.coordinates.map((polygon) =>
                polygon.map((ring) =>
                    ring.map(([x, y]) => [originX + x * cellSize, originY + y * cellSize]),
                ),
            ),
        },
    }));

const simplifiedTopology = simplify(
    presimplify(topology({ layers: { type: "FeatureCollection", features: layers } })),
    SIMPLIFICATION_PER_SQUARED_CELL * cellSize ** 2,
);

function formatNumber(value) {
    return Number(value.toFixed(2));
}

function ringToPath(ring) {
    const points = ring.slice(0, -1);
    if (points.length < 3) return "";
    return `M${points
        .map(([x, y]) => `${formatNumber(x)} ${formatNumber(y)}`)
        .join("L")}Z`;
}

const paths = feature(simplifiedTopology, simplifiedTopology.objects.layers)
    .features.map(({ properties: { level }, geometry }) => {
        const polygons =
            geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
        const clipped = polygonClipping.intersection(
            polygons.filter((polygon) => polygon[0]?.length >= 4),
            landArea,
        );
        const d = clipped.flatMap((polygon) => polygon.map(ringToPath)).join("");
        return `  <path id="relief-${level}" data-elevation="${level}" fill-rule="evenodd" d="${d}"/>`;
    })
    .join("\n");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${originX} ${originY} ${width} ${height}">
  <title>Elevation bands</title>
  <g id="relief">
${paths}
  </g>
</svg>
`;

fs.writeFileSync(outputPath, svg);
console.log(`Generated ${path.relative(PROJECT_ROOT, outputPath)} with ${LEVELS.length} levels`);
