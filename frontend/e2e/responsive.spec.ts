import { expect, test } from "@playwright/test";
import { login } from "./helpers";

/**
 * Renders every staff page at mobile, tablet and desktop widths, fails on horizontal page overflow or
 * console errors, and saves screenshots to .playwright-mcp/ for manual review (deleted afterwards).
 */
const PAGES = ["dashboard", "appointments", "finder", "capture", "leads", "conversations", "ai", "knowledge", "evaluation", "activity", "settings"];
const SIZES = [{ name: "mobile", width: 390, height: 844 }, { name: "tablet", width: 768, height: 1024 }, { name: "desktop", width: 1440, height: 900 }];

for (const size of SIZES) {
  test(`all pages render at ${size.name} (${size.width}px)`, async ({ page }) => {
    const errors: string[] = [];
    let current = "login";
    page.on("console", (m) => { if (m.type() === "error") errors.push(`[${current}] ${m.text().split("\n")[0].slice(0, 240)}`); });
    page.on("pageerror", (e) => errors.push(`[${current}] ${e.message.split("\n")[0].slice(0, 240)}`));
    await page.setViewportSize({ width: size.width, height: size.height });
    // Public assistant (home page), signed out.
    current = "assistant";
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "How can I help you today?" })).toBeVisible();
    await page.waitForTimeout(600);
    const pubOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect.soft(pubOverflow, `assistant overflows by ${pubOverflow}px at ${size.width}px`).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `../.playwright-mcp/${size.name}-assistant.png` });
    if (size.width < 1024) {
      await page.getByRole("button", { name: "Open menu" }).click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `../.playwright-mcp/${size.name}-assistant-menu.png` });
      await page.getByRole("button", { name: "Close menu" }).click();
    }
    await login(page);
    for (const p of PAGES) {
      current = p;
      await page.goto(`/${p}`);
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.waitForTimeout(600);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect.soft(overflow, `${p} overflows horizontally by ${overflow}px at ${size.width}px`).toBeLessThanOrEqual(1);
      await page.screenshot({ path: `../.playwright-mcp/${size.name}-${p}.png`, fullPage: true });
    }
    expect([...new Set(errors)], [...new Set(errors)].join("\n")).toEqual([]);
  });
}
