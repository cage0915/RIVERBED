// Registered only by the local development server.
// Downloads the elevation data the contour generator reads into .dem/
// (see src/lib/mountains/dem.ts). POST starts a download in the background;
// the mountain manager polls GET for its progress.
import type { APIRoute } from "astro";

import {
    DEM_ROOT,
    JAPAN_TILE_ROOT,
    TAIWAN_DEM_DOWNLOAD_URL,
    TAIWAN_DEM_FILE,
    TAIWAN_DEM_ZIP_ENTRY,
    isJapanTileId,
    japanTileUrl,
} from "../lib/mountains/dem";
import { json } from "./_http";

type DemMap = "taiwan" | "japan";

type DemDownload = {
    map: DemMap;
    state: "downloading" | "extracting" | "done" | "error";
    /** Taiwan: bytes of the zip. Japan: tiles. */
    done: number;
    total: number | null;
    error?: string;
};

/** The largest tile list one request may ask for; a contour needs a handful. */
const MAX_JAPAN_TILES = 400;
const TILE_CONCURRENCY = 6;

// Kept on globalThis so a download survives the dev server reloading this module.
const downloads: Map<DemMap, DemDownload> =
    ((globalThis as { __riverbedDemDownloads?: Map<DemMap, DemDownload> })
        .__riverbedDemDownloads ??= new Map());

const isDemMap = (value: unknown): value is DemMap =>
    value === "taiwan" || value === "japan";

const downloadTaiwan = async (download: DemDownload) => {
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    const { execFile } = await import("node:child_process");
    const directory = path.resolve(process.cwd(), DEM_ROOT, "taiwan");
    const zipPath = path.join(directory, "download.zip.part");
    await fs.mkdir(directory, { recursive: true });
    try {
        const response = await fetch(TAIWAN_DEM_DOWNLOAD_URL);
        if (!response.ok || !response.body) {
            throw new Error(`Taiwan DEM download failed: HTTP ${response.status}`);
        }
        download.total = Number(response.headers.get("content-length")) || null;
        const file = await fs.open(zipPath, "w");
        try {
            for await (const chunk of response.body) {
                await file.write(chunk);
                download.done += chunk.byteLength;
            }
        } finally {
            await file.close();
        }

        download.state = "extracting";
        await new Promise<void>((resolve, reject) => {
            execFile(
                "unzip",
                ["-j", "-o", zipPath, `*${TAIWAN_DEM_ZIP_ENTRY}`, "-d", directory],
                { timeout: 300_000 },
                (error, _stdout, stderr) => {
                    if (!error) return resolve();
                    reject(new Error(
                        (error as NodeJS.ErrnoException).code === "ENOENT"
                            ? "Extracting the Taiwan DEM needs the unzip command"
                            : stderr.trim() || error.message,
                    ));
                },
            );
        });
        await fs.access(path.resolve(process.cwd(), TAIWAN_DEM_FILE)).catch(() => {
            throw new Error(`The downloaded zip has no ${TAIWAN_DEM_ZIP_ENTRY}`);
        });
    } finally {
        await fs.rm(zipPath, { force: true });
    }
};

const downloadJapanTiles = async (download: DemDownload, tiles: string[]) => {
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    const root = path.resolve(process.cwd(), JAPAN_TILE_ROOT);
    download.total = tiles.length;
    const queue = [...tiles];
    const worker = async () => {
        for (let tile = queue.shift(); tile; tile = queue.shift()) {
            const tilePath = path.join(root, `${tile}.png`);
            const response = await fetch(japanTileUrl(tile));
            await fs.mkdir(path.dirname(tilePath), { recursive: true });
            if (response.status === 404) {
                // GSI has no data here (open sea): remember that instead.
                await fs.writeFile(`${tilePath}.missing`, "");
            } else if (response.ok) {
                await fs.writeFile(tilePath, Buffer.from(await response.arrayBuffer()));
            } else {
                throw new Error(`Japan DEM tile ${tile}: HTTP ${response.status}`);
            }
            download.done += 1;
        }
    };
    await Promise.all(Array.from({ length: TILE_CONCURRENCY }, worker));
};

export const GET: APIRoute = async ({ url }) => {
    const map = url.searchParams.get("map");
    if (!isDemMap(map)) return json({ error: "Unknown map" }, 400);
    return json({ download: downloads.get(map) ?? null });
};

export const POST: APIRoute = async ({ request }) => {
    let body: { map?: unknown; tiles?: unknown };
    try {
        body = await request.json();
    } catch {
        return json({ error: "Invalid JSON body" }, 400);
    }
    const { map, tiles } = body;
    if (!isDemMap(map)) return json({ error: "Unknown map" }, 400);
    if (
        map === "japan" &&
        !(Array.isArray(tiles) && tiles.length > 0 && tiles.length <= MAX_JAPAN_TILES &&
            tiles.every(isJapanTileId))
    ) {
        return json({ error: "Invalid Japan DEM tiles" }, 400);
    }

    const running = downloads.get(map);
    if (running && (running.state === "downloading" || running.state === "extracting")) {
        return json({ download: running }, 202);
    }

    const download: DemDownload = { map, state: "downloading", done: 0, total: null };
    downloads.set(map, download);
    const job = map === "taiwan"
        ? downloadTaiwan(download)
        : downloadJapanTiles(download, [...new Set(tiles as string[])]);
    job.then(
        () => {
            download.state = "done";
        },
        (error: unknown) => {
            download.state = "error";
            download.error = error instanceof Error ? error.message : "DEM download failed";
        },
    );
    return json({ download }, 202);
};
