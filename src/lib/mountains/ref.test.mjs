import assert from "node:assert/strict";
import test from "node:test";

import { mountainTagHref, parseMountainTagPath } from "./ref.ts";

test("same-named mountains in different regions get distinct tag pages", () => {
    const japan = mountainTagHref({ region: "japan", name: "大雪山" });
    const taiwan = mountainTagHref({ region: "taiwan", name: "大雪山" });

    assert.notEqual(japan, taiwan);
    assert.deepEqual(parseMountainTagPath(japan), { region: "japan", name: "大雪山" });
    assert.deepEqual(parseMountainTagPath(taiwan), { region: "taiwan", name: "大雪山" });
});

test("tag page paths round-trip names containing a slash", () => {
    const mountain = { region: "taiwan", name: "A/B" };
    assert.deepEqual(parseMountainTagPath(mountainTagHref(mountain)), mountain);
});

test("paths that are not a region tag page do not parse", () => {
    for (const pathname of ["/yama/tags", "/yama/tags/", "/yama/tags/%E7%8E%89%E5%B1%B1", "/yama/one", "/yama/tags/a/b/c"]) {
        assert.equal(parseMountainTagPath(pathname), null, pathname);
    }
});
