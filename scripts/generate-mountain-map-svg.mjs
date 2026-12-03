import fs from "node:fs";
import path from "node:path";
import { feature } from "topojson-client";
import { topology } from "topojson-server";
import { presimplify, simplify } from "topojson-simplify";

const WORLD_SIZE = 10_000;
const MAX_LATITUDE = 85.05112878;
// Visvalingam threshold in squared world units: a vertex survives only if
// removing it would erase a triangle at least this large. Simplification runs
// on shared TopoJSON arcs, so neighbouring counties/prefectures keep identical
// borders instead of each ring being simplified on its own.
const MIN_TRIANGLE_AREA = 0.03;

const [inputPath, outputPath, title = "Administrative boundaries"] = process.argv.slice(2);

if (!inputPath || !outputPath) {
    console.error(
        "Usage: node scripts/generate-mountain-map-svg.mjs <input.geojson> <output.svg> [title]",
    );
    process.exit(1);
}

const geoJson = JSON.parse(fs.readFileSync(inputPath, "utf8"));
if (geoJson.type !== "FeatureCollection" || !Array.isArray(geoJson.features)) {
    throw new Error("Expected a GeoJSON FeatureCollection");
}

const projectedExtent = {
    minX: Number.POSITIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
};

function project([longitude, latitude]) {
    const clampedLatitude = Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, latitude));
    const latitudeRadians = (clampedLatitude * Math.PI) / 180;
    const point = [
        ((longitude + 180) / 360) * WORLD_SIZE,
        ((1 -
            Math.log(Math.tan(latitudeRadians) + 1 / Math.cos(latitudeRadians)) /
                Math.PI) /
            2) *
            WORLD_SIZE,
    ];
    projectedExtent.minX = Math.min(projectedExtent.minX, point[0]);
    projectedExtent.minY = Math.min(projectedExtent.minY, point[1]);
    projectedExtent.maxX = Math.max(projectedExtent.maxX, point[0]);
    projectedExtent.maxY = Math.max(projectedExtent.maxY, point[1]);
    return point;
}

function formatNumber(value) {
    return Number(value.toFixed(2));
}

function ringToPath(ring) {
    const openRing =
        ring.length > 1 &&
        ring[0][0] === ring.at(-1)[0] &&
        ring[0][1] === ring.at(-1)[1]
            ? ring.slice(0, -1)
            : ring;
    if (openRing.length < 3) return "";

    const [first, ...rest] = openRing;
    return `M${formatNumber(first[0])} ${formatNumber(first[1])}${rest
        .map((point) => `L${formatNumber(point[0])} ${formatNumber(point[1])}`)
        .join("")}Z`;
}

function geometryToPath(geometry) {
    if (geometry.type === "Polygon") {
        return geometry.coordinates.map(ringToPath).join("");
    }
    if (geometry.type === "MultiPolygon") {
        return geometry.coordinates
            .flatMap((polygon) => polygon.map(ringToPath))
            .join("");
    }
    throw new Error(`Unsupported geometry type: ${geometry.type}`);
}

function projectGeometry(geometry) {
    if (geometry.type === "Polygon") {
        return { ...geometry, coordinates: geometry.coordinates.map((ring) => ring.map(project)) };
    }
    if (geometry.type === "MultiPolygon") {
        return {
            ...geometry,
            coordinates: geometry.coordinates.map((polygon) =>
                polygon.map((ring) => ring.map(project)),
            ),
        };
    }
    throw new Error(`Unsupported geometry type: ${geometry.type}`);
}

function escapeAttribute(value) {
    return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll('"', "&quot;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;");
}

const projected = {
    type: "FeatureCollection",
    features: geoJson.features.map((sourceFeature) => {
        const id = sourceFeature.properties?.shapeISO;
        if (!id || !sourceFeature.geometry) {
            throw new Error("Every feature must have shapeISO and geometry");
        }
        return {
            type: "Feature",
            properties: { id, name: sourceFeature.properties.shapeName ?? id },
            geometry: projectGeometry(sourceFeature.geometry),
        };
    }),
};

const simplifiedTopology = simplify(
    presimplify(topology({ regions: projected })),
    MIN_TRIANGLE_AREA,
);

const paths = feature(simplifiedTopology, simplifiedTopology.objects.regions)
    .features.map(
        ({ properties: { id, name }, geometry }) =>
            `  <path id="${escapeAttribute(id)}" data-name="${escapeAttribute(name)}" fill-rule="evenodd" vector-effect="non-scaling-stroke" d="${geometryToPath(geometry)}"/>`,
    )
    .join("\n");

const extentWidth = projectedExtent.maxX - projectedExtent.minX;
const extentHeight = projectedExtent.maxY - projectedExtent.minY;
const previewPadding = Math.max(extentWidth, extentHeight) * 0.02;
const previewViewBox = [
    projectedExtent.minX - previewPadding,
    projectedExtent.minY - previewPadding,
    extentWidth + previewPadding * 2,
    extentHeight + previewPadding * 2,
]
    .map(formatNumber)
    .join(" ");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${previewViewBox}">
  <title>${escapeAttribute(title)}</title>
  <g id="map">
${paths}
  </g>
</svg>
`;

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, svg);
console.log(`Generated ${outputPath} with ${geoJson.features.length} features`);
