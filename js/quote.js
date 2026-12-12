// Quote form and result pages. Classic script, nothing is ever sent over the network.
// Part 1 (top): pure rules, also loaded by node for tests/quote-rules.test.mjs.
// Part 2 (below the guard): page wiring for quote.html and sent.html.
(function () {
  'use strict';

  var MAX_PHOTOS = 6;
  var IMAGE_EXT = /\.(jpe?g|png|heic|heif|webp|gif)$/i;

  function str(v) {
    return v === null || v === undefined ? '' : String(v);
  }

  function trim(v) {
    return str(v).trim();
  }

  function validateName(v) {
    return trim(v).length >= 2;
  }

  // Spaces, hyphens and round brackets are ignored. The result is always a string, so a leading zero stays.
  function normaliseNumber(v) {
    return str(v).replace(/[\s\-()]/g, '');
  }

  function validateNumber(v) {
    return /^(\+27|0)[0-9]{9}$/.test(normaliseNumber(v));
  }

  function validateSuburb(v) {
    return trim(v).length >= 2;
  }

  function validateServices(list) {
    return Array.isArray(list) && list.length >= 1;
  }

  function validateJob(v) {
    return trim(v).length >= 10;
  }

  function canAddPhoto(count) {
    return Number(count) < MAX_PHOTOS;
  }

  function isImageFile(file) {
    if (!file) return false;
    var type = str(file.type).toLowerCase();
    if (type.indexOf('image/') === 0) return true;
    return IMAGE_EXT.test(str(file.name));
  }

  function firstName(v) {
    var words = trim(v).split(/\s+/);
    return words[0] || '';
  }

  function servicesText(list) {
    return Array.isArray(list) ? list.join(', ') : str(list);
  }

  function fillN(text, n) {
    return str(text).replace(/\{n\}/g, String(n));
  }

  function photoLine(n, one, many) {
    var count = Number(n) || 0;
    if (count < 1) return '';
    if (count === 1) return str(one);
    return fillN(many, count);
  }

  // Hint under the photo button: the empty text at 0, the filled text with {n} otherwise.
  function photoHint(n, empty, filled) {
    var count = Number(n) || 0;
    return count < 1 ? str(empty) : fillN(filled, count);
  }

  // Which of a batch of files can be added, given how many photos are already in the list.
  // Files are taken in order. A non-image is refused and skipped. The cap stops everything after it.
  function planAdd(files, count) {
    var accepted = [];
    var wrongType = false;
    var tooMany = false;
    var have = Number(count) || 0;
    for (var i = 0; i < files.length; i++) {
      if (!isImageFile(files[i])) {
        wrongType = true;
        continue;
      }
      if (!canAddPhoto(have)) {
        tooMany = true;
        break;
      }
      accepted.push(files[i]);
      have += 1;
    }
    return { accepted: accepted, wrongType: wrongType, tooMany: tooMany };
  }

  // Everything the result pages print. The number stays the string the visitor typed.
  function valuesFrom(record) {
    var r = record || {};
    return {
      visitor: trim(r.visitor),
      firstName: firstName(r.visitor),
      number: trim(r.number),
      suburb: trim(r.suburb),
      services: servicesText(r.services),
      description: trim(r.description),
      n: String(Number(r.photoCount) || 0)
    };
  }

  var rules = {
    validateName: validateName,
    normaliseNumber: normaliseNumber,
    validateNumber: validateNumber,
    validateSuburb: validateSuburb,
    validateServices: validateServices,
    validateJob: validateJob,
    canAddPhoto: canAddPhoto,
    isImageFile: isImageFile,
    firstName: firstName,
    servicesText: servicesText,
    photoLine: photoLine,
    photoHint: photoHint,
    planAdd: planAdd,
    valuesFrom: valuesFrom
  };

  window.TFQuote = { rules: rules };

  // ---- Page wiring: only runs in a browser, on the quote or result page ----
  if (typeof document === 'undefined' || !window.TF) return;
  var form = document.getElementById('quote-form');
  var steps = document.querySelectorAll('[data-step]');
  if (!form && !steps.length) return;

  var TF = window.TF;
  var SITE = window.SITE || {};
  var QUOTE_KEY = 'tf-quote';
  var SEND_MS = 800;

  function text(path) {
    var v = TF.get(path);
    return typeof v === 'string' ? v : '';
  }

  function readRecord() {
    try {
      var raw = window.sessionStorage.getItem(QUOTE_KEY);
      if (!raw) return null;
      var rec = JSON.parse(raw);
      return rec && typeof rec === 'object' ? rec : null;
    } catch (e) {
      return null;
    }
  }

  function saveRecord(rec) {
    try {
      window.sessionStorage.setItem(QUOTE_KEY, JSON.stringify(rec));
    } catch (e) {
      // storage blocked: the result page falls back to the sample request
    }
  }

  // ---------------------------------------------------------------- form page
  function initForm() {
    var fields = {
      name: { el: document.getElementById('f-name'), ok: function () { return validateName(this.el.value); } },
      number: { el: document.getElementById('f-number'), ok: function () { return validateNumber(this.el.value); } },
      suburb: { el: document.getElementById('f-suburb'), ok: function () { return validateSuburb(this.el.value); } },
      services: { el: form.querySelector('fieldset[data-field="services"]'), ok: function () { return validateServices(selectedServices()); } },
      job: { el: document.getElementById('f-job'), ok: function () { return validateJob(this.el.value); } }
    };
    var order = ['name', 'number', 'suburb', 'services', 'job'];
    var marked = {};
    var selected = [];
    var photos = [];
    var sending = false;
    var submitBtn = form.querySelector('[type="submit"]');
    var submitLabel = form.querySelector('.submit__label');
    var spinner = form.querySelector('.submit__spinner');

    function selectedServices() {
      return selected.slice();
    }

    function errorEl(key) {
      return form.querySelector('[data-error-for="' + key + '"]');
    }

    function showError(key) {
      var f = fields[key];
      var msg = errorEl(key);
      f.el.setAttribute('aria-invalid', 'true');
      f.el.setAttribute('aria-describedby', 'err-' + key);
      if (msg) msg.hidden = false;
    }

    function clearError(key) {
      var f = fields[key];
      var msg = errorEl(key);
      f.el.removeAttribute('aria-invalid');
      f.el.removeAttribute('aria-describedby');
      if (msg) msg.hidden = true;
    }

    function revalidate(key) {
      if (!marked[key]) return;
      if (fields[key].ok()) clearError(key);
      else showError(key);
    }

    // Chips are re-rendered when the business name changes, so the choice lives in `selected`.
    function applyChips() {
      var boxes = form.querySelectorAll('input[name="services"]');
      for (var i = 0; i < boxes.length; i++) {
        boxes[i].checked = selected.indexOf(boxes[i].value) !== -1;
      }
    }

    function readChips() {
      var boxes = form.querySelectorAll('input[name="services"]');
      var out = [];
      for (var i = 0; i < boxes.length; i++) {
        if (boxes[i].checked) out.push(boxes[i].value);
      }
      selected = out;
    }

    // The job box grows with its text up to 240px, then scrolls.
    function growJob() {
      var ta = fields.job.el;
      ta.style.height = 'auto';
      var extra = ta.offsetHeight - ta.clientHeight;
      var want = ta.scrollHeight + extra;
      ta.style.height = Math.min(want, 240) + 'px';
      ta.style.overflowY = want > 240 ? 'auto' : 'hidden';
    }

    function photoTotal() {
      return TF.state.route === 2 ? photos.length : 0;
    }

    function updateRoute() {
      var blocks = form.querySelectorAll('[data-route-block]');
      for (var i = 0; i < blocks.length; i++) {
        blocks[i].hidden = Number(blocks[i].getAttribute('data-route-block')) !== TF.state.route;
      }
      if (!sending) {
        submitLabel.textContent = text(TF.state.route === 2 ? 'quote.route2Submit' : 'quote.route1Submit');
      }
    }

    function restore() {
      var rec = readRecord();
      if (!rec) return;
      if (typeof rec.visitor === 'string') fields.name.el.value = rec.visitor;
      if (typeof rec.number === 'string') fields.number.el.value = rec.number;
      if (typeof rec.suburb === 'string') fields.suburb.el.value = rec.suburb;
      if (typeof rec.description === 'string') fields.job.el.value = rec.description;
      if (Array.isArray(rec.services)) {
        selected = rec.services.filter(function (s) { return typeof s === 'string'; });
        applyChips();
      }
    }

    function scrollToField(key) {
      var f = fields[key];
      var holder = f.el.closest('.field') || f.el;
      var gap = window.innerWidth >= 900 ? 80 : 16;
      var top = holder.getBoundingClientRect().top + window.pageYOffset - gap;
      window.scrollTo({ top: Math.max(0, top), behavior: 'instant' });
    }

    function focusField(key) {
      var f = fields[key];
      var target = f.el;
      if (key === 'services') target = f.el.querySelector('input[type="checkbox"]') || f.el;
      try {
        target.focus({ preventScroll: true });
      } catch (e) {
        target.focus();
      }
      scrollToField(key);
    }

    function startSending() {
      sending = true;
      var width = submitBtn.getBoundingClientRect().width;
      submitBtn.style.width = width + 'px';
      submitBtn.style.flex = 'none';
      submitBtn.setAttribute('aria-busy', 'true');
      submitLabel.textContent = text(TF.state.route === 2 ? 'quote.route2Sending' : 'quote.route1Sending');
      if (spinner) spinner.hidden = false;
      var rec = {
        visitor: fields.name.el.value,
        number: fields.number.el.value,
        suburb: fields.suburb.el.value,
        services: selectedServices(),
        description: fields.job.el.value,
        route: TF.state.route,
        photoCount: photoTotal()
      };
      window.setTimeout(function () {
        saveRecord(rec);
        window.location.href = rec.route === 2 ? 'sent.html?step=done' : 'sent.html?step=whatsapp';
      }, SEND_MS);
    }

    // Coming back with the browser's back button can show this page again as it was left.
    function stopSending() {
      sending = false;
      submitBtn.style.width = '';
      submitBtn.style.flex = '';
      submitBtn.removeAttribute('aria-busy');
      if (spinner) spinner.hidden = true;
      updateRoute();
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (sending) return;
      readChips();
      var firstBad = null;
      for (var i = 0; i < order.length; i++) {
        var key = order[i];
        if (fields[key].ok()) {
          clearError(key);
        } else {
          marked[key] = true;
          showError(key);
          if (!firstBad) firstBad = key;
        }
      }
      if (firstBad) {
        focusField(firstBad);
        return;
      }
      startSending();
    });

    function onField(e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var holder = t.closest('[data-field]');
      if (!holder) return;
      var key = holder.getAttribute('data-field');
      if (!fields[key]) return;
      if (key === 'services') readChips();
      if (key === 'job') growJob();
      revalidate(key);
    }

    form.addEventListener('input', onField);
    form.addEventListener('change', onField);
    form.addEventListener('focusout', function (e) {
      var t = e.target;
      if (!t || !t.closest || t.type === 'checkbox') return;
      var holder = t.closest('[data-field]');
      if (!holder) return;
      var key = holder.getAttribute('data-field');
      if (fields[key]) revalidate(key);
    });

    window.addEventListener('pageshow', function (e) {
      if (e.persisted && sending) stopSending();
    });

    TF.onChange(function () {
      applyChips();
      updateRoute();
    });

    // ---- Photo route 2: photos stay on this device as object URLs, nothing is uploaded ----
    var photoInput = document.getElementById('photos');
    var thumbs = form.querySelector('.thumbs');
    var hintEl = form.querySelector('.photo-hint');
    var photoErr = errorEl('photos');
    var photoErrText = photoErr ? photoErr.querySelector('.photo-error__text') : null;

    function showPhotoError(msg) {
      if (!photoErr || !photoErrText) return;
      photoErrText.textContent = msg;
      photoErr.hidden = false;
    }

    function clearPhotoError() {
      if (!photoErr || !photoErrText) return;
      photoErrText.textContent = '';
      photoErr.hidden = true;
    }

    function updateHint() {
      if (hintEl) hintEl.textContent = photoHint(photos.length, text('quote.route2Hint'), text('quote.route2HintFilled'));
    }

    function revokeAll() {
      for (var i = 0; i < photos.length; i++) window.URL.revokeObjectURL(photos[i].url);
    }

    function fallbackTile(thumb, name) {
      if (thumb.classList.contains('is-fallback')) return;
      thumb.classList.add('is-fallback');
      var img = thumb.querySelector('img');
      if (img) img.hidden = true;
      var tile = document.createElement('div');
      tile.className = 'thumb__tile';
      var icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('class', 'icon');
      icon.setAttribute('aria-hidden', 'true');
      icon.setAttribute('focusable', 'false');
      var use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
      use.setAttribute('href', '#i-camera');
      icon.appendChild(use);
      var label = document.createElement('span');
      label.className = 'thumb__name';
      label.textContent = name;
      tile.appendChild(icon);
      tile.appendChild(label);
      thumb.insertBefore(tile, thumb.firstChild);
    }

    function renderThumbs() {
      if (!thumbs) return;
      while (thumbs.firstChild) thumbs.removeChild(thumbs.firstChild);
      for (var i = 0; i < photos.length; i++) {
        var item = photos[i];
        var thumb = document.createElement('div');
        thumb.className = 'thumb';
        var img = document.createElement('img');
        img.className = 'thumb__img';
        img.setAttribute('width', '96');
        img.setAttribute('height', '96');
        img.setAttribute('alt', '');
        img.addEventListener('error', fallbackTile.bind(null, thumb, item.file.name));
        img.setAttribute('src', item.url);
        thumb.appendChild(img);
        var rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'thumb__remove';
        rm.setAttribute('data-photo-remove', String(i));
        rm.setAttribute('aria-label', TF.fill(text('quote.removePhoto'), { n: i + 1 }));
        var x = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        x.setAttribute('class', 'icon');
        x.setAttribute('aria-hidden', 'true');
        x.setAttribute('focusable', 'false');
        var xu = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        xu.setAttribute('href', '#i-close');
        x.appendChild(xu);
        rm.appendChild(x);
        thumb.appendChild(rm);
        thumbs.appendChild(thumb);
      }
      updateHint();
    }

    function addFiles(list) {
      var plan = planAdd(Array.prototype.slice.call(list), photos.length);
      for (var i = 0; i < plan.accepted.length; i++) {
        photos.push({ file: plan.accepted[i], url: window.URL.createObjectURL(plan.accepted[i]) });
      }
      renderThumbs();
      if (plan.tooMany) showPhotoError(text('errors.photosTooMany'));
      else if (plan.wrongType) showPhotoError(text('errors.photosType'));
      else clearPhotoError();
    }

    form.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target : null;
      if (!t) return;
      if (t.closest('[data-photo-add]') && photoInput) {
        photoInput.click();
        return;
      }
      var rm = t.closest('[data-photo-remove]');
      if (rm) {
        var at = Number(rm.getAttribute('data-photo-remove'));
        if (at >= 0 && at < photos.length) {
          window.URL.revokeObjectURL(photos[at].url);
          photos.splice(at, 1);
          renderThumbs();
          if (photos.length <= MAX_PHOTOS) clearPhotoError();
          var next = thumbs ? thumbs.querySelector('[data-photo-remove]') : null;
          if (next) next.focus();
          else if (photoInput) form.querySelector('[data-photo-add]').focus();
        }
      }
    });

    if (photoInput) {
      photoInput.addEventListener('change', function () {
        addFiles(photoInput.files || []);
        // Reset so the same file can be chosen again.
        photoInput.value = '';
      });
    }

    window.addEventListener('pagehide', revokeAll);
    // A page restored from the back/forward cache lost its object URLs on pagehide: make fresh ones.
    window.addEventListener('pageshow', function (e) {
      if (!e.persisted || !photos.length) return;
      for (var i = 0; i < photos.length; i++) photos[i].url = window.URL.createObjectURL(photos[i].file);
      renderThumbs();
    });

    TF.onChange(updateHint);

    restore();
    growJob();
    updateRoute();
    updateHint();
  }

  // -------------------------------------------------------------- result page
  function sampleRecord() {
    var s = SITE.sample || {};
    var route = TF.state.route;
    return {
      visitor: s.visitor,
      number: s.number,
      suburb: s.suburb,
      services: s.services,
      description: s.description,
      route: route,
      photoCount: route === 2 ? Number(s.photos) || 0 : 0
    };
  }

  function initResult() {
    var rec = readRecord() || sampleRecord();
    var route = Number(rec.route) === 2 ? 2 : 1;
    var wantStep = /[?&]step=whatsapp(&|#|$)/.test(window.location.search) && route === 1 ? 'whatsapp' : 'done';

    function render() {
      var values = valuesFrom(rec);
      for (var i = 0; i < steps.length; i++) {
        var step = steps[i];
        step.hidden = step.getAttribute('data-step') !== wantStep;
        TF.bind(step, values);
      }
      var bubble = document.querySelector('.bubble');
      var lines = SITE.chat && Array.isArray(SITE.chat.lines) ? SITE.chat.lines : [];
      if (bubble) {
        while (bubble.firstChild) bubble.removeChild(bubble.firstChild);
        for (var n = 0; n < lines.length; n++) {
          var line = document.createElement('div');
          line.className = 'bubble__line';
          line.textContent = TF.fill(lines[n], values);
          bubble.appendChild(line);
        }
      }
      var photoEl = document.querySelector('.sent__photos');
      if (photoEl) {
        var count = route === 2 ? Number(rec.photoCount) || 0 : 0;
        var msg = photoLine(count, text('sent.photosOne'), text('sent.photosMany'));
        photoEl.textContent = msg;
        photoEl.hidden = msg === '';
      }
    }

    render();
    TF.onChange(render);
  }

  if (form) initForm();
  else initResult();
})();
