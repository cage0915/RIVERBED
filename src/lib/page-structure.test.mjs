import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

import {
    albumBlocksToPageBlocks,
    applyDefaultCaptionBoundaryMargin,
    movePageBlock,
    movePagePhotos,
    pageBlocksToAlbumBlocks,
    rowCells,
    referencedLocalNames,
} from './page-structure.ts';

const readProjectFile = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
// DevTool.astro holds the editor styles; its client code lives in src/scripts/dev-tool/.
const readDevToolSource = () => {
    const modules = readdirSync(new URL('../scripts/dev-tool/', import.meta.url))
        .filter((name) => name.endsWith('.ts'))
        .sort((a, b) => (a === 'index.ts' ? -1 : b === 'index.ts' ? 1 : a.localeCompare(b)));
    return ['src/components/DevTool.astro', ...modules.map((name) => `src/scripts/dev-tool/${name}`)]
        .map(readProjectFile)
        .join('\n');
};

test('production configuration builds static pages without a Workers runtime', () => {
    const astroConfig = readProjectFile('astro.config.mjs');
    const wranglerConfig = readProjectFile('wrangler.toml');
    const mountainProfile = readProjectFile('src/components/MountainProfile.astro');
    const packageJson = JSON.parse(readProjectFile('package.json'));

    assert.match(astroConfig, /output:\s*["']static["']/);
    assert.doesNotMatch(astroConfig, /@astrojs\/cloudflare/);
    assert.doesNotMatch(astroConfig, /adapter:\s*cloudflare/);
    assert.doesNotMatch(wranglerConfig, /\[\[r2_buckets\]\]/);
    assert.doesNotMatch(mountainProfile, /Astro\.locals\.runtime/);
    assert.equal(packageJson.dependencies['@astrojs/cloudflare'], undefined);
    assert.equal(packageJson.devDependencies['@cloudflare/workers-types'], undefined);
    assert.equal(packageJson.scripts['preview:r2'], undefined);
});

test('mountain navigation uses the static yama tag route hierarchy', () => {
    const mountainGrid = readProjectFile('src/components/MountainTagGrid.astro');
    const folderPage = readProjectFile('src/pages/[folder]/index.astro');
    const photoTags = readProjectFile('src/components/PhotoTags.astro');
    const devTool = readDevToolSource();
    const mountainDevTool = readProjectFile('src/components/MountainDevTool.astro');
    const siteDevTools = readProjectFile('src/components/SiteDevTools.astro');
    const mountainMap = readProjectFile('src/components/MountainMap.astro');

    assert.match(folderPage, /href=[{]["']\/yama\/tags["'][}]/);
    for (const source of [mountainGrid, photoTags, devTool, mountainDevTool, mountainMap]) {
        assert.doesNotMatch(source, /\/tags\/\$\{/);
    }
    assert.match(mountainGrid, /getMountainPageHref/);
    assert.match(photoTags, /getMountainPageHref/);
    assert.match(devTool, /mountainTagHref/);
    assert.match(mountainDevTool, /mountainTagHref/);
    assert.match(mountainMap, /getMountainPageHref/);
    assert.doesNotMatch(siteDevTools, /["'`]\/tags\//);
    assert.match(siteDevTools, /\/yama\/tags\//);
    assert.equal(
        existsSync(new URL('../pages/tags/[tag].astro', import.meta.url)),
        false,
    );
    assert.equal(
        existsSync(new URL('../pages/yama/tags/[map]/[tag].astro', import.meta.url)),
        true,
    );
});

test('DevTool classifies static mountain tag routes separately from albums', () => {
    const devTool = readDevToolSource();

    assert.match(devTool, /isMountainTagIndex[\s\S]*isMountainTagPage[\s\S]*from ["'](?:\.\.\/)+lib\/dev-route-state["']/);
    assert.match(devTool, /isMountainTagPage\(window\.location\.pathname\)/);
    assert.match(devTool, /!isMountainTagIndex\(window\.location\.pathname\)/);
    assert.doesNotMatch(devTool, /new URLSearchParams\(window\.location\.search\)\.get\('view'\) === 'tags'/);
});

test('referenced local names include only page photos', () => {
    const names = referencedLocalNames([
        { type: 'Row', photos: [{ itemKey: 'one.jpg' }, { itemKey: 'yama/page/two.jpg' }] },
    ]);

    assert.deepEqual([...names], ['one.jpg', 'two.jpg']);
});

test('Page Manager blocks store only layout, without editor-only fields', () => {
    assert.deepEqual(pageBlocksToAlbumBlocks([
        { type: 'Row', __devKey: 'k1', props: {}, photos: [{ itemKey: 'new.jpg' }] },
        { type: 'Row', props: {}, photos: [] },
    ]), [{ type: 'Row', photos: ['new.jpg'] }]);
});

test('caption spacing initializes the adjacent block bottom margin without replacing custom spacing', () => {
    const topBlocks = [
        { type: 'Row', props: {}, photos: [] },
        { type: 'Row', props: { caption: 'Top', captionPosition: 'center top' }, photos: [] },
    ];
    assert.equal(applyDefaultCaptionBoundaryMargin(topBlocks, 1), true);
    assert.equal(topBlocks[0].props.blockMargin, '1.5rem');

    const textBeforeTopCaption = [
        { type: 'Text', props: {}, text: 'Section' },
        { type: 'Row', props: { caption: 'Top', captionPosition: 'center top' }, photos: [] },
    ];
    assert.equal(applyDefaultCaptionBoundaryMargin(textBeforeTopCaption, 1), true);
    assert.equal(textBeforeTopCaption[0].props.blockMargin, '1.5rem');

    const bottomBlocks = [
        { type: 'Row', props: {}, photos: [] },
        { type: 'Row', props: { caption: 'Bottom', blockMargin: '3rem' }, photos: [] },
        { type: 'Text', props: {}, text: 'Next' },
    ];
    assert.equal(applyDefaultCaptionBoundaryMargin(bottomBlocks, 1), false);
    assert.equal(bottomBlocks[1].props.blockMargin, '3rem');

    bottomBlocks[1].props.blockMargin = '0.5rem';
    assert.equal(applyDefaultCaptionBoundaryMargin(bottomBlocks, 1), false);
    assert.equal(bottomBlocks[1].props.blockMargin, '0.5rem');
    delete bottomBlocks[1].props.blockMargin;
    assert.equal(applyDefaultCaptionBoundaryMargin(bottomBlocks, 1), true);
    assert.equal(bottomBlocks[1].props.blockMargin, '1.5rem');
    assert.equal(applyDefaultCaptionBoundaryMargin(bottomBlocks, 2), false);
});

test('Page Manager blocks retire captionMargin', () => {
    assert.deepEqual(pageBlocksToAlbumBlocks([
        {
            type: 'Row',
            props: { caption: 'Caption', captionMargin: '3rem', blockMargin: '1.5rem' },
            photos: [{ itemKey: 'one.jpg' }],
        },
    ]), [{ type: 'Row', caption: 'Caption', blockMargin: '1.5rem', photos: ['one.jpg'] }]);
});

test('caption serialization and pending preview preserve manual line breaks', () => {
    const [block] = pageBlocksToAlbumBlocks([
        {
            type: 'Row',
            props: { caption: 'First line\nSecond line "quoted"' },
            photos: [{ itemKey: 'one.jpg' }],
        },
    ]);
    const devTool = readDevToolSource();

    assert.equal(block.caption, 'First line\nSecond line "quoted"');
    assert.match(devTool, /\.dev-caption-live-preview\s*\{\s*white-space: pre-line;/);
    assert.match(devTool, /preview\.classList\.add\('dev-caption-live-preview'\);\s*preview\.textContent = caption/);
    assert.match(devTool, /stageInlineCaption\(textInput\.value\.trim\(\)\)/);
});

test('Text blocks use one bottom block margin and retire legacy Text margins', () => {
    assert.deepEqual(pageBlocksToAlbumBlocks([
        { type: 'Text', props: { align: 'left', size: 'title', mt: '2rem', mb: '1.5rem' }, text: 'Section' },
        { type: 'Text', props: { align: 'center', size: 'caption' }, text: 'Plain' },
        { type: 'Row', props: { blockMargin: '0.5rem' }, photos: [{ itemKey: 'one.jpg' }] },
        { type: 'Row', props: {}, photos: [{ itemKey: 'two.jpg' }] },
    ]), [
        { type: 'Text', align: 'left', size: 'title', blockMargin: '1.5rem', text: 'Section' },
        { type: 'Text', text: 'Plain' },
        { type: 'Row', photos: ['one.jpg'] },
        { type: 'Row', photos: ['two.jpg'] },
    ]);
});

test('PhotoPanorama blocks preserve their configured initial view and slide', () => {
    assert.deepEqual(pageBlocksToAlbumBlocks([{
        type: 'PhotoPanorama',
        props: { initialView: 'panorama', initialSlide: 2 },
        photos: [
            { itemKey: 'one.jpg' },
            { itemKey: 'two.jpg' },
            { itemKey: 'three.jpg' },
        ],
    }]), [{
        type: 'PhotoPanorama',
        initialSlide: 2,
        initialView: 'panorama',
        photos: ['one.jpg', 'two.jpg', 'three.jpg'],
    }]);
});

test('PhotoCarousel blocks drop panorama-only props', () => {
    assert.deepEqual(pageBlocksToAlbumBlocks([{
        type: 'PhotoCarousel',
        props: { initialView: 'panorama', panoramaSlices: 3, initialSlide: 1 },
        photos: [{ itemKey: 'one.jpg' }, { itemKey: 'two.jpg' }],
    }]), [{ type: 'PhotoCarousel', initialSlide: 1, photos: ['one.jpg', 'two.jpg'] }]);
});

test('single-photo panorama stores a bounded display-only slice count', () => {
    const [single, bounded, multiple] = pageBlocksToAlbumBlocks([
        { type: 'PhotoPanorama', props: { panoramaSlices: 3 }, photos: [{ itemKey: 'one.jpg' }] },
        { type: 'PhotoPanorama', props: { panoramaSlices: 40 }, photos: [{ itemKey: 'two.jpg' }] },
        { type: 'PhotoPanorama', props: { panoramaSlices: 3 }, photos: [{ itemKey: 'three.jpg' }, { itemKey: 'four.jpg' }] },
    ]);

    assert.equal(single.panoramaSlices, 3);
    assert.equal(bounded.panoramaSlices, 24);
    assert.equal('panoramaSlices' in multiple, false);
});

test('PhotoPanorama is a standalone block with full-width carousel and joined proportional views', () => {
    const carousel = readProjectFile('src/components/PhotoCarousel.astro');
    const panorama = readProjectFile('src/components/PhotoPanorama.astro');
    const albumPage = readProjectFile('src/pages/[folder]/[album].astro');
    const getStructure = readProjectFile('src/dev-api/get-page-structure.ts');
    const devTool = readDevToolSource();

    assert.doesNotMatch(carousel, /enablePanorama|PhotoPanorama|panoramaSlices/);
    const albumBlocks = readProjectFile('src/components/AlbumBlocks.astro');
    assert.match(albumPage, /<AlbumBlocks album=\{albumRecord\} \/>/);
    assert.match(albumBlocks, /import PhotoPanorama from "\.\/PhotoPanorama\.astro"/);
    assert.match(albumBlocks, /case "PhotoPanorama":[\s\S]*?<PhotoPanorama/);
    assert.match(panorama, /initialView\?: PanoramaView/);
    assert.match(panorama, /data-initial-view=\{view\}/);
    assert.match(panorama, /data-panorama-slices=\{displaySlices\}/);
    assert.match(panorama, /data-view=\{view\}/);
    assert.match(panorama, /data-view="carousel"[^}]*\.photo-panorama-track > :global\(\*\)[\s\S]*?flex:\s*0 0 100%/);
    assert.match(panorama, /data-view="panorama"[^}]*\.photo-panorama-track > :global\(\*\)[\s\S]*?flex:\s*var\(--panorama-grow, 100\) 1 0%/);
    assert.match(panorama, /gap:\s*0/);
    assert.match(panorama, /photo-panorama-arrow--previous/);
    assert.match(panorama, /photo-panorama-arrow--next/);
    assert.match(panorama, /photo-panorama-stage:hover \.photo-panorama-arrow:not\(:disabled\)/);
    assert.match(panorama, /@media \(max-width: 767px\)[\s\S]*?\.photo-panorama-arrow\s*\{\s*display:\s*none/);
    assert.match(panorama, /@media \(max-width: 767px\)[\s\S]*?\[data-view="carousel"\] \.photo-panorama-track\s*\{\s*scroll-snap-type: none/);
    assert.match(panorama, /if \(track\.clientWidth === observedWidth\) return/);
    // The view toggle is the only position indicator; there is no separate dots row.
    assert.doesNotMatch(panorama, /photo-panorama-dots/);
    // One carousel dot per slide (a capsule for the current one); the panorama
    // capsule spans the dots' total width.
    assert.match(panorama, /const viewDots = slides\.map/);
    // The panorama capsule spans exactly the carousel dots it replaces.
    assert.match(panorama, /--panorama-view-icon-width: calc\(\s*\(var\(--panorama-view-dots, 3\) - 1\) \* \(var\(--slide-dot-size\) \+ var\(--slide-dot-gap\)\)\s*\+ var\(--slide-dot-active-width\)\s*\)/);
    assert.match(panorama, /\.photo-panorama-view-icon--carousel\s*\{[^}]*gap: var\(--slide-dot-gap\)/);
    assert.match(panorama, /dot\.classList\.toggle\("active", dotIndex === activeIndex\)/);
    assert.doesNotMatch(panorama, /tags-overlay[^}]*display:\s*none/);
    assert.doesNotMatch(readProjectFile('src/components/Photo.astro'), /\.photo-wrapper img\s*\{[^}]*border-radius/);
    assert.match(panorama, /data-view="panorama"[^}]*\.photo-panorama-track:hover :global\(\.tags-overlay\)/);
    // FLIP photos scale from their bottom edge, offset to sit on the stage's bottom edge.
    assert.match(panorama, /offsetX: before \? before\.left - after\.left[\s\S]*?scale: before && after\.width \? before\.width \/ after\.width/);
    assert.match(panorama, /const offsetY = bottomGap \+ stageHeight - frame\.layoutBottom;[\s\S]*?transformOrigin = "bottom left"[\s\S]*?translate\([\s\S]*?scale\(/);
    assert.doesNotMatch(panorama, /scaleX\(/);
    // Both directions hold the stage's bottom edge so the view toggle stays put.
    assert.match(panorama, /const keepToggleInPlace = viewChanged && animate;[\s\S]*?stage\.getBoundingClientRect\(\)\.height - beforeStageHeight[\s\S]*?beforeScrollY \+ growth[\s\S]*?window\.scrollTo\(\{ top: target, behavior: "instant" \}\)/);
    assert.doesNotMatch(panorama, /keepBottomEdge = isPanorama/);
    // Each frame sets stage height, photo transforms and scroll from one progress value;
    // height and scroll change by the same whole pixel count so rounding cannot shimmer.
    assert.match(panorama, /const growth = Math\.round\(lerp\(0, afterStageHeight - beforeStageHeight, progress\)\);\s*const stageHeight = beforeStageHeight \+ growth;[\s\S]*?window\.scrollTo\(\{ top: beforeScrollY \+ growth, behavior: "instant" \}\)/);
    assert.match(panorama, /clock\.currentTime = elapsed;\s*applyFrame\(/);
    assert.doesNotMatch(panorama, /slide\.animate\(|stage\.animate\(/);
    assert.doesNotMatch(panorama, /window\.scrollBy/);
    assert.match(panorama, /html:has\(\.photo-panorama-section\[data-view-transitioning\]\)\)\s*\{\s*overflow-anchor: none/);
    assert.match(panorama, /useMobileCarouselReveal[\s\S]*?nextView === "carousel"[\s\S]*?activeIndex > 0[\s\S]*?max-width: 767px/);
    assert.match(panorama, /if \(useMobileCarouselReveal\) \{\s*frame\.slide\.style\.opacity = String\(progress\);/);
    assert.match(panorama, /const VIEW_ANIMATION_MS = 600;\s*const VIEW_ANIMATION_EASING = "cubic-bezier\(0\.16, 1, 0\.3, 1\)";[\s\S]*?duration: VIEW_ANIMATION_MS,\s*easing: VIEW_ANIMATION_EASING,/);
    // The view change waits for the frame loop, then hands layout back to CSS.
    assert.match(panorama, /else resolve\(\);[\s\S]*?clock\.cancel\(\);[\s\S]*?clearFrameStyles\(\);\s*holdBottomEdge\(\);/);
    assert.doesNotMatch(panorama, /scrollIntoView/);
    assert.match(panorama, /sourceSlides\.length === 1[\s\S]*?originalDisplayUrl = sourceLightbox\?\.dataset\.pswpSrc[\s\S]*?sourceImage\.removeAttribute\("srcset"\)[\s\S]*?sourceImage\.removeAttribute\("sizes"\)[\s\S]*?sourceImage\.src = originalDisplayUrl/);
    assert.match(panorama, /sourceSlides\.length === 1 && requestedSlices > 1/);
    assert.match(panorama, /sourceSlide\.cloneNode\(true\)/);
    assert.match(panorama, /slides = sliceSlides/);
    assert.match(panorama, /--panorama-slice-offset/);
    assert.match(panorama, /--panorama-slice-clip-start/);
    assert.match(panorama, /--panorama-slice-mobile-clip-start/);
    assert.match(panorama, /\.photo-panorama-slice \.photo-wrapper\)\s*\{\s*overflow: visible/);
    assert.match(panorama, /clip-path: inset/);
    assert.match(panorama, /data-view="panorama"[^}]*data-single-photo-sliced[\s\S]*?--panorama-slice-mobile-clip-end/);
    assert.match(panorama, /const owner = Math\.min[\s\S]*?if \(owner !== index\)[\s\S]*?marker\.style\.left/);
    assert.match(panorama, /sliceWrapper\.dataset\.panoramaSourceItemKey = sourceItemKey/);
    assert.match(panorama, /data-single-photo-sliced[^}]*photo-panorama-single-source\)\s*\{\s*display: none/);
    assert.match(panorama, /\.photo-panorama-controls\s*\{\s*position: relative;\s*z-index: 3/);
    assert.match(getStructure, /albumBlocksToPageBlocks\(manifest\.blocks\)/);
    assert.match(devTool, /label: 'Panorama', value: 'PhotoPanorama'/);
    assert.doesNotMatch(devTool, /enablePanorama|targetPanorama|sourcePanorama/);
    assert.doesNotMatch(devTool, /photo-panorama-initial-view/);
    assert.match(devTool, /const stageDirectInitialView = async/);
    assert.match(devTool, /initialView: 'carousel' \| 'panorama'/);
    assert.match(devTool, /initialViewOption\.textContent = 'Set Initial View'/);
    assert.match(devTool, /showInitialViewOptions/);
    assert.match(devTool, /class="photo-panorama-slices" type="number" min="1" max="24"/);
    assert.match(devTool, /wrapper\.dataset\.itemKey \|\| wrapper\.dataset\.panoramaSourceItemKey/);
    assert.match(devTool, /data-panorama-source-item-key/);
    assert.match(devTool, /type MediaBlockType = 'Row' \| 'PhotoCarousel' \| 'PhotoPanorama'/);
    assert.match(devTool, /sourceType: MediaBlockType;\s*targetType: MediaBlockType;/);
    assert.match(devTool, /if \(change\.targetType !== 'PhotoPanorama'\) \{\s*delete target\.props\.initialView;\s*delete target\.props\.panoramaSlices/);
    assert.match(devTool, /slicesOption\.textContent = 'Set Slices'/);
    assert.match(devTool, /const stageDirectPanoramaSlices = async/);
});

test('caption spacing is applied when direct block changes are saved', () => {
    const devTool = readDevToolSource();

    assert.match(
        devTool,
        /structure\.blocks\[targetIndex\]\.props = props;\s*if \(change\.caption\) applyDefaultCaptionBoundaryMargin\(structure\.blocks, targetIndex\)/,
    );
});

test('new pending captions immediately stage their 1.5rem boundary margin', () => {
    const devTool = readDevToolSource();

    assert.match(devTool, /automaticSpacingKey\?: string/);
    assert.match(
        devTool,
        /const reconcileAutomaticBlockMargins = \(\) => \{[\s\S]*?collectRequiredBoundaries[\s\S]*?captionPosition\.includes\('top'\)[\s\S]*?action: isRequired \? 'set' : 'remove'/,
    );
    assert.match(
        devTool,
        /if \(pendingMarginEntry && !pendingMarginEntry\[1\]\.automaticSpacingKey\)[\s\S]*?stageBlockMargin\('1\.5rem', detail\.spacingKey, true\)/,
    );
    assert.match(
        devTool,
        /updateCaptionPreview\(caption, captionPosition, matchesFile\);\s*reconcileAutomaticBlockMargins\(\)/,
    );
});

test('deleting a persisted caption restores its default boundary margin as pending', () => {
    const devTool = readDevToolSource();

    assert.match(
        devTool,
        /const sourceBoundaries = collectRequiredBoundaries\(false\);\s*const pendingBoundaries = collectRequiredBoundaries\(true\)/,
    );
    assert.match(
        devTool,
        /if \(detail\.action === 'remove'\) \{[\s\S]*?remValueFromInput\(originalBlockMargin\) === '1\.5rem'[\s\S]*?stageBlockMargin\('', detail\.spacingKey, true\)/,
    );
    assert.match(
        devTool,
        /if \(change\.blockMargin\) props\.blockMargin = change\.blockMargin;\s*else delete props\.blockMargin/,
    );
});

test('Page Manager route and UI use structured manifest metadata without frontmatter writeback', () => {
    const getStructure = readProjectFile('src/dev-api/get-page-structure.ts');
    const saveManager = readProjectFile('src/dev-api/save-page-manager.ts');
    const devTool = readDevToolSource();
    assert.match(getStructure, /readAlbumManifestFile/);
    assert.match(getStructure, /metadata/);
    assert.doesNotMatch(getStructure, /frontmatter\s*[,}]/);
    assert.match(saveManager, /pageBlocksToAlbumBlocks/);
    assert.match(saveManager, /withAlbumManifestLocks[\s\S]*commitAlbumPageSourcesWithinLock/);
    assert.doesNotMatch(saveManager, /if \(fs\.existsSync\(target\)\) continue/);
    assert.doesNotMatch(saveManager, /draft\.frontmatter|frontmatterString/);
    assert.match(devTool, /data\.metadata/);
    assert.match(devTool, /metadata:\s*\{/);
    assert.doesNotMatch(devTool, /frontmatter:\s*newFM|parseFM\(data\.frontmatter\)/);
});

test('album metadata editing is an Edit blocks control below the album info', () => {
    const albumPage = readProjectFile('src/pages/[folder]/[album].astro');
    const devTool = readDevToolSource();

    assert.match(albumPage, /data-album-heading[\s\S]*?data-album-title/);
    assert.match(devTool, /function initAlbumMetadataEditor\(\)/);
    assert.match(devTool, /data-dev-album-metadata-edit/);
    assert.match(devTool, /dev-album-metadata-edit-button/);
    assert.match(devTool, /if \(!activeBlockEditMode\) return;/);
    assert.match(devTool, /\(info \|\| title\)\.insertAdjacentElement\('afterend', editor\);/);
    assert.match(devTool, /closeAlbumMetadataEditor\(\);\s*document\.querySelector<HTMLElement>\('\.dev-album-metadata-editor'\)\?\.remove\(\);/);
    assert.match(devTool, /\} else \{\s*initAlbumMetadataEditor\(\);/);
    assert.match(devTool, /Title<input class="dev-album-metadata-title"/);
    assert.match(devTool, /Info<input class="dev-album-metadata-info"/);
    assert.match(devTool, /Default block margin<input class="dev-album-metadata-margin"/);
    assert.match(devTool, /const stageDirectAlbumMetadata = async/);
    assert.match(devTool, /gap: remValueFromInput\(defaultMarginValue\) \|\| undefined/);
    assert.doesNotMatch(devTool, /dev-pm-fm-section|dev-pm-title|dev-pm-info|dev-pm-gap/);
});

test('Page Manager photo thumbnails fall back from missing local assets to R2', () => {
    const devTool = readDevToolSource();

    assert.match(devTool, /import \{ R2_DOMAIN \} from ["'](?:\.\.\/)+lib\/constants["']/);
    assert.match(
        devTool,
        /src="\/r2\/\$\{encodedKey\}" data-pm-fallback-url="\$\{R2_DOMAIN\}\/\$\{encodedKey\}"/,
    );
    assert.match(
        devTool,
        /querySelectorAll<HTMLImageElement>\('img\[data-pm-fallback-url\]'\)[\s\S]*?delete image\.dataset\.pmFallbackUrl;[\s\S]*?image\.src = fallbackUrl;/,
    );
    assert.match(devTool, /addEventListener\('error', useFallback, \{ once: true \}\)/);
});

test('Add Page and Add Photos can sort candidates by filename or time in either direction', () => {
    const devTool = readDevToolSource();

    assert.match(devTool, /data-import-sort-name/);
    assert.match(devTool, /data-import-sort-time/);
    assert.match(devTool, /sortNameBtn\.addEventListener\('click', \(\) => selectSortKey\('name'\)\)/);
    assert.match(devTool, /sortTimeBtn\.addEventListener\('click', \(\) => selectSortKey\('time'\)\)/);
    assert.match(devTool, /if \(sortKey === nextKey\) sortDirection = sortDirection === 'asc' \? 'desc' : 'asc'/);
    assert.match(devTool, /sortDirection = 'asc'/);
    assert.match(devTool, /files = sortPhotoImportFiles\(files, sortKey, sortDirection\)/);
    assert.match(devTool, /selectedFilesBeforeSort[\s\S]*?selectedFilesBeforeSort\.has\(file\)/);
    assert.match(devTool, /files = sortPhotoImportFiles\(added, sortKey, sortDirection\)/);
});

test('Add Page and Add Photos support modifier-based multi-selection', () => {
    const devTool = readDevToolSource();

    assert.match(devTool, /Click: select · Ctrl\/⌘: toggle · Shift: range/);
    assert.match(devTool, /aria-multiselectable="true"/);
    assert.match(devTool, /selectPhotoImportIndex\(\{/);
    assert.match(devTool, /additive: event\.ctrlKey \|\| event\.metaKey \|\| \(fromCheckbox && !event\.shiftKey\)/);
    assert.match(devTool, /range: event\.shiftKey/);
    assert.match(devTool, /checkbox\.addEventListener\('click',[\s\S]*?applyPointerSelection\(event, index, true\)/);
    assert.match(devTool, /selectionAnchorFile[\s\S]*?files\.indexOf\(selectionAnchorFile\)/);
});

test('Album R2 trash actions preserve the dry-run ETag', () => {
    const devTool = readDevToolSource();

    assert.match(
        devTool,
        /item\.action === 'trash'\)\.map\(\(item: any\) => \(\{\s*key: item\.key,\s*action: 'trash',\s*etag: item\.etag,/,
    );
});

test('direct block margin control stages changes for the shared save action', () => {
    const devTool = readDevToolSource();

    assert.match(
        devTool,
        /dev-inline-margin-control[\s\S]*?dev-inline-margin-input/,
    );
    assert.match(devTool, /marginInput\.addEventListener\('keydown',[\s\S]*?event\.key === 'Enter'[\s\S]*?stageBlockMargin\(\)/);
    assert.match(devTool, /event\.key === 'Escape'[\s\S]*?closeInlineMarginEditor\(\)/);
    assert.doesNotMatch(devTool, /dev-inline-margin-(?:save|cancel)/);
    assert.match(devTool, /pendingBlockMarginChanges\.set\(pendingMarginKey/);
    assert.match(
        devTool,
        /const fileEffectiveMargin = remValueFromInput\(remValueForInput\(originalBlockMargin \|\| visibleMargin\)\)/,
    );
    assert.match(devTool, /const expectedEffectiveMargin = originalBlockMargin[\s\S]*?cssDefaultMargin\(\)/);
    assert.match(devTool, /const matchesFile = blockMargin === expectedEffectiveMargin/);
    assert.match(devTool, /if \(matchesFile\) \{\s*if \(pendingMarginEntry\) pendingBlockMarginChanges\.delete\(pendingMarginEntry\[0\]\)/);
    assert.match(devTool, /updateMarginPreview\(matchesFile \? originalBlockMargin : blockMargin\)/);
    assert.match(devTool, /savePendingPageChanges/);
    assert.match(devTool, /dev-inline-margin-control\.has-data:hover[\s\S]*?background: rgba\(59, 130, 246, 0\.8\)/);
    assert.match(devTool, /activeMarginControl && activeMarginControl !== marginControl[\s\S]*?classList\.remove\('is-open'\)/);
    assert.doesNotMatch(devTool, /block-margin-block|margin-block-reset/);
});

test('Page Manager delegates all Text settings to the direct Text toolbar', () => {
    const devTool = readDevToolSource();
    const text = readProjectFile('src/components/Text.astro');

    assert.doesNotMatch(devTool, /dev-pm-margin-control|text-block-mt|text-block-mb|text-block-content|text-block-align|text-block-size/);
    assert.match(devTool, /dev-btn-text[\s\S]*?title="Edit Text"[\s\S]*?\$\{ICONS\.quote\}/);
    assert.match(devTool, /dev-inline-text-input[\s\S]*?dev-inline-text-align[\s\S]*?dev-inline-text-type/);
    assert.match(devTool, /pendingTextChanges\.set\(pendingTextKey/);
    assert.match(devTool, /textButton\?\.classList\.toggle\('has-pending', !matchesFile\)/);
    assert.match(text, /data-dev-block=\{isDev \? "text" : undefined\}/);
    assert.match(text, /margin-bottom: \$\{scaledSpace\(finalBlockMargin\)\}/);
    assert.doesNotMatch(text, /margin-top:/);
});

test('Page Manager delegates caption editing to the direct block toolbar', () => {
    const devTool = readDevToolSource();

    assert.doesNotMatch(devTool, /block-caption-toggle|dev-pm-caption-editor|tree-caption-preview/);
    assert.match(devTool, /dev-inline-caption-editor/);
});

test('development block controls reveal on hover and place edit controls beside the add control', () => {
    const devTool = readDevToolSource();

    assert.match(
        devTool,
        /\.dev-block-toolbar\s*\{[\s\S]*?bottom:\s*0;[\s\S]*?left:\s*-2\.75rem;[\s\S]*?flex-direction:\s*column;/,
    );
    assert.match(
        devTool,
        /\.dev-block-edit-mode \.dev-block-overlay:hover > \.dev-block-toolbar,[\s\S]*?\.dev-block-toolbar\.is-open/,
    );
    assert.match(devTool, /\.dev-block-edit-mode \.dev-block-overlay:hover > \.dev-page-inline-add-zone,[\s\S]*?opacity: 1;/);
    assert.match(devTool, /\.dev-block-overlay::before\s*\{[\s\S]*?left:\s*-3\.25rem;[\s\S]*?width:\s*3\.25rem;/);
    assert.match(
        devTool,
        /\.dev-block-edit-mode \.dev-block-overlay\[data-dev-block="text"\]\s*\{[\s\S]*?z-index:\s*1;/,
    );
    assert.match(devTool, /dev-inline-margin-control, \.dev-inline-block-type-control, \.dev-btn-caption, \.dev-btn-text/);
    assert.match(devTool, /dev-btn-caption, \.dev-block-toolbar \.dev-btn-text/);
    assert.match(devTool, /dev-btn-text[\s\S]*?title="Edit Text"[\s\S]*?\$\{ICONS\.quote\}/);
    assert.match(devTool, /const setGlobalTagMode = \(enabled: boolean\)/);
    assert.match(devTool, /document\.querySelectorAll<HTMLElement>\('\[data-dev-block\]'\)[\s\S]*?dev-tag-mode/);
    assert.match(devTool, /dev-block-overlay\.dev-tag-mode \.tags-overlay/);
    assert.match(devTool, /\.dev-block-overlay\.dev-tag-mode \.photo-wrapper[\s\S]*?cursor: crosshair/);
    assert.doesNotMatch(devTool, /\n\s+\.photo-wrapper\s*\{\s*cursor: crosshair/);
    assert.match(devTool, /if \(!wrapper\.closest\('\.dev-tag-mode'\)\) return;/);
    assert.match(devTool, /editor\.className = 'dev-inline-caption-editor';/);
    assert.match(devTool, /blockElement\.insertBefore\(editor, captionAnchor\);/);
    assert.match(devTool, /pendingCaptionChanges\.set\(captionChangeKey/);
    assert.match(devTool, /const matchesFile = caption === fileCaption && captionPosition === fileCaptionPosition/);
    assert.match(devTool, /if \(matchesFile\) \{\s*pendingCaptionChanges\.delete\(captionChangeKey\)/);
    assert.match(devTool, /saveBtn\.innerHTML = ICONS\.pencil/);
    assert.match(devTool, /if \(hasPendingChanges\(\)\) \{\s*void savePendingChanges\(\);/);
    assert.match(devTool, /setLayoutEditMode\(true\)/);
    assert.match(devTool, /sessionStorage\.setItem\('dev-caption-save-scroll-y'/);
});

test('tag editing is a global toggle and inline page editors are mutually exclusive', () => {
    const devTool = readDevToolSource();

    assert.match(devTool, /tagButton\.id = 'dev-tag-toggle'/);
    assert.match(devTool, /actions\.append\(\s*tagButton,\s*managerButton,/);
    assert.match(devTool, /const toggleInlineTagMode = \(\) => \{[\s\S]*?setGlobalTagMode\(!activeTagMode\);/);
    assert.doesNotMatch(devTool, /const savePendingTagChangesOnly = async/);
    assert.match(devTool, /if \(\(event\.target as HTMLElement\)\.closest\('\.dev-tag-edit-btn, \.tag-link'\)\) return;/);
    assert.match(devTool, /function closeOtherPageEditors\(except\?: HTMLElement\)/);
    assert.match(devTool, /document\.querySelector\('\.dev-page-inline-add-menu'\)\?\.remove\(\)/);
    assert.match(devTool, /document\.querySelectorAll<HTMLElement>\('\.dev-inline-caption-editor'\)/);
    assert.match(devTool, /document\.querySelectorAll<HTMLElement>\('\.dev-inline-text-editor'\)/);
    assert.match(devTool, /document\.querySelectorAll<HTMLElement>\('\.dev-inline-margin-control\.is-open'\)/);
    assert.match(devTool, /document\.querySelectorAll<HTMLElement>\('\.dev-inline-block-type-control\.is-open'\)/);
    assert.match(devTool, /const openInlineCaptionEditor = \(\) => \{\s*if \(!canStartEditMode\('blocks'\)\) return;\s*closeOtherPageEditors/);
    assert.match(devTool, /const openInlineTextEditor = \(\) => \{\s*if \(!canStartEditMode\('blocks'\)\) return;\s*closeOtherPageEditors/);
    assert.match(devTool, /const openInlineMarginEditor = \(\) => \{\s*if \(!canStartEditMode\('blocks'\)\) return;\s*closeOtherPageEditors/);
});

test('album utility controls expose one Edit blocks entry point and R2 sync outside Page Manager', () => {
    const devTool = readDevToolSource();

    assert.doesNotMatch(devTool, /dev-pm-r2-sync|dev-pm-expand-all|ICONS\.expandAll|ICONS\.collapseAll/);
    assert.match(devTool, /gearBtn\.id = primaryButtonId/);
    assert.match(devTool, /const primaryButtonId = isAlbumPage \? 'dev-save-btn' : 'dev-gear-btn';/);
    assert.match(devTool, /gearBtn\.innerHTML = isAlbumPage \? ICONS\.pencil : ICONS\.gear/);
    assert.match(devTool, /gearBtn\.title = 'Edit blocks'/);
    assert.match(devTool, /setLayoutEditMode\(true\)/);
    assert.match(devTool, /saveBtn\.addEventListener\('click', \(\) => \{[\s\S]*?if \(activeBlockEditMode\) \{\s*setGlobalTagMode\(false\);\s*setLayoutEditMode\(false\);/);
    assert.match(devTool, /syncBtn\.id = 'dev-album-sync-btn'/);
    assert.match(devTool, /syncBtn\.title = 'Sync with R2'/);
    assert.match(devTool, /void openAlbumSyncDialog\(albumSlug\)/);
    assert.match(
        devTool,
        /const controls = \[\s*document\.getElementById\('dev-save-btn'\),\s*document\.getElementById\('dev-album-sync-btn'\)/,
    );
});

test('media block add menus can add photos to their own block through the shared pending structure', () => {
    const devTool = readDevToolSource();

    assert.match(devTool, /const stageDirectBlockPhotos = async \(blockKey: string, fallbackIndex: number, files: File\[\]\)/);
    assert.match(devTool, /targetBlock\.photos\.push\(\.\.\.files\.map\(\(file\) => \(\{ itemKey: file\.name \}\)\)\)/);
    assert.match(devTool, /const chooseDirectBlockPhotoAddition = \(blockKey: string, fallbackIndex: number\)/);
    assert.match(devTool, /targetBlock\?\.isMedia[\s\S]*?addPhotosButton\.textContent = 'Add Photos'/);
    assert.match(devTool, /isMedia: block\.dataset\.devBlock !== 'text'/);
    assert.match(devTool, /already exists in this album; use its existing entry/);
});

test('block action menu confirms photo deletion and carousel initial-photo selection inline', () => {
    const devTool = readDevToolSource();

    assert.match(devTool, /moreButton\.className = 'dev-page-inline-more-button'/);
    assert.match(devTool, /moreButton\.innerHTML = ICONS\.dots/);
    assert.match(devTool, /const openInlineBlockActionMenu = \(/);
    assert.match(devTool, /addOption\('Delete Block', 'delete-block'\)/);
    assert.match(devTool, /addOption\('Delete Photos', 'delete-photos'\)/);
    assert.match(devTool, /addOption\('Set Initial Photo', 'set-initial-photo'\)/);
    assert.match(devTool, /targetBlock\.isPanorama/);
    assert.match(devTool, /const stagedBlockTypeChange = pendingBlockTypeChanges\.get\(block\.dataset\.devTypeChangeKey \|\| ''\)/);
    assert.match(devTool, /isCarousel: isCarouselLikeType\(displayedType\) \|\| displayedType === 'carousel'/);
    assert.match(devTool, /const stageDirectBlockDeletion = async/);
    assert.match(devTool, /const stageDirectPhotoDeletion = async/);
    assert.match(devTool, /const stageDirectInitialPhoto = async/);
    assert.match(devTool, /pendingType\?: 'PhotoCarousel' \| 'PhotoPanorama'/);
    assert.match(devTool, /if \(pendingType\) block\.type = pendingType/);
    assert.match(devTool, /block\.props\.initialSlide = initialSlide/);
    assert.match(devTool, /dev-inline-photo-selected[\s\S]*?outline: 3px solid #dc2626/);
    assert.match(devTool, /dev-block-photo-action--initial[\s\S]*?outline-color: #2563eb/);
    assert.match(devTool, /confirm\.innerHTML = kind === 'set-initial-photo' \? ICONS\.check : ICONS\.trash/);
    assert.match(devTool, /cancel\.innerHTML = ICONS\.close/);
});

test('pending captions share the component presentation used by persisted captions', () => {
    const devTool = readDevToolSource();
    const row = readProjectFile('src/components/Row.astro');
    const carousel = readProjectFile('src/components/PhotoCarousel.astro');

    assert.match(row, /:global\(\.row-wrapper > \.photo-caption\)/);
    assert.match(carousel, /:global\(\.carousel-section > \.photo-caption\)/);
    assert.match(devTool, /preview\.classList\.toggle\('dev-caption-generated-preview', isGeneratedPreview\)/);
    assert.doesNotMatch(devTool, /\.dev-caption-generated-preview\s*\{[\s\S]*?color:/);
    assert.doesNotMatch(devTool, /\.dev-page-structure-preview > \.photo-caption\s*\{[\s\S]*?color:/);
    assert.doesNotMatch(devTool, /\.dev-block-overlay > \.photo-caption\s*\{\s*color:/);
    // Editor styles are a static global stylesheet, so Vite HMR keeps them current.
    assert.match(readProjectFile('src/components/DevTool.astro'), /<style is:global>/);
    assert.doesNotMatch(devTool, /dev-tool-styles|style\.textContent = `/);
});

test('carousel edge slides use scrollable spacers so every active photo shares one centre', () => {
    const carousel = readProjectFile('src/components/PhotoCarousel.astro');
    const devTool = readDevToolSource();

    assert.match(carousel, /--carousel-edge:\s*calc\(\(100% - var\(--slide-width, 100%\)\) \/ 2\)/);
    assert.match(carousel, /\.carousel-track::before,[\s\S]*?\.carousel-track::after[\s\S]*?flex:\s*0 0 var\(--carousel-edge\)/);
    assert.match(carousel, /\.carousel-track::before\s*\{[\s\S]*?margin-inline-end:\s*calc\(-1 \* var\(--gap, 0\.5rem\)\)/);
    assert.match(carousel, /\.carousel-track::after\s*\{[\s\S]*?margin-inline-start:\s*calc\(-1 \* var\(--gap, 0\.5rem\)\)/);
    assert.doesNotMatch(carousel, /padding-inline:\s*calc\(\(100% - var\(--slide-width/);

    assert.match(devTool, /\.dev-page-structure-preview \.carousel-track::before,[\s\S]*?flex:\s*0 0 calc\(\(100% - var\(--slide-width, 100%\)\) \/ 2\)/);
    assert.match(devTool, /\.dev-preview-as-carousel > \.photo-row::before,[\s\S]*?flex:\s*0 0 0%/);
    assert.match(devTool, /\.dev-preview-as-row > \.carousel-track::before,[\s\S]*?display:\s*none/);
});

test('carousel defaults to full-width slides with arrows and an adjustable peek', () => {
    const carousel = readProjectFile('src/components/PhotoCarousel.astro');
    const devTool = readDevToolSource();

    assert.match(carousel, /gap = "0\.5rem"/);
    assert.match(carousel, /peekPercent = 0/);
    assert.match(carousel, /const showArrows = peek === 0/);
    assert.match(carousel, /\{showArrows && \([\s\S]*?carousel-arrow--previous[\s\S]*?carousel-arrow--next/);
    assert.match(carousel, /previous\.disabled = activeIndex <= 0/);
    assert.match(carousel, /next\.disabled = activeIndex >= slides\.length - 1/);
    assert.match(carousel, /--carousel-arrow-top/);
    assert.match(carousel, /height: var\(--carousel-arrow-height, 100%\)/);
    assert.match(carousel, /carousel-arrow--previous\)\s*\{\s*right: 100%/);
    assert.match(carousel, /carousel-arrow--next\)\s*\{\s*left: 100%/);
    assert.match(carousel, /addEventListener\("keyboard-page"/);
    assert.doesNotMatch(carousel, /carousel-arrow\)\s*\{[^}]*border-radius/);
    assert.match(carousel, /@media \(max-width: 767px\)\s*\{\s*:global\(\.carousel-section > \.carousel-arrow\)\s*\{\s*display: none/);
    assert.match(carousel, /data-peek-percent=\{isDev \? peek : undefined\}/);
    assert.match(devTool, /\.dev-page-structure-preview \.carousel-track > \*[\s\S]*?flex:\s*0 0 var\(--slide-width, 100%\)/);
    assert.match(devTool, /\.dev-preview-as-carousel > \.photo-row > \*[\s\S]*?flex:\s*0 0 100% !important/);
    assert.match(devTool, /peekOption\.textContent = 'Set Peek'/);
    assert.match(devTool, /const stageDirectPeekPercent = async/);
    assert.match(devTool, /className = `carousel-arrow carousel-arrow--\$\{direction\}`/);
});

test('carousel peek percent is stored only when set on a carousel', () => {
    const photos = [{ itemKey: 'one.jpg' }, { itemKey: 'two.jpg' }];
    const [peek, none, clamped, panorama] = pageBlocksToAlbumBlocks([
        { type: 'PhotoCarousel', props: { peekPercent: 20, initialSlide: 1 }, photos },
        { type: 'PhotoCarousel', props: { peekPercent: 0 }, photos },
        { type: 'PhotoCarousel', props: { peekPercent: 150 }, photos },
        { type: 'PhotoPanorama', props: { peekPercent: 20 }, photos },
    ]);

    assert.equal(peek.initialSlide, 1);
    assert.equal(peek.peekPercent, 20);
    assert.equal('peekPercent' in none, false);
    assert.equal(clamped.peekPercent, 90);
    assert.equal('peekPercent' in panorama, false);
    assert.equal(albumBlocksToPageBlocks([peek])[0].props.peekPercent, 20);
});

test('mobile album media is full bleed while captions keep the content gutter', () => {
    const albumPage = readProjectFile('src/pages/[folder]/[album].astro');
    const devTool = readDevToolSource();
    const layout = readProjectFile('src/layouts/Layout.astro');

    assert.match(albumPage, /@media \(max-width: 767px\)[\s\S]*?--album-mobile-gutter:\s*1rem/);
    assert.match(
        albumPage,
        /\.album-content > :global\(\.row-wrapper\),[\s\S]*?\.album-content > :global\(\.carousel-section\)[\s\S]*?margin-inline:\s*calc\(0rem - var\(--album-mobile-gutter\)\)/,
    );
    assert.match(
        albumPage,
        /:global\(\.carousel-section > \.photo-caption\)[\s\S]*?padding-inline:\s*var\(--album-mobile-gutter\)/,
    );
    assert.match(
        albumPage,
        /:global\(\.carousel-track\)[\s\S]*?--carousel-edge:\s*0px;[\s\S]*?scroll-padding-inline:\s*0/,
    );
    assert.match(
        albumPage,
        /:global\(\.carousel-track > \*\)[\s\S]*?flex-basis:\s*100%;[\s\S]*?opacity:\s*1;[\s\S]*?transform:\s*none/,
    );
    assert.match(
        albumPage,
        /@media \(min-width: 640px\) and \(max-width: 767px\)[\s\S]*?--album-mobile-gutter:\s*2rem/,
    );
    assert.match(
        devTool,
        /@media \(max-width: 767px\)[\s\S]*?\.dev-page-structure-preview \.carousel-track::before,[\s\S]*?\.dev-preview-as-carousel > \.photo-row::after[\s\S]*?display:\s*none/,
    );
    assert.match(
        devTool,
        /@media \(max-width: 767px\)[\s\S]*?\.dev-page-structure-preview \.carousel-track > \*,[\s\S]*?flex:\s*0 0 100% !important;[\s\S]*?opacity:\s*1;[\s\S]*?transform:\s*none/,
    );
    assert.match(
        layout,
        /@media \(max-width: 767px\)[\s\S]*?:root\s*\{[\s\S]*?scrollbar-gutter:\s*auto/,
    );
});

test('tagged photos reveal tags without a grey image overlay on hover or touch', () => {
    const photoTags = readProjectFile('src/components/PhotoTags.astro');
    const devTool = readDevToolSource();

    assert.match(photoTags, /:global\(:hover\) > \.tags-overlay\s*\{\s*opacity:\s*1;\s*\}/);
    assert.match(photoTags, /:global\(\.show-info\) > \.tags-overlay\s*\{\s*opacity:\s*1;\s*\}/);
    assert.doesNotMatch(
        devTool,
        /\.photo-wrapper:hover \.tags-overlay,[\s\S]*?\.photo-wrapper\.show-info \.tags-overlay\s*\{[^}]*background:/,
    );
    assert.doesNotMatch(
        devTool,
        /\.dev-block-overlay\.dev-tag-mode \.tags-overlay\s*\{[^}]*background:/,
    );
});

test('media block type chooser keeps abbreviated trigger and expands with full lowercase labels', () => {
    const devTool = readDevToolSource();

    assert.match(
        devTool,
        /dev-inline-margin-control[\s\S]*?dev-inline-block-type-control has-data[\s\S]*?\['Row', 'row'\][\s\S]*?\['PhotoCarousel', 'carousel'\][\s\S]*?\['PhotoPanorama', 'panorama'\]/,
    );
    assert.match(devTool, /\.dev-page-inline-add-zone \.dev-inline-block-type-options\s*\{[\s\S]*?flex-direction: row;/);
    assert.match(devTool, /const mediaBlockLabel = [\s\S]*?'row'[\s\S]*?'carousel'[\s\S]*?'panorama'/);
    assert.match(devTool, /const mediaBlockAbbreviation = [\s\S]*?'R'[\s\S]*?'C'[\s\S]*?'P'/);
    assert.match(devTool, /dev-inline-block-type-current[\s\S]*?\$\{mediaBlockAbbreviation\(displayedMediaType\)\}/);
    assert.match(devTool, /stageBlockType\(option\.dataset\.blockMode as MediaBlockType\)/);
    assert.match(devTool, /pendingBlockTypeChanges\.set\(typeChangeKey/);
    assert.match(devTool, /target\.type = change\.targetType/);
    assert.match(devTool, /pendingBlockTypeChanges\.size > 0/);
    assert.match(devTool, /const updateBlockTypePreview = \(/);
    assert.match(devTool, /updateBlockTypePreview\(targetMode, matchesFile\)/);
    assert.match(devTool, /\.dev-preview-as-carousel > \.photo-row[\s\S]*?scroll-snap-type: x mandatory/);
    assert.match(devTool, /\.dev-preview-as-row > \.carousel-track[\s\S]*?overflow: visible/);
    assert.match(devTool, /dev-preview-carousel-dots/);
    assert.match(devTool, /image\.naturalWidth \/ image\.naturalHeight/);
    assert.match(devTool, /restoreOriginalLayout\(\)/);
    assert.match(devTool, /const effectiveMargin = blockMargin \|\| cssDefaultMargin\(\)/);
    assert.match(devTool, /if \(isCarouselLikeType\(targetType\)\) \{\s*if \(index > 0\) required\.add\(index - 1\);\s*required\.add\(index\)/);
    assert.match(devTool, /updateBlockTypePreview\(targetMode, matchesFile\);\s*reconcileAutomaticBlockMargins\(\)/);
    assert.match(devTool, /dev-preview-as-panorama/);
    assert.match(devTool, /dev-preview-panorama-controls/);
    assert.match(devTool, /dev-preview-as-panorama\[data-dev-preview-panorama-view="panorama"\]:hover \.tags-overlay/);
    assert.match(
        devTool,
        /updateMarginPreview\(findPendingMarginEntry\(\)\?\.\[1\]\.blockMargin \|\| originalBlockMargin\)/,
    );
    assert.match(devTool, /\.dev-block-toolbar \.dev-inline-block-type-control \{ --dev-toolbar-order: 4; \}/);
    assert.match(
        devTool,
        /\.dev-block-toolbar \.dev-toolbar-btn:not\(\.has-data\):not\(\.has-pending\),[\s\S]*?display: none;[\s\S]*?order: 0;/,
    );
    assert.match(
        devTool,
        /\.dev-block-overlay:hover > \.dev-block-toolbar \.dev-toolbar-btn,[\s\S]*?display: flex;/,
    );
    assert.match(devTool, /blockTypeControl\?\.classList\.toggle\('has-pending', !matchesFile\)/);
    assert.match(
        devTool,
        /blockElement\.addEventListener\('click',[\s\S]*?dev-preview-as-carousel[\s\S]*?slide\.hasAttribute\('data-active'\)[\s\S]*?event\.preventDefault\(\);\s*event\.stopImmediatePropagation\(\);[\s\S]*?track\.scrollTo/,
    );
});

test('Page Manager leaves block creation and destructive actions to inline controls', () => {
    const devTool = readDevToolSource();

    assert.doesNotMatch(devTool, /block-add-photos|block-delete|initial-slide-btn|block-toggle/);
    assert.doesNotMatch(devTool, /dev-pm-native-photo-picker|openInlineBlockMenu|insertBlockAt/);
    assert.doesNotMatch(devTool, /data-page-gap-index="\$\{bIdx \+ 1\}" title="Add block here"/);
    assert.match(devTool, /data-page-gap-index="\$\{bIdx \+ 1\}" title="Move here"/);
});

test('pending layout and tag controls share the Edit blocks save state', () => {
    const devTool = readDevToolSource();

    assert.match(
        devTool,
        /\.dev-toolbar-btn\.has-pending,\s*\.dev-inline-margin-control\.has-pending\s*\{[\s\S]*?background: rgba\(234, 179, 8, 0\.9\)|\.dev-inline-block-type-control\.has-pending\s*\{[\s\S]*?background: rgba\(234, 179, 8, 0\.9\)/,
    );
    assert.match(
        devTool,
        /\.dev-save-btn\.has-pending,\s*\.dev-tag-toggle\.has-pending\s*\{[\s\S]*?background: rgba\(234, 179, 8, 0\.9\)/,
    );
    assert.match(devTool, /captionButton\?\.classList\.toggle\('has-pending', !matchesFile\)/);
    assert.match(devTool, /textButton\?\.classList\.toggle\('has-pending', !matchesFile\)/);
    assert.match(devTool, /marginControl\.classList\.toggle\('has-pending', !matchesFile\)/);
    assert.match(devTool, /tagToggle\.classList\.toggle\('has-pending', hasPendingTags\)/);
    assert.match(devTool, /saveBtn\.classList\.toggle\('has-pending', hasPendingEdits\)/);
    assert.match(devTool, /const savePendingChanges = async \(\) =>/);
    assert.doesNotMatch(devTool, /const savePendingTagChangesOnly = async/);
    assert.doesNotMatch(devTool, /const savePendingBlockChangesOnly = async/);
    assert.match(devTool, /let pendingLayoutChange: PendingPageStructureChange \| null = null;/);
    assert.match(devTool, /const block = toolbar\.closest<HTMLElement>\('\[data-dev-block\]'\)/);
});

test('pending inline edits warn before full loads and Astro page transitions', () => {
    const devTool = readDevToolSource();

    assert.match(
        devTool,
        /const hasPendingBlockChanges = \(\) => \([\s\S]*?pendingCaptionChanges\.size > 0[\s\S]*?pendingTextChanges\.size > 0[\s\S]*?pendingBlockMarginChanges\.size > 0[\s\S]*?pendingBlockTypeChanges\.size > 0[\s\S]*?pendingLayoutChange !== null[\s\S]*?const hasPendingChanges = \(\) => hasPendingTagChanges\(\) \|\| hasPendingBlockChanges\(\);/,
    );
    assert.match(devTool, /window\.addEventListener\('beforeunload', handlePendingBeforeUnload\)/);
    assert.match(devTool, /event\.preventDefault\(\);\s*\(event as any\)\.returnValue = ''/);
    assert.match(devTool, /document\.addEventListener\('astro:before-preparation', handlePendingBeforePreparation\)/);
    assert.match(
        devTool,
        /const handlePendingBeforePreparation[\s\S]*?if \(pendingSaveInProgress \|\| !hasPendingChanges\(\)\) return;[\s\S]*?event\.preventDefault\(\)/,
    );
    assert.match(devTool, /pendingSaveInProgress = true;\s*updateSaveButtonState\(true\)/);
    assert.match(devTool, /const blocksSaved = tagsSaved && await savePendingPageChanges\(albumSlug\);\s*pendingSaveInProgress = false/);
});

test('Page Manager and inline block controls share one pending layout draft', () => {
    const devTool = readDevToolSource();

    assert.match(devTool, /type PendingPageStructureChange = \{[\s\S]*?draft: PageStructureDraft;[\s\S]*?imports: File\[\]/);
    assert.match(devTool, /pendingLayoutChange !== null/);
    assert.match(devTool, /pendingLayoutChange = \{\s*albumSlug,\s*draft: JSON\.parse\(JSON\.stringify\(draft\)\),\s*imports: \[\.\.\.pendingPageImports\]/);
    assert.match(devTool, /structureChange\?\.imports\.forEach\(\(file\) => form\.append\('photos', file, file\.name\)\)/);
    assert.match(devTool, /removeLocal: structureChange\?\.draft\.removeLocal \|\| \[\]/);
    assert.match(devTool, /renderPendingPageStructure\(albumSlug, pendingLayoutChange\.draft, pendingLayoutChange\.imports\)/);
    assert.match(devTool, /type: 'Text',[\s\S]*?__devKey: `pending-\$\{crypto\.randomUUID\(\)\}`,[\s\S]*?props: \{ blockMargin: '1\.5rem' \}/);
    assert.match(devTool, /text\.style\.marginBottom = props\.blockMargin \|\| props\.mb \|\| '0\.5rem'/);
    assert.doesNotMatch(devTool, /const confirmHandler = async \(\) => \{[\s\S]{0,1500}?fetch\("\/api\/save-page-manager"/);
});

test('layout mode keeps block controls and order controls in one editing session', () => {
    const devTool = readDevToolSource();

    assert.match(devTool, /type AlbumEditMode = 'blocks' \| 'tags';/);
    assert.match(devTool, /const canStartEditMode = \(_target: AlbumEditMode\) => !pendingSaveInProgress;/);
    assert.match(devTool, /if \(!canStartEditMode\('blocks'\)\) return;/);
    assert.match(devTool, /const setLayoutEditMode = \(enabled: boolean\) => \{[\s\S]*?setBlockEditMode\(enabled\);[\s\S]*?setOrderEditMode\(enabled\);/);
    assert.match(devTool, /const updateEditModeAvailability = \(isSaving = pendingSaveInProgress\) =>/);
    assert.match(devTool, /\['dev-save-btn', 'dev-tag-toggle'\]\.forEach/);
    assert.match(devTool, /control\.classList\.remove\('dev-edit-mode-hidden'\)/);
    assert.match(devTool, /control\.classList\.toggle\('dev-edit-mode-unavailable', isSaving\)/);
    assert.match(devTool, /if \(control instanceof HTMLButtonElement\) control\.disabled = isSaving;/);
    assert.match(devTool, /\.dev-edit-mode-hidden\s*\{\s*display: none !important;/);
    assert.match(devTool, /\.dev-gear-btn\.dev-edit-mode-unavailable,[\s\S]*?pointer-events: none;/);
    assert.match(devTool, /document\.addEventListener\('keydown', pageManagerKeydownHandler\)/);
    assert.match(devTool, /document\.removeEventListener\('keydown', pageManagerKeydownHandler\)/);
});

test('inline order mode exposes manager, leveled moves, and cross-block photo grouping', () => {
    const devTool = readDevToolSource();

    assert.match(devTool, /const orderButton = document\.getElementById\('dev-save-btn'\);/);
    assert.match(devTool, /setOrderEditMode\(true\);/);
    assert.match(devTool, /managerButton\.title = 'Open order manager'/);
    assert.match(devTool, /managerButton\.innerHTML = ICONS\.order/);
    assert.match(devTool, /\.dev-order-actions\s*\{[\s\S]*?gap: 0\.75rem;/);
    assert.match(devTool, /createPhotoActionButton\('merge', 'Merge selected photos', ICONS\.mergeArrows\)/);
    assert.match(devTool, /createPhotoActionButton\('split', 'Split selected photos', ICONS\.splitArrows\)/);
    assert.match(devTool, /const createBlocksFromInlineOrderSelection = async/);
    assert.match(devTool, /const triggerInlinePhotoAction = \(action: Exclude<InlineOrderPhotoAction, null>\) =>/);
    assert.match(devTool, /button\.addEventListener\('click', \(\) => triggerInlinePhotoAction\(action\)\)/);
    assert.match(devTool, /const minimumSelection = action === 'merge' \? 2 : 1;/);
    assert.match(devTool, /inlineOrderSelectedPhotoNames\.size < minimumSelection/);
    assert.match(devTool, /selectedPhotos\.length < minimumSelection/);
    assert.match(devTool, /const hasSelection = isActive && inlineOrderSelectedPhotoNames\.size > 0;/);
    assert.match(devTool, /button\.innerHTML = hasSelection \? ICONS\.check : icon;/);
    assert.match(devTool, /if \(inlineOrderPhotoAction === action\) \{\s*if \(inlineOrderSelectedPhotoNames\.size === 0\) \{\s*clearInlineOrderInteraction\(\);\s*return;/);
    assert.match(devTool, /action === 'merge'\s*\? \[\{ type: 'Row'/);
    assert.match(devTool, /let inlineOrderMove: InlineOrderMove \| null = null;/);
    assert.match(devTool, /inlineOrderInteractionAbortController\?\.abort\(\)/);
    assert.match(devTool, /signal: interactionAbortController\.signal/);
    assert.match(devTool, /const clearInlineOrderInteraction = \(\) =>/);
    assert.match(devTool, /const cancelInlineOrderMove = \(\) => \{\s*if \(!inlineOrderMove\) return false;\s*inlineOrderMove = null;/);
    assert.match(devTool, /if \(cancelInlineOrderMove\(\)\) \{\s*event\.preventDefault\(\);/);
    assert.match(devTool, /const updateInlineFocusedActionState = \(\) =>/);
    assert.match(devTool, /html\.dev-inline-focused-action \.dev-page-inline-add-zone,[\s\S]*?\.dev-block-toolbar[\s\S]*?display: none !important;/);
    assert.match(devTool, /if \(activeTagMode\) return;\s*document\.querySelectorAll<HTMLElement>\('\.album-content \[data-dev-block\] \.photo-wrapper'\)/);
    assert.match(devTool, /const startInlineBlockPhotoAction = \([\s\S]*?clearInlineOrderInteraction\(\);/);
    assert.match(devTool, /wrapper\.addEventListener\('click', \(event\) => \{\s*if \(\(event\.target as HTMLElement\)\.closest\('\.dev-tag-edit-btn, \.tag-link'\)\) return;\s*if \(activeInlineBlockAction\) return;/);
    // Repeated clicks widen the selection; the drop target follows the selected level.
    assert.match(devTool, /level: 'photo', photoName, blockKey \} : \{ level: 'block', blockKey \}/);
    assert.match(devTool, /current\.level === 'photo' && wrapper && inlineOrderColumnOf\(wrapper\)[\s\S]*?level: 'column'/);
    assert.match(devTool, /inlineOrderMove = current\.level === 'block' \? null : \{ level: 'block', blockKey \};/);
    assert.match(devTool, /\(move\.level === 'column' && !isRow\)\) return null;/);
    assert.match(devTool, /const direction: MoveDirection = !isRow \|\| Math\.abs\(dx\) >= Math\.abs\(dy\)/);
    assert.match(devTool, /movePageBlock\(page\.draft\.blocks, move\.blockKey, drop\.targetBlockKey/);
    assert.match(devTool, /movePagePhotos\(\s*page\.draft\.blocks,\s*\{ level: move\.level, photoName: move\.photoName \}/);
    assert.match(devTool, /\.dev-order-drop-indicator\s*\{[\s\S]*?pointer-events: none;/);
    assert.doesNotMatch(devTool, /dev-order-block-move-zone|moveInlineOrderPhoto|inlineOrderMoveBlockKey/);
    assert.match(devTool, /dev-order-photo-selected[\s\S]*?outline: 3px solid #16a34a/);
    assert.match(devTool, /openPageManager\(true\)/);
});

test('inline editor provides F1 tag, F2 merge, and F3 split shortcuts', () => {
    const devTool = readDevToolSource();

    assert.match(devTool, /target\?\.closest\('dialog, input, textarea, select, \[role="textbox"\]'\)/);
    assert.match(devTool, /activeBlockEditMode[\s\S]*?activeOrderMode[\s\S]*?!isEditingText/);
    assert.match(devTool, /event\.key === 'F1'[\s\S]*?toggleInlineTagMode\(\)/);
    assert.match(devTool, /event\.key === 'F2'[\s\S]*?triggerInlinePhotoAction\('merge'\)/);
    assert.match(devTool, /event\.key === 'F3'[\s\S]*?triggerInlinePhotoAction\('split'\)/);
});

test('copied tags paste directly on right click and Escape clears the copy state', () => {
    const devTool = readDevToolSource();

    assert.match(devTool, /let copiedTag: MountainTagRef \| null = null;/);
    assert.match(devTool, /const setCopiedTag = \(tag: MountainTagRef \| null\) =>/);
    assert.match(devTool, /html\.dev-tag-copy-active[\s\S]*?cursor: url\("data:image\/svg\+xml/);
    assert.match(devTool, /fill='%23facc15'/);
    assert.match(devTool, /M12 4v6M12 14v6M4 12h6M14 12h6/);
    assert.match(devTool, /const pasteCopiedTagAtPointer = \(e: MouseEvent, wrapper: HTMLElement\) =>/);
    assert.match(devTool, /if \(pasteCopiedTagAtPointer\(e as MouseEvent, wrapper as HTMLElement\)\) return;/);
    assert.match(devTool, /setCopiedTag\(tag\);/);
    assert.match(devTool, /if \(activeTagMode && copiedTag\) \{[\s\S]*?setCopiedTag\(null\);/);
});

test('page-level add controls expose every block gap and insert at the selected gap', () => {
    const devTool = readDevToolSource();

    assert.match(devTool, /\.dev-page-inline-add-zone--before/);
    assert.match(devTool, /\.dev-page-inline-add-menu\s*\{[\s\S]*?position: fixed;/);
    assert.match(devTool, /blocks\[0\]\.appendChild\(createAddZone\(0, true\)\)/);
    assert.match(devTool, /blocks\.forEach\(\(block, index\) => block\.appendChild\(createAddZone\(index \+ 1, false, block\)\)\)/);
    assert.match(devTool, /page\.draft\.blocks\.splice\(insertIndex, 0, newBlock\)/);
    assert.match(devTool, /openDirectBlockMenu\(\s*button,\s*insertIndex,/);
    assert.match(devTool, /dev-inline-margin-control, \.dev-inline-block-type-control/);
});

test('pending Text presentation follows its block identity after structure reordering', () => {
    const devTool = readDevToolSource();

    assert.match(devTool, /block\.__devKey \|\|= `persisted-\$\{index\}`/);
    assert.match(devTool, /text\.dataset\.devBlockKey = block\.__devKey/);
    assert.match(devTool, /const textIdentityMatches = \(change: PendingTextChange\) => \([\s\S]*?change\.blockKey === blockKey[\s\S]*?change\.originalText === fileText/);
    assert.match(devTool, /const stagedText = findPendingTextEntry\(\)\?\.\[1\]/);
    assert.match(devTool, /appendPendingRichText\(textContent, text\)/);
    assert.match(devTool, /const \{ __devKey: _devKey, \.\.\.persistedBlock \} = block/);
});

test('pending layout rendering restores breadcrumb anchors', () => {
    const devTool = readDevToolSource();
    const albumPage = readProjectFile('src/pages/[folder]/[album].astro');

    assert.match(devTool, /albumContent\.replaceChildren\(fragment\);\s*document\.dispatchEvent\(new CustomEvent\('album:content-replaced'\)\);/);
    assert.match(albumPage, /let cleanupBreadcrumbs = initAlbumBreadcrumbs\(\);/);
    assert.match(
        albumPage,
        /document\.addEventListener\("album:content-replaced", \(\) => \{\s*cleanupBreadcrumbs\?\.\(\);\s*cleanupBreadcrumbs = initAlbumBreadcrumbs\(\);/,
    );
    // The active link must carry the exact value its CSS selector matches.
    assert.match(albumPage, /link\.setAttribute\("data-active", String\(isActive\)\)/);
    assert.match(albumPage, /\.album-breadcrumb-link\[data-active="true"\]/);
});

test('a newly added Text block immediately opens its editor', () => {
    const devTool = readDevToolSource();

    assert.match(devTool, /let pendingTextBlockEditorKey: string \| null = null;/);
    assert.match(devTool, /if \(type === 'Text'\) pendingTextBlockEditorKey = newBlock\.__devKey;/);
    assert.match(
        devTool,
        /if \(isTextBlock && pendingTextBlockEditorKey === blockKey\) \{\s*pendingTextBlockEditorKey = null;\s*openInlineTextEditor\(\);\s*\}/,
    );
});

test('persistent toolbar controls match the resting appearance of hovered empty controls', () => {
    const devTool = readDevToolSource();

    assert.match(
        devTool,
        /\.dev-toolbar-btn\.has-data\s*\{[\s\S]*?background: rgba\(255,255,255,0\.2\);[\s\S]*?border-color: rgba\(255,255,255,0\.3\);[\s\S]*?color: white;/,
    );
    assert.match(
        devTool,
        /\.dev-inline-margin-control\.has-data\s*\{[\s\S]*?background: rgba\(255,255,255,0\.2\);[\s\S]*?border-color: rgba\(255,255,255,0\.3\);/,
    );
    assert.match(devTool, /\.dev-toolbar-btn\.has-data:hover[\s\S]*?background: rgba\(59, 130, 246, 0\.8\)/);
    assert.match(devTool, /\.dev-inline-margin-control\.has-data:hover[\s\S]*?background: rgba\(59, 130, 246, 0\.8\)/);
});

test('direct caption editor uses a fixed four-line field with aligned controls', () => {
    const devTool = readDevToolSource();

    assert.match(
        devTool,
        /<textarea class="dev-inline-caption-text" rows="4" wrap="soft"/,
    );
    assert.match(devTool, /grid-template-rows: repeat\(3, minmax\(0, 1fr\)\)/);
    assert.doesNotMatch(devTool, /block-caption-toggle|dev-pm-caption-editor/);
});

test('block captions and Text content open their direct editors on double click', () => {
    const devTool = readDevToolSource();

    assert.match(devTool, /blockElement\.addEventListener\('dblclick', \(event\) =>/);
    assert.match(
        devTool,
        /target\.closest\('\.text-block__content'\)[\s\S]*?content\.parentElement !== blockElement[\s\S]*?openInlineTextEditor\(\)/,
    );
    assert.match(
        devTool,
        /target\.closest\('\.photo-caption'\)[\s\S]*?caption\.parentElement !== blockElement[\s\S]*?openInlineCaptionEditor\(\)/,
    );
});

test('all remaining spacing inputs use unitless rem values', () => {
    const devTool = readDevToolSource();

    for (const className of ['dev-inline-margin-input']) {
        assert.match(
            devTool,
            new RegExp(`class="${className}" type="number"`),
        );
    }
    assert.match(devTool, /class="dev-album-metadata-margin" type="number"/);
    assert.match(devTool, /gap: remValueFromInput\(defaultMarginValue\) \|\| undefined/);
    assert.doesNotMatch(devTool, /block-margin-caption/);
});

test('tag and photo-caption APIs persist metadata only through Album manifests', () => {
    const getData = readProjectFile('src/dev-api/get-data.ts');
    const saveTags = readProjectFile('src/dev-api/save-tags.ts');
    const editCaption = readProjectFile('src/dev-api/edit-caption.ts');
    const mountainCover = readProjectFile('src/dev-api/mountain-cover.ts');
    const routes = [getData, saveTags, editCaption, mountainCover];

    for (const source of routes) {
        assert.doesNotMatch(source, /src\/album-tags|\/src\/album-tags/);
        assert.doesNotMatch(source, /body\.(?:path|filePath|manifestPath)/);
    }
    assert.match(getData, /readAllAlbumManifestFiles/);
    assert.match(saveTags, /replaceAlbumPhotoTags/);
    assert.match(saveTags, /parseTagMapInput/);
    assert.ok(
        saveTags.indexOf('normalizedTagMap = parseTagMapInput(tagsMap)')
            < saveTags.indexOf('readAlbumManifestFile(cwd'),
        'untrusted tagsMap must be parsed before touching a manifest',
    );
    assert.ok(
        saveTags.indexOf('await replaceAlbumPhotoTags') < saveTags.indexOf('await writeMountainMap'),
        'photo tags must validate and persist before creating mountain metadata',
    );
    assert.match(editCaption, /updatePhotoCaption/);
    assert.match(editCaption, /filename/);
    assert.match(editCaption, /typeof body\.caption !== ['"]string['"]/);
    assert.doesNotMatch(editCaption, /blockIndex|src\/content\/albums|Row\|PhotoCarousel/);
    assert.match(mountainCover, /readAlbumManifestFile/);
    assert.match(mountainCover, /writeMountainMap/);
});

test('cover and folder-order APIs persist only through Album manifests', () => {
    const saveCover = readProjectFile('src/dev-api/save-album-cover.ts');
    const saveOrder = readProjectFile('src/dev-api/save-folder-order.ts');
    const getFolder = readProjectFile('src/dev-api/get-folder-structure.ts');
    const devTool = readDevToolSource();
    const folderPage = readProjectFile('src/pages/[folder]/index.astro');

    assert.match(saveCover, /updateAlbumCover/);
    assert.doesNotMatch(saveCover, /getAlbumBySlug/);
    assert.match(saveCover, /validateAlbumSlug/);
    assert.match(saveCover, /isRecord/);
    assert.match(saveOrder, /reorderFolderAlbums/);
    assert.match(saveOrder, /isRecord/);
    assert.match(getFolder, /readAllAlbumManifestFiles/);
    for (const source of [saveCover, saveOrder, getFolder]) {
        assert.doesNotMatch(source, /album-frontmatter|_order\.json|getCollection\(['"]albums['"]\)/);
        assert.doesNotMatch(source, /src\/content\/albums|\.mdx/);
    }
    assert.doesNotMatch(devTool, /const storedKey = sourceAlbum === state\.albumSlug/);
    assert.match(devTool, /settleCoverSave\(persisted, result/);
    assert.match(devTool, /settleCoverSave\(persisted, null\)/);
    assert.match(devTool, /Unable to reach cover save API/);
    assert.match(folderPage, /data-cover-key=\{resolvedCoverKey\}/);
    const picker = readProjectFile('src/dev-api/get-r2-cover-assets.ts');
    assert.match(picker, /createCoverPickerInventory/);
    assert.doesNotMatch(picker, /readdirSync|\br2Root\b/);
});

test('Mountain data uses one canonical schema and validated read boundaries', () => {
    const mountains = readProjectFile('src/lib/mountains/catalog.ts');
    const files = readProjectFile('src/lib/mountains/files.ts');
    const profile = readProjectFile('src/components/MountainProfile.astro');
    const tagPage = readProjectFile('src/pages/yama/tags/[map]/[tag].astro');

    assert.match(mountains, /parseMountainMapSource/);
    assert.match(files, /parseMountainMapSource/);
    assert.doesNotMatch(mountains, /\.\/editor|EditableMountain/);
    assert.doesNotMatch(files, /\.\/editor|EditableMountain/);
    assert.match(
        profile,
        /import type \{ Mountain \} from ["']\.\.\/lib\/mountains\/schema/,
    );
    assert.doesNotMatch(profile, /export type Mountain(?:Location)?\b/);
    assert.doesNotMatch(tagPage, /mountainsData as Mountain\[\]/);
});

test('Mountain region writes validate against the proposed region set', () => {
    const regions = readProjectFile('src/dev-api/mountain-regions.ts');

    assert.match(
        regions,
        /const proposedRegionIds = new Set\(Object\.keys\(config\.regions\)\)/,
    );
    assert.match(
        regions,
        /createMountainMapProposal\(\s*body\.map,\s*mountains,\s*proposedRegionIds/s,
    );
    assert.match(
        regions,
        /createAllMountainMapProposals\(\s*mountains,\s*proposedRegionIds/s,
    );
    assert.match(
        regions,
        /getMountainRegionReferences\(mountains, id\)[\s\S]*affectedMountains\.length > 0[\s\S]*}, 409\);[\s\S]*delete config\.regions\[id\]/,
    );
});

test('Mountain region config and records share one source transaction', () => {
    const regions = readProjectFile('src/dev-api/mountain-regions.ts');

    assert.match(regions, /commitTextFiles/);
    assert.match(regions, /createMountainMapProposal/);
    assert.match(regions, /createAllMountainMapProposals/);
    assert.match(
        regions,
        /commitTextFiles\(\[\s*configProposal\(configFile, config\),[\s\S]*createMountainMapProposal/,
    );
    assert.match(
        regions,
        /commitTextFiles\(\[\s*configProposal\(configFile, config\),\s*\.\.\.\(await createAllMountainMapProposals/,
    );
    assert.doesNotMatch(regions, /Promise\.all\(\[\s*writeConfig/);
});

test('map removal validates Mountains against persisted map regions', () => {
    const maps = readProjectFile('src/dev-api/mountain-maps.ts');

    assert.match(maps, /readMountainMap/);
    assert.doesNotMatch(maps, /MAP_REGIONS/);
    assert.doesNotMatch(maps, /parseMountainMapSource/);
});

test('Layout delegates footer and development tool rendering boundaries', () => {
    const layout = readProjectFile('src/layouts/Layout.astro');
    const siteFooter = readProjectFile('src/components/SiteFooter.astro');

    assert.match(
        layout,
        /import SiteFooter from ["']\.\.\/components\/SiteFooter\.astro["']/,
    );
    assert.match(
        layout,
        /import SiteDevTools from ["']\.\.\/components\/SiteDevTools\.astro["']/,
    );
    assert.match(layout, /<SiteFooter\s*\/>/);
    assert.match(layout, /<SiteDevTools\s*\/>/);
    assert.doesNotMatch(layout, /DevTool\.astro|MountainDevTool\.astro/);
    assert.doesNotMatch(layout, /\bfolderFooter\b|getFolderFooter/);
    assert.match(
        layout,
        /<head>[\s\S]*<link rel="alternate" type="application\/rss\+xml" title="RIVERBED RSS" href="\/rss\.xml" \/>[\s\S]*<\/head>/,
    );
    assert.match(
        siteFooter,
        /currentPath === ["']\/["'][\s\S]*<footer class="hidden pb-8 sm:block">[\s\S]*<RssLink \/>/,
    );
    assert.doesNotMatch(siteFooter, /rel="alternate"/);
});

test('Layout delegates navigation rendering and lifecycle ownership', () => {
    const layout = readProjectFile('src/layouts/Layout.astro');
    const navigationPath = new URL('../components/SiteNavigation.astro', import.meta.url);
    const siteNavigation = existsSync(navigationPath)
        ? readFileSync(navigationPath, 'utf8')
        : '';

    assert.match(
        layout,
        /import SiteNavigation from ["']\.\.\/components\/SiteNavigation\.astro["']/,
    );
    assert.match(layout, /<SiteNavigation\s*\/>[\s\S]*<main/);

    for (const ownedNavigationDetail of [
        /getAlbumSummaries/,
        /FOLDER_METADATA/,
        /menu-toggle/,
        /mobile-menu/,
        /initNavbar/,
    ]) {
        assert.doesNotMatch(layout, ownedNavigationDetail);
    }

    assert.match(siteNavigation, /getAlbumSummaries/);
    assert.match(siteNavigation, /FOLDER_METADATA/);
    assert.match(siteNavigation, /\.sort\(\(a, b\) => a\.order - b\.order\)/);
    assert.match(siteNavigation, /data-site-navigation/);
    assert.match(siteNavigation, /data-site-menu-toggle/);
    assert.match(siteNavigation, /data-site-mobile-menu/);
    assert.match(
        siteNavigation,
        /data-site-mobile-menu[\s\S]*<ThemeToggle class="ml-4 shrink-0" \/>\s*<RssLink class="ml-2 shrink-0" \/>[\s\S]*<\/nav>/,
    );
    assert.match(siteNavigation, /installPageLifecycle/);
    assert.match(siteNavigation, /new AbortController\(\)/);
    assert.match(
        siteNavigation,
        /<button[\s\S]*type="button"[\s\S]*aria-controls="mobile-menu"[\s\S]*aria-expanded="false"[\s\S]*>/,
    );
    assert.match(
        siteNavigation,
        /let menuOpen = !mobileMenu\.classList\.contains\("hidden"\)/,
    );
    assert.equal(
        (siteNavigation.match(/const setMenuOpen = \(open: boolean\)/g) ?? []).length,
        1,
    );
    assert.match(
        siteNavigation,
        /menuToggle\.setAttribute\("aria-expanded", String\(open\)\)/,
    );
    assert.equal(
        (siteNavigation.match(/aria-hidden="true"/g) ?? []).length,
        2,
    );
    assert.doesNotMatch(layout, /\.condensed-kanji\s*\{|\.mask-linear-right\s*\{|\.mask-none\s*\{/);
    assert.doesNotMatch(siteNavigation, /condensed-kanji/);
    assert.equal((siteNavigation.match(/<span class=\{folder\.labelClass\}>/g) ?? []).length, 2);
    assert.match(siteNavigation, /\\p\{Script=Han\}\/u\.test\(getFolderTitle\(slug\)\) \? "nav-label-cjk" : "nav-label-latin"/);
    assert.match(siteNavigation, /\.nav-label-cjk\s*\{\s*font-family:\s*"Noto Sans TC"[^}]*font-size:\s*0\.95em[^}]*letter-spacing:\s*-0\.03em/);
    assert.doesNotMatch(siteNavigation, /\.nav-label-latin\s*\{[^}]*letter-spacing/);
    assert.match(siteNavigation, /\.nav-label-latin\s*\{\s*font-family:\s*"Source Sans 3"[^}]*font-size:\s*1\.1em/);
    assert.match(layout, /import "@fontsource\/source-sans-3\/400\.css";/);
    assert.match(siteNavigation, /\.nav-label-descender\s*\{[^}]*top:\s*-0\.1em/);
    assert.match(siteNavigation, /\.mask-linear-right\s*\{/);
    assert.doesNotMatch(siteNavigation, /astro:after-swap/);
    assert.doesNotMatch(siteNavigation, /cloneNode|replaceChild/);
});

test('Layout delegates explicit content keyboard navigation targets and lifecycle ownership', () => {
    const layout = readProjectFile('src/layouts/Layout.astro');
    const row = readProjectFile('src/components/Row.astro');
    const homePage = readProjectFile('src/pages/index.astro');
    const folderPage = readProjectFile('src/pages/[folder]/index.astro');
    const navigationPath = new URL(
        '../components/ContentKeyboardNavigation.astro',
        import.meta.url,
    );
    const contentKeyboardNavigation = existsSync(navigationPath)
        ? readFileSync(navigationPath, 'utf8')
        : '';

    assert.match(
        layout,
        /import ContentKeyboardNavigation from ["']\.\.\/components\/ContentKeyboardNavigation\.astro["']/,
    );
    assert.match(layout, /<\/main>[\s\S]*<ContentKeyboardNavigation\s*\/>/);
    assert.doesNotMatch(layout, /ArrowRight|ArrowLeft/);
    assert.doesNotMatch(layout, /\.photo-row,\s*\.album-card|addEventListener\(["']keydown/);

    assert.match(contentKeyboardNavigation.trim(), /^<script>[\s\S]*<\/script>$/);
    assert.match(contentKeyboardNavigation, /installPageLifecycle/);
    assert.match(contentKeyboardNavigation, /new AbortController\(\)/);
    assert.match(contentKeyboardNavigation, /\[data-keyboard-navigation-target\]/);
    assert.match(
        contentKeyboardNavigation,
        /dialog, input, textarea, select, \[role='textbox'\]/,
    );
    assert.match(contentKeyboardNavigation, /\.isContentEditable/);
    assert.doesNotMatch(contentKeyboardNavigation, /astro:after-swap/);
    assert.match(contentKeyboardNavigation, /addEventListener\(["']keydown["'][\s\S]*signal: controller\.signal/);
    assert.match(contentKeyboardNavigation, /controller\.abort\(\)/);
    assert.doesNotMatch(
        contentKeyboardNavigation,
        /querySelectorAll[^;]*(?:\.album-card|\.folder-card|\.photo-row)/,
    );

    assert.match(
        row,
        /<div class="photo-row" data-photo-row data-keyboard-navigation-target>/,
    );
    assert.match(
        homePage,
        /class="album-card latest-post-card group"[\s\S]*data-catalog-card[\s\S]*data-keyboard-navigation-target/,
    );
    assert.match(
        homePage,
        /class="album-card folder-card group"[\s\S]*data-catalog-card[\s\S]*data-keyboard-navigation-target/,
    );
    assert.match(
        folderPage,
        /class="album-card group"[\s\S]*data-catalog-card[\s\S]*data-keyboard-navigation-target/,
    );
    assert.equal(
        (homePage.match(/data-keyboard-navigation-target/g) ?? []).length,
        (homePage.match(/data-catalog-card/g) ?? []).length,
    );
    assert.equal(
        (folderPage.match(/data-keyboard-navigation-target/g) ?? []).length,
        (folderPage.match(/data-catalog-card/g) ?? []).length,
    );
});

test('media behavior uses page-scoped lifecycle owners with deterministic cleanup', () => {
    const layout = readProjectFile('src/layouts/Layout.astro');
    const lightboxPath = new URL('../components/PhotoLightbox.astro', import.meta.url);
    const photoLightbox = existsSync(lightboxPath)
        ? readFileSync(lightboxPath, 'utf8')
        : '';
    const photo = readProjectFile('src/components/Photo.astro');
    const row = readProjectFile('src/components/Row.astro');
    const carousel = readProjectFile('src/components/PhotoCarousel.astro');
    const panorama = readProjectFile('src/components/PhotoPanorama.astro');
    const mountainProfile = readProjectFile('src/components/MountainProfile.astro');

    assert.match(
        layout,
        /import PhotoLightbox from ["']\.\.\/components\/PhotoLightbox\.astro["']/,
    );
    assert.match(layout, /<PhotoLightbox\s*\/>/);
    assert.doesNotMatch(
        layout,
        /PhotoSwipeLightbox|pswp-link|initDimensions|initPhotoSwipe|<script>/,
    );

    assert.match(photoLightbox.trim(), /^<script>[\s\S]*<\/script>$/);
    assert.match(photoLightbox, /PhotoSwipeLightbox/);
    assert.match(photoLightbox, /installPageLifecycle/);
    assert.match(photoLightbox, /\[data-photo-lightbox-link\]/);
    assert.match(photoLightbox, /if \(!links\.length\) return/);
    assert.match(photoLightbox, /if \(image\.naturalWidth && image\.naturalHeight\)/);
    assert.match(photoLightbox, /new AbortController\(\)/);
    assert.match(photoLightbox, /lightbox\.destroy\(\)/);

    assert.match(
        photo,
        /<a[\s\S]*class="pswp-link photo-frame block"[\s\S]*data-photo-lightbox-link/,
    );
    assert.match(photo, /data-pswp-width=\{width\}[\s\S]*data-pswp-height=\{height\}/);
    // The dev-only fallback lives with the dev tool so Photo emits no script inside rows or tracks.
    const photoFallback = readProjectFile('src/scripts/dev-tool/photo-fallback.ts');
    assert.doesNotMatch(photo, /<script/);
    assert.match(photoFallback, /installPageLifecycle/);
    assert.match(photoFallback, /new AbortController\(\)/);
    assert.match(photoFallback, /signal: controller\.signal/);
    assert.doesNotMatch(photoFallback, /astro:after-swap|initPhotoFallbacks\(\);/);

    assert.match(
        row,
        /<div class="photo-row" data-photo-row data-keyboard-navigation-target>/,
    );
    assert.match(row, /installPageLifecycle/);
    assert.match(row, /new AbortController\(\)/);
    assert.match(row, /\[data-photo-row\]/);
    assert.match(row, /signal: controller\.signal/);
    assert.doesNotMatch(row, /astro:after-swap|adjustRowHeights\(\);/);

    assert.match(carousel, /installPageLifecycle/);
    assert.match(carousel, /new AbortController\(\)/);
    assert.match(carousel, /observer\.disconnect\(\)/);
    assert.match(carousel, /clearTimeout/);
    assert.doesNotMatch(carousel, /astro:(?:before|after)-swap|initCarousels\(\);/);

    assert.match(panorama, /installPageLifecycle/);
    assert.match(panorama, /new AbortController\(\)/);
    assert.match(panorama, /resizeObservers\.forEach\(\(observer\) => observer\.disconnect\(\)\)/);
    assert.match(panorama, /frameIds\.forEach\(\(id\) => cancelAnimationFrame\(id\)\)/);
    assert.doesNotMatch(panorama, /astro:(?:before|after)-swap/);

    assert.match(mountainProfile, /installPageLifecycle/);
    assert.match(mountainProfile, /resizeObserver\.disconnect\(\)/);
    assert.match(mountainProfile, /panelObserver\.disconnect\(\)/);
    assert.match(mountainProfile, /cancelAnimationFrame/);
    assert.doesNotMatch(
        mountainProfile,
        /astro:after-swap|initMountainProfileSizing\(\);/,
    );
});

test('catalog routes share lifecycle-scoped card interactions', () => {
    const homePage = readProjectFile('src/pages/index.astro');
    const folderPage = readProjectFile('src/pages/[folder]/index.astro');
    const interactionsPath = new URL(
        '../components/CatalogCardInteractions.astro',
        import.meta.url,
    );
    const interactions = existsSync(interactionsPath)
        ? readFileSync(interactionsPath, 'utf8')
        : '';

    assert.match(
        homePage,
        /import CatalogCardInteractions from ["']\.\.\/components\/CatalogCardInteractions\.astro["']/,
    );
    assert.match(
        folderPage,
        /import CatalogCardInteractions from ["']\.\.\/\.\.\/components\/CatalogCardInteractions\.astro["']/,
    );

    for (const page of [homePage, folderPage]) {
        assert.equal(
            (page.match(/<CatalogCardInteractions\s*\/>/g) ?? []).length,
            1,
        );
        assert.match(page, /data-catalog-grid/);
        assert.match(page, /data-catalog-card/);
        assert.doesNotMatch(page, /astro:after-swap|initFolderCards|initAlbumCards/);
    }

    assert.match(
        homePage,
        /<div class="sm:-mt-2 pb-8" data-catalog-grid>[\s\S]*class="album-card latest-post-card group"[\s\S]*data-catalog-card[\s\S]*<nav[\s\S]*class="folders-grid"[\s\S]*class="album-card folder-card group"[\s\S]*data-catalog-card/,
    );
    assert.match(
        homePage,
        /<div class="album-cover photo-frame"[^>]*>[\s\S]*<div class="album-overlay">\s*(?:\{folder\.volume && \([\s\S]*?<\/svg>\s*\)\}\s*)?<h2 class="album-title">\{folder\.title\}<\/h2>/,
    );
    assert.match(
        folderPage,
        /<div class="albums-grid" data-catalog-grid[\s\S]*class="album-card group"[\s\S]*data-catalog-card/,
    );
    assert.match(interactions.trim(), /^<script>[\s\S]*<\/script>$/);
    assert.match(interactions, /installPageLifecycle/);
    assert.match(interactions, /root\.querySelectorAll[^;]*data-catalog-card/);
    assert.match(interactions, /const STAGGER_MS = 1500/);
    assert.match(interactions, /const ROUND_PAUSE_MS = 3000/);
    assert.match(interactions, /window\.setInterval/);
    assert.match(interactions, /clearInterval/);
    // Captions are always visible on touch devices, so a tap navigates directly.
    assert.doesNotMatch(interactions, /show-info|preventDefault|data-mobile-direct/);
    for (const page of [homePage, folderPage]) {
        assert.doesNotMatch(page, /show-info|data-mobile-direct/);
    }
    // Captions stay visible on every card, hover or not.
    for (const page of [homePage, folderPage]) {
        assert.doesNotMatch(page, /\.album-overlay[^{]*\{[^}]*opacity: 0/);
    }
    assert.doesNotMatch(
        interactions,
        /document\.querySelectorAll[^;]*\.album-card/,
    );
});

test('album blocks use native margin collapsing for predictable spacing', () => {
    const albumPage = readProjectFile('src/pages/[folder]/[album].astro');
    const carousel = readProjectFile('src/components/PhotoCarousel.astro');
    const text = readProjectFile('src/components/Text.astro');

    assert.match(
        albumPage,
        /\.album-content\s*\{[^}]*display:\s*flow-root;/,
    );
    assert.doesNotMatch(
        albumPage,
        /\.album-content\s*\{[^}]*display:\s*flex;/,
    );
    assert.match(
        carousel,
        /const finalMT = mt \|\| \(hasTopCaption \? captionMargin : undefined\);/,
    );
    assert.match(
        carousel,
        /const finalMB = mb \|\| blockMargin \|\| \(hasBottomCaption \? captionMargin : undefined\);/,
    );
    assert.match(
        albumPage,
        /\*:has\(\+ \.carousel-section:not\(\.dev-preview-as-row\)\)[\s\S]*?margin-bottom:\s*calc\(1\.5rem \* var\(--space-scale\)\)/,
    );
    assert.doesNotMatch(carousel, /["']2rem["']/);
    assert.match(text, /const finalBlockMargin = blockMargin \|\| mb \|\| '0\.5rem'/);
    assert.doesNotMatch(text, /\bmt\??:|margin-top:/);
});

test("covered client scripts do not retain after-swap initializers", () => {
    const paths = [
        "src/pages/[folder]/[album].astro",
        "src/pages/yama/tags/[map]/[tag].astro",
        "src/components/MountainTagGrid.astro",
        "src/components/DevTool.astro",
        "src/scripts/dev-tool/index.ts",
        "src/components/MountainDevTool.astro",
        "src/components/Photo.astro",
        "src/components/Row.astro",
        "src/components/PhotoCarousel.astro",
        "src/components/PhotoPanorama.astro",
        "src/components/MountainProfile.astro",
    ];

    for (const path of paths) {
        assert.doesNotMatch(
            readProjectFile(path),
            /addEventListener\(["']astro:after-swap/,
            path,
        );
    }

    const mountainTagPage = readProjectFile(
        "src/pages/yama/tags/[map]/[tag].astro",
    );
    const albumPage = readProjectFile("src/pages/[folder]/[album].astro");
    assert.match(albumPage, /data-album-page/);
    assert.match(
        albumPage,
        /installPageLifecycle\(document, \(\) => \{\s*const page = document\.querySelector<HTMLElement>\(\s*"\[data-album-page\]"/,
    );
    assert.match(
        mountainTagPage,
        /installPageLifecycle\(document, \(\) => \{\s*const page = document\.querySelector<HTMLElement>\(\s*"\.tag-page\[data-tag-name\]"/,
    );
    assert.match(
        mountainTagPage,
        /fetch\("\/api\/mountain-cover",[\s\S]*signal,[\s\S]*if \(signal\.aborted\) return;/,
    );
    assert.match(mountainTagPage, /cancelAnimationFrame\(scrollResetFrame\)/);
    assert.match(
        mountainTagPage,
        /cancelAnimationFrame\(frameId\);[\s\S]*setCoverScrollReset\(false\);/,
    );
    assert.match(
        mountainTagPage,
        /cancelAnimationFrame\(scrollResetFrame\);[\s\S]*setCoverScrollReset\(false\);/,
    );
    assert.match(
        mountainTagPage,
        /clearScrollResetHandles\(\);\s*scrollResetFrame = requestAnimationFrame/,
    );
    assert.match(
        mountainTagPage,
        /return \(\) => \{[\s\S]*candidate\.disabled = Boolean\([\s\S]*status\.textContent = "";/,
    );

    const mountainTagGrid = readProjectFile(
        "src/components/MountainTagGrid.astro",
    );
    assert.match(
        mountainTagGrid,
        /const markReady = \(\) => \{[\s\S]*if \(controller\.signal\.aborted\) return;/,
    );
    assert.match(
        mountainTagGrid,
        /delete image\.dataset\.contourLoading/,
    );
    assert.match(
        mountainTagGrid,
        /sortGroups\(\);\s*updateButtons\(\);\s*return \(\) =>/,
    );
});

test("mountain manager region picker browses on a row and assigns only on the pin", () => {
    const manager = readProjectFile("src/components/MountainDevTool.astro");

    // The trigger names the listed region; the pin marks the current mountain's.
    assert.match(
        manager,
        /regionTriggerLabel\.textContent = managerData\?\.regions\[filterRegionId\]\?\.label/,
    );
    // A family member stays in its family's region, so the list follows where it ends up.
    assert.match(
        manager,
        /const chooseRegion = \(regionId: string\) => \{\s*assignRegion\(regionId\);\s*filterRegion\(currentMountain \? listedRegionId\(currentMountain\) : regionId\);/,
    );
    assert.match(manager, /case "pin":\s*chooseRegion\(regionId\);/);
    // A row only lists its region, so browsing never moves the current mountain.
    assert.match(
        manager,
        /default:[^]*?closeRegionMenu\(true\);\s*showRegion\(regionId\);\s*\}/,
    );
});

test("mountain manager fills in a family member's region from its family", () => {
    const manager = readProjectFile("src/components/MountainDevTool.astro");

    assert.match(manager, /const regionId = familyRegionForMountain\(mountain\) \?\? \(/);
    assert.match(manager, /const region = family\?\.region \?\? state\.region;/);
    assert.match(
        manager,
        /const assignRegion = \(regionId: string\) => \{\s*const family = currentFamily\(\);\s*if \(family && regionId !== family\.region\)/,
    );
    assert.match(
        manager,
        /const suggestRegion = \(latitude: number, longitude: number\) => \{\s*const family = currentFamily\(\);/,
    );
});

test("mountain manager shows a family member the family contour, redrawn when its mountains change", () => {
    const manager = readProjectFile("src/components/MountainDevTool.astro");
    const preview = readProjectFile("src/dev-api/mountain-contour-preview.ts");

    assert.match(
        manager,
        /const familyPeaks = family \? familyContourPeaks\(family\) : \[\];\s*if \(family && familyPeaks\.length > 0\) \{\s*void showFamilyContour\(family, familyPeaks, cacheBust\);/,
    );
    assert.match(manager, /contourPreviewCentre = mountainFamilyCentre\(peaks\);/);
    assert.match(manager, /contourPreviewBoundary = mountainFamilyContourBoundary\(peaks\);/);
    assert.match(manager, /if \(familyContourIsSaved\(family, peaks\)\)/);
    assert.match(manager, /const eastMetres = \(xRatio - 0\.5\) \* contourPreviewBoundary;/);
    // Joining a family redraws the contour.
    assert.match(
        manager,
        /selectRegion\(family\.region\);\s*renderFamilyBadge\(\);\s*refreshContour\(false, true\);/,
    );
    assert.match(preview, /generateMountainFamilyContours\(\[\{ map, familyId: id \}\]/);
});

test("families list their mountains by height and stand in for them on the tag overview", () => {
    const profile = readProjectFile("src/components/MountainFamilyProfile.astro");
    const overview = readProjectFile("src/pages/yama/tags/index.astro");
    const viewer = readProjectFile("src/components/MountainViewer.astro");

    assert.match(
        profile,
        /\(right\.elevation \?\? Number\.NEGATIVE_INFINITY\) -\s*\(left\.elevation \?\? Number\.NEGATIVE_INFINITY\)/,
    );
    assert.match(profile, /\{sortedMembers\.map\(\(mountain\) => \(/);
    // Family members are left out and one card per family is added.
    assert.match(
        overview,
        /!mountain\.familyId \|\| !getMountainFamily\(mountain\.map, mountain\.familyId\)/,
    );
    assert.match(overview, /name: family\.name,\s*elevation: members\[0\]\.elevation/);
    // Contour markers are the location map's summit triangle.
    assert.match(viewer, /<path d=\{summitTrianglePath\(\{ x: 0, y: 0 \}, 10\)\} \/>/);
    assert.match(viewer, /fill: var\(--color-summit\);/);
});

test("location map names the page's own mountains on hover without linking them", () => {
    const map = readProjectFile("src/components/MountainMap.astro");

    assert.match(map, /data-map-marker\s+data-name=\{focusPeak\.name\}/);
    // Same zoom threshold as the other peaks.
    assert.match(
        map,
        /const peakAt = \(clientX: number, clientY: number\) => \{\s*if \(!peaksInteractive\(\)\) return null;[\s\S]*?for \(const peak of \[\.\.\.focusPeaks, \.\.\.peaks\]\)/,
    );
    assert.match(map, /canvas\.dataset\.peakHover = String\(Boolean\(peak\?\.href\)\);/);
    assert.match(map, /if \(peak\?\.href\) navigate\(peak\.href\);/);
    assert.match(map, /setActivePeak\(peak, peak\?\.href \? "tag" : "hover"\);/);
});

test("mountain manager survives consecutive development reloads after saving", () => {
    const manager = readProjectFile("src/components/MountainDevTool.astro");

    assert.doesNotMatch(
        manager,
        /dialog\.addEventListener\("close", clearPreservedManagerState\)/,
    );
    assert.match(
        manager,
        /closeButton\.addEventListener\("click",[\s\S]*?clearPreservedManagerState\(\);\s*dialog\.close\(\);/,
    );
    assert.match(
        manager,
        /dialog\.addEventListener\("cancel",[\s\S]*?clearPreservedManagerState\(\);\s*}\);/,
    );
    assert.doesNotMatch(manager, /setTimeout\(clearPreservedManagerState/);
    assert.doesNotMatch(
        manager,
        /sessionStorage\.removeItem\(REOPEN_MANAGER_KEY\);\s*button\.click\(\)/,
    );
    assert.equal(
        manager.match(/sessionStorage\.removeItem\(RESTORE_MANAGER_KEY\)/g)?.length,
        1,
    );
});

test("mountain manager follows the current tag page when reopened", () => {
    const manager = readProjectFile("src/components/MountainDevTool.astro");

    assert.match(
        manager,
        /const isBackgroundMountain = \(mountain: MountainRef\) => \{\s*const backgroundMountain = parseMountainTagPath\(location\.pathname\)/,
    );
    assert.match(
        manager,
        /if \(managerPagePathname !== location\.pathname\) \{\s*managerPagePathname = location\.pathname;\s*const mountain = pageMountain\(\);\s*if \(mountain\) loadMountain\(mountain\);/,
    );
});

test("album photo grid keeps the shared previous and next navigation visible", () => {
    const albumPage = readProjectFile("src/pages/[folder]/[album].astro");

    assert.match(
        albumPage,
        /<AlbumPagination previous=\{previousAlbum\} next=\{nextAlbum\} \/>/,
    );
    assert.doesNotMatch(
        albumPage,
        /\.album-page\[data-grid-active="true"\][\s\S]{0,160}:global\(\.album-pagination\)\s*\{[\s\S]{0,80}display:\s*none/,
    );
});

test('sliced panoramas open the lightbox from their visible slices instead of the hidden source', () => {
    const lightbox = readProjectFile('src/components/PhotoLightbox.astro');

    assert.match(lightbox, /addFilter\("thumbBounds"/);
    assert.match(lightbox, /closest<HTMLElement>\("\[data-single-photo-sliced\]"\)/);
    assert.match(lightbox, /section\.dataset\.view !== "panorama"\) return fade/);
    assert.match(lightbox, /\.photo-panorama-slice \.photo-wrapper/);
    assert.match(lightbox, /return \{ x: left, y: top, w: right - left \}/);
});

const row = (...cells) => ({
    type: 'Row',
    __devKey: cells.map((cell) => [].concat(cell).join('+')).join('|'),
    props: {},
    photos: cells.flatMap((cell, index) => Array.isArray(cell)
        ? cell.map((name) => ({ itemKey: name, column: `c-${cell[0]}-${index}` }))
        : [{ itemKey: cell }]),
});
const layout = (blocks) => blocks.map((block) => rowCells(block.photos)
    .map(({ start, end, column }) => {
        const names = block.photos.slice(start, end).map((photo) => photo.itemKey);
        return column ? `[${names.join(' ')}]` : names[0];
    })
    .join(' '));
let columnIds = 0;
const nextColumnId = () => `new-${columnIds += 1}`;

test('row cells group consecutive column members and dissolve singletons', () => {
    assert.deepEqual(rowCells([
        { itemKey: 'a', column: 'x' },
        { itemKey: 'b', column: 'x' },
        { itemKey: 'c', column: 'y' },
        { itemKey: 'd' },
    ]), [{ start: 0, end: 2, column: 'x' }, { start: 2, end: 3 }, { start: 3, end: 4 }]);
});

test('stored rows nest column cells and leave other blocks flat', () => {
    const blocks = pageBlocksToAlbumBlocks([
        row(['a', 'b'], 'c'),
        { type: 'PhotoCarousel', props: {}, photos: [{ itemKey: 'd', column: 'x' }, { itemKey: 'e', column: 'x' }] },
    ]);
    assert.deepEqual(blocks, [
        { type: 'Row', photos: [{ column: ['a', 'b'] }, 'c'] },
        { type: 'PhotoCarousel', photos: ['d', 'e'] },
    ]);
});

test('stored blocks round-trip through the Page Manager draft', () => {
    const stored = [
        { type: 'Text', align: 'left', size: 'title', text: 'Section' },
        { type: 'Row', caption: 'Pair', captionPosition: 'left top', photos: [{ column: ['a', 'b'] }, 'c', { column: ['d', 'e'] }] },
        { type: 'PhotoCarousel', blockMargin: '0.5rem', initialSlide: 1, photos: ['f', 'g'] },
        { type: 'PhotoPanorama', initialView: 'panorama', panoramaSlices: 2, photos: ['h'] },
    ];
    const draft = albumBlocksToPageBlocks(stored);

    assert.deepEqual(layout(draft.slice(1, 2)), ['[a b] c [d e]']);
    assert.deepEqual(pageBlocksToAlbumBlocks(draft), stored);
});

test('photo moves join rows sideways and columns vertically', () => {
    let blocks = [row('a', 'b'), row('c')];
    assert.equal(movePagePhotos(blocks, { level: 'photo', photoName: 'c' }, 'a', 'down', nextColumnId), true);
    assert.deepEqual(layout(blocks), ['[a c] b']);

    blocks = [row(['a', 'b'], 'c')];
    movePagePhotos(blocks, { level: 'photo', photoName: 'c' }, 'a', 'down', nextColumnId);
    assert.deepEqual(layout(blocks), ['[a c b]']);

    blocks = [row(['a', 'b'], 'c')];
    movePagePhotos(blocks, { level: 'photo', photoName: 'c' }, 'b', 'left', nextColumnId);
    assert.deepEqual(layout(blocks), ['c [a b]']);

    blocks = [row(['a', 'b'], 'c')];
    movePagePhotos(blocks, { level: 'photo', photoName: 'a' }, 'c', 'right', nextColumnId);
    assert.deepEqual(layout(blocks), ['b c a']);
});

test('column moves keep the stack sideways and merge vertically', () => {
    let blocks = [row(['a', 'b'], 'c'), row('d')];
    movePagePhotos(blocks, { level: 'column', photoName: 'b' }, 'd', 'right', nextColumnId);
    assert.deepEqual(layout(blocks), ['c', 'd [a b]']);

    blocks = [row(['a', 'b'], ['c', 'd'])];
    movePagePhotos(blocks, { level: 'column', photoName: 'a' }, 'd', 'down', nextColumnId);
    assert.deepEqual(layout(blocks), ['[c d a b]']);

    blocks = [row(['a', 'b'], 'c')];
    movePagePhotos(blocks, { level: 'column', photoName: 'a' }, 'c', 'up', nextColumnId);
    assert.deepEqual(layout(blocks), ['[a b c]']);
});

test('invalid photo drops leave the layout untouched', () => {
    const blocks = [row(['a', 'b'], 'c'), { type: 'PhotoCarousel', __devKey: 'k', props: {}, photos: [{ itemKey: 'd' }] }];
    const snapshot = JSON.stringify(blocks);
    assert.equal(movePagePhotos(blocks, { level: 'column', photoName: 'a' }, 'b', 'left', nextColumnId), false);
    assert.equal(movePagePhotos(blocks, { level: 'photo', photoName: 'c' }, 'd', 'up', nextColumnId), false);
    assert.equal(movePagePhotos(blocks, { level: 'column', photoName: 'a' }, 'd', 'left', nextColumnId), false);
    assert.equal(JSON.stringify(blocks), snapshot);

    assert.equal(movePagePhotos(blocks, { level: 'photo', photoName: 'c' }, 'd', 'right', nextColumnId), true);
    assert.deepEqual(blocks.map((block) => block.photos.map((photo) => photo.itemKey)), [['a', 'b'], ['d', 'c']]);
});

test('block moves land above or below the target block', () => {
    const blocks = [row('a'), row('b'), row('c')];
    assert.equal(movePageBlock(blocks, 'c', 'a', 'up'), true);
    assert.deepEqual(blocks.map((block) => block.__devKey), ['c', 'a', 'b']);
    movePageBlock(blocks, 'c', 'b', 'down');
    assert.deepEqual(blocks.map((block) => block.__devKey), ['a', 'b', 'c']);
    assert.equal(movePageBlock(blocks, 'a', 'a', 'down'), false);
});

test('block margins are stored only when they differ from the Carousel-aware default', () => {
    const blocks = pageBlocksToAlbumBlocks([
        { type: 'Row', props: { blockMargin: '0.5rem' }, photos: [{ itemKey: 'a.jpg' }] },
        { type: 'PhotoCarousel', props: { blockMargin: '0.5rem' }, photos: [{ itemKey: 'b.jpg' }] },
        { type: 'Row', props: { blockMargin: '1.5rem' }, photos: [{ itemKey: 'c.jpg' }] },
        { type: 'PhotoCarousel', props: { blockMargin: '1.5rem' }, photos: [{ itemKey: 'd.jpg' }] },
        { type: 'Row', props: { blockMargin: '0.5rem' }, photos: [{ itemKey: 'e.jpg' }] },
        { type: 'Row', props: {}, photos: [{ itemKey: 'f.jpg' }] },
    ]);
    assert.deepEqual(blocks.map(({ blockMargin }) => blockMargin), ['0.5rem', '0.5rem', undefined, undefined, undefined, undefined]);
});

test('Text and last-block margins follow their own rendered defaults', () => {
    const blocks = pageBlocksToAlbumBlocks([
        { type: 'Text', props: { blockMargin: '1.5rem' }, text: 'Before a carousel' },
        { type: 'PhotoCarousel', props: {}, photos: [{ itemKey: 'a.jpg' }] },
        { type: 'Text', props: { blockMargin: '0.5rem' }, text: 'Plain' },
        { type: 'PhotoPanorama', props: { blockMargin: '1.5rem' }, photos: [{ itemKey: 'b.jpg' }] },
    ]);
    assert.deepEqual(blocks.map(({ blockMargin }) => blockMargin), ['1.5rem', undefined, undefined, '1.5rem']);
});
