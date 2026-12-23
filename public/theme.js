// The password can only be protected on a secure page, so an http:// address moves to https:// at once.
if (location.protocol === 'http:' && !isSecureContext) location.replace('https:' + location.href.slice(5));
// Runs before the first paint: the chosen theme, otherwise the one of the device (see src/lib/theme.ts).
(function (root) {
  var saved = null;
  try { saved = localStorage.getItem('theme'); } catch (e) { /* storage is blocked */ }
  var dark = saved === 'dark' || (saved !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#0a0a0a' : '#f1f1ef';
})(document.documentElement);
