// Lucinda · pagina del collega, aperta dall'email. Aprirla non conferma niente: serve scegliere e premere il pulsante
// (alcuni antivirus aprono da soli i link delle email). Testi solo con textContent.
(function () {
  'use strict';
  const CODICE = location.hash.slice(1), C = window.CONFIG, box = document.getElementById('c');
  let V = null, modo = 'scegli', scelto = null, cc = new Set(), nuovi = [], occupato = false, testo = '';
  function el(tag, p, ...figli) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(p || {})) { if (v === undefined || v === null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (['disabled', 'checked', 'selected', 'value'].includes(k)) e[k] = v; else e.setAttribute(k, v === true ? '' : String(v)); }
    for (const f of figli.flat(Infinity)) if (f || f === 0) e.append(f); return e;
  }
  const chiama = window.LUCINDA_CHIAMA || (async corpo => {
    const r = await fetch(C.SUPABASE_URL + '/functions/v1/crm-lucinda', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: C.PUBLISHABLE_KEY }, body: JSON.stringify(corpo), referrerPolicy: 'no-referrer', credentials: 'omit' });
    const j = await r.json().catch(() => null); if (!r.ok || !j) throw new Error((j && j.errore) || 'rete'); return j;
  });
  const SETT = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'], MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const D = g => new Date(g + 'T12:00:00Z'), ora = m => Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'), giorno = g => SETT[D(g).getUTCDay()] + ' ' + D(g).getUTCDate() + ' ' + MESI[D(g).getUTCMonth()], slot = y => giorno(y.g) + ', ' + ora(y.da) + '–' + ora(y.da + V.durata);
  const nome = k => (V.persone.find(p => p.chiave === k) || {}).nome || '', elenco = l => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1]);
  const AVVISI = { gia_gestita: 'La richiesta è già stata gestita: questo è lo stato di adesso.', non_piu_tua: 'La richiesta nel frattempo è passata a un\'altra persona.', scelta_non_valida: 'Uno degli orari non va bene: serve un giorno lavorativo nelle prossime due settimane, fra le 8 e le 20.' };
  async function manda(azione) {
    if (occupato) return; occupato = true; box.querySelectorAll('button,input,select,textarea').forEach(x => { x.disabled = true; });
    let avviso = null;
    try { const r = await chiama({ op: 'collega', codice: CODICE, azione }); if (r.esito !== 'ok') return fermo(r.esito); V = r.vista; if (r.avviso) avviso = AVVISI[r.avviso] || 'Non è andata: riprova.'; else modo = 'scegli'; if (azione.op === 'apri') cc = new Set(V.cc); }
    catch (e) { if (!V) return fermo('rete'); avviso = e.message === 'troppe_richieste' ? 'Troppe richieste in poco tempo: riprova fra un minuto.' : 'Non riesco a collegarmi: riprova.'; }
    finally { occupato = false; }
    disegna(avviso);
  }
  function fermo(p) { const t = { non_trovato: ['Questo link non è più valido', 'Apri l\'ultima email ricevuta da Lucinda per questa richiesta.'], spenta: ['Lucinda non è attiva in questo momento', 'Contatta direttamente il cliente: i suoi dati sono nell\'email.'] }[p] || ['Non riesco a collegarmi', 'Controlla la connessione e ricarica la pagina.']; box.replaceChildren(el('h1', { text: t[0] }), el('p', { text: t[1] })); }
  const fatto = (t, ...altro) => [el('p', { class: 'fatto', role: 'status' }, el('span', { 'aria-hidden': 'true', text: '✓' }), t), ...altro];
  function partecipanti() {
    return el('fieldset', { class: 'sez' }, el('legend', { text: 'Chi altro partecipa' }), el('div', { class: 'part' }, V.persone.filter(p => p.chiave !== V.chi).map(p => el('label', {}, el('input', { type: 'checkbox', checked: cc.has(p.chiave), onchange: e => { e.target.checked ? cc.add(p.chiave) : cc.delete(p.chiave); } }), p.nome))));
  }
  function scegli() {
    return [el('div', { class: 'sez' }, el('h2', { text: 'Orari proposti' }), el('div', { class: 'ops', role: 'radiogroup', 'aria-label': 'Orari proposti' }, V.orari.map((y, i) => el('label', { class: 'op' }, el('input', { type: 'radio', name: 'orario', checked: scelto === i, onchange: () => { scelto = i; box.querySelector('#ok').disabled = false; } }), el('b', { text: slot(y) }), y.note.map(n => el('span', { class: 'pill warn', text: n })))))),
      partecipanti(), el('div', { class: 'riga' }, el('button', { type: 'button', class: 'b1', id: 'ok', disabled: scelto === null, onclick: () => manda({ op: 'conferma', i: scelto, cc: [...cc] }), text: 'Conferma e manda gli inviti' }), el('button', { type: 'button', class: 'b2', onclick: () => { modo = 'altri'; if (!nuovi.length) nuovi = [{ g: V.giorni[0].g, da: 600 }]; disegna(); }, text: 'Propongo altri orari' })),
      el('div', { class: 'sez riga' }, 'Non puoi seguirla?', el('select', { id: 'passa', 'aria-label': 'Passa a', onchange: e => { box.querySelector('#vai').disabled = !e.target.value; } }, el('option', { value: '', text: 'Passa a…' }), V.persone.filter(p => p.chiave !== V.chi).map(p => el('option', { value: p.chiave, text: p.nome }))), el('button', { type: 'button', class: 'b2 pic', id: 'vai', disabled: true, onclick: () => manda({ op: 'passa', a: box.querySelector('#passa').value }), text: 'Passa la richiesta' }))];
  }
  function altri() {
    const ore = []; for (let m = 480; m + V.durata <= 1200; m += 30) ore.push(m);
    return [el('div', { class: 'sez nuovi' }, el('h2', { text: 'Proponi da uno a tre orari' }), nuovi.map((y, i) => el('div', { class: 'riga' },
      el('select', { 'aria-label': 'Giorno ' + (i + 1), onchange: e => { y.g = e.target.value; } }, V.giorni.map(x => el('option', { value: x.g, selected: x.g === y.g, text: giorno(x.g) + (x.note.length ? ' (' + x.note.join(', ') + ')' : '') }))),
      el('select', { 'aria-label': 'Ora ' + (i + 1), onchange: e => { y.da = Number(e.target.value); } }, ore.map(m => el('option', { value: m, selected: m === y.da, text: ora(m) + '–' + ora(m + V.durata) }))),
      nuovi.length > 1 ? el('button', { type: 'button', class: 'x', 'aria-label': 'Togli orario ' + (i + 1), onclick: () => { nuovi.splice(i, 1); disegna(); }, text: '×' }) : null)),
      nuovi.length < 3 ? el('button', { type: 'button', class: 'lk', onclick: () => { const u = nuovi[nuovi.length - 1], g = V.giorni.map(x => x.g); nuovi.push({ g: g[Math.min(g.indexOf(u.g) + 1, g.length - 1)], da: u.da }); disegna(); }, text: 'Aggiungi un orario' }) : null,
      el('label', { for: 'msg', text: 'Due parole per il cliente (facoltative)' }), el('textarea', { id: 'msg', rows: 2, maxlength: 300, value: testo, oninput: e => { testo = e.target.value; } })),
      partecipanti(), el('div', { class: 'riga' }, el('button', { type: 'button', class: 'b1', onclick: () => manda({ op: 'proponi', slot: nuovi, messaggio: testo, cc: [...cc] }), text: 'Manda la proposta' }), el('button', { type: 'button', class: 'b2', onclick: () => { modo = 'scegli'; disegna(); }, text: 'Torna ai suoi orari' }))];
  }
  function stato() {
    if (V.prendere) return [el('p', {}, 'L\'evento è oggi o domani. Quando la prendi in carico, i promemoria si fermano.'), el('button', { type: 'button', class: 'b1', onclick: () => manda({ op: 'prendi' }), text: 'La prendo in carico' })];
    if (V.puo) return modo === 'altri' ? altri() : scegli();
    if (V.stato === 'inviata') return [el('p', { text: 'La segue ' + V.ora_a + '.' })];
    if (V.stato === 'confermata') return fatto('Call confermata: ' + slot(V.confermato), el('p', { text: 'Con ' + elenco([V.ora_a, ...V.cc.map(nome)]) + '. Gli inviti sono partiti, nota e attività sono in Pipedrive.' }), V.meet && /^https:\/\/meet\.google\.com\//.test(V.meet) ? el('p', {}, el('a', { href: V.meet, target: '_blank', rel: 'noopener noreferrer', text: 'Stanza Google Meet' })) : null);
    if (V.stato === 'controproposta') return fatto('Proposta mandata: ' + V.cliente, el('ul', { class: 'tre' }, V.proposti.map(y => el('li', { text: slot(y) }))), el('p', { class: 'nota', text: 'Quando sceglie arriva l\'invito a tutti.' }));
    if (V.stato === 'presa') return fatto('In carico a ' + V.ora_a);
    if (V.stato === 'richiamata') return [el('p', {}, V.cliente + ' aspetta una telefonata al numero ', el('b', { text: V.telefono || '' }), '.')];
    if (V.stato === 'annullata') return [el('p', { text: V.cliente + ' ha annullato la richiesta. Non devi fare niente.' })];
    return [el('p', { text: V.cliente + ' sta ancora scrivendo a Lucinda: se manda nuovi orari arriva un\'altra email.' })];
  }
  function disegna(avviso) {
    const d = [['Evento', V.evento ? V.evento.la + (V.evento.g ? ', ' + giorno(V.evento.g) : '') : ''], ['Come rivolgersi', V.tono === 'tu' ? 'preferisce il tu' : 'con il lei'], ['Durata', V.durata + ' minuti'], ['Telefono', V.telefono || ''], ['Perché a te', V.mia ? V.perche : '']].filter(x => x[1]);
    box.replaceChildren(...[V.prova ? el('p', { class: 'prova-n', text: 'Prova interna' }) : null, avviso ? el('p', { class: 'errore', role: 'alert', text: avviso }) : null,
      el('div', {}, el('h1', { text: V.cliente + (V.azienda ? ' · ' + V.azienda : '') }), el('div', { class: 'riga' }, V.etichetta ? el('span', { class: 'pill acc', text: V.etichetta }) : null, V.email ? el('a', { href: 'mailto:' + V.email, text: V.email }) : null, el('a', { href: 'https://' + C.PIPEDRIVE_ACCOUNT + '.pipedrive.com/deal/' + V.deal_id, target: '_blank', rel: 'noopener noreferrer', text: 'Deal in Pipedrive' }))),
      el('p', { text: V.riassunto }), V.nota.testo ? el('p', { text: V.nota.testo }) : null, V.nota.punti.length ? el('div', {}, el('h2', { text: 'Nella call' }), el('ul', { class: 'tre' }, V.nota.punti.map(t => el('li', { text: t })))) : null,
      V.parole.length ? el('blockquote', {}, el('span', { class: 'nota', text: 'Con le sue parole' }), V.parole.map(t => el('div', { text: t }))) : null, el('dl', { class: 'dati' }, d.map(([a, z]) => el('div', {}, el('dt', { text: a }), el('dd', { text: z })))),
      el('div', { class: 'c0' }, stato())].filter(Boolean));
  }
  if (!/^[A-Za-z0-9_-]{43}$/.test(CODICE)) fermo('non_trovato'); else manda({ op: 'apri' });
})();
