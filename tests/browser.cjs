const { chromium } = require('playwright');
const assert = require('node:assert/strict');

async function testSuggestions(page) {
  const check = () => page.locator('#check').click();
  const add = async (name, pin) => {
    await page.locator('#add').click();
    const row = page.locator('.line').last();
    await row.getByLabel('模块').fill(name);
    await row.getByLabel('引脚').fill(pin);
  };
  const suggestions = page.locator('#result .suggest');
  const pins = page.getByLabel('引脚', {exact:true});
  const values = () => pins.evaluateAll(inputs => inputs.map(input => input.value));
  await page.locator('.rule').getByText(/GND 和 5V 可共用/).waitFor();
  await page.locator('#sample').click();
  await check();
  await page.getByRole('button', {name:'将 LED 改为 D2'}).waitFor();
  assert.deepEqual(await values(), ['D7','D7','GND','GND']);
  assert.equal(await page.locator('.line.bad').count(), 2);
  await suggestions.click();
  assert.deepEqual(await values(), ['D7','D2','GND','GND']);
  await page.locator('#result').getByText(/请再次点击/).waitFor();
  assert.equal(await page.locator('.line.bad,.suggest,#pins .conflict,#result .ok').count(), 0);
  await check();
  await page.locator('#result .ok').waitFor();
  assert.deepEqual(await page.locator('#pins .used').allTextContents(), ['D2','D7']);

  // 重复记录、同模块不同端子、多个冲突和三模块共用。
  await page.locator('#sample').click();
  await add(' LED ', ' d7 ');
  await add('LED', 'D2');
  await add('A', 'D2');
  await add('B', 'D7');
  await check();
  await suggestions.first().waitFor();
  assert.deepEqual(await suggestions.allTextContents(), ['将 LED 改为 D3','将 A 改为 D4']);
  await suggestions.first().click();
  assert.deepEqual(await values(), ['D7','D3','GND','GND','D3','D2','D2','D7']);
  assert.equal(await suggestions.count(), 0);
  await check();
  await suggestions.first().waitFor();
  assert.deepEqual(await suggestions.allTextContents(), ['将 B 改为 D4','将 A 改为 D5']);

  // 手动编辑使旧建议失效，缺项和越界时暂停给出建议。
  await pins.nth(1).fill('D99');
  assert.equal(await suggestions.count(), 0);
  await check();
  await page.getByText(/第 2 行 · 请核对引脚范围/).waitFor();
  assert.equal(await suggestions.count(), 0);
  await pins.nth(1).fill('');
  await check();
  await page.getByText(/第 2 行 · 请补全模块和引脚/).waitFor();
  assert.equal(await suggestions.count(), 0);

  // D13 是唯一候选，多组建议不得重复分配。占满后禁用所有建议。
  await page.locator('#sample').click();
  for (let n = 2; n < 13; n++) if (n !== 7) await add('模块' + n, 'D' + n);
  await add('备用', 'D2');
  await check();
  await page.getByText(/剩余空闲引脚已用于其他建议/).waitFor();
  assert.deepEqual(await suggestions.allTextContents(), ['将 LED 改为 D13']);
  await add('模块13', 'D13');
  await check();
  await page.getByText(/表中已无空闲信号引脚/).first().waitFor();
  assert.equal(await suggestions.count(), 0);
  assert.equal(await page.locator('#pins .conflict').count(), 2);

  // 模块名以普通文本展示，手机视口可完整显示长名称。
  await page.locator('#sample').click();
  await page.getByLabel('模块', {exact:true}).nth(1).fill('<b>LED</b>' + 'X'.repeat(80));
  await check();
  await suggestions.waitFor();
  assert.equal(await page.locator('#result b').count(), 0);
  for (const width of [320,390,768,1160]) {
    await page.setViewportSize({width,height:844});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
}

(async () => {
  const browser = await chromium.launch({headless:true, executablePath:process.env.EDGE_PATH});
  try {
    const page = await browser.newPage({viewport:{width:1160,height:900},deviceScaleFactor:1});
    page.setDefaultTimeout(5000);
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
    await testSuggestions(page);
    assert.deepEqual(errors,[]);
    console.log('PASS conflict, correction, missing key preservation, mock confirmation, pin suggestions, invalidation, full occupancy and responsive layout');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});



