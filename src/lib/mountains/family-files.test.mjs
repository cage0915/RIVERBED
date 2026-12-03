import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { readMountainFamilies, writeMountainFamilies } from "./family-files.ts";

test("family files validate and write canonical JSON", async (t) => {
    const root = await mkdtemp(path.join(os.tmpdir(), "mountain-families-"));
    const previous = process.cwd();
    await mkdir(path.join(root, "src"), { recursive: true });
    await writeFile(
        path.join(root, "src/map-regions.json"),
        JSON.stringify({ regions: { "jp-northern-alps": {} } }),
    );
    await writeFile(path.join(root, "src/mountain-families.json"), "[]\n");
    process.chdir(root);
    t.after(async () => {
        process.chdir(previous);
        await rm(root, { recursive: true, force: true });
    });

    const family = {
        id: "tateyama",
        map: "japan",
        region: "jp-northern-alps",
        name: "立山",
        description: "",
    };
    await writeMountainFamilies([family]);
    assert.deepEqual(await readMountainFamilies(), [family]);
    assert.deepEqual(JSON.parse(await readFile(
        path.join(root, "src/mountain-families.json"),
        "utf8",
    )), [family]);
});
