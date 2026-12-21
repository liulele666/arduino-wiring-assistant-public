const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({headless:true, executablePath:process.env.EDGE_PATH});
  try {
    const page = await browser.newPage({viewport:{width:1160,height:900},deviceScaleFactor:1});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + (process.env.WIRING_PORT || '5062'));
    await page.getByText('手动模式', {exact:false}).waitFor();
    await page.getByText('载入示例').click();
    await page.getByText('检查接线',{exact:true}).click();
    await page.getByText(/D7 重复占用/).waitFor();
    await page.getByLabel('引脚',{exact:true}).nth(1).fill('D8');
    await page.getByText('检查接线',{exact:true}).click();
    await page.getByText('未发现重复的信号引脚').waitFor();
    await page.locator('#source').fill('蜂鸣器接 D7，LED 接 D8。');
    await page.locator('#extract').click();
    await page.getByText(/尚未配置 DeepSeek 密钥/).waitFor();
    assert.equal(await page.getByLabel('引脚',{exact:true}).nth(1).inputValue(),'D8');
    // 模拟成功回复，验证前端确认流程。
    await page.route('**/api/extract',route=>route.fulfill({json:{rows:[{module:'LED',pin:'D8',signal:'信号线',source:'LED 接 D8',review:false}]}}));
    await page.locator('#extract').click();
    await page.getByText('确认并替换接线表').waitFor();
    assert.equal(await page.locator('.line').count(),4);
    await page.getByText('确认并替换接线表').click();
    assert.equal(await page.locator('.line').count(),1);
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.deepEqual(errors,[]);
    console.log('PASS conflict, correction, missing key preservation, mock confirmation and mobile width');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});



