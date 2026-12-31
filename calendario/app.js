// CRM Eventboost — Lucinda, pagina interna della fase SRL (PIANO-CALENDAR-AGENT-SRL.md, crm_20): creare il link di un
// cliente da un deal, seguire le richieste, i dati di chi risponde, l'interruttore. I permessi li decide il database;
// la lettura del deal passa dalla funzione crm-lucinda. Testi solo con textContent.
(function () {
  const A = window.ACCESSO, sb = A.sb, C = window.CONFIG, $ = id => document.getElementById(id);
  const PAGINA = new URL('../lucinda/', location.href).href.replace(/^http:\/\/localhost.*/, 'https://crm.eventboost.com/lucinda/');
  const SCHEDE = [['nuovo', 'Nuovo link'], ['richieste', 'Richieste'], ['link', 'Link creati'], ['clienti', 'Clienti'], ['colleghi', 'Chi risponde']];
  const MODI = { spenta: ['Spenta', 'annullata', 'Nessuno può usarla: chi apre un link trova un avviso.'], prova: ['In prova', 'richiesta', 'Funziona solo con i deal di prova e scrive solo a indirizzi @eventboost.com.'], clienti: ['Attiva', 'approvata', 'I clienti con il link possono scrivere a Lucinda.'] };
  const STATI = { chat: ['In corso', 'info'], inviata: ['Aspetta conferma', 'richiesta'], controproposta: ['Aspetta il cliente', 'richiesta'], confermata: ['Confermata', 'approvata'], richiamata: ['Da richiamare', 'rifiutata'], urgente: ['Urgente', 'rifiutata'], presa: ['Presa in carico', 'approvata'], annullata: ['Annullata', 'annullata'] };
  const ERR = { accesso_negato: 'Non hai i permessi per questa operazione.', rete: 'Non riesco a raggiungere il server. Riprova.', deal_non_trovato: 'Non trovo questo deal in Pipedrive.', deal_non_srl: 'Questo deal non è della pipeline SRL: per ora Lucinda lavora solo lì.', solo_deal_di_prova: 'Lucinda è in prova: si possono creare link solo per i deal di prova.', solo_email_interne: 'Per un deal di prova l\'email deve essere @eventboost.com: così non si scrive per errore a un cliente.', dati_non_validi: 'Mancano dei dati: controlla nome, email e deal.', non_trovato: 'Non trovato: ricarica la pagina.' };
  let io = null, Q = null, scheda = 'nuovo', deal = null, creato = null, giro = 0;

  const PROPRIETA = new Set(['value', 'checked', 'disabled', 'hidden', 'selected']);
  function el(tag, props, ...figli) {
    const e = document.createElement(tag), dopo = [];
    for (const [k, v] of Object.entries(props || {})) { if (v === undefined || v === null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (PROPRIETA.has(k)) dopo.push([k, v]); else e.setAttribute(k, v === true ? '' : String(v)); }
    for (const f of figli.flat(Infinity)) if (f || f === 0) e.append(f); for (const [k, v] of dopo) e[k] = v; return e;
  }
  let tAvviso = null;
  function avviso(t, err) { const a = $('avviso'); a.textContent = t; a.className = 'avviso' + (err ? ' err' : ''); a.hidden = false; clearTimeout(tAvviso); tAvviso = setTimeout(() => { a.hidden = true; }, err ? 8000 : 4000); }
  function conferma(titolo, testo, si, classe) {
    return new Promise(ok => {
      const chiudi = e => { document.removeEventListener('keydown', tasto); velo.remove(); ok(e); }, tasto = e => { if (e.key === 'Escape') chiudi(false); }, bSi = el('button', { class: 'btn ' + (classe || 'primary'), type: 'button', text: si, onclick: () => chiudi(true) });
      const velo = el('div', { class: 'velo centro', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dlgTitolo' }, el('div', { class: 'dialogo' }, el('h2', { id: 'dlgTitolo', text: titolo }), el('p', { text: testo }), el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn', type: 'button', text: 'Annulla', onclick: () => chiudi(false) }), bSi)));
      document.addEventListener('keydown', tasto); document.body.append(velo); bSi.focus();
    });
  }
  class Errore extends Error { constructor(c) { super(c); this.codice = c; } }
  const testoErrore = e => ERR[e && e.codice] || 'Non è andata: riprova fra poco.';
  async function rpc(nome, args) {
    let r; try { r = await sb.schema('crm').rpc(nome, args || {}); } catch (e) { throw new Errore('rete'); }
    if (r.error) { const m = String(r.error.message || ''), c = String(r.error.code || ''); if (m === 'accesso_negato' || c === '42501' || /^PGRST30/.test(c)) { A.ricontrolla(); throw new Errore('accesso_negato'); } throw new Errore(!c && (!m || /fetch|network|load failed/i.test(m)) ? 'rete' : m || 'errore'); }
    return r.data;
  }
  async function funzione(body) {
    let r; try { r = await sb.functions.invoke('crm-lucinda', { body }); } catch (e) { throw new Errore('rete'); }
    if (r.error) { let c = 'rete'; const x = r.error.context; if (x && typeof x.json === 'function') { try { c = (await x.json()).errore || 'errore'; } catch (e) { c = 'errore'; } } throw new Errore(c); }
    return r.data;
  }
  const quando = i => (i ? new Date(i).toLocaleString('it-IT', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'short' }) : ''), data = g => (g ? new Date(g + 'T12:00:00Z').toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : ''), ora = m => Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0');
  const nome = k => (Q.colleghi.find(c => c.chiave === k) || {}).nome || '', stato = (t, c) => el('span', { class: 'stato ' + c, text: t }), pd = id => el('a', { href: 'https://' + C.PIPEDRIVE_ACCOUNT + '.pipedrive.com/deal/' + Number(id), target: '_blank', rel: 'noopener noreferrer', text: 'Deal ' + id });
  const scelta = (id, valore, vuoto, l, altro) => el('select', { id, ...(altro || {}) }, el('option', { value: '', text: vuoto }), l.map(c => el('option', { value: c.chiave, selected: c.chiave === valore, text: c.nome })));
  const campo = (id, etichetta, controllo, aiuto) => el('div', { class: 'campo' }, el('label', { for: id, text: etichetta }), controllo, aiuto ? el('p', { class: 'aiuto', text: aiuto }) : null);
  const tabella = (testa, righe, vuoto) => (righe.length ? el('div', { class: 'tabella-box' }, el('table', {}, el('thead', {}, el('tr', {}, testa.map(t => el('th', { text: t })))), el('tbody', {}, righe))) : el('div', { class: 'card' }, el('p', { class: 'vuoto', text: vuoto })));

  let avviata = false;
  window.avviaApp = function (p) {
    io = p; document.documentElement.lang = 'it'; document.title = 'Lucinda · Eventboost'; $('chiSono').textContent = [p.utente && p.utente.nome, p.utente && p.utente.cognome].filter(Boolean).join(' '); $('esci').textContent = 'Esci'; $('testata').hidden = false; $('app').hidden = false;
    if (!avviata) { avviata = true; $('esci').addEventListener('click', () => A.esci()); } carica();
  };
  async function carica() {
    const mio = ++giro; if (!Q) $('app').replaceChildren(el('p', { class: 'vuoto', text: '…' }));
    try { const d = await rpc('lucinda_quadro'); if (mio !== giro) return; Q = d; disegna(); }
    catch (e) { if (mio === giro) $('app').replaceChildren(el('div', { class: 'card' }, el('p', { class: 'vuoto', text: e.codice === 'accesso_negato' ? 'Questa pagina è per chi lavora sulle offerte della SRL.' : testoErrore(e) }), el('button', { class: 'btn', type: 'button', text: 'Riprova', onclick: carica }))); }
  }
  function disegna() {
    const m = MODI[Q.modo], aperte = Q.richieste.filter(r => ['inviata', 'richiamata', 'urgente'].includes(r.call)).length;
    $('app').replaceChildren(el('div', { class: 'modo' }, stato(m[0], m[1]), el('p', { text: m[2] }), Q.direzione ? el('div', { class: 'bottoni' }, Object.keys(MODI).filter(k => k !== Q.modo).map(k => el('button', { class: 'btn piccolo', type: 'button', text: { spenta: 'Spegni', prova: 'Metti in prova', clienti: 'Apri ai clienti' }[k], onclick: () => cambiaModo(k) }))) : null),
      el('nav', { class: 'schede', 'aria-label': 'Sezioni' }, SCHEDE.map(([k, t]) => el('button', { class: 'scheda-btn', type: 'button', 'aria-current': scheda === k ? 'page' : null, onclick: () => { scheda = k; creato = null; disegna(); } }, t, k === 'richieste' && aperte ? el('span', { class: 'conta', text: aperte }) : null))),
      el('section', {}, { nuovo, richieste, link, clienti, colleghi }[scheda]()));
  }
  async function cambiaModo(k) {
    const t = { spenta: ['Spegnere Lucinda?', 'I link smettono di funzionare finché non la riaccendi. Le call già confermate restano.', 'Spegni', 'neg'], prova: ['Mettere Lucinda in prova?', 'Funzionano solo i link dei deal di prova, e le email arrivano solo a indirizzi @eventboost.com.', 'Metti in prova'], clienti: ['Aprire Lucinda ai clienti?', 'Da questo momento chi ha un link personale può scriverle, e lei manda email vere ai clienti e scrive in Pipedrive.', 'Apri ai clienti'] }[k];
    if (!await conferma(...t)) return; try { await rpc('lucinda_modo_cambia', { p_modo: k }); await carica(); avviso('Fatto.'); } catch (e) { avviso(testoErrore(e), true); }
  }

  // ------------------------------------------------------------------ nuovo link
  function nuovo() {
    const box = [];
    if (creato) {
      const url = PAGINA + '#' + creato.codice, i = el('input', { type: 'text', readonly: true, value: url, 'aria-label': 'Link personale', onfocus: e => e.target.select() });
      box.push(el('div', { class: 'lc-ok' }, el('h2', { text: 'Link pronto per ' + creato.nome }), el('p', { text: 'Copialo adesso: per sicurezza non lo rivedrai. Mettilo nell\'email che scrivi tu: da qui non parte niente.' }), el('div', { class: 'lc-link' }, i, el('button', { class: 'btn primary', type: 'button', text: 'Copia il link', onclick: async () => { try { await navigator.clipboard.writeText(url); avviso('Link copiato.'); } catch (e) { i.focus(); avviso('Premi Cmd+C per copiarlo.'); } } }))));
    }
    box.push(el('form', { class: 'card', onsubmit: cerca }, el('h2', { text: 'Per quale deal?' }), el('div', { class: 'lc-cerca' }, campo('nDeal', 'Numero o indirizzo del deal', el('input', { id: 'nDeal', type: 'text', required: true, value: deal ? String(deal.deal.deal_id) : '', placeholder: 'per esempio 1428' })), el('button', { class: 'btn' + (deal ? '' : ' primary'), type: 'submit', id: 'bDeal', text: 'Leggi da Pipedrive' }))));
    if (deal) box.push(modulo()); return box;
  }
  async function cerca(e) {
    e.preventDefault(); const t = $('nDeal').value, n = Number((t.match(/deal\/(\d+)/) || t.match(/^\s*(\d+)\s*$/) || [])[1]); if (!n) { avviso('Scrivi il numero del deal, oppure incolla l\'indirizzo della sua pagina in Pipedrive.', true); return; }
    $('bDeal').disabled = true; try { deal = await funzione({ op: 'deal', deal_id: n }); creato = null; } catch (x) { deal = null; avviso(testoErrore(x), true); } disegna();
  }
  function modulo() {
    const d = deal.deal, ev = deal.evento || {}, cl = deal.cliente || {}, sales = Q.colleghi.find(c => (c.email || '').toLowerCase() === (d.titolare || '')), care = Q.colleghi.filter(c => c.fa.includes('care')), v = id => $(id).value.trim();
    const invia = async e => {
      e.preventDefault(); const b = $('mCrea'); b.disabled = true;
      try {
        if (d.org_id) await rpc('lucinda_cliente_salva', { p: { org_id: d.org_id, nome: v('mAzienda') || d.azienda, care: $('mCareC').value, importante: $('mImpC').checked } });
        const r = await rpc('lucinda_link_crea', { p: { deal_id: d.deal_id, org_id: d.org_id, persona_pd: d.persona_pd, nome: v('mNome'), email: v('mEmail'), azienda: v('mAzienda'), evento: v('mEvento'), data: v('mData'), care: $('mCareE').value, importante: $('mImpE').checked, sales: sales ? sales.chiave : '' } });
        creato = { ...r, nome: v('mNome') }; deal = null; await carica(); scrollTo(0, 0); avviso('Link creato.');
      } catch (x) { avviso(testoErrore(x), true); b.disabled = false; }
    };
    return el('form', { class: 'card', onsubmit: invia }, el('h2', { text: d.titolo }), el('p', { class: 'sotto' }, 'Lo segue ' + (sales ? sales.nome : d.titolare || 'nessuno') + '. ', pd(d.deal_id)),
      deal.prova ? el('p', { class: 'lc-avviso', text: 'Deal di prova: usa la tua email @eventboost.com, così le email arrivano a te.' }) : null, d.stato !== 'open' ? el('p', { class: 'lc-avviso', text: 'Questo deal non è più aperto: Lucinda proporrà il customer care e le note andranno sull\'azienda.' }) : null, sales ? null : el('p', { class: 'lc-avviso', text: 'Il titolare del deal non è fra le persone di Lucinda: la richiesta andrà al customer care.' }),
      deal.link.length ? el('p', { class: 'lc-avviso', text: 'C\'è già un link attivo per ' + deal.link.map(l => l.nome).join(', ') + '. Se ne crei uno nuovo per la stessa persona, il vecchio si spegne.' }) : null,
      el('div', { class: 'lc-mod' }, el('p', { class: 'lc-gruppo', text: 'A chi è destinato' }), campo('mNome', 'Nome e cognome', el('input', { id: 'mNome', required: true, maxlength: 120, value: d.nome })), campo('mEmail', 'Email', el('input', { id: 'mEmail', type: 'email', required: true, maxlength: 200, value: deal.prova && !/@eventboost\.com$/i.test(d.email) ? '' : d.email })), campo('mAzienda', 'Azienda', el('input', { id: 'mAzienda', maxlength: 160, value: cl.nome || d.azienda })),
        el('p', { class: 'lc-gruppo', text: 'Evento' }), campo('mEvento', 'Nome dell\'evento, con l\'articolo', el('input', { id: 'mEvento', maxlength: 120, value: ev.la || '', placeholder: 'la convention vendite 2027' }), 'Senza evento, Lucinda chiede di che cosa si tratta.'), campo('mData', 'Data dell\'evento', el('input', { id: 'mData', type: 'date', value: ev.data || '' }), 'Nelle due settimane prima propone il customer care; il giorno prima fa chiamare subito.'),
        campo('mCareE', 'Customer care per questo evento', scelta('mCareE', ev.care, 'Come per il cliente', care)), el('label', { class: 'spunta' }, el('input', { id: 'mImpE', type: 'checkbox', checked: !!ev.importante }), 'Evento importante: alla call partecipa anche Franco'),
        el('p', { class: 'lc-gruppo', text: 'Cliente (vale per tutti i suoi deal)' }), campo('mCareC', 'Customer care di riferimento', scelta('mCareC', cl.care, 'Da decidere', care, { disabled: !d.org_id })), el('label', { class: 'spunta' }, el('input', { id: 'mImpC', type: 'checkbox', checked: !!cl.importante, disabled: !d.org_id }), 'Cliente importante: alla call partecipa anche Franco')),
      el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn primary', type: 'submit', id: 'mCrea', text: 'Crea il link' }), el('button', { class: 'btn', type: 'button', text: 'Annulla', onclick: () => { deal = null; disegna(); } })));
  }

  // ------------------------------------------------------------------ elenchi
  const provaT = x => (x.prova ? stato('Prova', 'info') : null);
  function richieste() {
    return [el('div', { class: 'sezione-testa' }, el('p', { class: 'spiega', text: 'Le ultime 100. Per rispondere si usa il pulsante nell\'email.' }), el('button', { class: 'btn piccolo', type: 'button', text: 'Aggiorna', onclick: carica })), tabella(['Cliente', 'Motivo', 'Stato', 'Con', 'Aggiornata'], Q.richieste.map(r => el('tr', {},
      el('td', {}, el('b', { text: r.nome }), el('div', { class: 'sotto' }, r.azienda ? r.azienda + ' · ' : '', pd(r.deal_id), ' ', provaT(r))), el('td', {}, el('div', { class: 'sotto', text: r.motivo || '' })),
      el('td', {}, stato(...(STATI[r.call] || [r.call, 'info'])), r.confermato ? el('div', { class: 'sotto', text: data(r.confermato.g) + ', ' + ora(r.confermato.da) }) : null, r.telefono ? el('div', { class: 'sotto', text: r.telefono }) : null, Number(r.falliti) ? el('div', {}, stato('Un invio non è riuscito', 'rifiutata')) : Number(r.in_fila) ? el('div', { class: 'sotto', text: 'invio in corso' }) : null),
      el('td', {}, nome(r.con), r.passaggi ? el('div', { class: 'sotto', text: 'passata ' + (r.passaggi === 1 ? 'una volta' : r.passaggi + ' volte') }) : null), el('td', { text: quando(r.aggiornata_il) }))), 'Ancora nessuna richiesta.')];
  }
  function link() {
    return tabella(['Persona', 'Evento', 'Creato', 'Aperto', ''], Q.link.map(l => el('tr', {}, el('td', {}, el('b', { text: l.nome }), ' ', provaT(l), el('div', { class: 'sotto', text: [l.azienda, l.email].filter(Boolean).join(' · ') })), el('td', {}, l.evento ? l.evento.la : '', el('div', { class: 'sotto' }, l.evento && l.evento.g ? data(l.evento.g) + ' · ' : '', pd(l.deal_id))), el('td', { text: quando(l.creato_il) }), el('td', { text: l.aperture ? l.aperture + (l.aperture === 1 ? ' volta, ' : ' volte, ultima ') + quando(l.ultima_apertura) : 'mai' }),
      el('td', { class: 'azioni' }, l.attivo ? el('button', { class: 'btn piccolo', type: 'button', text: 'Spegni', onclick: async () => { if (!await conferma('Spegnere il link di ' + l.nome + '?', 'Chi lo apre non potrà più usarlo. Per riattivarlo se ne crea uno nuovo.', 'Spegni', 'neg')) return; try { await rpc('lucinda_link_spegni', { p_id: l.id }); await carica(); } catch (e) { avviso(testoErrore(e), true); } } }) : stato('Spento', 'annullata')))), 'Ancora nessun link.');
  }
  function clienti() {
    const care = Q.colleghi.filter(c => c.fa.includes('care'));
    return [el('p', { class: 'spiega', text: 'Il customer care di riferimento è il nome che Lucinda propone quando mancano meno di due settimane all\'evento. I clienti si aggiungono da soli quando crei un link.' }), tabella(['Cliente', 'Customer care di riferimento', 'Importante'], Q.clienti.map(c => {
      const s = scelta('c' + c.org_id, c.care, 'Da decidere', care, { 'aria-label': 'Customer care di ' + c.nome }), i = el('input', { type: 'checkbox', checked: c.importante, 'aria-label': c.nome + ': importante' }), salva = async () => { try { await rpc('lucinda_cliente_salva', { p: { org_id: c.org_id, nome: c.nome, care: s.value, importante: i.checked } }); avviso('Salvato.'); } catch (e) { avviso(testoErrore(e), true); } await carica(); };
      s.addEventListener('change', salva); i.addEventListener('change', salva); return el('tr', {}, el('td', {}, el('b', { text: c.nome })), el('td', {}, s), el('td', {}, i));
    }), 'Ancora nessun cliente.')];
  }
  function colleghi() {
    const ore = []; for (let m = 420; m <= 1260; m += 30) ore.push(m); const orario = (v, t) => el('select', { 'aria-label': t }, ore.map(m => el('option', { value: m, selected: m === v, text: ora(m) })));
    return [el('p', { class: 'spiega', text: Q.direzione ? 'Il telefono è quello di lavoro che Lucinda dà ai clienti con un evento entro due settimane. La stanza Google Meet va nell\'invito.' : 'Questi dati li cambia la direzione.' }), tabella(['Persona', 'Telefono per i clienti', 'Stanza Google Meet', 'Orario', 'Se non risponde', ''], Q.colleghi.map(c => {
      const no = !Q.direzione, tel = el('input', { class: 'corto', type: 'tel', value: c.telefono || '', maxlength: 30, 'aria-label': 'Telefono di ' + c.nome, disabled: no }), meet = el('input', { class: 'lungo', type: 'url', value: c.meet || '', maxlength: 100, placeholder: 'https://meet.google.com/…', 'aria-label': 'Google Meet di ' + c.nome, disabled: no }), da = orario(c.dalle, 'Dalle, ' + c.nome), a = orario(c.alle, 'Alle, ' + c.nome), so = scelta('s' + c.chiave, c.sostituto, 'Titolare del deal', Q.colleghi.filter(x => x.chiave !== c.chiave), { 'aria-label': 'Chi sostituisce ' + c.nome, disabled: no }); da.disabled = a.disabled = no;
      const salva = async () => { if (meet.value.trim() && !/^https:\/\/meet\.google\.com\/[a-z0-9-]+$/i.test(meet.value.trim())) { avviso('L\'indirizzo della stanza deve iniziare con https://meet.google.com/', true); return; } if (Number(da.value) >= Number(a.value)) { avviso('L\'orario di fine deve essere dopo quello di inizio.', true); return; } try { await rpc('lucinda_collega_salva', { p: { chiave: c.chiave, telefono: tel.value, meet: meet.value, dalle: Number(da.value), alle: Number(a.value), sostituto: so.value } }); avviso('Salvato: ' + c.nome + '.'); await carica(); } catch (e) { avviso(testoErrore(e), true); } };
      return el('tr', {}, el('td', {}, el('b', { text: c.nome }), el('div', { class: 'sotto', text: c.ruolo })), el('td', {}, tel), el('td', {}, meet), el('td', {}, da, ' ', a), el('td', {}, so), el('td', { class: 'azioni' }, no ? null : el('button', { class: 'btn piccolo', type: 'button', text: 'Salva', onclick: salva })));
    }), '')];
  }
})();
