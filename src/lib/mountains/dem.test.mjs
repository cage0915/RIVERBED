import assert from "node:assert/strict";
import test from "node:test";

import {
    DemMissingError,
    formatDemMissing,
    isJapanTileId,
    japanTileUrl,
    parseDemMissing,
} from "./dem.ts";

test("missing elevation data survives the generator's stderr", () => {
    const japan = { map: "japan", tiles: ["14/14505/6469", "14/14506/6469"] };
    const stderr = `file:///scripts/generate-mountain-contours.mjs:1\nError: ${formatDemMissing(japan)}\n    at main (file:///x.mjs:9:9)`;
    assert.deepEqual(parseDemMissing(stderr), japan);
    assert.deepEqual(parseDemMissing(`Error: ${formatDemMissing({ map: "taiwan" })}`), { map: "taiwan" });
    assert.equal(parseDemMissing("Error: Mountain crop is outside Taiwan DTM bounds"), null);
});

test("only zoom 14 GSI tile ids are accepted for download", () => {
    assert.equal(isJapanTileId("14/14505/6469"), true);
    assert.equal(isJapanTileId("8/1/2"), false);
    assert.equal(isJapanTileId("14/../6469"), false);
    assert.equal(
        parseDemMissing(formatDemMissing({ map: "japan", tiles: ["14/../../etc"] })),
        null,
    );
    assert.equal(
        japanTileUrl("14/14505/6469"),
        "https://cyberjapandata.gsi.go.jp/xyz/dem_png/14/14505/6469.png",
    );
});

test("a DemMissingError names what to download", () => {
    const error = new DemMissingError({ map: "japan", tiles: ["14/1/2"] });
    assert.deepEqual(error.missing, { map: "japan", tiles: ["14/1/2"] });
    assert.match(error.message, /1 Japan elevation tile is not downloaded/);
});
