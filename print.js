// Ausdrucke: A4 mit Faltmarken (DIN 5008: 105/210 mm, Lochmarke 148,5 mm), Barcode, DE oder SQ
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const nl = s => esc(s).replace(/\n/g, "<br>");
export const dat = d => d ? d.split("-").reverse().join(".") : "";

export const T = {
  de: { appts: "Terminübersicht", tasks: "Aufgabenblatt", sheet: "Stammblatt", docs: "Ärzteliste", name: "Name, Vorname", born: "Geburtsdatum", kv: "Krankenversicherungsnr.", ins: "Krankenkasse", addr: "Anschrift",
        date: "Datum", time: "Uhrzeit", doc: "Arzt", reason: "Anlass", note: "Bemerkungen", due: "Frist", task: "Aufgabe", care: "Zu beachten", done: "Erledigt", field: "Angabe", value: "Inhalt", contact: "Kontakt",
        created: "Erstellt am", page: "Seite", of: "von", none: "Keine Einträge",
        pid: "Personen-ID", pass: "Passnummer", passV: "Pass gültig bis", id: "Ausweisnummer", idV: "Ausweis gültig bis", phone: "Telefon" },
  sq: { appts: "Pasqyra e termineve", tasks: "Lista e detyrave", sheet: "Të dhënat personale", docs: "Lista e mjekëve", name: "Mbiemri, emri", born: "Data e lindjes", kv: "Nr. i sigurimit shëndetësor", ins: "Sigurimi shëndetësor", addr: "Adresa",
        date: "Data", time: "Ora", doc: "Mjeku", reason: "Arsyeja", note: "Vërejtje", due: "Afati", task: "Detyra", care: "Çka duhet pasur kujdes", done: "E kryer", field: "E dhëna", value: "Përmbajtja", contact: "Kontakti",
        created: "Krijuar më", page: "Faqja", of: "nga", none: "Nuk ka shënime",
        pid: "ID-ja personale", pass: "Numri i pasaportës", passV: "Pasaporta vlen deri", id: "Nr. i letërnjoftimit", idV: "Letërnjoftimi vlen deri", phone: "Telefoni" }
};

export const barSvg = c => `<svg class="pidbc" data-code="${esc(c)}"></svg>`;
const bars = el => window.JsBarcode && el.querySelectorAll(".pidbc:empty").forEach(s => window.JsBarcode(s, s.dataset.code, { format: "CODE128", height: 40, width: 1.6, fontSize: 12, margin: 0 }));

// d = { code, type, lang, person, rows:[[html,...]], created }
const COLS = {
  appts: [["date", 14], ["time", 9], ["doc", 30], ["reason", 20], ["note", 27]],
  tasks: [["due", 13], ["task", 30], ["care", 47], ["done", 10]],
  sheet: [["field", 35], ["value", 65]],
  docs:  [["doc", 35], ["addr", 35], ["contact", 30]]
};

export function render(d, root) {
  const t = T[d.lang], p = d.person, cols = COLS[d.type];
  const info = p ? `<b>${esc(p.nachname)}, ${esc(p.vorname)}</b><br>${t.pid}: <b>${esc(p.pid)}</b><br>${t.born}: ${dat(p.geburtsdatum)}<br>${t.kv}: ${esc(p.kvNr)}<br>${t.ins}: ${esc(p.kasse)}` : "";
  const thead = `<colgroup>${cols.map(c => `<col style="width:${c[1]}%">`).join("")}</colgroup><tr>${cols.map(c => `<th>${t[c[0]]}</th>`).join("")}</tr>`;
  const rows = d.rows.length ? d.rows.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join("")}</tr>`) : [`<tr><td colspan="${cols.length}">${t.none}</td></tr>`];
  const pages = [];
  const newPage = () => {
    const el = document.createElement("div");
    el.className = "page";
    el.innerHTML = `<i class="mark" style="top:105mm"></i><i class="mark hole" style="top:148.5mm"></i><i class="mark" style="top:210mm"></i>
      <div class="phead"><div><h1>${t[d.type]}</h1>${info}</div>${p?.pid ? `<div class="pidbox"><small>${t.pid}</small>${barSvg(p.pid)}</div>` : ""}<div style="text-align:right"><svg class="bc"></svg><div>${t.created}: ${dat(d.created)}</div></div></div>
      <table>${thead}</table><div class="pfoot"><span>${esc(d.code)}</span><span class="pn"></span></div>`;
    root.appendChild(el); bars(el); pages.push(el); return el;
  };
  let page = newPage(), zoom = page.getBoundingClientRect().height / page.offsetHeight || 1;
  for (const r of rows) {
    const tb = page.querySelector("table");
    tb.insertAdjacentHTML("beforeend", r);
    const tr = tb.rows[tb.rows.length - 1];
    bars(tr);
    const limit = page.getBoundingClientRect().bottom - (page.querySelector(".pfoot").offsetHeight + 40) * zoom;
    if (tr.getBoundingClientRect().bottom > limit && tb.rows.length > 2) { page = newPage(); page.querySelector("table").appendChild(tr); }
  }
  pages.forEach((el, i) => {
    el.querySelector(".pn").textContent = `${t.page} ${i + 1} ${t.of} ${pages.length}`;
    if (window.JsBarcode) window.JsBarcode(el.querySelector(".bc"), d.code, { format: "CODE128", height: 40, width: 1.6, fontSize: 12, margin: 0 });
  });
}
