import type { APIRoute } from "astro";

import {
    generateMountainContourPreview,
    generateMountainFamilyContours,
} from "../lib/mountains/contour-files";
import { DemMissingError } from "../lib/mountains/dem";
import {
    isMountainSourceMap,
    readMountainMap,
} from "../lib/mountains/files";
import { json } from "./_http";

const isCoordinate = (latitude: unknown, longitude: unknown) =>
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180;

/** Draws a family's contour from the mountains as the manager has them, unsaved
    ones included: centred on their geometric centre and wide enough for all. */
const previewFamilyContour = async (
    map: Parameters<typeof generateMountainFamilyContours>[0][number]["map"],
    family: { id?: unknown; name?: unknown },
    peaks: unknown,
) => {
    const id = typeof family.id === "string" ? family.id.trim() : "";
    const name = typeof family.name === "string" ? family.name.trim() : "";
    const located = Array.isArray(peaks)
        ? peaks.filter(
              (peak): peak is { name: string; latitude: number; longitude: number } =>
                  typeof peak?.name === "string" &&
                  isCoordinate(peak.latitude, peak.longitude),
          )
        : [];
    if (!id || !name || located.length === 0) {
        return json({ error: "Invalid family or mountains" }, 400);
    }
    const [contour] = await generateMountainFamilyContours([{ map, familyId: id }], {
        families: JSON.stringify([{ id, map, name, region: "", description: "" }]),
        maps: {
            [map]: JSON.stringify(
                located.map((peak) => ({
                    name: peak.name,
                    familyId: id,
                    location: { latitude: peak.latitude, longitude: peak.longitude },
                })),
            ),
        },
    });
    if (!contour) return json({ error: "Unable to draw the family contour" }, 400);
    return new Response(contour.svg, {
        headers: {
            "Content-Type": "image/svg+xml; charset=utf-8",
            "Cache-Control": "no-store",
        },
    });
};

export const POST: APIRoute = async ({ request }) => {
    let body: {
        map?: unknown;
        name?: unknown;
        latitude?: unknown;
        longitude?: unknown;
        family?: { id?: unknown; name?: unknown };
        peaks?: unknown;
    };
    try {
        body = await request.json();
    } catch {
        return json({ error: "Invalid JSON body" }, 400);
    }

    if (body.family && typeof body.family === "object") {
        if (!isMountainSourceMap(body.map)) return json({ error: "Invalid map" }, 400);
        try {
            return await previewFamilyContour(body.map, body.family, body.peaks);
        } catch (error) {
            if (error instanceof DemMissingError) {
                return json({ error: error.message, dem: error.missing }, 409);
            }
            return json(
                { error: error instanceof Error ? error.message : "Unable to draw the family contour" },
                400,
            );
        }
    }

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const latitude = Number(body.latitude);
    const longitude = Number(body.longitude);
    if (
        !name ||
        !isMountainSourceMap(body.map) ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
    ) {
        return json({ error: "Invalid mountain or coordinates" }, 400);
    }

    try {
        const mountains = await readMountainMap(body.map);
        if (!mountains.some((mountain) => mountain.name === name)) {
            return json({ error: "Mountain not found" }, 404);
        }
        const svg = await generateMountainContourPreview(body.map, name, {
            latitude,
            longitude,
        });
        return new Response(svg, {
            headers: {
                "Content-Type": "image/svg+xml; charset=utf-8",
                "Cache-Control": "no-store",
            },
        });
    } catch (error) {
        if (error instanceof DemMissingError) {
            return json({ error: error.message, dem: error.missing }, 409);
        }
        return json(
            { error: error instanceof Error ? error.message : "Unable to generate contour preview" },
            400,
        );
    }
};
// Registered only by the local development server.
