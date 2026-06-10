/* ═══════════════════════════════════════════════════════════
   LA ÚLTIMA NOCHE · SHARED JS LIBRARY
   collage.js — LUN namespace, utilities, WebSocket manager
   ═══════════════════════════════════════════════════════════ */

(function(global){
  'use strict';

  function backendBase(){
    return String(global.LUN_BACKEND_URL || global.__LUN_BACKEND_URL__ || '').replace(/\/+$/, '');
  }

  function apiUrl(path){
    const url = String(path || '');
    if(/^https?:\/\//i.test(url)) return url;
    const base = backendBase();
    if(!base) return url;
    return base + (url.startsWith('/') ? url : '/' + url);
  }

  function wsUrl(path=''){
    const base = backendBase();
    if(base){
      const u = new URL(base);
      u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
      return u.origin + path;
    }
    return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${path}`;
  }

  /* ─── CONSTANTES ─── */
  const TEAM_COLOR = {
    rojo:     '#c0392b',
    azul:     '#2980b9',
    amarillo: '#d4ac0d',
    verde:    '#27ae60',
  };
  const TEAM_ORDER  = ['rojo','azul','amarillo','verde'];
  const TEAM_LABEL  = { rojo:'Equipo Rojo', azul:'Equipo Azul', amarillo:'Equipo Amarillo', verde:'Equipo Verde' };
  const TEAMS       = { rojo:'🔴 ROJO', azul:'🔵 AZUL', amarillo:'🟡 AMARILLO', verde:'🟢 VERDE' };
  const TEAM_EMOJI  = { rojo:'🔴', azul:'🔵', amarillo:'🟡', verde:'🟢' };

  /* ─── ESCAPING ─── */
  function esc(s){
    return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  /* ─── DETERMINISTIC PSEUDO-RANDOM (seeded) ─── */
  function rand(seed){
    let h = 0;
    for(let i = 0; i < seed.length; i++){
      h = Math.imul(31, h) + seed.charCodeAt(i) | 0;
    }
    h = (h ^ (h >>> 16)) * 0x45d9f3b | 0;
    h = (h ^ (h >>> 16)) * 0x45d9f3b | 0;
    h ^= (h >>> 16);
    return (h >>> 0) / 0xffffffff;
  }

  /* rotación decorativa determinista */
  function rot(seed, max=3){
    return ((rand(seed) * 2 - 1) * max).toFixed(2) + 'deg';
  }

  /* ─── TIEMPO ─── */
  function hhmm(){
    const d = new Date();
    return d.getHours().toString().padStart(2,'0') + ':' + d.getMinutes().toString().padStart(2,'0');
  }
  function fecha(){
    const d = new Date();
    const dias   = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
    const meses  = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
    return `${dias[d.getDay()]} ${d.getDate()} de ${meses[d.getMonth()]}`;
  }

  /* ─── STAGE SCALING ─── */
  function fitStage(selector){
    const el = typeof selector === 'string' ? document.querySelector(selector) : selector;
    if(!el) return;
    function doFit(){
      const vv = window.visualViewport;
      const sw = vv ? vv.width : window.innerWidth;
      const sh = vv ? vv.height : window.innerHeight;
      const scale = Math.min(sw/1920, sh/1080);
      el.style.transformOrigin = 'top left';
      el.style.transform = `scale(${scale})`;
      el.style.left  = Math.round((sw - 1920*scale)/2) + 'px';
      el.style.top   = '0px';
      el.style.position = 'absolute';
    }
    doFit();
    window.addEventListener('resize', doFit);
    window.visualViewport?.addEventListener('resize', doFit);
    document.addEventListener('fullscreenchange', doFit);
    el.__lunFitStage = doFit;
    return doFit;
  }

  /* ─── POLLING (REST fallback) ─── */
  function poll(url, cb, interval=3000){
    let running = true;
    async function tick(){
      if(!running) return;
      try {
        const r = await fetch(apiUrl(url), { cache:'no-store' });
        if(r.ok) cb(await r.json());
      } catch{}
      if(running) setTimeout(tick, interval);
    }
    tick();
    return { stop(){ running = false; } };
  }

  /* ─── STRING LIGHTS (decoración superior) ─── */
  function buildStringLights(container){
    if(!container) return;
    const colors = ['#ff4f93','#e5893a','#aec53a','#c98cf2','#e8be3e','#3a86ff','#ff4f93'];
    let html = '';
    for(let i=0;i<28;i++){
      const x = (i/(27))*1920;
      const sag = Math.sin(i/27*Math.PI)*22;
      const col = colors[i%colors.length];
      html += `<div style="position:absolute;left:${x-6}px;top:${18+sag}px;width:12px;height:18px;border-radius:3px 3px 6px 6px;background:${col};box-shadow:0 0 14px 3px ${col},0 0 4px ${col};opacity:.9"></div>`;
      if(i<27){
        const nx = (((i+1)/27)*1920);
        const nsag = Math.sin((i+1)/27*Math.PI)*22;
        const cx=(x+nx)/2, cy=Math.max(sag,nsag)+6;
        html += `<svg style="position:absolute;left:${x}px;top:${sag}px;overflow:visible;pointer-events:none" width="${nx-x}" height="${cy-Math.min(sag,nsag)+12}"><path d="M0,${9} Q${(nx-x)/2},${cy-sag+6} ${nx-x},${nsag-sag+9}" stroke="rgba(255,255,255,.25)" stroke-width="1.5" fill="none"/></svg>`;
      }
    }
    container.innerHTML = html;
  }

  /* ─── WEBSOCKET MANAGER ─── */
  function createWS(opts){
    /* opts: { url, onMessage, onOpen, onClose, onReconnect } */
    let ws = null, retries = 0, dead = false;
    const MAX_RETRY = 999, BASE = 1200, MAX_DELAY = 12000;

    function connect(){
      const url = opts.url || wsUrl();
      ws = new WebSocket(url);
      ws.onopen = function(){
        retries = 0;
        if(opts.onOpen) opts.onOpen(ws);
      };
      ws.onmessage = function(e){
        try {
          const msg = JSON.parse(e.data);
          if(opts.onMessage) opts.onMessage(msg, ws);
        } catch{}
      };
      ws.onclose = function(){
        if(dead) return;
        if(opts.onClose) opts.onClose();
        const delay = Math.min(BASE * Math.pow(1.4, retries++), MAX_DELAY);
        if(retries < MAX_RETRY) setTimeout(connect, delay);
        if(opts.onReconnect) opts.onReconnect(retries, delay);
      };
      ws.onerror = function(){};
    }

    connect();

    return {
      send(msg){ if(ws && ws.readyState===1) ws.send(JSON.stringify(msg)); },
      close(){ dead=true; if(ws) ws.close(); },
      get readyState(){ return ws ? ws.readyState : 3; },
    };
  }

  /* ─── SVG AVATAR (emoji-fallback para foto de perfil) ─── */
  function avatarSVG(name, team, size=48){
    const col = TEAM_COLOR[team] || '#888';
    const initial = (name||'?')[0].toUpperCase();
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
      <circle cx="${size/2}" cy="${size/2}" r="${size/2}" fill="${col}"/>
      <text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle"
        font-family="Anton,sans-serif" font-size="${size*.46}px" fill="rgba(255,255,255,.9)">${esc(initial)}</text>
    </svg>`;
  }

  function avatarDataURI(name, team, size=48){
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(avatarSVG(name,team,size));
  }

  /* ─── VINYL DISC HTML ─── */
  function vinylHTML(coverSrc, size=330){
    const half = size/2;
    return `<div class="vinyl-wrap" style="width:${size}px;height:${size}px">
      <div class="glow-pool" style="width:${size+60}px;height:${size+60}px;left:-30px;top:-30px"></div>
      <div class="vinyl">
        <div class="label"><img src="${esc(coverSrc||'')}" alt="" onerror="this.style.visibility='hidden'"></div>
      </div>
      <div class="vinyl-shine"></div>
      <div class="vinyl-hole"></div>
    </div>`;
  }

  /* ─── SCORE BAR ─── */
  function scoreBar(players, maxVisible=8){
    const sorted = players.slice().sort((a,b)=>(b.points||0)-(a.points||0)).slice(0,maxVisible);
    const max = sorted.length ? Math.max(...sorted.map(p=>p.points||0),1) : 1;
    return sorted.map((p,i)=>{
      const pct = Math.round((p.points||0)/max*100);
      const col = TEAM_COLOR[p.team]||'#888';
      const lead = i===0 && (p.points||0)>0;
      return `<div class="sb-row ${lead?'sb-lead':''}">
        <span class="sb-pos">${i+1}</span>
        <span class="sb-dot" style="background:${col}"></span>
        <span class="sb-name">${esc(p.name||'?')}</span>
        <div class="sb-bar-wrap"><div class="sb-bar" style="width:${pct}%;background:${col}"></div></div>
        <span class="sb-pts">${p.points||0}</span>
      </div>`;
    }).join('');
  }

  /* ─── FORMATO TIEMPO ─── */
  function fmtMs(ms){
    ms = Number(ms)||0;
    const s = Math.floor(ms/1000);
    return Math.floor(s/60)+':'+(s%60).toString().padStart(2,'0');
  }
  function fmtSecs(s){
    s = Math.max(0,Math.floor(Number(s)||0));
    return Math.floor(s/60)+':'+(s%60).toString().padStart(2,'0');
  }

  /* ─── EXPORT ─── */
  global.LUN = {
    /* data */
    TEAM_COLOR, TEAM_ORDER, TEAM_LABEL, TEAMS, TEAM_EMOJI,
    /* utils */
    esc, rand, rot, hhmm, fecha, fmtMs, fmtSecs, apiUrl, wsUrl,
    /* dom */
    fitStage, poll, buildStringLights,
    /* ws */
    createWS,
    /* graphics */
    avatarSVG, avatarDataURI, vinylHTML, scoreBar,
  };

})(window);
