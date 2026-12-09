/* Lekh Help guide page script (proposal spec/execution/help-page.md 3.2, 5.3, 5.4, 5.6). Written by
   H-00; see help/README.md. Budget: 15 KB unminified (help:check). The pure functions are on
   `LekhHelp` so test/help/ can run them without a page. */
(function (G) {
  'use strict';
  var HOSTS = ['ios', 'mac', 'android', 'web'];
  var INPUTS = ['touch', 'mouse'];
  var STORE_KEY = 'lekh.help.input';
  var STOP = {};
  'a an and are can do does how i in is it my of on or the to what when where which with you'
    .split(' ').forEach(function (w) { STOP[w] = 1; });

  // ---- Search (AC-H9) ----
  function fold(s) {
    return String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  }
  /** A tiny stemmer, the same for the index and the query: vote, votes, voting -> vot. */
  function stem(w) {
    if (w.length > 4) {
      if (/ies$/.test(w)) return w.slice(0, -3) + 'y';
      w = w.replace(/(ings|ing|ed|es|s)$/, '');
    }
    if (w.length > 3) w = w.replace(/e$/, '');
    return w;
  }
  function tokens(s, dropStop) {
    var out = [];
    fold(s).split(/[^a-z0-9]+/).forEach(function (w) {
      if (w === '' || (dropStop && STOP[w])) return;
      out.push(stem(w));
    });
    return out;
  }
  /** search-index.json -> the searchable form (once per page). */
  function prepare(index) {
    return (index.topics || []).map(function (t, i) {
      return {
        t: t, order: i,
        title: tokens(t.title + ' ' + t.id),
        kw: tokens((t.keywords || []).join(' ')),
        sum: tokens(t.summary),
        body: tokens(t.body),
        heads: (t.headings || []).map(function (h) { return { id: h[0], text: h[1], tk: tokens(h[1]), f: fold(h[1]) }; }),
        ftitle: fold(t.title),
        fkw: (t.keywords || []).map(fold)
      };
    });
  }
  function fieldScore(term, list, exact, prefix) {
    var best = 0;
    for (var i = 0; i < list.length; i++) {
      if (list[i] === term) return exact;
      if (term.length >= 3 && list[i].indexOf(term) === 0) best = prefix;
    }
    return best;
  }
  /** Ranked results for `q`: [{id, title, href, snippet, score}], at most `limit`. */
  function search(prepared, q, limit) {
    var terms = tokens(q, true);
    if (terms.length === 0) return [];
    var phrase = fold(q).trim().replace(/\s+/g, ' ');
    var res = [];
    prepared.forEach(function (p) {
      var total = 0, matched = 0, head = null, headScore = 0, headLink = false;
      terms.forEach(function (term) {
        var s = Math.max(
          fieldScore(term, p.title, 12, 8),
          fieldScore(term, p.kw, 10, 6),
          fieldScore(term, p.sum, 3, 2),
          fieldScore(term, p.body, 1, 0.5)
        );
        p.heads.forEach(function (h) {
          var hs = fieldScore(term, h.tk, 6, 4);
          if (hs > s) s = hs;
          if (hs > 0 && hs >= headScore) { headScore = hs; head = h; headLink = hs >= 6; }
        });
        if (s > 0) matched++;
        total += s;
      });
      if (matched === 0) return;
      total *= Math.pow(matched / terms.length, 2);
      if (phrase.length > 2) {
        if (p.ftitle.indexOf(phrase) >= 0) total += 15;
        if (p.fkw.some(function (k) { return k.indexOf(phrase) >= 0; })) total += 12;
        p.heads.forEach(function (h) { if (h.f.indexOf(phrase) >= 0) { total += 8; head = h; headLink = true; } });
      }
      res.push({
        id: p.t.id, title: p.t.title, score: total, order: p.order,
        href: p.t.id + '.html' + (head && headLink ? '#' + head.id : ''),
        snippet: head ? head.text : p.t.summary
      });
    });
    res.sort(function (a, b) { return b.score - a.score || a.order - b.order; });
    return res.slice(0, limit || 8);
  }

  // ---- Host, input, theme (AC-H10, AC-H11) ----
  function detectHost(ua) {
    if (/Android/i.test(ua)) return 'android';
    if (/iPhone|iPad|iPod/.test(ua)) return 'ios';
    return 'web';
  }
  function isApple(host, ua) {
    return host === 'ios' || host === 'mac' || /OS X|iPhone|iPad|Macintosh/.test(ua || '');
  }
  /**
   * The page's wording and theme. o: {search, ua, coarse (pointer: coarse matches), stored (the
   * switch's saved choice or null)}. Input: the saved switch choice, else ?input=, else touch on
   * ios/android and on a coarse-pointer web page, mouse otherwise. Theme: ?theme= or null (system).
   */
  function resolve(o) {
    var p = new URLSearchParams(o.search || '');
    var ua = o.ua || '';
    var host = HOSTS.indexOf(p.get('host')) >= 0 ? p.get('host') : detectHost(ua);
    var input = INPUTS.indexOf(o.stored) >= 0 ? o.stored
      : INPUTS.indexOf(p.get('input')) >= 0 ? p.get('input')
      : (host === 'ios' || host === 'android' || (host === 'web' && o.coarse)) ? 'touch' : 'mouse';
    var theme = p.get('theme') === 'dark' || p.get('theme') === 'light' ? p.get('theme') : null;
    return { host: host, input: input, theme: theme, apple: isApple(host, ua) };
  }
  function apply(s, el) {
    el.setAttribute('data-host', s.host);
    el.setAttribute('data-input', s.input);
    el.setAttribute('data-apple', s.apple ? 'true' : 'false');
    if (s.theme) el.setAttribute('data-theme', s.theme); else el.removeAttribute('data-theme');
  }

  // ---- Old anchors (AC-H6) ----
  /** The topic an old `#anchor` of the one-page help names (index.html only), or null. */
  function legacyTarget(hash, map) {
    var h = String(hash || '').replace(/^#/, '');
    try { h = decodeURIComponent(h); } catch (e) { /* keep as is */ }
    return h !== '' && Object.prototype.hasOwnProperty.call(map, h) ? map[h] : null;
  }
  /** `href` with the page's query (host, input, theme) carried over; external and #-only links unchanged. */
  function carry(href, search) {
    if (!search || /^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(href)) return href;
    var i = href.indexOf('#');
    var path = i < 0 ? href : href.slice(0, i);
    var hash = i < 0 ? '' : href.slice(i);
    if (path.indexOf('?') >= 0) return href;
    return path + search + hash;
  }
  function fmtTime(sec) {
    var s = Math.round(sec || 0);
    return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60);
  }
  function appleCaption(msg) {
    return msg.replace(/\bCtrl\b/g, 'Cmd').replace(/\bAlt\b/g, 'Option');
  }

  var api = {
    fold: fold, stem: stem, tokens: tokens, prepare: prepare, search: search,
    detectHost: detectHost, isApple: isApple, resolve: resolve, apply: apply,
    legacyTarget: legacyTarget, carry: carry, fmtTime: fmtTime, appleCaption: appleCaption
  };
  G.LekhHelp = api;
  if (typeof document === 'undefined' || typeof window === 'undefined' || G.LEKH_HELP_NO_INIT) return;

  // ---- The page ----
  function stored() {
    try { return window.localStorage.getItem(STORE_KEY); } catch (e) { return null; }
  }
  function coarse() {
    try { return window.matchMedia('(pointer: coarse)').matches; } catch (e) { return false; }
  }
  var settings = resolve({ search: location.search, ua: navigator.userAgent, coarse: coarse(), stored: stored() });
  apply(settings, document.documentElement);

  function $(sel) { return document.querySelector(sel); }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }

  function initLegacy() {
    var el = document.getElementById('help-legacy');
    if (!el || !location.hash || document.getElementById(location.hash.slice(1))) return;
    var map;
    try { map = JSON.parse(el.textContent); } catch (e) { return; }
    var t = legacyTarget(location.hash, map);
    if (t) location.replace(t + '.html' + location.search);
  }

  function initLinks() {
    if (!location.search) return;
    Array.prototype.forEach.call(document.querySelectorAll('a[href]'), function (a) {
      a.setAttribute('href', carry(a.getAttribute('href'), location.search));
    });
  }

  function initSwitch() {
    var btns = document.querySelectorAll('[data-set-input]');
    function sync() {
      Array.prototype.forEach.call(btns, function (b) {
        b.setAttribute('aria-pressed', b.getAttribute('data-set-input') === settings.input ? 'true' : 'false');
      });
    }
    Array.prototype.forEach.call(btns, function (b) {
      b.addEventListener('click', function () {
        settings.input = b.getAttribute('data-set-input');
        try { window.localStorage.setItem(STORE_KEY, settings.input); } catch (e) { /* private mode */ }
        apply(settings, document.documentElement);
        sync();
      });
    });
    sync();
  }

  function initContents() {
    var btn = $('#help-contents-btn');
    if (!btn) return;
    function set(open) {
      document.body.classList.toggle('nav-open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    btn.addEventListener('click', function () { set(!document.body.classList.contains('nav-open')); });
    $('#help-nav').addEventListener('click', function (e) { if (e.target.closest('a')) set(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && document.body.classList.contains('nav-open')) { set(false); btn.focus(); }
    });
  }

  function initSearch() {
    var input = $('#help-search'), out = $('#help-results'), status = $('#help-search-status');
    if (!input) return;
    var prepared = null, loading = null, last = [];
    function load() {
      if (!loading) {
        loading = fetch('search-index.json' + (document.documentElement.getAttribute('data-index-v') ? '?v=' + document.documentElement.getAttribute('data-index-v') : '')).then(function (r) { return r.json(); })
          .then(function (j) { prepared = prepare(j); })
          .catch(function () { prepared = []; status.textContent = 'Search is not available here.'; });
      }
      return loading;
    }
    function render() {
      var q = input.value.trim();
      if (q === '') { out.hidden = true; out.innerHTML = ''; status.textContent = ''; return; }
      last = search(prepared || [], q, 8);
      out.innerHTML = last.length === 0
        ? '<p class="r-none">No topic matches “' + esc(q) + '”.</p>'
        : last.map(function (r) {
          return '<a href="' + esc(carry(r.href, location.search)) + '"><span class="r-title">' + esc(r.title) +
            '</span><span class="r-snip">' + esc(r.snippet || '') + '</span></a>';
        }).join('');
      out.hidden = false;
      status.textContent = last.length === 1 ? '1 result' : last.length + ' results';
    }
    input.addEventListener('focus', load);
    input.addEventListener('input', function () { load().then(render); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && last.length > 0) { e.preventDefault(); location.href = carry(last[0].href, location.search); }
      if (e.key === 'Escape') { input.value = ''; render(); }
      if (e.key === 'ArrowDown' && !out.hidden) {
        var first = out.querySelector('a');
        if (first) { e.preventDefault(); first.focus(); }
      }
    });
    out.addEventListener('keydown', function (e) {
      var a = document.activeElement;
      if (e.key === 'ArrowDown' && a.nextElementSibling) { e.preventDefault(); a.nextElementSibling.focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); (a.previousElementSibling || input).focus(); }
      if (e.key === 'Escape') { input.focus(); input.value = ''; render(); }
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.search')) out.hidden = true;
    });
  }

  // Watch video: inside the app HelpView calls preventDefault() on the click and plays the video in
  // the (i) player (5.3); otherwise the video plays here, inline, with its captions.
  function initVideos() {
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-help-video]');
      if (!b) return;
      setTimeout(function () { if (!e.defaultPrevented) playInline(b); }, 0);
    });
  }
  function playInline(b) {
    var next = b.nextElementSibling;
    if (next && next.classList.contains('video-inline')) { next.remove(); return; }
    var fig = document.createElement('figure');
    fig.className = 'video-inline';
    var cap = document.createElement('figcaption');
    cap.className = 'cap';
    cap.setAttribute('aria-live', 'polite');
    function fail() {
      fig.innerHTML = '';
      cap.className = 'cap err';
      cap.textContent = 'This video needs an internet connection. Connect and try again.';
      fig.appendChild(cap);
    }
    var hosted = b.getAttribute('data-hosted') === 'true';
    b.after(fig);
    if (hosted && navigator.onLine === false) { fail(); return; }
    var v = document.createElement('video');
    v.controls = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.src = b.getAttribute('data-src');
    v.addEventListener('error', fail);
    fig.appendChild(v);
    fig.appendChild(cap);
    var list = [];
    var cu = b.getAttribute('data-captions');
    if (cu) {
      fetch(cu).then(function (r) { return r.json(); }).then(function (j) { list = j.captions || []; }).catch(function () { /* no captions */ });
    }
    v.addEventListener('timeupdate', function () {
      var t = v.currentTime, c = null;
      for (var i = 0; i < list.length; i++) if (t >= list[i].start && t < list[i].end) { c = list[i].msg; break; }
      var txt = c === null ? '' : settings.apple ? appleCaption(c) : c;
      if (cap.textContent !== txt) cap.textContent = txt;
    });
    var p = v.play();
    if (p && p.catch) p.catch(function () { /* autoplay refused: controls are there */ });
  }

  function init() {
    initLegacy();
    initLinks();
    initSwitch();
    initContents();
    initSearch();
    initVideos();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof globalThis !== 'undefined' ? globalThis : this);
