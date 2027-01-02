// Lucinda · pagina del cliente. Disegna quello che manda la funzione crm-lucinda e rimanda scelte e frasi: qui non si
// decide niente. I testi arrivano da fuori: si scrivono solo con textContent.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), CODICE = location.hash.slice(1), C = window.CONFIG;
  let versione = 0, V = null, occupato = false, visti = 0, cal = null;
  function el(tag, p, ...figli) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(p || {})) { if (v === undefined || v === null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'disabled' || k === 'selected') e[k] = v; else e.setAttribute(k, v === true ? '' : String(v)); }
    for (const f of figli.flat(Infinity)) if (f || f === 0) e.append(f); return e;
  }
  const chiama = window.LUCINDA_CHIAMA || (async corpo => {
    const r = await fetch(C.SUPABASE_URL + '/functions/v1/crm-lucinda', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: C.PUBLISHABLE_KEY }, body: JSON.stringify(corpo), referrerPolicy: 'no-referrer', credentials: 'omit' });
    const j = await r.json().catch(() => null); if (!r.ok || !j) throw new Error((j && j.errore) || 'rete'); return j;
  });
  const SETT = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'], MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const D = g => new Date(g + 'T12:00:00Z'), ora = m => Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'), giorno = g => SETT[D(g).getUTCDay()] + ' ' + D(g).getUTCDate() + ' ' + MESI[D(g).getUTCMonth()];
  const slot = (y, d) => giorno(y.g) + ', ' + ora(y.da) + '–' + ora(y.da + d), iniziali = n => n.split(' ').map(x => x[0]).join('').slice(0, 2), F = (lei, tu) => (V.tono === 'tu' ? tu : lei);
  const avatar = (k, n) => el('span', { class: 'av av-' + k, 'aria-hidden': 'true', text: iniziali(n) });
  const b = (cls, testo, tocco, altro) => el('button', { type: 'button', class: cls, onclick: () => manda({ op: 'tocca', tocco }), ...(altro || {}) }, testo);
  const lista = (l, d) => el('ul', { class: 'tre' }, l.map(y => el('li', { text: slot(y, d) })));

  const ERRORI = { aggiornata: 'La pagina era rimasta indietro: ora è aggiornata.', scelta_non_valida: 'Quella scelta non è più disponibile. Queste sono quelle di adesso.', troppi_messaggi: 'Per questa richiesta abbiamo scritto molto: usi i pulsanti qui sopra, oppure risponda all\'email di chi la segue.', testo_non_valido: 'Il messaggio è troppo lungo: basta una frase.', troppe_richieste: 'Troppi messaggi in poco tempo. Riprovi fra un minuto.', troppe_conversazioni: 'Per oggi ha già aperto molte richieste. Riprovi domani.' };
  async function manda(corpo, testo) {
    if (occupato) return; occupato = true; attesa(true, testo);
    let errore = null;
    try {
      const r = await chiama({ ...corpo, codice: CODICE, versione });
      if (r.esito !== 'ok') return fermo(r.esito);
      if (r.vista.passo !== (V && V.passo) || corpo.op === 'apri') cal = null;
      versione = r.versione; V = r.vista; $('prova').hidden = !r.prova; if (r.avviso) errore = ERRORI[r.avviso] || null; V.ancora = r.puoRicominciare;
    } catch (e) { errore = ERRORI[e.message] || 'Non riesco a collegarmi. Controlli la connessione e riprovi.'; if (testo) $('testo').value = testo; if (!V) return fermo('rete'); }
    finally { occupato = false; attesa(false); }
    disegna(errore);
  }
  function attesa(si, testo) {
    $('luce').classList.toggle('pensa', si); $('manda').disabled = si; if (!si) return;
    const m = $('msgs'); m.querySelectorAll('.azioni').forEach(x => x.remove()); if (testo) m.append(el('p', { class: 'm tu nuovo', text: testo }));
    if (V) m.append(el('p', { class: 'm scrive' }, el('i'), el('i'), el('i'), el('span', { text: 'Lucinda sta scrivendo' }))); m.scrollTop = m.scrollHeight;
  }
  function fermo(perche) {
    $('modulo').hidden = true; $('frase').hidden = true; document.querySelector('.pie').hidden = true;
    const t = { non_trovato: ['Questo link non è valido', 'Controlli di averlo copiato per intero, oppure risponda all\'email con cui l\'ha ricevuto.'], scaduto: ['Questo link è scaduto', 'Risponda all\'email con cui l\'ha ricevuto: gliene mandiamo uno nuovo.'], spenta: ['Lucinda non è attiva in questo momento', 'Per fissare una call risponda all\'email con cui ha ricevuto il link.'] }[perche] || ['Non riesco a collegarmi', 'Controlli la connessione e ricarichi la pagina.'];
    $('msgs').replaceWith(el('div', { class: 'fermo', id: 'msgs' }, el('h2', { text: t[0] }), el('p', { text: t[1] }), perche === 'rete' ? el('button', { type: 'button', class: 'b1', onclick: () => location.reload(), text: 'Ricarica' }) : null));
  }

  function disegnaFrase() {
    const p = el('p');
    for (const z of V.frase) {
      if (z.durata) p.append(el('span', { class: 'pi dur' }, z.t, el('select', { 'aria-label': 'Durata della call', onchange: e => manda({ op: 'tocca', tocco: { az: 'durata', v: Number(e.target.value) } }) }, V.durate.map(d => el('option', { value: d.v, selected: d.v === V.durata, text: d.t })))));
      else if (z.x) p.append(el('button', { type: 'button', class: 'pi', title: 'Cambia', onclick: () => manda({ op: 'tocca', tocco: { az: 'cambia', v: z.x } }) }, z.t));
      else p.append(z.tipo === 'pieno' ? el('b', { text: z.t }) : z.tipo ? el('span', { class: 'vu' + (z.tipo === 'ora' ? ' ora' : ''), text: z.t }) : z.t);
    }
    $('frase').replaceChildren(p); $('frase').hidden = false;
  }
  function persona(p, azioni) {
    return el('div', { class: 'scheda urg' }, el('div', { class: 'riga' }, avatar(p.chiave, p.nome), el('div', {}, el('b', { text: p.nome }), el('div', { class: 'nota', text: p.ruolo }))),
      p.tel ? el('a', { class: 'tel', href: 'tel:' + p.tel.replace(/[^\d+]/g, ''), text: p.tel }) : null, p.email ? el('p', { class: 'nota' }, el('a', { href: 'mailto:' + p.email, text: p.email })) : null, el('div', { class: 'az' }, azioni));
  }
  function orari() {
    const p = V.pick, d = V.durata;
    if (p.modo === 'proposta') return el('div', { class: 'scheda orari' }, el('ul', { class: 'proposti' }, p.sel.map((y, i) => el('li', {}, slot(y, d), b('lk', 'Cambia', { az: 'or-cambia', i }, { 'aria-label': 'Cambia ' + slot(y, d) })))),
      p.ok ? b('b1', 'Vanno bene questi tre', { az: 'or-ok' }) : null, b('lk sotto', 'Guarda il calendario', { az: 'or-cal' }));
    if (p.modo !== 'calendario') return el('div', { class: 'scelte' }, b('sc', F('Mi proponga lei tre orari', 'Proponimi tu tre orari'), { az: 'or-proponi' }), b('sc', 'Guardo il calendario', { az: 'or-cal' }));
    cal = cal || { sel: p.sel.map(y => ({ ...y })), g: null, pag: 0 };
    const gg = V.calendario, liberi = gg.filter(x => x.ore.length); if (!cal.g) cal.g = (cal.sel[0] || liberi[0] || gg[0]).g;
    const box = el('div', { class: 'scheda orari' }), rifa = () => { const n = orari(); box.replaceWith(n); return n; }, ha = (g, m) => cal.sel.findIndex(y => y.g === g && y.da === m), pagine = Math.ceil(gg.length / 5), g = gg.find(x => x.g === cal.g) || gg[0], tre = cal.sel.length === 3, dueGiorni = new Set(cal.sel.map(y => y.g)).size > 1;
    box.append(...[el('p', { class: 'nota', text: F('Scelga tre possibilità, in almeno due giorni diversi. Ora italiana.', 'Scegli tre possibilità, in almeno due giorni diversi. Ora italiana.') }),
      el('div', { class: 'cal' }, el('div', { class: 'cal-g' },
        el('button', { type: 'button', class: 'fr', 'aria-label': 'Giorni precedenti', disabled: cal.pag === 0, onclick: () => { cal.pag--; rifa(); }, text: '‹' }),
        gg.slice(cal.pag * 5, cal.pag * 5 + 5).map(x => { const n = cal.sel.filter(y => y.g === x.g).length; return el('button', { type: 'button', class: 'gg' + (x.g === g.g ? ' on' : ''), disabled: !x.ore.length, 'aria-label': giorno(x.g) + (n ? ', ' + n + ' scelti' : x.ore.length ? '' : ', non disponibile'), 'aria-pressed': x.g === g.g ? 'true' : 'false', onclick: () => { cal.g = x.g; rifa(); } }, el('span', { text: SETT[D(x.g).getUTCDay()].slice(0, 3) }), el('b', { text: D(x.g).getUTCDate() }), el('span', { text: MESI[D(x.g).getUTCMonth()].slice(0, 3) }), n ? el('i', { text: n }) : null); }),
        el('button', { type: 'button', class: 'fr', 'aria-label': 'Giorni successivi', disabled: cal.pag >= pagine - 1, onclick: () => { cal.pag++; rifa(); }, text: '›' })),
      el('div', { class: 'cal-h', role: 'group', 'aria-label': giorno(g.g) }, g.ore.map(m => el('button', { type: 'button', class: 'hh' + (ha(g.g, m) >= 0 ? ' on' : ''), 'aria-pressed': ha(g.g, m) >= 0 ? 'true' : 'false', disabled: tre && ha(g.g, m) < 0, onclick: () => { const i = ha(g.g, m); if (i >= 0) cal.sel.splice(i, 1); else cal.sel.push({ g: g.g, da: m }); rifa().querySelector('.hh' + (i >= 0 ? '' : '.on'))?.focus({ preventScroll: true }); } }, ora(m))))),
      el('ul', { class: 'presi' }, [0, 1, 2].map(i => { const y = cal.sel[i]; return y ? el('li', {}, slot(y, V.durata), el('button', { type: 'button', 'aria-label': 'Togli ' + slot(y, V.durata), onclick: () => { cal.sel.splice(i, 1); rifa(); }, text: '×' })) : el('li', { class: 'vuoto', text: (i + 1) + 'ª possibilità' }); })),
      tre && !dueGiorni ? el('p', { class: 'avv', text: F('Scelga almeno un orario in un altro giorno: così è più facile trovarsi.', 'Scegli almeno un orario in un altro giorno: così è più facile trovarsi.') }) : null,
      el('button', { type: 'button', class: 'b1', disabled: !tre || !dueGiorni, onclick: () => manda({ op: 'tocca', tocco: { az: 'or-invia', slot: cal.sel } }), text: 'Vanno bene questi tre' }),
      cal.sel.length && !tre ? el('button', { type: 'button', class: 'lk sotto', onclick: () => manda({ op: 'tocca', tocco: { az: 'or-completa', slot: cal.sel } }), text: F('Aggiunga lei gli altri', 'Aggiungi tu gli altri') }) : null].filter(Boolean));
    return box;
  }
  // la nota che leggerà il collega: chi scrive la controlla prima di inviare la richiesta
  const notaBox = n => el('div', { class: 'scheda nota-c' }, el('b', { text: 'Nota per ' + n.per }), n.testo ? el('p', { text: n.testo }) : n.parole.map(t => el('p', { text: t })),
    n.punti.length ? [el('p', { class: 'nota', text: 'Nella call' }), el('ul', {}, n.punti.map((q, i) => { const mio = i - (n.punti.length - n.suoi); return el('li', {}, q, mio >= 0 ? b('x', '×', { az: 'punto-togli', i: mio }, { 'aria-label': 'Togli: ' + q }) : null); }))] : null, b('b1 largo', 'Invia la richiesta', { az: 'invia' }));
  function azioni() {
    const w = V.w, out = [];
    if (w === 'persona') out.push(persona(V.contatto, [b('b1 pic', F('Mi faccia richiamare', 'Fammi richiamare'), { az: 'richiamami' }), b('b2 pic', 'Continuo qui', { az: 'prosegui' })]));
    if (w === 'urgente') out.push(persona(V.contatto, [b('b1 pic', F('Mi faccia richiamare', 'Fammi richiamare'), { az: 'richiamami' }), b('b2 pic', 'Preferirei fissare una call', { az: 'urg-call' })]));
    if (w === 'vicino') out.push(persona(V.contatto, [b('b1 pic', 'Fissiamo una call', { az: 'vic-call' }), V.altra ? b('b2 pic', 'Preferisco ' + V.altra, { az: 'vic-altra' }) : null]));
    if (V.pick) out.push(orari());
    if (V.nota) out.push(notaBox(V.nota));
    if (V.scelte.length) out.push(el('div', { class: 'scelte' + (V.scelte.some(o => o.sub || o.chi) ? ' col' : V.passo === 'apre' ? ' apre' : '') }, V.scelte.map((o, i) => b('sc', [el('span', {}, o.t, o.sub ? el('small', { text: o.sub }) : null)], { az: 'scelta', i }))));
    if (V.stato === 'inviata') out.push(el('div', { class: 'scheda attesa' }, el('b', { text: 'In attesa di ' + V.attesa }), lista(V.slot, V.durata), el('p', { class: 'nota', text: F('La conferma arriva anche via email. Se vuole aggiungere qualcosa alla nota, lo scriva qui.', 'La conferma arriva anche via email. Se vuoi aggiungere qualcosa alla nota, scrivilo qui.') }), b('lk', 'Annulla la richiesta', { az: 'annulla' })));
    if (V.stato === 'controproposta') out.push(el('div', { class: 'scelte col' }, V.proposti.map((y, i) => b('sc forte', slot(y, V.durata), { az: 'contro', i })), b('sc', 'Nessuno va bene, ne propongo altri', { az: 'contro-no' }), b('sc', 'Preferirei una telefonata', { az: 'contro-tel' }), b('lk', 'Annulla la richiesta', { az: 'annulla' })));
    if (V.stato === 'confermata') { const y = V.confermato.slot; out.push(el('div', { class: 'scheda invito' }, el('div', { class: 'data', 'aria-hidden': 'true' }, el('span', { text: SETT[D(y.g).getUTCDay()].slice(0, 3) }), el('b', { text: D(y.g).getUTCDate() }), el('span', { text: MESI[D(y.g).getUTCMonth()].slice(0, 3) })),
      el('div', {}, el('b', { text: 'Call con ' + V.confermato.con.join(' e ') }), el('p', { text: slot(y, V.durata) }), el('p', { class: 'nota', text: 'Ora italiana. L\'invito per il calendario è nell\'email.' }), el('div', { class: 'az' }, V.confermato.meet && /^https:\/\/meet\.google\.com\//.test(V.confermato.meet) ? el('a', { class: 'b1 pic', href: V.confermato.meet, target: '_blank', rel: 'noopener noreferrer', text: 'Google Meet' }) : null, b('b2 pic', 'Sposta', { az: 'sposta' }), b('b2 pic', 'Annulla', { az: 'annulla' }))))); }
    if (V.ancora) out.push(el('div', { class: 'scelte' }, el('button', { type: 'button', class: 'sc', onclick: () => manda({ op: 'ricomincia' }), text: 'Vorrei organizzare un\'altra call' })));
    if (V.chiedeTono) out.push(el('p', { class: 'tono' }, 'Se preferisce, possiamo darci del tu. ', b('lk', 'Diamoci del tu', { az: 'tono', v: 'tu' })));
    if (V.tornaLei) out.push(el('p', { class: 'tono' }, 'Preferisci il lei? ', b('lk', 'Torniamo al lei', { az: 'tono', v: 'lei' })));
    return el('div', { class: 'azioni' }, out);
  }
  function disegna(errore) {
    disegnaFrase(); const m = $('msgs'); if (V.msgs.length < visti) visti = 0;
    const righe = V.msgs.map((x, i) => el('p', { class: 'm ' + x.da + (i >= visti && visti ? ' nuovo' : ''), text: x.t })), primo = righe.findIndex((_, i) => i >= visti && V.msgs[i].da === 'ai');
    const az = azioni(); m.replaceChildren(...righe, az, ...(errore ? [el('p', { class: 'errore', role: 'alert', text: errore })] : [])); visti = V.msgs.length;
    // si scende fino in fondo, ma senza far sparire l'inizio della risposta nuova
    const cima = primo > 0 ? righe[primo] : az; m.scrollTop = m.scrollHeight; if (visti && cima.offsetTop < m.scrollTop) m.scrollTop = cima.offsetTop - 12;
    $('modulo').hidden = false; $('testo').placeholder = V.ph; if (matchMedia('(min-width:700px) and (pointer:fine)').matches) $('testo').focus({ preventScroll: true });
  }
  $('modulo').addEventListener('submit', e => { e.preventDefault(); const t = $('testo').value.trim(); if (!t || occupato) return; $('testo').value = ''; manda({ op: 'scrivi', testo: t }, t); });
  if (!/^[A-Za-z0-9_-]{43}$/.test(CODICE)) fermo('non_trovato'); else manda({ op: 'apri' });
})();
