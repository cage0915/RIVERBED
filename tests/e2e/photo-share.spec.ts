import { expect, test } from "@playwright/test";

const ONE_PIXEL_PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl9ZJkAAAAASUVORK5CYII=",
    "base64",
);

const ALBUM = "/yama/2025-da-xiao-bajianshan";
// The third slide of a carousel well down the page.
const CAROUSEL_PHOTO = "KCS00424";

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ page }) => {
    await page.route("https://photos.cage0915.com/**", async (route) => {
        await route.fulfill({ status: 200, contentType: "image/png", body: ONE_PIXEL_PNG });
    });
});

test("a photo link opens the album on its photo, centred in its carousel", async ({ page }) => {
    // Failed photos keep their declared size; a 1×1 stand-in would turn every
    // photo above square and move the target. Pending ones would hold back
    // the load event that page scripts start on.
    await page.unrouteAll();
    await page.route("https://photos.cage0915.com/**", (route) => route.abort());
    await page.goto(`${ALBUM}#${CAROUSEL_PHOTO}`);

    const photo = page.locator(`.photo-wrapper[data-item-key$="/${CAROUSEL_PHOTO}.jpg"]`);
    const slide = page.locator(".carousel-track > *", { has: photo });
    await expect(slide).toHaveAttribute("data-active");

    const { top, bottom, left, right } = await photo.evaluate((element) => element.getBoundingClientRect());
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeLessThanOrEqual(900);
    // Centred horizontally, give or take scroll snapping.
    expect(Math.abs((left + right) / 2 - 1440 / 2)).toBeLessThan(80);
});

test("the lightbox share button copies the photo's share link", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(ALBUM);

    await page.locator(".album-content [data-photo-lightbox-link]").first().click();
    const share = page.locator(".pswp__button--share");
    await share.click();
    await expect(share).toHaveAttribute("aria-label", "已複製照片連結");
    const notice = page.getByRole("status").filter({ hasText: "已複製連結" });
    await expect(notice).toHaveCSS("opacity", "1");
    await expect(notice).toHaveCSS("opacity", "0", { timeout: 3000 });

    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toBe("http://127.0.0.1:4322/s/yama/2025-da-xiao-bajianshan/KCS00250");
});
