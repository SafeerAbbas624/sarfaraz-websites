/* Admin panel helpers: confirm before destructive actions. */
document.addEventListener('submit', function (e) {
  var btn = e.submitter || e.target.querySelector('[data-confirm]');
  var msg = btn && btn.getAttribute && btn.getAttribute('data-confirm');
  if (msg && !window.confirm(msg)) e.preventDefault();
}, true);
document.addEventListener('click', function (e) {
  var more = document.querySelector('.topbar details.more[open]');
  if (more && !more.contains(e.target)) more.removeAttribute('open');
});
