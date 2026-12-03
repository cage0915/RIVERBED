import { expect, test } from "@playwright/test";

const ONE_PIXEL_PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl9ZJkAAAAASUVORK5CYII=",
    "base64",
);

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ page }) => {
    await page.route("https://photos.cage0915.com/**", async (route) => {
        await route.fulfill({ status: 200, contentType: "image/png", body: ONE_PIXEL_PNG });
    });
});

test("album breadcrumbs follow the section on screen in both directions", async ({ page }) => {
    await page.goto("/yama/2025-da-xiao-bajianshan");

    const links = page.locator("[data-album-breadcrumb]");
    await expect(links).toHaveCount(3);
    const activeLabel = () =>
        page.locator('[data-album-breadcrumb][data-active="true"]').textContent();
    const scrollToTitle = (index: number) =>
        page.evaluate((titleIndex) => {
            const title = document.querySelectorAll<HTMLElement>(
                ".album-content .text-block--title",
            )[titleIndex];
            window.scrollTo({ top: title.getBoundingClientRect().top + window.scrollY - 150, behavior: "instant" });
        }, index);

    await expect.poll(activeLabel).toContain("D1");
    // The active link takes the theme's strongest text colour.
    const fgStrong = await page.evaluate(() => {
        const probe = document.createElement("span");
        probe.style.color = "var(--color-fg-strong)";
        document.body.append(probe);
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
    });
    await expect(links.first()).toHaveCSS("color", fgStrong);

    await scrollToTitle(1);
    await expect.poll(activeLabel).toContain("D2");

    // Scrolling back up above D2's title returns to D1 even though D1's title is off screen.
    await page.evaluate(() => window.scrollBy({ top: -400, behavior: "instant" }));
    await expect.poll(activeLabel).toContain("D1");

    await page.evaluate(() =>
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" })
    );
    await expect.poll(activeLabel).toContain("D3");
});

test("album breadcrumbs rest as ticks and open their titles on hover", async ({ page }) => {
    await page.goto("/yama/2025-da-xiao-bajianshan");

    const nav = page.locator(".album-breadcrumb-nav");
    const labels = page.locator(".album-breadcrumb-label");
    await expect(labels.first()).toHaveCSS("opacity", "0");
    const restingWidth = (await nav.boundingBox())!.width;

    await nav.hover();
    await expect(labels.first()).toHaveCSS("opacity", "1");
    const openBox = (await nav.boundingBox())!;
    // The open panel is at least 7rem wide and fits each title on one line.
    expect(openBox.width).toBeGreaterThanOrEqual(7 * 16);
    expect(openBox.width).toBeGreaterThan(restingWidth);
    for (const label of await labels.all()) {
        const box = (await label.boundingBox())!;
        expect(box.height).toBeLessThan(24);
        expect(box.x + box.width).toBeLessThanOrEqual(openBox.x + openBox.width);
    }

    await page.mouse.move(800, 450);
    await expect(labels.first()).toHaveCSS("opacity", "0");
});
