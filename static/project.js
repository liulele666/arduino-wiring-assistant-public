const byId = id => document.getElementById(id);
const rows = byId('rows');
const draft = byId('draft');
const result = byId('result');
const notice = byId('notice');
let revision = 0;

function element(tag, text, cls) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function drawPins(used = new Set(), conflicts = {}) {
  byId('pins').replaceChildren();
  for (let i = 2; i <= 13; i++) {
    const pin = 'D' + i;
    byId('pins').append(element('span', pin, conflicts[pin] ? 'conflict' : used.has(pin) ? 'used' : ''));
  }
}
function changed() {
  revision++;
  result.textContent = '接线表已更新，点击检查查看结果。';
  drawPins();
  draft.replaceChildren();
}
function addRow(module = '', pin = '') {
  if (rows.children.length >= 64) { notice.textContent = '最多支持 64 行。'; return; }
  const row = element('div', '', 'line');
  for (const [label, value] of [['模块', module], ['引脚', pin]]) {
    const input = document.createElement('input');
    input.setAttribute('aria-label', label);
    input.placeholder = label === '模块' ? '例如：蜂鸣器' : '例如：D7';
    input.maxLength = 100;
    input.value = value;
    row.append(input);
  }
  const remove = element('button', '删除', 'del');
  remove.onclick = () => { row.remove(); changed(); };
  row.append(remove);
  rows.append(row);
}
function replaceRows(values) {
  rows.replaceChildren();
  values.forEach(row => addRow(row.module, row.pin));
  changed();
}
async function post(path, payload) {
  const reply = await fetch('/api/' + path, {method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(payload)});
  const data = await reply.json();
  if (!reply.ok) throw new Error(data.error || '请求失败，请重试。');
  return data;
}
rows.addEventListener('input', changed);
byId('add').onclick = () => { addRow(); changed(); };
byId('sample').onclick = () => replaceRows([{module:'蜂鸣器',pin:'D7'},{module:'LED',pin:'D7'},{module:'蜂鸣器',pin:'GND'},{module:'LED',pin:'GND'}]);
byId('check').onclick = async () => {
  const version = revision;
  const entries = Array.from(rows.children, row => ({module:row.children[0].value, pin:row.children[1].value}));
  if (!entries.length) { result.textContent = '请先添加接线。'; return; }
  try {
    const data = await post('check', {rows:entries});
    if (version !== revision) return;
    result.replaceChildren();
    for (const [pin, names] of Object.entries(data.conflicts)) result.append(element('div',pin + ' 重复占用 · ' + names.join('、'),'warn'));
    for (const row of data.rows.filter(row => row.issue)) result.append(element('div','第 ' + row.index + ' 行 · ' + row.issue,'neutral'));
    if (!result.children.length) result.append(element('div','未发现重复的信号引脚','ok'));
    drawPins(new Set(data.rows.filter(row => !row.issue).map(row => row.pin)), data.conflicts);
  } catch (error) { if(version === revision) result.textContent = error.message; }
};
let sourceRevision = 0;
byId('source').oninput = () => { sourceRevision++; draft.replaceChildren(); notice.textContent = ''; };
byId('extract').onclick = async () => {
  const version = revision;
  const sourceVersion = sourceRevision;
  const button = byId('extract');
  button.disabled = true;
  draft.replaceChildren();
  notice.textContent = '正在提取…';
  try {
    const data = await post('extract', {text:byId('source').value});
    if (version !== revision || sourceVersion !== sourceRevision) { notice.textContent = '内容已修改，请重新提取。'; return; }
    notice.textContent = '请核对草稿。';
    for (const row of data.rows) draft.append(element('p', [row.module || '模块待确认', row.signal, row.pin || '引脚待确认', row.source].filter(Boolean).join(' · ')));
    const use = element('button', '确认并替换接线表', 'light');
    use.onclick = () => { replaceRows(data.rows); notice.textContent = '草稿已载入，可继续编辑。'; };
    draft.append(use);
  } catch (error) { notice.textContent = error.message; }
  finally { button.disabled = false; }
};
addRow();
drawPins();

