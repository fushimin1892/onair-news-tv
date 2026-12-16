// Present only the broadcaster's video inside the app's dedicated playback frame.
(() => {
  const host = 'https://onair.localhost';
  const supported = (location.origin === 'https://www.youtube.com' && location.pathname.startsWith('/embed/')) ||
                    (location.origin === 'https://drtv.cg' && location.pathname === '/drtv/embed');
  if (window === top || !supported || !document.referrer.startsWith(host + '/')) return;

  const style = document.createElement('style');
  style.textContent = `
    html, body {background:#000!important}
    body, body *, body *::before, body *::after {visibility:hidden!important}
    body :not(video):not(:has(video)) {opacity:0!important}
    body video {visibility:visible!important;filter:none!important}
    video::-webkit-media-controls {display:none!important}
    video::cue {visibility:hidden}
  `;
  const install = () => (document.head || document.documentElement).appendChild(style);
  if (document.documentElement) install();
  else document.addEventListener('DOMContentLoaded',install,{once:true});

  addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    if (/^[1-9]$/.test(e.key) || ['F8','F11','Escape','ArrowLeft','ArrowRight'].includes(e.key)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      top.postMessage({remoteKey:e.key},host);
    }
  },true);
})();
