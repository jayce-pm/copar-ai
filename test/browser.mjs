import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const port = Number(process.env.UI_PORT || 14538);
const url = 'http://127.0.0.1:' + port;
const child = spawn(process.execPath, ['demo.mjs'], { env: { ...process.env, PORT: String(port) } });
let browser;

try {
  await new Promise((ok, fail) => {
    child.stdout.once('data', ok);
    child.once('exit', () => fail(Error('demo startup failed')));
  });
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  const shot = async (name, fullPage = false) => {
    if (process.env.SHOTS) {
      await page.waitForTimeout(350);
      await page.screenshot({ path: process.env.SHOTS + '/' + name + '.png', fullPage });
    }
  };
  const checkWidth = async () =>
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  await page.goto(url);
  await page.locator('[data-demo-user]').first().waitFor();
  await shot('login');

  await page.locator('[data-demo-user]').first().click();
  await page.getByRole('button', { name: '添加成员' }).waitFor();
  await shot('desktop');

  await page.getByRole('button', { name: '添加成员' }).click();
  await page.getByText('设为超级管理员').waitFor();
  await shot('user-modal');
  await page.getByRole('button', { name: '取消' }).last().click();

  await page.locator('[data-copy-setup]').first().click();
  await page.getByText(/已复制.*安装指令与密钥/).waitFor();

  await page.getByRole('navigation', { name: '主导航' }).getByRole('button', { name: '项目权限' }).click();
  await page.locator('[data-project-card]').first().waitFor();
  await shot('spaces');

  await page.getByRole('navigation', { name: '主导航' }).getByRole('button', { name: '对话库' }).click();
  await page.getByText('@法语短剧03 曝光断崖下跌后的冷启动复盘').waitFor();
  await shot('library');

  await page.getByRole('navigation', { name: '主导航' }).getByRole('button', { name: '调用记录' }).click();
  await page.getByText('同步对话').first().waitFor();
  await shot('activity');

  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole('navigation', { name: '移动导航' }).getByRole('button', { name: '项目权限' }).click();
  await page.locator('[data-project-card]').first().waitFor();
  await checkWidth();
  await shot('mobile', true);

  assert.deepEqual(errors, []);
  console.log(
    'HeroUI console desktop & 375px mobile passed: split login, sidebar, members table, MCP key drawer, compact project cards with summaries, library, activity log, no overflow.',
  );
} finally {
  await browser?.close();
  child.kill();
}
