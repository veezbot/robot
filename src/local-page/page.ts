// VeezBot - veezbot.com
// The local page, one self-contained document: a TS string so tsc (dev) and esbuild (release) both carry it, no asset copy.
// Every action posts to /api/ops/<op>; text from the robot goes in through textContent only.
export const LOCAL_PAGE_HTML = /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>VeezBot robot</title>
<style>
  :root { color-scheme: light dark; --fg: #1d1d1f; --muted: #6e6e73; --bg: #f5f5f7; --card: #fff; --line: #d2d2d7; --accent: #0a66ff; --ok: #1a7f37; --bad: #c62828; }
  @media (prefers-color-scheme: dark) { :root { --fg: #f5f5f7; --muted: #a1a1a6; --bg: #111; --card: #1c1c1e; --line: #3a3a3c; --accent: #4c8dff; --ok: #3fb950; --bad: #ff6b6b; } }
  * { box-sizing: border-box; }
  body { margin: 0; font: 15px/1.45 system-ui, sans-serif; background: var(--bg); color: var(--fg); }
  main { max-width: 560px; margin: 0 auto; padding: 20px 16px 40px; }
  h1 { font-size: 20px; margin: 0 0 4px; } h2 { font-size: 15px; margin: 0 0 12px; }
  .sub { color: var(--muted); margin: 0 0 18px; }
  section { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 16px; margin-bottom: 14px; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 6px 14px; margin: 0; }
  dt { color: var(--muted); } dd { margin: 0; overflow-wrap: anywhere; }
  .ok { color: var(--ok); } .bad { color: var(--bad); } .muted { color: var(--muted); }
  .code { font: 600 32px/1 ui-monospace, monospace; letter-spacing: 3px; margin: 6px 0 12px; }
  .qr { width: 180px; height: 180px; background: #fff; border-radius: 8px; padding: 6px; } .qr svg { width: 100%; height: 100%; }
  label { display: block; margin: 10px 0 4px; color: var(--muted); font-size: 13px; }
  input { width: 100%; padding: 9px 10px; border: 1px solid var(--line); border-radius: 8px; background: transparent; color: inherit; font: inherit; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
  button, .button { padding: 9px 14px; border-radius: 8px; border: 1px solid var(--line); background: transparent; color: inherit; font: inherit; cursor: pointer; text-decoration: none; display: inline-block; }
  .primary { background: var(--accent); border-color: var(--accent); color: #fff; }
  button:disabled { opacity: .5; cursor: default; }
  .tabs { display: flex; gap: 6px; margin-bottom: 4px; } .tabs button[aria-pressed="true"] { border-color: var(--accent); color: var(--accent); }
  ul { list-style: none; padding: 0; margin: 8px 0 0; } li button { width: 100%; text-align: left; margin-top: 6px; }
  .msg { margin-top: 10px; white-space: pre-wrap; } [hidden] { display: none !important; }
  .danger { border-color: var(--bad); color: var(--bad); } .banner { border-color: var(--accent); }
  pre { max-height: 360px; overflow: auto; font: 12px/1.4 ui-monospace, monospace; background: var(--bg); padding: 10px; border-radius: 8px; white-space: pre-wrap; }
</style>
</head>
<body>
<main>
  <h1 id="title">VeezBot robot</h1>
  <p class="sub" id="subtitle">Loading…</p>

  <section id="replaced" hidden>
    <h2 class="bad">Disconnected: identity used elsewhere</h2>
    <p class="muted">Another device or process connected with this robot's identity (a copied SD card, a second install) and took its place. Stop the other one, then restart this robot.</p>
  </section>

  <section id="jumper-left" hidden>
    <p class="bad">The maintenance jumper is in place (GPIO 26, header pins 37 and 39): remove it, or it opens a maintenance window at every start.</p>
  </section>

  <section id="maintenance" class="banner" hidden>
    <h2>Maintenance</h2>
    <p class="muted" id="maintenance-why"></p>
    <div class="row" id="maintenance-take-row" hidden><button type="button" class="primary" id="maintenance-take">Take control</button></div>
    <div class="row" id="maintenance-actions">
      <button type="button" id="identity-reset">New identity (pair again)</button>
      <button type="button" class="danger" id="factory-reset">Factory reset</button>
      <button type="button" id="show-logs">Show logs</button>
      <button type="button" id="leave">Leave maintenance</button>
    </div>
    <pre id="logs" hidden></pre>
    <div class="msg" id="maintenance-msg"></div>
  </section>

  <section id="locked" hidden>
    <h2>Read-only</h2>
    <p class="muted" id="locked-why"></p>
    <form id="unlock-form" hidden>
      <label for="unlock-pin">PIN</label>
      <input id="unlock-pin" inputmode="numeric" autocomplete="off" maxlength="6" pattern="[0-9]{6}">
      <div class="row"><button type="submit" class="primary">Unlock</button></div>
    </form>
    <div class="msg" id="unlock-msg"></div>
  </section>

  <section id="unlocked" hidden>
    <p class="ok">Unlocked with the PIN on this browser, for 30 minutes.</p>
    <div class="row"><button type="button" id="lock">Lock</button></div>
  </section>

  <section id="pairing" hidden>
    <h2>Add this robot to your account</h2>
    <div class="code" id="code"></div>
    <div class="qr" id="qr"></div>
    <div class="row"><a class="button primary" id="pair-link" target="_blank" rel="noopener">Open on veezbot</a></div>
    <p class="muted" id="code-expiry"></p>
  </section>

  <section id="wifi" hidden>
    <h2>Wi-Fi</h2>
    <p class="muted" id="wifi-intro"></p>
    <div class="row"><button type="button" id="wifi-scan">Show networks</button></div>
    <ul id="wifi-found"></ul>
    <label for="wifi-ssid">Network</label>
    <input id="wifi-ssid" autocomplete="off">
    <label for="wifi-password">Password (empty for an open network)</label>
    <input id="wifi-password" type="password" autocomplete="new-password">
    <div class="row"><button type="button" class="primary" id="wifi-add">Connect</button></div>
    <div class="msg" id="wifi-msg"></div>
  </section>

  <section>
    <h2>Status</h2>
    <dl id="status"></dl>
  </section>

  <section id="pin" hidden>
    <h2>Page PIN</h2>
    <p class="muted" id="pin-intro"></p>
    <label for="pin-new">New PIN (6 digits)</label>
    <input id="pin-new" inputmode="numeric" autocomplete="off" maxlength="6" pattern="[0-9]{6}">
    <div class="row">
      <button type="button" class="primary" id="pin-save">Save PIN</button>
      <button type="button" id="pin-remove" hidden>Remove PIN</button>
    </div>
    <div class="msg" id="pin-msg"></div>
  </section>

  <section id="robots" hidden>
    <h2>Other robots on this network</h2>
    <p class="muted">veezbot.local leads to any one of them: open the one you want.</p>
    <ul id="robots-list"></ul>
  </section>

  <section id="camera" hidden>
    <h2>Camera</h2>
    <p class="muted">The camera's address and account stay on this robot, never sent to veezbot.com.</p>
    <div class="tabs">
      <button type="button" data-mode="onvif" aria-pressed="true">ONVIF (video + pan / tilt)</button>
      <button type="button" data-mode="rtsp" aria-pressed="false">RTSP (video only)</button>
    </div>
    <div id="onvif-fields">
      <div class="row"><button type="button" id="discover">Find cameras on this network</button></div>
      <ul id="found"></ul>
      <label for="onvif-address">Address (http://host:port)</label>
      <input id="onvif-address" placeholder="http://192.168.1.10:2020" autocomplete="off">
      <label for="onvif-user">Camera account</label>
      <input id="onvif-user" autocomplete="off">
      <label for="onvif-password">Password</label>
      <input id="onvif-password" type="password" autocomplete="new-password">
    </div>
    <div id="rtsp-fields" hidden>
      <label for="rtsp-url">Stream (rtsp://user:password@host:554/path)</label>
      <input id="rtsp-url" type="password" autocomplete="off" placeholder="rtsp://user:password@192.168.1.10:554/stream">
    </div>
    <div class="row">
      <button type="button" id="probe">Test</button>
      <button type="button" class="primary" id="save" disabled>Save and restart</button>
    </div>
    <div class="msg" id="camera-msg"></div>
  </section>
</main>
<script>
(() => {
  const $ = (id) => document.getElementById(id);
  let mode = 'onvif';
  let tested = null;

  async function call(op, input) {
    const res = await fetch('/api/ops/' + op, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input || {}) });
    const body = await res.json();
    if (body.error) throw new Error(body.error.message + (body.error.hint ? ' (' + body.error.hint + ')' : ''));
    return body;
  }

  function link(dl, label, text, href) {
    const dt = document.createElement('dt'); dt.textContent = label;
    const dd = document.createElement('dd'); const a = document.createElement('a');
    a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.textContent = text;
    dd.append(a); dl.append(dt, dd);
  }

  function row(dl, label, value, cls) {
    const dt = document.createElement('dt'); dt.textContent = label;
    const dd = document.createElement('dd'); dd.textContent = value; if (cls) dd.className = cls;
    dl.append(dt, dd);
  }

  async function refresh() {
    let state;
    try { state = await (await fetch('/api/state')).json(); } catch { $('subtitle').textContent = 'Not reachable, retrying…'; return; }
    const s = state.status;
    $('title').textContent = s.identity ? s.identity.fingerprint : 'VeezBot robot';
    $('subtitle').textContent = state.host + ' · version ' + s.version;
    $('replaced').hidden = !state.replaced;
    $('locked').hidden = !state.locked || state.paired === null;
    $('locked-why').textContent = state.pin.set
      ? 'This robot is paired with an account: type its PIN to change its settings here, or change them from veezbot.com.'
      : 'This robot is paired with an account: change its settings from veezbot.com, where its owner can also set a PIN to unlock this page.';
    $('unlock-form').hidden = !state.pin.set;
    $('unlocked').hidden = !state.pin.unlocked;
    $('pin').hidden = !state.ops.includes('robot.pin.set');
    $('pin-intro').textContent = (state.pin.set ? 'A PIN is set. ' : 'No PIN yet. ')
      + 'Once the robot is paired, the PIN unlocks this page (also through its hotspot, without internet). Forgotten: the maintenance mode.';
    $('pin-remove').hidden = !state.pin.set;
    const m = state.maintenance;
    $('jumper-left').hidden = !m.jumperInPlace;
    $('maintenance').hidden = !m.active;
    if (m.active) {
      $('maintenance-why').textContent = (MAINTENANCE_WHY[m.trigger] || '') + ' ' + (m.mine
        ? 'This device is in control: nobody else can use maintenance until you leave it (or 30 minutes without using this page).'
        : m.taken ? 'Another device took control.'
        : 'The first device to take control gets every action; the window closes at ' + new Date(m.windowUntil).toLocaleTimeString() + '.');
      $('maintenance-take-row').hidden = m.mine || m.taken;
      $('maintenance-actions').hidden = !m.mine;
    }
    if (state.wifi.taken && !wifiMessageSet) wifiMessage('Another phone is setting up the Wi-Fi of this robot.', 'muted');

    $('pairing').hidden = !state.code;
    if (state.code) {
      $('code').textContent = state.code.code;
      $('qr').innerHTML = state.code.qr; // SVG generated by the robot from the server's URL
      $('pair-link').href = state.code.url;
      $('code-expiry').textContent = 'Valid until ' + new Date(state.code.expiresAt).toLocaleTimeString() + ', renewed while the robot waits.';
    }

    const dl = $('status'); dl.textContent = '';
    row(dl, 'Server', (s.config.serverUrl || 'not set') + (state.online ? ' · connected' : ' · not reachable'), state.online ? 'ok' : 'bad');
    row(dl, 'Account', state.paired === null ? 'unknown (server not reached yet)' : state.paired ? 'paired' + (state.account ? ' as ' + state.account.name : '') : 'not paired', state.paired ? 'ok' : '');
    if (state.account) link(dl, 'On veezbot.com', 'Open its settings', state.account.url);
    row(dl, 'Local address', state.addresses.length ? state.addresses.map((u) => u.replace(/^http:[/][/]/, '').replace(/[/]$/, '')).join(', ') : 'none (in a container: use the host address)', '');
    row(dl, 'Camera', s.config.onvifSet ? 'ONVIF set' : s.config.rtspUrlSet ? 'RTSP set' : 'none', '');
    row(dl, 'Runtime', s.runtime, '');
    if (s.lastConnection) row(dl, 'Last connection', new Date(s.lastConnection.at).toLocaleString() + ' (' + s.lastConnection.version + ')', '');

    $('robots').hidden = !state.robots.length;
    const robots = $('robots-list'); robots.textContent = '';
    for (const r of state.robots) {
      const li = document.createElement('li'); const a = document.createElement('a');
      a.className = 'button'; a.style.width = '100%'; a.style.marginTop = '6px';
      a.href = r.url; a.textContent = r.fingerprint + ' · ' + r.url;
      li.append(a); robots.append(li);
    }

    $('camera').hidden = !state.ops.includes('robot.config.set');
    const w = state.wifi;
    $('wifi').hidden = !state.ops.includes('robot.wifi.add');
    $('wifi-intro').textContent = w.viaHotspot
      ? 'Choose the network this robot should use. It then leaves this hotspot: put your phone back on that network and open http://' + state.host + ' to pair it.'
      : 'A network the robot joins when it is in range; the current connection is kept.';
    if (w.lastError && !wifiMessageSet) wifiMessage(w.lastError, 'bad');
  }

  function source() {
    if (mode === 'rtsp') { const url = $('rtsp-url').value.trim(); return url ? { rtspUrl: url } : null; }
    const address = $('onvif-address').value.trim();
    if (!address) return null;
    const u = new URL(/^https?:\\/\\//.test(address) ? address : 'http://' + address);
    u.username = encodeURIComponent($('onvif-user').value);
    u.password = encodeURIComponent($('onvif-password').value);
    return { onvif: u.toString().replace(/\\/$/, '') };
  }

  const MAINTENANCE_WHY = {
    env:    'Opened by MAINTENANCE=1 at start.',
    jumper: 'Opened by the jumper in place at start.',
    file:   'Opened by the veezbot-maintenance file of the SD card (now removed).',
    held:   'Opened by the jumper held 3 seconds.',
  };

  function maintenanceMessage(text, cls) { const m = $('maintenance-msg'); m.textContent = text; m.className = 'msg ' + (cls || ''); }

  async function restartingOp(op, confirmText, done) {
    if (confirmText && !confirm(confirmText)) return;
    try {
      await call(op);
      maintenanceMessage(done + ' The robot restarts…', 'ok');
      setTimeout(refresh, 4000);
    } catch (e) { maintenanceMessage(e.message, 'bad'); }
  }

  $('identity-reset').addEventListener('click', () => restartingOp('robot.identity.reset',
    'Give this robot a new identity? The account it belongs to loses it; it then shows a new pairing code.', 'New identity.'));
  $('factory-reset').addEventListener('click', () => restartingOp('robot.reset',
    'Factory reset? The server address, the camera and the identity are forgotten.', 'Reset.'));
  $('leave').addEventListener('click', async () => {
    try { await call('robot.maintenance.leave'); maintenanceMessage('Maintenance left.', 'ok'); refresh(); }
    catch (e) { maintenanceMessage(e.message, 'bad'); }
  });
  $('maintenance-take').addEventListener('click', async () => {
    try {
      const res = await fetch('/api/maintenance/take', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const body = await res.json();
      if (body.error) throw new Error(body.error.message + (body.error.hint ? ' (' + body.error.hint + ')' : ''));
      maintenanceMessage('');
      refresh();
    } catch (e) { maintenanceMessage(e.message, 'bad'); }
  });
  $('show-logs').addEventListener('click', async () => {
    try {
      const { data } = await call('robot.logs', { lines: 300 });
      const pre = $('logs'); pre.hidden = false; pre.textContent = data.lines.join('\\n'); pre.scrollTop = pre.scrollHeight;
    } catch (e) { maintenanceMessage(e.message, 'bad'); }
  });

  function show(id, text, cls) { const m = $(id); m.textContent = text; m.className = 'msg ' + (cls || ''); }

  async function post(path, input) {
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input || {}) });
    const body = await res.json();
    if (body.error) throw new Error(body.error.message + (body.error.hint ? ' (' + body.error.hint + ')' : ''));
    return body;
  }

  $('unlock-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await post('/api/unlock', { pin: $('unlock-pin').value.trim() });
      $('unlock-pin').value = ''; show('unlock-msg', '');
      refresh();
    } catch (err) { show('unlock-msg', err.message, 'bad'); }
  });
  $('lock').addEventListener('click', async () => { await post('/api/lock'); refresh(); });

  $('pin-save').addEventListener('click', async () => {
    const pin = $('pin-new').value.trim();
    if (!/^[0-9]{6}$/.test(pin)) { show('pin-msg', '6 digits.', 'bad'); return; }
    try { await call('robot.pin.set', { pin }); $('pin-new').value = ''; show('pin-msg', 'PIN saved.', 'ok'); refresh(); }
    catch (err) { show('pin-msg', err.message, 'bad'); }
  });
  $('pin-remove').addEventListener('click', async () => {
    if (!confirm('Remove the PIN? Once paired, this page is then read-only.')) return;
    try { await call('robot.pin.set', { pin: null }); show('pin-msg', 'PIN removed.', 'ok'); refresh(); }
    catch (err) { show('pin-msg', err.message, 'bad'); }
  });

  let wifiMessageSet = false;
  function wifiMessage(text, cls) { const m = $('wifi-msg'); m.textContent = text; m.className = 'msg ' + (cls || ''); }

  $('wifi-scan').addEventListener('click', async () => {
    const list = $('wifi-found'); list.textContent = ''; $('wifi-scan').disabled = true;
    try {
      const { data } = await call('robot.wifi.scan');
      if (!data.networks.length) wifiMessage('No network seen: type its name below.', 'muted');
      for (const net of data.networks) {
        const li = document.createElement('li'); const b = document.createElement('button'); b.type = 'button';
        b.textContent = net.ssid + ' · ' + net.signal + '%' + (net.secured ? '' : ' · open');
        b.addEventListener('click', () => { $('wifi-ssid').value = net.ssid; $('wifi-password').focus(); });
        li.append(b); list.append(li);
      }
    } catch (e) { wifiMessage(e.message, 'bad'); }
    $('wifi-scan').disabled = false;
  });

  $('wifi-add').addEventListener('click', async () => {
    const ssid = $('wifi-ssid').value.trim(); const password = $('wifi-password').value;
    if (!ssid) { wifiMessage('Choose or type a network first.', 'bad'); return; }
    $('wifi-add').disabled = true; wifiMessageSet = true;
    try {
      const { data } = await call('robot.wifi.add', password ? { ssid, password } : { ssid });
      wifiMessage(data.status === 'joining'
        ? 'The robot leaves this hotspot to join ' + ssid + '. If it fails, the hotspot comes back within a minute with the error.'
        : 'Saved: the robot joins ' + ssid + ' when it is in range.', 'ok');
      $('wifi-password').value = '';
    } catch (e) { wifiMessage(e.message, 'bad'); }
    $('wifi-add').disabled = false;
  });

  function message(text, cls) { const m = $('camera-msg'); m.textContent = text; m.className = 'msg ' + (cls || ''); }

  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
    mode = b.dataset.mode;
    document.querySelectorAll('.tabs button').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
    $('onvif-fields').hidden = mode !== 'onvif'; $('rtsp-fields').hidden = mode !== 'rtsp';
    tested = null; $('save').disabled = true; message('');
  }));
  ['onvif-address', 'onvif-user', 'onvif-password', 'rtsp-url'].forEach((id) => $(id).addEventListener('input', () => { tested = null; $('save').disabled = true; }));

  $('discover').addEventListener('click', async () => {
    const list = $('found'); list.textContent = ''; $('discover').disabled = true; message('Searching…', 'muted');
    try {
      const { data } = await call('robot.camera.discover');
      message(data.cameras.length ? '' : 'No ONVIF camera answered: type its address below.', 'muted');
      for (const cam of data.cameras) {
        const li = document.createElement('li'); const b = document.createElement('button'); b.type = 'button';
        b.textContent = [cam.name, cam.model].filter(Boolean).join(' · ') + ' — ' + cam.address;
        b.addEventListener('click', () => { const u = new URL(cam.address); $('onvif-address').value = u.protocol + '//' + u.host; $('onvif-user').focus(); });
        li.append(b); list.append(li);
      }
    } catch (e) { message(e.message, 'bad'); }
    $('discover').disabled = false;
  });

  $('probe').addEventListener('click', async () => {
    const input = source(); if (!input) { message('Fill in the camera first.', 'bad'); return; }
    $('probe').disabled = true; message('Opening the stream from the robot…', 'muted');
    try {
      const { data } = await call('robot.camera.probe', input);
      const v = data.video ? 'video ' + data.video.codec + (data.video.width ? ' ' + data.video.width + '×' + data.video.height : '') : 'no video';
      message('Works: ' + v + (data.audio ? ', sound ' + data.audio.codec : ', no sound') + '\\n' + data.stream, 'ok');
      tested = input; $('save').disabled = false;
    } catch (e) { message(e.message, 'bad'); }
    $('probe').disabled = false;
  });

  $('save').addEventListener('click', async () => {
    if (!tested) return;
    $('save').disabled = true;
    try {
      await call('robot.config.set', tested);
      message('Saved. The robot restarts…', 'ok');
      setTimeout(refresh, 4000);
    } catch (e) { message(e.message, 'bad'); $('save').disabled = false; }
  });

  refresh();
  setInterval(refresh, 5000);
})();
</script>
</body>
</html>
`;
