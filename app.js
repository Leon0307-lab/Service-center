import * as B from "./backend.js";
import { users, autoLogoutMinutes } from "./config.js";
import { esc, nl, dat, T, render as renderPrint, barSvg } from "./print.js";

const $ = (s, r = document) => r.querySelector(s);
const COLS = ["persons", "doctors", "appointments", "tasks", "notes", "files", "prints", "doctorNotes"];
const GUEST_COLS = ["appointments", "doctors"];
const S = Object.fromEntries(COLS.map(c => [c, []]));
let me = null, gast = false, access = {}, view = "home", sel = null, unsub = [], idle, q = "";

const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const code = p => `${p}-${today().replace(/-/g, "").slice(2)}-${Array.from(crypto.getRandomValues(new Uint8Array(4)), x => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[x % 32]).join("")}`;
const person = id => S.persons.find(p => p.id === id);
const doctor = id => S.doctors.find(d => d.id === id);
const full = p => p ? `${p.vorname || ""} ${p.nachname || ""}`.trim() : "–";
const nameId = p => p ? `${full(p)}${p.pid ? " · " + p.pid : ""}` : "–";
// Personen-ID: Initiale Vorname + Initiale Nachname + 6 Ziffern, z. B. AB823469. Wird einmal vergeben und bleibt.
function newPid(vorname, nachname) {
  const ini = s => (s || "").normalize("NFD").toUpperCase().replace(/[^A-Z]/g, "")[0] || "X";
  let id;
  do id = ini(vorname) + ini(nachname) + (100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
  while (S.persons.some(p => p.pid === id));
  return id;
}
const addr = o => [o.strasse, [o.plz, o.ort].filter(Boolean).join(" "), o.land].filter(Boolean).join(", ");
const byDate = (a, b) => (a.datum + a.zeit).localeCompare(b.datum + b.zeit);
const byDue = (a, b) => (a.frist || "9999").localeCompare(b.frist || "9999");

function toast(m) { const d = document.createElement("div"); d.textContent = m; $("#toast").appendChild(d); setTimeout(() => d.remove(), 3500); }
const fail = e => { console.error(e); toast("Fehler: " + (e.code || e.message)); };

/* ---------- Login ---------- */
const shell = inner => `${B.DEMO ? '<div class="demo">DEMO – nichts wird gespeichert. PIN: 123456</div>' : ""}<div class="login"><div class="card"><img class="logo" src="logo.webp" alt="Avdija IT & Digitalservice">${inner}</div></div>`;
function pinPad(title, sub, msg, pin, onKey) {
  $("#app").innerHTML = shell(`<h3>${title}</h3><div class="mut">${sub}</div><div class="dots">${"•".repeat(pin.length)}</div>
    <div class="mut err">${msg}</div>
    <div class="pad">${[1,2,3,4,5,6,7,8,9,"⌫",0,"OK"].map(k => `<button data-k="${k}">${k}</button>`).join("")}</div>
    <p><button class="btn" data-back>Zurück</button></p>`);
  const root = $("#app .card");
  root.onclick = e => {
    e.stopPropagation();
    const b = e.target.closest("button"); if (!b) return;
    if ("back" in b.dataset) return onKey(null);
    onKey(b.dataset.k);
  };
}
const typed = (pin, k) => k === "⌫" ? pin.slice(0, -1) : (pin + k).slice(0, 12);
function loginView(i = null, pin = "", msg = "") {
  if (i === null) {
    $("#app").innerHTML = shell(`<h2>Familienakte</h2><div class="mut">Wer bist du?</div>${users.map((u, n) => `<button class="btn user" data-u="${n}"><span class="ini">${esc(u.name[0])}</span>${esc(u.name)}</button>`).join("")}`);
    $("#app .card").onclick = e => { const b = e.target.closest("[data-u]"); if (b) loginView(+b.dataset.u); };
    return;
  }
  pinPad(esc(users[i].name), "PIN eingeben", msg, pin, async k => {
    if (k === null) return loginView();
    if (k !== "OK") return loginView(i, typed(pin, k));
    if (pin.length < 6) return loginView(i, pin, "Mindestens 6 Ziffern");
    $("#app .card").onclick = null;
    try { await B.login(i, pin); me = users[i].name; gast = !!users[i].gast; gast ? startGuest(pin) : start(); }
    catch (err) { console.error(err); loginView(i, "", err.code === "auth/too-many-requests" ? "Zu viele Versuche – später erneut" : "Anmeldung fehlgeschlagen"); }
  });
}
function newPinView(oldPin, first = "", pin = "", msg = "") {
  pinPad(first ? "PIN wiederholen" : "Eigene PIN festlegen", "6 bis 12 Ziffern", msg, pin, async k => {
    if (k === null) return stop();
    if (k !== "OK") return newPinView(oldPin, first, typed(pin, k));
    if (pin.length < 6) return newPinView(oldPin, first, pin, "Mindestens 6 Ziffern");
    if (!first) return pin === oldPin ? newPinView(oldPin, "", "", "Bitte eine andere PIN wählen") : newPinView(oldPin, pin);
    if (pin !== first) return newPinView(oldPin, "", "", "PINs stimmen nicht überein");
    $("#app .card").onclick = null;
    try { await B.changePin(pin); await B.save("access", "agush", { pinChanged: true }); }
    catch (err) { fail(err); stop(); }
  });
}
// Gast: erst Sperre und PIN-Status prüfen, dann nur Termine und Ärzte laden
function startGuest(pin) {
  view = "appts"; sel = null; let loaded = false;
  unsub = [];
  unsub.push(B.watchDoc("access", "agush", a => {
    if (a.locked) { stop(); return toast("Dein Zugang ist gesperrt"); }
    if (!a.pinChanged) return loaded ? stop() : newPinView(pin);
    if (loaded) return;
    loaded = true;
    unsub.push(...GUEST_COLS.map(c => B.watch(c, rows => { S[c] = rows; draw(); }, e => { stop(); fail(e); })));
    draw();
  }, e => { stop(); fail(e); }));
  bump();
}
function start() {
  view = "home"; sel = null;
  unsub = COLS.map(c => B.watch(c, rows => { S[c] = rows; migrate(c); draw(); }, fail));
  unsub.push(B.watchDoc("access", "agush", a => { access = a; draw(); }, fail));
  bump();
}
// Bestehende Daten für den Gast vorbereiten: Name in den Termin, Arztnotiz in eigene Sammlung
const moving = new Set();
function migrate(c) {
  if (c === "appointments" || c === "persons") for (const a of S.appointments) {
    const p = person(a.personId);
    if (p && a.personName !== full(p)) B.save("appointments", a.id, { personName: full(p) }).catch(fail);
  }
  if (c === "doctors") for (const d of S.doctors) if (d.notiz && !moving.has(d.id)) {
    moving.add(d.id);
    B.save("doctorNotes", d.id, { notiz: d.notiz }).then(() => B.save("doctors", d.id, { notiz: "" })).catch(fail).finally(() => moving.delete(d.id));
  }
}
async function stop() {
  unsub.forEach(f => f()); unsub = []; clearTimeout(idle); me = null; gast = false; access = {};
  COLS.forEach(c => S[c] = []); $("#modal").innerHTML = $("#preview").innerHTML = "";
  await B.logout(); loginView();
}
function bump() { clearTimeout(idle); if (me) idle = setTimeout(stop, autoLogoutMinutes * 6e4); }
["pointerdown", "keydown"].forEach(e => addEventListener(e, bump));

/* ---------- Ansichten ---------- */
const TABS = [["home", "Übersicht"], ["persons", "Personen"], ["appts", "Termine"], ["tasks", "Aufgaben"], ["doctors", "Ärzte"], ["notes", "Intern"], ["archive", "Archiv & Suche"]];
const btn = (act, label, id = "", cls = "") => `<button class="btn ${cls}" data-act="${act}" data-id="${esc(id)}">${label}</button>`;
const card = (title, body, actions = "") => `<div class="card"><div class="bar"><h3>${title}</h3><div class="acts">${actions}</div></div>${body || '<div class="mut">Noch nichts vorhanden.</div>'}</div>`;

function apptRow(a) {
  const d = doctor(a.doctorId), late = a.status === "offen" && a.datum < today();
  return `<div class="row"><div><b>${dat(a.datum)} ${esc(a.zeit)}</b> <span class="tag ${late ? "red" : ""}">${late ? "überfällig" : esc(a.status)}</span><br>
    ${esc(gast ? a.personName || "" : nameId(person(a.personId)))} · ${esc(d?.name || "ohne Arzt")}<br>${esc(a.anlass)}<div class="mut">${nl(a.bemerkung)} ${gast ? "" : esc(a.code)}</div></div>
    <div class="acts">${d && addr(d) ? navLinks(d) : ""}${gast ? "" : (a.status === "offen" ? btn("apptDone", "✓", a.id) : "") + btn("appt", "Bearbeiten", a.id)}</div></div>`;
}
function taskRow(t) {
  const late = !t.done && t.frist && t.frist < today(), soon = !t.done && !late && t.frist && (new Date(t.frist) - new Date(today())) / 864e5 <= 7;
  return `<div class="row"><div><b>${esc(t.titel)}</b> <span class="tag ${late ? "red" : soon ? "amb" : ""}">${t.done ? "erledigt" : t.frist ? "Frist " + dat(t.frist) : "ohne Frist"}</span><br>
    <span class="mut">${esc(t.personId ? nameId(person(t.personId)) : "allgemein")} · ${esc(t.code)}</span><div>${nl(t.beachten)}</div></div>
    <div class="acts">${btn("taskToggle", t.done ? "Wieder öffnen" : "✓ Erledigt", t.id)}${btn("task", "Bearbeiten", t.id)}${btn("printTask", "Drucken", t.id)}</div></div>`;
}
function navLinks(d) {
  const a = encodeURIComponent(addr(d));
  return `<a class="btn pri" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${a}">Google Maps</a><a class="btn" target="_blank" rel="noopener" href="https://maps.apple.com/?daddr=${a}">Apple Karten</a>`;
}
function expiry() {
  const lim = new Date(Date.now() + 183 * 864e5).toISOString().slice(0, 10);
  return S.persons.flatMap(p => [["Pass", p.passBis], ["Personalausweis", p.ausweisBis]].filter(x => x[1] && x[1] <= lim)
    .map(x => `<div class="row"><div>${esc(full(p))}: <b>${x[0]}</b> <span class="tag ${x[1] < today() ? "red" : "amb"}">${x[1] < today() ? "abgelaufen" : "läuft ab"} ${dat(x[1])}</span></div></div>`)).join("");
}
const printButtons = pid => `${btn("print", "🇽🇰 Termine (Albanisch)", "appts|sq|" + pid, "pri")}${btn("print", "🇩🇪 Termine (Deutsch)", "appts|de|" + pid)}${btn("print", "Aufgaben SQ", "tasks|sq|" + pid)}${btn("print", "Aufgaben DE", "tasks|de|" + pid)}`;

const VIEWS = {
  home: () => {
    const e = expiry();
    const lock = card("Zugang Agush Avdija", `<div class="mut">Darf nur Termine und Ärzte ansehen.</div><p><span class="tag ${access.locked ? "red" : ""}">${access.locked ? "gesperrt" : "aktiv"}</span> <span class="mut">${access.pinChanged ? "eigene PIN gesetzt" : "muss PIN noch ändern"}</span></p>`,
      btn("lock", access.locked ? "Entsperren" : "Sperren", "", access.locked ? "pri" : "del") + btn("pinReset", "Neue PIN verlangen"));
    return `${e ? card("⚠ Ausweise & Pässe", e) : ""}<div class="grid">
      ${card("Nächste Termine", S.appointments.filter(a => a.status === "offen").sort(byDate).slice(0, 6).map(apptRow).join(""), btn("appt", "+ Termin", "", "pri"))}
      ${card("Offene Aufgaben", S.tasks.filter(t => !t.done).sort(byDue).slice(0, 6).map(taskRow).join(""), btn("task", "+ Aufgabe", "", "pri"))}</div>${lock}`;
  },
  persons: () => {
    const p = sel && person(sel);
    if (!p) return `<div class="bar"><h2>Personen</h2>${btn("person", "+ Person", "", "pri")}</div><div class="grid">${S.persons.map(x => `<div class="card" style="display:flex;gap:14px">${photo(x)}<div><h3>${esc(full(x))}</h3><div class="mut">ID ${esc(x.pid)} · geb. ${dat(x.geburtsdatum)}</div><p>${btn("open", "Akte öffnen", x.id, "pri")}</p></div></div>`).join("") || '<div class="mut">Lege zuerst Oma und Opa an.</div>'}</div>`;
    const facts = PERSON.filter(f => f[0] !== "vorname" && f[0] !== "nachname").map(([k, l, type]) => `<div><small>${l}</small>${type === "date" ? dat(p[k]) || "–" : nl(p[k]) || "–"}</div>`).join("");
    const files = S.files.filter(f => f.personId === p.id).map(f => `<div class="row"><div><b>${esc(f.kategorie)}</b> · ${esc(f.name)}<div class="mut">hochgeladen ${dat(f.datum)} von ${esc(f.von)} · ${Math.round(f.size / 1024)} KB</div></div><div class="acts">${btn("fileOpen", "Ansehen", f.id)}${btn("fileDel", "Löschen", f.id, "del")}</div></div>`).join("");
    const prints = S.prints.filter(x => x.personId === p.id).sort((a, b) => b.ts - a.ts).map(printRow).join("");
    return `<div class="bar">${btn("back", "← Alle Personen")}<div class="acts">${btn("person", "Daten bearbeiten", p.id)}${btn("print", "Stammblatt DE", "sheet|de|" + p.id)}${btn("print", "Stammblatt SQ", "sheet|sq|" + p.id)}</div></div>
      <div class="card"><h2>${esc(full(p))}</h2><p><span class="tag">ID ${esc(p.pid)}</span></p><div class="facts">${facts}</div></div>
      <div class="card" style="text-align:center">${photo(p)}<p><label class="btn">Bild ändern<input type="file" accept="image/*" data-photo="${p.id}" hidden></label></p></div>
      ${card("Termine", S.appointments.filter(a => a.personId === p.id).sort(byDate).map(apptRow).join(""), btn("appt", "+ Termin", "|" + p.id, "pri"))}
      ${card("Aufgaben", S.tasks.filter(t => t.personId === p.id).sort(byDue).map(taskRow).join(""), btn("task", "+ Aufgabe", "|" + p.id, "pri"))}
      ${card("Hochgeladene Dokumente", files, btn("upload", "+ Hochladen", p.id, "pri"))}
      ${card("Erstellte Ausdrucke", prints, printButtons(p.id))}`;
  },
  appts: () => gast ? `<h2>Termine</h2>${card("Alle Termine", [...S.appointments].sort(byDate).map(apptRow).join(""))}` : `<div class="bar"><h2>Termine</h2>${btn("appt", "+ Termin", "", "pri")}</div>
    ${S.persons.map(p => card(esc(nameId(p)), S.appointments.filter(a => a.personId === p.id).sort(byDate).map(apptRow).join(""), printButtons(p.id))).join("") || '<div class="mut">Lege zuerst eine Person an.</div>'}`,
  tasks: () => `<div class="bar"><h2>Aufgaben</h2><div class="acts">${btn("print", "Alle offenen drucken (DE)", "tasks|de|")}${btn("task", "+ Aufgabe", "", "pri")}</div></div>
    ${card("Offen", S.tasks.filter(t => !t.done).sort(byDue).map(taskRow).join(""))}${card("Erledigt", S.tasks.filter(t => t.done).sort(byDue).map(taskRow).join(""))}`,
  doctors: () => `<div class="bar"><h2>Ärzte</h2>${gast ? "" : `<div class="acts">${btn("print", "Liste DE", "docs|de|")}${btn("print", "Liste SQ", "docs|sq|")}${btn("doctor", "+ Arzt", "", "pri")}</div>`}</div>
    <div class="grid">${[...S.doctors].sort((a, b) => a.name.localeCompare(b.name)).map(d => `<div class="card"><h3>${esc(d.name)}</h3><div class="mut">${esc(d.fach)}</div><p>${esc(addr(d))}</p>
    ${d.telefon ? `📞 <a href="tel:${esc(d.telefon.replace(/[^\d+]/g, ""))}">${esc(d.telefon)}</a><br>` : ""}${d.fax ? `📠 ${esc(d.fax)}<br>` : ""}${d.email ? `✉ <a href="mailto:${esc(d.email)}">${esc(d.email)}</a><br>` : ""}
    <div class="mut">${nl(d.zeiten)}</div><div class="mut">${gast ? "" : nl(S.doctorNotes.find(n => n.id === d.id)?.notiz)}</div><div class="acts" style="margin-top:10px">${addr(d) ? navLinks(d) : ""}${gast ? "" : btn("doctor", "Bearbeiten", d.id)}</div></div>`).join("")}</div>`,
  notes: () => `<div class="bar"><h2>Interner Bereich</h2>${btn("note", "+ Notiz", "", "pri")}</div>
    ${[...S.notes].sort((a, b) => b.ts - a.ts).map(n => `<div class="card"><div class="bar"><h3>${esc(n.titel)}</h3>${btn("note", "Bearbeiten", n.id)}</div><div>${nl(n.text)}</div><div class="mut">${esc(n.von)} · ${new Date(n.ts).toLocaleString("de-DE")}</div></div>`).join("") || '<div class="mut">Noch keine Notizen.</div>'}`,
  archive: () => `<h2>Archiv & Suche</h2><div class="card"><label>Barcode-Nummer, Name, Arzt oder Stichwort (USB-/Bluetooth-Scanner geht auch)</label><input id="search" value="${esc(q)}" autocomplete="off"><div id="results">${results()}</div></div>
    ${card("Datensicherung", `<div class="mut">Die Datei enthält alle Ausweiskopien unverschlüsselt. Nur sicher aufbewahren.</div><p class="acts">${btn("backup", "Sicherung herunterladen")}<label class="btn">Sicherung einspielen<input type="file" accept=".json" data-restore hidden></label></p>`)}`
};
const printRow = x => `<div class="row"><div><b>${esc(x.code)}</b><div class="mut">${T.de[x.type]} (${x.lang === "sq" ? "Albanisch" : "Deutsch"}) · ${dat(x.created)} · ${esc(x.von)}</div></div><div class="acts">${btn("reprint", "Öffnen", x.id)}${btn("printDel", "Löschen", x.id, "del")}</div></div>`;
const photo = p => p.foto ? `<img class="avatar" src="${esc(p.foto)}" alt="">` : `<div class="avatar" style="margin:0 auto">${esc((p.vorname || "?")[0])}</div>`;
function results() {
  const s = q.trim().toLowerCase();
  const has = (...v) => v.join(" ").toLowerCase().includes(s);
  if (!s) return [...S.prints].sort((a, b) => b.ts - a.ts).map(printRow).join("") || '<p class="mut">Noch keine Ausdrucke.</p>';
  return [
    ...S.persons.filter(p => has(nameId(p))).map(p => `<div class="row"><div><b>${esc(nameId(p))}</b></div>${btn("open", "Akte öffnen", p.id)}</div>`),
    ...S.prints.filter(x => has(x.code, T.de[x.type], nameId(person(x.personId)))).map(printRow),
    ...S.appointments.filter(a => has(a.code, a.anlass, a.bemerkung, nameId(person(a.personId)), doctor(a.doctorId)?.name)).map(apptRow),
    ...S.tasks.filter(t => has(t.code, t.titel, t.beachten, nameId(person(t.personId)))).map(taskRow),
    ...S.files.filter(f => has(f.name, f.kategorie, nameId(person(f.personId)))).map(f => `<div class="row"><div>${esc(f.kategorie)} · ${esc(nameId(person(f.personId)))} · ${esc(f.name)}</div>${btn("fileOpen", "Ansehen", f.id)}</div>`)
  ].join("") || '<p class="mut">Nichts gefunden.</p>';
}

function draw() {
  if (!me || (gast && unsub.length < 3)) return;
  const y = scrollY, focus = document.activeElement?.id === "search";
  $("#app").innerHTML = `${B.DEMO ? '<div class="demo">DEMO – Daten verschwinden beim Neuladen</div>' : ""}<header><b>FAMILIENAKTE</b><div class="acts"><span>${esc(me)}</span>${btn("logout", "Abmelden")}</div></header>
    <nav>${TABS.filter(([k]) => !gast || k === "appts" || k === "doctors").map(([k, l]) => `<button data-tab="${k}" class="${view === k ? "on" : ""}">${l}</button>`).join("")}</nav><main>${VIEWS[gast && view !== "doctors" ? "appts" : view]()}</main>`;
  if (focus) { const i = $("#search"); i.focus(); i.setSelectionRange(q.length, q.length); }
  scrollTo(0, y);
}

/* ---------- Formulare ---------- */
const PERSON = [["vorname", "Vorname"], ["nachname", "Nachname"], ["geburtsdatum", "Geburtsdatum", "date"], ["geburtsort", "Geburtsort"], ["staat", "Staatsangehörigkeit"],
  ["strasse", "Straße, Hausnr."], ["plz", "PLZ"], ["ort", "Ort"], ["land", "Land"], ["adresseAusland", "Adresse im Ausland", "area"], ["telefon", "Telefon"], ["email", "E-Mail"],
  ["passNr", "Passnummer"], ["passBis", "Pass gültig bis", "date"], ["ausweisNr", "Personalausweisnummer"], ["ausweisBis", "Ausweis gültig bis", "date"],
  ["kasse", "Krankenkasse"], ["kvNr", "Krankenversicherungsnummer"], ["rvNr", "Rentenversicherungsnummer"], ["steuerId", "Steuer-ID"], ["notfall", "Notfallkontakt", "area"], ["sonstiges", "Sonstiges (z. B. Medikamente, Allergien)", "area"]];
const DOCTOR = [["name", "Name / Praxis"], ["fach", "Fachrichtung"], ["strasse", "Straße, Hausnr."], ["plz", "PLZ"], ["ort", "Ort"], ["telefon", "Telefon"], ["fax", "Fax"], ["email", "E-Mail"], ["zeiten", "Sprechzeiten", "area"], ["notiz", "Notiz", "area"]];
const PHRASES = {
  anlass: [["Kontrolluntersuchung", "Kontroll mjekësor"], ["Blutabnahme", "Analiza e gjakut"], ["Rezept abholen", "Marrja e recetës"], ["Impfung", "Vaksinim"], ["Zahnarztkontrolle", "Kontroll te dentisti"], ["Augenkontrolle", "Kontroll i syve"]],
  bemerkung: [["Nüchtern kommen (nichts essen)", "Eja esëll (pa ngrënë)"], ["Versichertenkarte mitbringen", "Merr me vete kartelën e sigurimit shëndetësor"], ["Medikamentenplan mitbringen", "Merr me vete listën e barnave"], ["Überweisung mitbringen", "Merr me vete udhëzimin e mjekut"], ["10 Minuten früher da sein", "Eja 10 minuta më herët"]]
};

function field([k, l, type = "text", opts], v = "") {
  const wide = type === "area" ? "full" : "";
  const input = type === "area" ? `<textarea name="${k}">${esc(v)}</textarea>`
    : type === "select" ? `<select name="${k}">${opts.map(([val, t]) => `<option value="${esc(val)}" ${val === v ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`
    : `<input name="${k}" type="${type}" value="${esc(v)}">`;
  return `<div class="${wide}"><label>${l}</label>${input}</div>`;
}
function form(title, fields, data, onSave, onDelete, extra = "") {
  $("#modal").innerHTML = `<div class="shade"><form class="box"><h3>${title}</h3><div class="form">${fields.map(f => field(f, data[f[0]] ?? "")).join("")}${extra}</div>
    <div class="bar" style="margin-top:16px"><div>${onDelete ? '<button type="button" class="btn del" data-x="del">Löschen</button>' : ""}</div><div class="acts"><button type="button" class="btn" data-x="close">Abbrechen</button><button class="btn pri">Speichern</button></div></div></form></div>`;
  const f = $("#modal form");
  f.onsubmit = async e => {
    e.preventDefault();
    f.querySelector(".pri").disabled = true;
    try { await onSave(Object.fromEntries([...new FormData(f)].filter(([, v]) => typeof v === "string"))); close(); }
    catch (err) { fail(err); f.querySelector(".pri").disabled = false; }
  };
  f.onclick = async e => {
    const x = e.target.dataset.x, ph = e.target.dataset.ph;
    if (x === "close") close();
    if (x === "del" && confirm("Wirklich löschen?")) { try { await onDelete(); close(); } catch (err) { fail(err); } }
    if (ph) {
      const [k, i] = ph.split("|"), [de, sq] = PHRASES[k][i];
      [[k, de], [k + "Sq", sq]].forEach(([n, t]) => { const el = f.elements[n]; el.value = el.value ? `${el.value}, ${t}` : t; });
    }
  };
}
const close = () => $("#modal").innerHTML = "";
const chips = k => `<div class="full chips">${PHRASES[k].map((p, i) => `<button type="button" data-ph="${k}|${i}">+ ${esc(p[0])}</button>`).join("")}</div>`;
const personOpts = () => S.persons.map(p => [p.id, full(p)]);

function editSimple(c, fields, id, title, more = {}) {
  const old = S[c].find(x => x.id === id) || {};
  form(title, fields, old, d => B.save(c, id || B.newId(c), { ...d, ...more }), id && (() => B.remove(c, id)));
}
function editAppt(arg) {
  const [id, pid] = arg.split("|"), old = S.appointments.find(x => x.id === id) || { personId: pid || S.persons[0]?.id, status: "offen", datum: today() };
  if (!S.persons.length) return toast("Bitte zuerst eine Person anlegen");
  const fields = [["personId", "Person", "select", personOpts()], ["doctorId", "Arzt", "select", [["", "– kein Arzt –"], ...S.doctors.map(d => [d.id, d.name])]],
    ["datum", "Datum", "date"], ["zeit", "Uhrzeit", "time"], ["status", "Status", "select", [["offen", "offen"], ["erledigt", "erledigt"], ["abgesagt", "abgesagt"]]]];
  const extra = field(["anlass", "Anlass (Deutsch)"], old.anlass) + field(["anlassSq", "Anlass (Albanisch)"], old.anlassSq) + chips("anlass")
    + field(["bemerkung", "Bemerkungen (Deutsch)", "area"], old.bemerkung) + field(["bemerkungSq", "Bemerkungen (Albanisch)", "area"], old.bemerkungSq) + chips("bemerkung");
  form(id ? "Termin bearbeiten" : "Neuer Termin", fields, old, d => B.save("appointments", id || B.newId("appointments"), { ...d, personName: full(person(d.personId)), code: old.code || code("TE") }), id && (() => B.remove("appointments", id)), extra);
}
function editTask(arg) {
  const [id, pid] = arg.split("|"), old = S.tasks.find(x => x.id === id) || { personId: pid || "" };
  form(id ? "Aufgabe bearbeiten" : "Neue Aufgabe", [["titel", "Aufgabe (Deutsch), z. B. Termin machen für …"], ["titelSq", "Aufgabe (Albanisch)"],
    ["personId", "Person", "select", [["", "allgemein"], ...personOpts()]], ["frist", "Frist", "date"], ["beachten", "Zu beachten (Deutsch)", "area"], ["beachtenSq", "Zu beachten (Albanisch)", "area"]],
    old, d => { if (!d.titel.trim()) throw new Error("Aufgabe fehlt"); return B.save("tasks", id || B.newId("tasks"), { ...d, done: !!old.done, code: old.code || code("AU") }); }, id && (() => B.remove("tasks", id)));
}
function editPerson(id) {
  const old = person(id) || {};
  form(id ? "Person bearbeiten" : "Neue Person", PERSON, old, async d => { const nid = id || B.newId("persons"); if (!d.vorname.trim() || !d.nachname.trim()) throw new Error("Vor- und Nachname fehlen"); await B.save("persons", nid, { ...d, pid: old.pid || newPid(d.vorname, d.nachname) }); sel = nid; view = "persons"; draw(); },
    id && (async () => {
      for (const f of S.files.filter(f => f.personId === id)) await deleteFile(f);
      for (const c of ["appointments", "tasks", "prints"]) for (const x of S[c].filter(x => x.personId === id)) await B.remove(c, x.id);
      sel = null; await B.remove("persons", id);
    }));
}

/* ---------- Dateien (Stücke in Firestore, da Cloud Storage nicht kostenlos ist) ---------- */
const CHUNK = 700000, MAXFILE = 5 * 1024 * 1024;
const readURL = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
async function shrink(file, max, quality) {
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url; await img.decode();
    const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas");
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", quality);
  } finally { URL.revokeObjectURL(url); }
}
function upload(pid) {
  form("Dokument hochladen", [["kategorie", "Art", "select", ["Personalausweis", "Reisepass", "Krankenversicherungskarte", "Arztbrief", "Vollmacht", "Sonstiges"].map(x => [x, x])], ["gueltig", "Gültig bis (optional)", "date"]], {},
    async d => {
      const file = $("#modal input[type=file]").files[0];
      if (!file) throw new Error("Keine Datei gewählt");
      const isImg = file.type.startsWith("image/");
      if (!isImg && file.type !== "application/pdf") throw new Error("Nur Bilder oder PDF");
      if (!isImg && file.size > MAXFILE) throw new Error("PDF größer als 5 MB");
      const data = isImg ? await shrink(file, 1800, .82) : await readURL(file);
      const id = B.newId("files"), n = Math.ceil(data.length / CHUNK);
      for (let i = 0; i < n; i++) await B.save("chunks", `${id}_${i}`, { data: data.slice(i * CHUNK, (i + 1) * CHUNK) });
      await B.save("files", id, { ...d, personId: pid, name: file.name, size: Math.round(data.length * .75), chunks: n, datum: today(), von: me });
    }, null, `<div class="full"><label>Foto oder PDF (Vorder- und Rückseite einzeln)</label><input type="file" accept="image/*,application/pdf"></div>`);
}
async function fileData(f) {
  let s = "";
  for (let i = 0; i < f.chunks; i++) s += (await B.getDocData("chunks", `${f.id}_${i}`)).data;
  return s;
}
async function openFile(id) {
  const f = S.files.find(x => x.id === id);
  const data = await fileData(f), blob = await (await fetch(data)).blob(), url = URL.createObjectURL(blob);
  const isImg = blob.type.startsWith("image/");
  $("#modal").innerHTML = `<div class="shade"><div class="box"><div class="bar"><h3>${esc(f.kategorie)}</h3><button class="btn" data-x>Schließen</button></div>
    ${isImg ? `<img class="full" src="${url}" alt="">` : "<p>PDF-Dokument</p>"}<p><a class="btn pri" href="${url}" ${isImg ? `download="${esc(f.kategorie)}.jpg"` : `target="_blank" download="${esc(f.name)}"`}>Herunterladen</a></p></div></div>`;
  $("#modal [data-x]").onclick = () => { URL.revokeObjectURL(url); close(); };
}
async function deleteFile(f) {
  for (let i = 0; i < f.chunks; i++) await B.remove("chunks", `${f.id}_${i}`);
  await B.remove("files", f.id);
}

/* ---------- Ausdrucke ---------- */
function buildPrint(type, lang, pid, onlyTask) {
  const p = person(pid), t = T[lang];
  const tx = (o, k) => lang === "sq" ? (o[k + "Sq"] || o[k] || "") : (o[k] || "");
  let rows = [], missing = 0;
  const count = (o, keys) => { if (lang === "sq" && keys.some(k => o[k] && !o[k + "Sq"])) missing++; };
  if (type === "appts") rows = S.appointments.filter(a => a.personId === pid && a.status === "offen" && a.datum >= today()).sort(byDate).map(a => {
    const d = doctor(a.doctorId) || {}; count(a, ["anlass", "bemerkung"]);
    return [dat(a.datum), esc(a.zeit), `<b>${esc(d.name)}</b><br>${esc(addr(d))}<br>${esc(d.telefon)}`, nl(tx(a, "anlass")), nl(tx(a, "bemerkung"))];
  });
  if (type === "tasks") rows = S.tasks.filter(x => onlyTask ? x.id === onlyTask : !x.done && (!pid || x.personId === pid)).sort(byDue).map(x => {
    count(x, ["titel", "beachten"]);
    return [dat(x.frist), `<b>${esc(tx(x, "titel"))}</b>${!pid && person(x.personId) ? `<br>${esc(full(person(x.personId)))}<br>${t.pid}: ${esc(person(x.personId).pid)}<br>${barSvg(person(x.personId).pid)}` : ""}<br><small>${esc(x.code)}</small>`, nl(tx(x, "beachten")), "☐"];
  });
  if (type === "sheet") rows = [[t.pid, p.pid], [t.addr, addr(p)], [t.phone, p.telefon], [t.born, dat(p.geburtsdatum)], [t.kv, p.kvNr], [t.ins, p.kasse], [t.pass, p.passNr], [t.passV, dat(p.passBis)], [t.id, p.ausweisNr], [t.idV, dat(p.ausweisBis)]].map(r => [`<b>${r[0]}</b>`, esc(r[1])]);
  if (type === "docs") rows = S.doctors.map(d => [`<b>${esc(d.name)}</b><br>${esc(d.fach)}`, esc(addr(d)), [d.telefon && "Tel. " + esc(d.telefon), d.fax && "Fax " + esc(d.fax), esc(d.email)].filter(Boolean).join("<br>")]);
  const snap = p ? Object.fromEntries(["vorname", "nachname", "pid", "geburtsdatum", "kvNr", "kasse"].map(k => [k, p[k] || ""])) : null;
  return { d: { code: code("DO"), type, lang, personId: pid || "", person: snap, rows, created: today() }, missing };
}
function showPrint(d, isNew, missing = 0) {
  const root = $("#preview");
  root.innerHTML = `<div class="ptools"><button class="btn pri" data-p="go">Drucken / als PDF</button><button class="btn" data-p="x">Schließen</button>
    <span>Skalierung 100 % · Kopf-/Fußzeilen aus${missing ? ` · ⚠ ${missing} Eintrag/Einträge ohne albanischen Text` : ""}</span></div><div id="pages"></div>`;
  renderPrint(d, $("#pages"));
  let saved = !isNew;
  root.querySelector(".ptools").onclick = async e => {
    const a = e.target.dataset.p;
    if (a === "x") root.innerHTML = "";
    if (a === "go") {
      window.print();
      // Zeilen als JSON speichern: Firestore erlaubt keine verschachtelten Listen
      if (!saved) { saved = true; try { await B.save("prints", B.newId("prints"), { ...d, rows: JSON.stringify(d.rows), ts: Date.now(), von: me }); } catch (err) { saved = false; fail(err); } }
    }
  };
}

/* ---------- Sicherung ---------- */
async function backup() {
  toast("Sicherung wird erstellt …");
  const out = Object.fromEntries(COLS.map(c => [c, S[c]]));
  out.chunks = [];
  for (const f of S.files) for (let i = 0; i < f.chunks; i++) out.chunks.push({ id: `${f.id}_${i}`, ...(await B.getDocData("chunks", `${f.id}_${i}`)) });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: "application/json" }));
  a.download = `familienakte-sicherung-${today()}.json`; a.click();
}
async function restore(file) {
  const data = JSON.parse(await file.text());
  if (!confirm("Sicherung einspielen? Gleiche Einträge werden überschrieben.")) return;
  for (const c of [...COLS, "chunks"]) for (const { id, ...d } of data[c] || []) await B.save(c, id, d);
  toast("Sicherung eingespielt");
}

/* ---------- Ereignisse ---------- */
const ACT = {
  logout: stop, back: () => { sel = null; draw(); }, open: id => { sel = id; view = "persons"; draw(); scrollTo(0, 0); },
  person: editPerson, appt: editAppt, task: editTask,
  doctor: id => {
    const old = { ...doctor(id), notiz: S.doctorNotes.find(n => n.id === id)?.notiz || "" };
    form("Arzt", DOCTOR, old, async ({ notiz, ...d }) => {
      const nid = id || B.newId("doctors");
      await B.save("doctors", nid, d); await B.save("doctorNotes", nid, { notiz });
    }, id && (async () => { await B.remove("doctorNotes", id); await B.remove("doctors", id); }));
  },
  lock: () => B.save("access", "agush", { locked: !access.locked }),
  pinReset: () => B.save("access", "agush", { pinChanged: false }),
  note: id => editSimple("notes", [["titel", "Titel"], ["text", "Notiz", "area"]], id, "Interne Notiz", { von: me, ts: Date.now() }),
  apptDone: id => B.save("appointments", id, { status: "erledigt" }),
  taskToggle: id => B.save("tasks", id, { done: !S.tasks.find(t => t.id === id).done }),
  upload, fileOpen: openFile,
  fileDel: async id => { if (confirm("Dokument löschen?")) await deleteFile(S.files.find(f => f.id === id)); },
  print: arg => { const [type, lang, pid] = arg.split("|"); const r = buildPrint(type, lang, pid); showPrint(r.d, true, r.missing); },
  printTask: id => {
    const x = S.tasks.find(t => t.id === id);
    form("Aufgabe drucken", [["lang", "Sprache", "select", [["de", "Deutsch"], ["sq", "Albanisch"]]]], {}, async d => { const r = buildPrint("tasks", d.lang, x.personId, id); setTimeout(() => showPrint(r.d, true, r.missing)); });
    $("#modal .pri").textContent = "Vorschau";
  },
  reprint: id => { const x = S.prints.find(p => p.id === id); showPrint({ ...x, rows: JSON.parse(x.rows) }, false); },
  printDel: async id => { if (confirm("Ausdruck aus dem Archiv löschen?")) await B.remove("prints", id); },
  backup
};
$("#app").addEventListener("click", async e => {
  if (!me) return;
  const tab = e.target.closest("[data-tab]");
  if (tab) { view = tab.dataset.tab; sel = null; draw(); return; }
  const b = e.target.closest("[data-act]");
  if (b && (!gast || b.dataset.act === "logout")) try { await ACT[b.dataset.act](b.dataset.id); } catch (err) { fail(err); }
});
$("#app").addEventListener("input", e => { if (e.target.id === "search") { q = e.target.value; $("#results").innerHTML = results(); } });
$("#app").addEventListener("change", async e => {
  const t = e.target, f = t.files?.[0]; if (!f || gast) return;
  try {
    if (t.dataset.photo) await B.save("persons", t.dataset.photo, { foto: await shrink(f, 500, .82) });
    if ("restore" in t.dataset) await restore(f);
  } catch (err) { fail(err); }
});

B.init().then(() => loginView()).catch(e => { $("#app").innerHTML = `<main>Start fehlgeschlagen: ${esc(e.message)}</main>`; });
