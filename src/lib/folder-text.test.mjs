import assert from "node:assert/strict";
import test from "node:test";

import { sanitizeFolderText, sanitizeFolderTexts, withFolderText } from "./folder-text.ts";

test("folder text defaults to a centered caption and trims its text", () => {
    assert.deepEqual(sanitizeFolderText({ text: "  旅の記録  " }), {
        text: "旅の記録",
        align: "center",
        size: "caption",
    });
});

test("blank folder text means no block", () => {
    assert.equal(sanitizeFolderText({ text: "   ", align: "left", size: "title" }), null);
    assert.deepEqual(sanitizeFolderTexts({ palette: { text: "" } }), {});
});

test("folder text rejects unknown align, size and folder slugs", () => {
    assert.throws(() => sanitizeFolderText({ text: "a", align: "justify" }), /align/);
    assert.throws(() => sanitizeFolderText({ text: "a", size: "huge" }), /size/);
    assert.throws(() => sanitizeFolderTexts({ "../x": { text: "a" } }), /slug/);
});

test("withFolderText replaces or removes one folder and sorts keys", () => {
    const texts = { y: { text: "y", align: "center", size: "caption" } };
    const added = withFolderText(texts, "palette", { text: "p", align: "left", size: "title" });
    assert.deepEqual(Object.keys(added), ["palette", "y"]);
    assert.deepEqual(withFolderText(added, "y", null), { palette: { text: "p", align: "left", size: "title" } });
    assert.deepEqual(texts, { y: { text: "y", align: "center", size: "caption" } });
});
