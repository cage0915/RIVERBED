import assert from "node:assert/strict";
import test from "node:test";

import {
    albumPhotoHref,
    assetKeyHasStem,
    linkedPhotoStem,
    photoSharePath,
} from "./photo-links.ts";

const KEY = "yama/2025-da-xiao-bajianshan/KCS00306.jpg";

test("a photo's share page and album location both name it by its stem", () => {
    assert.equal(photoSharePath(KEY), "/s/yama/2025-da-xiao-bajianshan/KCS00306");
    assert.equal(albumPhotoHref(KEY), "/yama/2025-da-xiao-bajianshan#KCS00306");
});

test("the album location round-trips through the page hash", () => {
    const key = "yama/2024-hehuanbei/北峰 日出.jpg";
    const hash = albumPhotoHref(key).split("#")[1];
    const stem = linkedPhotoStem(`#${hash}`);
    assert.ok(assetKeyHasStem(key, stem));
    assert.ok(!assetKeyHasStem(KEY, stem));
});

test("an empty or malformed hash names no photo", () => {
    assert.equal(linkedPhotoStem(""), null);
    assert.equal(linkedPhotoStem("#"), null);
    assert.equal(linkedPhotoStem("#%E0%A4%A"), null);
});
