/*
 * A link-preview page for one album photo, made on request. LINE, Facebook
 * and other crawlers read its Open Graph tags, so the preview shows this
 * photo; a visitor is sent on to the photo's place in the album. Title,
 * description and size come from the album's own static page.
 */
import { getShareImageUrl } from "../../../../src/lib/constants";
import { albumPhotoHref, photoSharePath } from "../../../../src/lib/photo-links";

// The Pages runtime provides these; only what this file uses is declared.
type Env = { ASSETS: { fetch(input: URL): Promise<Response> } };
type Context = { request: Request; env: Env; params: Record<"folder" | "album" | "photo", string> };
type ElementHandler = { element(element: { getAttribute(name: string): string | null }): void };
declare class HTMLRewriter {
    on(selector: string, handler: ElementHandler): HTMLRewriter;
    transform(response: Response): Response;
}

const SHARE_IMAGE_WIDTH = 1200;

const escapeHtml = (value: string) => value.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

export const onRequestGet = async ({ request, env, params }: Context) => {
    const { folder, album, photo } = params;
    const albumUrl = new URL(`/${folder}/${album}`, request.url);
    const page = await env.ASSETS.fetch(albumUrl);
    // A quote or backslash cannot be in a photo name and would break the selector.
    if (!page.ok || /["\\]/.test(photo)) return Response.redirect(albumUrl.href, 302);

    const found = { title: "", description: "", assetKey: "", width: 0, height: 0 };
    const photoSelector = `.album-content .photo-wrapper[data-item-key^="${folder}/${album}/${photo}."]`;
    await new HTMLRewriter()
        .on('meta[property="og:title"]', { element: (e) => { found.title = e.getAttribute("content") ?? ""; } })
        .on('meta[property="og:description"]', { element: (e) => { found.description = e.getAttribute("content") ?? ""; } })
        .on(photoSelector, { element: (e) => { found.assetKey ||= e.getAttribute("data-item-key") ?? ""; } })
        .on(`${photoSelector} img`, {
            element: (e) => {
                found.width ||= Number(e.getAttribute("width")) || 0;
                found.height ||= Number(e.getAttribute("height")) || 0;
            },
        })
        .transform(page)
        .arrayBuffer();
    if (!found.assetKey) return Response.redirect(albumUrl.href, 302);

    const target = albumPhotoHref(found.assetKey);
    // The image service scales down but never up, so small photos keep their size.
    const imageWidth = Math.min(found.width, SHARE_IMAGE_WIDTH);
    const imageSize = found.width && found.height
        ? `<meta property="og:image:width" content="${imageWidth}"><meta property="og:image:height" content="${Math.round((found.height * imageWidth) / found.width)}">`
        : "";
    const meta = (property: string, content: string) =>
        `<meta property="${property}" content="${escapeHtml(content)}">`;

    return new Response(
        `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><meta name="robots" content="noindex">
<title>${escapeHtml(found.title)} - RIVERBED</title>
${meta("og:site_name", "RIVERBED")}${meta("og:locale", "zh_TW")}${meta("og:type", "article")}
${meta("og:title", found.title)}${meta("og:description", found.description)}
${meta("og:url", new URL(photoSharePath(found.assetKey), request.url).href)}
${meta("og:image", getShareImageUrl(found.assetKey))}${imageSize}${meta("og:image:alt", found.title)}
<meta name="twitter:card" content="summary_large_image">
<script>location.replace(${JSON.stringify(target)})</script>
</head><body><a href="${escapeHtml(target)}">${escapeHtml(found.title)}</a></body></html>`,
        { headers: { "content-type": "text/html; charset=utf-8" } },
    );
};
