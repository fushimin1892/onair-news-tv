// Adapt the broadcaster's embedded player to the TV window.
if (window.parent !== window && location.origin === 'https://drtv.cg' &&
    location.pathname === '/drtv/embed' && document.referrer === 'https://onair.localhost/') {
  document.addEventListener('DOMContentLoaded', () => {
    const video = document.querySelector('video');
    if (!video) return;
    // The embed can include the same live player twice.
    for (const other of document.querySelectorAll('video')) {
      if (other !== video) {
        other.pause();
        other.removeAttribute('src');
        other.replaceChildren();
        other.load();
        other.remove();
      }
    }
    for (const node of [...document.body.childNodes])
      if (node.nodeType === Node.TEXT_NODE) node.remove();
    document.body.style.cssText = 'margin:0;background:black;overflow:hidden';
    video.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;object-fit:contain';
    video.controls = false;
    const report = state => window.parent.postMessage({broadcastState:state},'https://onair.localhost');
    for (const state of ['waiting','error','ended'])
      video.addEventListener(state, () => report(state));
    function showPicture() {
      video.requestVideoFrameCallback(() => {
        video.muted = false;
        report('playing');
      });
    }
    video.addEventListener('playing',showPicture);
    if (!video.paused) showPicture();
    video.play().catch(() => report('error'));
  }, {once:true});
}
