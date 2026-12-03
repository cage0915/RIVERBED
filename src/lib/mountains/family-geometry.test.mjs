import assert from "node:assert/strict";
import test from "node:test";

import {
    mountainFamilyCentre,
    mountainFamilyContourBoundary,
    mountainFamilyContourMarkers,
} from "./family-geometry.ts";

const peaks = [
    { name: "西峰", latitude: 36, longitude: 137 },
    { name: "東峰", latitude: 36, longitude: 137.01 },
];

test("family geometry centres all peaks and expands beyond the individual contour", () => {
    assert.deepEqual(mountainFamilyCentre(peaks), {
        latitude: 36,
        longitude: 137.005,
    });
    assert.ok(mountainFamilyContourBoundary(peaks) > 400);
    const markers = mountainFamilyContourMarkers(peaks);
    assert.equal(markers.length, 2);
    assert.ok(markers[0].left < 50);
    assert.ok(markers[1].left > 50);
    assert.equal(markers[0].top, 50);
});
