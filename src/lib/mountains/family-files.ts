import { commitTextFiles, type TextFileProposal } from "../source-transaction.ts";
import { parseMountainFamilies, type MountainFamily } from "./family-schema.ts";

const familyFile = async () => {
    const path = await import("node:path");
    return path.resolve(process.cwd(), "src/mountain-families.json");
};

const readRegionIds = async () => {
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    const input = JSON.parse(
        await fs.readFile(path.resolve(process.cwd(), "src/map-regions.json"), "utf8"),
    ) as { regions?: unknown };
    if (!input.regions || typeof input.regions !== "object" || Array.isArray(input.regions)) {
        throw new Error("Invalid map region source");
    }
    return new Set(Object.keys(input.regions));
};

export async function readMountainFamilies(
    regionIds?: ReadonlySet<string>,
): Promise<MountainFamily[]> {
    const fs = await import("node:fs/promises");
    const file = await familyFile();
    const input = JSON.parse(await fs.readFile(file, "utf8"));
    return parseMountainFamilies(input, regionIds ?? (await readRegionIds()));
}

export async function createMountainFamilyProposal(
    families: MountainFamily[],
    regionIds?: ReadonlySet<string>,
): Promise<TextFileProposal> {
    const file = await familyFile();
    const validated = parseMountainFamilies(
        families,
        regionIds ?? (await readRegionIds()),
    ).sort(
        (left, right) =>
            left.map.localeCompare(right.map) ||
            left.name.localeCompare(right.name, "zh-Hant"),
    );
    return { target: file, contents: `${JSON.stringify(validated, null, 2)}\n` };
}

export async function writeMountainFamilies(
    families: MountainFamily[],
    regionIds?: ReadonlySet<string>,
) {
    await commitTextFiles([
        await createMountainFamilyProposal(families, regionIds),
    ]);
}
