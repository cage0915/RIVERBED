import type { APIRoute } from "astro";

import { generateMountainContourPreview } from "../lib/mountains/contour-files";
import { DemMissingError } from "../lib/mountains/dem";
import {
    isMountainSourceMap,
    readMountainMap,
} from "../lib/mountains/files";
import { json } from "./_http";

export const POST: APIRoute = async ({ request }) => {
    let body: {
        map?: unknown;
        name?: unknown;
        latitude?: unknown;
        longitude?: unknown;
    };
    try {
        body = await request.json();
    } catch {
        return json({ error: "Invalid JSON body" }, 400);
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
