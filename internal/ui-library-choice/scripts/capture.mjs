import { chromium, webkit } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE ?? "http://127.0.0.1:3456";
const OUT = new URL("../results/shots", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const engines = [
  ["chromium", chromium],
  ["webkit", webkit],
];
const routes = [
  ["prototype", `${BASE}/design.html`],
  ["base-ui", `${BASE}/base-ui`],
  ["aria", `${BASE}/aria`],
  ["native", `${BASE}/native`],
  ["radix", `${BASE}/radix`],
];

async function setTheme(page, name, theme) {
  if (name === "prototype") {
    await page.evaluate((t) => {
      document.documentElement.classList.toggle("dark", t === "dark");
      document.body.classList.toggle("dark", t === "dark");
      document.getElementById("phone")?.classList.toggle("dark", t === "dark");
    }, theme);
  }
}

for (const [ename, engine] of engines) {
  const browser = await engine.launch();
  for (const theme of ["light", "dark"]) {
    for (const [name, url] of routes) {
      const page = await browser.newPage({ viewport: { width: 440, height: 920 } });
      const href = name === "prototype" ? url : `${url}?theme=${theme}`;
      await page.goto(href, { waitUntil: "networkidle" });
      await setTheme(page, name, theme);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/${name}-${ename}-${theme}-home.png` });

      if (name === "prototype") {
        await page.locator('[aria-label="Chat options"]').click().catch(() => {});
        await page.waitForTimeout(450);
        await page.screenshot({ path: `${OUT}/${name}-${ename}-${theme}-menu.png` });
        await page.keyboard.press("Escape").catch(() => {});
        await page.waitForTimeout(400);
        await page.locator('[data-act="model"]').click().catch(() => {});
        await page.waitForTimeout(800);
        await page.screenshot({ path: `${OUT}/${name}-${ename}-${theme}-sheet.png` });
      } else {
        await page.locator("[data-open-sheet]").click({ timeout: 8000 }).catch(() => {});
        await page.waitForTimeout(900);
        await page.screenshot({ path: `${OUT}/${name}-${ename}-${theme}-sheet.png` });
        await page.getByRole("button", { name: /^Close$/ }).click({ timeout: 1500 }).catch(() => {});
        await page.keyboard.press("Escape").catch(() => {});
        await page.waitForTimeout(500);
        if (await page.locator("[data-sheet]").isVisible().catch(() => false)) {
          await page.goto(href, { waitUntil: "networkidle" });
          await setTheme(page, name, theme);
        }
        await page.locator("[data-menu-btn]").click({ timeout: 8000 }).catch(() => {});
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${OUT}/${name}-${ename}-${theme}-menu.png` });
      }
      await page.close();
    }
  }
  await browser.close();
}
console.log("shots written to", OUT);
