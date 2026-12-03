import assert from "node:assert/strict";
import test from "node:test";

import {
    parseMountain,
    parseMountainArray,
    parseMountainCoverKey,
} from "./schema.ts";

const regions = new Set(["tw-mainland"]);

const valid = (overrides = {}) => ({
    name: "大霸尖山",
    alternateName: "Papak Waqa",
    elevation: 3492,
    description: "測試描述",
    coverKey: "yama/2025-trip/photo.jpg",
    location: {
        latitude: 24.458196,
        longitude: 121.258157,
        region: "tw-mainland",
        initialBounds: {
            west: 120.9,
            south: 24.15,
            east: 121.48,
            north: 24.72,
        },
    },
    ...overrides,
});

test("parses canonical stored Mountains", () => {
    assert.deepEqual(parseMountain(valid(), regions), valid());
    assert.deepEqual(
        parseMountain(
            { name: "山", elevation: null, description: "" },
            regions,
        ),
        { name: "山", elevation: null, description: "" },
    );
});

test("accepts an optional canonical family id", () => {
    const member = (familyId) => {
        const { coverKey: _coverKey, ...mountain } = valid({ familyId });
        return mountain;
    };
    assert.equal(parseMountain(member("tateyama"), regions).familyId, "tateyama");
    assert.throws(() => parseMountain(member(" tateyama "), regions), /familyId/);
});

test("a family member has no cover of its own", () => {
    assert.throws(
        () => parseMountain(valid({ familyId: "tateyama" }), regions),
        /set the cover on its family/,
    );
});

test("rejects unknown root and nested fields", () => {
    assert.throws(
        () => parseMountain(valid({ dataSource: {} }), regions),
        /unknown field.*dataSource/i,
    );
    assert.throws(
        () =>
            parseMountain(
                valid({
                    location: {
                        latitude: 24,
                        longitude: 121,
                        region: "tw-mainland",
                        typo: true,
                    },
                }),
                regions,
            ),
        /location.*unknown field.*typo/i,
    );
    assert.throws(
        () =>
            parseMountain(
                valid({
                    location: {
                        latitude: 24,
                        longitude: 121,
                        region: "tw-mainland",
                        initialBounds: {
                            west: 120,
                            south: 23,
                            east: 122,
                            north: 25,
                            typo: 1,
                        },
                    },
                }),
                regions,
            ),
        /initialBounds.*unknown field.*typo/i,
    );
});

test("stored parsing never coerces form values", () => {
    assert.throws(
        () => parseMountain(valid({ elevation: "3492" }), regions),
        /elevation/i,
    );
    assert.throws(
        () => parseMountain(valid({ name: " 山 " }), regions),
        /name/i,
    );
    assert.throws(
        () => parseMountain(valid({ panorama: true }), regions),
        /panorama/i,
    );
});

test("validates constrained fields", () => {
    assert.throws(
        () => parseMountain(valid({ alternateName: "" }), regions),
        /alternateName/i,
    );
    assert.throws(
        () =>
            parseMountain(valid({ description: "x".repeat(5001) }), regions),
        /description/i,
    );
    assert.throws(
        () => parseMountain(valid({ elevation: 123.5 }), regions),
        /elevation/i,
    );
    assert.throws(
        () => parseMountain(valid({ elevation: 9001 }), regions),
        /elevation/i,
    );
    assert.throws(
        () => parseMountain(valid({ coverKey: "broken" }), regions),
        /coverKey/i,
    );
    assert.throws(
        () =>
            parseMountain(
                valid({
                    location: {
                        latitude: 91,
                        longitude: 121,
                        region: "tw-mainland",
                    },
                }),
                regions,
            ),
        /latitude/i,
    );
    assert.throws(
        () =>
            parseMountain(
                valid({
                    location: {
                        latitude: 24,
                        longitude: 121,
                        region: "missing",
                    },
                }),
                regions,
            ),
        /region/i,
    );
});

test("array errors identify the failing entry", () => {
    assert.throws(
        () =>
            parseMountainArray(
                [
                    { name: "山一", elevation: null, description: "" },
                    { name: "山二", elevation: "bad", description: "" },
                ],
                regions,
            ),
        /Mountain entry 1.*elevation/i,
    );
});

test("parses cover keys without editor ownership", () => {
    assert.deepEqual(parseMountainCoverKey("y/2026-trip/photo.jpg"), {
        coverKey: "y/2026-trip/photo.jpg",
        folder: "y",
        albumId: "2026-trip",
        photoKey: "photo.jpg",
    });
    assert.equal(parseMountainCoverKey("broken"), null);
});
