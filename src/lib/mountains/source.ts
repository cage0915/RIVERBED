import {
    parseMountainArray,
    type Mountain,
} from "./schema.ts";

export function parseMountainMapSource(
    input: unknown,
    sourcePath: string,
    regionIds: ReadonlySet<string>,
): Mountain[] {
    try {
        return parseMountainArray(input, regionIds);
    } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);
        throw new Error(`Invalid Mountain source ${sourcePath}: ${message}`, {
            cause,
        });
    }
}
