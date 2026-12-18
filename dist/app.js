'use strict';
const $ = id => document.getElementById(id);
const bridge = window.chrome?.webview;

const icons = {
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  moon:'<path d="M20.7 14A9 9 0 0 1 10 3.3 9 9 0 1 0 20.7 14Z"/>',
  volume:'<path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  pin:'<path d="M9 3h6m-5 0v5l-4 5v2h12v-2l-4-5V3m-2 12v6"/>',
  mini:'<rect x="2" y="4" width="20" height="16" rx="2"/><rect x="11" y="11" width="8" height="6" rx="1" fill="currentColor" stroke="none"/>',
  search:'<circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/>',
  play:'<path d="m7 4 13 8-13 8Z" fill="currentColor" stroke="none"/>',
  keys:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M5 9h2m2 0h2m2 0h2m2 0h2M5 12h2m2 0h2m2 0h2m2 0h2M8 15h8"/>',
  full:'<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
  prev:'<path d="m14 5-7 7 7 7"/>',next:'<path d="m9 5 7 7-7 7"/>',
  star:'<path d="m12 2.5 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3.1-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9Z"/>',
  list:'<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M8 21h8m-4-3v3"/>',
  external:'<path d="M13 3h8v8m0-8L10 14M10 5H4v15h15v-6"/>',
  signal:'<path d="M4 17a9 9 0 0 1 0-10m4 8a5 5 0 0 1 0-6m12 8a9 9 0 0 0 0-10m-4 8a5 5 0 0 0 0-6"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>'
};
document.querySelectorAll('[data-icon]').forEach(el => {
  el.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[el.dataset.icon]+'</svg>';
});
let stations = [], current, filter = 'すべて', request = 0, player = null, embed = null;
function applyTheme(theme) {
  const dark = theme === 'night';
  document.documentElement.dataset.theme = dark ? 'night' : 'day';
  $('theme').setAttribute('aria-pressed',String(dark));
  $('theme').title = dark ? 'ライトテーマに切り替える' : 'ダークテーマに切り替える';
  $('theme').querySelector('svg').innerHTML = icons[dark ? 'sun' : 'moon'];
}
applyTheme(localStorage.getItem('screenTheme'));
$('theme').onclick = () => {
  const theme = document.documentElement.dataset.theme === 'night' ? 'day' : 'night';
  localStorage.setItem('screenTheme',theme);
  applyTheme(theme);
};
let favorites;
try { favorites = new Set(JSON.parse(localStorage.getItem('favorites') || '[]')); } catch { favorites = new Set(); }
const number = s => s.number;
// Membership is independent of the channel's broadcast language.
const members = {
  BRICS: new Set('BR RU IN CN ZA EG ET ID IR SA AE'.split(' ')),
  G7: new Set('CA FR DE IT JP GB US'.split(' ')),
  OPEC: new Set('DZ CG GQ GA IR IQ KW LY NG SA VE'.split(' ')),
  ASEAN: new Set('BN KH ID LA MY MM PH SG TH TL VN'.split(' ')),
  EU: new Set('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE'.split(' '))
};
const japaneseNames = new Intl.DisplayNames('ja', {type:'region'});
const englishNames = new Intl.DisplayNames('en', {type:'region'});
const countryPriority = 'JP US CN KR GB FR DE IT CA AU IN RU BR ES MX ID SA ZA TR'.split(' ');
const countryRanks = new Map(countryPriority.map((code,index)=>[code,index]));
let stationsByCountry = [];
function compareCountries(a,b) {
  if (a===b) return 0;
  const rank = code => countryRanks.get(code) ?? countryPriority.length;
  return rank(a)-rank(b) || japaneseNames.of(a).localeCompare(japaneseNames.of(b),'ja') || a.localeCompare(b);
}
const countryAliases = {US:'米国 米 アメリカ 合衆国 USA',GB:'英国 イギリス UK',DE:'独逸 ドイツ',FR:'仏国 フランス',IT:'伊 イタリア',VN:'ベトナム ヴェトナム',MM:'ビルマ ミャンマー'};
function inGroup(station) {
  const group = $('group').value;
  return !group || members[group].has(station.country);
}
function updateCountries() {
  const select = $('country');
  const last = select.value;
  const countries = [...new Set(stationsByCountry.filter(inGroup).map(s => s.country))];
  select.replaceChildren(new Option('すべて',''));
  for (const code of countries) select.add(new Option(japaneseNames.of(code),code));
  if (countries.includes(last)) select.value = last;
}
function tick() {
  const d = new Date();
  $('date').textContent = d.toLocaleDateString('ja-JP',{timeZone:'Asia/Tokyo',month:'long',day:'numeric',weekday:'short'});
  $('time').textContent = d.toLocaleTimeString('en-GB',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit'});
}
tick(); setInterval(tick,10000);
function badge(el,txt,cls) {const span=document.createElement('span');span.className=cls;span.textContent=txt;el.append(span);return span;}
function matchingStations() {
  const query = $('search').value.trim().normalize('NFKC').toLowerCase();
  return stationsByCountry.filter(s => inGroup(s) && (!$('country').value || s.country === $('country').value) &&
    (filter==='すべて' || filter===s.region || (filter==='お気に入り' && favorites.has(s.id))) &&
    (s.searchText.includes(query) || (/^\d{1,4}$/.test(query) && Number(s.number) === Number(query))));
}
const stationButtons = new Map();
const compactDirectory = matchMedia('(max-width:740px)');
function syncDirectory() {
  if (compactDirectory.matches) $('directory').setAttribute('popover','auto');
  else $('directory').removeAttribute('popover');
}
function closeDirectory() {
  if ($('directory').matches(':popover-open')) $('directory').hidePopover();
}
syncDirectory();
compactDirectory.addEventListener('change',syncDirectory);
function markSelected(station, selected) {
  const button = stationButtons.get(station);
  if (!button) return;
  button.classList.toggle('current',selected);
  button.setAttribute('aria-current',String(selected));
  if (selected) {
    const bars = badge(button,'','bars');
    bars.innerHTML = '<i></i><i></i><i></i>';
  } else {
    button.querySelector('.bars')?.remove();
  }
}
function renderList() {
  const shown = matchingStations();
  const countryCount = new Set(shown.map(s=>s.country)).size;
  const country = $('country').value, group = $('group').value;
  $('geoSummary').textContent = [group, country && japaneseNames.of(country)].filter(Boolean).join(' · ') || 'すべて';
  $('resetFilters').hidden = !country && !group && !$('search').value && filter==='すべて';
  document.querySelectorAll('[data-filter]').forEach(button=>{
    const active = button.dataset.filter===filter;
    button.classList.toggle('active',active);
    button.setAttribute('aria-pressed',String(active));
  });
  $('count').textContent = countryCount+' 国・地域 / '+shown.length.toLocaleString('ja-JP')+' 局';
  const fragment = document.createDocumentFragment();
  stationButtons.clear();
  let section;
  let previousCountry;
  for (const s of shown) {
    if (!section || s.country!==previousCountry) {
      previousCountry = s.country;
      section = document.createElement('section');
      section.className = 'station-country';
      const heading = document.createElement('h3');
      heading.textContent = japaneseNames.of(s.country);
      heading.id = 'station-country-'+s.country;
      section.setAttribute('aria-labelledby',heading.id);
      section.append(heading);
      fragment.append(section);
    }
    const btn=document.createElement('button'); btn.className='station';
    stationButtons.set(s,btn);
    btn.setAttribute('aria-label',number(s)+' '+s.name);
    const num=badge(btn,'','num');const lead=number(s).match(/^0*(?=\d)/)[0];if(lead){const z=document.createElement('span');z.className='lead';z.textContent=lead;num.append(z);}num.append(number(s).slice(lead.length)); badge(btn,s.mark,'tile tone-'+(Number(s.number)%5));
    const names=badge(btn,'','names'); const title=document.createElement('b');title.textContent=s.name;
    const sub=document.createElement('small');sub.textContent=s.lang;names.append(title,sub);
    if(s===current) markSelected(s,true);
    prepareOnIntent(btn,s);
    btn.onclick=()=>{closeDirectory();tune(s,true);};section.append(btn);
  }
  if(!shown.length) badge(fragment,'条件に一致する放送局がありません。','empty');
  $('stations').replaceChildren(fragment);
}
function warmNearby() {
  const shown = matchingStations();
  const start = Math.max(0,shown.indexOf(current));
  const nearby = shown.slice(start).concat(shown.slice(0,start)).slice(0,6);
  scheduleStandby(nearby.find(s=>s!==current && !s.broadcasterEmbed),350);
  const ids = nearby.filter(s => !s.stream && !s.broadcasterEmbed).map(s => s.id);
  if (ids.length) bridge?.postMessage({action:'warm',ids});
}

let captionEpoch = 0, captionActive = false, captionTimer = 0;
let captionsEnabled = localStorage.getItem('translatedCaptions') !== 'false';
const captionLanguageNames = new Intl.DisplayNames('ja',{type:'language'});
const captionLanguageCodes = new Map(
  'af am ar as az ba be bg bn bo br bs ca cs cy da de el en es et eu fa fi fo fr gl gu ha he hi hr ht hu hy id is it ja jw ka kk km kn ko la lb ln lo lt lv mg mi mk ml mn mr ms mt my ne nl nn no oc pa pl ps pt ro ru sa sd si sk sl sn so sq sr su sv sw ta te tg th tk tl tr tt uk ur uz vi yi yo zh'.split(' ')
    .map(code=>[captionLanguageNames.of(code),code])
);
let captionRemainder = '', captionPage = '';
let cueSerial=0, cueUntil=0, cueText='', broadcastCueShown=false;
function broadcastCue(cue) {
  if (!captionActive || !cue || typeof cue.text!=='string' || !cue.text || cue.text.length>1200 || !/^[a-z]{2,3}$/.test(cue.language)) return;
  const seconds = Math.max(1,Math.min(9,Number(cue.seconds)||3));
  if(cue.text===cueText && performance.now()<cueUntil)return;
  cueText=cue.text;cueUntil=performance.now()+1000*seconds+900;broadcastCueShown=false;
  const serial=++cueSerial;
  if(cue.language==='ja')showCaption({epoch:captionEpoch,kind:'track',serial,value:cue.text});
  else bridge?.postMessage({action:'captionCue',epoch:captionEpoch,serial,text:cue.text,language:cue.language,seconds});
}
document.addEventListener('broadcastcue',e=>{if(e.target===directVideo)broadcastCue(e.detail);});
function clearCaption() {
  captionPage = captionRemainder = '';
  clearTimeout(captionTimer);
  $('subtitles').hidden = true;
  $('subtitles').firstElementChild.textContent = '';
}
function updateCaptions(playing, force = false) {
  const active = !!bridge && captionsEnabled && playing;
  if (active === captionActive && !force) return;
  captionActive = active;
  ++captionEpoch;
  cueSerial=0;cueUntil=0;cueText='';broadcastCueShown=false;
  clearCaption();
  $('captionStatus').hidden = true;
  const muted = $('mute').getAttribute('aria-pressed') === 'true';
  const frame = embed || broadcasterFrame;
  if (frame) frame.contentWindow?.postMessage({onAirAudio:active && muted ? captionEpoch : 0},new URL(frame.src).origin);
  const languages = (current?.lang || '').split('・').map(name=>captionLanguageCodes.get(name)).filter(Boolean);
  bridge?.postMessage({action:'captions', enabled:captionsEnabled, active, muted, languages, id:current?.id, epoch:captionEpoch});
}
window.addEventListener('message', e => {
  const frame = embed || broadcasterFrame;
  if (!captionActive || !frame || e.source !== frame.contentWindow || e.origin !== new URL(frame.src).origin) return;
  if (e.data?.broadcastCue) {broadcastCue(e.data.broadcastCue);return;}
  if (e.data?.onAirAudioFailed === captionEpoch) {
    showCaption({epoch:captionEpoch,kind:'status',value:'この配信では消音を解除すると字幕を利用できます。'});
    return;
  }
  if (e.data?.epoch !== captionEpoch || !(e.data.onAirPCM instanceof ArrayBuffer) || ![4096,8192].includes(e.data.onAirPCM.byteLength)) return;
  const audio = btoa(String.fromCharCode(...new Uint8Array(e.data.onAirPCM)));
  bridge?.postMessage({action:'captionAudio',epoch:captionEpoch,audio});
});
function showCaption(message) {
  if (message.epoch !== captionEpoch || !captionActive) return;
  if (message.kind==='track') {
    if(message.serial!==cueSerial || performance.now()>cueUntil)return;
    broadcastCueShown=true;
  } else if(message.kind==='text' && broadcastCueShown && performance.now()<cueUntil)return;
  if (message.kind === 'status') {
    $('captionStatus').textContent = message.value;
    $('captionStatus').hidden = false;
    return;
  }
  $('captionStatus').hidden = true;
  clearCaption();
  displayCaption(message.value);
}
const captionWords = new Intl.Segmenter('ja', {granularity:'word'});
function displayCaption(text) {
  clearTimeout(captionTimer);
  if (!text) { clearCaption(); return; }
  const box = $('subtitles'), span = box.firstElementChild;
  box.hidden = false;
  const maxHeight = parseFloat(getComputedStyle(box).lineHeight) * 2 + 1;
  // Measure with the actual font and viewport. Prefer a word boundary at a page break.
  const chars = Array.from(text);
  let low = 1, high = chars.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    span.textContent = chars.slice(0,middle).join('');
    if (box.offsetHeight <= maxHeight) low = middle;
    else high = middle - 1;
  }
  let end = chars.slice(0,low).join('').length;
  if (end < text.length) {
    const word = captionWords.segment(text).containing(end);
    if (word && word.index >= end * .65) end = word.index;
  }
  captionPage = text.slice(0,end);
  captionRemainder = text.slice(end);
  span.textContent = captionPage;
  captionTimer = setTimeout(()=>displayCaption(captionRemainder),captionRemainder ? Math.min(3200,850+low*55) : 6500);
}
function reflowCaption() {
  if (captionPage) displayCaption(captionPage + captionRemainder);
}
function setCaptionSize(value) {
  const select = $('captionSize');
  select.value = ['tiny','small','normal','large','largest'].includes(value) ? value : 'normal';
  document.documentElement.dataset.captionSize = select.value;
  localStorage.setItem('captionSize',select.value);
  bridge?.postMessage({action:'captionSize',value:select.value});
  reflowCaption();
}
function status(text,playing=false){

  updateCaptions(playing);
  $('state').textContent=text;
  document.body.classList.toggle('playing',playing);

}
let directVideo = null;
let broadcasterFrame = null;
let standby = null, standbyTimer = 0, standbySequence = 0;
let endedVideo = null; // 候補のうち、終わった配信でいちばん新しいもの（今は放送していない局で再放送に使う）
// ブラウザ版は、YouTube の局の今の生中継を Oracle の API に聞く（チャンネル指定の埋め込みは多くの局で断られるため）
const LIVE_API = 'https://news.129-221-221-244.sslip.io/api/live?channel=';
const liveLists = new Map();
function findLive(station) {
  const hit = liveLists.get(station.id);
  if (hit && hit.until > Date.now()) return hit.list;
  const list = fetch(LIVE_API + encodeURIComponent(station.channel), {signal: AbortSignal.timeout(12000)})
    .then(r => r.ok ? r.json() : {videos: []})
    .then(d => (Array.isArray(d.videos) ? d.videos : [])
      // live は /live ページで放送中と分かったもの（題名の指定に合わなくても、その局の今の放送なので使う）
      .filter(v => /^[\w-]{11}$/.test(v?.id) && (v.live === true || !station.liveTitle || String(v.title).toLowerCase().includes(station.liveTitle.toLowerCase())))
      .slice(0, 5).map(v => v.id))
    .catch(() => []);
  liveLists.set(station.id, {list, until: Date.now() + 120000});
  return list;
}
function disposeStandby() {
  const old = standby;
  standby = null;
  if (!old) return;
  if (old.video) {
    old.video.pause();
    old.video.removeAttribute('src');
    old.video.load();
  }
  if (old.player) {try {old.player.destroy();} catch {}}
  $('standby').replaceChildren();
}
function scheduleStandby(station,delay) {
  clearTimeout(standbyTimer);
  if (!station || station===current || standby?.station===station || station.broadcasterEmbed) return;
  standbyTimer = setTimeout(()=>prepareStation(station),delay);
}
function prepareOnIntent(button,station) {
  button.onpointerenter = e=>{if(e.pointerType!=='touch') scheduleStandby(station,140);};
  button.onfocus = ()=>scheduleStandby(station,100);
}
function prepareStation(station) {
  if (station===current || standby?.station===station) return;
  disposeStandby();
  const slot = standby = {station,token:--standbySequence};
  if (station.stream) {
    const video = slot.video = createDirectVideo(station);
    video.muted = true;
    video.preload = 'auto';
    $('standby').append(video);
    video.src = station.stream;
    video.play().catch(()=>{if (standby===slot) disposeStandby();});
  } else if (bridge) {
    bridge.postMessage({action:'resolve',id:station.id,token:slot.token,refresh:false});
  } else if (station.channel) {
    findLive(station).then(ids => {if (standby===slot) prepareYouTube(slot,ids);});
  }
}
function prepareYouTube(slot,streams) {
  const station = slot.station;
  const candidate = streams[0] || (station.channel && (!bridge || !station.liveTitle) ? 'live_stream' : '');
  if (!candidate) {disposeStandby();return;}
  slot.streams = streams;
  slot.candidate = candidate;
  slot.frame = makeYouTubeFrame(station,candidate,false);
  $('standby').append(slot.frame);
  bindPlayer(slot);
}
function takeStandby(slot) {
  // Keep both DOM parents attached. Moving an iframe restarts its network session.
  const next = $('standby'), previous = $('video');
  standby = null;
  disposePlayer();
  previous.id = 'standby'; previous.hidden = false; previous.inert = true;
  previous.setAttribute('aria-hidden','true');
  next.id = 'video'; next.hidden = false; next.inert = false;
  next.removeAttribute('aria-hidden');
  if (slot.video) {
    const video = directVideo = slot.video;
    video.muted = false;
    if (!video.paused && video.readyState>=HTMLMediaElement.HAVE_FUTURE_DATA) {
      directState(video,'playing');
    } else {
      directState(video,'waiting');
    }
    startDirect(video);
  } else {
    embed = slot.frame; player = slot.player || null; ready = !!slot.ready;
    candidates = slot.streams;
    tried.add(slot.candidate);
    expectedVideo = slot.candidate.replace(/^replay:/,'');
    const token = request;
    startupTimer = setTimeout(()=>{if (request===token) playNext();},12000);
    if (ready) player.playVideo();
    else bindPlayer();
  }
}
function stopDirectVideo() {
  if (!directVideo) return;
  const video = directVideo;
  directVideo = null;
  video.pause();
  video.removeAttribute('src');
  video.load();
  video.remove();
}
function disposePlayer() {
  broadcasterFrame = null;
  stopDirectVideo();
  ready=false; embed=null;
  if(player){try{player.destroy();}catch{}player=null;}
  $('video').replaceChildren();$('video').hidden=true;
}
function tune(s, play) {
  if (s === current && play && (directVideo?.readyState >= 3 || (expectedVideo && player?.getPlayerState?.() === 1))) return;
  retryDelay = 5;
  if (current !== s) {
    markSelected(current,false);
    markSelected(s,true);
  }
  current=s;localStorage.setItem('station',s.id);


  $('channelno').textContent='CH '+number(s);
  $('stationName').textContent=s.name;$('desc').textContent=s.desc;
  $('meta').replaceChildren();[...new Set([japaneseNames.of(s.country),s.network,s.lang].filter(Boolean))].forEach(v=>badge($('meta'),v,''));
  document.querySelectorAll('.official').forEach(b=>{
    b.hidden = !s.url;
    b.firstChild.textContent = s.stream || s.broadcasterEmbed ? '放送局のサイトを開く ' : '公式配信を開く ';
  });

  renderFavorite();
  status('視聴待機中');if(play) { connect(); warmNearby(); }
}
let ready = false;
let expectedVideo = null;
let candidates = [];
let refreshed = false;
let tried = new Set();
let startupTimer = 0;
let retryTimer = 0;
let retryDelay = 5;

function showLoading(text) {
  $('messageText').textContent = text;
  $('message').hidden = false;
}
function waitForGesture() {
  clearTimeout(startupTimer);
  showLoading('視聴を開始すると再生します。');
  $('startPlayback').hidden = false;
  status('再生待機中');
}
$('startPlayback').onclick = () => {
  if (directVideo) {
    const video = directVideo;
    video.play().catch(()=>directState(video,'error'));
  } else if (ready) player.playVideo();
};
function connect(refresh = false) {
  clearTimeout(standbyTimer);
  $('startPlayback').hidden = true;
  ++request;
  clearTimeout(retryTimer);
  retryTimer = 0;
  clearTimeout(startupTimer);
  expectedVideo = null;
  candidates = [];
  tried = new Set();
  endedVideo = null;
  refreshed = false;
  const slot = standby;
  if (slot?.station===current && (slot.video || (slot.frame && window.YT?.Player)) && !refresh) {
    showLoading('読み込み中');
    status('読み込み中');
    takeStandby(slot);
    return;
  }
  disposeStandby();
  if (ready) player.pauseVideo();
  else disposePlayer();
  $('video').hidden = true;
  showLoading('配信に接続しています…');
  status('接続中');
  if (current.stream || current.broadcasterEmbed) playDirectStream();
  else lookup(refresh);
}

function playDirectStream() {
  disposePlayer();
  $('video').hidden = false;
  if (current.broadcasterEmbed) {
    const frame = document.createElement('iframe');
    broadcasterFrame = frame;
    frame.title = current.name;
    frame.allow = 'autoplay';
    frame.tabIndex = -1;
    frame.style.pointerEvents = 'none';
    frame.src = current.broadcasterEmbed;
    $('video').replaceChildren(frame);
    directState(frame,'waiting');
    return;
  }
  const video = directVideo = createDirectVideo(current);
  $('video').replaceChildren(video);
  directState(video,'waiting');
  video.src = current.stream;
  startDirect(video);
}

function createDirectVideo(station) {
  const video = document.createElement('video');
  video.playsInline = true;
  video.controls = false;
  video.disablePictureInPicture = true;

  video.setAttribute('aria-label',station.name);
  for (const state of ['playing','waiting','error','ended']) {
    video.addEventListener(state,()=>{
      if (standby?.video===video && (state==='error' || state==='ended')) disposeStandby();
      else directState(video,state);
    });
  }
  return video;
}
function startDirect(video) {
  video.play().catch(error => {
    if (video !== directVideo) return;
    if (!bridge && error.name === 'NotAllowedError') waitForGesture();
    else directState(video,'error');
  });
}

function directState(source,state) {
  if (source !== directVideo && source !== broadcasterFrame) return;
  clearTimeout(startupTimer);
  switch (state) {
    case 'playing':
      $('startPlayback').hidden = true;
      retryDelay = 5;
      $('message').hidden = true;
      status('視聴中',true);
      break;
    case 'waiting':
      showLoading('読み込み中');
      status('読み込み中');
      startupTimer = setTimeout(() => directState(source,'error'),20000);
      break;
    case 'error':
    case 'ended':
      disposePlayer();
      failed('配信が途切れました。自動で再接続します。');
      break;
  }
}
window.addEventListener('message',e=>{
  if (broadcasterFrame && e.source === broadcasterFrame.contentWindow && e.origin === 'https://drtv.cg' &&
      ['playing','waiting','ended','error'].includes(e.data?.broadcastState)) {
    directState(broadcasterFrame,e.data.broadcastState);
  }
});

function lookup(refresh) {
  if (!bridge) {
    const token = request;
    startupTimer = setTimeout(()=>failed('配信先に応答がありません。再接続します。'),15000);
    if (refresh) liveLists.delete(current.id);
    (current.channel ? findLive(current) : Promise.resolve([])).then(ids => {
      if (token !== request) return;
      clearTimeout(startupTimer);
      candidates = ids;
      playNext();
    });
    return;
  }
  startupTimer = setTimeout(()=>failed('配信先に応答がありません。再接続します。'),15000);
  bridge.postMessage({action:'resolve', id:current.id, token:request, refresh});
}

function failed(text) {
  clearTimeout(startupTimer);
  expectedVideo = null;
  disposePlayer();
  showLoading(text);
  if (current) {
    const seconds = retryDelay;
    retryDelay = Math.min(seconds * 2, 60);
    // 3回続けてつながらない局は、待たせ続けずに状況を伝える（再接続は続ける）
    if (seconds >= 20) showLoading('この局は今つながりません。ほかの局を選ぶか、このままお待ちください（自動で再接続します）。');
    status(seconds + '秒後に再接続');
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => connect(true), seconds * 1000);
  } else {
    status('接続できません');
  }
}

function playNext() {
  clearTimeout(startupTimer);
  const next = candidates.find(id => !tried.has(id));
  if (next) {
    playStream(next);
  } else if (bridge && !refreshed) {
    refreshed = true;
    expectedVideo = null;
    showLoading('配信先を再確認中');
    status('配信先を再確認中');
    lookup(true);
  } else if (!bridge && endedVideo && !tried.has('replay:'+endedVideo)) {
    playStream('replay:'+endedVideo);
  } else if (current.channel && (!bridge || !current.liveTitle) && !tried.has('live_stream')) {
    playStream('live_stream');
  } else {
    failed('配信が途切れました。自動で再接続します。');
  }
}

function playStream(candidate) {
  tried.add(candidate);
  const replay = candidate.startsWith('replay:');
  const id = replay ? candidate.slice(7) : candidate;
  const frameTitle = current.name + (replay ? ' ニュース再放送' : ' 公式ライブ配信');
  expectedVideo = id;
  const token = request;
  $('video').hidden = false;
  showLoading('読み込み中');
  status('読み込み中');
  startupTimer = setTimeout(() => {
    if (request === token && expectedVideo === id) playNext();
  }, 12000);

  if (ready && id !== 'live_stream') {
    embed.title = frameTitle;
    player.loadVideoById(id);
    return;
  }
  disposePlayer();
  embed = makeYouTubeFrame(current,candidate,true);
  $('video').replaceChildren(embed);
  $('video').hidden = false;
  bindPlayer();
}
function makeYouTubeFrame(station,candidate,autoplay) {
  const id = candidate.replace(/^replay:/,'');
  const frameTitle = station.name + (candidate.startsWith('replay:') ? ' ニュース再放送' : ' 公式ライブ配信');
  const url = new URL('https://www.youtube.com/embed/' + id);
  if (id === 'live_stream') url.searchParams.set('channel',station.channel);
  for (const [k,v] of Object.entries({autoplay:autoplay?'1':'0', controls:'0', playsinline:'1', enablejsapi:'1', origin:location.origin, hl:'ja', rel:'0'})) url.searchParams.set(k,v);
  const frame = document.createElement('iframe');
  frame.title = frameTitle;
  frame.dataset.standby = String(!autoplay);
  frame.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
  frame.allowFullscreen = true;
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.tabIndex = -1;
  frame.src = url.href;
  return frame;
}

function bindPlayer(slot=null) {
  const frame = slot ? slot.frame : embed;
  if (!frame || !window.YT?.Player || (slot ? slot.player : player)) return;
  const api = new YT.Player(frame, {events:{
    onReady:e => {
      if (slot && standby===slot) {slot.ready=true;return;}
      if (embed === frame && e.target === player) {
        ready = true;
        if (frame.dataset.standby==='true') e.target.playVideo();
      }
    },
    onAutoplayBlocked:() => {if (!bridge && embed === frame) waitForGesture();},
    onStateChange:e => {
      if (embed !== frame || !expectedVideo) return;
      const id = e.target.getVideoData()?.video_id;
      if (expectedVideo !== 'live_stream' && id !== expectedVideo) return;
      // API の一覧には終わった配信も入る。生中継でなければ次の候補へ
      if (!bridge && expectedVideo !== 'live_stream' && !tried.has('replay:'+expectedVideo) && e.target.getVideoData()?.isLive === false && e.target.getDuration() > 0) {
        endedVideo ??= expectedVideo;
        playNext();
        return;
      }
      switch (e.data) {
        case YT.PlayerState.PLAYING:
          $('startPlayback').hidden = true;
          clearTimeout(startupTimer);
          retryDelay = 5;
          status(tried.has('replay:'+expectedVideo) ? 'ニュース再放送' : '視聴中',true);
          $('message').hidden = true;
          break;
        case YT.PlayerState.PAUSED:
          if (document.body.classList.contains('playing')) {
            clearTimeout(startupTimer);
            status('一時停止中');
          }
          break;
        case YT.PlayerState.BUFFERING:
          showLoading('読み込み中');
          status('読み込み中');
          clearTimeout(startupTimer);
          // 始まらないまま（放送予定の待機所など）なら次の候補へ。候補が尽きれば playNext が再接続に回す
          startupTimer = setTimeout(() => {
            if (embed === frame && !document.body.classList.contains('playing')) playNext();
          }, 20000);
          break;
        case YT.PlayerState.ENDED:
          playNext();
          break;
      }
    },
    onError:e => {
      if (slot && standby===slot) {disposeStandby();return;}
      if (embed !== frame || !expectedVideo) return;
      const id = e.target.getVideoData()?.video_id;
      if (id && expectedVideo !== 'live_stream' && id !== expectedVideo) return;
      playNext();
    }
  }});
  if (slot) slot.player = api;
  else player = api;
}
window.onYouTubeIframeAPIReady = ()=>{
  bindPlayer();
  if (standby?.frame) bindPlayer(standby);
};

function step(d) {
  const shown=matchingStations();
  if (!shown.length) return;
  const index=shown.indexOf(current);
  const next=index<0 ? (d>0?0:shown.length-1) : (index+d+shown.length)%shown.length;
  tune(shown[next],true);
}
function fullscreen(){if(bridge)bridge.postMessage({action:'full'});else if(document.fullscreenElement)document.exitFullscreen();else $('screen').requestFullscreen();}
function isMini() { return document.body.classList.contains('mini'); }
function setMini(value) { bridge?.postMessage({action:'mini', value}); }

function key(key){
  if($('guide').open){if(key==='Escape')$('guide').close();return;}
  if(key==='F8')setMini(!isMini());
  else if(key==='Escape'&&isMini())setMini(false);
  else if(key==='F11')fullscreen();
  else if(key==='Escape'&&document.body.classList.contains('theater'))fullscreen();
  else if(key==='ArrowLeft')step(-1);
  else if(key==='ArrowRight')step(1);
  else if(/^[1-9]$/.test(key)) {
    const station = stationsByCountry[Number(key)-1];
    if (station) tune(station,true);
  }
}
document.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||e.repeat)return;
  if(!['Escape','F8','F11'].includes(e.key)&&e.target.matches?.('input,select,textarea'))return;
  if(e.key==='/' && !$('guide').open && !isMini() && !document.body.classList.contains('theater')) {
    e.preventDefault();
    if(compactDirectory.matches && !$('directory').matches(':popover-open')) $('directory').showPopover();
    $('search').focus();
    $('search').select();
    return;
  }
  if(e.key==='Escape' && $('directory').matches(':popover-open')) {closeDirectory();return;}
  if(['ArrowLeft','ArrowRight','F8','F11','Escape'].includes(e.key)||/^[1-9]$/.test(e.key)){e.preventDefault();key(e.key);}
});
window.addEventListener('message',e=>{
  if(e.origin!=='https://www.youtube.com'||!embed||e.source!==embed.contentWindow)return;
  if(typeof e.data?.remoteKey==='string')key(e.data.remoteKey);

});
bridge?.addEventListener('message',e=>{
  const m=e.data;
  if (m.type==='video' && standby && m.token===standby.token) {prepareYouTube(standby,m.streams);return;}
  if (m.type === 'video' && m.token === request && !retryTimer) {
    candidates = m.streams;
    playNext();
  }
  if(m.type==='key')key(m.key);
  if(m.type==='toggleMute')$('mute').click();
  if(m.type==='toggleCaptions')$('captions').click();
  if(m.type==='restartCaptions')updateCaptions(document.body.classList.contains('playing'),true);
  if(m.type==='captionSize')setCaptionSize(m.value);
  if(m.type==='caption')showCaption(m);
  if(m.type==='mini') {
    if (m.value) closeDirectory();
    document.body.classList.toggle('mini',m.value);
    localStorage.setItem('mini',String(m.value));

  }
  if(m.type==='corner') {
    $('corner').value=m.value;
    localStorage.setItem('miniCorner',m.value);
  }
  if(m.type==='full') {
    if (m.value) closeDirectory();
    document.body.classList.toggle('theater',m.value);
  }
});
document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;renderList();});
function renderFavorite(){
  const on=favorites.has(current.id), button=$('favorite');
  button.classList.toggle('on',on);
  button.title=on?'お気に入りから削除':'お気に入りに追加';
  button.setAttribute('aria-label',button.title);button.setAttribute('aria-pressed',String(on));
}
$('favorite').onclick=()=>{
  if(!current)return;
  if(favorites.has(current.id))favorites.delete(current.id);else favorites.add(current.id);
  localStorage.setItem('favorites',JSON.stringify([...favorites]));renderFavorite();renderList();
};
document.querySelectorAll('.official').forEach(b=>b.onclick=()=>{if(bridge)bridge.postMessage({action:'official',id:current.id});else window.open(current.url,'_blank','noopener');});
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);$('full').onclick=fullscreen;
$('screen').ondblclick=()=>{if(document.body.classList.contains('theater'))fullscreen();};
$('search').oninput=renderList;
$('search').addEventListener('keydown', event=>{
  if(event.isComposing || event.keyCode===229) return;
  const first = $('stations').querySelector('.station');
  if(!first) return;
  if(event.key==='Enter') {event.preventDefault();first.click();}
  if(event.key==='ArrowDown') {event.preventDefault();first.focus();}
});
$('resetFilters').onclick=()=>{
  filter='すべて';
  $('search').value='';
  $('group').value='';
  updateCountries();
  $('country').value='';
  applyGeography();
  $('search').focus();
};
function applyGeography() {
  localStorage.setItem('newsGroup',$('group').value);
  localStorage.setItem('newsCountry',$('country').value);
  renderList();
  warmNearby();
}
$('group').onchange=()=>{updateCountries();applyGeography();};
$('country').onchange=applyGeography;
document.querySelectorAll('.desktop-guide').forEach(el=>{el.hidden = !bridge;});
$('mini').parentElement.hidden = !bridge;
$('mini').onclick=()=>setMini(true);
$('corner').onchange=()=>bridge?.postMessage({action:'corner',value:$('corner').value});
$('help').onclick=()=>$('guide').showModal();$('close').onclick=()=>$('guide').close();
function setupPreference(id, action) {
  const button = $(id);
  if (!bridge) { button.hidden = true; return; }
  function apply(enabled) {
    button.setAttribute('aria-pressed', String(enabled));
    bridge.postMessage({action, value:enabled});
    if (action === 'mute') updateCaptions(document.body.classList.contains('playing'),true);
  }
  apply(localStorage.getItem(action) === 'true');
  button.onclick = () => {
    const enabled = button.getAttribute('aria-pressed') !== 'true';
    localStorage.setItem(action, String(enabled));
    apply(enabled);
  };
}
$('captionSize').onchange = e=>setCaptionSize(e.target.value);
$('captionSize').parentElement.hidden = !bridge;
setCaptionSize(localStorage.getItem('captionSize'));
new ResizeObserver(reflowCaption).observe($('screen'));
$('captions').hidden = !bridge;
$('captions').setAttribute('aria-pressed',String(captionsEnabled));
$('captions').onclick = () => {
  captionsEnabled = !captionsEnabled;
  localStorage.setItem('translatedCaptions',String(captionsEnabled));
  $('captions').setAttribute('aria-pressed',String(captionsEnabled));
  updateCaptions(document.body.classList.contains('playing'),true);
};
updateCaptions(false,true);
setupPreference('pin', 'topmost');
setupPreference('mute', 'mute');
bridge?.postMessage({action:'corner',value:localStorage.getItem('miniCorner') || 'br'});
setMini(localStorage.getItem('mini') !== 'false');
window.addEventListener('pagehide',()=>{clearTimeout(standbyTimer);disposeStandby();});
window.addEventListener('pageshow',e=>{if(e.persisted && current) warmNearby();});
window.addEventListener('online', () => { if (retryTimer) connect(true); });
fetch('stations.json').then(r=>r.json()).then(list=>{
  stations=list;
  stations.forEach(s=>{
    s.searchText = [s.name,s.network,s.mark,s.lang,japaneseNames.of(s.country),englishNames.of(s.country),s.country,countryAliases[s.country]]
      .filter(Boolean).join('\n').normalize('NFKC').toLowerCase();
  });
  stationsByCountry = [...stations].sort((a,b)=>compareCountries(a.country,b.country));
  // Channel numbers follow the directory order so they count up without gaps.
  const width = Math.max(3,String(stationsByCountry.length).length);
  stationsByCountry.forEach((s,i)=>{s.number = String(i+1).padStart(width,'0');});
  const savedGroup=localStorage.getItem('newsGroup');
  if (Object.hasOwn(members,savedGroup)) $('group').value=savedGroup;
  updateCountries();
  const savedCountry=localStorage.getItem('newsCountry');
  if ([...$('country').options].some(option=>option.value===savedCountry)) $('country').value=savedCountry;
  renderList();
  tune(stations.find(s=>s.id===localStorage.getItem('station'))||stations[0],true);
}).catch(()=>failed('チャンネル一覧を読み込めませんでした。'));
