import test from 'node:test';
import assert from 'node:assert/strict';

import {
    addOrUpdateTag,
    deleteTag,
    findNewlyTaggedMountains,
    normalizeTagMap,
    parseTagMapInput,
} from './dev-tag-state.ts';

test('findNewlyTaggedMountains ignores Mountains already tagged in the album', () => {
    const previous = {
        'old.jpg': [{ name: '南大', map: 'taiwan', x: 10, y: 20 }],
    };
    const next = {
        ...previous,
        'new.jpg': [
            { name: '南大', map: 'taiwan', x: 30, y: 40 },
            { name: '南大', map: 'japan', x: 50, y: 60 },
            { name: '新山名', map: 'taiwan', x: 70, y: 80 },
        ],
    };

    assert.deepEqual(findNewlyTaggedMountains(previous, next), [
        { map: 'japan', name: '南大' },
        { map: 'taiwan', name: '新山名' },
    ]);
});

test('family tags round-trip without being treated as newly tagged Mountains', () => {
    const input = {
        'view.jpg': [{
            kind: 'family',
            familyId: 'tateyama',
            map: 'japan',
            x: 12.345,
            y: 67.891,
        }],
    };
    assert.deepEqual(parseTagMapInput(input), {
        'view.jpg': [{
            kind: 'family',
            familyId: 'tateyama',
            map: 'japan',
            x: 12.35,
            y: 67.89,
        }],
    });
    assert.deepEqual(findNewlyTaggedMountains({}, input), []);
});

test('tags of same-named Mountains in different maps are distinct', () => {
    const japan = { name: '大雪山', map: 'japan', x: 10, y: 20 };
    const taiwan = { name: '大雪山', map: 'taiwan', x: 10, y: 20 };
    assert.deepEqual(deleteTag({ 'a.jpg': [japan, taiwan] }, 'a.jpg', japan), {
        'a.jpg': [taiwan],
    });
});

test('addOrUpdateTag adds a new tag to a photo entry', () => {
    const next = addOrUpdateTag({}, 'cover.jpg', {
        name: '南湖大山',
        map: 'taiwan',
        x: 12.345,
        y: 67.891,
    });

    assert.deepEqual(next, {
        'cover.jpg': [{ name: '南湖大山', map: 'taiwan', x: 12.35, y: 67.89 }],
    });
});

test('addOrUpdateTag can replace an existing tag in place', () => {
    const next = addOrUpdateTag(
        {
            'cover.jpg': [{ name: '舊名字', map: 'taiwan', x: 12.35, y: 67.89 }],
        },
        'cover.jpg',
        { name: '新名字', map: 'taiwan', x: 12.35, y: 67.89 },
        { name: '舊名字', map: 'taiwan', x: 12.35, y: 67.89 },
    );

    assert.deepEqual(next, {
        'cover.jpg': [{ name: '新名字', map: 'taiwan', x: 12.35, y: 67.89 }],
    });
});

test('deleteTag removes the target tag and drops empty photo keys', () => {
    const next = deleteTag(
        {
            'cover.jpg': [{ name: '南湖大山', map: 'taiwan', x: 12.35, y: 67.89 }],
        },
        'cover.jpg',
        { name: '南湖大山', map: 'taiwan', x: 12.35, y: 67.89 },
    );

    assert.deepEqual(next, {});
});

test('normalizeTagMap rounds coordinates and removes empty entries', () => {
    const next = normalizeTagMap({
        'cover.jpg': [{ name: '南湖大山', map: 'taiwan', x: 12.345, y: 67.891 }],
        'empty.jpg': [],
    });

    assert.deepEqual(next, {
        'cover.jpg': [{ name: '南湖大山', map: 'taiwan', x: 12.35, y: 67.89 }],
    });
});

test('parseTagMapInput accepts only a plain filename-to-tag-array record', () => {
    assert.deepEqual(parseTagMapInput({
        'cover.jpg': [{ name: '南湖大山', map: 'taiwan', x: 12.345, y: 67.891 }],
    }), {
        'cover.jpg': [{ name: '南湖大山', map: 'taiwan', x: 12.35, y: 67.89 }],
    });

    for (const malformed of [
        null,
        [],
        { 'cover.jpg': {} },
        { 'cover.jpg': [null] },
        { 'cover.jpg': [{ name: '南湖大山', x: 1, y: 1 }] },
    ]) {
        assert.throws(() => parseTagMapInput(malformed), /Invalid tagsMap/);
    }
    assert.throws(
        () => parseTagMapInput({ '../bad.jpg': [] }),
        /Invalid local filename/,
    );
    assert.deepEqual(parseTagMapInput({ 'missing.jpg': [] }), {
        'missing.jpg': [],
    });
});
