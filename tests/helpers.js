// @ts-check
const { expect } = require('@playwright/test');

/* ---------- تنسيقات مطابقة لما يستخدمه التطبيق في assets/app.js ---------- */
const nfInt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf4 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 });

const intFmt = (n) => nfInt.format(Math.round(n || 0));
const pctFmt = (v) => nf1.format((v || 0) * 100) + '%';
const costFmt = (v) => {
  const n = v || 0;
  return n > 0 && n < 0.01 ? '$' + nf4.format(n) : '$' + nf2.format(n);
};
const durFmt = (ms) => {
  const v = ms || 0;
  return v < 1000 ? intFmt(v) + ' ms' : nf1.format(v / 1000) + ' ث';
};

/** يراقب أخطاء Console والطلبات الفاشلة */
function watch(page) {
  const consoleErrors = [];
  const failedRequests = [];

  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => {
    consoleErrors.push('pageerror: ' + (e && e.message ? e.message : String(e)));
  });
  page.on('requestfailed', (r) => {
    const f = r.failure();
    failedRequests.push(r.url() + ' — ' + (f ? f.errorText : 'failed'));
  });
  page.on('response', (r) => {
    if (r.status() >= 400) failedRequests.push(r.status() + ' ' + r.url());
  });

  return { consoleErrors, failedRequests };
}

/** يفتح التطبيق وينتظر أول رسم للجدول */
async function gotoApp(page) {
  await page.goto('/index.html');
  await expect(page.locator('#tableBody tr[data-id]')).not.toHaveCount(0);
}

module.exports = { intFmt, pctFmt, costFmt, durFmt, watch, gotoApp };
