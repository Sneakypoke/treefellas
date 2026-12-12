// Page script: fills the pages from js/content.js and runs the demo switches.
// Classic script (no modules, no network requests) so it also works opened straight from disk.
(function () {
  'use strict';

  var STORE_KEY = 'tf-demo';
  var SITE = window.SITE || {};
  var NAME_COUNT = Array.isArray(SITE.names) && SITE.names.length ? SITE.names.length : 1;
  var DEFAULTS = { look: 'a', name: 0, route: 1 };

  var state = { look: DEFAULTS.look, name: DEFAULTS.name, route: DEFAULTS.route, clean: false };
  var listeners = [];

  // Storage with an in-memory fallback, for browsers that block it (private mode, strict settings).
  var memory = {};

  function storeGet(key) {
    try {
      var v = window.localStorage.getItem(key);
      if (v !== null && v !== undefined) return v;
    } catch (e) {
      // fall through to memory
    }
    return Object.prototype.hasOwnProperty.call(memory, key) ? memory[key] : null;
  }

  function storeSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
      delete memory[key];
    } catch (e) {
      memory[key] = value;
    }
  }

  function storeDel(key) {
    try {
      window.localStorage.removeItem(key);
    } catch (e) {
      // ignore
    }
    delete memory[key];
  }

  // Whitelists: anything else is ignored.
  function asInt(v) {
    if (typeof v === 'number' && isFinite(v) && Math.floor(v) === v) return v;
    if (typeof v === 'string' && /^\d+$/.test(v)) return parseInt(v, 10);
    return null;
  }

  function okLook(v) {
    return v === 'a' || v === 'b' ? v : null;
  }

  function okName(v) {
    var n = asInt(v);
    return n !== null && n >= 0 && n < NAME_COUNT ? n : null;
  }

  function okRoute(v) {
    var n = asInt(v);
    return n === 1 || n === 2 ? n : null;
  }

  function urlParam(key) {
    var m = new RegExp('[?&]' + key + '=([^&#]*)').exec(window.location.search);
    if (!m) return null;
    try {
      return decodeURIComponent(m[1].replace(/\+/g, ' '));
    } catch (e) {
      return null;
    }
  }

  function saveState() {
    storeSet(STORE_KEY, JSON.stringify({ look: state.look, name: state.name, route: state.route }));
  }

  function readState() {
    var saved = null;
    try {
      saved = JSON.parse(storeGet(STORE_KEY) || 'null');
    } catch (e) {
      saved = null;
    }
    if (!saved || typeof saved !== 'object') saved = {};

    var look = okLook(saved.look);
    var name = okName(saved.name);
    var route = okRoute(saved.route);

    var pLook = okLook(urlParam('look'));
    var pName = okName(urlParam('name'));
    var pRoute = okRoute(urlParam('route'));
    var fromUrl = pLook !== null || pName !== null || pRoute !== null;

    if (pLook !== null) look = pLook;
    if (pName !== null) name = pName;
    if (pRoute !== null) route = pRoute;

    state.look = look !== null ? look : DEFAULTS.look;
    state.name = name !== null ? name : DEFAULTS.name;
    state.route = route !== null ? route : DEFAULTS.route;

    if (fromUrl) saveState();
  }

  function snapshot() {
    return { look: state.look, name: state.name, route: state.route };
  }

  function notify() {
    var copy = snapshot();
    for (var i = 0; i < listeners.length; i++) {
      try {
        listeners[i](copy);
      } catch (e) {
        if (window.console) console.error(e);
      }
    }
  }

  // Resolve a dotted path such as "hero.title" or "names.1" against window.SITE.
  function get(path, ctx) {
    var obj = ctx === undefined ? window.SITE : ctx;
    var parts = String(path).split('.');
    for (var i = 0; i < parts.length; i++) {
      if (obj === null || obj === undefined) return undefined;
      obj = obj[parts[i]];
    }
    return obj;
  }

  // Replace {tokens} in a string. Unknown tokens are left as typed.
  function fill(str, extra) {
    if (typeof str !== 'string') return str;
    return str.replace(/\{(\w+)\}/g, function (whole, key) {
      if (extra && Object.prototype.hasOwnProperty.call(extra, key)) return String(extra[key]);
      if (key === 'name') {
        var names = SITE.names || [];
        return names[state.name] !== undefined ? names[state.name] : whole;
      }
      if (key === 'phone' && SITE.phone && SITE.phone.display) return SITE.phone.display;
      if (key === 'phoneIntl' && SITE.phone && SITE.phone.intl) return SITE.phone.intl;
      return whole;
    });
  }

  function insideTemplate(el) {
    return !!(el.closest && el.closest('template'));
  }

  function insideListItem(el) {
    return !!(el.closest && el.closest('[data-list-item]'));
  }

  // Resolve a content path. Inside a list item, a path starting with "." is relative to the item
  // ("." alone is the item itself, for arrays of strings).
  function resolveText(path, extra, item) {
    var value;
    if (path.charAt(0) === '.') {
      if (item === undefined) value = undefined;
      else value = path === '.' ? item : get(path.slice(1), item);
    } else {
      value = get(path);
    }
    if (typeof value !== 'string' || value === '') {
      if (window.console) console.warn('[content] missing: ' + path);
      return null;
    }
    return fill(value, extra);
  }

  function writeBinding(el, extra, item) {
    if (el.hasAttribute('data-bind')) {
      var text = resolveText(el.getAttribute('data-bind'), extra, item);
      if (text !== null) el.textContent = text;
    }
    if (el.hasAttribute('data-bind-attr')) {
      var pairs = el.getAttribute('data-bind-attr').split(';');
      for (var k = 0; k < pairs.length; k++) {
        var pair = pairs[k].trim();
        if (!pair) continue;
        var cut = pair.indexOf(':');
        if (cut < 1) continue;
        var attr = pair.slice(0, cut).trim();
        var value = resolveText(pair.slice(cut + 1).trim(), extra, item);
        if (value !== null) el.setAttribute(attr, value);
      }
    }
  }

  // Fill every [data-bind] (text) and [data-bind-attr] (attributes) under root.
  // Values are only ever written with textContent or setAttribute, never as HTML.
  // Elements inside list templates or rendered list items are skipped here; renderLists fills those.
  function bind(root, extra) {
    root = root || document;
    var nodes = root.querySelectorAll('[data-bind], [data-bind-attr]');
    for (var i = 0; i < nodes.length; i++) {
      if (insideTemplate(nodes[i]) || insideListItem(nodes[i])) continue;
      writeBinding(nodes[i], extra);
    }
  }

  // Render every [data-list="path"] under root: one clone of its <template> per array item.
  function renderLists(root, extra) {
    root = root || document;
    var lists = root.querySelectorAll('[data-list]');
    for (var i = 0; i < lists.length; i++) {
      var list = lists[i];
      var items = get(list.getAttribute('data-list'));
      var tpl = null;
      for (var c = 0; c < list.children.length; c++) {
        if (list.children[c].tagName === 'TEMPLATE') {
          tpl = list.children[c];
          break;
        }
      }
      if (!tpl) continue;

      var old = list.querySelectorAll(':scope > [data-list-item]');
      for (var o = 0; o < old.length; o++) list.removeChild(old[o]);

      if (!Array.isArray(items)) {
        if (window.console) console.warn('[content] not a list: ' + list.getAttribute('data-list'));
        continue;
      }
      for (var n = 0; n < items.length; n++) {
        var clone = tpl.content.firstElementChild ? tpl.content.firstElementChild.cloneNode(true) : null;
        if (!clone) break;
        clone.setAttribute('data-list-item', '');
        clone.setAttribute('data-index', String(n));
        var bound = [clone].concat(Array.prototype.slice.call(clone.querySelectorAll('[data-bind], [data-bind-attr]')));
        for (var b = 0; b < bound.length; b++) writeBinding(bound[b], extra, items[n]);
        list.appendChild(clone);
      }
    }
  }

  // Image failure fallback: the frame keeps its box and shows the alt text instead of a broken-image icon.
  // Safe to call again on the same image (one listener, one alt span).
  function showBroken(img) {
    var frame = img.closest ? img.closest('.photo-frame') : null;
    if (!frame || frame.classList.contains('is-broken')) return;
    frame.classList.add('is-broken');
    img.hidden = true;
    if (!frame.querySelector('.photo-frame__alt')) {
      var span = document.createElement('span');
      span.className = 'photo-frame__alt';
      span.textContent = img.getAttribute('alt') || '';
      frame.appendChild(span);
    }
  }

  function guardImage(img) {
    if (!img || img.nodeType !== 1) return;
    if (!img.hasAttribute('data-guarded')) {
      img.setAttribute('data-guarded', '');
      img.addEventListener('error', function () { showBroken(img); });
    }
    if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) showBroken(img);
  }

  function guardImages(root) {
    var imgs = (root || document).querySelectorAll('img.photo');
    for (var i = 0; i < imgs.length; i++) guardImage(imgs[i]);
  }

  function refresh(extra) {
    renderLists(document, extra);
    bind(document, extra);
    guardImages(document);
    indexGalleryTiles();
    syncNameRadios();
    updatePressed();
  }

  function injectSprite() {
    if (typeof window.ICONS === 'string' && document.body) {
      // Trusted constant from js/icons.js, never user data.
      document.body.insertAdjacentHTML('afterbegin', window.ICONS);
    }
  }

  // Order the home sections as listed in SITE.sectionOrder; hide the ones not listed.
  function orderSections() {
    var main = document.querySelector('main');
    if (!main) return;
    var order = Array.isArray(SITE.sectionOrder) ? SITE.sectionOrder : [];
    var found = {};
    var sections = main.querySelectorAll(':scope > section[data-section]');
    for (var i = 0; i < sections.length; i++) {
      found[sections[i].getAttribute('data-section')] = sections[i];
      sections[i].hidden = true;
      sections[i].removeAttribute('data-band');
    }
    var visible = 0;
    for (var j = 0; j < order.length; j++) {
      var s = found[order[j]];
      if (s && s.hidden) {
        s.hidden = false;
        main.appendChild(s);
        // Bands alternate --bg then --surface in rendered order, whatever the order says.
        s.setAttribute('data-band', visible % 2 === 0 ? 'bg' : 'surface');
        visible += 1;
      }
    }
  }

  function updatePressed() {
    var buttons = document.querySelectorAll('[data-set-look]');
    for (var i = 0; i < buttons.length; i++) {
      var on = buttons[i].getAttribute('data-set-look') === state.look;
      buttons[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    var routes = document.querySelectorAll('[data-set-route]');
    for (var j = 0; j < routes.length; j++) {
      var active = Number(routes[j].getAttribute('data-set-route')) === state.route;
      routes[j].setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  // Name radios in the demo panel are re-rendered with the lists, so set value and checked after each render.
  function syncNameRadios() {
    var radios = document.querySelectorAll('input[name="demo-name"]');
    for (var i = 0; i < radios.length; i++) {
      var row = radios[i].closest('[data-list-item]');
      var index = row ? row.getAttribute('data-index') : String(i);
      radios[i].value = index;
      radios[i].checked = Number(index) === state.name;
    }
  }

  function applyLook() {
    var root = document.documentElement;
    root.classList.add('no-transition');
    root.setAttribute('data-look', state.look);
    updatePressed();
    var frames = 0;
    function release() {
      frames += 1;
      if (frames < 2) {
        window.requestAnimationFrame(release);
      } else {
        root.classList.remove('no-transition');
      }
    }
    if (window.requestAnimationFrame) {
      window.requestAnimationFrame(release);
    } else {
      root.classList.remove('no-transition');
    }
  }

  // Clean mode lives in sessionStorage (this tab only): ?clean=1 on, ?clean=0 off. Anything else is ignored.
  function readClean() {
    var memKey = 'sess:tf-clean';
    var param = urlParam('clean');
    try {
      if (param === '1') window.sessionStorage.setItem('tf-clean', '1');
      else if (param === '0') window.sessionStorage.removeItem('tf-clean');
      state.clean = window.sessionStorage.getItem('tf-clean') === '1';
      return;
    } catch (e) {
      // storage blocked: keep the flag in memory for this page
    }
    if (param === '1') memory[memKey] = '1';
    else if (param === '0') delete memory[memKey];
    state.clean = memory[memKey] === '1';
  }

  function applyClean() {
    var root = document.documentElement;
    if (state.clean) root.setAttribute('data-clean', '');
    else root.removeAttribute('data-clean');
  }

  var TF = {
    state: state,
    get: get,
    fill: fill,
    bind: bind,
    renderLists: renderLists,
    guardImage: guardImage,

    setLook: function (look) {
      var v = okLook(look);
      if (v === null) return;
      state.look = v;
      applyLook();
      saveState();
      notify();
    },

    setName: function (index) {
      var v = okName(index);
      if (v === null) return;
      state.name = v;
      refresh();
      saveState();
      notify();
    },

    setRoute: function (route) {
      var v = okRoute(route);
      if (v === null) return;
      state.route = v;
      updatePressed();
      saveState();
      notify();
    },

    reset: function () {
      storeDel(STORE_KEY);
      state.look = DEFAULTS.look;
      state.name = DEFAULTS.name;
      state.route = DEFAULTS.route;
      applyLook();
      refresh();
      notify();
    },

    onChange: function (fn) {
      if (typeof fn === 'function') listeners.push(fn);
    }
  };

  window.TF = TF;

  // Demo toast: one shared live region. A new message replaces the text and restarts the timer.
  var toastTimer = null;

  function hideToast() {
    var el = document.getElementById('toast');
    if (!el) return;
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = null;
    el.classList.remove('is-visible');
    window.setTimeout(function () {
      if (!el.classList.contains('is-visible')) el.textContent = '';
    }, 200);
  }

  TF.toast = function (message) {
    var el = document.getElementById('toast');
    if (!el || typeof message !== 'string') return;
    el.textContent = message;
    el.classList.add('is-visible');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(hideToast, 3000);
  };

  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target : null;
    if (!t) return;

    var look = t.closest('[data-set-look]');
    if (look) TF.setLook(look.getAttribute('data-set-look'));

    var demo = t.closest('[data-demo]');
    if (demo) {
      var kind = demo.getAttribute('data-demo');
      if (kind === 'call' && SITE.toast) TF.toast(fill(SITE.toast.call));
      if (kind === 'whatsapp' && SITE.toast) TF.toast(fill(SITE.toast.whatsapp));
    }

    if (t.closest('#toast')) hideToast();
  });

  // Demo panel: opened by the sliders button, closed by an option, a tap outside or Escape.
  function panelEl() {
    return document.getElementById('demo-panel');
  }

  function moreBtn() {
    return document.querySelector('[data-demo-more]');
  }

  function panelOpen() {
    var p = panelEl();
    return !!p && !p.hidden;
  }

  function openPanel() {
    var p = panelEl();
    var btn = moreBtn();
    if (!p || !btn) return;
    p.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    var first = p.querySelector('input[name="demo-name"]:checked') || p.querySelector('input, button');
    if (first) first.focus();
  }

  function closePanel(returnFocus) {
    var p = panelEl();
    var btn = moreBtn();
    if (!p || p.hidden) return;
    p.hidden = true;
    if (btn) {
      btn.setAttribute('aria-expanded', 'false');
      if (returnFocus !== false) btn.focus();
    }
  }

  function panelFocusables() {
    var p = panelEl();
    var out = [];
    if (!p) return out;
    var all = p.querySelectorAll('input, button');
    var radioDone = false;
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.type === 'radio') {
        // A radio group is one tab stop: the checked one.
        if (!el.checked) continue;
        radioDone = true;
      }
      out.push(el);
    }
    if (!radioDone) {
      var firstRadio = p.querySelector('input[type="radio"]');
      if (firstRadio) out.unshift(firstRadio);
    }
    return out;
  }

  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target : null;
    if (!t) return;

    if (t.closest('[data-demo-more]')) {
      if (panelOpen()) closePanel(true);
      else openPanel();
      return;
    }

    var route = t.closest('[data-set-route]');
    if (route) {
      TF.setRoute(route.getAttribute('data-set-route'));
      if (route.closest('#demo-panel')) closePanel(true);
      return;
    }

    if (t.closest('[data-demo-reset]')) {
      TF.reset();
      closePanel(true);
    }
  });

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t && t.matches && t.matches('input[name="demo-name"]')) {
      TF.setName(t.value);
      closePanel(true);
    }
  });

  document.addEventListener('pointerdown', function (e) {
    if (!panelOpen()) return;
    var t = e.target;
    if (t && t.closest && (t.closest('#demo-panel') || t.closest('.demo-group'))) return;
    closePanel(false);
  });

  document.addEventListener('keydown', function (e) {
    if (!panelOpen()) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closePanel(true);
      return;
    }
    if (e.key === 'Tab') {
      var items = panelFocusables();
      var btn = moreBtn();
      if (btn) items.push(btn);
      if (!items.length) return;
      var first = items[0];
      var last = items[items.length - 1];
      var active = document.activeElement;
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      } else if (!panelEl().contains(active) && active !== btn) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  // Lightbox: one native <dialog> shared by every gallery tile. showModal keeps focus inside and gives Escape.
  var lightbox = {
    index: 0,
    opener: null,
    dialog: function () { return document.getElementById('lightbox'); },
    items: function () {
      var list = SITE.gallery && SITE.gallery.items;
      return Array.isArray(list) ? list : [];
    },
    show: function (n) {
      var dlg = this.dialog();
      var items = this.items();
      if (!dlg || !items.length) return;
      this.index = ((n % items.length) + items.length) % items.length;
      var item = items[this.index];
      var img = dlg.querySelector('.lightbox__img');
      var frame = dlg.querySelector('.lightbox__frame');
      var cap = dlg.querySelector('.lightbox__caption');
      if (!img) return;
      // Clear any earlier failure so the next photo gets a fresh try.
      if (frame) {
        frame.classList.remove('is-broken');
        var oldAlt = frame.querySelector('.photo-frame__alt');
        if (oldAlt) frame.removeChild(oldAlt);
      }
      img.hidden = false;
      img.setAttribute('alt', String(item.alt || ''));
      img.setAttribute('src', String(item.file || ''));
      if (cap) cap.textContent = String(item.caption || '');
    },
    open: function (n, opener) {
      var dlg = this.dialog();
      if (!dlg || typeof dlg.showModal !== 'function') return;
      this.opener = opener || null;
      this.show(n);
      if (!dlg.open) dlg.showModal();
    },
    step: function (by) {
      this.show(this.index + by);
    },
    close: function () {
      var dlg = this.dialog();
      if (dlg && dlg.open) dlg.close();
    }
  };

  function indexGalleryTiles() {
    var tiles = document.querySelectorAll('.gallery-grid > [data-list-item]');
    for (var i = 0; i < tiles.length; i++) {
      tiles[i].setAttribute('data-gallery-index', tiles[i].getAttribute('data-index'));
    }
  }

  function initLightbox() {
    var dlg = lightbox.dialog();
    if (!dlg) return;
    var big = dlg.querySelector('.lightbox__img');
    if (big) guardImage(big);

    dlg.addEventListener('close', function () {
      var opener = lightbox.opener;
      lightbox.opener = null;
      if (opener && document.body.contains(opener) && opener.focus) opener.focus();
    });

    dlg.addEventListener('click', function (e) {
      var t = e.target;
      if (t === dlg) {
        lightbox.close();
        return;
      }
      if (!t || !t.closest) return;
      if (t.closest('[data-lightbox-close]')) lightbox.close();
      else if (t.closest('[data-lightbox-prev]')) lightbox.step(-1);
      else if (t.closest('[data-lightbox-next]')) lightbox.step(1);
    });

    dlg.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        lightbox.step(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        lightbox.step(1);
      }
    });

    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target : null;
      if (!t) return;
      var tile = t.closest('.tile[data-gallery-index]');
      if (!tile) return;
      var n = asInt(tile.getAttribute('data-gallery-index'));
      if (n !== null) lightbox.open(n, tile);
    });
  }

  // Hide the sticky bar while a text field has focus (on-screen keyboard open).
  function isTextField(el) {
    if (!el || !el.tagName) return false;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName !== 'INPUT') return false;
    var type = (el.getAttribute('type') || 'text').toLowerCase();
    return ['button', 'checkbox', 'file', 'image', 'radio', 'range', 'reset', 'submit', 'color', 'hidden'].indexOf(type) === -1;
  }

  document.addEventListener('focusin', function (e) {
    if (isTextField(e.target)) document.documentElement.classList.add('kb-open');
  });

  document.addEventListener('focusout', function (e) {
    if (isTextField(e.target)) document.documentElement.classList.remove('kb-open');
  });

  // Mark the nav link of the section in view (the nav itself only shows from 900px).
  function watchSections() {
    if (!('IntersectionObserver' in window)) return;
    var links = document.querySelectorAll('.site-nav a[href^="#"]');
    if (!links.length) return;
    var map = {};
    for (var i = 0; i < links.length; i++) map[links[i].getAttribute('href').slice(1)] = links[i];

    function setCurrent(id) {
      for (var key in map) {
        if (Object.prototype.hasOwnProperty.call(map, key)) {
          if (key === id) map[key].setAttribute('aria-current', 'location');
          else map[key].removeAttribute('aria-current');
        }
      }
    }

    var observer = new IntersectionObserver(function (entries) {
      for (var n = 0; n < entries.length; n++) {
        if (entries[n].isIntersecting) setCurrent(entries[n].target.id);
      }
    }, { rootMargin: '-30% 0px -60% 0px' });

    var sections = document.querySelectorAll('main > section[id]');
    for (var j = 0; j < sections.length; j++) {
      if (!sections[j].hidden && map[sections[j].id]) observer.observe(sections[j]);
    }
  }

  readState();
  readClean();
  applyClean();
  injectSprite();
  orderSections();
  refresh();
  initLightbox();
  applyLook();
  watchSections();
})();
