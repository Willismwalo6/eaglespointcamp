/* Loads live events + uploaded gallery photos from Supabase (read-only, public data). */
(function () {
  'use strict';
  var c = window.EPC || {};
  if (!c.url || !c.anonKey || c.url.indexOf('YOUR-') > -1 || c.anonKey.indexOf('YOUR-') > -1) return;
  var HDR = { apikey: c.anonKey }; if (c.anonKey.indexOf('sb_') !== 0) HDR.Authorization = 'Bearer ' + c.anonKey;
  function get(q) { return fetch(c.url + '/rest/v1/' + q, { headers: HDR, cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); }
  function pub(b, p) { return c.url + '/storage/v1/object/public/' + b + '/' + encodeURIComponent(p); }
  function el(t, cls, txt) { var e = document.createElement(t); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function fmt(iso) { return new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }); }
  function fmtDay(iso) { return new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', year: 'numeric' }); }

  /* ----- events ----- */
  var sec = document.getElementById('events');
  if (sec) {
    var upBox = document.getElementById('events-upcoming'), pastBox = document.getElementById('events-past'), pastWrap = document.getElementById('events-past-wrap');
    var now = encodeURIComponent(new Date().toISOString());
    sec.hidden = false;
    Promise.all([
      get('events?select=*&ends_at=gte.' + now + '&order=starts_at.asc'),
      get('events?select=*&ends_at=lt.' + now + '&order=ends_at.desc&limit=24')
    ]).then(function (r) {
      upBox.textContent = '';
      if (!r[0].length) upBox.appendChild(el('p', 'ev-empty', 'No upcoming events right now. Please check back soon.'));
      r[0].forEach(function (e) { upBox.appendChild(card(e, false)); });
      if (r[1].length) { pastWrap.hidden = false; r[1].forEach(function (e) { pastBox.appendChild(card(e, true)); }); }
    }).catch(function () { upBox.textContent = ''; upBox.appendChild(el('p', 'ev-empty', 'Events are unavailable at the moment. Please check back soon.')); });
  }
  function row(dl, k, v) { if (!v) return; dl.appendChild(el('dt', null, k)); dl.appendChild(el('dd', null, v)); }
  function card(e, past) {
    var a = el('article', 'ev-card' + (past ? ' is-past' : ''));
    if (e.poster_path) {
      var b = el('button', 'ev-poster'); b.type = 'button'; b.setAttribute('data-lb', 'events'); b.setAttribute('data-full', pub('event-posters', e.poster_path));
      b.setAttribute('data-cap', e.title); b.setAttribute('data-alt', e.title + ' poster'); b.setAttribute('aria-label', 'Enlarge poster: ' + e.title);
      var im = el('img'); im.src = pub('event-posters', e.poster_path); im.alt = e.title + ' poster'; im.loading = 'lazy'; im.decoding = 'async'; b.appendChild(im); a.appendChild(b);
    }
    var body = el('div', 'ev-body');
    body.appendChild(el('p', 'ev-when', past ? 'Past event · ' + fmtDay(e.starts_at) : fmt(e.starts_at)));
    body.appendChild(el('h3', null, e.title));
    if (!past && new Date(e.ends_at) > new Date(e.starts_at)) body.appendChild(el('p', 'ev-until', 'Ends ' + fmt(e.ends_at)));
    if (e.description) body.appendChild(el('p', 'ev-desc', e.description));
    var dl = el('dl', 'ev-facts'); row(dl, 'Prizes', e.prizes); row(dl, 'Giveaways', e.giveaways); row(dl, 'Tickets', e.ticket_info);
    if (dl.children.length) body.appendChild(dl);
    if (!past) {
      var w = el('a', 'btn btn--dark', 'Ask about tickets'); w.target = '_blank'; w.rel = 'noopener';
      w.href = 'https://wa.me/254736535553?text=' + encodeURIComponent('Hello Eagles Point Camp, I would like details about "' + e.title + '".'); body.appendChild(w);
    }
    a.appendChild(body); return a;
  }

  /* ----- gallery: uploaded photos appear first in the grid ----- */
  var grid = document.querySelector('#gallery .grid') || document.querySelector('.grid');
  if (grid) {
    get('gallery_images?select=*&order=created_at.desc&limit=200').then(function (rows) {
      var f = document.createDocumentFragment();
      rows.forEach(function (g) {
        var b = el('button', 'g'); b.type = 'button'; var cap = g.caption || '';
        b.setAttribute('data-cat', g.category); b.setAttribute('data-lb', 'gallery'); b.setAttribute('data-full', pub('gallery', g.path));
        b.setAttribute('data-cap', cap); b.setAttribute('data-alt', cap || 'Photograph of Eagles Point Camp'); b.setAttribute('aria-label', 'Enlarge: ' + (cap || 'photograph'));
        var im = el('img'); im.src = pub('gallery', g.thumb_path); im.srcset = pub('gallery', g.thumb_path) + ' 800w, ' + pub('gallery', g.path) + ' ' + (g.width || 1920) + 'w';
        im.sizes = '(max-width: 760px) 50vw, 25vw'; im.alt = cap || 'Photograph of Eagles Point Camp'; im.loading = 'lazy'; im.decoding = 'async';
        if (g.width) im.width = g.width; if (g.height) im.height = g.height; b.appendChild(im); f.appendChild(b);
      });
      grid.insertBefore(f, grid.firstChild);
    }).catch(function () { /* static gallery stays as is */ });
  }
})();
