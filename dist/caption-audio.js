// Read embedded media before the WebView's output mute is applied.
(() => {
  const host = 'https://onair.localhost';
  if (window === top || !['https://www.youtube.com','https://drtv.cg'].includes(location.origin)) return;
  let epoch = 0, release = () => {};
  addEventListener('message', async event => {
    const next = event.data?.onAirAudio;
    if (event.origin !== host || event.source !== top || !Number.isInteger(next) || next === epoch) return;
    release();
    release = () => {};
    epoch = next;
    if (!next) return;
    let context, stream, processor;
    const close = () => {
      if (processor) { processor.onaudioprocess = null; processor.disconnect(); }
      stream?.getTracks().forEach(track => track.stop());
      if (context && context.state !== 'closed') context.close().catch(() => {});
    };
    release = close;
    try {
      stream = document.querySelector('video').captureStream();
      context = new AudioContext({sampleRate:16000});
      const source = context.createMediaStreamSource(stream);
      processor = context.createScriptProcessor(2048,1,1);
      processor.onaudioprocess = e => {
        if (epoch !== next) return;
        const samples = e.inputBuffer.getChannelData(0);
        const pcm = Int16Array.from(samples, v => Math.round(Math.max(-1,Math.min(1,v))*32767));
        top.postMessage({onAirPCM:pcm.buffer,epoch:next},host,[pcm.buffer]);
      };
      source.connect(processor);
      processor.connect(context.destination);
      await context.resume();
    } catch {
      if (epoch === next) {
        close();
        release = () => {};
        top.postMessage({onAirAudioFailed:next},host);
      }
    }
  });
})();
