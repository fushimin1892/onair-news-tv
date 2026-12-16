// Prefer a time-coded broadcast subtitle track when the source provides one.
(() => {
  const host = 'https://onair.localhost';
  const embedded = window !== top;
  if (embedded && !['https://www.youtube.com','https://drtv.cg'].includes(location.origin)) return;
  if (!embedded && location.origin !== host) return;
  const watched = new WeakSet();
  function watch(video) {
    if (watched.has(video)) return;
    watched.add(video);
    const tracks = video.textTracks;
    let selected;
    function report() {
      if (!selected || !video.isConnected || video.paused) return;
      const now = video.currentTime;
      const cues = Array.from(selected.activeCues || []).filter(c=>c.startTime<=now && c.endTime>now);
      if (!cues.length) return;
      const text = cues.map(c=>c.getCueAsHTML?.().textContent || '').join(' ').replace(/\s+/g,' ').trim();
      if (!text || text.length>1200) return;
      const cue = {text,language:selected.language.toLowerCase().split('-')[0],seconds:cues.at(-1).endTime-now};
      if (embedded) top.postMessage({broadcastCue:cue},host);
      else video.dispatchEvent(new CustomEvent('broadcastcue',{detail:cue,bubbles:true}));
    }
    function select() {
      const candidates = Array.from(tracks).filter(t=>['captions','subtitles'].includes(t.kind) && t.language);
      const next = candidates.find(t=>/^ja(?:-|$)/i.test(t.language)) || candidates.find(t=>t.mode==='showing') || candidates[0];
      if (selected===next) return;
      selected?.removeEventListener('cuechange',report);
      selected = next;
      if (!selected) return;
      selected.mode = 'hidden';
      selected.addEventListener('cuechange',report);
      report();
    }
    tracks.addEventListener('addtrack',select);
    tracks.addEventListener('removetrack',select);
    video.addEventListener('playing',report);
    select();
  }
  for(const name of ['loadedmetadata','playing']) document.addEventListener(name,e=>{
    if(e.target instanceof HTMLVideoElement)watch(e.target);
  },true);
})();
