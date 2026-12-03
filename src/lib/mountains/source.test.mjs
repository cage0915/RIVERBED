import assert from "node:assert/strict";
import test from "node:test";

import { parseMountainMapSource } from "./source.ts";

const regions = new Set(["tw-mainland"]);

test("parses a valid Mountain map source", () => {
    assert.deepEqual(
        parseMountainMapSource(
            [{ name: "山", elevation: null, description: "" }],
            "/src/mountains/taiwan.json",
            regions,
        ),
        [{ name: "山", elevation: null, description: "" }],
    );
});

test("source errors identify path and array index", () => {
    assert.throws(
        () =>
            parseMountainMapSource(
                [
                    { name: "山一", elevation: null, description: "" },
                    { name: "山二", elevation: "bad", description: "" },
                ],
                "/src/mountains/taiwan.json",
                regions,
            ),
        /Invalid Mountain source \/src\/mountains\/taiwan\.json.*Mountain entry 1.*elevation/is,
    );
});
