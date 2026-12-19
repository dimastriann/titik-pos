import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { $, $$, browser } from "@wdio/globals";

import { createMockOdoo } from "../mock-odoo.js";

const { after, before, describe, it } = globalThis;
const PORT = 18071;
const API_URL = `http://127.0.0.1:${PORT}`;
const SHOTS_DIR = path.resolve(import.meta.dirname, "../../../../docs/assets/screenshots");

async function displayed(selector, timeout = 30000) {
  const element = await $(selector);
  await element.waitForDisplayed({ timeout });
  return element;
}

async function capture(name) {
  await browser.pause(400);
  const data = await browser.takeScreenshot();
  writeFileSync(path.join(SHOTS_DIR, name), Buffer.from(data, "base64"));
}

describe("TitikPOS documentation screenshots", () => {
  let mock;

  before(async () => {
    mkdirSync(SHOTS_DIR, { recursive: true });
    mock = createMockOdoo(PORT);
    await mock.start();
  });

  after(async () => {
    await mock?.stop();
  });

  it("captures the core selling flow", async () => {
    try {
      await browser.setWindowSize(1280, 800);
    } catch {
      // The default window size is suitable for docs screenshots.
    }

    const serverUrl = await displayed("#server-url");
    await capture("pairing.png");
    await serverUrl.clearValue();
    await serverUrl.setValue(API_URL);
    await $(".server-row button").click();
    await displayed(".server-settings [role='status']");

    await (await displayed("#pairing-code")).setValue("E2E-PAIR");
    await $("form.pairing-form button[type='submit']").click();
    await displayed(".pre-order-screen");

    await $(".pre-buttons button.checkout").click();
    await displayed(".pos-main");
    await browser.waitUntil(() => mock.state.sessionOpen === true, { timeout: 10000 });

    await (await displayed(".product-card")).click();
    await displayed(".cart-line");
    await capture("pos-selling.png");

    await $(".cart-panel button.checkout").click();
    await displayed(".pay-layout");
    await capture("payment.png");

    await $(".pay-foot button.checkout").click();
    await displayed(".receipt-screen");
    await browser.waitUntil(
      async () => (await $(".receipt-side").getText()).includes("POS/00042"),
      { timeout: 15000, timeoutMsg: "Receipt did not receive the legal number" },
    );
    await capture("receipt.png");

    await $(".receipt-actions button.link-button:not([disabled])").click();
    await displayed(".pos-main");
    await (await $$(".screen-nav-button"))[1].click();
    await displayed(".order-table");
    await capture("orders.png");

    await (await $$(".screen-nav-button"))[0].click();
    await displayed(".pos-main");
    await $(".action-menu-button").click();
    await displayed('[data-action="reports"]');
    await $('[data-action="reports"]').click();
    await browser.waitUntil(
      async () => /Backup & reports/.test(await $(".review-head h1").getText()),
      { timeout: 15000, timeoutMsg: "Reports screen did not open" },
    );
    await capture("reports.png");
  });
});
