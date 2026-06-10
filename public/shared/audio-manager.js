(function(){
  const clamp = (n, a=0, b=1) => Math.max(a, Math.min(b, Number(n) || 0));
  const nowMs = () => Date.now();

  const TRACKS = {
    hub:        { bpm:72,  root:196, mood:'warm',     density:.42, color:'#e58b58' },
    voting:    { bpm:84,  root:220, mood:'pulse',    density:.48, color:'#e8be3e' },
    impostor:  { bpm:68,  root:146, mood:'dark',     density:.46, color:'#b5443a' },
    contrabando:{bpm:104, root:110, mood:'mission',  density:.62, color:'#c08a3e' },
    contrabando_rush:{ bpm:126, root:110, mood:'rush', density:.82, color:'#d2342a' },
    plano:     { bpm:86,  root:174, mood:'cinema',   density:.52, color:'#c98cf2' },
    caso:      { bpm:66,  root:164, mood:'suspense', density:.42, color:'#e8be3e' },
    pintamonas:{ bpm:116, root:262, mood:'play',     density:.58, color:'#ff4f93' },
    examen:    { bpm:122, root:131, mood:'final',    density:.76, color:'#3a86ff' },
    results:   { bpm:78,  root:196, mood:'resolve',  density:.44, color:'#aec53a' },
    ranking:   { bpm:92,  root:220, mood:'prize',    density:.52, color:'#e8be3e' },
    finale:    { bpm:118, root:196, mood:'final',    density:.9,  color:'#3a86ff' },
    critical:  { bpm:132, root:98,  mood:'rush',     density:.88, color:'#d2342a' },
  };

  const SFX = {
    hub:'soft', start:'open', game_open:'open', close:'close', phase:'phase',
    role:'reveal', turn:'turn', debate:'debate', vote:'vote', vote_end:'voteEnd',
    ready:'ready', seal:'seal', result:'result', results:'result',
    ranking:'ranking', points:'points', win:'victory', victory:'victory',
    defeat:'defeat', out:'defeat', tick:'tick', warning:'warning',
    tension10:'tension10', tension5:'tension5', alert:'alert',
    siren:'siren', static:'static', leader:'leader', mission:'mission',
    deliver:'deliver', megadeliver:'mega', blocked:'blocked',
    urgent:'urgent', rare:'rare', fragile:'fragile', double:'double',
    heavy:'heavy', covert:'covert', market:'market', priority:'priority',
    token:'points', shield:'seal',
  };

  class AudioManager {
    constructor(){
      this.ctx = null;
      this.master = null;
      this.musicBus = null;
      this.sfxBus = null;
      this.unlocked = false;
      this.desiredTrack = null;
      this.currentTrack = null;
      this.activeSlot = null;
      this.last = { phase:'', game:'', status:'', voteTotal:0, voteOpen:null, sfx:'', scoreSig:'', timerBucket:'' };
      this.queueTimers = [];
      this.masterVolume = .85;
      this.musicVolume = .36;
      this.sfxVolume = .78;
      this.muted = false;
      this.bindUnlock();
    }

    bindUnlock(){
      const unlock = () => this.unlock();
      window.addEventListener('pointerdown', unlock, { passive:true });
      window.addEventListener('keydown', unlock, { passive:true });
      window.addEventListener('touchstart', unlock, { passive:true });
    }

    init(){
      if(this.ctx) return this.ctx;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if(!Ctx) return null;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.musicBus = this.ctx.createGain();
      this.sfxBus = this.ctx.createGain();
      this.musicBus.connect(this.master);
      this.sfxBus.connect(this.master);
      this.master.connect(this.ctx.destination);
      this.applyVolumes(0);
      return this.ctx;
    }

    unlock(){
      const ctx = this.init();
      if(!ctx) return null;
      if(ctx.state === 'suspended') ctx.resume().catch(()=>{});
      this.unlocked = true;
      if(this.desiredTrack && !this.activeSlot) this.playMusic(this.desiredTrack, { immediate:true });
      return ctx;
    }

    setVolume(opts={}){
      if(opts.masterVolume != null) this.masterVolume = clamp(opts.masterVolume);
      if(opts.musicVolume != null) this.musicVolume = clamp(opts.musicVolume);
      if(opts.sfxVolume != null) this.sfxVolume = clamp(opts.sfxVolume);
      if(opts.muted != null) this.muted = !!opts.muted;
      this.applyVolumes(.18);
    }

    applyVolumes(time=.12){
      if(!this.ctx || !this.master) return;
      const t = this.ctx.currentTime + .01;
      const master = this.muted ? 0 : this.masterVolume;
      this.master.gain.setTargetAtTime(master, t, Math.max(.01, time));
      this.musicBus.gain.setTargetAtTime(this.musicVolume, t, Math.max(.01, time));
      this.sfxBus.gain.setTargetAtTime(this.sfxVolume, t, Math.max(.01, time));
    }

    playMusic(trackName='hub', opts={}){
      const track = TRACKS[trackName] ? trackName : 'hub';
      this.desiredTrack = track;
      if(!this.unlocked || !this.init()) return;
      if(this.currentTrack === track && this.activeSlot) return;
      this.crossfade(track, opts.duration == null ? 2.6 : opts.duration);
    }

    fadeIn(track='hub', duration=2){ this.playMusic(track, { duration }); }

    fadeOut(duration=1.2){
      if(this.activeSlot) this.stopSlot(this.activeSlot, duration);
      this.activeSlot = null;
      this.currentTrack = null;
    }

    crossfade(trackName, duration=2.4){
      const old = this.activeSlot;
      const next = this.startSlot(trackName, duration);
      this.activeSlot = next;
      this.currentTrack = trackName;
      if(old) this.stopSlot(old, duration);
    }

    stopAll(){
      if(this.activeSlot) this.stopSlot(this.activeSlot, .25);
      this.activeSlot = null;
      this.currentTrack = null;
      this.desiredTrack = null;
      this.queueTimers.forEach(clearTimeout);
      this.queueTimers = [];
    }

    queue(fn, delay=0){
      const id = setTimeout(()=>{ try{ fn(); }catch{} }, Math.max(0, delay));
      this.queueTimers.push(id);
      return id;
    }

    startSlot(trackName, fade=1.8){
      const ctx = this.ctx;
      const spec = TRACKS[trackName] || TRACKS.hub;
      const slot = { trackName, spec, gain:ctx.createGain(), timers:[], nodes:[], step:0, stopped:false };
      slot.gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      slot.gain.connect(this.musicBus);
      slot.gain.gain.exponentialRampToValueAtTime(.95, ctx.currentTime + Math.max(.08, fade));
      const tick = () => this.scheduleMusicStep(slot);
      tick();
      slot.timers.push(setInterval(tick, Math.max(120, (60000 / spec.bpm) / 2)));
      return slot;
    }

    stopSlot(slot, fade=1.2){
      if(!slot || slot.stopped) return;
      slot.stopped = true;
      const ctx = this.ctx;
      try{
        slot.gain.gain.cancelScheduledValues(ctx.currentTime);
        slot.gain.gain.setValueAtTime(Math.max(0.0001, slot.gain.gain.value || .001), ctx.currentTime);
        slot.gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + Math.max(.05, fade));
      }catch{}
      setTimeout(()=>{
        slot.timers.forEach(clearInterval);
        slot.nodes.forEach(n=>{ try{ n.stop && n.stop(); }catch{} });
        try{ slot.gain.disconnect(); }catch{}
      }, Math.max(120, fade * 1000 + 120));
    }

    scheduleMusicStep(slot){
      if(!slot || slot.stopped || !this.ctx) return;
      const ctx = this.ctx;
      const spec = slot.spec;
      const beat = 60 / spec.bpm;
      const step = slot.step++;
      const t = ctx.currentTime + .04;
      const root = spec.root;
      const mood = spec.mood;
      const density = spec.density;
      const should = (mod, offset=0) => ((step + offset) % mod) === 0;

      if(should(8)) this.note(root / 2, t, beat*2.2, 'sine', .045, slot);
      if(['warm','cinema','final','resolve','prize'].includes(mood) && should(16)){
        [root, root*1.25, root*1.5].forEach((f,i)=>this.note(f, t+i*.06, beat*5.5, 'sine', .026, slot));
      }
      if(mood === 'dark' && should(6)){
        this.note(root, t, beat*3, 'sawtooth', .024, slot, 900);
        this.note(root*1.06, t+.02, beat*2.5, 'sine', .018, slot, 700);
      }
      if(['mission','rush'].includes(mood)){
        if(should(2)) this.note(root, t, beat*.42, 'square', mood === 'rush' ? .05 : .038, slot, 620);
        if(should(4,1)) this.noise(t, .045, mood === 'rush' ? .06 : .035, slot);
      }
      if(mood === 'play'){
        const seq = [1, 1.25, 1.5, 2, 1.5, 1.25, 1.75, 1.33];
        if(Math.random() < density) this.note(root * seq[step % seq.length], t, beat*.28, 'triangle', .034, slot, 1800);
        if(should(4,2)) this.noise(t, .035, .025, slot);
      }
      if(mood === 'suspense' && should(5)){
        this.note(root * (step % 2 ? 1.19 : 1.12), t, beat*2.4, 'sine', .022, slot, 800);
      }
      if(mood === 'pulse' && should(2)){
        this.note(root, t, beat*.28, 'triangle', .03, slot, 1000);
      }
      if(['final','rush'].includes(mood) && should(8,4)){
        this.note(root*2, t, beat*.85, 'sawtooth', .025, slot, 1500);
      }
    }

    note(freq, time, len, type='sine', vol=.05, slot=null, filterFreq=0){
      const ctx = this.ctx; if(!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(30, freq), time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(vol, time + .025);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(.04, len));
      let out = gain;
      if(filterFreq){
        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(filterFreq, time);
        osc.connect(filt).connect(gain);
      }else{
        osc.connect(gain);
      }
      gain.connect(slot ? slot.gain : this.sfxBus);
      osc.start(time);
      osc.stop(time + len + .08);
      if(slot) slot.nodes.push(osc);
    }

    noise(time, len=.08, vol=.04, slot=null){
      const ctx = this.ctx; if(!ctx) return;
      const buffer = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * len)), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for(let i=0;i<data.length;i++) data[i] = (Math.random()*2-1) * (1 - i/data.length);
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(900, time);
      gain.gain.setValueAtTime(vol, time);
      gain.gain.exponentialRampToValueAtTime(.0001, time + len);
      src.buffer = buffer;
      src.connect(hp).connect(gain).connect(slot ? slot.gain : this.sfxBus);
      src.start(time);
      if(slot) slot.nodes.push(src);
    }

    playSFX(kind='phase', opts={}){
      if(!this.unlocked || !this.init()) return;
      const name = SFX[kind] || kind || 'phase';
      const ctx = this.ctx;
      const t = ctx.currentTime + .01;
      const root = opts.freq || 220;
      const burst = (freqs, len=.45, type='sine', vol=.08, gap=.045) => {
        freqs.forEach((f,i)=>this.note(f, t + i*gap, len, type, vol, null, opts.filter || 0));
      };
      if(name === 'tick') return burst([720], .09, 'triangle', .045);
      if(name === 'vote') return burst([330, 440], .18, 'triangle', .06);
      if(name === 'voteEnd') return burst([440, 330, 220], .2, 'triangle', .065);
      if(name === 'open') return burst([196, 294, 392], .38, 'sine', .07);
      if(name === 'close') return burst([330, 247, 185], .34, 'sine', .06);
      if(name === 'reveal') return burst([246, 369, 554], .5, 'sine', .065);
      if(name === 'turn') return burst([294, 330], .25, 'triangle', .055);
      if(name === 'debate') return burst([220, 196, 247], .34, 'sine', .048);
      if(name === 'ready') return burst([280, 420], .2, 'triangle', .045);
      if(name === 'seal') return burst([390, 260], .22, 'triangle', .06);
      if(name === 'result') return burst([392, 523, 392], .34, 'sine', .07);
      if(name === 'ranking') return burst([392, 523, 659], .46, 'sine', .075);
      if(name === 'points') return burst([494, 659, 988], .28, 'triangle', .07, .035);
      if(name === 'victory') return burst([392, 523, 659, 784, 1046], .72, 'sine', .09, .07);
      if(name === 'defeat') return burst([220, 185, 146], .42, 'sawtooth', .048, .06);
      if(name === 'warning' || name === 'tension10') return burst([196, 196, 233], .18, 'sawtooth', .055, .11);
      if(name === 'tension5') return burst([196, 233, 277, 330], .14, 'sawtooth', .065, .075);
      if(name === 'alert') return burst([175, 175, 220, 175], .16, 'sawtooth', .075, .11);
      if(name === 'siren'){ burst([330, 660, 330, 660], .22, 'sawtooth', .075, .12); return; }
      if(name === 'static'){ for(let i=0;i<5;i++) this.noise(t+i*.08, .055, .06); return; }
      if(name === 'leader') return burst([247, 370, 494, 740], .32, 'sine', .075, .055);
      if(name === 'mission') return burst([110, 220, 330], .32, 'square', .06, .055);
      if(name === 'deliver') return burst([262, 392, 523], .36, 'triangle', .075, .045);
      if(name === 'mega') return burst([196, 392, 523, 784], .48, 'sawtooth', .085, .05);
      if(name === 'blocked') return burst([164, 146], .34, 'sawtooth', .06, .08);
      if(['urgent','rare','fragile','double','heavy','covert','market','priority'].includes(name)){
        const maps = {
          urgent:[220,440,660], rare:[330,494,988], fragile:[660,494,330],
          double:[262,262,523], heavy:[98,147,196], covert:[185,277,370],
          market:[247,330,415,494], priority:[196,392,784],
        };
        return burst(maps[name], .36, name === 'heavy' ? 'sawtooth' : 'triangle', .065, .05);
      }
      return burst([root, root*1.25], .24, 'sine', .045);
    }

    syncState(sv, opts={}){
      if(!sv) return;
      if(sv.audio) this.setVolume(sv.audio);
      const track = this.trackForState(sv);
      if(track) this.playMusic(track);
      const doSfx = opts.sfx !== false;
      const phase = String(sv.phase || '').toUpperCase();
      const gs = sv.gameState || {};
      const status = gs.status || gs.phase || '';
      const game = gs.type || sv.activeGame || '';
      if(phase && phase !== this.last.phase){
        const phaseSfx = { VOTING:'vote', GAME_INTRO:'open', GAME_ACTIVE:'start', GAME:'start', RESULTS:'result', RANKING:'ranking', AWARDS:'victory', SHOWCASE:'victory', HUB:'hub' }[phase];
        if(doSfx && phaseSfx) this.playSFX(phaseSfx);
      }
      if(status && status !== this.last.status){
        const statusSfx = this.sfxForStatus(status);
        if(doSfx && statusSfx) this.playSFX(statusSfx);
      }
      if(sv.vote){
        const total = Number(sv.vote.total || 0);
        if(doSfx && total > (this.last.voteTotal || 0)) this.playSFX('vote');
        if(doSfx && this.last.voteOpen === true && sv.vote.open === false) this.playSFX('vote_end');
        this.last.voteTotal = total;
        this.last.voteOpen = sv.vote.open;
      }
      const sfxKey = gs.sfx ? `${gs.sfx.id}:${gs.sfx.ts || ''}` : '';
      if(doSfx && sfxKey && sfxKey !== this.last.sfx) this.playSFX(gs.sfx.id);
      const scoreSig = JSON.stringify(gs.scores || gs.scoreEvents || gs.lastRoundDeltas || '');
      if(doSfx && this.last.scoreSig && scoreSig !== this.last.scoreSig) this.playSFX('points');
      this.last.scoreSig = scoreSig;
      if(doSfx) this.handleTimerTension(gs);
      this.last.phase = phase;
      this.last.status = status;
      this.last.game = game;
      this.last.sfx = sfxKey;
    }

    trackForState(sv){
      const phase = String(sv.phase || '').toUpperCase();
      const gs = sv.gameState || {};
      const name = `${gs.type || sv.activeGame || ''}`.toLowerCase();
      const end = gs.timerEnd || gs.phaseEndsAt || gs.endsAt || 0;
      const left = end ? Math.ceil((end - nowMs()) / 1000) : 0;
      const critical = left > 0 && left <= 10 && ['GAME_ACTIVE','GAME','VOTING'].includes(phase);
      if(critical) return name.includes('contrabando') ? 'contrabando_rush' : 'critical';
      if(['STANDBY','JOIN_SESSION','HUB','LOBBY','TEAM_REVEAL'].includes(phase)) return 'hub';
      if(phase === 'VOTING') return 'voting';
      if(phase === 'RESULTS') return 'results';
      if(phase === 'RANKING') return 'ranking';
      if(['AWARDS','SHOWCASE','FINAL'].includes(phase)) return 'finale';
      if(name.includes('impostor')) return 'impostor';
      if(name.includes('contrabando')) return (gs.finalRush || gs.status === 'CONTRABANDO_FINAL_RUSH') ? 'contrabando_rush' : 'contrabando';
      if(name.includes('plano')) return 'plano';
      if(name.includes('caso')) return 'caso';
      if(name.includes('pintamonas')) return 'pintamonas';
      if(name.includes('examen')) return 'examen';
      if(['GAME_INTRO','GAME_ACTIVE','GAME'].includes(phase)) return 'hub';
      return 'hub';
    }

    sfxForStatus(status){
      if(/VOTING/.test(status)) return 'vote';
      if(/VOTE_RESULTS|RESULTS/.test(status)) return 'result';
      if(/WINNER|GAME_END|END/.test(status)) return 'victory';
      if(/FINAL_RUSH/.test(status)) return 'alert';
      if(/EVENT/.test(status)) return 'alert';
      if(/ROLE|REVEAL|BRIEFING|GENERATING|PREPARATION/.test(status)) return 'reveal';
      if(/TURN_ACTIVE|DRAWING|ACTIVE/.test(status)) return 'start';
      if(/ELIMINATION/.test(status)) return 'defeat';
      return 'phase';
    }

    handleTimerTension(gs){
      if(!gs) return;
      const end = gs.timerEnd || gs.phaseEndsAt || gs.endsAt || gs.prepEndsAt || 0;
      if(!end) { this.last.timerBucket = ''; return; }
      const left = Math.ceil((end - nowMs()) / 1000);
      let bucket = '';
      if(left > 0 && left <= 3) bucket = `tick:${left}`;
      else if(left > 0 && left <= 5) bucket = 'five';
      else if(left > 0 && left <= 10) bucket = 'ten';
      if(bucket && bucket !== this.last.timerBucket){
        if(bucket.startsWith('tick')) this.playSFX('tick');
        else if(bucket === 'five') this.playSFX('tension5');
        else if(bucket === 'ten') this.playSFX('tension10');
      }
      this.last.timerBucket = bucket;
    }
  }

  window.LUNAudioManager = AudioManager;
  window.LUNAudio = window.LUNAudio || new AudioManager();
})();
