/* NOVA action kit. Written for the RTY Buildathon #2 by team NOVA's coding agent.
   A small engine layer the harness gives to every generated 3D game: cel-shaded animated fighters,
   enemies, energy effects, arenas, camera and HUD. Depends only on the global THREE. No network, no assets. */
(function () {
  'use strict';
  var T = THREE;
  var NOVA = {};

  // ---------- helpers ----------
  function rng(seed) { var a = seed >>> 0; return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function lerp(a, b, k) { return a + (b - a) * k; }
  var _glow = null;
  function glowTexture() {
    if (_glow) return _glow;
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    _glow = new T.CanvasTexture(c); return _glow;
  }
  var _rune = null;
  function runeTexture() {
    if (_rune) return _rune;
    var c = document.createElement('canvas'); c.width = c.height = 256; var x = c.getContext('2d'); x.strokeStyle = '#fff'; x.fillStyle = '#fff'; x.translate(128, 128);
    [[120, 5], [104, 2], [70, 3], [40, 2]].forEach(function (r) { x.lineWidth = r[1]; x.beginPath(); x.arc(0, 0, r[0], 0, 6.283); x.stroke(); });
    for (var i = 0; i < 24; i++) { x.save(); x.rotate(i * 6.283 / 24); x.fillRect(-1.5, 106, 3, i % 2 ? 8 : 13); x.restore(); }
    for (var k = 0; k < 8; k++) { x.save(); x.rotate(k * 6.283 / 8); x.beginPath(); x.moveTo(0, 74); x.lineTo(9, 96); x.lineTo(-9, 96); x.closePath(); x.fill(); x.restore(); }
    x.lineWidth = 2; [0, 1].forEach(function (t) { x.beginPath(); for (var j = 0; j < 3; j++) { var a = t * 1.047 + j * 2.094; x[j ? 'lineTo' : 'moveTo'](Math.cos(a) * 70, Math.sin(a) * 70); } x.closePath(); x.stroke(); });
    _rune = new T.CanvasTexture(c); return _rune;
  }
  // Floating name + health bar above a character: target.setHealth(0..1, 'NAME').
  function addBar(root) {
    var c = document.createElement('canvas'); c.width = 256; c.height = 64; var tex = new T.CanvasTexture(c);
    var sp = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthTest: false })); sp.visible = false; sp.renderOrder = 10; root.add(sp);
    root.setHealth = function (frac, label) {
      var s = root.scale.x || 1; sp.position.y = root.height / s + 0.5; sp.scale.set(2.3 / s, 0.58 / s, 1); sp.visible = frac > 0;
      var x = c.getContext('2d'); x.clearRect(0, 0, 256, 64); x.font = '900 22px system-ui,sans-serif'; x.textAlign = 'center'; x.lineWidth = 5; x.strokeStyle = '#0a0a12';
      if (label) { x.strokeText(String(label), 128, 22); x.fillStyle = '#fff'; x.fillText(String(label), 128, 22); }
      x.fillStyle = '#0a0a12'; x.fillRect(18, 34, 220, 20); x.fillStyle = '#3a1620'; x.fillRect(22, 38, 212, 12); x.fillStyle = '#ff4a4a'; x.fillRect(22, 38, 212 * Math.max(0, Math.min(1, frac)), 12); tex.needsUpdate = true; return root;
    };
  }
  var _ramp = null;
  function toonRamp() {
    if (_ramp) return _ramp;
    var d = new Uint8Array([90, 90, 90, 255, 170, 170, 170, 255, 255, 255, 255, 255]);
    _ramp = new T.DataTexture(d, 3, 1, T.RGBAFormat); _ramp.minFilter = _ramp.magFilter = T.NearestFilter; _ramp.needsUpdate = true; return _ramp;
  }
  function toon(color, emissive) { return new T.MeshToonMaterial({ color: color, gradientMap: toonRamp(), emissive: emissive || 0x000000 }); }
  var OUTLINE = new T.MeshBasicMaterial({ color: 0x0a0a12, side: T.BackSide });
  function outlined(geo, mat, thick) {
    var m = new T.Mesh(geo, mat);
    var o = new T.Mesh(geo, OUTLINE); o.scale.setScalar(thick || 1.08); o.userData.outline = true; m.add(o);
    return m;
  }
  NOVA.glow = function (color, size) {
    var s = new T.Sprite(new T.SpriteMaterial({ map: glowTexture(), color: color, blending: T.AdditiveBlending, depthWrite: false, transparent: true }));
    s.scale.setScalar(size || 1); return s;
  };
  NOVA.toon = toon;
  NOVA.outlined = outlined;

  // ---------- sound: soft synthesised effects and an announcer voice ----------
  var SFX = (function () {
    var ctx = null, master = null, last = {}, noiseBuf = null;
    function ensure() {
      if (ctx) return ctx;
      try { var AC = window.AudioContext || window.webkitAudioContext; ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.55; var comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); var d = noiseBuf.getChannelData(0), b = 0; for (var i = 0; i < d.length; i++) { b = b * 0.92 + (Math.random() * 2 - 1) * 0.08; d[i] = b * 3; }
      } catch (e) { ctx = null; }
      return ctx;
    }
    ['keydown', 'pointerdown'].forEach(function (ev) { window.addEventListener(ev, function () { var c = ensure(); if (c && c.state === 'suspended') c.resume(); }, true); });
    function ok() { return ctx && ctx.state === 'running'; }
    function gate(k, ms) { var n = performance.now(); if (last[k] && n - last[k] < ms) return false; last[k] = n; return true; }
    function tone(type, f0, f1, dur, vol, delay, lp) {
      if (!ok()) return; var t = ctx.currentTime + (delay || 0), o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
      o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      f.type = 'lowpass'; f.frequency.value = lp || 1800; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.014); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(f); f.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
    }
    function air(dur, vol, lp0, lp1, delay) {
      if (!ok()) return; var t = ctx.currentTime + (delay || 0), n = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
      n.buffer = noiseBuf; n.loop = true; f.type = 'lowpass'; f.Q.value = 0.7; f.frequency.setValueAtTime(lp0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, lp1), t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      n.connect(f); f.connect(g); g.connect(master); n.start(t); n.stop(t + dur + 0.05);
    }
    var api = {
      hit: function (power) { if (!gate('hit', 50)) return; var p = power === undefined ? 0.5 : power; tone('sine', 170 + 70 * p, 46, 0.17 + 0.1 * p, 0.6, 0, 800); tone('triangle', 480, 170, 0.07, 0.14, 0, 2200); air(0.08, 0.1, 1300, 260); },
      block: function () { if (!gate('block', 60)) return; tone('triangle', 820, 520, 0.09, 0.16, 0, 2600); tone('sine', 280, 190, 0.09, 0.22, 0, 900); },
      whoosh: function () { if (!gate('whoosh', 90)) return; air(0.17, 0.09, 420, 2400); },
      blast: function () { if (!gate('blast', 90)) return; tone('sine', 300, 900, 0.24, 0.22, 0, 2400); tone('triangle', 150, 84, 0.32, 0.24, 0, 700); air(0.28, 0.07, 700, 2800); },
      boom: function () { if (!gate('boom', 120)) return; tone('sine', 112, 30, 0.65, 0.75, 0, 420); tone('sine', 220, 60, 0.3, 0.25, 0, 700); air(0.5, 0.16, 900, 110); },
      bell: function () { if (!gate('bell', 300)) return; tone('sine', 880, 876, 1.3, 0.22, 0, 5000); tone('sine', 1320, 1314, 0.9, 0.1, 0, 5000); tone('sine', 440, 438, 1.1, 0.1, 0, 3000); },
      ko: function () { tone('sine', 520, 96, 0.95, 0.32, 0, 1600); tone('sine', 110, 30, 0.9, 0.7, 0.05, 400); air(0.7, 0.14, 1200, 100, 0.05); },
      say: function (text) {
        try { var s = window.speechSynthesis; if (!s) return; var line = String(text).replace(/k\.?\s*o\.?/i, 'knockout').toLowerCase(); var u = new SpeechSynthesisUtterance(line);
          var vs = s.getVoices(), pick = null; ['Daniel', 'Google UK English Male', 'Arthur', 'Alex', 'Aaron'].some(function (n) { pick = vs.filter(function (v) { return v.name.indexOf(n) === 0; })[0]; return !!pick; });
          if (!pick) pick = vs.filter(function (v) { return /^en/i.test(v.lang); })[0]; if (pick) u.voice = pick;
          u.pitch = 0.55; u.rate = 0.92; u.volume = 0.95; s.cancel(); s.speak(u); } catch (e) {}
      },
    };
    return api;
  })();
  NOVA.sfx = SFX;

  // ---------- fighter ----------
  // Faces -Z at rotation.y = 0? No: faces +Z in local space. Turn it with fighter.face(dx, dz).
  NOVA.createFighter = function (o) {
    o = o || {};
    var bulk = o.bulk || 1, scale = o.scale || 1;
    var mats = { skin: toon(o.skin || 0xd9a57c), suit: toon(o.suit || 0x1f8a8a), accent: toon(o.accent || 0xf4f1e6), hair: toon(o.hair || 0xc9ced9), dark: toon(0x14141c), eye: new T.MeshBasicMaterial({ color: o.eye || 0xffffff }) };
    var root = new T.Group(), rig = new T.Group(); root.add(rig);
    var body = new T.Group(); body.position.y = 0.95; rig.add(body);
    var torso = outlined(new T.CylinderGeometry(0.31 * bulk, 0.2 * bulk, 0.64, 12), mats.suit, 1.06); torso.scale.z = 0.62; torso.position.y = 0.36; body.add(torso);
    var neck = new T.Mesh(new T.CylinderGeometry(0.07, 0.085, 0.14, 8), mats.skin); neck.position.y = 0.72; body.add(neck);
    var chest = new T.Mesh(new T.BoxGeometry(0.34 * bulk, 0.2, 0.42 * bulk), mats.accent); chest.position.y = 0.5; body.add(chest);
    var belt = new T.Mesh(new T.CylinderGeometry(0.225 * bulk, 0.225 * bulk, 0.1, 12), mats.accent); belt.scale.z = 0.7; belt.position.y = 0.06; body.add(belt);
    var hipsM = outlined(new T.SphereGeometry(0.21 * bulk, 10, 8), mats.suit, 1.06); hipsM.scale.set(1, 0.7, 0.72); hipsM.position.y = -0.02; body.add(hipsM);
    var emblem = new T.Mesh(new T.TorusGeometry(0.055, 0.016, 6, 14), new T.MeshBasicMaterial({ color: 0xffffff })); emblem.position.set(0, 0.5, 0.215 * bulk); body.add(emblem);
    var sash = new T.Mesh(new T.BoxGeometry(0.07, 0.3, 0.03), mats.accent); sash.position.set(0.12 * bulk, -0.1, 0.16 * bulk); sash.rotation.z = 0.12; body.add(sash);
    var collar = new T.Mesh(new T.TorusGeometry(0.11, 0.03, 6, 12), mats.accent); collar.rotation.x = 1.57; collar.position.y = 0.68; body.add(collar);
    var head = new T.Group(); head.position.y = 0.9; body.add(head);
    var skull = outlined(new T.SphereGeometry(0.21, 14, 10), mats.skin, 1.1); skull.scale.set(1, 1.08, 1); head.add(skull);
    var pupilM = new T.MeshBasicMaterial({ color: o.pupil || 0x1a1a24 });
    [-1, 1].forEach(function (sd) {
      var e = new T.Mesh(new T.SphereGeometry(0.052, 10, 8), mats.eye); e.scale.set(1.15, 0.8, 0.35); e.position.set(0.085 * sd, 0.025, 0.185); e.rotation.z = -0.18 * sd; head.add(e);
      var pu = new T.Mesh(new T.SphereGeometry(0.026, 8, 6), pupilM); pu.scale.set(1, 1.1, 0.4); pu.position.set(0.08 * sd, 0.02, 0.204); head.add(pu);
      var b = new T.Mesh(new T.BoxGeometry(0.115, 0.028, 0.03), mats.hair); b.position.set(0.085 * sd, 0.085, 0.19); b.rotation.z = -0.42 * sd; head.add(b);
      var ear = new T.Mesh(new T.SphereGeometry(0.045, 6, 6), mats.skin); ear.scale.set(0.5, 1, 0.8); ear.position.set(0.21 * sd, 0.0, 0); head.add(ear);
    });
    var mouth = new T.Mesh(new T.BoxGeometry(0.07, 0.014, 0.02), mats.dark); mouth.position.set(0, -0.095, 0.195); head.add(mouth);
    var nose = new T.Mesh(new T.ConeGeometry(0.018, 0.05, 4), mats.skin); nose.rotation.x = 1.57; nose.position.set(0, -0.03, 0.215); head.add(nose);
    var style = o.hairStyle || 'crest';
    if (style === 'spikes') {
      var sp = [[0, 0.3, 0, 0, 0], [0.13, 0.26, 0, 0, -0.5], [-0.13, 0.26, 0, 0, 0.5], [0, 0.24, -0.14, -0.6, 0], [0.1, 0.2, -0.12, -0.5, -0.5], [-0.1, 0.2, -0.12, -0.5, 0.5], [0, 0.26, 0.1, 0.5, 0], [0.19, 0.14, -0.04, -0.2, -1.0], [-0.19, 0.14, -0.04, -0.2, 1.0]];
      sp.forEach(function (p) { var c = outlined(new T.ConeGeometry(0.085, 0.34, 5), mats.hair, 1.12); c.position.set(p[0], p[1], p[2]); c.rotation.set(p[3], 0, p[4]); head.add(c); });
    } else if (style === 'tail') {
      var cap = outlined(new T.SphereGeometry(0.225, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mats.hair, 1.08); cap.position.y = 0.03; head.add(cap);
      var pt = outlined(new T.ConeGeometry(0.09, 0.7, 6), mats.hair, 1.1); pt.position.set(0, 0.0, -0.36); pt.rotation.x = -2.0; head.add(pt);
    } else if (style === 'horns') {
      [-1, 1].forEach(function (s) { var h = outlined(new T.ConeGeometry(0.06, 0.36, 6), mats.accent, 1.12); h.position.set(0.17 * s, 0.24, 0); h.rotation.z = -0.5 * s; head.add(h); });
    } else if (style === 'crest') {
      for (var i = 0; i < 5; i++) { var cr = outlined(new T.ConeGeometry(0.06, 0.3 - i * 0.03, 4), mats.hair, 1.12); cr.position.set(0, 0.26 - i * 0.02, 0.1 - i * 0.09); cr.rotation.x = -0.3 - i * 0.15; head.add(cr); }
    }
    function arm(side) {
      var a = new T.Group(); a.position.set(0.37 * bulk * side, 0.6, 0); body.add(a);
      var up = outlined(new T.CapsuleGeometry(0.08 * bulk, 0.2, 4, 8), o.sleeves === false ? mats.skin : mats.suit); up.position.y = -0.16; a.add(up);
      var shd = outlined(new T.SphereGeometry(0.115 * bulk, 8, 6), o.sleeves === false ? mats.skin : mats.suit, 1.1); a.add(shd);
      var fore = new T.Group(); fore.position.y = -0.34; a.add(fore);
      var fa = outlined(new T.CapsuleGeometry(0.066 * bulk, 0.18, 4, 8), mats.skin); fa.position.y = -0.14; fore.add(fa);
      var gl = outlined(new T.SphereGeometry(0.095 * bulk, 8, 6), mats.accent, 1.12); gl.position.y = -0.33; fore.add(gl);
      var wb = new T.Mesh(new T.CylinderGeometry(0.078 * bulk, 0.078 * bulk, 0.09, 8), mats.accent); wb.position.y = -0.22; fore.add(wb);
      if (o.spikes) { var s = outlined(new T.ConeGeometry(0.1 * bulk, 0.4, 5), mats.accent, 1.1); s.position.set(0.06 * side, 0.12, 0); s.rotation.z = -0.7 * side; a.add(s); }
      a.userData.fore = fore; a.userData.hand = gl; return a;
    }
    function leg(side) {
      var l = new T.Group(); l.position.set(0.16 * bulk * side, 0.95, 0); rig.add(l);
      var th = outlined(new T.CapsuleGeometry(0.105 * bulk, 0.26, 4, 8), mats.suit); th.position.y = -0.22; l.add(th);
      var shin = new T.Group(); shin.position.y = -0.46; l.add(shin);
      var sh = outlined(new T.CapsuleGeometry(0.088 * bulk, 0.24, 4, 8), mats.suit); sh.position.y = -0.19; shin.add(sh);
      var boot = outlined(new T.BoxGeometry(0.2 * bulk, 0.14, 0.34 * bulk), mats.accent); boot.position.set(0, -0.42, 0.06); shin.add(boot);
      var cuff = new T.Mesh(new T.CylinderGeometry(0.105 * bulk, 0.1 * bulk, 0.1, 8), mats.accent); cuff.position.y = -0.3; shin.add(cuff);
      l.userData.shin = shin; return l;
    }
    var aL = arm(-1), aR = arm(1), lL = leg(-1), lR = leg(1);
    if (o.tail) { var tl = new T.Group(); tl.position.set(0, 0.05, -0.16); body.add(tl); for (var k = 0; k < 6; k++) { var seg = outlined(new T.SphereGeometry(0.09 - k * 0.01, 6, 5), mats.accent, 1.12); seg.position.set(0, -k * 0.05, -k * 0.14); tl.add(seg); } root.userData.tail = tl; }
    if (o.cape) { var cp = new T.Mesh(new T.PlaneGeometry(0.7 * bulk, 1.1, 1, 4), new T.MeshToonMaterial({ color: o.cape === true ? 0xb01030 : o.cape, gradientMap: toonRamp(), side: T.DoubleSide })); cp.position.set(0, 0.1, -0.2); cp.rotation.x = 0.15; body.add(cp); root.userData.cape = cp; }
    root.scale.setScalar(scale);

    var st = { pose: 'idle', t: 0, flash: 0, auraColor: null, aura: null, attackT: 9 };
    var tg = { bx: 0, by: 0, bz: 0, bh: 0.95, alx: 0, alz: 0, arx: 0, arz: 0, afl: 0, afr: 0, llx: 0, lrx: 0, sl: 0, sr: 0, hx: 0, rx: 0 };
    var cur = {}; for (var key in tg) cur[key] = tg[key];
    function computePose(dt) {
      var t = st.t, s = Math.sin, p = st.pose;
      var z = { bx: 0, by: 0, bz: 0, bh: 0.95, alx: 0, alz: 0.12, arx: 0, arz: -0.12, afl: -0.25, afr: -0.25, llx: 0, lrx: 0, sl: 0, sr: 0, hx: 0, rx: 0 };
      if (p === 'idle') { z.bh = 0.95 + s(t * 2.4) * 0.015; z.alx = s(t * 2.4) * 0.06; z.arx = -s(t * 2.4) * 0.06; z.afl = z.afr = -0.5; z.alz = 0.22; z.arz = -0.22; }
      else if (p === 'run') { var w = s(t * 13); z.bx = 0.3; z.llx = w * 1.0; z.lrx = -w * 1.0; z.sl = Math.max(0, -w) * 1.3; z.sr = Math.max(0, w) * 1.3; z.alx = -w * 1.1 - 0.2; z.arx = w * 1.1 - 0.2; z.afl = z.afr = -1.3; z.bh = 0.92 + Math.abs(w) * 0.05; }
      else if (p === 'fly') { z.rx = 1.15; z.alx = -3.0; z.arx = 0.35; z.afl = 0; z.afr = -0.3; z.llx = 0.12 + s(t * 6) * 0.04; z.lrx = 0.3; z.sr = 0.5; z.hx = -0.9; }
      else if (p === 'hover') { z.bh = 0.95 + s(t * 3) * 0.05; z.llx = 0.25; z.lrx = -0.1; z.sl = 0.5; z.sr = 0.9; z.alz = 0.5; z.arz = -0.5; z.afl = z.afr = -0.8; }
      else if (p === 'punch') { var a = Math.min(1, st.attackT / 0.12), back = st.attackT > 0.12 ? Math.min(1, (st.attackT - 0.12) / 0.18) : 0; var ext = a * (1 - back); z.by = -0.7 * ext; z.arx = -1.55 * ext - 0.2; z.afr = -1.6 * (1 - ext); z.alx = 0.5 * ext; z.afl = -1.6; z.bx = 0.25 * ext; z.llx = -0.4 * ext; z.lrx = 0.45 * ext; }
      else if (p === 'kick') { var a2 = Math.min(1, st.attackT / 0.14), b2 = st.attackT > 0.14 ? Math.min(1, (st.attackT - 0.14) / 0.2) : 0; var e2 = a2 * (1 - b2); z.lrx = -1.7 * e2; z.bx = -0.35 * e2; z.alx = 0.6 * e2; z.arx = -0.6 * e2; z.afl = z.afr = -1.2; z.by = 0.5 * e2; }
      else if (p === 'charge') { var sh = s(t * 40) * 0.02; z.bh = 0.86 + sh; z.bx = 0.12; z.alz = 0.75; z.arz = -0.75; z.alx = 0.25; z.arx = 0.25; z.afl = z.afr = -1.7; z.llx = -0.25; z.lrx = -0.25; z.sl = z.sr = 0.5; z.hx = -0.25; cur.bh = z.bh; }
      else if (p === 'blast') { z.alx = -1.5; z.arx = -1.5; z.alz = -0.25; z.arz = 0.25; z.afl = z.afr = -0.1; z.bx = -0.12; z.llx = -0.35; z.lrx = 0.4; z.sr = 0.3; }
      else if (p === 'block') { z.alx = -1.9; z.arx = -1.9; z.alz = -0.5; z.arz = 0.5; z.afl = z.afr = -1.9; z.bx = 0.15; z.bh = 0.88; z.sl = z.sr = 0.3; z.llx = z.lrx = -0.15; }
      else if (p === 'hit') { z.bx = -0.5; z.alx = -0.9; z.arx = -1.2; z.alz = 0.8; z.arz = -0.8; z.hx = -0.4; z.llx = 0.4; z.lrx = 0.2; }
      else if (p === 'ko') { z.rx = -1.5; z.bh = 0.95; z.alz = 1.2; z.arz = -1.2; z.llx = 0.2; z.lrx = -0.2; }
      else if (p === 'victory') { z.arx = -3.0; z.afr = -0.2; z.alz = 0.4; z.afl = -1.4; z.bh = 0.95 + Math.abs(s(t * 5)) * 0.04; }
      return z;
    }
    var api = root;
    api.kind = 'fighter'; api.height = 1.9 * scale; api.radius = 0.5 * bulk * scale;
    api.pose = function (name) { if (st.pose !== name) { st.pose = name; if (name === 'punch' || name === 'kick') st.attackT = 0; } return api; };
    api.getPose = function () { return st.pose; };
    api.attack = function (name) { st.pose = name || 'punch'; st.attackT = 0; SFX.whoosh(); return api; };
    api.face = function (dx, dz) { if (dx * dx + dz * dz > 1e-6) { var want = Math.atan2(dx, dz), d = want - root.rotation.y; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; root.rotation.y += d * 0.3; } return api; };
    api.forward = function (out) { return (out || new T.Vector3()).set(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y)); };
    api.handPosition = function (out) { out = out || new T.Vector3(); aR.userData.hand.getWorldPosition(out); return out; };
    api.chestPosition = function (out) { out = out || new T.Vector3(); chest.getWorldPosition(out); return out; };
    api.flash = function (amount) { st.flash = amount === undefined ? 1 : amount; return api; };
    api.setAura = function (color, power) {
      if (st.aura) { root.remove(st.aura); st.aura = null; }
      st.auraColor = color; if (color === null || color === undefined) return api;
      var g = new T.Group(); var pw = power || 1;
      var gl = NOVA.glow(color, 3.4 * pw); gl.position.set(0, 1.0, -0.5); gl.material.opacity = 0.2; g.add(gl);
      var parts = []; for (var j = 0; j < 16; j++) { var pp = NOVA.glow(color, 0.22); pp.userData.o = Math.random(); pp.userData.a = Math.random() * 6.28; pp.userData.r = 0.5 + Math.random() * 0.5; g.add(pp); parts.push(pp); }
      var mc = new T.Mesh(new T.PlaneGeometry(4.6, 4.6), new T.MeshBasicMaterial({ map: runeTexture(), color: color, transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); mc.rotation.x = -Math.PI / 2; mc.position.y = 0.07; mc.userData.circle = true; g.add(mc); g.userData.circle = mc;
      g.userData.parts = parts; g.scale.setScalar(pw); root.add(g); st.aura = g; return api;
    };
    api.update = function (dt) {
      st.t += dt; st.attackT += dt;
      if ((st.pose === 'punch' && st.attackT > 0.34) || (st.pose === 'kick' && st.attackT > 0.4)) st.pose = 'idle';
      var z = computePose(dt), k = Math.min(1, dt * 20);
      for (var key in z) cur[key] = lerp(cur[key], z[key], k);
      rig.rotation.x = cur.rx; body.position.y = cur.bh; body.rotation.set(cur.bx, cur.by, cur.bz); head.rotation.x = cur.hx;
      aL.rotation.set(cur.alx, 0, cur.alz); aR.rotation.set(cur.arx, 0, cur.arz); aL.userData.fore.rotation.x = cur.afl; aR.userData.fore.rotation.x = cur.afr;
      lL.rotation.x = cur.llx; lR.rotation.x = cur.lrx; lL.userData.shin.rotation.x = cur.sl; lR.userData.shin.rotation.x = cur.sr;
      if (root.userData.tail) root.userData.tail.rotation.set(0.5 + Math.sin(st.t * 3) * 0.2, Math.sin(st.t * 2.2) * 0.5, 0);
      if (root.userData.cape) root.userData.cape.rotation.x = 0.2 + Math.sin(st.t * 5) * 0.08 + (st.pose === 'run' || st.pose === 'fly' ? 0.6 : 0);
      if (st.flash > 0 || st._wasFlash) { var f = Math.max(0, st.flash); for (var mk in mats) if (mats[mk].emissive) mats[mk].emissive.setRGB(f, f, f); st._wasFlash = st.flash > 0; st.flash -= dt * 5; }
      if (st.aura) { var au = st.aura, i2 = 0; au.userData.circle.rotation.z += dt * 0.9; au.userData.circle.position.y = 0.07 - root.position.y / (root.scale.y * au.scale.y || 1); au.children.forEach(function (m) { if (m.isMesh && !m.userData.circle) { m.rotation.y += dt * (2 + i2); m.scale.x = m.scale.z = 1 + Math.sin(st.t * 18 + i2 * 2) * 0.08; m.scale.y = 1 + Math.sin(st.t * 14 + i2) * 0.07; i2++; } }); au.userData.parts.forEach(function (pp) { pp.userData.o = (pp.userData.o + dt * 0.9) % 1; pp.userData.a += dt * 2; pp.position.set(Math.cos(pp.userData.a) * pp.userData.r, pp.userData.o * 3, Math.sin(pp.userData.a) * pp.userData.r); pp.material.opacity = 1 - pp.userData.o; }); }
    };
    addBar(api);
    api.update(0.016);
    return api;
  };

  // ---------- creatures ----------
  // kinds: 'brute' | 'imp' | 'drone' | 'wyrm' | 'titan'. All share: pose(name), flash(), update(dt), face(dx,dz), height, radius, kind.
  NOVA.createCreature = function (kind, o) {
    o = o || {};
    var color = o.color !== undefined ? o.color : 0x8a3ad6, accent = o.accent !== undefined ? o.accent : 0x22e0c0, scale = o.scale || 1;
    if (kind === 'brute') { var b = NOVA.createFighter({ skin: color, suit: 0x23232e, accent: accent, hairStyle: 'horns', bulk: 1.45, scale: 1.25 * scale, spikes: true, sleeves: false, eye: 0xff3030 }); b.kind = 'brute'; return b; }
    if (kind === 'imp') { var im = NOVA.createFighter({ skin: color, suit: color, accent: accent, hairStyle: 'crest', hair: accent, bulk: 0.85, scale: 0.75 * scale, tail: true, sleeves: false, eye: 0xffe14a }); im.kind = 'imp'; return im; }
    if (kind === 'titan') { var ti = NOVA.createFighter({ skin: color, suit: 0x1b1b26, accent: accent, hairStyle: 'horns', bulk: 1.7, scale: 2.6 * scale, spikes: true, tail: true, cape: o.cape === undefined ? 0x3a0a4a : o.cape, sleeves: false, eye: 0xff2a2a }); ti.kind = 'titan'; var core = NOVA.glow(accent, 1.2); core.position.set(0, 1.45, 0.2); ti.add(core); return ti; }
    var root = new T.Group(), st = { t: Math.random() * 10, flash: 0, pose: 'idle' }, mats = { a: toon(color), b: toon(accent, accent) };
    if (kind === 'wyrm') {
      var segs = [];
      for (var i = 0; i < 9; i++) { var r = 0.42 - i * 0.035; var s = outlined(new T.SphereGeometry(r, 10, 8), i % 2 ? mats.b : mats.a, 1.1); root.add(s); segs.push(s); if (i > 0 && i < 8) { var fin = new T.Mesh(new T.ConeGeometry(r * 0.35, r * 1.3, 4), mats.b); fin.position.y = r * 0.95; s.add(fin); } }
      [-1, 1].forEach(function (sd) { var h = outlined(new T.ConeGeometry(0.08, 0.5, 5), mats.b, 1.12); h.position.set(0.2 * sd, 0.36, -0.1); h.rotation.set(-0.5, 0, -0.4 * sd); segs[0].add(h); var e = new T.Mesh(new T.SphereGeometry(0.07, 6, 6), new T.MeshBasicMaterial({ color: 0xfff27a })); e.position.set(0.17 * sd, 0.12, 0.34); segs[0].add(e); });
      var jaw = outlined(new T.ConeGeometry(0.2, 0.45, 6), mats.a, 1.1); jaw.rotation.x = Math.PI / 2; jaw.position.set(0, -0.08, 0.42); segs[0].add(jaw);
      root.userData.segs = segs; root.height = 1.4 * scale; root.radius = 0.7 * scale;
    } else { // drone
      var body = outlined(new T.IcosahedronGeometry(0.45, 1), mats.a, 1.08); body.position.y = 1.2; root.add(body);
      var eye = new T.Mesh(new T.SphereGeometry(0.17, 10, 8), new T.MeshBasicMaterial({ color: accent })); eye.position.set(0, 1.2, 0.36); root.add(eye);
      var eg = NOVA.glow(accent, 1.3); eg.position.copy(eye.position); root.add(eg);
      var rings = []; for (var k = 0; k < 2; k++) { var rg = new T.Mesh(new T.TorusGeometry(0.68 + k * 0.14, 0.035, 6, 24), mats.b); rg.position.y = 1.2; root.add(rg); rings.push(rg); }
      [-1, 1].forEach(function (sd) { var w = outlined(new T.ConeGeometry(0.1, 0.5, 4), mats.b, 1.1); w.position.set(0.5 * sd, 1.2, -0.1); w.rotation.z = -1.57 * sd; root.add(w); });
      root.userData.rings = rings; root.userData.body = body; root.height = 1.8 * scale; root.radius = 0.6 * scale; kind = 'drone';
    }
    root.scale.setScalar(scale); root.kind = kind;
    root.pose = function (name) { st.pose = name; return root; };
    root.getPose = function () { return st.pose; };
    root.attack = function () { st.pose = 'attack'; st.at = 0; return root; };
    root.flash = function (a) { st.flash = a === undefined ? 1 : a; return root; };
    root.face = function (dx, dz) { if (dx * dx + dz * dz > 1e-6) { var want = Math.atan2(dx, dz), d = want - root.rotation.y; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; root.rotation.y += d * 0.2; } return root; };
    root.forward = function (out) { return (out || new T.Vector3()).set(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y)); };
    root.chestPosition = function (out) { out = out || new T.Vector3(); root.getWorldPosition(out); out.y += root.height * 0.6; return out; };
    root.setAura = function () { return root; };
    root.update = function (dt) {
      st.t += dt; var t = st.t, fast = st.pose === 'attack' ? 2.2 : st.pose === 'move' || st.pose === 'run' || st.pose === 'fly' ? 1.4 : 1;
      if (root.userData.segs) root.userData.segs.forEach(function (s, i) { s.position.set(Math.sin(t * 3 * fast - i * 0.55) * 0.35, 1.3 + Math.sin(t * 4 * fast - i * 0.7) * 0.35, -i * 0.5); });
      if (root.userData.rings) { root.userData.rings[0].rotation.set(t * 2 * fast, t * 1.3, 0); root.userData.rings[1].rotation.set(0, t * 1.7, t * 2.4 * fast); root.userData.body.position.y = 1.2 + Math.sin(t * 3) * 0.08; root.userData.body.rotation.y += dt; }
      if (st.pose === 'ko') root.rotation.z = lerp(root.rotation.z, 1.4, Math.min(1, dt * 8));
      if (st.flash > 0 || st._wf) { var f = Math.max(0, st.flash); mats.a.emissive.setRGB(f, f, f); st._wf = st.flash > 0; st.flash -= dt * 5; }
    };
    addBar(root);
    root.update(0.016);
    return root;
  };

  // ---------- effects ----------
  function createFx(scene, world) {
    var fx = { blasts: [] }, parts = [], beams = [], rings = [], texts = [];
    function particle(pos, vel, color, size, life, grow) { var s = NOVA.glow(color, size); s.position.copy(pos); scene.add(s); parts.push({ s: s, v: vel, life: life, max: life, size: size, grow: grow || 0 }); }
    fx.sparks = function (pos, color, count, speed) { SFX.hit(Math.min(1, (count || 10) / 22)); for (var i = 0; i < (count || 10); i++) { var v = new T.Vector3(Math.random() - 0.5, Math.random() * 0.9, Math.random() - 0.5).normalize().multiplyScalar((speed || 7) * (0.4 + Math.random() * 0.8)); particle(pos, v, color, 0.35, 0.35 + Math.random() * 0.3); } };
    fx.burst = function (pos, color, size) { particle(pos, new T.Vector3(), color, size || 2, 0.25, 6); };
    fx.explosion = function (pos, color, size) {
      size = size || 3; SFX.boom(); particle(pos, new T.Vector3(), 0xffffff, size * 0.9, 0.18, size * 6); particle(pos, new T.Vector3(), color, size * 1.4, 0.45, size * 5);
      fx.sparks(pos, color, 16, 11); if (size >= 2) for (var li = 0; li < 3; li++) { var la = Math.random() * 6.28; fx.lightning(pos.clone(), new T.Vector3(pos.x + Math.cos(la) * size * 1.2, pos.y + (Math.random() - 0.2) * size, pos.z + Math.sin(la) * size * 1.2), color, 0.05); } fx.shockwave(new T.Vector3(pos.x, Math.max(0.06, pos.y * 0.2), pos.z), color, size * 1.6);
      var sh = new T.Mesh(new T.SphereGeometry(0.5, 14, 10), new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.6, blending: T.AdditiveBlending, depthWrite: false })); sh.position.copy(pos); scene.add(sh); rings.push({ m: sh, life: 0.35, max: 0.35, to: size * 1.6, sphere: true });
      if (world) world.shake(Math.min(0.9, size * 0.14));
    };
    fx.shockwave = function (pos, color, size) { var m = new T.Mesh(new T.RingGeometry(0.75, 1, 40), new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.9, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.copy(pos); scene.add(m); rings.push({ m: m, life: 0.5, max: 0.5, to: size || 5 }); };
    // A moving energy ball. The game checks hits: loop over fx.blasts, compare b.position with targets, then b.kill().
    fx.blast = function (o) {
      var color = o.color || 0x66ccff, size = o.size || 0.5, g = new T.Group();
      g.add(new T.Mesh(new T.SphereGeometry(size * 0.5, 12, 10), new T.MeshBasicMaterial({ color: 0xffffff }))); g.add(NOVA.glow(color, size * 4.5));
      g.position.copy(o.from); scene.add(g);
      var b = { position: g.position, velocity: o.dir.clone().normalize().multiplyScalar(o.speed || 26), radius: size, life: o.life || 2.2, color: color, owner: o.owner || 'player', damage: o.damage || 10, alive: true, g: g, size: size, home: o.home || null, turn: o.turn || 0 };
      b.kill = function (silent) { if (!b.alive) return; b.alive = false; scene.remove(g); if (!silent) fx.explosion(g.position.clone(), color, size * 4); };
      fx.blasts.push(b); fx.burst(o.from, color, size * 3); SFX.blast(); return b;
    };
    fx.beam = function (from, to, color, width, life) {
      var d = new T.Vector3().subVectors(to, from), len = d.length(); if (len < 0.01) return;
      var g = new T.Group(); [[1, 0xffffff, 0.95], [2.4, color, 0.5], [4.2, color, 0.18]].forEach(function (L) { var m = new T.Mesh(new T.CylinderGeometry((width || 0.35) * L[0] * 0.5, (width || 0.35) * L[0] * 0.5, len, 10, 1, true), new T.MeshBasicMaterial({ color: L[1], transparent: true, opacity: L[2], blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); g.add(m); });
      g.position.copy(from).addScaledVector(d, 0.5); g.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().normalize());
      var a = NOVA.glow(color, (width || 0.35) * 9), b = NOVA.glow(color, (width || 0.35) * 12); a.position.copy(from); b.position.copy(to); scene.add(a); scene.add(b); scene.add(g);
      beams.push({ g: g, a: a, b: b, life: life || 0.25, max: life || 0.25 }); if (world) world.shake(0.25);
    };
    fx.lightning = function (from, to, color, width) {
      var g = new T.Group(), n = 8, len = from.distanceTo(to), prev = from.clone(), w = width || 0.09;
      for (var i = 1; i <= n; i++) { var p = from.clone().lerp(to, i / n); if (i < n) { p.x += (Math.random() - 0.5) * len * 0.16; p.y += (Math.random() - 0.5) * len * 0.16; p.z += (Math.random() - 0.5) * len * 0.16; }
        var d = new T.Vector3().subVectors(p, prev), l = d.length(); if (l > 0.01) { [[1, 0xffffff, 1], [3.2, color, 0.45]].forEach(function (L) { var m = new T.Mesh(new T.CylinderGeometry(w * L[0], w * L[0], l, 5, 1, true), new T.MeshBasicMaterial({ color: L[1], transparent: true, opacity: L[2], blending: T.AdditiveBlending, depthWrite: false })); m.position.copy(prev).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().normalize()); g.add(m); }); }
        prev = p; }
      var a = NOVA.glow(color, w * 22), b = NOVA.glow(color, w * 30); a.position.copy(from); b.position.copy(to); scene.add(a); scene.add(b); scene.add(g); beams.push({ g: g, a: a, b: b, life: 0.16, max: 0.16 });
    };
    // Lightning from the sky onto a point, with an impact.
    fx.strike = function (pos, color) { var top = new T.Vector3(pos.x + (Math.random() - 0.5) * 10, 46, pos.z + (Math.random() - 0.5) * 10); fx.lightning(top, pos, color || 0xbfe6ff, 0.16); fx.burst(pos, color || 0xbfe6ff, 3); fx.shockwave(new T.Vector3(pos.x, 0.06, pos.z), color || 0xbfe6ff, 3.5); if (world) world.shake(0.3); };
    // A huge expanding energy sphere. Visual only: the game applies damage to anything within the radius.
    fx.dome = function (pos, color, radius, life) {
      var m = new T.Mesh(new T.SphereGeometry(1, 28, 18), new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); m.position.copy(pos); scene.add(m); rings.push({ m: m, life: life || 0.9, max: life || 0.9, to: radius || 8, sphere: true });
      particle(pos, new T.Vector3(), 0xffffff, radius * 0.8, life || 0.9, radius * 2.2); for (var i = 0; i < 5; i++) { var a = Math.random() * 6.28; fx.lightning(pos.clone(), new T.Vector3(pos.x + Math.cos(a) * radius, pos.y + Math.random() * radius * 0.6, pos.z + Math.sin(a) * radius), color, 0.07); }
      fx.shockwave(new T.Vector3(pos.x, 0.06, pos.z), color, radius * 1.3); if (world) world.shake(0.8);
    };
    fx.text = function (pos, str, color) {
      var c = document.createElement('canvas'); c.width = 256; c.height = 96; var x = c.getContext('2d'); x.font = '900 64px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 10; x.strokeStyle = '#0a0a12'; x.strokeText(String(str), 128, 48); x.fillStyle = color || '#ffe14a'; x.fillText(String(str), 128, 48);
      var s = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(c), transparent: true, depthTest: false })); s.scale.set(2.4, 0.9, 1); s.position.copy(pos); scene.add(s); texts.push({ s: s, life: 0.8 });
    };
    fx.clear = function () { fx.blasts.forEach(function (b) { b.kill(true); }); fx.blasts.length = 0; };
    fx.update = function (dt) {
      for (var i = fx.blasts.length - 1; i >= 0; i--) { var b = fx.blasts[i]; if (!b.alive) { fx.blasts.splice(i, 1); continue; }
        if (b.home && b.turn) { var want = new T.Vector3().subVectors(b.home, b.position).normalize().multiplyScalar(b.velocity.length()); b.velocity.lerp(want, Math.min(1, b.turn * dt)); }
        b.position.addScaledVector(b.velocity, dt); b.life -= dt; b.g.children[1].scale.setScalar(b.size * (4.2 + Math.sin(b.life * 40) * 0.6));
        if (Math.random() < 0.7) particle(b.position, new T.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2), b.color, b.size * 1.6, 0.25);
        if (b.position.y < 0.15) { b.kill(); continue; } if (b.life <= 0) b.kill(true); }
      for (var j = parts.length - 1; j >= 0; j--) { var p = parts[j]; p.life -= dt; if (p.life <= 0) { scene.remove(p.s); p.s.material.dispose(); parts.splice(j, 1); continue; } p.s.position.addScaledVector(p.v, dt); p.v.y -= 9 * dt * (p.grow ? 0 : 1); var k = p.life / p.max; p.s.material.opacity = k; p.s.scale.setScalar(p.size * (p.grow ? 1 + (1 - k) * p.grow / p.size : k + 0.2)); }
      for (var r = rings.length - 1; r >= 0; r--) { var q = rings[r]; q.life -= dt; if (q.life <= 0) { scene.remove(q.m); rings.splice(r, 1); continue; } var kk = 1 - q.life / q.max; q.m.scale.setScalar(0.3 + kk * q.to); q.m.material.opacity = (1 - kk) * (q.sphere ? 0.6 : 0.9); }
      for (var e = beams.length - 1; e >= 0; e--) { var bm = beams[e]; bm.life -= dt; if (bm.life <= 0) { scene.remove(bm.g); scene.remove(bm.a); scene.remove(bm.b); beams.splice(e, 1); continue; } var bk = bm.life / bm.max; bm.g.scale.set(bk, 1, bk); bm.a.material.opacity = bm.b.material.opacity = bk; }
      for (var x2 = texts.length - 1; x2 >= 0; x2--) { var tx = texts[x2]; tx.life -= dt; tx.s.position.y += dt * 1.6; tx.s.material.opacity = Math.min(1, tx.life * 2.5); if (tx.life <= 0) { scene.remove(tx.s); texts.splice(x2, 1); } }
    };
    return fx;
  }

  // ---------- HUD ----------
  function createHud() {
    var root = document.createElement('div');
    root.style.cssText = 'position:fixed;inset:0;pointer-events:none;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#fff;text-shadow:0 2px 0 #000,0 0 12px rgba(0,0,0,.7);z-index:5;overflow:hidden';
    document.body.appendChild(root);
    function el(css, html) { var d = document.createElement('div'); d.style.cssText = css; if (html) d.innerHTML = html; root.appendChild(d); return d; }
    function bar(top, color, label) {
      var w = el('position:absolute;left:3%;top:' + top + ';width:34%;max-width:420px;transform:skewX(-14deg)');
      var lab = document.createElement('div'); lab.style.cssText = 'font-weight:900;font-size:clamp(10px,1.6vw,15px);letter-spacing:.12em;transform:skewX(14deg);margin-bottom:2px'; lab.textContent = label; w.appendChild(lab);
      var tr = document.createElement('div'); tr.style.cssText = 'height:clamp(9px,1.6vw,16px);background:rgba(8,8,16,.75);border:2px solid #fff;box-shadow:0 0 0 2px #0a0a12'; w.appendChild(tr);
      var fill = document.createElement('div'); fill.style.cssText = 'height:100%;width:100%;background:linear-gradient(90deg,' + color + ',#fff);transition:width .18s'; tr.appendChild(fill);
      return { w: w, lab: lab, fill: fill };
    }
    var hp = bar('4%', '#35e06a', 'HEALTH'), en = bar('13%', '#39b8ff', 'ENERGY');
    var boss = el('position:absolute;left:50%;bottom:5%;width:56%;max-width:640px;transform:translateX(-50%) skewX(-14deg);display:none');
    var bossLab = document.createElement('div'); bossLab.style.cssText = 'font-weight:900;font-size:clamp(11px,1.8vw,17px);letter-spacing:.16em;text-align:center;transform:skewX(14deg);margin-bottom:3px'; boss.appendChild(bossLab);
    var bossTr = document.createElement('div'); bossTr.style.cssText = 'height:clamp(10px,1.8vw,18px);background:rgba(8,8,16,.75);border:2px solid #fff;box-shadow:0 0 0 2px #0a0a12'; boss.appendChild(bossTr);
    var bossFill = document.createElement('div'); bossFill.style.cssText = 'height:100%;width:100%;background:linear-gradient(90deg,#ff2d55,#ffb03a);transition:width .18s'; bossTr.appendChild(bossFill);
    var info = el('position:absolute;right:3%;top:4%;text-align:right;font-weight:800;font-size:clamp(11px,1.9vw,18px);letter-spacing:.06em;line-height:1.35');
    var banner = el('position:absolute;left:0;right:0;top:32%;text-align:center;font-weight:900;font-style:italic;font-size:clamp(22px,6vw,64px);letter-spacing:.06em;opacity:0;transition:opacity .25s,transform .25s;transform:scale(1.3);color:#ffe14a');
    var screen = el('position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;text-align:center;background:radial-gradient(ellipse at center,rgba(6,6,14,.35),rgba(6,6,14,.82));padding:4%');
    var abil = el('position:absolute;left:3%;bottom:5%;display:flex;gap:10px');
    var vs = el('position:absolute;left:3%;right:3%;top:4%;display:none;align-items:flex-start;gap:2%');
    vs.innerHTML = ['left', 'right'].map(function (sd) { return '<div style="flex:1;transform:skewX(' + (sd === 'left' ? -14 : 14) + 'deg)"><div style="height:clamp(12px,2.4vw,24px);background:rgba(8,8,16,.8);border:2px solid #fff;box-shadow:0 0 0 2px #0a0a12;display:flex;justify-content:' + (sd === 'left' ? 'flex-end' : 'flex-start') + '"><div data-f style="height:100%;width:100%;background:linear-gradient(' + (sd === 'left' ? 270 : 90) + 'deg,#ffe14a,#ff7a1a);transition:width .15s"></div></div><div style="height:6px;margin-top:3px;background:rgba(8,8,16,.8);border:1px solid #fff;display:flex;justify-content:' + (sd === 'left' ? 'flex-end' : 'flex-start') + '"><div data-e style="height:100%;width:0;background:#39b8ff"></div></div><div data-n style="transform:skewX(' + (sd === 'left' ? 14 : -14) + 'deg);text-align:' + sd + ';font-weight:900;font-size:clamp(11px,2vw,19px);letter-spacing:.1em;margin-top:3px"></div></div>'; }).join('<div style="width:14%;text-align:center"><div data-t style="font-weight:900;font-size:clamp(20px,4.6vw,46px);line-height:1"></div><div data-r style="font-weight:800;font-size:clamp(9px,1.5vw,14px);letter-spacing:.14em"></div></div>');
    var bannerTimer = null;
    var hud = { root: root };
    hud.setBars = function (o) { if (o.health !== undefined) hp.fill.style.width = Math.max(0, Math.min(1, o.health)) * 100 + '%'; if (o.energy !== undefined) en.fill.style.width = Math.max(0, Math.min(1, o.energy)) * 100 + '%'; if (o.healthLabel) hp.lab.textContent = o.healthLabel; if (o.energyLabel) en.lab.textContent = o.energyLabel; };
    hud.setBoss = function (name, frac) { if (name === null || name === undefined) { boss.style.display = 'none'; return; } boss.style.display = 'block'; bossLab.textContent = name; bossFill.style.width = Math.max(0, Math.min(1, frac)) * 100 + '%'; };
    hud.setInfo = function (text) { info.innerHTML = String(text).replace(/</g, '&lt;').replace(/\n/g, '<br>'); };
    hud.banner = function (text, ms, color) { if (/k\.?\s*o/i.test(text)) SFX.ko(); else if (/round|fight|wave|final/i.test(text)) SFX.bell(); SFX.say(text); banner.textContent = text; banner.style.color = color || '#ffe14a'; banner.style.opacity = '1'; banner.style.transform = 'scale(1)'; clearTimeout(bannerTimer); bannerTimer = setTimeout(function () { banner.style.opacity = '0'; banner.style.transform = 'scale(1.3)'; }, ms || 1400); };
    // hud.screen('TITLE', ['line', 'line']) shows a full overlay (menu / win / lose). hud.screen(null) hides it.
    hud.screen = function (title, lines, color) {
      if (title === null || title === undefined) { screen.style.display = 'none'; hud.showBars(true); return; }
      screen.style.display = 'flex'; hud.showBars(false);
      var safe = function (s) { return String(s).replace(/</g, '&lt;'); };
      screen.innerHTML = '<div style="font-weight:900;font-style:italic;font-size:clamp(26px,7vw,76px);letter-spacing:.04em;color:' + (color || '#ffe14a') + ';line-height:1.05">' + safe(title) + '</div>' + (lines || []).map(function (l, i) { return '<div style="margin-top:' + (i === 0 ? '18px' : '8px') + ';font-weight:700;font-size:clamp(12px,2.2vw,20px);max-width:760px">' + safe(l) + '</div>'; }).join('');
    };
    var vsOn = false;
    hud.showBars = function (on) { hp.w.style.display = en.w.style.display = info.style.display = on && !vsOn ? 'block' : 'none'; abil.style.display = on ? 'flex' : 'none'; vs.style.display = on && vsOn ? 'flex' : 'none'; if (!on) boss.style.display = 'none'; };
    // Bottom-left ability icons: hud.setAbilities([{ key: 'X', name: 'COMBO', cooldown: 0..1 }, ...]) every frame.
    hud.setAbilities = function (list) {
      if (abil.children.length !== list.length) { abil.innerHTML = list.map(function () { return '<div style="position:relative;width:clamp(34px,5.4vw,56px);height:clamp(34px,5.4vw,56px);background:rgba(8,8,16,.8);border:2px solid #fff;box-shadow:0 0 0 2px #0a0a12;border-radius:8px;overflow:hidden;text-align:center"><div style="font-weight:900;font-size:clamp(14px,2.6vw,26px);line-height:1.5"></div><div style="position:absolute;left:0;right:0;bottom:1px;font-weight:800;font-size:clamp(6px,0.95vw,10px);letter-spacing:.06em"></div><div style="position:absolute;left:0;right:0;bottom:0;height:0;background:rgba(10,10,18,.78)"></div></div>'; }).join(''); }
      list.forEach(function (a, i) { var b = abil.children[i]; b.children[0].textContent = a.key; b.children[1].textContent = a.name; b.children[2].style.height = Math.max(0, Math.min(1, a.cooldown || 0)) * 100 + '%'; b.style.borderColor = a.cooldown > 0 ? '#777' : (a.color || '#fff'); });
    };
    // Fighting-game top bar: hud.versus({ left: {name, health, energy}, right: {name, health, energy}, timer: 60, round: 'ROUND 1' }) every frame. hud.versus(null) hides it.
    hud.versus = function (o) {
      if (!o) { vsOn = false; vs.style.display = 'none'; return; }
      if (!vsOn) { vsOn = true; if (screen.style.display === 'none') hud.showBars(true); }
      var f = vs.querySelectorAll('[data-f]'), e = vs.querySelectorAll('[data-e]'), n = vs.querySelectorAll('[data-n]'), c = function (v) { return Math.max(0, Math.min(1, v || 0)) * 100 + '%'; };
      f[0].style.width = c(o.left.health); f[1].style.width = c(o.right.health); e[0].style.width = c(o.left.energy); e[1].style.width = c(o.right.energy); n[0].textContent = o.left.name || ''; n[1].textContent = o.right.name || '';
      vs.querySelector('[data-t]').textContent = o.timer === undefined ? '' : Math.max(0, Math.ceil(o.timer)); vs.querySelector('[data-r]').textContent = o.round || '';
    };
    return hud;
  }

  // ---------- world ----------
  var THEMES = {
    wasteland: { top: 0x2b6fd6, horizon: 0xffb26b, ground: 0xc98a4b, ground2: 0xa86c38, rock: 0x9a5a34, sun: 0xfff0c0, hemi: 0xfff3dd },
    emerald: { top: 0x1fb6a6, horizon: 0xd8ffe9, ground: 0x4fae5a, ground2: 0x3d8f4b, rock: 0x6c7f8c, sun: 0xffffff, hemi: 0xeaffff },
    storm: { top: 0x1a1140, horizon: 0x8a4fd8, ground: 0x5b4a86, ground2: 0x463a6b, rock: 0x3a2f5c, sun: 0xd9c2ff, hemi: 0xcbb8ff },
    snow: { top: 0x4b8fe0, horizon: 0xeaf6ff, ground: 0xe6eef7, ground2: 0xc9d8ea, rock: 0x8ea3bd, sun: 0xffffff, hemi: 0xffffff },
    lava: { top: 0x2a0a0a, horizon: 0xff6a2a, ground: 0x4a3030, ground2: 0x6a2a1a, rock: 0x2a1c1c, sun: 0xffc27a, hemi: 0xffc9a0 },
    space: { top: 0x05061a, horizon: 0x283a9a, ground: 0x7a86a8, ground2: 0x5d688c, rock: 0x4a5270, sun: 0xcfe0ff, hemi: 0xbfd0ff },
  };
  NOVA.themes = Object.keys(THEMES);
  NOVA.createWorld = function (o) {
    o = o || {};
    var th = THEMES[o.theme] || THEMES.wasteland, radius = o.radius || 42, rand = rng(o.seed || 7);
    var canvas = o.canvas || document.getElementById('game');
    var renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    var scene = new T.Scene(); scene.background = new T.Color(th.horizon); scene.fog = new T.Fog(th.horizon, radius * 1.4, radius * 5);
    var camera = new T.PerspectiveCamera(58, 1, 0.1, 900); camera.position.set(0, 6, 12);
    function resize() { var w = window.innerWidth || 800, h = window.innerHeight || 500; renderer.setSize(w, h, false); canvas.style.width = '100vw'; canvas.style.height = '100vh'; camera.aspect = w / h; camera.updateProjectionMatrix(); }
    window.addEventListener('resize', resize); resize();
    document.body.style.margin = '0'; document.body.style.overflow = 'hidden'; document.body.style.background = '#05060c'; canvas.style.display = 'block';
    // sky dome with a vertical gradient
    var skyGeo = new T.SphereGeometry(600, 24, 14), cols = [], top = new T.Color(th.top), hor = new T.Color(th.horizon), pos = skyGeo.attributes.position, c = new T.Color();
    for (var i = 0; i < pos.count; i++) { var h = Math.max(0, pos.getY(i) / 600); c.copy(hor).lerp(top, Math.pow(h, 0.55)); cols.push(c.r, c.g, c.b); }
    skyGeo.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
    scene.add(new T.Mesh(skyGeo, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false })));
    scene.add(new T.HemisphereLight(th.hemi, th.ground2, 1.5));
    var sun = new T.DirectionalLight(th.sun, 1.9); sun.position.set(-30, 60, 25); scene.add(sun);
    var sunGlow = NOVA.glow(th.sun, 150); sunGlow.position.set(-220, 210, -380); sunGlow.material.fog = false; scene.add(sunGlow);
    // ground
    function groundTex(base, dark, rep) { var cv = document.createElement('canvas'); cv.width = cv.height = 512; var x = cv.getContext('2d'); var cb = new T.Color(base), cd = new T.Color(dark); x.fillStyle = '#' + cb.getHexString(); x.fillRect(0, 0, 512, 512);
      for (var i = 0; i < 520; i++) { var cc = rand() < 0.5 ? cd : cb.clone().multiplyScalar(1.18); x.fillStyle = 'rgba(' + Math.round(cc.r * 255) + ',' + Math.round(cc.g * 255) + ',' + Math.round(cc.b * 255) + ',' + (0.1 + rand() * 0.22) + ')'; x.beginPath(); x.ellipse(rand() * 512, rand() * 512, 6 + rand() * 46, 4 + rand() * 26, rand() * 3, 0, 6.283); x.fill(); }
      x.strokeStyle = 'rgba(0,0,0,0.28)'; for (var k = 0; k < 26; k++) { x.lineWidth = 1 + rand() * 2.5; x.beginPath(); var px = rand() * 512, py = rand() * 512; x.moveTo(px, py); for (var j = 0; j < 5; j++) { px += (rand() - 0.5) * 120; py += (rand() - 0.5) * 120; x.lineTo(px, py); } x.stroke(); }
      var t = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep, rep); return new T.MeshToonMaterial({ map: t, gradientMap: toonRamp() }); }
    var ground = new T.Mesh(new T.CircleGeometry(radius * 6, 72), groundTex(th.ground, th.ground2, 16)); ground.rotation.x = -Math.PI / 2; scene.add(ground);
    var pad = new T.Mesh(new T.CircleGeometry(radius, 72), groundTex(th.ground2, th.rock, 4)); pad.rotation.x = -Math.PI / 2; pad.position.y = 0.02; scene.add(pad);
    var ring = new T.Mesh(new T.RingGeometry(radius - 0.35, radius, 96), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, side: T.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; scene.add(ring);
    for (var cr = 0; cr < 26; cr++) { var ck = new T.Mesh(new T.PlaneGeometry(0.25 + rand() * 0.3, 3 + rand() * 9), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.16 })); var ang = rand() * 6.28, rr = rand() * radius * 0.92; ck.rotation.x = -Math.PI / 2; ck.rotation.z = rand() * 3.14; ck.position.set(Math.cos(ang) * rr, 0.05, Math.sin(ang) * rr); scene.add(ck); }
    // scenery outside the arena
    var rockMat = toon(th.rock), rockMat2 = toon(new T.Color(th.rock).multiplyScalar(1.25).getHex());
    for (var m = 0; m < 46; m++) { var a = rand() * 6.28, d = radius + 6 + rand() * radius * 2.6, hh = 5 + rand() * 30, w = 3 + rand() * 9; var mesa = outlined(new T.CylinderGeometry(w * (0.45 + rand() * 0.3), w, hh, 5 + Math.floor(rand() * 3)), m % 2 ? rockMat : rockMat2, 1.02); mesa.position.set(Math.cos(a) * d, hh / 2, Math.sin(a) * d); mesa.rotation.y = rand() * 3; scene.add(mesa); }
    for (var b = 0; b < 30; b++) { var a2 = rand() * 6.28, d2 = radius + 2 + rand() * radius * 1.5, s2 = 0.8 + rand() * 2.6; var bl = outlined(new T.IcosahedronGeometry(s2, 0), rockMat, 1.05); bl.position.set(Math.cos(a2) * d2, s2 * 0.5, Math.sin(a2) * d2); bl.rotation.set(rand() * 3, rand() * 3, rand() * 3); scene.add(bl); }
    var floaters = []; for (var f = 0; f < 14; f++) { var a3 = rand() * 6.28, d3 = radius * (0.9 + rand() * 1.8), s3 = 1 + rand() * 3; var fl = outlined(new T.IcosahedronGeometry(s3, 0), rockMat2, 1.05); fl.position.set(Math.cos(a3) * d3, 12 + rand() * 26, Math.sin(a3) * d3); fl.userData.y = fl.position.y; fl.userData.p = rand() * 6; scene.add(fl); floaters.push(fl); }
    var clouds = []; for (var cl = 0; cl < 16; cl++) { var g = new T.Group(); for (var q = 0; q < 4; q++) { var puff = new T.Mesh(new T.SphereGeometry(6 + rand() * 7, 8, 6), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, fog: false })); puff.scale.y = 0.35; puff.position.set(q * 8 - 12 + rand() * 4, rand() * 2, rand() * 6); g.add(puff); } g.position.set((rand() - 0.5) * 700, 70 + rand() * 60, (rand() - 0.5) * 700); scene.add(g); clouds.push(g); }
    if (o.theme === 'space' || o.theme === 'storm') { var sg = new T.BufferGeometry(), sp = []; for (var sI = 0; sI < 500; sI++) { var u = rand() * 6.28, v = rand() * 1.4; sp.push(Math.cos(u) * Math.cos(v) * 560, Math.sin(v) * 560 + 20, Math.sin(u) * Math.cos(v) * 560); } sg.setAttribute('position', new T.Float32BufferAttribute(sp, 3)); scene.add(new T.Points(sg, new T.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false }))); }

    var world = { scene: scene, camera: camera, renderer: renderer, radius: radius, theme: o.theme || 'wasteland', sun: sun };
    world.hud = createHud(); world.fx = createFx(scene, world);
    var shake = 0, camPos = new T.Vector3(0, 6, 12), look = new T.Vector3(), tmp = new T.Vector3(), time = 0;
    world.shake = function (a) { shake = Math.min(1.4, Math.max(shake, a)); };
    // Camera sits behind the target on +Z looking towards -Z. So on screen: forward is -Z, right is +X.
    world.follow = function (target, dt, opt) {
      opt = opt || {}; var dist = opt.distance || 10, height = opt.height || 4.5, p = target.position || target;
      tmp.set(p.x, p.y + height, p.z + dist);
      if (opt.focus) { var f2 = opt.focus.position || opt.focus; var dx = p.x - f2.x, dz = p.z - f2.z, l = Math.sqrt(dx * dx + dz * dz) || 1; tmp.set(p.x + dx / l * dist, p.y + height, p.z + dz / l * dist); }
      camPos.lerp(tmp, Math.min(1, dt * (opt.speed || 5)));
      look.set(p.x, p.y + (opt.lookHeight === undefined ? 1.4 : opt.lookHeight), p.z); if (opt.focus) { var f3 = opt.focus.position || opt.focus; look.lerp(tmp.set(f3.x, f3.y + 1.4, f3.z), 0.35); }
      camera.position.copy(camPos); if (shake > 0.001) camera.position.add(tmp.set((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake));
      camera.lookAt(look);
    };
    // Fighting-game camera: looks side-on at two fighters who move along the X axis at z = 0.
    world.sideView = function (a, b, dt) {
      var ax = a.position.x, bx = b.position.x, mid = (ax + bx) / 2, sep = Math.abs(ax - bx), dist = Math.max(5.0, sep * 0.6 + 3.4), top = Math.max(a.position.y, b.position.y);
      tmp.set(mid, 1.7 + top * 0.35, dist); camPos.lerp(tmp, Math.min(1, dt * 6)); look.set(mid, 1.25 + top * 0.3, 0);
      camera.position.copy(camPos); if (shake > 0.001) camera.position.add(tmp.set((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, 0)); camera.lookAt(look);
    };
    // Screen-relative move direction when using world.follow with a focus target (lock-on camera).
    world.cameraBasis = function () { var fw = new T.Vector3(); camera.getWorldDirection(fw); fw.y = 0; fw.normalize(); return { forward: fw, right: new T.Vector3(-fw.z, 0, fw.x) }; };
    world.clampToArena = function (v, margin) { var r = radius - (margin || 1), l = Math.sqrt(v.x * v.x + v.z * v.z); if (l > r) { v.x *= r / l; v.z *= r / l; } if (v.y < 0) v.y = 0; return v; };
    world.update = function (dt) { time += dt; if ((world.theme === 'storm' || world.theme === 'lava') && Math.random() < dt * 0.45) { var la2 = Math.random() * 6.28, lr = radius * (1.3 + Math.random() * 1.6); world.fx.strike(new T.Vector3(Math.cos(la2) * lr, 0, Math.sin(la2) * lr), world.theme === 'lava' ? 0xffb070 : 0xcdbbff); } shake = Math.max(0, shake - dt * 2.4); world.fx.update(dt); floaters.forEach(function (fl2) { fl2.position.y = fl2.userData.y + Math.sin(time * 0.6 + fl2.userData.p) * 1.5; fl2.rotation.y += dt * 0.1; }); clouds.forEach(function (g2) { g2.position.x += dt * 2; if (g2.position.x > 380) g2.position.x = -380; }); };
    world.render = function () { renderer.render(scene, camera); };
    world.remove = function (obj) { if (obj && obj.parent) obj.parent.remove(obj); };
    return world;
  };

  window.NOVA = NOVA;
})();
