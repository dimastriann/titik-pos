import assert from "node:assert/strict";
import { $, $$, browser } from "@wdio/globals";

import { createMockOdoo } from "../mock-odoo.js";

const { after, before, describe, it } = globalThis;
const PORT = 18069;
const API_URL = `http://127.0.0.1:${PORT}`;

async function displayed(selector, timeout = 20000) {
  const element = await $(selector);
  await element.waitForDisplayed({ timeout });
  return element;
}

async function waitForText(selector, pattern, timeout = 20000) {
  const element = await displayed(selector, timeout);
  await browser.waitUntil(async () => pattern.test(await element.getText()), {
    timeout,
    timeoutMsg: `Expected ${selector} to match ${pattern}`,
  });
  return element;
}

describe("TitikPOS desktop smoke", () => {
  let mock;

  before(async () => {
    mock = createMockOdoo(PORT);
    await mock.start();
  });

  after(async () => {
    await mock?.stop();
  });

  it("pairs, sells offline, syncs, refunds, and closes the shift", async () => {
    try {
      await browser.setWindowSize(1024, 740);
    } catch {
      // The Tauri window already meets the minimum layout size.
    }

    const serverUrl = await displayed("#server-url");
    await serverUrl.clearValue();
    await serverUrl.setValue(API_URL);
    await $(".server-row button").click();
    await displayed(".server-settings [role='status']");

    const code = await displayed("#pairing-code");
    await code.setValue("E2E-PAIR");
    await $("form.pairing-form button[type='submit']").click();
    await displayed(".pre-order-screen", 30000);
    assert.equal(mock.state.paired, true);

    await $(".pre-buttons button.checkout").click();
    await displayed(".pos-main");
    await browser.waitUntil(() => mock.state.sessionOpen === true, {
      timeout: 10000,
      timeoutMsg: "Shift was not opened",
    });

    const product = await displayed(".product-card");
    assert.match(await product.getText(), /Kopi Susu/);
    await product.click();
    await waitForText(".cart-line", /Kopi Susu/);

    await mock.stop();
    await $(".cart-panel button.checkout").click();
    await displayed(".pay-layout");
    await $(".pay-foot button.checkout").click();
    await displayed(".receipt-screen");
    await waitForText(".receipt-side", /Saved locally; waiting for sync\./);

    await $(".receipt-actions button.link-button:not([disabled])").click();
    await displayed(".banner button");

    await mock.start();
    await $(".banner button").click();
    await browser.waitUntil(() => mock.state.acceptedOrders.size === 1, {
      timeout: 20000,
      timeoutMsg: "Order was not accepted by the mock Odoo",
    });
    await browser.waitUntil(async () => (await $$(".banner button")).length === 0, {
      timeout: 20000,
      timeoutMsg: "Pending order banner did not clear",
    });

    const navButtons = await $$(".screen-nav-button");
    await navButtons[1].click();
    const orderTable = await displayed(".order-table");
    await browser.waitUntil(
      async () => {
        const text = await orderTable.getText();
        return text.includes("Kopi Susu") && text.includes("260-1-000042");
      },
      { timeout: 15000, timeoutMsg: "Synced order did not appear in Orders" },
    );

    await $(".order-table button.link-button").click();
    const refundForm = await displayed(".refund-form");
    assert.equal(mock.state.returns.size, 0);
    const reason = await refundForm.$(".input-field input");
    await reason.setValue("E2E wrong item");
    await refundForm.$(".link-button.danger").click();
    await browser.waitUntil(() => mock.state.returns.size === 1, {
      timeout: 20000,
      timeoutMsg: "Refund was not accepted by the mock Odoo",
    });
    await displayed(".refund-form .banner.success");

    const backButtons = await $$(".receipt-actions > button.link-button");
    await backButtons[backButtons.length - 1].click();
    await displayed(".order-table");

    await (await $$(".screen-nav-button"))[0].click();
    await displayed(".pos-main");
    await $(".action-menu-button").click();
    await displayed('[data-action="shift"]');
    await $('[data-action="shift"]').click();
    const shiftAmount = await displayed("#shift-amount");
    await shiftAmount.setValue("510000");
    await $("form.shift-card button.checkout").click();
    await browser.waitUntil(() => mock.state.sessionOpen === false, {
      timeout: 15000,
      timeoutMsg: "Shift was not closed",
    });
    await displayed(".pre-order-screen");
    assert.equal(mock.state.closedWith.counted_cash, 51_000_000);

    await $(".pre-buttons .link-button").click();
    await displayed(".pos-main");
    await $(".action-menu-button").click();
    await displayed('[data-action="forget"]');
    await $('[data-action="forget"]').click();
    await displayed("#server-url");
  });
});
