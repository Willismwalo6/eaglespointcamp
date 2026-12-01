(function () {
  'use strict';
  var cfg = window.EPC || {};
  var app = document.getElementById('app');
  var EAT = 3 * 3600 * 1000; // Kenya time (UTC+3, no daylight saving)
  var CATS = [['accommodation', 'Accommodation'], ['grounds', 'Grounds'], ['landscapes', 'Landscapes'], ['dining', 'Dining'], ['experiences', 'Experiences']];
  var OK_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  var sb, loginNote = '';

  /* ---------- tiny helpers ---------- */
  function h(tag, a, kids) {
    var e = document.createElement(tag); a = a || {};
    Object.keys(a).forEach(function (k) {
      var v = a[k];
      if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else if (v === true) e.setAttribute(k, '');
      else if (v !== false && v != null) e.setAttribute(k, v);
    });
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function toast(msg, bad) {
    var t = document.getElementById('toast'); if (t) t.remove();
    t = h('div', { id: 'toast', role: 'status', text: msg, class: bad ? 'bad' : '' }); document.body.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.remove(); }, 4500);
  }
  function uid() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
  function toInput(iso) { return new Date(new Date(iso).getTime() + EAT).toISOString().slice(0, 16); }
  function fromInput(v) { return new Date(v + ':00+03:00').toISOString(); }
  function fmt(iso) { return new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }); }
  function errText(e) {
    if (!e) return 'Unknown error';
    if (typeof e === 'string') return e;
    var p = [e.message, e.details, e.hint, e.code ? '(code ' + e.code + ')' : '', e.status ? '(status ' + e.status + ')' : ''].filter(Boolean).join(' ');
    if (p) return p;
    try { return JSON.stringify(e); } catch (x) { return String(e); }
  }
  function nul(v) { v = (v || '').trim(); return v ? v : null; }
  function posterUrl(p) { return sb.storage.from('event-posters').getPublicUrl(p).data.publicUrl; }
  function galUrl(p) { return sb.storage.from('gallery').getPublicUrl(p).data.publicUrl; }

  /* ---------- image processing (runs in the browser before upload) ---------- */
  function readImage(file) {
    return new Promise(function (res, rej) {
      var u = URL.createObjectURL(file), i = new Image();
      i.onload = function () { URL.revokeObjectURL(u); res(i); };
      i.onerror = function () { URL.revokeObjectURL(u); rej(new Error('Could not read "' + file.name + '". Use a JPG, PNG or WebP photo.')); };
      i.src = u;
    });
  }
  function resize(img, max, q) {
    var s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    var w = Math.max(1, Math.round(img.naturalWidth * s)), hh = Math.max(1, Math.round(img.naturalHeight * s));
    var c = document.createElement('canvas'); c.width = w; c.height = hh;
    var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, hh); x.drawImage(img, 0, 0, w, hh);
    return new Promise(function (res, rej) { c.toBlob(function (b) { b ? res({ blob: b, w: w, h: hh }) : rej(new Error('Image conversion failed')); }, 'image/jpeg', q); });
  }
  function checkFile(f) {
    if (OK_TYPES.indexOf(f.type) < 0) throw new Error('"' + f.name + '" is not a JPG, PNG or WebP image.');
    if (f.size > 30 * 1024 * 1024) throw new Error('"' + f.name + '" is too large (max 30 MB).');
  }
  async function put(bucket, name, blob) {
    var r = await sb.storage.from(bucket).upload(name, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
    if (r.error) throw r.error;
  }

  /* ---------- boot + auth ---------- */
  function configured() { return cfg.url && cfg.anonKey && cfg.url.indexOf('YOUR-') < 0 && cfg.anonKey.indexOf('YOUR-') < 0; }
  function boot() {
    clear(app);
    if (!window.supabase) { app.appendChild(h('div', { class: 'notice', text: 'The admin tools could not load. Check your internet connection and refresh.' })); return; }
    if (!configured()) { app.appendChild(h('div', { class: 'notice' }, [h('h1', { text: 'Not connected yet' }), h('p', { text: 'Add your Supabase URL and anon key to js/supabase-config.js, then upload that file to GitHub.' })])); return; }
    sb = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
    sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_OUT') showLogin(); });
    sb.auth.getSession().then(function (r) { r.data && r.data.session ? enter() : showLogin(); });
  }
  async function enter() {
    var r = await sb.rpc('is_admin');
    if (r.error || r.data !== true) { loginNote = 'This account does not have admin access.'; await sb.auth.signOut(); showLogin(); return; }
    var u = await sb.auth.getUser();
    showDash(u.data && u.data.user ? u.data.user.email : '');
  }
  function showLogin() {
    clear(app);
    var email = h('input', { type: 'email', id: 'em', autocomplete: 'username', required: true });
    var pw = h('input', { type: 'password', id: 'pw', autocomplete: 'current-password', required: true });
    var err = h('p', { class: 'err', role: 'alert', text: loginNote }); loginNote = '';
    var btn = h('button', { class: 'btn', type: 'submit', text: 'Sign in' });
    var form = h('form', { novalidate: true, onsubmit: async function (e) {
      e.preventDefault(); err.textContent = '';
      if (!email.value.trim() || !pw.value) { err.textContent = 'Enter your email and password.'; return; }
      btn.disabled = true; btn.textContent = 'Signing in…';
      var r = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pw.value });
      if (r.error) { err.textContent = 'Incorrect email or password.'; btn.disabled = false; btn.textContent = 'Sign in'; pw.value = ''; return; }
      enter();
    } }, [h('label', { for: 'em', text: 'Email' }), email, h('label', { for: 'pw', text: 'Password' }), pw, err, h('div', { class: 'actions' }, [btn])]);
    app.appendChild(h('div', { class: 'login' }, [h('div', { class: 'card' }, [h('img', { src: 'images/logo.jpg', alt: '', width: 54, height: 54 }), h('h1', { text: 'Owner login' }), h('p', { text: 'Eagles Point Camp admin' }), form])]));
    email.focus();
  }

  /* ---------- dashboard shell ---------- */
  var view, tabs, TAB = 'overview';
  function showDash(email) {
    clear(app);
    var out = h('button', { class: 'btn sm', type: 'button', text: 'Log out', onclick: async function () { await sb.auth.signOut(); showLogin(); } });
    app.appendChild(h('div', { class: 'top' }, [
      h('div', { class: 'who' }, [h('img', { src: 'images/logo.jpg', alt: '', width: 54, height: 54 }), h('div', {}, [h('b', { text: 'Eagles Point Camp' }), h('small', { text: 'Admin dashboard' })])]),
      h('div', { class: 'right' }, [h('span', { text: email }), out])]));
    tabs = h('nav', { class: 'tabs', 'aria-label': 'Sections' });
    [['overview', 'Overview'], ['events', 'Events'], ['gallery', 'Gallery']].forEach(function (t) {
      tabs.appendChild(h('button', { type: 'button', 'data-t': t[0], text: t[1], onclick: function () { go(t[0]); } }));
    });
    view = h('main'); app.appendChild(tabs); app.appendChild(view); go(TAB);
  }
  function go(t) {
    TAB = t;
    Array.prototype.forEach.call(tabs.children, function (b) { b.setAttribute('aria-current', String(b.getAttribute('data-t') === t)); });
    clear(view); view.appendChild(h('p', { class: 'empty', text: 'Loading…' }));
    var f = { overview: renderOverview, events: renderEvents, gallery: renderGallery }[t];
    f().catch(function (e) { clear(view); view.appendChild(h('p', { class: 'err', text: 'Something went wrong: ' + errText(e) })); });
  }
  function evStatus(e) {
    var n = Date.now(), s = new Date(e.starts_at).getTime(), en = new Date(e.ends_at).getTime();
    return en < n ? ['past', 'Past'] : (s <= n ? ['now', 'Happening now'] : ['up', 'Upcoming']);
  }

  /* ---------- overview ---------- */
  async function renderOverview() {
    var now = new Date().toISOString();
    var rs = await Promise.all([
      sb.from('events').select('id', { count: 'exact', head: true }).gte('ends_at', now),
      sb.from('events').select('id', { count: 'exact', head: true }).lt('ends_at', now),
      sb.from('gallery_images').select('id', { count: 'exact', head: true }),
      sb.from('events').select('*').gte('ends_at', now).order('starts_at', { ascending: true }).limit(5)]);
    rs.forEach(function (r) { if (r.error) throw r.error; });
    clear(view);
    view.appendChild(h('div', { class: 'stats' }, [
      h('div', { class: 'stat' }, [h('b', { text: String(rs[0].count || 0) }), h('span', { text: 'Upcoming events' })]),
      h('div', { class: 'stat' }, [h('b', { text: String(rs[1].count || 0) }), h('span', { text: 'Past events (archive)' })]),
      h('div', { class: 'stat' }, [h('b', { text: String(rs[2].count || 0) }), h('span', { text: 'Uploaded gallery images' })])]));
    var p = h('div', { class: 'panel' }, [h('h3', { text: 'Next events' })]);
    if (!rs[3].data.length) p.appendChild(h('p', { class: 'empty', text: 'No upcoming events. Go to Events to add one.' }));
    rs[3].data.forEach(function (e) { p.appendChild(h('div', { class: 'row' }, [h('div', { class: 'info' }, [h('b', { text: e.title }), h('small', { text: fmt(e.starts_at) })])])); });
    view.appendChild(p);
  }

  /* ---------- events ---------- */
  async function renderEvents() {
    var r = await sb.from('events').select('*').order('starts_at', { ascending: false });
    if (r.error) throw r.error;
    var now = Date.now(), up = [], past = [];
    r.data.forEach(function (e) { (new Date(e.ends_at).getTime() >= now ? up : past).push(e); });
    up.sort(function (a, b) { return new Date(a.starts_at) - new Date(b.starts_at); });
    clear(view);
    view.appendChild(h('div', { class: 'bar' }, [h('h2', { text: 'Events' }), h('button', { class: 'btn', type: 'button', text: '+ New event', onclick: function () { eventForm(null); } })]));
    [['Upcoming events', up, 'No upcoming events yet.'], ['Past events (archive)', past, 'No past events yet. Events move here automatically after they end.']].forEach(function (g) {
      var p = h('div', { class: 'panel' }, [h('h3', { text: g[0] })]);
      if (!g[1].length) p.appendChild(h('p', { class: 'empty', text: g[2] }));
      g[1].forEach(function (e) { p.appendChild(eventRow(e)); });
      view.appendChild(p);
    });
  }
  function eventRow(e) {
    var st = evStatus(e);
    var th = e.poster_path ? h('img', { class: 'thumb', src: posterUrl(e.poster_path), alt: '', loading: 'lazy' }) : h('div', { class: 'thumb' });
    return h('div', { class: 'row' }, [th,
      h('div', { class: 'info' }, [h('b', {}, [e.title, h('span', { class: 'badge ' + st[0], text: st[1] })]), h('small', { text: fmt(e.starts_at) + '  to  ' + fmt(e.ends_at) })]),
      h('div', { class: 'acts' }, [
        h('button', { class: 'btn ghost sm', type: 'button', text: 'Edit', onclick: function () { eventForm(e); } }),
        h('button', { class: 'btn danger sm', type: 'button', text: 'Delete', onclick: async function () {
          if (!confirm('Delete "' + e.title + '"? This cannot be undone.')) return;
          var d = await sb.from('events').delete().eq('id', e.id).select('id');
          if (d.error || !d.data || !d.data.length) { toast('Could not delete the event.', true); return; }
          if (e.poster_path) await sb.storage.from('event-posters').remove([e.poster_path]);
          toast('Event deleted'); renderEvents();
        } })])]);
  }
  function eventForm(ev) {
    clear(view);
    var st = { file: null };
    var title = h('input', { type: 'text', id: 'f-t', maxlength: 150, required: true, value: ev ? ev.title : '' });
    var desc = h('textarea', { id: 'f-d', rows: 5, maxlength: 4000 }); desc.value = ev && ev.description ? ev.description : '';
    var start = h('input', { type: 'datetime-local', id: 'f-s', required: true, value: ev ? toInput(ev.starts_at) : '' });
    var end = h('input', { type: 'datetime-local', id: 'f-e', required: true, value: ev ? toInput(ev.ends_at) : '' });
    start.addEventListener('change', function () {
      if (!start.value) return;
      if (!end.value || end.value < start.value) end.value = new Date(new Date(start.value + ':00Z').getTime() + 4 * 3600 * 1000).toISOString().slice(0, 16);
    });
    var prizes = h('textarea', { id: 'f-p', rows: 2, maxlength: 1000 }); prizes.value = ev && ev.prizes ? ev.prizes : '';
    var gives = h('textarea', { id: 'f-g', rows: 2, maxlength: 1000 }); gives.value = ev && ev.giveaways ? ev.giveaways : '';
    var tick = h('textarea', { id: 'f-k', rows: 3, maxlength: 1000, placeholder: 'e.g. KSh 500 at the gate, KSh 400 in advance. Call or WhatsApp to book.' }); tick.value = ev && ev.ticket_info ? ev.ticket_info : '';
    var prev = h('img', { class: 'poster-prev', alt: 'Poster preview', hidden: !(ev && ev.poster_path) });
    if (ev && ev.poster_path) prev.src = posterUrl(ev.poster_path);
    var file = h('input', { type: 'file', id: 'f-f', accept: 'image/jpeg,image/png,image/webp', onchange: function () {
      var f = file.files[0]; if (!f) return;
      try { checkFile(f); } catch (e) { toast(e.message, true); file.value = ''; return; }
      st.file = f; prev.src = URL.createObjectURL(f); prev.hidden = false; if (rm) rm.checked = false;
    } });
    var rm = ev && ev.poster_path ? h('input', { type: 'checkbox', id: 'f-r' }) : null;
    var err = h('p', { class: 'err', role: 'alert' });
    var save = h('button', { class: 'btn', type: 'submit', text: ev ? 'Save changes' : 'Create event' });
    var form = h('form', { class: 'form', novalidate: true, onsubmit: async function (e) {
      e.preventDefault(); err.textContent = '';
      if (!title.value.trim()) { err.textContent = 'Please enter the event name.'; title.focus(); return; }
      if (!start.value || !end.value) { err.textContent = 'Please set the start and end date and time.'; return; }
      if (end.value < start.value) { err.textContent = 'The end must be after the start.'; return; }
      save.disabled = true; save.textContent = 'Saving…';
      var newPath = null, oldPath = ev ? ev.poster_path : null;
      try {
        if (st.file) { var img = await readImage(st.file); var big = await resize(img, 1600, 0.85); newPath = uid() + '.jpg'; await put('event-posters', newPath, big.blob); }
        var row = { title: title.value.trim(), description: nul(desc.value), starts_at: fromInput(start.value), ends_at: fromInput(end.value), prizes: nul(prizes.value), giveaways: nul(gives.value), ticket_info: nul(tick.value) };
        if (newPath) row.poster_path = newPath; else if (rm && rm.checked) row.poster_path = null;
        var r = ev ? await sb.from('events').update(row).eq('id', ev.id).select('id') : await sb.from('events').insert(row).select('id');
        if (r.error) throw r.error;
        if (!r.data || !r.data.length) throw new Error('Not allowed. Make sure you are logged in as the admin.');
        if (oldPath && (newPath || (rm && rm.checked))) await sb.storage.from('event-posters').remove([oldPath]);
        toast(ev ? 'Event updated' : 'Event created'); renderEvents();
      } catch (x) {
        if (newPath) sb.storage.from('event-posters').remove([newPath]);
        err.textContent = 'Could not save: ' + errText(x); save.disabled = false; save.textContent = ev ? 'Save changes' : 'Create event';
      }
    } }, [
      h('label', { for: 'f-t', text: 'Event name' }), title,
      h('label', { for: 'f-d', text: 'Description' }), desc,
      h('label', { for: 'f-f', text: 'Poster' }), prev, file, h('p', { class: 'hint', text: 'JPG, PNG or WebP. It is resized automatically.' }),
      rm ? h('label', { class: 'chk', for: 'f-r' }, [rm, 'Remove the current poster']) : null,
      h('div', { class: 'two' }, [h('div', {}, [h('label', { for: 'f-s', text: 'Starts (date and time)' }), start]), h('div', {}, [h('label', { for: 'f-e', text: 'Ends (date and time)' }), end])]),
      h('p', { class: 'hint', text: 'Times are Kenya time. After the end time, the event moves to Past events by itself.' }),
      h('label', { for: 'f-p', text: 'Prizes' }), prizes,
      h('label', { for: 'f-g', text: 'Giveaways' }), gives,
      h('label', { for: 'f-k', text: 'Ticket information' }), tick,
      err, h('div', { class: 'actions' }, [save, h('button', { class: 'btn ghost', type: 'button', text: 'Cancel', onclick: renderEvents })])]);
    view.appendChild(h('div', { class: 'bar' }, [h('h2', { text: ev ? 'Edit event' : 'New event' })]));
    view.appendChild(h('div', { class: 'panel' }, [form]));
    title.focus();
  }

  /* ---------- gallery ---------- */
  async function renderGallery() {
    var r = await sb.from('gallery_images').select('*').order('created_at', { ascending: false });
    if (r.error) throw r.error;
    clear(view);
    var files = h('input', { type: 'file', id: 'g-f', accept: 'image/jpeg,image/png,image/webp', multiple: true });
    var cat = h('select', { id: 'g-c' }, CATS.map(function (c) { return h('option', { value: c[0], text: c[1] }); }));
    var cap = h('input', { type: 'text', id: 'g-p', maxlength: 200 });
    var prog = h('div', { class: 'prog', 'aria-live': 'polite' });
    var up = h('button', { class: 'btn', type: 'button', text: 'Upload photos', onclick: async function () {
      var list = Array.prototype.slice.call(files.files);
      if (!list.length) { toast('Choose one or more photos first.', true); return; }
      up.disabled = true; clear(prog); var done = 0;
      for (var i = 0; i < list.length; i++) {
        var line = h('div', { text: 'Uploading ' + list[i].name + '…' }); prog.appendChild(line);
        var p1 = null, p2 = null;
        try {
          checkFile(list[i]);
          var img = await readImage(list[i]);
          var big = await resize(img, 1920, 0.85), sm = await resize(img, 800, 0.8);
          var id = uid(); p1 = id + '.jpg'; p2 = id + '-800.jpg';
          await put('gallery', p1, big.blob); await put('gallery', p2, sm.blob);
          var ins = await sb.from('gallery_images').insert({ path: p1, thumb_path: p2, caption: nul(cap.value), category: cat.value, width: big.w, height: big.h }).select('id');
          if (ins.error) throw ins.error;
          if (!ins.data || !ins.data.length) throw new Error('Not allowed');
          line.textContent = '✓ ' + list[i].name; done++;
        } catch (x) {
          if (p1) sb.storage.from('gallery').remove([p1, p2]);
          line.textContent = '✗ ' + list[i].name + ': ' + errText(x);
        }
      }
      up.disabled = false;
      if (done) { toast(done + ' photo' + (done > 1 ? 's' : '') + ' uploaded. They are live on the website.'); setTimeout(renderGallery, 1200); }
    } });
    view.appendChild(h('div', { class: 'bar' }, [h('h2', { text: 'Gallery' })]));
    view.appendChild(h('div', { class: 'panel' }, [h('h3', { text: 'Add photos' }),
      h('label', { for: 'g-f', text: 'Choose photos from your device' }), files,
      h('div', { class: 'two' }, [h('div', {}, [h('label', { for: 'g-c', text: 'Section' }), cat]), h('div', {}, [h('label', { for: 'g-p', text: 'Caption (optional)' }), cap])]),
      h('div', { class: 'actions' }, [up]), prog]));
    var panel = h('div', { class: 'panel' }, [h('h3', { text: 'Uploaded photos (' + r.data.length + ')' })]);
    if (!r.data.length) panel.appendChild(h('p', { class: 'empty', text: 'No uploaded photos yet. Photos you add here appear in the website gallery.' }));
    var grid = h('div', { class: 'gal' });
    r.data.forEach(function (g) {
      var label = (CATS.filter(function (c) { return c[0] === g.category; })[0] || ['', g.category])[1];
      grid.appendChild(h('figure', {}, [h('img', { src: galUrl(g.thumb_path), alt: g.caption || 'Gallery photo', loading: 'lazy' }),
        h('figcaption', {}, [g.caption || 'No caption', h('small', { text: label })]),
        h('button', { class: 'btn danger sm', type: 'button', text: 'Delete', onclick: async function () {
          if (!confirm('Delete this photo from the website?')) return;
          var d = await sb.from('gallery_images').delete().eq('id', g.id).select('id');
          if (d.error || !d.data || !d.data.length) { toast('Could not delete the photo.', true); return; }
          await sb.storage.from('gallery').remove([g.path, g.thumb_path]);
          toast('Photo deleted'); renderGallery();
        } })]));
    });
    panel.appendChild(grid); view.appendChild(panel);
  }

  boot();
})();
