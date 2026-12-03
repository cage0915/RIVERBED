import assert from "node:assert/strict";
import test from "node:test";

import { parseMountainFamilies } from "./family-schema.ts";

const regions = new Set(["jp-northern-alps"]);

test("parses canonical Mountain families", () => {
    const input = [{
        id: "tateyama",
        map: "japan",
        region: "jp-northern-alps",
        name: "立山",
        alternateName: "たてやま",
        description: "三座山的合稱",
    }];
    assert.deepEqual(parseMountainFamilies(input, regions), input);
});

test("rejects duplicate family identities, names, and unknown regions", () => {
    const family = {
        id: "tateyama",
        map: "japan",
        region: "jp-northern-alps",
        name: "立山",
        description: "",
    };
    assert.throws(() => parseMountainFamilies([family, family], regions), /Duplicate family id/);
    assert.throws(() => parseMountainFamilies([
        family,
        { ...family, id: "other" },
    ], regions), /Duplicate family name/);
    assert.throws(() => parseMountainFamilies([
        { ...family, region: "missing" },
    ], regions), /Unknown family region/);
});

test("a family may carry its own canonical cover", () => {
    const family = {
        id: "tateyama",
        map: "japan",
        region: "jp-northern-alps",
        name: "立山",
        description: "",
    };
    const covered = { ...family, coverKey: "yama/2026-trip/KCS0001.jpg" };
    assert.deepEqual(parseMountainFamilies([covered], regions), [covered]);
    assert.throws(
        () => parseMountainFamilies([{ ...family, coverKey: "not a key" }], regions),
        /coverKey/,
    );
});
