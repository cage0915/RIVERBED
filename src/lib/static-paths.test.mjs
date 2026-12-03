import assert from 'node:assert/strict';
import test from 'node:test';

import { albumPathParams, folderPathParams, legacyTagRedirectPaths, tagPathParams } from './static-paths.ts';

test('folder path params include configured and content folders once', () => {
    assert.deepEqual(
        folderPathParams(['yama/one', 'yama/two', 'y/three'], ['palette', 'y']),
        [
            { params: { folder: 'palette' } },
            { params: { folder: 'y' } },
            { params: { folder: 'yama' } },
        ],
    );
});

test('album path params split every valid album slug', () => {
    assert.deepEqual(albumPathParams(['yama/one', 'y/two']), [
        { params: { folder: 'yama', album: 'one' } },
        { params: { folder: 'y', album: 'two' } },
    ]);
});

test('album path params reject malformed slugs', () => {
    assert.throws(() => albumPathParams(['missing-album']), /Invalid album slug/);
});

test('tag path params merge mountain and photo tags once per region', () => {
    assert.deepEqual(
        tagPathParams(
            [
                { region: 'taiwan', name: '玉山' },
                { region: 'japan', name: '富士山' },
                { region: 'taiwan', name: '大雪山' },
            ],
            [
                { region: 'taiwan', name: '玉山' },
                { region: 'japan', name: '大雪山' },
            ],
        ),
        [
            { params: { region: 'japan', tag: '大雪山' } },
            { params: { region: 'japan', tag: '富士山' } },
            { params: { region: 'taiwan', tag: '大雪山' } },
            { params: { region: 'taiwan', tag: '玉山' } },
        ],
    );
});

test('legacy tag URLs redirect only names that belong to one region', () => {
    assert.deepEqual(
        legacyTagRedirectPaths([
            { region: 'taiwan', name: '玉山' },
            { region: 'taiwan', name: '玉山' },
            { region: 'taiwan', name: '大雪山' },
            { region: 'japan', name: '大雪山' },
        ]),
        [{ params: { tag: '玉山' }, props: { href: '/yama/tags/taiwan/%E7%8E%89%E5%B1%B1' } }],
    );
});
