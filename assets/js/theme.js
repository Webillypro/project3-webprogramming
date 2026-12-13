/*
 * theme.js — day/night theme and reduced-motion preference.
 * Loaded in <head> (synchronously) so the right theme is set before first paint.
 * Order of precedence: this browser's saved choice, then the account preference, then the OS setting.
 * localStorage may be blocked or empty, so every access is wrapped in try/catch.
 */
(function () {
  'use strict';
  var root = document.documentElement;

  function read(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function write(key, val) { try { localStorage.setItem(key, val); } catch (e) { /* ignore */ } }

  function osNight() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  function osReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function currentTheme() {
    var saved = read('sw-theme');
    if (saved === 'day' || saved === 'night') return saved;
    if (root.getAttribute('data-default-theme') === 'night') return 'night';
    return osNight() ? 'night' : 'day';
  }

  function currentMotion() {
    var saved = read('sw-motion');
    if (saved === 'reduced' || saved === 'full') return saved;
    if (root.getAttribute('data-default-motion') === 'reduced') return 'reduced';
    return osReducedMotion() ? 'reduced' : 'full';
  }

  function applyTheme(t) {
    root.setAttribute('data-theme', t);
    var btn = document.getElementById('theme-toggle');
    if (btn) {
      btn.setAttribute('aria-pressed', t === 'night' ? 'true' : 'false');
      btn.textContent = t === 'night' ? 'Day mode' : 'Night mode';
    }
  }

  function applyMotion(m) {
    root.setAttribute('data-motion', m);
    var box = document.getElementById('motion-toggle');
    if (box) box.checked = m === 'reduced';
  }

  // Public helper for game.js (confetti etc.).
  window.SantaPrefs = {
    reducedMotion: function () { return root.getAttribute('data-motion') === 'reduced'; },
    setMotion: function (m) { write('sw-motion', m); applyMotion(m); }
  };

  applyTheme(currentTheme());
  applyMotion(currentMotion());

  document.addEventListener('DOMContentLoaded', function () {
    applyTheme(root.getAttribute('data-theme') || 'day');
    applyMotion(root.getAttribute('data-motion') || 'full');
    var btn = document.getElementById('theme-toggle');
    if (btn) {
      btn.addEventListener('click', function () {
        var next = root.getAttribute('data-theme') === 'night' ? 'day' : 'night';
        write('sw-theme', next);
        applyTheme(next);
      });
    }
    var box = document.getElementById('motion-toggle');
    if (box) {
      box.addEventListener('change', function () {
        window.SantaPrefs.setMotion(box.checked ? 'reduced' : 'full');
      });
    }
  });
})();
