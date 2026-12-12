/* Content editor: check the JSON while typing and before saving. */
(function () {
  var form = document.getElementById('contentForm');
  if (!form) return;
  var area = form.querySelector('textarea');
  var status = document.getElementById('jsonStatus');
  function check() {
    try { JSON.parse(area.value); status.textContent = '✓ Valid'; status.className = 'meta okc'; return true; }
    catch (err) { status.textContent = '✗ ' + err.message; status.className = 'meta urgent'; return false; }
  }
  area.addEventListener('input', check);
  area.addEventListener('keydown', function (e) {
    if (e.key === 'Tab') { e.preventDefault(); var s = area.selectionStart; area.setRangeText('  ', s, area.selectionEnd, 'end'); }
  });
  form.addEventListener('submit', function (e) { if (!check()) e.preventDefault(); });
  check();
})();
