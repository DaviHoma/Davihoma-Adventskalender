'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let S = null, ME = null, ADM = null, view = 'home', drag = null, showHist = false;
const sb = window.supabase.createClient(window.DHC_CONFIG.url, window.DHC_CONFIG.anonKey);
async function rpc(fn, args) {
  const { data, error } = await sb.rpc(fn, args || {});
  if (error) throw new Error(error.message || 'Fehler');
  return data;
}
async function api(p, body) {
  body = body || {};
  switch (p) {
    case 'state': return rpc('public_state');
    case 'me': { const { data } = await sb.auth.getSession(); if (!data.session) return { me: null, admin: null }; return rpc('my_state'); }
    case 'door': return rpc('open_door', { p_day: body.day });
    case 'redeem': { const r = await rpc('redeem_code', { p_code: body.code }); if (!r.ok) throw new Error(r.error); return r; }
    case 'buy': return rpc('buy_item', { p_id: body.id });
    case 'admin/data': return rpc('admin_data');
    case 'admin/code': return rpc('admin_create_code', { p_code: body.code || '', p_value: (body.value === '' || body.value == null) ? null : +body.value, p_minutes: +body.minutes || 0, p_max: +body.max || 1 });
    case 'admin/code/delete': return rpc('admin_delete_code', { p_code: body.code });
    case 'admin/doors': return rpc('admin_set_doors', { p_values: body.values });
    case 'admin/shop': return rpc('admin_save_shop', { p_items: body.items });
    case 'admin/config': return rpc('admin_set_config', { p_cfg: body });
    case 'admin/order': return rpc('admin_mark_order', { p_id: body.id, p_done: !!body.done });
    case 'admin/users': return rpc('admin_users', { p_q: body.q || '' });
    case 'admin/refund': return rpc('admin_refund_order', { p_id: body.id });
    case 'admin/setcoins': return rpc('admin_set_coins', { p_name: body.name, p_coins: body.coins, p_reason: body.reason });
    case 'admin/grant': return rpc('admin_grant', { p_name: body.name, p_amount: body.amount, p_reason: body.reason });
  }
  throw new Error('Unbekannte Anfrage');
}
function toast(t, bad) {
  let e = $('#toast'); if (!e) { e = document.createElement('div'); e.id = 'toast'; e.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(24px + env(safe-area-inset-bottom,0px));z-index:50;padding:12px 20px;border-radius:12px;font-weight:bold;box-shadow:0 4px 18px rgba(0,0,0,.5);max-width:90%;text-align:center'; document.body.appendChild(e); }
  e.textContent = t; e.style.background = bad ? '#b3261e' : '#f6c453'; e.style.color = bad ? '#fff' : '#3a0a12'; e.style.display = 'block'; clearTimeout(e._t); e._t = setTimeout(() => e.style.display = 'none', 3500);
}
const act = async (fn, ok) => { try { const r = await fn(); if (ok) toast(ok); return r; } catch (e) { toast(e.message, true); } };
const cur = () => esc(S.currency);
const coin = () => `<img class="coin" src="${esc(S.image)}" alt="${cur()}">`;
const fmt = t => new Date(t).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
async function load() {
  S = await api('state'); const m = await api('me'); ME = m.me; ADM = m.admin;
  $('#logoCoin').innerHTML = coin();
  $('#chip').innerHTML = ME ? `${esc(ME.name)} · <b style="color:var(--gold)">${ME.coins}</b> ${cur()}` : (ADM ? 'Admin: ' + esc(ADM) : '');
  $('#out').classList.toggle('hide', !ME && !ADM); soc();
}
function soc() {
  const a = 'width="22" height="22" viewBox="0 0 24 24"', st = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"';
  const ic = { kicktipp: `<svg ${a} ${st}><circle cx="12" cy="12" r="9"/><path d="M12 8l3.5 2.5-1.3 4H9.8l-1.3-4z"/><path d="M12 3v5M20.5 10l-5-1.5M17.5 19l-3.3-4.5M6.5 19l3.3-4.5M3.5 10l5-1.5"/></svg>`,
    discord: `<svg ${a} ${st}><path d="M6 6c2-1 4-1.4 6-1.4S16 5 18 6c1.5 2.5 2.4 5.2 2.6 8.2-1.2 1-2.6 1.7-4 2.1l-1-1.6c.5-.2 1-.4 1.4-.7M7.4 14.6c.4.3.9.5 1.4.7l-1 1.6c-1.4-.4-2.8-1.1-4-2.1C3.6 11.2 4.5 8.5 6 6"/><circle cx="9.2" cy="11.5" r="1.2"/><circle cx="14.8" cy="11.5" r="1.2"/></svg>`,
    twitch: `<svg ${a} ${st}><path d="M4 3h17v11l-5 5h-4l-3 3v-3H4z"/><path d="M11 8v4M16 8v4"/></svg>`,
    instagram: `<svg ${a} ${st}><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/></svg>` };
  $('#soc').innerHTML = [['discord', 'Discord'], ['twitch', 'Twitch'], ['instagram', 'Instagram'], ['kicktipp', 'Kicktipp']].filter(x => S.links[x[0]]).map(x => `<a class="sl" href="${esc(S.links[x[0]])}" target="_blank" rel="noopener noreferrer">${ic[x[0]]}${x[1]}</a>`).join('');
}
async function go(v) { view = v; try { await render(); } catch (e) { showErr(e); } }
async function render() {
  await load(); const a = $('#app');
  const needUser = ['cal', 'code', 'shop', 'acc'].includes(view);
  if (view === 'mod' && !ADM) view = 'home';
  if ((needUser && !ME) || (!ME && !ADM)) return vLogin(a);
  await ({ home: vHome, cal: vCal, code: vCode, shop: vShop, acc: vAcc, mod: vMod }[view] || vHome)(a);
}
function bk() { const b = $('#bk'); if (b) b.onclick = () => go('home'); }
$('#home').onclick = () => go('home');
$('#out').onclick = async () => { await act(async () => { await sb.auth.signOut(); }); view = 'home'; render(); };

function vLogin(a) {
  a.innerHTML = `<div class="box" style="max-width:440px;margin:30px auto;text-align:center"><h2>🎅 Willkommen!</h2>
  <p>Sammle ${cur()} in der Weihnachtszeit. Melde dich mit deinem Twitch-Konto an. Dein Twitch-Passwort bekommen wir nie zu sehen.</p>
  <button id="tw" style="font-size:1.1rem">Mit Twitch anmelden</button>
  <p class="note">Dein Twitch-Name dient als dein Name auf dieser Seite. Deine Coins sind an dein Twitch-Konto gebunden.</p></div>`;
  $('#tw').onclick = () => act(async () => { const { error } = await sb.auth.signInWithOAuth({ provider: 'twitch', options: { redirectTo: location.origin + location.pathname } }); if (error) throw error; });
}
function vHome(a) {
  a.innerHTML = `<div class="box" style="text-align:center"><h2>⏳ Nächster Coindrop</h2><div id="cd" class="cd"></div><p id="last" style="color:var(--mut)"></p>${S.links.discord ? `<p class="dl">📣 Die Codes erscheinen im <a href="${esc(S.links.discord)}" target="_blank" rel="noopener noreferrer">Discord-Server</a>${S.links.twitch ? ` und live im <a href="${esc(S.links.twitch)}" target="_blank" rel="noopener noreferrer">Twitch-Stream</a>` : ''}.</p>` : ''}</div>
  <div class="tiles">${ME ? `<div class="tile" data-v="cal"><span class="ic">🎁</span>Adventskalender</div><div class="tile" data-v="code"><span class="ic">🎟️</span>Gutschein einlösen</div><div class="tile" data-v="shop"><span class="ic">🛒</span>Coinshop</div><div class="tile" data-v="acc"><span class="ic">👤</span>Mein Konto</div>` : `<div class="tile" data-v="acc"><span class="ic">👤</span>Als Nutzer anmelden</div>`}${ADM ? '<div class="tile" data-v="mod"><span class="ic">🛠️</span>Admin-Bereich</div>' : ''}</div>`;
  document.querySelectorAll('.tile').forEach(t => t.onclick = () => go(t.dataset.v));
  $('#last').textContent = S.last ? `Zuletzt am schnellsten: ${S.last.user} (${S.last.value} ${S.currency})` : 'Noch kein Drop eingelöst – sei der Erste!'; tick();
}
const off = () => 0; let skew = 0;
function tick() {
  const e = $('#cd'); if (!e || view !== 'home') return; const d = S.next - (Date.now() + skew);
  if (!S.next) return e.innerHTML = '<span>Noch kein Termin gesetzt</span>';
  if (d <= 0) return e.innerHTML = '<b style="color:var(--gold);font-size:1.4rem">🔥 Drop läuft – schau in Discord oder in den Stream!</b>';
  const s = Math.floor(d / 1e3), p = n => String(n).padStart(2, '0');
  e.innerHTML = [['Std', Math.floor(s / 3600)], ['Min', Math.floor(s % 3600 / 60)], ['Sek', s % 60]].map(x => `<div><b>${p(x[1])}</b>${x[0]}</div>`).join('');
}
setInterval(tick, 1000);
function vCal(a) {
  const open = new Map(ME.doors.map(d => [d.day, d.value]));
  a.innerHTML = `<div class="box"><h2>🎁 Adventskalender</h2><p>Jedes Türchen darf einmal geöffnet werden und enthält Coins. ${S.test ? '<b>(Testmodus aktiv)</b>' : 'Türchen öffnen sich ab ihrem Datum im Dezember.'}</p><div class="doors">${Array.from({ length: 24 }, (_, i) => { const d = i + 1, o = open.has(d), ok = S.test || d <= S.unlocked;
    return `<button class="door ${o ? 'open' : ''} ${!ok && !o ? 'lock' : ''}" data-d="${d}">${o ? '✓<br>' + open.get(d) : d}</button>`; }).join('')}</div></div><button class="ghost" id="bk">← Zurück</button>`; bk();
  document.querySelectorAll('.door').forEach(b => b.onclick = async () => { const d = +b.dataset.d; if (open.has(d)) return;
    const r = await act(() => api('door', { day: d })); if (r) { await render(); toast(`🎉 Türchen ${d}: +${r.value} ${S.currency}!`); } });
}
function vCode(a) {
  a.innerHTML = `<div class="box" style="max-width:480px"><h2>🎟️ Gutschein einlösen</h2><label>Code</label><input id="c" placeholder="z. B. HOHO-AB12" autocomplete="off" maxlength="32"><br><br><button id="go">Einlösen</button></div><button class="ghost" id="bk">← Zurück</button>`; bk();
  const f = async () => { const r = await act(() => api('redeem', { code: $('#c').value })); if (r) { await load(); toast(`🎉 +${r.value} ${S.currency}! ${r.first ? 'Du warst am schnellsten!' : ''}`); $('#c').value = ''; } };
  $('#go').onclick = f; $('#c').onkeydown = e => { if (e.key === 'Enter') f(); };
}
let shopTab = 'shop';
function vShop(a) {
  const cat = s => s.category || 'shop', has = S.shop.some(s => cat(s) === 'karten');
  if (!has) shopTab = 'shop';
  const tabs = has ? `<div class="tabs"><button class="${shopTab === 'shop' ? '' : 'ghost'}" data-tab="shop">🛒 Shop</button><button class="${shopTab === 'karten' ? '' : 'ghost'}" data-tab="karten">🐾 Sammelkarten</button></div>` : '';
  const items = S.shop.filter(s => cat(s) === shopTab);
  a.innerHTML = `<div class="box"><h2>${shopTab === 'karten' ? '🐾 Sammelkarten' : '🛒 Coinshop'}</h2><p>Dein Guthaben: <b>${ME.coins}</b> ${cur()}</p>${tabs}${items.map(s => `<div class="row"><span>${esc(s.icon)} ${esc(s.name)}</span><span><b>${s.price}</b> ${cur()} <button data-i="${s.id}" ${ME.coins < s.price ? 'disabled' : ''}>Kaufen</button></span></div>`).join('') || 'Hier gibt es noch nichts.'}</div><button class="ghost" id="bk">← Zurück</button>`; bk();
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { shopTab = b.dataset.tab; vShop(a); });
  document.querySelectorAll('[data-i]').forEach(b => b.onclick = async () => { const s = S.shop.find(x => x.id == b.dataset.i); if (!confirm(`${s.name} für ${s.price} ${S.currency} kaufen?`)) return;
    const r = await act(() => api('buy', { id: s.id })); if (r) { await render(); toast('✅ Gekauft! Ein Admin meldet sich bei dir.'); } });
}
function vAcc(a) {
  a.innerHTML = `<div class="box" style="text-align:center"><h2>👤 ${esc(ME.name)}</h2><div style="font-size:2.6rem;color:var(--gold)">${coin()} ${ME.coins}</div><div>${cur()}</div><p>Geöffnete Türchen: ${ME.doors.length} / 24</p></div>
  <div class="box"><h2>Verlauf</h2>${ME.history.length ? ME.history.map(h => `<div class="row"><span>${esc(h.reason)}<br><small>${fmt(h.at)}</small></span><b style="color:${h.delta > 0 ? '#8be28b' : '#ff9b9b'}">${h.delta > 0 ? '+' : ''}${h.delta}</b></div>`).join('') : 'Noch keine Einträge.'}</div><button class="ghost" id="bk">← Zurück</button>`; bk();
}
function dropMsg(code, max, exp) {
  const until = exp ? ' Nur bis ' + new Date(exp).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + ' Uhr!' : '';
  const who = max > 1 ? `Die ersten ${max} Personen gewinnen!` : 'Nur der Schnellste gewinnt!';
  return `🎁 COINDROP! ${who}${until}\nCode: ${code}\n👉 ${location.origin}${location.pathname} → „Gutschein einlösen“`;
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('Kopiert ✓'); }
  catch (_) { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); toast('Kopiert ✓'); } catch (e) { toast('Bitte manuell kopieren', true); } a.remove(); }
}
async function vMod(a) {
  const D = await api('admin/data'), L = D.cfg.links, shop = S.shop.map(s => ({ ...s }));
  const rows = () => shop.map((s, i) => `<div class="grid2 srow" data-row="${i}"><div style="display:flex;gap:6px;align-items:center"><span data-hd title="Gedrückt halten und ziehen" style="cursor:grab;font-size:1.5rem;padding:0 6px;user-select:none">☰</span><button class="ghost" data-mv="${i}:-1">▲</button><button class="ghost" data-mv="${i}:1">▼</button></div><input data-si="${i}" data-f="icon" value="${esc(s.icon)}" maxlength="8"><input data-si="${i}" data-f="name" value="${esc(s.name)}" maxlength="60"><input data-si="${i}" data-f="price" type="number" min="0" value="${s.price}"><select data-si="${i}" data-f="category"><option value="shop" ${s.category !== 'karten' ? 'selected' : ''}>Shop</option><option value="karten" ${s.category === 'karten' ? 'selected' : ''}>Sammelkarte</option></select><button class="ghost" data-sd="${i}">Löschen</button></div>`).join('');
  const openOrders = D.orders.filter(o => !o.done && !o.refunded), histOrders = D.orders.filter(o => o.done || o.refunded);
  const orow = (o, h) => `<div class="row"><span>${esc(o.user)}: ${esc(o.item)} (${o.price})<br><small>${fmt(o.at)}${o.refunded ? ' · ↩ erstattet' : (o.done ? ' · ✓ erledigt' : '')}</small></span><span>${h ? '' : `<button data-od="${o.id}">Erledigt</button> `}${o.refunded ? '' : `<button class="ghost" data-rf="${o.id}|${esc(o.user)}|${o.price}">Erstatten</button>`}</span></div>`;
  a.innerHTML = `<div class="box"><h2>🛠️ Gutschein erstellen</h2><div class="grid2"><div><label>Code (leer = automatisch)</label><input id="gc" maxlength="32"></div><div><label>Wert (leer = zufällig 50–500)</label><input id="gv" type="number" min="1"></div><div><label>Gültig (Minuten, 0 = unbegrenzt)</label><input id="ge" type="number" min="0" value="10"></div><div><label>Max. Einlösungen (1 = nur der Schnellste)</label><input id="gm" type="number" min="1" value="1"></div></div><br><button id="mk">Code erstellen</button><div class="msg" id="mm"></div></div>
  <div class="box"><h2>Nächster Drop</h2><div class="grid2"><button data-h="6">in 6 Std.</button><button data-h="8">in 8 Std.</button><button data-h="0" class="ghost">Zurücksetzen</button></div></div>
  <div class="box"><h2>🎁 Adventskalender befüllen</h2><p class="note">Leer = zufällig 50–500 (wird beim ersten Öffnen gewürfelt). Bereits geöffnete Türchen bleiben unverändert.</p><div class="grid2">${Array.from({ length: 24 }, (_, i) => `<div><label>Türchen ${i + 1}</label><input type="number" min="1" data-dv="${i + 1}" value="${D.doors[i + 1] ?? ''}"></div>`).join('')}</div><br><button id="dvs">Türchen speichern</button></div>
  <div class="box"><h2>🛒 Coinshop verwalten</h2><p class="note">Symbol · Name · Preis</p><div id="shoprows">${rows()}</div><br><button class="ghost" id="sa">+ Artikel</button> <button class="ghost" id="sz">🐾 Winterzoo-Karten hinzufügen</button> <button class="ghost" id="sp1">Preis ↑</button> <button class="ghost" id="sp2">Preis ↓</button> <button id="ss">Shop speichern</button></div>
  <div class="box"><h2>⚙️ Einstellungen</h2><div class="grid2"><div><label>Name der Währung</label><input id="cn" value="${esc(D.cfg.currency)}" maxlength="20"></div><div><label>Jahr des Kalenders</label><input id="cy" type="number" value="${D.cfg.year}"></div></div>
  <label>Discord-Einladungslink</label><input id="ld" value="${esc(L.discord)}"><label>Instagram</label><input id="li" value="${esc(L.instagram)}"><label>Twitch</label><input id="lt" value="${esc(L.twitch)}"><label>Kicktipp-Runde</label><input id="lkt" value="${esc(L.kicktipp)}"><p class="note">Nur Adressen mit https://. Leer = Symbol wird ausgeblendet.</p>
  <label style="display:inline"><input type="checkbox" id="ts" style="width:auto" ${D.cfg.test ? 'checked' : ''}> Testmodus (alle Türchen offen)</label><br><br><button id="cs">Einstellungen speichern</button></div>
  <div class="box"><h2>👥 Nutzer &amp; Coins (${D.users})</h2><div style="display:flex;gap:8px"><input id="uq" placeholder="Name suchen (leer = Top 15)" maxlength="25"><button id="us" style="white-space:nowrap">Suchen</button></div><div id="ulist" style="margin:10px 0"></div>
  <div class="grid2"><div><label>Nutzername</label><input id="un" maxlength="25"></div><div><label>Betrag / Wert</label><input id="ua" type="number"></div><div><label>Grund</label><input id="ur" maxlength="80" value="Korrektur"></div></div><br>
  <button id="ug">Betrag buchen (+/−)</button> <button class="ghost" id="ust">Coins auf diesen Wert setzen</button>
  <p class="note">„Buchen“ addiert oder zieht ab (z. B. −500 bei einem Fehlkauf). „Setzen“ legt den Stand genau auf den Wert fest. Alles wird im Verlauf der Person eingetragen.</p></div>
  <div class="box"><h2>Codes</h2>${D.codes.map(c => `<div class="row"><span><b>${esc(c.code)}</b> · ${c.value} · ${c.used}/${c.max}<br><small>${c.expires ? 'bis ' + fmt(c.expires) : 'unbegrenzt'}${c.first ? ' · Erster: ' + esc(c.first) : ''}</small></span><span><button data-cp="${esc(c.code)}|${c.max}|${c.expires || 0}">Kopieren</button> <button class="ghost" data-del="${esc(c.code)}">Löschen</button></span></div>`).join('') || 'Noch keine Codes.'}</div>
  <div class="box"><h2>Shop-Bestellungen (${openOrders.length} offen)</h2>${openOrders.map(o => orow(o, false)).join('') || 'Keine offenen Bestellungen. 🎉'}<br><button class="ghost" id="hist">${showHist ? 'Erledigte ausblenden' : 'Erledigte anzeigen (' + histOrders.length + ')'}</button>${showHist ? histOrders.map(o => orow(o, true)).join('') : ''}</div>
  <button class="ghost" id="bk">← Zurück</button>`; bk();
  const again = async msg => { await render(); if (msg) toast(msg); }, V = id => $(id).value;
  $('#mk').onclick = async () => { const mins = +V('#ge') || 0, max = +V('#gm') || 1; const r = await act(() => api('admin/code', { code: V('#gc'), value: V('#gv'), minutes: mins, max })); if (r) { await again(); const msg = dropMsg(r.code, max, mins ? Date.now() + mins * 6e4 : 0); $('#mm').innerHTML = `✅ <b>${esc(r.code)}</b> (${r.value} ${cur()}) ist live. Nachricht zum Posten:<pre id="dm" style="white-space:pre-wrap;background:#2a0810;padding:10px;border-radius:8px;font-weight:normal"></pre><button id="dmc">Nachricht kopieren</button>`; $('#dm').textContent = msg; $('#dmc').onclick = () => copyText(msg); } };
  document.querySelectorAll('[data-h]').forEach(b => b.onclick = async () => { if (await act(() => api('admin/config', { nextHours: +b.dataset.h }), 'Countdown gesetzt ✓')) again(); });
  $('#dvs').onclick = async () => { const values = {}; document.querySelectorAll('[data-dv]').forEach(i => values[i.dataset.dv] = i.value); if (await act(() => api('admin/doors', { values }), 'Türchen gespeichert ✓')) again(); };
  const rd = () => document.querySelectorAll('[data-si]').forEach(i => { const s = shop[i.dataset.si], k = i.dataset.f; s[k] = k === 'price' ? Math.max(0, parseInt(i.value) || 0) : (i.value.trim() || s[k]); });
  const redraw = () => { $('#shoprows').innerHTML = rows(); wire(); };
  function wire() {
    document.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => { rd(); const q = b.dataset.mv.split(':').map(Number), i = q[0], j = i + q[1]; if (j < 0 || j >= shop.length) return; [shop[i], shop[j]] = [shop[j], shop[i]]; redraw(); });
    document.querySelectorAll('[data-sd]').forEach(b => b.onclick = () => { rd(); shop.splice(b.dataset.sd, 1); redraw(); });
    document.querySelectorAll('.srow').forEach(r => { const h = r.querySelector('[data-hd]');
      h.onmousedown = () => { r.draggable = true; }; h.onmouseup = () => { r.draggable = false; };
      r.ondragstart = e => { drag = +r.dataset.row; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(drag)); r.style.opacity = .5; };
      r.ondragend = () => { r.draggable = false; r.style.opacity = 1; }; r.ondragover = e => { e.preventDefault(); r.style.outline = '2px dashed var(--gold)'; }; r.ondragleave = () => { r.style.outline = ''; };
      r.ondrop = e => { e.preventDefault(); const to = +r.dataset.row; if (drag === null || drag === to) { r.style.outline = ''; return; } rd(); shop.splice(to, 0, shop.splice(drag, 1)[0]); drag = null; redraw(); }; });
  }
  wire();
  $('#sa').onclick = () => { rd(); shop.push({ icon: '🎁', name: 'Neuer Artikel', price: 1000, category: 'shop' }); redraw(); };
  const ZOO = [['🐧', 'Pinguin-Kuschelfreund', 'Bronze'], ['🦊', 'Schneefuchs', 'Silber'], ['🐻‍❄️', 'Eisbär-Knuddel', 'Silber'], ['🦌', 'Rentier-Baby', 'Bronze'], ['🐰', 'Schneehäschen', 'Bronze'], ['🦭', 'Robben-Kuscheler', 'Silber'], ['🦉', 'Schneeeule', 'Silber'], ['🦔', 'Winter-Igel', 'Bronze'], ['🐿️', 'Nussknacker', 'Silber'], ['🐺', 'Schneewolf', 'Gold'], ['🐦', 'Rotkehlchen', 'Bronze'], ['🐻', 'Winterschläfer', 'Gold']], ZP = { Bronze: 300, Silber: 800, Gold: 2000 };
  $('#sz').onclick = () => { rd(); let n = 0; ZOO.forEach(z => { const nm = `${z[1]} (${z[2]})`; if (!shop.some(s => s.name === nm)) { shop.push({ icon: z[0], name: nm, price: ZP[z[2]], category: 'karten' }); n++; } }); redraw(); toast(n ? `${n} Karten hinzugefügt. Preise anpassen und „Shop speichern“ klicken.` : 'Alle 12 Karten sind schon im Shop.'); };
  $('#sp1').onclick = () => { rd(); shop.sort((x, y) => x.price - y.price); redraw(); }; $('#sp2').onclick = () => { rd(); shop.sort((x, y) => y.price - x.price); redraw(); };
  $('#ss').onclick = async () => { rd(); if (await act(() => api('admin/shop', { items: shop.map(s => ({ id: s.id ?? null, icon: s.icon, name: s.name, price: s.price, category: s.category || 'shop' })) }), 'Shop gespeichert ✓')) again(); };
  $('#cs').onclick = async () => { if (await act(() => api('admin/config', { currency: V('#cn'), year: +V('#cy'), test: $('#ts').checked, links: { discord: V('#ld'), instagram: V('#li'), twitch: V('#lt'), kicktipp: V('#lkt') } }), 'Einstellungen gespeichert ✓')) again(); };
  const showUsers = list => { $('#ulist').innerHTML = list.map(t => `<div class="row"><span>${esc(t.name)}</span><span><b>${t.coins}</b> <button class="ghost" data-pick="${esc(t.name)}">Wählen</button></span></div>`).join('') || 'Keine Treffer.'; document.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { $('#un').value = b.dataset.pick; $('#ua').focus(); }); };
  showUsers(D.top);
  const search = async () => { const r = await act(() => api('admin/users', { q: V('#uq') })); if (r) showUsers(r); };
  $('#us').onclick = search; $('#uq').onkeydown = e => { if (e.key === 'Enter') search(); };
  $('#ust').onclick = async () => { if (!confirm(`Coins von ${V('#un')} auf ${V('#ua')} setzen?`)) return; if (await act(() => api('admin/setcoins', { name: V('#un'), coins: +V('#ua'), reason: V('#ur') }), 'Coins gesetzt ✓')) again(); };
  $('#ug').onclick = async () => { if (await act(() => api('admin/grant', { name: V('#un'), amount: +V('#ua'), reason: V('#ur') }), 'Gebucht ✓')) again(); };
  document.querySelectorAll('[data-cp]').forEach(b => b.onclick = () => { const q = b.dataset.cp.split('|'); copyText(dropMsg(q[0], +q[1], +q[2])); });
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { if (confirm('Code ' + b.dataset.del + ' löschen?') && await act(() => api('admin/code/delete', { code: b.dataset.del }), 'Gelöscht ✓')) again(); });
  document.querySelectorAll('[data-od]').forEach(b => b.onclick = async () => { if (await act(() => api('admin/order', { id: +b.dataset.od, done: true }), 'Als erledigt markiert ✓')) again(); });
  document.querySelectorAll('[data-rf]').forEach(b => b.onclick = async () => { const q = b.dataset.rf.split('|'); if (!confirm(`${q[2]} Coins an ${q[1]} zurückbuchen und die Bestellung abschließen?`)) return; if (await act(() => api('admin/refund', { id: +q[0] }), 'Erstattet ✓')) again(); });
  if ($('#hist')) $('#hist').onclick = () => { showHist = !showHist; again(); };
}
// Schneefall
const cv = $('#snow'), cx = cv.getContext('2d'), fl = [];
function rs() { cv.width = innerWidth; cv.height = innerHeight; } rs(); addEventListener('resize', rs);
for (let i = 0; i < 70; i++) fl.push({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, r: 1 + Math.random() * 3, v: .4 + Math.random() * 1.2 });
(function a() { cx.clearRect(0, 0, cv.width, cv.height); cx.fillStyle = 'rgba(255,255,255,.8)'; fl.forEach(f => { f.y += f.v; f.x += Math.sin(f.y / 40) * .4; if (f.y > cv.height) { f.y = -5; f.x = Math.random() * cv.width; } cx.beginPath(); cx.arc(f.x, f.y, f.r, 0, 7); cx.fill(); }); requestAnimationFrame(a); })();
function showErr(e) {
  const m = (e && e.message) ? e.message : String(e);
  $('#app').innerHTML = `<div class="box" style="max-width:640px;margin:30px auto"><h2>⚠️ Verbindung fehlgeschlagen</h2><p>Die Seite kann die Datenbank nicht erreichen. Fehlermeldung:</p><p style="background:#2a0810;padding:10px;border-radius:8px;word-break:break-word">${esc(m)}</p><p class="note">Bitte mache einen Screenshot dieser Meldung. Häufige Ursachen: Die Datei setup.sql wurde in Supabase noch nicht ausgeführt, oder die Zugangsdaten in config.js stimmen nicht.</p></div>`;
}
render().then(() => { skew = S.serverTime - Date.now(); }).catch(showErr);
sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_IN' && !ME) render(); if (ev === 'SIGNED_OUT') { ME = null; ADM = null; view = 'home'; render(); } });
