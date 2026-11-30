// Chrome's own view of this window, with no focus emulation: document.visibilityState, every 500 ms and at each change,
// in the title, on the page, and posted to look.sh's listener.
const role = new URLSearchParams(location.search).get('role') ?? '?';
document.getElementById('role').textContent = `role=${role}`;
function tick() {
  document.title = `VS=${document.visibilityState} ${role} ${new Date().toISOString()}`;
  document.getElementById('vs').textContent = document.title;
  fetch('http://127.0.0.1:47626/', {method: 'POST', body: document.title}).catch(() => {});
}
document.addEventListener('visibilitychange', tick);
tick();
setInterval(tick, 500);
