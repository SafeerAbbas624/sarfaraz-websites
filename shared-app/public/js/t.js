/* First-party analytics: records the page view, time on page, scroll depth and
   clicks on contact buttons. No cookies, no local storage, no third parties. */
(function () {
  if (navigator.globalPrivacyControl) return;
  var pv = null;
  var start = Date.now();
  var hiddenFor = 0;
  var hiddenAt = null;
  var maxScroll = 0;

  function post(url, data, beacon) {
    var body = JSON.stringify(data);
    if (beacon && navigator.sendBeacon) {
      navigator.sendBeacon(url, body);
      return null;
    }
    return fetch(url, { method: 'POST', body: body, keepalive: true, headers: { 'content-type': 'text/plain' } });
  }

  var p = post('/t/pv', {
    path: location.pathname,
    query: location.search.slice(1),
    title: document.title,
    ref: document.referrer,
    screen: screen.width + 'x' + screen.height,
    viewport: window.innerWidth + 'x' + window.innerHeight,
    lang: navigator.language,
    tz: (Intl.DateTimeFormat().resolvedOptions() || {}).timeZone
  });
  if (p) p.then(function (r) { return r.status === 200 ? r.json() : null; }).then(function (j) { if (j) pv = j.id; }).catch(function () {});

  function onScroll() {
    var h = document.documentElement;
    var total = h.scrollHeight - h.clientHeight;
    var pct = total > 0 ? Math.round((h.scrollTop / total) * 100) : 100;
    if (pct > maxScroll) maxScroll = pct;
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  function sendLeave() {
    if (!pv) return;
    var visible = Date.now() - start - hiddenFor - (hiddenAt ? Date.now() - hiddenAt : 0);
    post('/t/leave', { id: pv, duration: visible, scroll: maxScroll }, true);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      sendLeave();
    } else if (hiddenAt) {
      hiddenFor += Date.now() - hiddenAt;
      hiddenAt = null;
    }
  });
  window.addEventListener('pagehide', sendLeave);

  function classify(a) {
    var href = a.getAttribute('href') || '';
    if (a.dataset.track) return a.dataset.track;
    if (/wa\.me|whatsapp/i.test(href)) return 'whatsapp_click';
    if (/^mailto:/i.test(href)) return 'email_click';
    if (/^tel:/i.test(href)) return 'phone_click';
    if (/\/samples\/[^/]+\.(pdf|docx?)$/i.test(href)) return 'sample_download';
    if (/\/get-a-quote\/?$/.test(href)) return 'quote_cta';
    if (/\/leave-a-review\/?$/.test(href)) return 'review_cta';
    if (a.host && a.host !== location.host && /^https?:/.test(a.protocol)) return 'outbound_click';
    return null;
  }

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a, [data-track]');
    if (!a) return;
    var type = classify(a);
    if (!type) return;
    post('/t/ev', {
      pv: pv,
      type: type,
      label: (a.getAttribute('aria-label') || a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200),
      href: a.getAttribute('href') || '',
      path: location.pathname
    }, true);
  }, true);
})();
