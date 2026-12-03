import assert from "node:assert/strict";
import test from "node:test";

import { normalizeAssetKey, validateAlbumSlug, validateLocalPhotoFilename } from "./keys.ts";
import { parseAlbumManifest } from "./manifest-schema.ts";

function validManifest(overrides = {}) {
    return {
        schemaVersion: 2,
        title: "A morning walk",
        info: "Along the river",
        publishedAt: "2026-07-22",
        order: 3,
        gap: "1rem",
        cover: {
            photo: { kind: "local", filename: "cover.jpg" },
            zoom: 1.5,
            offset: { x: 25, y: 75 },
        },
        blocks: [
            { type: "Text", size: "title", text: "Dawn" },
            { type: "Row", caption: "Pair", photos: ["cover.jpg", { column: ["a.jpg", "b.jpg"] }] },
            { type: "PhotoCarousel", initialSlide: 1, photos: ["c.jpg", "d.jpg"] },
            { type: "PhotoPanorama", panoramaSlices: 3, photos: ["second.webp"] },
        ],
        photos: [
            {
                filename: "cover.jpg",
                caption: "First light",
                tags: [{ name: "ridge", map: "taiwan", x: 10, y: 90 }],
            },
            { filename: "second.webp" },
        ],
        ...overrides,
    };
}

test("parses a valid local cover and defaults omitted photo tags", () => {
    const input = validManifest();
    const manifest = parseAlbumManifest(input, "taiwan/morning-walk");

    assert.equal(manifest.cover.photo.kind, "local");
    assert.deepEqual(manifest.photos[1].tags, []);
    assert.notEqual(manifest.photos[1], input.photos[1]);
});

test("parses family photo tags without changing legacy Mountain tags", () => {
    const input = validManifest();
    input.photos[0].tags.push({
        kind: "family",
        familyId: "tateyama",
        map: "japan",
        x: 40,
        y: 50,
    });
    assert.deepEqual(
        parseAlbumManifest(input, "taiwan/morning-walk").photos[0].tags,
        input.photos[0].tags,
    );
});

test("parses optional intrinsic photo dimensions", () => {
    const input = validManifest();
    input.photos[0].width = 3000;
    input.photos[0].height = 2000;

    const manifest = parseAlbumManifest(input, "taiwan/morning-walk");
    assert.equal(manifest.photos[0].width, 3000);
    assert.equal(manifest.photos[0].height, 2000);
});

test("requires positive integer photo dimensions as a pair", () => {
    for (const dimensions of [
        { width: 3000 },
        { height: 2000 },
        { width: 0, height: 2000 },
        { width: 3000.5, height: 2000 },
    ]) {
        const input = validManifest();
        Object.assign(input.photos[0], dimensions);
        assert.throws(
            () => parseAlbumManifest(input, "taiwan/morning-walk"),
            /photo 0 (?:width|height)/i,
        );
    }
});

test("parses an optional average photo colour", () => {
    const input = validManifest();
    input.photos[0].color = "#3a4250";

    const manifest = parseAlbumManifest(input, "taiwan/morning-walk");
    assert.equal(manifest.photos[0].color, "#3a4250");
    assert.equal("color" in manifest.photos[1], false);
});

test("parses an optional photo ThumbHash", () => {
    const input = validManifest();
    input.photos[0].thumbhash = "1QcSHQRnh493V4dIh4eXh1h4kJUI";

    const manifest = parseAlbumManifest(input, "taiwan/morning-walk");
    assert.equal(manifest.photos[0].thumbhash, "1QcSHQRnh493V4dIh4eXh1h4kJUI");
    assert.equal("thumbhash" in manifest.photos[1], false);
});

test("rejects a photo ThumbHash that is not base64", () => {
    for (const thumbhash of ["", "not base64!", "abc", 0]) {
        const input = validManifest();
        input.photos[0].thumbhash = thumbhash;
        assert.throws(
            () => parseAlbumManifest(input, "taiwan/morning-walk"),
            /photo 0 thumbhash/i,
        );
    }
});

test("rejects a photo colour that is not lowercase #rrggbb", () => {
    for (const color of ["#3A4250", "#abc", "3a4250", "rgb(0, 0, 0)", 0]) {
        const input = validManifest();
        input.photos[0].color = color;
        assert.throws(
            () => parseAlbumManifest(input, "taiwan/morning-walk"),
            /photo 0 color/i,
        );
    }
});

test("parses and normalizes a valid external cover asset key", () => {
    const manifest = parseAlbumManifest(validManifest({
        cover: {
            photo: { kind: "external", assetKey: "/japan/winter/cover.avif" },
            zoom: 4,
            offset: { x: 0, y: 100 },
        },
    }), "taiwan/morning-walk");

    assert.deepEqual(manifest.cover.photo, {
        kind: "external",
        assetKey: "japan/winter/cover.avif",
    });
});

test("accepts any positive finite cover zoom", () => {
    for (const zoom of [0.5, 5]) {
        const manifest = validManifest({
            cover: { ...validManifest().cover, zoom },
        });
        assert.equal(parseAlbumManifest(manifest, "taiwan/morning-walk").cover.zoom, zoom);
    }
});

test("album and asset key helpers validate and normalize their inputs", () => {
    assert.equal(validateAlbumSlug("taiwan/morning-walk"), "taiwan/morning-walk");
    assert.equal(validateLocalPhotoFilename("photo-01.JPEG"), "photo-01.JPEG");
    assert.equal(normalizeAssetKey("/taiwan/morning-walk/photo.jpg"), "taiwan/morning-walk/photo.jpg");

    for (const slug of ["taiwan", "Taiwan/walk", "taiwan/a/b", "taiwan_/walk", "taiwan//walk"]) {
        assert.throws(() => validateAlbumSlug(slug), /album slug/i);
    }
    for (const filename of ["../photo.jpg", "folder/photo.jpg", "folder\\photo.jpg", ".jpg", "photo.gif"]) {
        assert.throws(() => validateLocalPhotoFilename(filename), /filename/i);
    }
    for (const key of ["taiwan/photo.jpg", "Taiwan/walk/photo.jpg", "taiwan/walk/../photo.jpg", "taiwan/walk/photo.gif"]) {
        assert.throws(() => normalizeAssetKey(key), /asset key/i);
    }
});

test("rejects an invalid local photo path", () => {
    const manifest = validManifest({
        photos: [{ filename: "nested/photo.jpg", tags: [] }],
    });
    assert.throws(() => parseAlbumManifest(manifest, "taiwan/morning-walk"), /local filename/i);
});

test("rejects duplicate local photo filenames", () => {
    const manifest = validManifest({
        photos: [
            { filename: "cover.jpg", tags: [] },
            { filename: "cover.jpg", tags: [] },
        ],
    });
    assert.throws(() => parseAlbumManifest(manifest, "taiwan/morning-walk"), /duplicate/i);
});

test("rejects a local cover absent from the photo list", () => {
    const manifest = validManifest({
        cover: {
            photo: { kind: "local", filename: "missing.jpg" },
            zoom: 1,
            offset: { x: 50, y: 50 },
        },
    });
    assert.throws(() => parseAlbumManifest(manifest, "taiwan/morning-walk"), /cover.*photos/i);
});

test("rejects malformed dates, orders, zoom values, and cover offsets", () => {
    const invalidCases = [
        [validManifest({ publishedAt: "2026-7-22" }), /publishedAt/i],
        [validManifest({ publishedAt: "2026-02-30" }), /publishedAt/i],
        [validManifest({ order: 1.5 }), /order/i],
        [validManifest({ order: Number.POSITIVE_INFINITY }), /order/i],
        [validManifest({ cover: { ...validManifest().cover, zoom: 0 } }), /zoom/i],
        [validManifest({ cover: { ...validManifest().cover, zoom: -0.5 } }), /zoom/i],
        [validManifest({ cover: { ...validManifest().cover, zoom: Number.NaN } }), /zoom/i],
        [validManifest({ cover: { ...validManifest().cover, zoom: Number.POSITIVE_INFINITY } }), /zoom/i],
        [validManifest({ cover: { ...validManifest().cover, offset: { x: -1, y: 50 } } }), /offset/i],
        [validManifest({ cover: { ...validManifest().cover, offset: { x: 50, y: 101 } } }), /offset/i],
    ];

    for (const [manifest, message] of invalidCases) {
        assert.throws(() => parseAlbumManifest(manifest, "taiwan/morning-walk"), message);
    }
});

test("rejects non-string optional info, gap, and photo captions", () => {
    const invalidCases = [
        [validManifest({ info: 42 }), /info must be a string/i],
        [validManifest({ gap: false }), /gap must be a string/i],
        [validManifest({
            photos: [
                { filename: "cover.jpg", caption: { text: "First light" }, tags: [] },
            ],
        }), /photo 0 caption must be a string/i],
    ];

    for (const [manifest, message] of invalidCases) {
        assert.throws(() => parseAlbumManifest(manifest, "taiwan/morning-walk"), message);
    }
});

test("rejects empty tag names, unknown maps and out-of-range tag coordinates", () => {
    for (const tag of [
        { name: "", map: "taiwan", x: 50, y: 50 },
        { name: "   ", map: "taiwan", x: 50, y: 50 },
        { name: "ridge", x: 50, y: 50 },
        { name: "ridge", map: "mars", x: 50, y: 50 },
        { name: "ridge", map: "taiwan", x: -1, y: 50 },
        { name: "ridge", map: "taiwan", x: 50, y: 101 },
        { name: "ridge", map: "taiwan", x: Number.NaN, y: 50 },
    ]) {
        const manifest = validManifest({
            photos: [{ filename: "cover.jpg", tags: [tag] }],
        });
        assert.throws(() => parseAlbumManifest(manifest, "taiwan/morning-walk"), /tag/i);
    }
});

test("rejects malformed external asset keys and album slugs", () => {
    const manifest = validManifest({
        cover: {
            photo: { kind: "external", assetKey: "taiwan/walk/nested/photo.jpg" },
            zoom: 1,
            offset: { x: 50, y: 50 },
        },
    });

    assert.throws(() => parseAlbumManifest(manifest, "taiwan/morning-walk"), /asset key/i);
    assert.throws(() => parseAlbumManifest(validManifest(), "taiwan"), /album slug/i);
});

test("rejects unsupported versions, empty titles, and malformed cover unions", () => {
    const invalidCases = [
        validManifest({ schemaVersion: 1 }),
        validManifest({ title: "   " }),
        validManifest({ cover: { ...validManifest().cover, photo: { kind: "local", assetKey: "taiwan/walk/a.jpg" } } }),
        validManifest({ cover: { ...validManifest().cover, photo: { kind: "external", filename: "cover.jpg" } } }),
    ];

    for (const manifest of invalidCases) {
        assert.throws(() => parseAlbumManifest(manifest, "taiwan/morning-walk"));
    }
});

test("rejects unknown keys at every persisted manifest object boundary", () => {
    const cases = [
        ["album manifest", (manifest) => { manifest.unexpected = true; }],
        ["cover", (manifest) => { manifest.cover.unexpected = true; }],
        ["cover photo", (manifest) => { manifest.cover.photo.unexpected = true; }],
        ["cover offset", (manifest) => { manifest.cover.offset.unexpected = true; }],
        ["photo 0", (manifest) => { manifest.photos[0].unexpected = true; }],
        ["tag 0", (manifest) => { manifest.photos[0].tags[0].unexpected = true; }],
        ["block 0", (manifest) => { manifest.blocks[0].unexpected = true; }],
        ["block 1 photos\\[1\\]", (manifest) => { manifest.blocks[1].photos[1].unexpected = true; }],
    ];

    for (const [boundary, mutate] of cases) {
        const manifest = structuredClone(validManifest());
        mutate(manifest);
        assert.throws(
            () => parseAlbumManifest(manifest, "taiwan/morning-walk"),
            new RegExp(`${boundary}.*unknown field`, "i"),
        );
    }
});

test("parses every block type and preserves page order", () => {
    const manifest = parseAlbumManifest(validManifest(), "taiwan/morning-walk");

    assert.deepEqual(manifest.blocks.map(({ type }) => type), ["Text", "Row", "PhotoCarousel", "PhotoPanorama"]);
    assert.deepEqual(manifest.blocks[1].photos, ["cover.jpg", { column: ["a.jpg", "b.jpg"] }]);
});

test("rejects malformed blocks", () => {
    const invalidBlocks = [
        { type: "Gallery", photos: ["a.jpg"] },
        { type: "Text" },
        { type: "Text", align: "justify", text: "x" },
        { type: "Row", photos: [] },
        { type: "Row", photos: ["nested/a.jpg"] },
        { type: "Row", photos: [{ column: ["a.jpg"] }] },
        { type: "PhotoCarousel", photos: ["a.jpg"], peekPercent: 95 },
        { type: "PhotoCarousel", photos: [{ column: ["a.jpg", "b.jpg"] }] },
        { type: "PhotoPanorama", photos: ["a.jpg"], panoramaSlices: 0 },
        { type: "PhotoPanorama", photos: ["a.jpg"], initialView: "grid" },
    ];

    for (const block of invalidBlocks) {
        assert.throws(
            () => parseAlbumManifest(validManifest({ blocks: [block] }), "taiwan/morning-walk"),
            /block 0/,
            JSON.stringify(block),
        );
    }
    assert.throws(() => parseAlbumManifest(validManifest({ blocks: undefined }), "taiwan/morning-walk"), /blocks/);
});

test("accepts an optional walker and rejects unknown ones", () => {
    assert.equal(parseAlbumManifest(validManifest(), "taiwan/morning-walk").walker, undefined);
    assert.equal(parseAlbumManifest(validManifest({ walker: "cow" }), "taiwan/morning-walk").walker, "cow");
    assert.throws(
        () => parseAlbumManifest(validManifest({ walker: "goat" }), "taiwan/morning-walk"),
        /walker must be one of: hiker, cow, ski/,
    );
});
