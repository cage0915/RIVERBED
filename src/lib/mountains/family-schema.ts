import { MOUNTAIN_MAPS, type MountainMapId } from "./maps.ts";
import { parseMountainCoverKey } from "./schema.ts";

export type MountainFamily = {
    id: string;
    map: MountainMapId;
    region: string;
    name: string;
    alternateName?: string;
    description: string;
    /** The family's own cover photo. Members have none; without it the family page shows no cover. */
    coverKey?: string;
};

const FAMILY_FIELDS = [
    "id",
    "map",
    "region",
    "name",
    "alternateName",
    "description",
    "coverKey",
] as const;

function requireRecord(value: unknown): Record<string, unknown> {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        throw new Error("Mountain family must be an object");
    }
    return value as Record<string, unknown>;
}

function canonicalString(
    value: unknown,
    field: string,
    maximumLength: number,
    allowEmpty = false,
): string {
    if (typeof value !== "string" || value !== value.trim()) {
        throw new Error(`${field} must be a canonical string`);
    }
    if ((!allowEmpty && value.length === 0) || value.length > maximumLength) {
        throw new Error(`${field} has an invalid length`);
    }
    return value;
}

export function parseMountainFamily(
    input: unknown,
    regionIds: ReadonlySet<string>,
): MountainFamily {
    const candidate = requireRecord(input);
    const allowed = new Set<string>(FAMILY_FIELDS);
    const unknown = Object.keys(candidate).find((key) => !allowed.has(key));
    if (unknown) throw new Error(`Mountain family has unknown field ${unknown}`);

    const map = canonicalString(candidate.map, "map", 64) as MountainMapId;
    if (!MOUNTAIN_MAPS.includes(map)) throw new Error(`Unknown family map ${map}`);
    const region = canonicalString(candidate.region, "region", 64);
    if (!regionIds.has(region)) throw new Error(`Unknown family region ${region}`);

    return {
        id: canonicalString(candidate.id, "id", 120),
        map,
        region,
        name: canonicalString(candidate.name, "name", 120),
        ...(candidate.alternateName === undefined
            ? {}
            : {
                  alternateName: canonicalString(
                      candidate.alternateName,
                      "alternateName",
                      200,
                  ),
              }),
        description: canonicalString(
            candidate.description,
            "description",
            5000,
            true,
        ),
        ...(candidate.coverKey === undefined
            ? {}
            : { coverKey: parseFamilyCoverKey(candidate.coverKey) }),
    };
}

function parseFamilyCoverKey(value: unknown) {
    const parsed = parseMountainCoverKey(value);
    if (!parsed || parsed.coverKey !== value) {
        throw new Error("coverKey must be a canonical cover key");
    }
    return parsed.coverKey;
}

export function parseMountainFamilies(
    input: unknown,
    regionIds: ReadonlySet<string>,
): MountainFamily[] {
    if (!Array.isArray(input)) throw new Error("Mountain family source must be an array");
    const families = input.map((entry, index) => {
        try {
            return parseMountainFamily(entry, regionIds);
        } catch (cause) {
            const message = cause instanceof Error ? cause.message : String(cause);
            throw new Error(`Mountain family entry ${index}: ${message}`, { cause });
        }
    });
    const ids = new Set<string>();
    const names = new Set<string>();
    for (const family of families) {
        const idKey = `${family.map}\0${family.id}`;
        const nameKey = `${family.map}\0${family.name}`;
        if (ids.has(idKey)) throw new Error(`Duplicate family id ${family.map}/${family.id}`);
        if (names.has(nameKey)) throw new Error(`Duplicate family name ${family.map}/${family.name}`);
        ids.add(idKey);
        names.add(nameKey);
    }
    return families;
}
