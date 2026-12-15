// Apply the saved theme before first paint so dark-mode users never see a white flash.
// External file (not inline) so the production Content-Security-Policy allows it.
try {
  var raw = localStorage.getItem('qnsolv.theme');
  var pref = raw ? JSON.parse(raw).state.theme : 'system';
  var dark = pref === 'dark' || ((!pref || pref === 'system') && window.matchMedia('(prefers-color-scheme: dark)').matches);
  if (dark) document.documentElement.classList.add('dark');
} catch (e) {}
