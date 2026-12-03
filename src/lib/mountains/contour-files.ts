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
    options: { dataRoot: string; outputRoot: string },
) =>
    runContourGenerator([
        "--map", map,
        "--family", familyId,
        "--data-root", options.dataRoot,
        "--output", options.outputRoot,
    ]);

export const taiwanDemExists = async () => {
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    return fs.access(path.resolve(process.cwd(), TAIWAN_DEM_FILE)).then(
        () => true,
        () => false,
    );
};

/** Puts a drawn contour in place under public/contours/<map>/. */
export const writeContourFile = async (
    map: MountainMapId,
    fileName: string,
    svg: string,
) => {
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    const directory = path.resolve(process.cwd(), "public/contours", map);
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(path.join(directory, fileName), svg);
};

/** Puts a contour drawn by generateMountainContourPreview in place. */
export const writeMountainContour = (
    map: MountainMapId,
    name: string,
    svg: string,
) => writeContourFile(map, `${getMountainContourAssetName(name)}.svg`, svg);

/** Draws family contours from proposed source files in a temporary folder.
    Run before writing anything: a failure, such as elevation data not
    downloaded yet, then leaves the source files untouched. `sources` holds the
    proposed mountain-families.json and the mountains/<map>.json of every map
    in `jobs`. */
export const generateMountainFamilyContours = async (
    jobs: Array<{ map: MountainMapId; familyId: string }>,
    sources: {
        families: string;
        maps: Partial<Record<MountainMapId, string>>;
    },
) => {
    if (jobs.length === 0) return [];
    const fs = await import("node:fs/promises");
    const os = await import("node:os");
    const path = await import("node:path");
    const root = await fs.mkdtemp(
        path.join(os.tmpdir(), "riverbed-family-contours-"),
    );
    try {
        const dataRoot = path.join(root, "data");
        const outputRoot = path.join(root, "contours");
        await fs.mkdir(path.join(dataRoot, "mountains"), { recursive: true });
        await fs.writeFile(
            path.join(dataRoot, "mountain-families.json"),
            sources.families,
        );
        for (const [map, contents] of Object.entries(sources.maps)) {
            if (contents === undefined) continue;
            await fs.writeFile(
                path.join(dataRoot, "mountains", `${map}.json`),
                contents,
            );
        }
        for (const job of jobs) {
            await runMountainFamilyContourGenerator(job.map, job.familyId, {
                dataRoot,
                outputRoot,
            });
        }
        const contours: Array<{ map: MountainMapId; fileName: string; svg: string }> = [];
        for (const map of new Set(jobs.map((job) => job.map))) {
            const directory = path.join(outputRoot, map);
            const files = await fs.readdir(directory).catch(() => [] as string[]);
            for (const fileName of files.filter((file) => file.endsWith(".svg"))) {
                contours.push({
                    map,
                    fileName,
                    svg: await fs.readFile(path.join(directory, fileName), "utf8"),
                });
            }
        }
        return contours;
    } finally {
        await fs.rm(root, { recursive: true, force: true });
    }
};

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
