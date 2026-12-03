import assert from "node:assert/strict";
import test from "node:test";

import {
    isSameMountainTag,
    mountainTagHref,
    parseMountainTagPath,
} from "./ref.ts";

test("same-named mountains in different maps get distinct tag pages", () => {
    const japan = mountainTagHref({ map: "japan", name: "大雪山" });
    const taiwan = mountainTagHref({ map: "taiwan", name: "大雪山" });

    assert.notEqual(japan, taiwan);
    assert.deepEqual(parseMountainTagPath(japan), { map: "japan", name: "大雪山" });
    assert.deepEqual(parseMountainTagPath(taiwan), { map: "taiwan", name: "大雪山" });
});

test("tag page paths round-trip names containing a slash", () => {
    const mountain = { map: "taiwan", name: "A/B" };
    assert.deepEqual(parseMountainTagPath(mountainTagHref(mountain)), mountain);
});

test("paths that are not a map tag page do not parse", () => {
    for (const pathname of ["/yama/tags", "/yama/tags/", "/yama/tags/%E7%8E%89%E5%B1%B1", "/yama/one", "/yama/tags/a/b/c"]) {
        assert.equal(parseMountainTagPath(pathname), null, pathname);
    }
});

test("family and Mountain tag identities cannot collide", () => {
    assert.equal(isSameMountainTag(
        { map: "japan", name: "立山" },
        { kind: "family", map: "japan", familyId: "立山" },
    ), false);
    assert.equal(isSameMountainTag(
        { kind: "family", map: "japan", familyId: "tateyama" },
        { kind: "family", map: "japan", familyId: "tateyama" },
    ), true);
});
