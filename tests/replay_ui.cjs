// 通过 python tests/replay_ui.py 启动，端口仅指向随测试创建的本机服务器。
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const fs = require('node:fs');
const sample = JSON.parse(fs.readFileSync('evidence/deepseek-live.json','utf8'));
const port = Number(process.argv[2]);
assert(Number.isInteger(port) && port > 0 && port <= 65535);
(async () => {
  const browser = await chromium.launch({headless:true, executablePath:process.env.EDGE_PATH});
  try {
    const page = await browser.newPage({viewport:{width:1060,height:1050},deviceScaleFactor:1.75});
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    page.setDefaultTimeout(6000);
    await page.goto('http://127.0.0.1:'+port);
    const fields = () => page.locator('.line input').evaluateAll(nodes=>nodes.map(n=>n.value));
    const pins = page.locator('.line input:last-of-type');
    const names = page.locator('.line input:first-of-type');
    const press = id => page.locator('#'+id).click();
    const extract = async () => {
      const next = page.waitForResponse(r=>r.url().endsWith('/api/extract'));
      await press('extract');
      const response = await next;
      await page.waitForFunction(()=>!document.querySelector('#extract').disabled);
      return response;
    };
    console.log('本地浏览器与 Flask 联合验证。模拟模型请求异常，随后回放已保存的真实回复。');
    await page.fill('#source',sample.input);
    for (const [reason,pattern] of [['断网',/网络不可用/],['超时',/超时/],['截断的 JSON',/格式无效/]]) {
      await press('sample');
      const before=await fields();
      assert.equal((await extract()).status(),503);
      assert.match(await page.innerText('#notice'),pattern);
      assert.deepEqual(await fields(),before);
      assert.equal(await page.locator('#draft button').count(),0);
      await pins.nth(1).fill('D8');
      await press('check');
      await page.locator('#result .ok').waitFor();
      assert.deepEqual(await fields(),['蜂鸣器','D7','LED','D8','蜂鸣器','GND','LED','GND']);
      console.log('通过　'+reason+'，返回 503，显示错误提示，原表四行保留，LED 改为 D8 后复查通过。');
    }
    const before=await fields();
    const response=await extract();
    assert.equal(response.status(),200);
    assert.deepEqual(await response.json(),sample.draft);
    assert.deepEqual(await fields(),before);
    assert.equal(await page.locator('#draft p').count(),4);
    for (const [i,row] of sample.draft.rows.entries()) {
      assert.ok((await page.locator('#draft p').nth(i).innerText()).includes(row.source));
    }
    assert.equal(await page.locator('#draft input').count(),0);
    fs.mkdirSync('evidence/review',{recursive:true});
    await page.locator('.grid .card').first().screenshot({path:'evidence/review/replayed-draft.png'});
    await page.locator('#draft button').click();
    assert.deepEqual(await fields(),['蜂鸣器','D7','LED','D7','','','','']);
    console.log('通过　四处原文均显示。确认前保留 D8，确认后两条 D7 进入表格，两条共地记录均待补填。');
    await press('check');
    await page.locator('#result .warn').waitFor();
    assert.equal(await page.locator('#result .neutral').count(),2);
    assert.equal(await page.locator('#result .suggest').count(),0);
    for (const [i,name] of [[2,'蜂鸣器'],[3,'LED']]) {
      await names.nth(i).fill(name);
      await pins.nth(i).fill('GND');
    }
    await press('check');
    await page.getByRole('button',{name:'将 LED 改为 D2'}).click();
    await press('check');
    await page.locator('#result .ok').waitFor();
    assert.deepEqual(await fields(),['蜂鸣器','D7','LED','D2','蜂鸣器','GND','LED','GND']);
    assert.deepEqual(errors,[]);
    console.log('通过　首次检查报告一处冲突与两处缺项。补齐 GND，采用 D2 建议，再次检查未发现重复。');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
