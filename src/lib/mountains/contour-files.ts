import { getMountainContourAssetName } from "./contours";
import type { MountainMapId } from "./catalog";
import { DemMissingError, parseDemMissing, TAIWAN_DEM_FILE } from "./dem";

export const mountainContourFileExists = async (
    map: MountainMapId,
    name: string,
) => {
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    try {
        await fs.access(
            path.resolve(
                process.cwd(),
                "public/contours",
                map,
                `${getMountainContourAssetName(name)}.svg`,
            ),
        );
        return true;
    } catch {
        return false;
    }
};

/** Runs scripts/generate-mountain-contours.mjs offline: it reads elevation
    data only from .dem/ and reports what is missing as a DemMissingError. */
const runContourGenerator = async (generatorArgs: string[]) => {
    const path = await import("node:path");
    const { execFile } = await import("node:child_process");
    const script = path.resolve(
        process.cwd(),
        "scripts/generate-mountain-contours.mjs",
    );
    await new Promise<void>((resolve, reject) => {
        execFile(
            process.execPath,
            [script, "--offline", ...generatorArgs],
            {
                cwd: process.cwd(),
                timeout: 120_000,
                maxBuffer: 2 * 1024 * 1024,
            },
            (error, _stdout, stderr) => {
                if (!error) return resolve();
                const missing = parseDemMissing(stderr);
                if (missing) return reject(new DemMissingError(missing));
                reject(
                    new Error(
                        stderr.trim() ||
                            `Unable to generate contour: ${error.message}`,
                    ),
                );
            },
        );
    });
};

const runMountainContourGenerator = async (
    map: MountainMapId,
    name: string,
    options: {
        outputRoot?: string;
        location?: { latitude: number; longitude: number };
    } = {},
) => {
    const args = ["--map", map, "--mountain", name];
    if (options.outputRoot) args.push("--output", options.outputRoot);
    if (options.location) {
        args.push(
            "--latitude",
            String(options.location.latitude),
            "--longitude",
            String(options.location.longitude),
        );
    }
    await runContourGenerator(args);
};

const runMountainFamilyContourGenerator = async (
    map: MountainMapId,
    familyId: string,
) => runContourGenerator(["--map", map, "--family", familyId]);

export const taiwanDemExists = async () => {
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    return fs.access(path.resolve(process.cwd(), TAIWAN_DEM_FILE)).then(
        () => true,
        () => false,
    );
};

/** Puts a contour drawn by generateMountainContourPreview in place. */
export const writeMountainContour = async (
    map: MountainMapId,
    name: string,
    svg: string,
) => {
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    const directory = path.resolve(process.cwd(), "public/contours", map);
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(
        path.join(directory, `${getMountainContourAssetName(name)}.svg`),
        svg,
    );
};

export const regenerateMountainFamilyContour = async (
    map: MountainMapId,
    familyId: string,
) => runMountainFamilyContourGenerator(map, familyId);

export const generateMountainContourPreview = async (
    map: MountainMapId,
    name: string,
    location: { latitude: number; longitude: number },
) => {
    const fs = await import("node:fs/promises");
    const os = await import("node:os");
    const path = await import("node:path");
    const temporaryRoot = await fs.mkdtemp(
        path.join(os.tmpdir(), "riverbed-contour-preview-"),
    );
    try {
        await runMountainContourGenerator(map, name, {
            outputRoot: temporaryRoot,
            location,
        });
        return await fs.readFile(
            path.join(
                temporaryRoot,
                map,
                `${getMountainContourAssetName(name)}.svg`,
            ),
            "utf8",
        );
    } finally {
        await fs.rm(temporaryRoot, { recursive: true, force: true });
    }
};
