import assert from "node:assert/strict";
import test from "node:test";

import { getMountainRegionReferences } from "./region-lifecycle.ts";

test("finds Mountains that prevent a referenced region from being deleted", () => {
    const mountains = [
        {
            name: "山一",
            elevation: 1000,
            description: "",
            map: "taiwan",
            location: { latitude: 24, longitude: 121, region: "tw-mainland" },
        },
        {
            name: "山二",
            elevation: null,
            description: "",
            map: "taiwan",
        },
        {
            name: "山三",
            elevation: 2000,
            description: "",
            map: "japan",
            location: { latitude: 36, longitude: 138, region: "jp-honshu" },
        },
    ];

    assert.deepEqual(
        getMountainRegionReferences(mountains, "tw-mainland"),
        ["山一"],
    );
    assert.deepEqual(getMountainRegionReferences(mountains, "unused"), []);
});
