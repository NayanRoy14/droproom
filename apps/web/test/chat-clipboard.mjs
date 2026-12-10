import assert from 'node:assert/strict';
import { test } from 'node:test';
import puppeteer from 'puppeteer-core';

// Run against the local web and Worker dev servers using CHROMIUM_PATH.
test('multiline chat survives paste, send, reload and copy', async () => {
  const origin = 'http://localhost:3000';
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: process.env.CHROMIUM_NO_SANDBOX === '1' ? ['--no-sandbox'] : [],
  });

  try {
    await browser.defaultBrowserContext().overridePermissions(origin, [
      'clipboard-read', 'clipboard-write', 'clipboard-sanitized-write',
    ]);
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844 });
    await page.goto(origin);
    await page.locator('::-p-text(Create a room)').click();
    const chat = page.locator('button::-p-text(Chat)');
    await chat.click();

    const input = 'textarea[name="message"]';
    const message = '  function sum(a, b) {\n\treturn a + b;\n}\n\n你好 🙂  ';
    await page.evaluate(value => navigator.clipboard.writeText(value), message);
    await page.click(input);
    await page.keyboard.down('Control');
    await page.keyboard.press('v');
    await page.keyboard.up('Control');
    await page.waitForFunction(value => document.querySelector('textarea').value === value, {}, message);

    await page.keyboard.press('Enter');
    const waitForMessage = () => page.waitForFunction(value =>
      Array.from(document.querySelectorAll('[data-message-body]')).some(node => node.textContent === value),
    {}, message);
    await waitForMessage();
    await page.reload();
    await chat.click();
    await waitForMessage();

    // Clear the clipboard first so an unsuccessful copy cannot pass this check.
    await page.evaluate(() => navigator.clipboard.writeText(''));
    await page.locator('button[aria-label="Copy message text"]').click();
    await page.waitForFunction(async value => await navigator.clipboard.readText() === value, {}, message);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), message);
  } finally {
    await browser.close();
  }
});
