/**
 * A shared photo is named by its album slug and its filename without the
 * extension: `/s/yama/2025-da-xiao-bajianshan/KCS00306` is the share page,
 * `/yama/2025-da-xiao-bajianshan#KCS00306` the place in the album it opens.
 */

const photoStem = (filename: string) => filename.replace(/\.[^.]+$/, "");

const splitAssetKey = (assetKey: string) => {
    const [folder, album, filename] = assetKey.split("/");
    return { folder, album, stem: photoStem(filename) };
};

export const photoSharePath = (assetKey: string) => {
    const { folder, album, stem } = splitAssetKey(assetKey);
    return `/s/${folder}/${album}/${encodeURIComponent(stem)}`;
};

export const albumPhotoHref = (assetKey: string) => {
    const { folder, album, stem } = splitAssetKey(assetKey);
    return `/${folder}/${album}#${encodeURIComponent(stem)}`;
};

/** The photo stem a location hash names, if any. */
export const linkedPhotoStem = (hash: string): string | null => {
    if (hash.length < 2) return null;
    try {
        return decodeURIComponent(hash.slice(1));
    } catch {
        return null;
    }
};

export const assetKeyHasStem = (assetKey: string, stem: string) =>
    splitAssetKey(assetKey).stem === stem;
