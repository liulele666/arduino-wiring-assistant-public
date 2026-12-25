const byId = id => document.getElementById(id);
const rows = byId('rows');
const draft = byId('draft');
const result = byId('result');
const notice = byId('notice');
const signals = Array.from({length:12}, (_, i) => 'D' + (i + 2));
let revision = 0;

function element(tag, text, cls) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function drawPins(used = new Set(), conflicts = {}) {
  byId('pins').replaceChildren();
  for (const pin of signals) {
    byId('pins').append(element('span', pin, conflicts[pin] ? 'conflict' : used.has(pin) ? 'used' : ''));
  }
}
function changed() {
  revision++;
  result.textContent = '接线表已更新，点击检查查看结果。';
  for (const row of rows.children) row.classList.remove('bad');
  drawPins();
  draft.replaceChildren();
}
function showCheck(data, version) {
  const issues = data.rows.filter(row => row.issue);
  const used = new Set(data.rows.filter(row => !row.issue).map(row => row.pin));
  const free = signals.filter(pin => !used.has(pin));
  const freeCount = free.length;
  // 以接线表顺序决定保留哪个模块，不能使用接口已按名称排序的冲突列表。
  const groups = new Map();
  for (const row of data.rows) {
    const conflict = !row.issue && Object.hasOwn(data.conflicts, row.pin);
    rows.children[row.index - 1].classList.toggle('bad', !!row.issue || conflict);
    if (!conflict) continue;
    if (!groups.has(row.pin)) groups.set(row.pin, []);
    groups.get(row.pin).push(row);
  }
  result.replaceChildren();
  for (const row of issues) result.append(element('div', '第 ' + row.index + ' 行 · ' + row.issue, 'neutral'));
  for (const [pin, group] of groups) {
    const names = [...new Set(group.map(row => row.module))];
    const box = element('div', '', 'warn');
    box.append(element('strong', pin + ' 重复占用'));
    box.append(element('div', names.join('、') + ' 共用同一信号引脚。'));
    result.append(box);
    if (issues.length) continue;
    const target = free.shift();
    if (!target) {
      box.append(element('div', freeCount === 0 ? '表中已无空闲信号引脚，请核对接线方案。' : '剩余空闲引脚已用于其他建议，请先处理后复查。'));
      continue;
    }
    const module = names[1];
    const affected = group.filter(row => row.module === module);
    const apply = element('button', '将 ' + module + ' 改为 ' + target, 'suggest');
    if (affected.length > 1) box.append(element('div', '将同时修改第 ' + affected.map(row => row.index).join('、') + ' 行。'));
    apply.onclick = () => {
      if (version !== revision || !apply.isConnected) return;
      for (const row of affected) rows.children[row.index - 1].children[1].value = target;
      changed();
      result.textContent = '已将 ' + module + ' 从 ' + pin + ' 改为 ' + target + '，请再次点击“检查接线”，并核对实物连线与程序。';
      byId('check').focus();
    };
    box.append(apply);
  }
  if (groups.size && issues.length) result.append(element('p', '请先更正有问题的行，再次检查后查看空闲引脚建议。', 'hint'));
  if (result.querySelector('.suggest')) result.append(element('p', '建议只依据当前表中的空闲引脚。每次只调整一个模块，请核对实物连线与程序。', 'hint'));
  if (!result.children.length) result.append(element('div','未发现重复的信号引脚','ok'));
  drawPins(used, data.conflicts);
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
    showCheck(data, version);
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

