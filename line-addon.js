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
 *     「有沒有指定要驗的項目」只有兩個選項：
 *        有，從LINE對話框提供清單 → 選了會跳出確認視窗，要勾選「我了解…」並按確認才算選定
 *        沒有，請專人建議         → 直接往下填
 *     選「有，從LINE對話框提供清單」的客戶，送出後後端會再單獨傳一則 LINE 提醒（見後端 Code.gs）。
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
  // 注意：「有，從LINE對話框提供清單」這串字，後端 Code.gs 的 LIST_VIA_LINE_MARK 也在比對，兩邊要一模一樣
  var LIST_VIA_LINE = '有，從LINE對話框提供清單';
  var SPECS = [LIST_VIA_LINE, '沒有，請專人建議'];
  var REASON_TIP = { '產品被抽驗不合格、客訴或退貨': '屬於急件，專人會優先與您聯繫。', '外銷': '請在訊息中註明外銷國家，專人會確認當地法規要求。', '通路或客戶要求提供報告': '若對方有指定檢驗項目，請貼在下方「需要檢驗的項目」。' };
  var SPEC_TIP = { '有，從LINE對話框提供清單': '送出表單後，請在 LINE 對話框傳送您的檢驗項目清單。', '沒有，請專人建議': '專人會依您的產品建議檢驗項目。' };

  var specConfirmed = false; // 選「有，從LINE對話框提供清單」後，是否已在確認視窗勾選並按下確認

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
    // 選「有，從LINE對話框提供清單」→ 跳出確認視窗；選別的選項就不需要確認
    b.querySelector('select').addEventListener('change', function () {
      specConfirmed = false;
      if (this.value === LIST_VIA_LINE) openListDialog(this);
    });
  }

  // ---------- 確認視窗：選了「有，從LINE對話框提供清單」才會出現 ----------
  var dlgOpen = false, prevOverflow = '';
  function openListDialog(sel) {
    if (dlgOpen) return;
    dlgOpen = true;
    var lastFocus = document.activeElement;
    var overlay = document.createElement('div');
    overlay.setAttribute('style', 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:99999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;');
    var box = document.createElement('div');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'listDlgTitle'); box.setAttribute('aria-describedby', 'listDlgMsg');
    box.setAttribute('style', 'background:#fff;color:#222;border-radius:14px;max-width:420px;width:100%;padding:20px 18px 16px;box-shadow:0 10px 30px rgba(0,0,0,.3);font-size:16px;line-height:1.6;box-sizing:border-box;');

    var title = document.createElement('div');
    title.id = 'listDlgTitle'; title.setAttribute('style', 'font-size:18px;font-weight:700;margin-bottom:8px;'); title.textContent = '請先確認';
    var msg = document.createElement('div');
    msg.id = 'listDlgMsg'; msg.setAttribute('style', 'margin-bottom:14px;'); msg.textContent = '表單送出後，從LINE對話框提供清單';

    var row = document.createElement('label');
    row.setAttribute('style', 'display:flex;gap:10px;align-items:flex-start;cursor:pointer;margin:0 0 16px;padding:10px 12px;border:1.5px solid #ddd;border-radius:10px;font-weight:400;font-size:16px;color:#222;');
    var cb = document.createElement('input');
    cb.type = 'checkbox'; cb.id = 'listDlgCheck'; cb.setAttribute('style', 'width:22px;height:22px;margin:2px 0 0;flex:0 0 auto;');
    var cbText = document.createElement('span');
    cbText.textContent = '我了解，送出表單後我會在 LINE 對話框提供檢驗項目清單';
    row.appendChild(cb); row.appendChild(cbText);

    var btns = document.createElement('div');
    btns.setAttribute('style', 'display:flex;gap:10px;justify-content:flex-end;');
    var cancel = document.createElement('button');
    cancel.type = 'button'; cancel.textContent = '取消';
    cancel.setAttribute('style', 'font:inherit;padding:10px 18px;border-radius:10px;border:1.5px solid #ccc;background:#fff;color:#222;cursor:pointer;min-height:44px;');
    var ok = document.createElement('button');
    ok.type = 'button'; ok.textContent = '確認'; ok.disabled = true;
    function styleOk() {
      ok.setAttribute('style', 'font:inherit;font-weight:700;padding:10px 22px;border-radius:10px;border:0;min-height:44px;color:#fff;background:' + (ok.disabled ? '#9aa5b5' : '#1f4e8c') + ';cursor:' + (ok.disabled ? 'not-allowed' : 'pointer') + ';');
    }
    styleOk();
    cb.addEventListener('change', function () { ok.disabled = !cb.checked; styleOk(); });
    btns.appendChild(cancel); btns.appendChild(ok);
    box.appendChild(title); box.appendChild(msg); box.appendChild(row); box.appendChild(btns);
    overlay.appendChild(box);

    prevOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    document.body.appendChild(overlay);

    function close() {
      dlgOpen = false;
      document.removeEventListener('keydown', onKey, true);
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      document.body.style.overflow = prevOverflow;
      try { (lastFocus && lastFocus.focus ? lastFocus : sel).focus(); } catch (e) {}
    }
    function doCancel() { // 取消：選項回到「請選擇」，客戶可以重新選
      close();
      specConfirmed = false;
      sel.value = '';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    function doConfirm() {
      if (!cb.checked) return;
      specConfirmed = true;
      close();
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); doCancel(); return; }
      if (e.key === 'Tab') { // 讓 Tab 只在視窗裡面循環
        var items = [cb, cancel, ok].filter(function (x) { return !x.disabled; });
        var i = items.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); items[items.length - 1].focus(); }
        else if (!e.shiftKey && i === items.length - 1) { e.preventDefault(); items[0].focus(); }
      }
    }
    document.addEventListener('keydown', onKey, true);
    cancel.addEventListener('click', doCancel);
    ok.addEventListener('click', doConfirm);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) doCancel(); });
    cb.focus();
  }

  // 保險：如果選了「有，從LINE對話框提供清單」但沒完成確認（例如瀏覽器還原了舊選項），送出前再跳一次視窗
  function blockIfUnconfirmed(e) {
    var spec = document.getElementById('needSpec');
    if (spec && spec.value === LIST_VIA_LINE && !specConfirmed) {
      e.preventDefault(); e.stopImmediatePropagation();
      openListDialog(spec);
      return true;
    }
    return false;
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
    if (spec && spec.value && (spec.value !== LIST_VIA_LINE || specConfirmed)) add.push('指定項目：' + spec.value);
    if (sel && sel.value) add.push(REMIND_PREFIX + sel.value + ' 個月後');
    message.value = add.length ? (base ? base + '\n' : '') + add.join('\n') : base;
  }

  // 在表單自己的送出程式之前（捕獲階段）先檢查確認視窗、再寫入附加答案；重送也不會重複附加
  document.addEventListener('submit', function (e) {
    if (e.target && e.target.querySelector && e.target.querySelector('#message')) {
      if (blockIfUnconfirmed(e)) return;
      applyReminder();
    }
  }, true);
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('button[type="submit"], input[type="submit"], #submitBtn');
    if (b && b.form && b.form.querySelector('#message')) {
      if (blockIfUnconfirmed(e)) return;
      applyReminder();
    }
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
