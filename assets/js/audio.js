/*
 * audio.js — festive synthesized music and sound effects (Web Audio, no audio files).
 *
 * Rules this module enforces:
 *  - Nothing is created or played until start() / unlock() is called from a user action (click or key).
 *  - stop() fades out and halts the scheduler; stopAll silences effects too.
 *  - Nothing is stored that could auto-start audio after a reload.
 *
 * The music is original: a four-chord loop (C, Am, F, G) in C major pentatonic. setIntensity(0..1)
 * speeds it up and adds layers (bells, sparkle, sleigh-bell shaker, low pulse) as the puzzle nears completion.
 */
(function (root) {
  'use strict';

  var ctx = null, master = null, musicGain = null, sfxGain = null;
  var timer = null, playing = false, sfxOn = true;
  var targetIntensity = 0.2, intensity = 0.2;
  var step = 0, nextTime = 0;

  // C major pentatonic across two octaves (Hz)
  var PENTA = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];
  var CHORDS = [
    [130.81, 196.0, 261.63],   // C
    [110.0, 164.81, 220.0],    // Am
    [87.31, 130.81, 174.61],   // F
    [98.0, 146.83, 196.0]      // G
  ];
  var MELODY = [5, 7, 8, 7, 5, 4, 3, 4,   4, 5, 7, 5, 3, 2, 3, 4,   5, 8, 9, 8, 7, 5, 4, 5,   7, 5, 4, 2, 3, 4, 5, 5];

  function ensureContext() {
    if (ctx) return ctx;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    musicGain = ctx.createGain(); musicGain.gain.value = 0; musicGain.connect(master);
    sfxGain = ctx.createGain(); sfxGain.gain.value = 0.7; sfxGain.connect(master);
    return ctx;
  }

  function tone(freq, t, dur, type, vol, dest) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function bell(freq, t, vol) {
    tone(freq, t, 0.9, 'sine', vol, musicGain);
    tone(freq * 2.76, t, 0.35, 'sine', vol * 0.25, musicGain); // inharmonic partial = bell-like
  }

  function shaker(t, vol) {
    var len = Math.floor(ctx.sampleRate * 0.05);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = ctx.createBufferSource(); src.buffer = buf;
    var f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 6000;
    var g = ctx.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(musicGain);
    src.start(t);
  }

  function scheduleStep(s, t) {
    var bar = Math.floor(s / 8) % 4, k = s % 8;
    var I = intensity;
    if (k === 0) { // pad: one chord per bar
      CHORDS[bar].forEach(function (f) { tone(f, t, 2.2 - I, 'triangle', 0.05 + I * 0.03, musicGain); });
    }
    // bell melody on every step (quieter when calm)
    bell(PENTA[MELODY[s % MELODY.length]], t, 0.06 + I * 0.06);
    if (I > 0.35 && k % 2 === 1) bell(PENTA[MELODY[(s + 3) % MELODY.length]] * 2, t, 0.025 + I * 0.025); // sparkle
    if (I > 0.5) shaker(t, 0.05 + I * 0.05);
    if (I > 0.65 && k % 4 === 0) tone(CHORDS[bar][0] / 2, t, 0.25, 'sine', 0.12, musicGain); // low pulse
  }

  function scheduler() {
    if (!playing) return;
    intensity += (targetIntensity - intensity) * 0.15;          // slew so changes are smooth
    var stepDur = 60 / (84 + intensity * 56) / 2;                // 8th notes; 84 to 140 BPM
    while (nextTime < ctx.currentTime + 0.2) {
      scheduleStep(step, nextTime);
      nextTime += stepDur;
      step++;
    }
  }

  var Audio = {
    supported: function () { return !!(root.AudioContext || root.webkitAudioContext); },
    isPlaying: function () { return playing; },

    /** Must be called from a click/keypress. Starts the music. */
    start: function () {
      if (!ensureContext()) return false;
      if (ctx.state === 'suspended') ctx.resume();
      if (playing) return true;
      playing = true;
      step = 0; nextTime = ctx.currentTime + 0.05;
      musicGain.gain.cancelScheduledValues(ctx.currentTime);
      musicGain.gain.setValueAtTime(musicGain.gain.value, ctx.currentTime);
      musicGain.gain.linearRampToValueAtTime(0.8, ctx.currentTime + 0.6);
      timer = setInterval(scheduler, 50);
      return true;
    },

    /** Fade out and halt the scheduler. */
    stop: function () {
      if (!playing) return;
      playing = false;
      clearInterval(timer); timer = null;
      musicGain.gain.cancelScheduledValues(ctx.currentTime);
      musicGain.gain.setValueAtTime(musicGain.gain.value, ctx.currentTime);
      musicGain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.3);
    },

    setIntensity: function (x) { targetIntensity = Math.max(0, Math.min(1, x)); },
    setSfx: function (on) { sfxOn = !!on; },

    /** Called from a user action (tile click). Short, soft slide sound. */
    playMove: function () {
      if (!sfxOn || !ensureContext()) return;
      if (ctx.state === 'suspended') ctx.resume();
      tone(520 + Math.random() * 80, ctx.currentTime, 0.12, 'triangle', 0.12, sfxGain);
    },

    playInvalid: function () {
      if (!sfxOn || !ensureContext()) return;
      if (ctx.state === 'suspended') ctx.resume();
      tone(160, ctx.currentTime, 0.15, 'square', 0.05, sfxGain);
    },

    /** Celebration jingle. Only call for a real completion. */
    playVictory: function () {
      if (!sfxOn || !ensureContext()) return;
      if (ctx.state === 'suspended') ctx.resume();
      var t = ctx.currentTime + 0.05;
      [0, 2, 4, 5, 7, 8, 9].forEach(function (i, k) {
        tone(PENTA[i], t + k * 0.11, 0.7, 'sine', 0.16, sfxGain);
        tone(PENTA[i] * 2.76, t + k * 0.11, 0.25, 'sine', 0.04, sfxGain);
      });
      [PENTA[0], PENTA[2], PENTA[4], PENTA[5]].forEach(function (f) {
        tone(f, t + 0.8, 1.6, 'triangle', 0.1, sfxGain);
      });
    }
  };

  root.SantaAudio = Audio;
})(typeof self !== 'undefined' ? self : this);
