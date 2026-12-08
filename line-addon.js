/*!
 * 台美檢驗｜正式版詢價表單外掛 line-addon.js
 * ---------------------------------------------------------------------
 * 用法：放在表單 repo 根目錄，並在正式版 index.html 的 </body> 前加一行：
 *   <script src="line-addon.js"></script>
 * 不需要修改表單原本的程式。找不到對應欄位時，這支外掛什麼都不做，表單照常運作。
 *
 * 做兩件事（都不需要改後端程式，答案附在「訊息」欄最後，業務在原本的訊息內容就看得到）：
 *  1. 在「產品名稱」下方加兩題（選填）：「這次送驗最主要的原因」「有沒有指定要驗的項目」，
 *     送出時附上：「送驗原因：…」「指定項目：…」。
 *  2. 在「訊息」欄下方加一題「下次送驗提醒」（3／6／12 個月或不需要），
 *     送出時附在訊息最後一行：「下次送驗提醒：6 個月後」，服務小幫手讀這一行來排提醒。
 */
(function () {
  'use strict';
  var REMIND_PREFIX = '下次送驗提醒：';
  var REMIND_RE = /\n*下次送驗提醒：.*$/;
  var REMIND_OPTS = [['', '不需要提醒'], ['3', '3 個月後提醒我'], ['6', '6 個月後提醒我'], ['12', '12 個月後提醒我']];

  var NEED_RE = /\n*(送驗原因：[^\n]*|指定項目：[^\n]*)(\n(送驗原因：[^\n]*|指定項目：[^\n]*))*\s*$/;
  var REASONS = ['準備上市新產品', '通路或客戶要求提供報告', '產品被抽驗不合格、客訴或退貨', '定期自主檢驗', '配方、原料或包材變更', '要做營養標示或包裝標示', '外銷', '其他'];
  var SPECS = ['有，對方給了清單', '有大概方向', '不確定，請專人建議'];
  var REASON_TIP = { '產品被抽驗不合格、客訴或退貨': '屬於急件，專人會優先與您聯繫。', '外銷': '請在訊息中註明外銷國家，專人會確認當地法規要求。', '通路或客戶要求提供報告': '若對方有指定檢驗項目，請貼在下方「需要檢驗的項目」。' };
  var SPEC_TIP = { '有，對方給了清單': '請把清單貼在下方「需要檢驗的項目」，客服會依清單報價。', '有大概方向': '可把想驗的方向寫在「需要檢驗的項目」，寫不完整也沒關係。', '不確定，請專人建議': '「需要檢驗的項目」留空即可，專人會依您的產品建議。' };

  function $(sel) { return document.querySelector(sel); }

  // ---------- 3. 送驗原因、指定項目 ----------
  function makeSelect(id, title, opts, tips) {
    var wrap = document.createElement('div');
    wrap.className = 'field';
    wrap.id = 'field-' + id;
    var label = document.createElement('label');
    label.setAttribute('for', id);
    label.innerHTML = title + '<span class="hint">選填</span>';
    var sel = document.createElement('select');
    sel.id = id;
    var first = document.createElement('option'); first.value = ''; first.textContent = '請選擇'; sel.appendChild(first);
    opts.forEach(function (o) { var op = document.createElement('option'); op.value = o; op.textContent = o; sel.appendChild(op); });
    var help = document.createElement('div');
    help.setAttribute('style', 'font-size:12.5px;color:#7d6a60;margin-top:4px;');
    help.hidden = true;
    sel.addEventListener('change', function () { var t = tips[sel.value] || ''; help.textContent = t; help.hidden = !t; });
    wrap.appendChild(label); wrap.appendChild(sel); wrap.appendChild(help);
    return wrap;
  }
  function addNeedFields() {
    var product = $('#productName');
    if (!product || document.getElementById('needReason')) return;
    var field = product.closest('.field') || product.parentNode;
    var a = makeSelect('needReason', '這次送驗最主要的原因', REASONS, REASON_TIP);
    var b = makeSelect('needSpec', '有沒有指定要驗的項目', SPECS, SPEC_TIP);
    field.parentNode.insertBefore(a, field.nextSibling);
    a.parentNode.insertBefore(b, a.nextSibling);
  }

  // ---------- 2. 下次送驗提醒 ----------
  function addReminderField() {
    var message = $('#message');
    if (!message || document.getElementById('remindMonths')) return;
    var wrap = document.createElement('div');
    wrap.id = 'field-remindMonths';
    wrap.setAttribute('style', 'margin:14px 0 4px;');
    var label = document.createElement('label');
    label.setAttribute('for', 'remindMonths');
    label.setAttribute('style', 'display:block;font-weight:700;margin-bottom:6px;');
    label.textContent = '下次送驗提醒（選填）';
    var sel = document.createElement('select');
    sel.id = 'remindMonths';
    sel.setAttribute('style', 'width:100%;font:inherit;font-size:16px;padding:10px 12px;border-radius:10px;border:1.5px solid #ddd;background:#fff;');
    REMIND_OPTS.forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; sel.appendChild(op); });
    var help = document.createElement('div');
    help.setAttribute('style', 'font-size:12.5px;color:#7d6a60;margin-top:4px;');
    help.textContent = '從今天起算，時間到了會在 LINE 提醒您安排下次送驗。';
    wrap.appendChild(label); wrap.appendChild(sel); wrap.appendChild(help);
    var field = message.closest('.field') || message.parentNode;
    field.parentNode.insertBefore(wrap, field.nextSibling);
  }

  // 送出前把三題的答案附在訊息最後；先拿掉上次附加的內容，重送也不會重複
  function applyReminder() {
    var message = $('#message');
    if (!message) return;
    var sel = document.getElementById('remindMonths'), reason = document.getElementById('needReason'), spec = document.getElementById('needSpec');
    var base = message.value.replace(REMIND_RE, '').replace(NEED_RE, '').replace(/\s+$/, '');
    var add = [];
    if (reason && reason.value) add.push('送驗原因：' + reason.value);
    if (spec && spec.value) add.push('指定項目：' + spec.value);
    if (sel && sel.value) add.push(REMIND_PREFIX + sel.value + ' 個月後');
    message.value = add.length ? (base ? base + '\n' : '') + add.join('\n') : base;
  }

  // 在表單自己的送出程式之前（捕獲階段）寫入提醒選擇；重送也不會重複附加
  document.addEventListener('submit', function (e) { if (e.target && e.target.querySelector && e.target.querySelector('#message')) applyReminder(); }, true);
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('button[type="submit"], input[type="submit"], #submitBtn');
    if (b && b.form && b.form.querySelector('#message')) applyReminder();
  }, true);

  function boot() {
    addNeedFields();
    addReminderField();
    // 表單欄位可能在 liff.init() 之後才出現，所以持續檢查 15 秒
    var n = 0;
    var timer = setInterval(function () {
      addNeedFields();
      addReminderField();
      if (++n >= 30) clearInterval(timer);
    }, 500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
