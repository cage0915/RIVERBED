import type { APIRoute } from "astro";

import { readMountainMap } from "../lib/mountains/files";
import {
    sanitizeMountainViewSettings,
    type MountainViewSettings,
} from "../lib/mountains/view-settings";
import type { MountainMapDefinition } from "../lib/mountains/catalog";
import { json } from "./_http";

const files = async () => {
    const path = await import("node:path");
    return {
        config: path.resolve(process.cwd(), "src/mountain-maps.json"),
        viewSettings: path.resolve(
            process.cwd(),
            "src/mountain-view-settings.json",
        ),
        directory: path.resolve(process.cwd(), "src/mountains"),
    };
};

const readMaps = async () => {
    const fs = await import("node:fs/promises");
    const { config } = await files();
    return JSON.parse(await fs.readFile(config, "utf8")) as
        MountainMapDefinition[];
};

const readViewSettings = async () => {
    const fs = await import("node:fs/promises");
    const { viewSettings } = await files();
    return sanitizeMountainViewSettings(
        JSON.parse(await fs.readFile(viewSettings, "utf8")),
    );
};

const sanitizeMaps = (input: unknown): MountainMapDefinition[] => {
    if (!Array.isArray(input) || input.length === 0) {
        throw new Error("At least one map is required");
    }
    const maps = input.map((candidate) => {
        if (!candidate || typeof candidate !== "object") {
            throw new Error("Invalid map");
        }
        const item = candidate as Record<string, unknown>;
        const id = typeof item.id === "string" ? item.id.trim() : "";
        const label = typeof item.label === "string" ? item.label.trim() : "";
        if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(id)) {
            throw new Error(`Invalid map ID: ${id || "empty"}`);
        }
        if (!label || label.length > 60) {
            throw new Error(`Invalid label for map: ${id}`);
        }
        return { id, label };
    });
    if (new Set(maps.map((map) => map.id)).size !== maps.length) {
        throw new Error("Map IDs must be unique");
    }
    return maps;
};

export const GET: APIRoute = async () => {
    const [maps, settings] = await Promise.all([
        readMaps(),
        readViewSettings(),
    ]);
    return json({ maps, settings });
};

export const PUT: APIRoute = async ({ request }) => {
    let body: { maps?: unknown; settings?: unknown };
    try {
        body = await request.json();
    } catch {
        return json({ error: "Invalid JSON body" }, 400);
    }

    try {
        const nextMaps = sanitizeMaps(body.maps);
        const [currentMaps, currentSettings] = await Promise.all([
            readMaps(),
            readViewSettings(),
        ]);
        const nextSettings: MountainViewSettings =
            body.settings === undefined
                ? currentSettings
                : sanitizeMountainViewSettings(body.settings);
        const currentIds = new Set(currentMaps.map((map) => map.id));
        const nextIds = new Set(nextMaps.map((map) => map.id));
        const removedIds = [...currentIds].filter((id) => !nextIds.has(id));
        const addedIds = [...nextIds].filter((id) => !currentIds.has(id));
        const fs = await import("node:fs/promises");
        const path = await import("node:path");
        const { config, viewSettings, directory } = await files();

        for (const id of removedIds) {
            const mountains = await readMountainMap(id);
            if (mountains.length > 0) {
                return json(
                    { error: `Map "${id}" still contains ${mountains.length} mountains` },
                    409,
                );
            }
        }

        for (const id of addedIds) {
            const file = path.join(directory, `${id}.json`);
            try {
                await fs.writeFile(file, "[]\n", { encoding: "utf8", flag: "wx" });
            } catch (error) {
                if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
            }
        }

        const temporaryFile = `${config}.${process.pid}.tmp`;
        await fs.writeFile(
            temporaryFile,
            `${JSON.stringify(nextMaps, null, 2)}\n`,
            "utf8",
        );
        const temporarySettingsFile = `${viewSettings}.${process.pid}.tmp`;
        await fs.writeFile(
            temporarySettingsFile,
            `${JSON.stringify(nextSettings, null, 2)}\n`,
            "utf8",
        );
        await fs.rename(temporaryFile, config);
        await fs.rename(temporarySettingsFile, viewSettings);

        for (const id of removedIds) {
            await fs.unlink(path.join(directory, `${id}.json`));
        }

        return json({
            success: true,
            maps: nextMaps,
            settings: nextSettings,
        });
    } catch (error) {
        return json(
            { error: error instanceof Error ? error.message : "Unable to save maps" },
            400,
        );
    }
};
// Registered only by the local development server.
