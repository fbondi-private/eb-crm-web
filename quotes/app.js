// CRM Eventboost — Offerte: elenco, «Nuova offerta» dal deal di Pipedrive, scheda della bozza (fase A);
// emissione con PDF e Word, approvazione, revisioni, esito e documenti (fase B).
// Tutti i dati passano dalle funzioni crm.* del database e dalla funzione crm-pipedrive sul server:
// la pagina non vede tabelle né il token di Pipedrive. I testi sono in testi.js.
// Nessun dato entra nella pagina come HTML: tutto si scrive con textContent.
(function () {
  const A = window.ACCESSO;
  const sb = A.sb;
  const C = window.CONFIG;
  const $ = id => document.getElementById(id);
  let T = window.TESTI.it, lingua = 'it', io = null, giro = 0;

  // ------------------------------------------------------------------ utilità

  // Crea un elemento. Le proprietà value, checked, disabled, hidden, selected si impostano dopo i figli
  // (una select prende il valore solo quando ha le opzioni).
  const PROPRIETA = new Set(['value', 'checked', 'disabled', 'hidden', 'selected']);
  function el(tag, props, ...figli) {
    const e = document.createElement(tag);
    const dopo = [];
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (PROPRIETA.has(k)) dopo.push([k, v]);
      else e.setAttribute(k, v === true ? '' : String(v));
    }
    for (const f of figli.flat(Infinity)) {
      if (f === undefined || f === null || f === false) continue;
      e.append(f instanceof Node ? f : String(f));
    }
    for (const [k, v] of dopo) e[k] = v;
    return e;
  }
  const loc = () => (lingua === 'it' ? 'it-IT' : 'en-GB');
  function soldi(v, valuta) {
    if (v === null || v === undefined || v === '') return '—';
    try { return new Intl.NumberFormat(loc(), { style: 'currency', currency: valuta || 'EUR', useGrouping: 'always' }).format(Number(v)); }
    catch (e) { return Number(v).toFixed(2) + ' ' + (valuta || ''); }
  }
  const numero = (v, cifre) => new Intl.NumberFormat(loc(), { maximumFractionDigits: cifre === undefined ? 2 : cifre, useGrouping: 'always' }).format(Number(v));
  const pct = v => numero(v || 0, 1) + '%';
  function data(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleDateString(loc(), { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function dataOra(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleString(loc(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  const nomeCognome = p => (p ? [p.nome, p.cognome].filter(Boolean).join(' ') : '');
  const linkDeal = id => `https://${C.PIPEDRIVE_ACCOUNT}.pipedrive.com/deal/${encodeURIComponent(id)}`;
  const societa = id => (io.societa || []).find(s => s.id === id);
  const nomeSocieta = id => (societa(id) || {}).nome || id || '—';
  const pulito = v => (typeof v === 'string' ? v.trim() : v);
  // sostituisce i figli di un nodo, saltando null, undefined e false (replaceChildren li scriverebbe come testo)
  function metti(nodo, ...figli) {
    nodo.replaceChildren(...figli.flat(Infinity).filter(f => f !== undefined && f !== null && f !== false));
  }

  // avviso in basso, che sparisce da solo
  let tAvviso = null;
  function avviso(testo, err) {
    const a = $('avviso');
    a.textContent = testo;
    a.className = 'avviso' + (err ? ' err' : '');
    a.hidden = false;
    clearTimeout(tAvviso);
    tAvviso = setTimeout(() => { a.hidden = true; }, err ? 7000 : 4000);
  }

  // finestra di conferma: risolve true o false
  function conferma(titolo, testo, si, classe) {
    return new Promise(risolvi => {
      const chiudi = esito => { document.removeEventListener('keydown', tasto); velo.remove(); risolvi(esito); };
      const tasto = e => { if (e.key === 'Escape') chiudi(false); };
      const bSi = el('button', { class: 'btn ' + (classe || 'neg'), type: 'button', text: si, onclick: () => chiudi(true) });
      const velo = el('div', { class: 'velo centro', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dlgTitolo' },
        el('div', { class: 'dialogo' },
          el('h2', { id: 'dlgTitolo', text: titolo }),
          el('p', { text: testo }),
          el('div', { class: 'azioni-modulo' },
            el('button', { class: 'btn', type: 'button', text: T.annulla, onclick: () => chiudi(false) }), bSi)));
      velo.addEventListener('click', e => { if (e.target === velo) chiudi(false); });
      document.addEventListener('keydown', tasto);
      document.body.append(velo);
      bSi.focus();
    });
  }

  // ------------------------------------------------------------------ errori e chiamate

  class Errore extends Error {
    constructor(codice) { super(codice); this.codice = codice; }
  }
  // «testo_troppo_lungo: titolo» → T.err_testo_troppo_lungo; codici sconosciuti → messaggio generico
  function testoErrore(e) {
    const c = String((e && (e.codice || e.message)) || '');
    const [base, resto] = c.split(':').map(x => (x || '').trim());
    const testo = T['err_' + base] || T.err_generico;
    // «quantita_non_valida: 3» → il messaggio dice anche quale voce
    return /^\d{1,3}$/.test(resto || '') && T['err_' + base] ? testo + T.alla_riga(Number(resto)) : testo;
  }

  async function rpc(nome, args) {
    let r;
    try { r = await sb.schema('crm').rpc(nome, args || {}); } catch (e) { throw new Errore('rete'); }
    if (r.error) {
      const m = String(r.error.message || ''), c = String(r.error.code || '');
      // accesso scaduto (verifica dopo 10 giorni, sessione chiusa, permesso tolto): di nuovo all'accesso
      if (m === 'accesso_negato' || c === '42501' || /^PGRST30/.test(c)) { A.ricontrolla(); throw new Errore('accesso_negato'); }
      if (!c && (/fetch|network|load failed/i.test(m) || !m)) throw new Errore('rete');
      throw new Errore(m || 'errore');
    }
    return r.data;
  }

  async function pipedrive(body, funzione) {
    let r;
    try { r = await sb.functions.invoke(funzione || 'crm-pipedrive', { body }); } catch (e) { throw new Errore('rete'); }
    if (r.error) {
      let codice = 'pipedrive_errore', stato = 0;
      const ctx = r.error.context;
      if (ctx && typeof ctx.json === 'function') {
        stato = ctx.status || 0;
        try { const j = await ctx.json(); if (j && typeof j.errore === 'string') codice = j.errore; } catch (e) {}
      } else codice = 'rete';
      if (stato === 401 || codice === 'non_autenticato' || /^mfa_/.test(codice) || codice === 'non_abilitato') {
        if (await A.sessioneViva()) A.ricontrolla();
      }
      throw new Errore(codice);
    }
    return r.data;
  }

  // ------------------------------------------------------------------ avvio e navigazione

  let avviata = false;
  window.avviaApp = function (p) {
    io = p;
    lingua = A.lingua();
    T = window.TESTI[lingua];
    document.documentElement.lang = lingua;
    document.title = T.titolo_pagina;
    $('appTitolo').textContent = T.app_titolo;
    $('chiSono').textContent = nomeCognome(p.utente);
    $('lingua').textContent = lingua === 'it' ? 'EN' : 'IT';
    $('lingua').title = T.cambia_lingua;
    $('esci').textContent = T.esci;
    $('testata').hidden = false;
    $('app').hidden = false;
    if (!avviata) {
      avviata = true;
      $('esci').addEventListener('click', async () => { if (await puoLasciare()) A.esci(); });
      $('lingua').addEventListener('click', async () => {
        if (!await puoLasciare()) return;
        A.impostaLingua(lingua === 'it' ? 'en' : 'it'); window.avviaApp(io);
      });
      window.addEventListener('hashchange', suHash);
      window.addEventListener('beforeunload', e => { if (inSospeso()) { e.preventDefault(); e.returnValue = ''; } });
    }
    ultimoHash = location.hash;
    mostraVista();
  };

  // Modifiche non salvate della bozza aperta: chi lascia la scheda deve confermare.
  let inSospeso = () => false;
  let ultimoHash = '';
  async function puoLasciare() {
    if (!inSospeso()) return true;
    if (!await conferma(T.lascia_titolo, T.lascia_testo, T.lascia_si)) return false;
    inSospeso = () => false;
    return true;
  }
  async function suHash() {
    const verso = location.hash;
    if (inSospeso()) {
      history.replaceState(null, '', ultimoHash || '#/');   // si resta sulla bozza finché non si conferma
      if (!await puoLasciare()) return;
      // un indirizzo vuoto lascerebbe quello di prima: per l'elenco (senza «#») si dà il percorso intero
      history.replaceState(null, '', verso || location.pathname + location.search);
    }
    ultimoHash = verso;
    mostraVista();
  }

  async function vai(h) {
    if (!await puoLasciare()) return;
    if (location.hash === h) mostraVista(); else location.hash = h;
  }

  function mostraVista() {
    inSospeso = () => false;
    const h = location.hash;
    const m = h.match(/^#\/offerta\/([0-9a-f-]{36})$/i);
    window.scrollTo(0, 0);
    if (h === '#/nuova') vistaNuova();
    else if (m) vistaOfferta(m[1].toLowerCase());
    else vistaElenco();
  }

  // ------------------------------------------------------------------ pezzi comuni

  function etichettaStato(stato) {
    return el('span', { class: 'stato ' + stato, text: T['stato_' + stato] || stato });
  }
  function campo(etichetta, controllo, aiuto, classe) {
    return el('label', { class: 'campo' + (classe ? ' ' + classe : '') }, etichetta, controllo,
      aiuto ? el('span', { class: 'aiuto', text: aiuto }) : null);
  }
  function dato(etichetta, ...valore) {
    return el('div', null, el('dt', { text: etichetta }), el('dd', null, ...valore));
  }
  function linkPipedrive(id) {
    return el('a', { href: linkDeal(id), target: '_blank', rel: 'noopener noreferrer', text: T.apri_pipedrive });
  }

  // Lingue della società (l'italiano per primo) e valute ammesse per lingua
  const lingueDi = s => Object.keys((s && s.lingue) || {}).sort((a, b) => (a === 'it' ? -1 : b === 'it' ? 1 : a.localeCompare(b)));
  const valuteDi = (s, l) => (((s && s.lingue) || {})[l] || []);
  const PAESI_IT = /ital|svizz|switz|schweiz|suisse|san marino|vatican/i;
  function linguaProposta(s, paese) {
    const k = lingueDi(s);
    if (k.length <= 1) return k[0] || 'it';
    if (paese) return PAESI_IT.test(paese) && k.includes('it') ? 'it' : (k.includes('en') ? 'en' : k[0]);
    return k[0];
  }
  function valutaProposta(s, l, valuta) {
    const v = valuteDi(s, l);
    return v.includes(valuta) ? valuta : v[0];
  }

  // Società, lingua e valuta collegate fra loro, più l'avviso se mancano le T&C della lingua.
  function sceltaSocieta(iniziale, paese, valutaDeal, societaFissa) {
    const st = Object.assign({}, iniziale);
    const selSoc = el('select', { required: true });
    selSoc.disabled = !!societaFissa;   // con il numero già dato la società non cambia più
    const selLin = el('select');
    const selVal = el('select');
    const avvisoTc = el('div', { class: 'aiuto' });
    const ascolti = [];
    function opzioniSocieta() {
      metti(selSoc,
        st.societa_id ? null : el('option', { value: '', text: T.scegli }),
        (io.societa || []).map(s => el('option', { value: s.id, text: s.nome })));
      selSoc.value = st.societa_id || '';
    }
    function aggiorna() {
      const s = societa(st.societa_id);
      const lingue = lingueDi(s);
      if (!lingue.includes(st.lingua)) st.lingua = linguaProposta(s, paese);
      metti(selLin, lingue.map(l => el('option', { value: l, text: T['lingua_' + l] || l })));
      selLin.value = st.lingua || '';
      selLin.disabled = !s;
      const valute = valuteDi(s, st.lingua);
      if (!valute.includes(st.valuta)) st.valuta = valutaProposta(s, st.lingua, valutaDeal);
      metti(selVal, valute.map(v => el('option', { value: v, text: v })));
      selVal.value = st.valuta || '';
      selVal.disabled = !s;
      const senzaTc = s && st.lingua && !(s.termini || []).includes(st.lingua);
      metti(avvisoTc, senzaTc ? el('span', { class: 'chip warn', text: T.senza_tc }) : null);
      ascolti.forEach(f => f());
    }
    selSoc.addEventListener('change', () => { st.societa_id = selSoc.value || null; aggiorna(); });
    selLin.addEventListener('change', () => { st.lingua = selLin.value; aggiorna(); });
    selVal.addEventListener('change', () => { st.valuta = selVal.value; ascolti.forEach(f => f()); });
    opzioniSocieta();
    aggiorna();
    return {
      nodi: [campo(T.societa, selSoc, societaFissa ? T.societa_fissa : st.societa_id ? null : T.societa_da_scegliere),
             campo(T.lingua, selLin), campo(T.valuta, selVal, null), el('div', { class: 'largo' }, avvisoTc)],
      valori: () => ({ societa_id: st.societa_id, lingua: st.lingua, valuta: st.valuta }),
      suCambio: f => ascolti.push(f),
    };
  }

  // Dati del cliente modificabili: arrivano da Pipedrive, la partita IVA la scrive il commerciale.
  function campiCliente(cliente, clienteFinale) {
    const c = cliente || {};
    const i = {
      nome: el('input', { type: 'text', maxlength: 300, value: c.nome || '' }),
      indirizzo: el('input', { type: 'text', maxlength: 500, value: c.indirizzo || '' }),
      paese: el('input', { type: 'text', maxlength: 100, value: c.paese || '' }),
      partita_iva: el('input', { type: 'text', maxlength: 50, value: c.partita_iva || '', autocomplete: 'off' }),
      cliente_finale: el('input', { type: 'text', maxlength: 300, value: clienteFinale || '' }),
    };
    return {
      nodi: [campo(T.cliente_nome, i.nome), campo(T.cliente_indirizzo, i.indirizzo, null, 'largo'),
             campo(T.cliente_paese, i.paese), campo(T.partita_iva, i.partita_iva, T.partita_iva_aiuto),
             campo(T.cliente_finale, i.cliente_finale, T.cliente_finale_aiuto, 'largo')],
      input: Object.values(i),
      cliente: () => Object.assign({}, c, {
        nome: pulito(i.nome.value) || null, indirizzo: pulito(i.indirizzo.value) || null,
        paese: pulito(i.paese.value) || null, partita_iva: pulito(i.partita_iva.value) || null }),
      clienteFinale: () => pulito(i.cliente_finale.value) || null,
    };
  }

  // Scelta del destinatario fra le persone dell'azienda in Pipedrive
  const senzaPrincipale = p => (p ? { id: p.id, nome: p.nome, email: p.email, telefono: p.telefono, ruolo: p.ruolo } : {});
  function sceltaDestinatario(persone, attuale) {
    const sel = el('select');
    const det = el('span', { class: 'aiuto' });
    const lista = persone || [];
    const idAttuale = attuale && attuale.id;
    metti(sel, el('option', { value: '', text: T.nessun_destinatario }),
      lista.map(p => el('option', { value: String(p.id), text: p.nome + (p.principale ? ' · ' + T.contatto_deal : '') })));
    const iniziale = idAttuale && lista.some(p => p.id === idAttuale) ? idAttuale : ((lista.find(p => p.principale) || {}).id);
    sel.value = iniziale ? String(iniziale) : '';
    const scelto = () => lista.find(p => String(p.id) === sel.value) || null;
    const mostraDettagli = () => {
      const p = scelto();
      det.textContent = p ? [p.email, p.telefono, p.ruolo].filter(Boolean).join(' · ') || T.senza_contatti : '';
    };
    sel.addEventListener('change', mostraDettagli);
    mostraDettagli();
    return { nodo: el('label', { class: 'campo largo' }, T.destinatario, sel, det), sel, scelto };
  }

  // ------------------------------------------------------------------ elenco

  const filtri = { stato: '', societa_id: '', testo: '', modificate: false };
  const LIMITE_ELENCO = 500;

  function vistaElenco() {
    const mio = ++giro;
    const box = el('div', { class: 'card' }, el('p', { class: 'carica', text: T.carico }));
    const selStato = el('select', { class: 'filtro', 'aria-label': T.filtro_stato },
      el('option', { value: '', text: T.tutti_gli_stati }),
      el('option', { value: 'da_approvare', text: T.da_approvare }),
      ['bozza', 'emessa', 'accettata', 'rifiutata', 'scaduta', 'annullata'].map(s => el('option', { value: s, text: T['stato_' + s] })));
    selStato.value = filtri.stato;
    const selSoc = (io.societa || []).length > 1 ? el('select', { class: 'filtro', 'aria-label': T.filtro_societa },
      el('option', { value: '', text: T.tutte_le_societa }),
      io.societa.map(s => el('option', { value: s.id, text: s.nome }))) : null;
    if (selSoc) selSoc.value = filtri.societa_id;
    const testo = el('input', { class: 'cerca-testo', type: 'search', placeholder: T.cerca_offerte, 'aria-label': T.cerca_offerte,
      value: filtri.testo, maxlength: 100 });

    const soloMod = el('input', { type: 'checkbox', checked: filtri.modificate });
    const spuntaMod = el('label', { class: 'spunta filtro-spunta' }, soloMod, T.solo_modificate);

    let tTesto = null;
    const ricarica = () => carica(box, mio);
    soloMod.addEventListener('change', () => { filtri.modificate = soloMod.checked; ricarica(); });
    selStato.addEventListener('change', () => { filtri.stato = selStato.value; ricarica(); });
    if (selSoc) selSoc.addEventListener('change', () => { filtri.societa_id = selSoc.value; ricarica(); });
    testo.addEventListener('input', () => {
      clearTimeout(tTesto);
      tTesto = setTimeout(() => { filtri.testo = testo.value.trim(); ricarica(); }, 350);
    });

    const nuova = el('button', { class: 'btn primary', type: 'button', text: T.nuova_offerta,
      onclick: () => { azzeraNuova(); vai('#/nuova'); } });
    nuova.disabled = !(io.societa || []).length;
    metti($('app'),
      el('div', { class: 'sezione-testa' },
        el('div', null, el('h1', { text: T.offerte }), el('p', { class: 'spiega', text: T.offerte_spiega })),
        el('div', { class: 'strumenti' }, nuova)),
      (io.societa || []).length ? null : el('p', { class: 'gia-fatte', text: T.nessuna_societa }),
      el('div', { class: 'filtri' }, selStato, selSoc, testo, spuntaMod),
      box);
    ricarica();
  }

  let ultimaRicerca = 0;
  async function carica(box, mio) {
    const qui = ++ultimaRicerca;
    const f = {};
    if (filtri.stato === 'da_approvare') f.da_approvare = true;
    else if (filtri.stato) f.stato = filtri.stato;
    if (filtri.societa_id) f.societa_id = filtri.societa_id;
    if (filtri.testo) f.testo = filtri.testo.slice(0, 100);
    if (filtri.modificate) f.modificate = true;
    let righe;
    try { righe = await rpc('offerte_elenco', { filtri: f }); }
    catch (e) {
      if (mio !== giro || qui !== ultimaRicerca) return;
      metti(box, el('p', { class: 'msg err', text: testoErrore(e) }));
      return;
    }
    if (mio !== giro || qui !== ultimaRicerca) return;
    righe = righe || [];
    if (!righe.length) {
      const filtrato = filtri.stato || filtri.societa_id || filtri.testo || filtri.modificate;
      metti(box, el('p', { class: 'vuoto', text: filtrato ? T.nessuna_offerta_filtro : T.nessuna_offerta }));
      return;
    }
    const tbody = el('tbody', null, righe.map(o => {
      const vaiA = '#/offerta/' + o.id;
      return el('tr', { class: 'cliccabile', onclick: e => { if (!e.target.closest('a')) vai(vaiA); } },
        el('td', null,
          el('a', { class: 'codice', href: vaiA, text: o.codice ? o.codice + (o.revisione > 1 ? ' rev. ' + o.revisione : '') : T.bozza }),
          o.prova ? el('span', { class: 'chip info', text: T.prova }) : null),
        el('td', null, o.cliente || '—', o.titolo ? el('span', { class: 'titolo', text: o.titolo }) : null),
        el('td', { text: nomeSocieta(o.societa_id) }),
        el('td', { text: nomeCognome(o.commerciale) || '—' }),
        el('td', { class: 'num' }, soldi(o.totale, o.valuta),
          o.senza_prezzo > 0 ? el('span', { class: 'sotto' }, el('span', { class: 'chip warn', text: T.senza_prezzo(o.senza_prezzo) })) : null),
        el('td', { class: 'num' }, pct(o.sconto_pct),
          o.segnala ? el('span', { class: 'sotto' }, el('span', { class: 'chip warn', text: T.sconto_alto })) : null,
          o.voci_modificate > 0 ? el('span', { class: 'sotto' }, el('span', { class: 'chip warn', text: T.voci_modificate(o.voci_modificate) })) : null),
        el('td', null, etichettaStato(o.stato),
          o.da_approvare ? el('span', { class: 'sotto' }, el('span', { class: 'chip warn', text: T.da_approvare })) : null,
          o.oltre_validita ? el('span', { class: 'sotto' }, el('span', { class: 'chip warn', text: T.oltre_validita })) : null,
          o.pipedrive_da_fare ? el('span', { class: 'sotto' }, el('span', { class: 'chip warn', text: T.pd_da_aggiornare })) : null),
        el('td', { class: 'num', text: data(o.aggiornata_il) }));
    }));
    metti(box,
      el('div', { class: 'tabella-box' },
        el('table', null,
          el('thead', null, el('tr', null,
            el('th', { text: T.col_offerta }), el('th', { text: T.col_cliente }), el('th', { text: T.col_societa }),
            el('th', { text: T.col_commerciale }), el('th', { class: 'num', text: T.col_totale }),
            el('th', { class: 'num', text: T.col_sconto }), el('th', { text: T.col_stato }),
            el('th', { class: 'num', text: T.col_aggiornata }))),
          tbody)),
      el('p', { class: 'conta-righe', text: righe.length >= LIMITE_ELENCO ? T.solo_ultime(LIMITE_ELENCO) : T.quante(righe.length) }));
  }

  // ------------------------------------------------------------------ nuova offerta

  // Lo stato resta fra un disegno e l'altro (cambio di lingua della pagina, ritorno dalla scheda).
  let N = null;
  function azzeraNuova() { N = { testo: '', risultati: null, scelto: null, dettaglio: null, giaFatte: [], errore: '' }; }

  function vistaNuova() {
    const mio = ++giro;
    if (!N) azzeraNuova();
    if (!(io.societa || []).length) { vai('#/'); return; }
    const input = el('input', { type: 'search', placeholder: T.cerca_deal_ph, 'aria-label': T.cerca_deal_ph,
      maxlength: 100, value: N.testo, autocomplete: 'off' });
    const bCerca = el('button', { class: 'btn primary', type: 'submit', text: T.cerca });
    const msgCerca = el('p', { class: 'msg' });
    const risultati = el('div', { class: 'risultati' });
    const passo2 = el('div');

    const form = el('form', { class: 'ricerca', role: 'search' }, input, bCerca);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const t = input.value.trim();
      N.testo = t;
      if (t.length < 2) { msgCerca.className = 'msg err'; msgCerca.textContent = T.cerca_corto; return; }
      msgCerca.className = 'msg'; msgCerca.textContent = T.cerco;
      bCerca.disabled = true;
      try {
        const r = await pipedrive({ azione: 'cerca', testo: t });
        if (mio !== giro) return;
        N.risultati = (r && r.deal) || [];
        msgCerca.textContent = '';
        disegnaRisultati();
      } catch (err) {
        if (mio !== giro) return;
        msgCerca.className = 'msg err'; msgCerca.textContent = testoErrore(err);
      } finally { bCerca.disabled = false; }
    });

    function disegnaRisultati() {
      if (N.risultati === null) { metti(risultati); return; }
      if (!N.risultati.length) { metti(risultati, el('p', { class: 'vuoto', text: T.nessun_deal })); return; }
      metti(risultati,
        el('div', { class: 'tabella-box' }, el('table', null,
          el('thead', null, el('tr', null,
            el('th', { text: T.col_deal }), el('th', { text: T.col_pipeline }), el('th', { class: 'num', text: T.col_valore }),
            el('th', { text: T.col_titolare }), el('th', { class: 'num', text: T.col_aggiornato }), el('th'))),
          el('tbody', null, N.risultati.map(d => el('tr', {
            class: 'cliccabile' + (N.scelto === d.deal_id ? ' scelto' : ''),
            onclick: e => { if (!e.target.closest('a, button')) scegli(d.deal_id); } },
            el('td', null, d.titolo || '—', d.organizzazione ? el('span', { class: 'sotto', text: d.organizzazione }) : null),
            el('td', null, d.pipeline || '—', d.fase ? el('span', { class: 'sotto', text: d.fase }) : null),
            el('td', { class: 'num', text: d.valore ? soldi(d.valore, d.valuta) : '—' }),
            el('td', { text: d.titolare || '—' }),
            el('td', { class: 'num', text: data(d.aggiornato) }),
            el('td', { class: 'azioni' },
              el('button', { class: 'btn piccolo', type: 'button', text: T.scegli_deal, onclick: () => scegli(d.deal_id) }))))))),
        N.risultati.length >= 25 ? el('p', { class: 'conta-righe', text: T.troppi_deal }) : null);
    }

    async function scegli(dealId) {
      N.scelto = dealId;
      N.dettaglio = null;
      N.errore = '';
      disegnaRisultati();
      metti(passo2, el('div', { class: 'card' }, el('p', { class: 'carica', text: T.leggo_deal })));
      try {
        const [d, gia] = await Promise.all([
          pipedrive({ azione: 'leggi', deal_id: Number(dealId) }),
          rpc('offerte_elenco', { filtri: { deal_id: Number(dealId) } }).catch(() => []),
        ]);
        if (mio !== giro || N.scelto !== dealId) return;
        N.dettaglio = d;
        N.giaFatte = gia || [];
      } catch (err) {
        if (mio !== giro || N.scelto !== dealId) return;
        N.errore = testoErrore(err);
      }
      disegnaPasso2();
      passo2.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function disegnaPasso2() {
      if (N.errore) { metti(passo2, el('div', { class: 'card' }, el('p', { class: 'msg err', text: N.errore }))); return; }
      const d = N.dettaglio;
      if (!d) { metti(passo2); return; }
      const dl = d.deal || {};
      const scelta = sceltaSocieta({ societa_id: societa(d.societa_id) ? d.societa_id : null },
        (d.cliente || {}).paese, dl.valuta);
      const cli = campiCliente(d.cliente, null);
      const dest = sceltaDestinatario(d.persone, d.destinatario);
      const titolo = el('input', { type: 'text', maxlength: 200, value: dl.titolo || '' });
      const prova = el('input', { type: 'checkbox' });
      const msg = el('p', { class: 'msg', role: 'status' });
      const bCrea = el('button', { class: 'btn primary', type: 'submit', text: T.crea_bozza });

      const form2 = el('form', { class: 'card', novalidate: true },
        el('div', { class: 'passo' }, el('span', { class: 'numero', text: '2' }), el('h2', { text: T.passo2 })),
        N.giaFatte.length ? el('div', { class: 'gia-fatte' }, T.gia_fatte(N.giaFatte.length), ' ',
          N.giaFatte.map((o, i) => [i ? ', ' : '', el('a', { href: '#/offerta/' + o.id,
            text: (o.codice ? o.codice + ' · ' + (T['stato_' + o.stato] || o.stato).toLowerCase() : T.bozza) +
              ' · ' + data(o.aggiornata_il) })])) : null,
        el('h3', { class: 'sottotitolo', text: T.il_deal }),
        el('dl', { class: 'dati' },
          dato(T.col_deal, dl.titolo || '—', el('span', { class: 'sotto' }, linkPipedrive(d.deal_id))),
          dato(T.col_pipeline, dl.pipeline || '—', dl.fase ? el('span', { class: 'sotto', text: dl.fase }) : null),
          dato(T.col_titolare, dl.titolare || '—', dl.titolare_email ? el('span', { class: 'sotto', text: dl.titolare_email }) : null),
          dato(T.col_valore, dl.valore ? soldi(dl.valore, dl.valuta) : '—')),
        el('h3', { class: 'sottotitolo', text: T.chi_emette }),
        el('div', { class: 'modulo' }, scelta.nodi),
        el('h3', { class: 'sottotitolo', text: T.il_cliente }),
        el('div', { class: 'modulo' }, cli.nodi),
        el('h3', { class: 'sottotitolo', text: T.a_chi_va }),
        el('div', { class: 'modulo' }, (d.persone || []).length ? dest.nodo : el('p', { class: 'vuoto largo', text: T.nessuna_persona })),
        el('h3', { class: 'sottotitolo', text: T.l_offerta }),
        el('div', { class: 'modulo' },
          campo(T.titolo_offerta, titolo, T.titolo_aiuto, 'largo'),
          el('label', { class: 'campo spunta largo' }, prova, T.offerta_prova)),
        el('div', { class: 'azioni-modulo' }, bCrea,
          el('button', { class: 'btn', type: 'button', text: T.annulla, onclick: () => { azzeraNuova(); vai('#/'); } }), msg));

      form2.addEventListener('submit', async e => {
        e.preventDefault();
        const v = scelta.valori();
        if (!v.societa_id) { msg.className = 'msg err'; msg.textContent = T.scegli_societa; return; }
        const dati = Object.assign({}, v, {
          deal_id: Number(d.deal_id), deal: dl, titolo: pulito(titolo.value) || null,
          cliente: cli.cliente(), cliente_finale: cli.clienteFinale(),
          destinatario: senzaPrincipale(dest.scelto()), prova: prova.checked });
        msg.className = 'msg'; msg.textContent = T.creo;
        bCrea.disabled = true;
        try {
          const o = await rpc('offerta_crea', { dati });
          azzeraNuova();
          cacheOfferta = o;
          avviso(T.bozza_creata);
          vai('#/offerta/' + o.id);
        } catch (err) {
          msg.className = 'msg err'; msg.textContent = testoErrore(err);
          bCrea.disabled = false;
        }
      });
      metti(passo2, form2);
    }

    metti($('app'),
      el('div', { class: 'sezione-testa' },
        el('div', null, el('h1', { text: T.nuova_offerta }), el('p', { class: 'spiega', text: T.nuova_spiega })),
        el('div', { class: 'strumenti' },
          el('button', { class: 'btn', type: 'button', text: T.torna_elenco, onclick: () => vai('#/') }))),
      el('div', { class: 'card' },
        el('div', { class: 'passo' }, el('span', { class: 'numero', text: '1' }), el('h2', { text: T.passo1 })),
        form, msgCerca, risultati),
      passo2);
    disegnaRisultati();
    disegnaPasso2();
    if (!N.dettaglio) input.focus();
  }

  // ------------------------------------------------------------------ scheda dell'offerta

  let cacheOfferta = null;

  async function vistaOfferta(id) {
    const mio = ++giro;
    let o = cacheOfferta && cacheOfferta.id === id ? cacheOfferta : null;
    cacheOfferta = null;
    if (!o) {
      metti($('app'), el('p', { class: 'carica', text: T.carico }));
      try { o = await rpc('offerta_leggi', { p_id: id }); }
      catch (e) {
        if (mio !== giro) return;
        metti($('app'),
          el('div', { class: 'card' }, el('p', { class: 'msg err', text: testoErrore(e) }),
            el('button', { class: 'btn', type: 'button', text: T.torna_elenco, onclick: () => vai('#/') })));
        return;
      }
      if (mio !== giro) return;
    }
    // Il listino dà nomi, descrizioni, unità e prezzi delle voci. Per modificare una bozza è indispensabile;
    // per leggere un'offerta emessa, senza listino si mostra il codice.
    if (!LISTINO) {
      try { await caricaListino(); }
      catch (e) {
        if (mio !== giro) return;
        if (o.stato === 'bozza') {
          metti($('app'), el('div', { class: 'card' },
            el('p', { class: 'msg err', text: T.err_listino_non_caricato }),
            el('div', { class: 'azioni-modulo' },
              el('button', { class: 'btn primary', type: 'button', text: T.riprova, onclick: () => { cacheOfferta = o; vistaOfferta(o.id); } }),
              el('button', { class: 'btn', type: 'button', text: T.torna_elenco, onclick: () => vai('#/') }))));
          return;
        }
      }
      if (mio !== giro) return;
    }
    disegnaOfferta(o, mio);
  }

  // ------------------------------------------------------------------ listino

  let LISTINO = null, LISTINO_ORDINE = [];
  async function caricaListino() {
    const l = await rpc('listino_elenco');
    LISTINO_ORDINE = Array.isArray(l) ? l : [];
    LISTINO = new Map(LISTINO_ORDINE.map(x => [x.codice, x]));
  }
  const articolo = codice => (LISTINO && LISTINO.get(codice)) || null;
  const inLingua = (v, l) => (v && typeof v === 'object' ? v[l] || v.it || v.en || '' : v || '');
  function nomeArticolo(r, l) {
    if (r.nome) return r.nome;
    const a = articolo(r.codice);
    return (a && inLingua(a.nome, l)) || r.codice;
  }
  function prezzoListino(codice) {
    const a = articolo(codice);
    return a && a.prezzo !== null && a.prezzo !== undefined ? Number(a.prezzo) : null;
  }
  const rigaLibera = codice => { const a = articolo(codice); return !!a && a.stato === 'Riga libera'; };
  // solo la lingua chiesta, senza ripiegare sull'altra: come «l.nome ->> lingua» nel database
  const soloLingua = (v, l) => (v && typeof v === 'object' ? v[l] || '' : v || '');
  const senzaCr = t => String(t === null || t === undefined ? '' : t).replace(/\r/g, '').trim();
  const descListino = (a, l) => (a ? senzaCr(soloLingua(a.descrizione, l)) : '');
  // l'articolo è previsto per la lingua e la valuta dell'offerta?
  const ammesso = (a, l, v) => !a.valute || ((a.valute[l] || []).includes(v));
  const normale = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  // I campi numerici sono di testo: virgola o punto, al massimo 2 decimali, niente separatori delle migliaia.
  function leggiNumero(s) {
    const t = String(s === null || s === undefined ? '' : s).trim().replace(',', '.');
    if (t === '') return null;
    return /^\d{1,9}(\.\d{1,2})?$/.test(t) ? Number(t) : NaN;
  }
  const valido = (n, min, max) => n !== null && !isNaN(n) && n >= min && n <= max;
  const testoNumero = n => (n === null || n === undefined || n === '' ? '' : String(Number(n)).replace('.', lingua === 'it' ? ',' : '.'));

  // ------------------------------------------------------------------ disegno della scheda

  function disegnaOfferta(o, mio) {
    const bozza = o.stato === 'bozza';
    const titoloPagina = o.codice ? o.codice + (o.revisione > 1 ? ' rev. ' + o.revisione : '') : T.bozza;
    const b = bozza ? schedaBozza(o, mio) : null;
    const ultima = ultimaRevisione(o);
    const strumenti = [el('button', { class: 'btn', type: 'button', text: T.torna_elenco, onclick: () => vai('#/') })];
    // offerta emessa: il PDF vero; bozza: l'anteprima con i dati della pagina
    if (!bozza && ultima && ultima.pdf) {
      strumenti.push(el('button', { class: 'btn', type: 'button', text: T.scarica_pdf, onclick: () => scaricaFile(ultima.file_pdf) }));
    } else {
      strumenti.push(el('button', { class: 'btn', type: 'button', text: T.anteprima, onclick: () => apriAnteprima(b ? b.corrente() : daSalvata(o)) }));
    }
    if (bozza && o.revisione > 0) {
      strumenti.push(el('button', { class: 'btn neg', type: 'button', text: T.annulla_revisione, onclick: ev => ripristina(o, mio, ev.target) }));
    }
    if (['emessa', 'rifiutata', 'scaduta'].includes(o.stato)) {
      strumenti.push(el('button', { class: 'btn primary', type: 'button', text: T.nuova_revisione, onclick: ev => rivedi(o, mio, ev.target) }));
    }
    if (bozza && o.revisione === 0) {
      strumenti.push(el('button', { class: 'btn neg', type: 'button', text: T.elimina_bozza, onclick: async ev => {
        if (!await conferma(T.elimina_titolo, T.elimina_testo, T.elimina_bozza)) return;
        ev.target.disabled = true;
        try {
          await rpc('offerta_elimina', { p_id: o.id });
          inSospeso = () => false;
          avviso(T.bozza_eliminata); vai('#/');
        } catch (err) { ev.target.disabled = false; avviso(testoErrore(err), true); }
      } }));
    }

    metti($('app'),
      el('div', { class: 'sezione-testa' },
        el('div', null,
          el('div', { class: 'intestazione-offerta' }, el('h1', { text: titoloPagina }), etichettaStato(o.stato),
            o.prova ? el('span', { class: 'chip info', text: T.prova }) : null),
          el('p', { class: 'spiega', text: [o.titolo, (o.cliente || {}).nome].filter(Boolean).join(' · ') })),
        el('div', { class: 'strumenti' }, strumenti)),
      bozza && o.revisione > 0 ? el('p', { class: 'gia-fatte', text: T.revisione_aperta(o.revisione + 1) }) : null,
      bozza ? null : schedaEsito(o, mio),
      bozza || !ultima ? null : schedaDocumenti(o, mio),
      bozza || !ultima ? null : schedaLink(o, mio),
      bozza ? b.dati.nodo : schedaLettura(o),
      schedaDeal(o, o.deal || {}),
      bozza ? b.progetto.nodo : schedaProgettoLettura(o),
      bozza ? b.righe.nodo : schedaRighe(o),
      bozza ? b.approvazione : null,
      bozza && ultima ? schedaDocumenti(o, mio) : null,
      bozza && ultima ? schedaLink(o, mio) : null,
      el('p', { class: 'conta-righe', text: T.storia(dataOra(o.creata_il), nomeCognome(o.creata_da) || '—', dataOra(o.aggiornata_il)) }),
      bozza ? b.barra : null);
  }

  function schedaDeal(o, dl) {
    return el('div', { class: 'card' },
      el('h2', { text: T.deal_pipedrive }),
      el('dl', { class: 'dati' },
        dato(T.col_deal, dl.titolo || '—', el('span', { class: 'sotto' }, linkPipedrive(o.deal_id))),
        dato(T.col_pipeline, dl.pipeline || '—', dl.fase ? el('span', { class: 'sotto', text: dl.fase }) : null),
        dato(T.col_titolare, dl.titolare || '—', dl.titolare_email ? el('span', { class: 'sotto', text: dl.titolare_email }) : null),
        dato(T.col_valore, dl.valore ? soldi(dl.valore, dl.valuta) : '—'),
        dato(T.commerciale, nomeCognome(o.commerciale) || '—',
          o.commerciale && o.commerciale.email ? el('span', { class: 'sotto', text: o.commerciale.email }) : null)),
      el('p', { class: 'nota-campo', text: T.dati_al_momento }));
  }

  // ------------------------------------------------------------------ offerte emesse: sola lettura

  function schedaLettura(o) {
    const c = o.cliente || {}, d = o.destinatario || {};
    return el('div', { class: 'card' },
      el('h2', { text: T.dati_offerta }),
      el('dl', { class: 'dati' },
        dato(T.societa, nomeSocieta(o.societa_id)),
        dato(T.lingua, T['lingua_' + o.lingua] || o.lingua),
        dato(T.valuta, o.valuta),
        dato(T.validita, T.giorni(o.validita_giorni)),
        dato(T.cliente_nome, c.nome || '—', c.indirizzo ? el('span', { class: 'sotto', text: c.indirizzo }) : null,
          c.paese ? el('span', { class: 'sotto', text: c.paese }) : null),
        dato(T.partita_iva, c.partita_iva || '—'),
        dato(T.cliente_finale, o.cliente_finale || T.non_applicabile),
        dato(T.destinatario, d.nome || '—', el('span', { class: 'sotto', text: [d.email, d.telefono, d.ruolo].filter(Boolean).join(' · ') }))));
  }

  function schedaProgettoLettura(o) {
    const t = o.testi || {};
    const blocco = (titolo, ...nodi) => [el('h3', { class: 'sottotitolo', text: titolo }), ...nodi];
    const c = [
      t.paragrafo ? blocco(T.paragrafo, el('p', { class: 'testo-lungo', text: t.paragrafo })) : null,
      (t.punti || []).length ? blocco(T.punti, el('ul', { class: 'punti' }, t.punti.map(p => el('li', { text: p })))) : null,
      t.libero ? blocco(T.testo_libero, el('p', { class: 'testo-lungo', text: t.libero })) : null,
      t.pagamento ? blocco(T.pagamento, el('p', { class: 'testo-lungo', text: t.pagamento })) : null,
      t.condizioni_libere ? blocco(T.condizioni, el('p', { class: 'testo-lungo', text: t.condizioni_libere })) : null,
    ].filter(Boolean);
    return el('div', { class: 'card' }, el('h2', { text: T.il_progetto }),
      c.length ? c : el('p', { class: 'vuoto', text: T.nessun_testo }));
  }

  // Descrizione di una voce: le prime righe, «mostra tutto» per il resto.
  function descrizioneBreve(testo) {
    const t = senzaCr(testo);
    if (!t) return null;
    const corta = t.split('\n').filter(x => x.trim()).length <= 3 && t.length <= 240;
    const box = el('div', { class: 'desc-voce' + (corta ? '' : ' chiusa') }, descNodi(t));
    if (corta) return box;
    const b = el('button', { class: 'btn link piccolo', type: 'button', text: T.mostra_tutto, 'aria-expanded': 'false' });
    b.addEventListener('click', () => {
      const chiusa = box.classList.toggle('chiusa');
      b.textContent = chiusa ? T.mostra_tutto : T.mostra_meno;
      b.setAttribute('aria-expanded', String(!chiusa));
    });
    return [box, b];
  }

  function schedaRighe(o) {
    const righe = o.righe || [];
    const t = o.totali || {};
    return el('div', { class: 'card' },
      el('h2', { text: T.voci_costo }),
      righe.length ? [
        el('div', { class: 'tabella-box' }, el('table', null,
          el('thead', null, el('tr', null, el('th', { text: T.col_articolo }), el('th', { class: 'num', text: T.col_quantita }),
            el('th', { class: 'num', text: T.col_prezzo }), el('th', { class: 'num', text: T.col_sconto }),
            el('th', { class: 'num', text: T.col_netto }))),
          el('tbody', null, righe.map(r => {
            const calc = (t.righe || []).find(x => x.id === r.id) || {};
            const a = articolo(r.codice), li = r.listino && typeof r.listino === 'object' ? r.listino : null;
            const prezzoCambiato = li && li.prezzo !== null && li.prezzo !== undefined && r.prezzo !== null && r.prezzo !== undefined;
            const desc = r.descrizione !== null && r.descrizione !== undefined ? r.descrizione : (a ? soloLingua(a.descrizione, o.lingua) : '');
            return el('tr', null,
              el('td', { class: 'articolo' }, el('span', { class: 'nome-articolo', text: nomeArticolo(r, o.lingua) }),
                r.modificata ? el('span', { class: 'chip warn', text: T.modificata }) : null,
                r.facoltativa ? el('span', { class: 'chip info', text: T.facoltativa }) : null,
                li ? el('span', { class: 'sotto riferimento', text: T.listino_era([r.nome && li.nome ? '«' + li.nome + '»' : null,
                  prezzoCambiato ? soldi(li.prezzo, o.valuta) : null, r.descrizione !== null && r.descrizione !== undefined ? T.descrizione_cambiata : null]
                  .filter(Boolean).join(' · ')) }) : null,
                descrizioneBreve(desc),
                r.nota ? el('span', { class: 'sotto', text: r.nota }) : null),
              el('td', { class: 'num', text: numero(r.quantita) }),
              el('td', { class: 'num' }, calc.prezzo === null || calc.prezzo === undefined ? T.manca_prezzo : soldi(calc.prezzo, o.valuta),
                prezzoCambiato ? el('span', { class: 'sotto barrato', text: T.listino_breve + ' ' + soldi(li.prezzo, o.valuta) }) : null,
                a ? el('span', { class: 'sotto', text: '/ ' + inLingua(a.unita, o.lingua) }) : null),
              el('td', { class: 'num', text: Number(r.sconto) ? pct(r.sconto) : '' }),
              el('td', { class: 'num' + (r.facoltativa ? ' fuori' : ''), text: calc.netto === null || calc.netto === undefined ? '—' : soldi(calc.netto, o.valuta) }));
          })))),
        el('div', { class: 'piede-righe' }, el('div', { class: 'totali-box' },
          tabellaTotali(t, o.valuta, o.sconto_finale, righe.filter(r => r.modificata).length))),
      ] : el('p', { class: 'vuoto', text: T.nessuna_voce }));
  }

  // Totali: le righe di sconto compaiono solo se ci sono sconti; sotto, i segnali dell'elenco.
  // «nMod»: quante voci hanno nome, descrizione o prezzo cambiati rispetto al listino.
  function tabellaTotali(t, valuta, sfPct, nMod) {
    const riga = (etichetta, valore, classe) => el('tr', classe ? { class: classe } : null,
      el('td', { text: etichetta }), el('td', { class: 'num', text: valore }));
    const sr = Number(t.sconti_righe) || 0, sf = Number(t.sconto_finale) || 0;
    return [
      el('table', { class: 'totali' }, el('tbody', null,
        sr || sf ? riga(T.tot_listino, soldi(t.listino, valuta)) : null,
        sr ? riga(T.sconti_righe, '− ' + soldi(sr, valuta), 'sconto') : null,
        sr && sf ? riga(T.subtotale, soldi(t.subtotale, valuta)) : null,
        sf ? riga(T.sconto_finale(pct(sfPct)), '− ' + soldi(sf, valuta), 'sconto') : null,
        riga(T.totale_offerta, soldi(t.totale, valuta), 'totale'))),
      el('div', { class: 'segnali' },
        Number(t.sconto_pct) > 0 ? el('span', { class: 'chip ' + (t.segnala ? 'warn' : 'info'),
          text: (Number(t.listino_rif) > Number(t.listino) ? T.sotto_listino(pct(t.sconto_pct)) : T.sconto_complessivo(pct(t.sconto_pct)))
            + (t.segnala ? ' · ' + T.segnalata : '') }) : null,
        nMod ? el('span', { class: 'chip warn', text: T.voci_modificate(nMod) }) : null,
        t.senza_prezzo ? el('span', { class: 'chip neg', text: T.senza_prezzo(t.senza_prezzo) + ' · ' + T.non_emettibile }) : null),
    ];
  }

  // ------------------------------------------------------------------ bozza: tre parti e un solo «Salva»
  // Si mandano solo i campi cambiati, con il contatore delle modifiche:
  // se intanto un'altra persona ha salvato, il database rifiuta e si ricarica.

  function schedaBozza(o, mio) {
    const dati = editorDati(o, mio);
    const progetto = editorProgetto(o);
    const righe = editorRighe(o, { societa: () => dati.valori().societa_id, lingua: () => dati.valori().lingua,
      valuta: () => dati.valori().valuta });
    const ai = pannelloAI(o, mio, dati, progetto, righe);
    progetto.nodo.insertBefore(ai.nodo, progetto.nodo.querySelector('.modulo'));
    const msg = el('p', { class: 'msg', role: 'status' });
    const stato = el('span', { class: 'non-salvate' });
    const bSalva = el('button', { class: 'btn primary', type: 'button', text: T.salva_modifiche });
    const bEmetti = el('button', { class: 'btn primary', type: 'button', text: T.emetti });
    const perEmettere = el('span', { class: 'aiuto per-emettere' });
    const manca = mancanze(o);
    const cambiati = () => Object.assign({}, dati.cambiati(), progetto.cambiati(), righe.cambiati());
    const nonSalvate = () => Object.keys(cambiati()).length > 0;
    let conflitto = false;
    function segna() {
      const n = Object.keys(cambiati()).length;
      bSalva.disabled = !n || conflitto;
      stato.textContent = n ? T.non_salvate : '';
      // si emette quello che è salvato: con modifiche in sospeso, o con qualcosa che manca, il pulsante è spento
      bEmetti.disabled = n > 0 || conflitto || manca.length > 0;
      perEmettere.textContent = n ? T.emetti_prima_salva : manca.length ? T.per_emettere + manca.join('; ') + '.' : '';
      if (!conflitto) { msg.textContent = ''; msg.className = 'msg'; }
    }
    dati.suModifica(segna);
    progetto.suModifica(segna);
    righe.suModifica(segna);
    dati.suCambioSocieta(() => righe.ridisegna());   // nomi, valute e prezzi delle voci seguono lingua e valuta
    inSospeso = nonSalvate;
    segna();
    bEmetti.addEventListener('click', async () => {
      if (nonSalvate() || manca.length) return;
      if (!await conferma(T.emetti_titolo, T.emetti_testo(o.revisione + 1, o.prova, o.pipedrive_previsto), T.emetti, 'primary')) return;
      emetti(o, mio);
    });

    bSalva.addEventListener('click', async () => {
      const d = cambiati();
      if (!Object.keys(d).length) return;
      const errori = [...dati.controlla(), ...progetto.controlla(), ...righe.controlla()];
      if (errori.length) {
        msg.className = 'msg err';
        msg.textContent = errori[0] + (errori.length > 1 ? ' ' + T.altri_errori(errori.length - 1) : '');
        return;
      }
      bSalva.disabled = true;
      msg.className = 'msg'; msg.textContent = T.salvo;
      const attesi = righe.conti();
      try {
        const nuova = await rpc('offerta_salva', { p_id: o.id, p_modifiche: o.modifiche, dati: d });
        if (mio !== giro) return;
        inSospeso = () => false;
        // i conti della pagina e quelli del database devono coincidere al centesimo
        const tot = nuova && nuova.totali;
        if (tot && Math.round(Number(tot.totale) * 100) !== Math.round(attesi.totale * 100)) {
          console.error('Totale diverso fra pagina e database', attesi.totale, tot.totale);
        }
        avviso(T.salvata);
        disegnaOfferta(nuova, mio);
      } catch (err) {
        if (mio !== giro) return;
        msg.className = 'msg err';
        msg.textContent = testoErrore(err);
        if (err.codice === 'modificata_da_altri') {
          conflitto = true;
          msg.append(' ', el('button', { class: 'btn link', type: 'button', text: T.ricarica, onclick: () => { inSospeso = () => false; vistaOfferta(o.id); } }));
        } else bSalva.disabled = false;
        bEmetti.disabled = true;
      }
    });

    const corrente = () => Object.assign({}, o, dati.valori(),
      { testi: progetto.valori(), righe: righe.perAnteprima(), sconto_finale: righe.scontoFinale() });
    const barra = el('div', { class: 'barra-salva' },
      bSalva, bEmetti,
      el('button', { class: 'btn', type: 'button', text: T.anteprima, onclick: () => apriAnteprima(corrente()) }),
      stato, msg, perEmettere);
    const approvazione = (o.approvazione || {}).serve ? schedaApprovazione(o, mio, nonSalvate) : null;
    return { dati, progetto, righe, barra, corrente, approvazione };
  }

  // Dati della bozza: società, lingua, valuta, cliente, destinatario, titolo e validità.
  function editorDati(o, mio) {
    const scelta = sceltaSocieta({ societa_id: o.societa_id, lingua: o.lingua, valuta: o.valuta },
      (o.cliente || {}).paese, o.valuta, !!o.codice);
    const cli = campiCliente(o.cliente, o.cliente_finale);
    const titolo = el('input', { type: 'text', maxlength: 200, value: o.titolo || '' });
    const validita = el('input', { type: 'number', min: 1, max: 365, step: 1, value: String(o.validita_giorni) });
    const ascolti = [];
    const avvisa = () => ascolti.forEach(f => f());

    // destinatario: si cambia rileggendo le persone da Pipedrive
    const destinatario = o.destinatario || {};
    let dest = null;
    const boxDest = el('div', { class: 'campo largo' });
    metti(boxDest, T.destinatario,
      el('span', { class: 'anteprima', text: destinatario.nome ? [destinatario.nome, destinatario.email, destinatario.telefono, destinatario.ruolo].filter(Boolean).join(' · ') : T.nessun_destinatario }),
      el('button', { class: 'btn link', type: 'button', text: T.cambia_destinatario, onclick: async ev => {
        ev.target.disabled = true; ev.target.textContent = T.leggo_deal;
        try {
          const r = await pipedrive({ azione: 'leggi', deal_id: Number(o.deal_id) });
          if (mio !== giro) return;
          if (!(r.persone || []).length) { ev.target.textContent = T.nessuna_persona; return; }
          dest = sceltaDestinatario(r.persone, destinatario);
          dest.sel.addEventListener('change', avvisa);
          boxDest.replaceWith(dest.nodo);
          avvisa();
        } catch (err) {
          ev.target.disabled = false; ev.target.textContent = T.cambia_destinatario;
          avviso(testoErrore(err), true);
        }
      } }));

    const valori = () => {
      const v = scelta.valori();
      return {
        societa_id: v.societa_id, lingua: v.lingua, valuta: v.valuta,
        titolo: pulito(titolo.value) || '',
        cliente: cli.cliente(), cliente_finale: cli.clienteFinale(),
        validita_giorni: Number(validita.value),
        destinatario: dest ? senzaPrincipale(dest.scelto()) : destinatario,
      };
    };
    const iniziali = JSON.stringify(valori());
    function cambiati() {
      const ora = valori(), prima = JSON.parse(iniziali), d = {};
      for (const k of Object.keys(ora)) if (JSON.stringify(ora[k]) !== JSON.stringify(prima[k])) d[k] = ora[k];
      return d;
    }
    const validitaOk = () => { const v = Number(validita.value); return validita.value !== '' && Number.isInteger(v) && v >= 1 && v <= 365; };
    function controlla() { return validitaOk() ? [] : [T.err_validita_non_valida]; }
    scelta.suCambio(avvisa);
    [titolo, validita, ...cli.input].forEach(i => i.addEventListener('input', avvisa));
    titolo.addEventListener('input', () => segnaSegnaposto(titolo));
    segnaSegnaposto(titolo);
    validita.addEventListener('input', () => validita.classList.toggle('errato', !validitaOk()));

    const nodo = el('div', { class: 'card' },
      el('h2', { text: T.dati_offerta }),
      el('h3', { class: 'sottotitolo', text: T.chi_emette }),
      el('div', { class: 'modulo' }, scelta.nodi),
      el('h3', { class: 'sottotitolo', text: T.il_cliente }),
      el('div', { class: 'modulo' }, cli.nodi),
      el('h3', { class: 'sottotitolo', text: T.a_chi_va }),
      el('div', { class: 'modulo' }, boxDest),
      el('h3', { class: 'sottotitolo', text: T.l_offerta }),
      el('div', { class: 'modulo' },
        campo(T.titolo_offerta, titolo, null, 'largo'),
        campo(T.validita, validita, T.validita_aiuto)));
    const testoTitolo = { leggi: () => titolo.value, imposta: v => { titolo.value = v; segnaSegnaposto(titolo); avvisa(); } };
    return { nodo, valori, cambiati, controlla, suModifica: f => ascolti.push(f), suCambioSocieta: f => scelta.suCambio(f), titolo: testoTitolo };
  }

  // Testi della sezione «Il progetto». Le clausole già scelte (testi.condizioni) restano come sono.
  function editorProgetto(o) {
    const t = o.testi || {};
    const ascolti = [];
    const avvisa = () => ascolti.forEach(f => f());
    const area = (valore, max, righe) => {
      const x = el('textarea', { rows: righe, maxlength: max, value: valore || '' });
      x.addEventListener('input', () => { segnaSegnaposto(x); aggiorna(); avvisa(); });
      segnaSegnaposto(x);
      return x;
    };
    const paragrafo = area(t.paragrafo, 5000, 4);
    const punti = area((t.punti || []).join('\n'), 20000, 6);
    const libero = area(t.libero, 10000, 3);
    const pagamento = area(t.pagamento, 2000, 2);
    pagamento.placeholder = T.pagamento_esempio;
    const condizioni = area(t.condizioni_libere, 5000, 3);
    const aiutoPunti = el('span', { class: 'aiuto' });
    const listaPunti = () => punti.value.split('\n').map(x => x.trim()).filter(Boolean);

    function valori() {
      const v = {};
      const p = pulito(paragrafo.value); if (p) v.paragrafo = p;
      const pp = listaPunti(); if (pp.length) v.punti = pp;
      const l = pulito(libero.value); if (l) v.libero = l;
      if ((t.condizioni || []).length) v.condizioni = t.condizioni;
      const c = pulito(condizioni.value); if (c) v.condizioni_libere = c;
      const pg = pulito(pagamento.value); if (pg) v.pagamento = pg;
      return v;
    }
    function errori() {
      const pp = listaPunti(), e = [];
      const lungo = pp.findIndex(x => x.length > 600);
      if (lungo >= 0) e.push(T.punto_lungo(lungo + 1));
      if (pp.length > 30) e.push(T.err_troppi_punti);
      if (new TextEncoder().encode(JSON.stringify(valori())).length > 60000) e.push(T.err_testo_troppo_lungo);
      return e;
    }
    function aggiorna() {
      const e = errori();
      aiutoPunti.textContent = e.length ? e[0] : T.punti_aiuto(listaPunti().length);
      aiutoPunti.classList.toggle('errore', e.length > 0);
      punti.classList.toggle('errato', e.length > 0);
    }
    aggiorna();
    const iniziali = JSON.stringify(valori());

    const nodo = el('div', { class: 'card' },
      el('h2', { text: T.il_progetto }),
      el('p', { class: 'spiega', text: T.progetto_spiega }),
      el('div', { class: 'modulo' },
        campo(T.paragrafo, paragrafo, T.paragrafo_aiuto, 'largo'),
        el('label', { class: 'campo largo' }, T.punti, punti, aiutoPunti),
        campo(T.testo_libero, libero, T.testo_libero_aiuto, 'largo'),
        campo(T.pagamento, pagamento, T.pagamento_aiuto, 'largo'),
        campo(T.condizioni, condizioni, T.condizioni_aiuto, 'largo')));
    const scrivi = (x, v) => { x.value = v; segnaSegnaposto(x); aggiorna(); avvisa(); };
    return {
      nodo, valori, controlla: errori, suModifica: f => ascolti.push(f),
      cambiati: () => (JSON.stringify(valori()) !== iniziali ? { testi: valori() } : {}),
      paragrafo: { leggi: () => paragrafo.value, imposta: v => scrivi(paragrafo, v) },
      punti: { leggi: () => punti.value, imposta: v => scrivi(punti, v) },
    };
  }

  // «[da completare: …]» lasciato dall'AI (o scritto a mano): il campo si colora, ed «Emetti» si ferma (crm_12)
  const SEGNAPOSTO = /\[\s*(da completare|to be completed)/i;
  function segnaSegnaposto(x) { x.classList.toggle('da-completare', SEGNAPOSTO.test(x.value)); }
  const haSegnaposto = o => SEGNAPOSTO.test(o.titolo || '') || SEGNAPOSTO.test(JSON.stringify(o.testi || {}));

  // Riquadro «Scrivi con l'AI» nella sezione «Il progetto» (crm_12, PROPOSTA-BOZZA-AI.md).
  // L'AI legge il brief, le voci salvate e, con la spunta, email e note del deal; propone titolo, descrizione e
  // «cosa comprende». I testi vanno nei campi solo con «Usa», e si salvano solo con «Salva le modifiche».
  function pannelloAI(o, mio, dati, progetto, righe) {
    const brief = el('textarea', { rows: 5, maxlength: 20000, placeholder: T.ai_brief_esempio });
    const spunta = el('input', { type: 'checkbox' });
    const conDeal = Number(o.deal_id) > 0;
    const msg = el('p', { class: 'msg', role: 'status' });
    const esito = el('div', { class: 'ai-esito' });
    const bScrivi = el('button', { class: 'btn primary', type: 'button', text: T.ai_scrivi_bozza });
    const box = el('div', { class: 'ai-box', hidden: true },
      campo(T.ai_brief, brief, T.ai_brief_aiuto, 'largo'),
      conDeal ? el('label', { class: 'spunta' }, spunta, ' ', T.ai_usa_email) : null,
      conDeal ? el('p', { class: 'aiuto', text: T.ai_usa_email_aiuto }) : null,
      el('div', { class: 'ai-azioni' }, bScrivi, msg),
      esito);
    const bApri = el('button', { class: 'btn', type: 'button', text: T.ai_apri, onclick: () => {
      box.hidden = !box.hidden;
      bApri.textContent = box.hidden ? T.ai_apri : T.ai_chiudi;
      if (!box.hidden) brief.focus();
    } });
    const nodo = el('div', { class: 'ai-pannello' }, bApri, box);

    let prima = null;   // i testi di prima del primo «Usa», per «Annulla»
    const campi = {
      titolo: dati.titolo,
      paragrafo: progetto.paragrafo,
      punti: progetto.punti,
    };
    function usa(chiave, valore) {
      if (!prima) prima = { titolo: campi.titolo.leggi(), paragrafo: campi.paragrafo.leggi(), punti: campi.punti.leggi() };
      campi[chiave].imposta(valore);
    }

    function mostra(r) {
      const p = r.proposta, f = r.fonti || {};
      prima = null;
      const testoPunti = (p.punti || []).join('\n');
      const proposte = [
        ['titolo', T.titolo_offerta, p.titolo, el('p', { class: 'ai-testo', text: p.titolo })],
        ['paragrafo', T.paragrafo, p.paragrafo, el('p', { class: 'ai-testo', text: p.paragrafo })],
        ['punti', T.punti, testoPunti, el('ul', { class: 'ai-testo' }, (p.punti || []).map(x => el('li', { text: x })))],
      ].filter(([, , v]) => v);
      const bAnnulla = el('button', { class: 'btn link', type: 'button', text: T.ai_annulla, disabled: true });
      const bTutto = el('button', { class: 'btn', type: 'button', text: T.ai_usa_tutto });
      const bottoni = [];
      const blocchi = proposte.map(([k, etichetta, valore, vista]) => {
        const b = el('button', { class: 'btn', type: 'button', text: T.ai_usa });
        b.addEventListener('click', () => { usa(k, valore); b.disabled = true; b.textContent = T.ai_usato; bAnnulla.disabled = false; });
        bottoni.push(b);
        return el('div', { class: 'ai-proposta' + (SEGNAPOSTO.test(valore) ? ' da-completare' : '') },
          el('div', { class: 'ai-proposta-testa' }, el('strong', { text: etichetta }), b), vista);
      });
      bTutto.addEventListener('click', () => { bottoni.forEach(b => { if (!b.disabled) b.click(); }); bTutto.disabled = true; });
      bAnnulla.addEventListener('click', () => {
        if (!prima) return;
        for (const k of Object.keys(campi)) campi[k].imposta(prima[k]);
        prima = null;
        bottoni.forEach(b => { b.disabled = false; b.textContent = T.ai_usa; });
        bTutto.disabled = false; bAnnulla.disabled = true;
      });
      const fonti = [f.brief ? T.ai_fonte_brief : null,
        f.email && !f.email_errore ? T.ai_fonte_email(Number(f.email_lette) || 0, Number(f.note_lette) || 0) : null].filter(Boolean).join(' · ');
      metti(esito,
        el('p', { class: 'aiuto' }, T.ai_letti + fonti + (r.costo_usd !== undefined ? ' · ' + T.ai_costo(Number(r.costo_usd)) : '')),
        f.email_errore ? el('p', { class: 'msg err', text: T.ai_email_non_lette }) : null,
        p.da_controllare ? el('p', { class: 'ai-nota' }, el('strong', { text: T.ai_da_controllare }), ' ', p.da_controllare) : null,
        blocchi,
        el('div', { class: 'ai-azioni' }, bTutto, bAnnulla),
        el('p', { class: 'aiuto', text: T.ai_poi_salva }));
    }

    bScrivi.addEventListener('click', async () => {
      const testo = brief.value.trim(), email = conDeal && spunta.checked;
      if (!testo && !email) { msg.className = 'msg err'; msg.textContent = T.err_brief_mancante; return; }
      const avvisoVoci = Object.keys(righe.cambiati()).length ? T.ai_voci_non_salvate : '';
      bScrivi.disabled = true; brief.disabled = true; spunta.disabled = true;
      msg.className = 'msg'; msg.textContent = T.ai_scrivo + (avvisoVoci ? ' ' + avvisoVoci : '');
      try {
        const r = await pipedrive({ offerta_id: o.id, brief: testo, email, pagina: lingua }, 'crm-offerta-bozza');
        if (mio !== giro) return;
        if (!r || !r.proposta) throw new Errore('nessuna_proposta');
        msg.textContent = avvisoVoci;
        mostra(r);
      } catch (err) {
        if (mio !== giro) return;
        msg.className = 'msg err'; msg.textContent = testoErrore(err);
      } finally {
        if (mio === giro) { bScrivi.disabled = false; brief.disabled = false; spunta.disabled = false; bScrivi.textContent = T.ai_scrivi_ancora; }
      }
    });
    return { nodo };
  }

  // Voci di costo. Gli articoli vengono dal listino; con «✎» si cambiano nome, descrizione e prezzo di una voce
  // (crm_09): il cliente vede i valori nuovi come se fossero quelli di listino, mentre qui la voce resta segnata
  // «modificata», con il listino del momento accanto. Una voce cambiata si può salvare tra i «prodotti modificati»
  // della società, per riusarla in altre offerte.
  function editorRighe(o, ctx) {
    let k = 0;
    const righe = (o.righe || []).map(r => ({
      k: ++k, codice: r.codice, quantita: testoNumero(r.quantita), prezzo: testoNumero(r.prezzo),
      sconto: Number(r.sconto) ? testoNumero(r.sconto) : '', facoltativa: !!r.facoltativa,
      nome: r.nome || '', nota: r.nota || '', descrizione: r.descrizione || '', prodotto_id: r.prodotto_id || null, aperta: false }));
    const ascolti = [];
    const avvisa = () => ascolti.forEach(f => f());
    const inSconto = el('input', { type: 'text', inputmode: 'decimal', class: 'num', autocomplete: 'off',
      value: Number(o.sconto_finale) ? testoNumero(o.sconto_finale) : '', placeholder: '0' });
    inSconto.addEventListener('input', () => { aggiornaConti(); avvisa(); });

    // la riga come la vuole offerta_salva: i valori uguali al listino non sono modifiche (come nel database)
    function perDb(r) {
      const l = ctx.lingua(), a = articolo(r.codice), pl = prezzoListino(r.codice), libera = rigaLibera(r.codice);
      const q = leggiNumero(r.quantita), s = leggiNumero(r.sconto);
      let p = leggiNumero(r.prezzo);
      if (p !== null && pl !== null && p === pl) p = null;
      let nome = pulito(r.nome) || null;
      if (nome && !libera && a && nome === soloLingua(a.nome, l)) nome = null;
      let desc = senzaCr(r.descrizione) || null;
      if (desc && a && desc === descListino(a, l)) desc = null;
      return {
        codice: r.codice, quantita: q, prezzo: p,
        sconto: s === null ? 0 : s, facoltativa: r.facoltativa,
        nome, nota: pulito(r.nota) || null, descrizione: desc, prodotto_id: r.prodotto_id || null,
      };
    }
    // voce modificata: nome, descrizione o prezzo diversi dal listino (la «Riga libera» si scrive sempre)
    function modificata(r) {
      if (rigaLibera(r.codice)) return false;
      const x = perDb(r);
      return x.nome !== null || x.descrizione !== null || (x.prezzo !== null && prezzoListino(r.codice) !== null);
    }
    // la riga per i conti: vince il prezzo della voce; i campi non validi contano zero (il salvataggio li blocca)
    function perConti(r) {
      const pl = prezzoListino(r.codice), p = leggiNumero(r.prezzo);
      const q = leggiNumero(r.quantita), s = leggiNumero(r.sconto);
      return { prezzo: valido(p, 0, 10000000) ? p : pl, rif: pl, quantita: valido(q, 0, 1000000) ? q : 0,
        sconto: valido(s, 0, 100) ? s : 0, facoltativa: r.facoltativa };
    }
    const scontoFinale = () => { const s = leggiNumero(inSconto.value); return valido(s, 0, 100) ? s : 0; };
    const contiOra = () => CONTI.conti(righe.map(perConti), scontoFinale());
    const nomeOra = (r, l) => pulito(r.nome) || nomeArticolo({ codice: r.codice }, l);

    function errori() {
      const e = [];
      righe.forEach((r, i) => {
        const n = i + 1;
        if (!articolo(r.codice)) e.push(T.riga_err(n, T.err_articolo_non_valido));
        const q = leggiNumero(r.quantita);
        if (!valido(q, 0.01, 1000000)) e.push(T.riga_err(n, T.err_quantita_non_valida));
        const p = leggiNumero(r.prezzo);
        if (p !== null && !valido(p, 0, 10000000)) e.push(T.riga_err(n, T.err_prezzo_non_valido));
        const s = leggiNumero(r.sconto);
        if (s !== null && !valido(s, 0, 100)) e.push(T.riga_err(n, T.err_sconto_non_valido));
        if (rigaLibera(r.codice) && !pulito(r.nome)) e.push(T.riga_err(n, T.err_nome_mancante));
        if (senzaCr(r.descrizione).length > 4000) e.push(T.riga_err(n, T.err_descrizione_lunga));
      });
      const sf = leggiNumero(inSconto.value);
      if (sf !== null && !valido(sf, 0, 100)) e.push(T.err_sconto_finale);
      if (righe.length > 100) e.push(T.err_troppe_righe);
      return e;
    }

    // tabella delle voci
    const corpo = el('tbody');
    const vuoto = el('p', { class: 'vuoto', text: T.nessuna_riga });
    const boxTabella = el('div', { class: 'tabella-box righe-box' },
      el('table', { class: 'righe' },
        el('thead', null, el('tr', null,
          el('th', { text: T.col_articolo }), el('th', { class: 'num', text: T.col_quantita }),
          el('th', { class: 'num', text: T.col_prezzo }), el('th', { class: 'num', text: T.col_sconto + ' %' }),
          el('th', { class: 'centro', text: T.col_facoltativa }), el('th', { class: 'num', text: T.col_netto }),
          el('th', { class: 'centro', text: T.col_azioni }))),
        corpo));
    const boxTotali = el('div', { class: 'totali-box' });
    const vivi = new Map();   // per ogni riga: le celle da aggiornare senza ridisegnare (il cursore resta dov'è)

    function disegnaRighe() {
      vivi.clear();
      const l = ctx.lingua(), v = ctx.valuta();
      metti(corpo, righe.map((r, i) => rigaNodo(r, i, l, v)));
      boxTabella.hidden = !righe.length;
      vuoto.hidden = righe.length > 0;
      aggiornaConti();
    }
    function rigaNodo(r, i, l, v) {
      const a = articolo(r.codice);
      const pl = prezzoListino(r.codice);
      const libera = rigaLibera(r.codice);
      const ingresso = (campo, props) => {
        const x = el('input', Object.assign({ type: 'text', autocomplete: 'off', value: r[campo] }, props));
        x.addEventListener('input', () => { r[campo] = x.value; aggiornaConti(); avvisa(); });
        return x;
      };
      const q = ingresso('quantita', { inputmode: 'decimal', class: 'num corto', 'aria-label': T.col_quantita });
      const p = pl === null ? ingresso('prezzo', { inputmode: 'decimal', class: 'num medio', placeholder: T.prezzo_ph, 'aria-label': T.col_prezzo }) : null;
      const s = ingresso('sconto', { inputmode: 'decimal', class: 'num corto', placeholder: '0', 'aria-label': T.col_sconto });
      const nome = libera ? ingresso('nome', { maxlength: 200, class: 'nome-riga', placeholder: T.nome_riga_ph, 'aria-label': T.nome_riga }) : null;
      const nota = ingresso('nota', { maxlength: 2000, class: 'nota-riga', placeholder: T.nota_ph, 'aria-label': T.nota });
      const fac = el('input', { type: 'checkbox', checked: r.facoltativa, 'aria-label': T.col_facoltativa });
      fac.addEventListener('change', () => { r.facoltativa = fac.checked; aggiornaConti(); avvisa(); });
      const netto = el('td', { class: 'num netto' });
      const nomeEl = libera ? null : el('span', { class: 'nome-articolo' });
      const chipMod = el('span', { class: 'chip warn', text: T.modificata, hidden: true });
      const rif = el('span', { class: 'sotto riferimento', hidden: true });
      const prezzoBox = pl === null ? null : el('span', { class: 'prezzo-voce' });
      const pannello = r.aperta ? pannelloModifica(r, a, pl, libera, l, v) : null;
      vivi.set(r.k, { netto, q, p, s, nome, nomeEl, chipMod, rif, prezzoBox, pp: pannello && pannello.prezzo });
      const sposta = d => { const j = i + d; [righe[i], righe[j]] = [righe[j], righe[i]]; disegnaRighe(); avvisa(); };
      const chip = a && a.stato === 'Al costo' ? T.al_costo : a && a.stato === 'Listino SMS a parte' ? T.listino_sms : null;
      const tr = el('tr', r.aperta ? { class: 'aperta' } : null,
        el('td', { class: 'articolo' },
          libera ? nome : nomeEl,
          el('span', { class: 'sotto' }, r.codice, chipMod,
            r.prodotto_id ? el('span', { class: 'chip info', text: T.da_prodotto }) : null,
            chip ? el('span', { class: 'chip info', text: chip }) : null,
            !a ? el('span', { class: 'chip neg', text: T.fuori_listino }) : null,
            a && !ammesso(a, l, v) ? el('span', { class: 'chip warn', text: T.non_in_valuta(v) }) : null),
          rif,
          r.aperta ? null : descrizioneBreve(senzaCr(r.descrizione) || (a ? descListino(a, l) : '')),
          nota),
        el('td', { class: 'num' }, q),
        el('td', { class: 'num' }, pl === null ? p : prezzoBox,
          a ? el('span', { class: 'sotto', text: '/ ' + inLingua(a.unita, l) }) : null),
        el('td', { class: 'num' }, s),
        el('td', { class: 'centro' }, fac),
        netto,
        el('td', { class: 'azioni centro' },
          el('button', { class: 'btn piccolo' + (r.aperta ? ' attivo' : ''), type: 'button', text: '✎', title: T.modifica_voce,
            'aria-label': T.modifica_voce, 'aria-expanded': String(r.aperta), disabled: !a,
            onclick: () => { r.aperta = !r.aperta; disegnaRighe(); } }),
          el('button', { class: 'btn piccolo', type: 'button', text: '↑', title: T.su, 'aria-label': T.su, disabled: i === 0, onclick: () => sposta(-1) }),
          el('button', { class: 'btn piccolo', type: 'button', text: '↓', title: T.giu, 'aria-label': T.giu, disabled: i === righe.length - 1, onclick: () => sposta(1) }),
          el('button', { class: 'btn piccolo neg', type: 'button', text: '✕', title: T.togli, 'aria-label': T.togli,
            onclick: () => { righe.splice(i, 1); disegnaRighe(); disegnaRisultati(); avvisa(); } })));
      return pannello ? [tr, pannello.tr] : tr;
    }

    // «Modifica»: nome, descrizione e prezzo della voce; «Torna al listino»; «Salva tra i prodotti modificati»
    function pannelloModifica(r, a, pl, libera, l, v) {
      const vivo = (x, campo) => { x.addEventListener('input', () => { r[campo] = x.value; aggiornaConti(); avvisa(); }); return x; };
      const inNome = libera ? null : vivo(el('input', { type: 'text', maxlength: 200, autocomplete: 'off',
        value: pulito(r.nome) || soloLingua(a.nome, l) || inLingua(a.nome, l), placeholder: inLingua(a.nome, l) }), 'nome');
      const inDesc = vivo(el('textarea', { rows: 6, maxlength: 4000,
        value: senzaCr(r.descrizione) || descListino(a, l), placeholder: T.descrizione_ph }), 'descrizione');
      const inPrezzo = pl === null ? null : vivo(el('input', { type: 'text', inputmode: 'decimal', class: 'num medio', autocomplete: 'off',
        value: leggiNumero(r.prezzo) !== null ? r.prezzo : testoNumero(pl), placeholder: testoNumero(pl) }), 'prezzo');
      const msg = el('p', { class: 'msg', role: 'status' });
      const bSalvaPm = el('button', { class: 'btn', type: 'button', text: T.pm_salva });
      bSalvaPm.addEventListener('click', () => salvaProdotto(r, msg, bSalvaPm));
      const torna = () => {
        r.nome = libera ? r.nome : ''; r.descrizione = ''; if (pl !== null) r.prezzo = ''; r.prodotto_id = null;
        disegnaRighe(); avvisa();
      };
      const tr = el('tr', { class: 'modifica-voce' }, el('td', { colspan: 7 },
        el('div', { class: 'pannello-voce' },
          el('p', { class: 'aiuto', text: libera ? T.modifica_libera_aiuto : T.modifica_aiuto }),
          el('div', { class: 'modulo' },
            inNome ? campo(T.nome_voce, inNome, T.listino_valore(inLingua(a.nome, l)), 'largo') : null,
            inPrezzo ? campo(T.prezzo_voce, inPrezzo, T.prezzo_voce_aiuto(soldi(pl, v))) : null,
            campo(T.descrizione_voce, inDesc, T.descrizione_aiuto, 'largo')),
          el('div', { class: 'azioni-modulo' },
            libera ? null : el('button', { class: 'btn', type: 'button', text: T.torna_listino, onclick: torna }),
            bSalvaPm,
            el('button', { class: 'btn link', type: 'button', text: T.chiudi, onclick: () => { r.aperta = false; disegnaRighe(); } })),
          msg)));
      return { tr, prezzo: inPrezzo };
    }

    function aggiornaConti() {
      const l = ctx.lingua(), v = ctx.valuta();
      const c = contiOra();
      let nMod = 0;
      righe.forEach((r, i) => {
        const x = vivi.get(r.k);
        if (!x) return;
        const n = c.righe[i].netto;
        metti(x.netto, n === null ? T.manca_prezzo : soldi(n, v),
          r.facoltativa ? el('span', { class: 'sotto', text: T.fuori_totale }) : null);
        x.netto.classList.toggle('manca', n === null && !r.facoltativa);
        x.netto.classList.toggle('fuori', r.facoltativa);
        x.q.classList.toggle('errato', !valido(leggiNumero(r.quantita), 0.01, 1000000));
        const p = leggiNumero(r.prezzo), pErr = p !== null && !valido(p, 0, 10000000);
        if (x.p) x.p.classList.toggle('errato', pErr);
        if (x.pp) x.pp.classList.toggle('errato', pErr);
        const s = leggiNumero(r.sconto);
        x.s.classList.toggle('errato', s !== null && !valido(s, 0, 100));
        if (x.nome) x.nome.classList.toggle('errato', !pulito(r.nome));
        // nome, prezzo e segno «modificata» seguono quello che si scrive in «Modifica»
        const a = articolo(r.codice), pl = prezzoListino(r.codice), mod = modificata(r);
        if (mod) nMod++;
        if (x.nomeEl) x.nomeEl.textContent = nomeOra(r, l);
        x.chipMod.hidden = !mod;
        if (x.prezzoBox) {
          const proprio = valido(p, 0, 10000000) && p !== pl;
          metti(x.prezzoBox, soldi(proprio ? p : pl, v),
            proprio ? el('span', { class: 'sotto barrato', text: T.listino_breve + ' ' + soldi(pl, v) }) : null);
        }
        x.rif.hidden = !mod;
        if (mod && a) {
          const d = perDb(r);
          x.rif.textContent = T.listino_era([d.nome !== null ? '«' + inLingua(a.nome, l) + '»' : null,
            d.prezzo !== null && pl !== null ? soldi(pl, v) : null, d.descrizione !== null ? T.descrizione_cambiata : null].filter(Boolean).join(' · '));
        }
      });
      const sf = leggiNumero(inSconto.value);
      inSconto.classList.toggle('errato', sf !== null && !valido(sf, 0, 100));
      metti(boxTotali, tabellaTotali(c, v, scontoFinale(), nMod),
        righe.some(r => r.facoltativa) ? el('p', { class: 'nota-campo', text: T.facoltative_fuori }) : null);
    }

    // ricerca nel listino o fra i prodotti modificati della società
    const cerca = el('input', { type: 'search', class: 'cerca-testo', maxlength: 60, placeholder: T.cerca_listino, 'aria-label': T.cerca_listino });
    const selFonte = el('select', { class: 'filtro', 'aria-label': T.fonte },
      el('option', { value: 'listino', text: T.fonte_listino }), el('option', { value: 'pm', text: T.fonte_modificati }));
    const selFam = el('select', { class: 'filtro', 'aria-label': T.famiglia });
    const selMar = el('select', { class: 'filtro', 'aria-label': T.marchio });
    const boxRis = el('div', { class: 'listino-ris' });
    let marcaPredefinita = '';
    function opzioniFiltri() {
      const fam = new Map(), mar = new Set();
      for (const a of LISTINO_ORDINE) {
        const chiave = inLingua(a.famiglia, 'it');
        if (chiave && !fam.has(chiave)) fam.set(chiave, inLingua(a.famiglia, lingua));
        if (a.marchio) mar.add(a.marchio);
      }
      const f = selFam.value, m = selMar.value;
      metti(selFam, el('option', { value: '', text: T.tutte_famiglie }), [...fam].map(([c, n]) => el('option', { value: c, text: n })));
      metti(selMar, el('option', { value: '', text: T.tutti_marchi }), [...mar].map(x => el('option', { value: x, text: x })));
      selFam.value = fam.has(f) ? f : '';
      // Eduversal vende Shocklogic: il filtro parte su quel marchio (si può cambiare); si reimposta solo se cambia la società
      const pred = ctx.societa() === 'EDU' && mar.has('Shocklogic') ? 'Shocklogic' : '';
      const scelto = pred !== marcaPredefinita ? pred : m;
      marcaPredefinita = pred;
      selMar.value = mar.has(scelto) ? scelto : '';
    }
    function trova() {
      const l = ctx.lingua(), v = ctx.valuta();
      const parole = normale(cerca.value).split(/\s+/).filter(Boolean);
      if (!parole.length && !selFam.value) return null;
      return LISTINO_ORDINE.filter(a => ammesso(a, l, v)
        && (!selFam.value || inLingua(a.famiglia, 'it') === selFam.value)
        && (!selMar.value || a.marchio === selMar.value)
        && parole.every(p => normale([a.codice, inLingua(a.nome, 'it'), inLingua(a.nome, 'en'),
          inLingua(a.famiglia, 'it'), inLingua(a.famiglia, 'en'), a.marchio].join(' ')).includes(p)));
    }
    function disegnaRisultati() {
      const pm = selFonte.value === 'pm';
      selFam.hidden = pm; selMar.hidden = pm;
      cerca.placeholder = pm ? T.cerca_modificati : T.cerca_listino;
      cerca.setAttribute('aria-label', cerca.placeholder);
      if (pm) { disegnaPm(); return; }
      const ris = trova();
      if (ris === null) { metti(boxRis, el('p', { class: 'aiuto', text: T.listino_aiuto })); return; }
      if (!ris.length) { metti(boxRis, el('p', { class: 'vuoto', text: T.listino_nessuno })); return; }
      const l = ctx.lingua(), v = ctx.valuta(), pieno = righe.length >= 100;
      metti(boxRis,
        pieno ? el('p', { class: 'msg err', text: T.massimo_righe }) : null,
        el('ul', { class: 'listino-lista' }, ris.slice(0, 40).map(a => el('li', null,
          el('button', { class: 'btn piccolo', type: 'button', text: T.aggiungi, disabled: pieno, onclick: () => aggiungi(a.codice) }),
          el('span', { class: 'voce' },
            el('span', { class: 'nome-articolo', text: inLingua(a.nome, l) || a.codice }),
            el('span', { class: 'sotto', text: [a.codice, inLingua(a.famiglia, lingua), a.marchio].filter(Boolean).join(' · ') })),
          el('span', { class: 'prezzo' }, a.prezzo === null || a.prezzo === undefined
            ? el('span', { class: 'chip info', text: T.prezzo_in_offerta })
            : soldi(a.prezzo, v) + ' / ' + inLingua(a.unita, l))))),
        ris.length > 40 ? el('p', { class: 'aiuto', text: T.listino_troppi(ris.length) }) : null);
    }

    // prodotti modificati: si leggono una volta per società, lingua e valuta dell'offerta
    const PM = new Map();
    const chiavePm = () => [ctx.societa(), ctx.lingua(), ctx.valuta()].join('|');
    async function caricaPm() {
      const c = chiavePm();
      PM.set(c, null);
      disegnaRisultati();
      let r;
      try { r = await rpc('prodotti_modificati_elenco', { filtri: { societa_id: ctx.societa(), lingua: ctx.lingua(), valuta: ctx.valuta() } }); }
      catch (e) { PM.set(c, { errore: testoErrore(e) }); }
      if (r !== undefined) PM.set(c, r || []);
      if (selFonte.value === 'pm' && chiavePm() === c) disegnaRisultati();
    }
    function disegnaPm() {
      const c = chiavePm();
      if (!PM.has(c)) { caricaPm(); return; }
      const elenco = PM.get(c);
      if (elenco === null) { metti(boxRis, el('p', { class: 'carica', text: T.carico })); return; }
      if (!Array.isArray(elenco)) {
        metti(boxRis, el('p', { class: 'msg err', text: elenco.errore },
          ' ', el('button', { class: 'btn link', type: 'button', text: T.riprova, onclick: caricaPm })));
        return;
      }
      if (!elenco.length) { metti(boxRis, el('p', { class: 'vuoto', text: T.pm_nessuno })); return; }
      const v = ctx.valuta(), pieno = righe.length >= 100;
      const parole = normale(cerca.value).split(/\s+/).filter(Boolean);
      const ris = elenco.filter(m => parole.every(p => normale([m.codice, m.nome, m.deal_titolo, m.cliente,
        (m.listino || {}).nome].join(' ')).includes(p)));
      if (!ris.length) { metti(boxRis, el('p', { class: 'vuoto', text: T.listino_nessuno })); return; }
      metti(boxRis,
        el('p', { class: 'aiuto', text: T.pm_aiuto }),
        pieno ? el('p', { class: 'msg err', text: T.massimo_righe }) : null,
        el('ul', { class: 'listino-lista' }, ris.slice(0, 40).map(m => {
          const lp = m.listino && m.listino.prezzo !== null && m.listino.prezzo !== undefined ? Number(m.listino.prezzo) : null;
          return el('li', null,
            el('button', { class: 'btn piccolo', type: 'button', text: T.aggiungi, disabled: pieno || !articolo(m.codice), onclick: () => aggiungiProdotto(m) }),
            el('span', { class: 'voce' },
              el('span', { class: 'nome-articolo', text: m.nome }),
              el('span', { class: 'sotto', text: [m.codice, m.deal_titolo, m.cliente].filter(Boolean).join(' · ') }),
              el('span', { class: 'sotto', text: T.pm_salvato(nomeCognome(m.creato_da) || '—', data(m.creato_il)) })),
            el('span', { class: 'prezzo' },
              m.prezzo === null || m.prezzo === undefined ? el('span', { class: 'chip info', text: T.prezzo_in_offerta }) : soldi(m.prezzo, v),
              lp !== null && lp !== Number(m.prezzo) ? el('span', { class: 'sotto barrato', text: T.listino_breve + ' ' + soldi(lp, v) }) : null,
              m.mio || (io && io.puo_listino) ? el('span', { class: 'sotto' },
                el('button', { class: 'btn link', type: 'button', text: T.archivia, onclick: ev => archiviaPm(m, ev.currentTarget) })) : null));
        })),
        ris.length > 40 ? el('p', { class: 'aiuto', text: T.listino_troppi(ris.length) }) : null);
    }
    async function archiviaPm(m, b) {
      if (!await conferma(T.archivia_titolo, T.archivia_testo(m.nome), T.archivia, 'primary')) return;
      b.disabled = true;
      try { await rpc('prodotto_modificato_archivia', { p_id: m.id, p_attivo: false }); }
      catch (e) { b.disabled = false; avviso(testoErrore(e), true); return; }
      for (const [c, lista] of PM) if (Array.isArray(lista)) PM.set(c, lista.filter(x => x.id !== m.id));
      avviso(T.pm_archiviato(m.nome));
      disegnaRisultati();
    }
    async function salvaProdotto(r, msg, b) {
      const scrivi = (t, err) => { msg.textContent = t || ''; msg.className = 'msg' + (err ? ' err' : ''); };
      if (ctx.societa() !== o.societa_id || ctx.lingua() !== o.lingua || ctx.valuta() !== o.valuta) { scrivi(T.pm_salva_prima, true); return; }
      const libera = rigaLibera(r.codice);
      if (!modificata(r) && !(libera && pulito(r.nome))) { scrivi(T.pm_niente, true); return; }
      const p = leggiNumero(r.prezzo);
      if (p !== null && !valido(p, 0, 10000000)) { scrivi(T.err_prezzo_non_valido, true); return; }
      if (senzaCr(r.descrizione).length > 4000) { scrivi(T.err_descrizione_lunga, true); return; }
      const x = perDb(r);
      b.disabled = true; scrivi(T.salvo);
      let m;
      try {
        m = await rpc('prodotto_modificato_salva', { p_offerta: o.id,
          dati: { codice: r.codice, nome: x.nome, descrizione: x.descrizione, prezzo: x.prezzo } });
      } catch (e) { b.disabled = false; scrivi(testoErrore(e), true); return; }
      r.prodotto_id = m.id;   // la voce ricorda da quale prodotto viene (si salva con l'offerta)
      const c = chiavePm(), lista = PM.get(c);
      if (Array.isArray(lista)) PM.set(c, [m].concat(lista));
      disegnaRighe(); disegnaRisultati(); avvisa();
      avviso(T.pm_salvato_ok(m.nome));
    }

    function aggiungi(codice) {
      if (righe.length >= 100) return;
      righe.push({ k: ++k, codice, quantita: '1', prezzo: '', sconto: '', facoltativa: false, nome: '', nota: '',
        descrizione: '', prodotto_id: null, aperta: false });
      disegnaRighe();
      if (righe.length >= 100) disegnaRisultati();
      avvisa();
      avviso(T.aggiunta(nomeArticolo({ codice }, ctx.lingua())));
      if (rigaLibera(codice)) vivi.get(k).nome.focus();
    }
    function aggiungiProdotto(m) {
      if (righe.length >= 100 || !articolo(m.codice)) return;
      righe.push({ k: ++k, codice: m.codice, quantita: '1', prezzo: m.prezzo === null || m.prezzo === undefined ? '' : testoNumero(m.prezzo),
        sconto: '', facoltativa: false, nome: m.nome || '', nota: '', descrizione: m.descrizione || '', prodotto_id: m.id, aperta: false });
      disegnaRighe();
      if (righe.length >= 100) disegnaRisultati();
      avvisa();
      avviso(T.aggiunta(m.nome));
    }
    cerca.addEventListener('input', disegnaRisultati);
    selFonte.addEventListener('change', disegnaRisultati);
    selFam.addEventListener('change', disegnaRisultati);
    selMar.addEventListener('change', disegnaRisultati);

    const iniziali = JSON.stringify({ r: righe.map(perDb), s: scontoFinale() });
    function cambiati() {
      const d = {}, prima = JSON.parse(iniziali);
      const ora = righe.map(perDb);
      if (JSON.stringify(ora) !== JSON.stringify(prima.r)) d.righe = ora;
      const sf = leggiNumero(inSconto.value);
      const s = sf === null ? 0 : sf;
      if (s !== prima.s) d.sconto_finale = s;
      return d;
    }

    opzioniFiltri();
    disegnaRighe();
    disegnaRisultati();
    const nodo = el('div', { class: 'card' },
      el('h2', { text: T.voci_costo }),
      el('p', { class: 'spiega', text: T.righe_spiega }),
      vuoto, boxTabella,
      el('h3', { class: 'sottotitolo', text: T.aggiungi_voce }),
      el('div', { class: 'filtri' }, selFonte, cerca, selFam, selMar),
      boxRis,
      el('h3', { class: 'sottotitolo', text: T.totali }),
      el('div', { class: 'piede-righe' },
        el('label', { class: 'campo sconto-totale' }, T.sconto_totale, inSconto, el('span', { class: 'aiuto', text: T.sconto_totale_aiuto })),
        boxTotali));
    return {
      nodo, cambiati, controlla: errori, suModifica: f => ascolti.push(f), conti: contiOra, scontoFinale,
      ridisegna: () => { disegnaRighe(); disegnaRisultati(); },
      perAnteprima: () => righe.map(r => { const x = perDb(r);
        return Object.assign(perConti(r), { codice: r.codice, nome: x.nome, descrizione: x.descrizione, nota: x.nota }); }),
    };
  }

  // ------------------------------------------------------------------ fase B: emissione e documenti
  // L'emissione la fa il database (numero, revisione, copia completa e immutabile); subito dopo la pagina
  // crea PDF e Word da quella copia (documenti.js) e li salva nel contenitore privato «offerte». I nomi dei
  // file li decide il database: le regole del contenitore accettano solo quelli, una volta sola.

  const BUCKET = 'offerte';
  const TIPO_PDF = 'application/pdf';
  const TIPO_WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const TIPI = { pdf: TIPO_PDF, jpg: 'image/jpeg', png: 'image/png' };
  const MAX_FILE = 15 * 1024 * 1024;
  // la data di oggi in Italia (AAAA-MM-GG), come la usa il database
  const oggiRoma = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const ultimaRevisione = o => (o.revisioni || []).reduce((a, v) => (!a || v.revisione > a.revisione ? v : a), null);
  const nomeFile = p => String(p || '').split('/').pop();
  const senzaPunto = t => String(t).replace(/\.$/, '');
  function estensione(f) {
    const t = (f.type || '').toLowerCase(), n = (f.name || '').toLowerCase();
    if (t === 'application/pdf' || (!t && /\.pdf$/.test(n))) return 'pdf';
    if (t === 'image/jpeg' || (!t && /\.jpe?g$/.test(n))) return 'jpg';
    if (t === 'image/png' || (!t && /\.png$/.test(n))) return 'png';
    return null;
  }
  const controllaFile = f => (f.size > MAX_FILE ? T.err_file_grande : !estensione(f) ? T.err_file_tipo : null);

  // Cosa manca per emettere, dai dati salvati: gli stessi controlli del database, per dirli tutti insieme.
  function mancanze(o) {
    const m = [], t = o.totali || {}, s = societa(o.societa_id), a = o.approvazione || {};
    if (!(o.righe || []).some(r => !r.facoltativa)) m.push(T.manca_voci);
    if (Number(t.senza_prezzo) > 0) m.push(T.manca_prezzi(Number(t.senza_prezzo)));
    if (!pulito(o.titolo || '')) m.push(T.manca_titolo);
    if (!(o.cliente || {}).nome) m.push(T.manca_cliente);
    if (!(o.testi || {}).pagamento) m.push(T.manca_pagamento);
    if (haSegnaposto(o)) m.push(T.manca_completare);
    if (!s || !(s.termini || []).includes(o.lingua)) m.push(T.manca_tc);
    if (a.serve && !a.valida && !io.puo_approvare) m.push(T.manca_approvazione);
    return m;
  }

  // Finestra che ferma la pagina mentre si emette o si creano i documenti.
  function progresso(testo) {
    const riga = el('p', { class: 'attesa-testo', text: testo, role: 'status', 'aria-live': 'polite' });
    const velo = el('div', { class: 'velo centro', role: 'dialog', 'aria-modal': 'true', 'aria-busy': 'true' },
      el('div', { class: 'dialogo attesa' }, el('div', { class: 'rotella', 'aria-hidden': 'true' }), riga,
        el('p', { class: 'aiuto', text: T.attendi })));
    const blocca = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', blocca);
    document.body.append(velo);
    return {
      testo: t => { riga.textContent = t; },
      chiudi: () => { window.removeEventListener('beforeunload', blocca); velo.remove(); },
    };
  }

  async function caricaFile(percorso, blob, tipo) {
    let r;
    try { r = await sb.storage.from(BUCKET).upload(percorso, blob, { contentType: tipo, upsert: false }); }
    catch (e) { throw new Errore('rete'); }
    if (r.error) {
      const st = String(r.error.statusCode || r.error.status || ''), m = String(r.error.message || '');
      // già salvato da un tentativo precedente: il contenuto è lo stesso, fatto dalla stessa copia
      if (st === '409' || /already exists|duplicate/i.test(m)) return;
      console.error('File non salvato', st, m);
      throw new Errore(/fetch|network|load failed/i.test(m) ? 'rete' : 'file_non_salvato');
    }
  }

  async function scaricaFile(percorso, nome) {
    let r;
    try { r = await sb.storage.from(BUCKET).download(percorso); }
    catch (e) { avviso(T.err_rete, true); return; }
    if (r.error || !r.data) { console.error('File non scaricato', r.error); avviso(T.err_file_non_scaricato, true); return; }
    const url = URL.createObjectURL(r.data);
    const a = el('a', { href: url, download: (nome || nomeFile(percorso)).replace(/[\\/:*?"<>|]+/g, '-') });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 120000);
  }

  // PDF e Word dalla copia dell'emissione; p dice quali file mancano (percorso) e quali no (null).
  async function creaDocumenti(doc, p, passo) {
    if (!window.DOCUMENTI) throw new Errore('libreria_non_caricata');
    if (p.pdf) {
      passo(T.creo_pdf);
      const b = await window.DOCUMENTI.pdf(doc);
      passo(T.carico_file);
      await caricaFile(p.pdf, b, TIPO_PDF);
    }
    if (p.word) {
      passo(T.creo_word);
      const b = await window.DOCUMENTI.word(doc);
      passo(T.carico_file);
      await caricaFile(p.word, b, TIPO_WORD);
    }
  }

  async function emetti(o, mio) {
    const prog = progresso(T.emetto);
    let r;
    try { r = await rpc('offerta_emetti', { p_id: o.id, p_modifiche: o.modifiche }); }
    catch (e) {
      prog.chiudi();
      if (mio !== giro) return;
      avviso(testoErrore(e), true);
      if (e.codice === 'modificata_da_altri') { inSospeso = () => false; vistaOfferta(o.id); }
      return;
    }
    inSospeso = () => false;
    const d = r.documento || {};
    try {
      await creaDocumenti(d, { pdf: r.file_pdf, word: r.file_docx }, prog.testo);
    } catch (e) {
      prog.chiudi();
      console.error('Documenti non creati', e);
      avviso(T.documenti_ko(senzaPunto(testoErrore(e))), true);
      if (mio === giro) vistaOfferta(o.id);
      return;
    }
    // con il PDF salvato, l'offerta va in Pipedrive (se previsto)
    const pd = await scriviPipedrive(o.id, 'emissione', d.revisione, statoPd(ultimaRevisione(r.offerta || {})), prog);
    prog.chiudi();
    avviso(T.emessa_ok(d.codice + ' rev. ' + d.revisione) + pd.testo, pd.errore);
    if (mio === giro) vistaOfferta(o.id);
  }

  // ------------------------------------------------------------------ Pipedrive (fase C)
  // Lo stato di una scrittura viene dal database: non_previsto, da_fare, in_corso, fatto, errore, superata.
  const statoPd = x => ((x && x.pipedrive) || {}).stato || null;
  const daScrivere = stato => stato === 'da_fare' || stato === 'errore';

  // Scrive in Pipedrive con la funzione crm-pipedrive-scrivi: cosa scrivere lo decide il database.
  // Restituisce il testo da aggiungere all'avviso; non lancia errori.
  async function scriviPipedrive(id, azione, revisione, stato, prog) {
    if (!daScrivere(stato)) return { testo: '', errore: false };
    if (prog) prog.testo(T.aggiorno_pipedrive);
    try {
      const x = await pipedrive(azione === 'emissione' ? { azione, offerta_id: id, revisione } : { azione, offerta_id: id }, 'crm-pipedrive-scrivi');
      const v = x && x.valore;
      if (v && v.uguale === false) return { testo: ' ' + T.pd_valore_diverso(soldi(v.pipedrive, v.valuta), soldi(v.offerta, v.valuta)), errore: true };
      return { testo: ' ' + (azione === 'emissione' ? T.pd_ok : T.pd_nota_ok), errore: false };
    } catch (e) {
      console.error('Pipedrive non aggiornato', e);
      return { testo: ' ' + T.pd_ko(senzaPunto(testoErrore(e))), errore: true };
    }
  }

  async function aggiornaPipedrive(o, azione, revisione, stato, mio) {
    if (!await puoLasciare()) return;
    const prog = progresso(T.aggiorno_pipedrive);
    const pd = await scriviPipedrive(o.id, azione, revisione, stato, prog);
    prog.chiudi();
    avviso(pd.testo.trim() || T.pd_ok, pd.errore);
    if (mio === giro) vistaOfferta(o.id);
  }

  // Cella «Pipedrive» di una revisione nella scheda «Documenti».
  function cellaPipedrive(o, v, mio) {
    const p = v.pipedrive || {};
    if (p.stato === 'fatto') {
      const val = p.valore || {};
      return [el('span', { class: 'chip ok', text: T.pd_fatto }),
        el('span', { class: 'sotto', text: dataOra(p.il) }),
        val.uguale === false ? el('span', { class: 'sotto' }, el('span', { class: 'chip warn', text: T.pd_valore_diverso_breve(soldi(val.pipedrive, o.valuta)) })) : null,
        el('span', { class: 'sotto' }, el('a', { href: linkDeal(o.deal_id), target: '_blank', rel: 'noopener', text: T.apri_pipedrive }))];
    }
    if (p.stato === 'superata') return el('span', { class: 'sotto', text: T.pd_superata });
    if (p.stato === 'in_corso') return el('span', { class: 'chip warn', text: T.pd_in_corso });
    if (!daScrivere(p.stato)) return '—';
    const errore = p.stato === 'errore' && p.errore
      ? el('span', { class: 'sotto', text: T.pd_errore_breve(senzaPunto(testoErrore({ codice: p.errore.codice }))) }) : null;
    const bottone = v.pdf
      ? el('button', { class: 'btn piccolo', type: 'button', text: T.pd_aggiorna,
          onclick: ev => { ev.target.disabled = true; aggiornaPipedrive(o, 'emissione', v.revisione, p.stato, mio).finally(() => { ev.target.disabled = false; }); } })
      : el('span', { class: 'sotto', text: T.pd_serve_pdf });
    return [el('span', { class: 'chip ' + (p.stato === 'errore' ? 'neg' : 'warn'), text: p.stato === 'errore' ? T.pd_non_riuscito : T.pd_da_aggiornare }),
      errore, el('span', { class: 'sotto' }, bottone)];
  }

  // Rifà i documenti che mancano di una revisione, dalla sua copia: escono identici.
  async function rifaiDocumenti(o, v, mio) {
    if (!await puoLasciare()) return;
    const prog = progresso(T.creo_documenti);
    try {
      const d = await rpc('offerta_documento', { p_id: o.id, p_revisione: v.revisione });
      await creaDocumenti(d.documento, { pdf: d.pdf ? null : d.file_pdf, word: d.word ? null : d.file_docx }, prog.testo);
      const pd = v.revisione === o.revisione ? await scriviPipedrive(o.id, 'emissione', v.revisione, statoPd(v), prog) : { testo: '', errore: false };
      prog.chiudi();
      avviso(T.documenti_ok + pd.testo, pd.errore);
    } catch (e) {
      prog.chiudi();
      console.error('Documenti non creati', e);
      avviso(testoErrore(e), true);
    }
    if (mio === giro) vistaOfferta(o.id);
  }

  function schedaDocumenti(o, mio) {
    const revs = (o.revisioni || []).slice().sort((a, b) => b.revisione - a.revisione);
    const conPd = revs.some(v => statoPd(v) && statoPd(v) !== 'non_previsto');
    const scarica = (presente, percorso, nome) => (presente
      ? el('button', { class: 'btn link', type: 'button', text: T.scarica, onclick: () => scaricaFile(percorso, nome) })
      : el('span', { class: 'chip neg', text: T.manca_file }));
    function firmata(v) {
      if (!v.firmata) return '—';
      const est = (v.firmata.match(/\.(pdf|jpg|png)$/i) || [])[1] || 'pdf';
      const nome = `${o.codice || 'offerta'}-rev${v.revisione}-${T.firmata_nome}.${est}`;
      if (v.firmata_presente) return scarica(true, v.firmata, nome);
      // esito salvato ma file non arrivato: si carica nello stesso posto, con lo stesso tipo
      const input = el('input', { type: 'file', accept: est === 'pdf' ? '.pdf,application/pdf' : est === 'png' ? '.png,image/png' : '.jpg,.jpeg,image/jpeg', hidden: true });
      input.addEventListener('change', async () => {
        const f = input.files[0];
        input.value = '';
        if (!f) return;
        const err = controllaFile(f) || (estensione(f) !== est ? T.err_file_stesso_tipo(est) : null);
        if (err) { avviso(err, true); return; }
        if (!await puoLasciare()) return;
        const prog = progresso(T.carico_file);
        try { await caricaFile(v.firmata, f, TIPI[est]); prog.chiudi(); avviso(T.file_caricato); }
        catch (e) { prog.chiudi(); avviso(testoErrore(e), true); }
        if (mio === giro) vistaOfferta(o.id);
      });
      return [scarica(false), ' ', el('button', { class: 'btn link', type: 'button', text: T.carica_firmata, onclick: () => input.click() }), input];
    }
    const riga = v => el('tr', null,
      el('td', { class: 'codice', text: String(v.revisione) }),
      el('td', null, dataOra(v.emessa_il),
        v.emessa_da ? el('span', { class: 'sotto', text: nomeCognome(v.emessa_da) }) : null,
        v.scade_il ? el('span', { class: 'sotto', text: T.valida_fino(data(v.scade_il)) }) : null),
      el('td', { class: 'num', text: soldi(v.totale, o.valuta) }),
      el('td', null, scarica(v.pdf, v.file_pdf)),
      el('td', null, scarica(v.word, v.file_docx)),
      el('td', null, firmata(v)),
      conPd ? el('td', null, cellaPipedrive(o, v, mio)) : null,
      el('td', null, !v.pdf || !v.word ? el('button', { class: 'btn piccolo', type: 'button', text: T.crea_documenti,
        onclick: ev => { ev.target.disabled = true; rifaiDocumenti(o, v, mio).finally(() => { ev.target.disabled = false; }); } }) : null));
    return el('div', { class: 'card' },
      el('h2', { text: T.documenti }),
      el('p', { class: 'spiega', text: T.documenti_spiega + ' ' + (conPd ? T.pd_spiega : o.prova ? T.pd_non_previsto : '') }),
      el('div', { class: 'tabella-box' }, el('table', { class: 'documenti' },
        el('thead', null, el('tr', null, [T.col_rev, T.col_emessa, T.col_totale, T.col_pdf, T.col_word, T.col_firmata, conPd ? T.col_pipedrive : null, '']
          .filter(h => h !== null).map((h, i) => el('th', { class: i === 2 ? 'num' : null, text: h })))),
        el('tbody', null, revs.map(riga)))));
  }

  // crm_11: il link all'offerta per il cliente. Il CRM non conosce il link (ne tiene solo l'impronta): lo mostra
  // solo appena creato; per il resto sta nel campo «Proposal Link» del deal. Rifare e spegnere passano da
  // crm-pipedrive-scrivi, che aggiorna anche il campo del deal.
  function schedaLink(o, mio) {
    if (!o.pipedrive_previsto || !(o.revisione > 0)) return null;
    const corpo = el('div', null, el('p', { class: 'spiega', text: T.link_carico }));
    const card = el('div', { class: 'card' }, el('h2', { text: T.link_titolo }), el('p', { class: 'spiega', text: T.link_spiega }), corpo);
    function disegna(s, url) {
      if (mio !== giro || !s) return;
      const mai = !s.esiste && !s.ultimo_spento_il;   // offerta senza link (per esempio emessa prima di crm_11)
      const pezzi = [
        el('p', null, el('span', { class: 'chip ' + (s.attivo ? 'ok' : mai ? 'info' : 'neg'), text: s.attivo ? T.link_attivo : mai ? T.link_nessuno : T.link_spento }), ' ',
          s.attivo ? T.link_valido_fino(data(s.valido_fino))
            : !s.puo_crearlo ? (s.valido_fino ? T.link_oltre_validita : T.link_offerta_chiusa)
            : mai ? T.link_nessuno_spiega : T.link_spento_spiega),
        s.esiste ? el('p', { class: 'aiuto', text: s.aperture ? T.link_aperture(s.aperture, dataOra(s.prima_apertura), dataOra(s.ultima_apertura)) : T.link_mai_aperto }) : null,
        url ? el('p', null, T.link_nuovo + ' ', el('code', { text: url }), ' ', el('button', { class: 'btn link', type: 'button', text: T.link_copia,
          onclick: () => navigator.clipboard.writeText(url).then(() => avviso(T.link_copiato), () => avviso(T.link_copia_ko, true)) })) : null,
      ];
      const bottoni = [
        s.puo_crearlo ? el('button', { class: 'btn piccolo', type: 'button', text: s.esiste ? T.link_rifai : T.link_crea, onclick: ev => fai('link_rifai', ev.target, !s.esiste) }) : null,
        s.esiste ? el('button', { class: 'btn piccolo neg', type: 'button', text: T.link_spegni, onclick: ev => fai('link_spegni', ev.target) }) : null,
      ].filter(Boolean);
      if (bottoni.length) pezzi.push(el('div', { class: 'azioni' }, ...bottoni));
      corpo.replaceChildren(...pezzi.filter(Boolean));
    }
    async function fai(azione, bottone, crea) {
      const rifai = azione === 'link_rifai';
      // creare il primo link non spegne niente: nessuna conferma
      if (!crea && !await conferma(rifai ? T.link_rifai_titolo : T.link_spegni_titolo, rifai ? T.link_rifai_testo : T.link_spegni_testo,
        rifai ? T.link_rifai : T.link_spegni, rifai ? 'primary' : 'neg')) return;
      bottone.disabled = true;
      try {
        const x = await pipedrive({ azione, offerta_id: o.id }, 'crm-pipedrive-scrivi');
        avviso(crea ? T.link_creato : rifai ? T.link_rifatto : T.link_spento_ok);
        disegna(x && x.link, rifai && x ? x.url : null);
      } catch (e) {
        avviso(T.link_ko(senzaPunto(testoErrore(e))), true);
        carica();
      }
    }
    function carica() {
      rpc('offerta_link', { p_id: o.id }).then(s => disegna(s, null),
        e => { if (mio === giro) corpo.replaceChildren(el('p', { class: 'msg err', text: testoErrore(e) })); });
    }
    carica();
    return card;
  }

  // Approvazione delle condizioni particolari: il commerciale chiede, chi può approvare approva o respinge.
  // Non cambia il contatore delle modifiche: l'OK vale finché nessuno salva.
  function schedaApprovazione(o, mio, nonSalvate) {
    const a = o.approvazione || {};
    const chi = x => nomeCognome(x && x.da) || '—', quando = x => dataOra(x && x.il);
    const riga = (testo, x, classe) => el('div', { class: 'appr-riga' + (classe ? ' ' + classe : '') },
      el('p', { text: testo }), x && x.nota ? el('p', { class: 'appr-nota', text: '«' + x.nota + '»' }) : null);
    const inAttesa = !!a.richiesta && !a.approvata && !a.respinta;
    const testa = el('h2', { text: T.approvazione });
    if (a.valida) return el('div', { class: 'card' }, testa, riga(T.appr_valida(chi(a.approvata), quando(a.approvata)), a.approvata, 'ok'));
    const stato = [
      el('p', { class: 'spiega', text: T.appr_serve }),
      a.approvata ? riga(T.appr_vecchia(chi(a.approvata), quando(a.approvata)), null, 'warn') : null,
      a.respinta ? riga(T.appr_respinta(chi(a.respinta), quando(a.respinta)), a.respinta, 'neg') : null,
      inAttesa ? riga(T.appr_richiesta(chi(a.richiesta), quando(a.richiesta)), a.richiesta, 'warn') : null,
      io.puo_approvare ? el('p', { class: 'aiuto', text: T.appr_puoi }) : null,
    ];
    const decide = !!io.puo_approvare;
    if (!decide && inAttesa) return el('div', { class: 'card' }, testa, stato);
    const nota = el('textarea', { rows: 2, maxlength: 1000 });
    const msg = el('p', { class: 'msg', role: 'status' });
    const bottoni = decide
      ? [el('button', { class: 'btn primary', type: 'button', text: T.approva, onclick: () => fai('approva') }),
         el('button', { class: 'btn neg', type: 'button', text: T.respingi, onclick: () => fai('respingi') })]
      : [el('button', { class: 'btn primary', type: 'button', text: T.chiedi_approvazione, onclick: () => fai('chiedi') })];
    async function fai(azione) {
      msg.className = 'msg err';
      if (nonSalvate()) { msg.textContent = T.appr_prima_salva; return; }
      const testo = pulito(nota.value) || null;
      if (azione === 'respingi' && !testo) { msg.textContent = T.err_motivo_mancante; nota.focus(); return; }
      msg.className = 'msg'; msg.textContent = '';
      bottoni.forEach(b => { b.disabled = true; });
      try {
        const nuova = await rpc('offerta_approvazione', { p_id: o.id, p_modifiche: o.modifiche, p_azione: azione, p_nota: testo });
        if (mio !== giro) return;
        avviso({ chiedi: T.richiesta_ok, approva: T.approvata_ok, respingi: T.respinta_ok }[azione]);
        disegnaOfferta(nuova, mio);
      } catch (e) {
        if (mio !== giro) return;
        bottoni.forEach(b => { b.disabled = false; });
        msg.className = 'msg err';
        msg.textContent = testoErrore(e);
        if (e.codice === 'modificata_da_altri') {
          msg.append(' ', el('button', { class: 'btn link', type: 'button', text: T.ricarica, onclick: () => { inSospeso = () => false; vistaOfferta(o.id); } }));
        }
      }
    }
    return el('div', { class: 'card' }, testa, stato,
      el('div', { class: 'modulo' }, campo(decide ? T.appr_nota_approva : T.appr_nota, nota, null, 'largo')),
      el('div', { class: 'azioni-modulo' }, bottoni), msg);
  }

  // Esito di un'offerta emessa. Si può correggere: il database tiene ogni cambio nel registro.
  function schedaEsito(o, mio) {
    const e = o.esito, ultima = ultimaRevisione(o);
    const oltre = o.stato === 'emessa' && ultima && ultima.scade_il && ultima.scade_il < oggiRoma();
    const attuale = e
      ? el('div', { class: 'appr-riga' },
          el('p', { text: T.esito_attuale(T['stato_' + e.stato] || e.stato, nomeCognome(e.da) || '—', dataOra(e.il)) }),
          e.nota ? el('p', { class: 'appr-nota', text: '«' + e.nota + '»' }) : null,
          notaPipedrive(o, e, mio))
      : el('p', { class: 'spiega', text: T.esito_nessuno });
    const sel = el('select', null, el('option', { value: '', text: T.scegli }),
      ['accettata', 'rifiutata', 'scaduta', 'annullata'].map(s => el('option', { value: s, text: T['stato_' + s] })),
      o.stato !== 'emessa' ? el('option', { value: 'emessa', text: T.esito_togli }) : null);
    const nota = el('textarea', { rows: 2, maxlength: 1000 });
    const etNota = el('span', { text: T.esito_nota });
    const file = el('input', { type: 'file', accept: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png' });
    const campoFile = campo(T.copia_firmata, file, T.copia_aiuto, 'largo');
    const msg = el('p', { class: 'msg', role: 'status' });
    const bSalva = el('button', { class: 'btn primary', type: 'button', text: T.salva_esito });
    const motivo = () => ['rifiutata', 'annullata'].includes(sel.value);
    const aggiorna = () => { etNota.textContent = motivo() ? T.esito_motivo : T.esito_nota; campoFile.hidden = sel.value !== 'accettata'; };
    sel.addEventListener('change', aggiorna);
    aggiorna();
    bSalva.addEventListener('click', async () => {
      const esito = sel.value, testo = pulito(nota.value) || null;
      const f = esito === 'accettata' ? file.files[0] : null;
      msg.className = 'msg err';
      if (!esito) { msg.textContent = T.err_scegli_esito; sel.focus(); return; }
      if (motivo() && !testo) { msg.textContent = T.err_motivo_mancante; nota.focus(); return; }
      const errFile = f ? controllaFile(f) : null;
      if (errFile) { msg.textContent = errFile; return; }
      msg.className = 'msg'; msg.textContent = '';
      bSalva.disabled = true;
      let r;
      try { r = await rpc('offerta_esito', { p_id: o.id, p_esito: esito, p_nota: testo, p_file: f ? estensione(f) : null }); }
      catch (err) {
        if (mio !== giro) return;
        bSalva.disabled = false;
        msg.className = 'msg err'; msg.textContent = testoErrore(err);
        return;
      }
      const stPd = statoPd(r && r.esito);
      const prog = f && r && r.carica ? progresso(T.carico_file) : daScrivere(stPd) ? progresso(T.aggiorno_pipedrive) : null;
      let esitoMsg = T.esito_salvato, esitoErr = false;
      if (f && r && r.carica) {
        try { await caricaFile(r.carica, f, TIPI[estensione(f)]); }
        catch (err) { esitoMsg = T.firmata_ko(senzaPunto(testoErrore(err))); esitoErr = true; }
      }
      const pd = await scriviPipedrive(o.id, 'esito', null, stPd, prog);
      if (prog) prog.chiudi();
      avviso(esitoMsg + pd.testo, esitoErr || pd.errore);
      if (mio === giro) vistaOfferta(o.id);
    });
    return el('div', { class: 'card' },
      el('h2', { text: T.esito }),
      oltre ? el('p', { class: 'gia-fatte', text: T.oltre_scaduta(data(ultima.scade_il)) }) : null,
      attuale,
      el('h3', { class: 'sottotitolo', text: T.esito_nuovo }),
      el('div', { class: 'modulo' }, campo(T.esito, sel), el('label', { class: 'campo largo' }, etNota, nota), campoFile),
      el('div', { class: 'azioni-modulo' }, bSalva), msg,
      el('p', { class: 'nota-campo', text: T.esito_spiega }));
  }

  // Riga sotto l'esito: la nota in Pipedrive è scritta, o da scrivere (con il bottone).
  function notaPipedrive(o, e, mio) {
    const st = statoPd(e);
    if (st === 'fatto') return el('p', { class: 'aiuto', text: T.pd_nota_fatta(dataOra(e.pipedrive.il)) });
    if (st === 'in_corso') return el('p', { class: 'aiuto', text: T.pd_in_corso });
    if (!daScrivere(st)) return null;
    return el('p', { class: 'aiuto' }, el('span', { class: 'chip ' + (st === 'errore' ? 'neg' : 'warn'), text: T.pd_nota_da_scrivere }), ' ',
      el('button', { class: 'btn piccolo', type: 'button', text: T.pd_scrivi_nota,
        onclick: ev => { ev.target.disabled = true; aggiornaPipedrive(o, 'esito', null, st, mio).finally(() => { ev.target.disabled = false; }); } }));
  }

  // Nuova revisione: torna bozza con lo stesso numero. Annulla revisione: torna l'ultima versione emessa.
  async function rivedi(o, mio, bottone) {
    if (!await conferma(T.rivedi_titolo, T.rivedi_testo(o.revisione + 1), T.nuova_revisione, 'primary')) return;
    bottone.disabled = true;
    try {
      const nuova = await rpc('offerta_rivedi', { p_id: o.id, p_modifiche: o.modifiche });
      if (mio !== giro) return;
      cacheOfferta = nuova;   // la bozza ha bisogno del listino: vistaOfferta lo carica se manca
      vistaOfferta(o.id);
    } catch (e) {
      if (mio !== giro) return;
      bottone.disabled = false;
      avviso(testoErrore(e), true);
    }
  }
  async function ripristina(o, mio, bottone) {
    if (!await conferma(T.ripristina_titolo, T.ripristina_testo(o.revisione), T.annulla_revisione)) return;
    bottone.disabled = true;
    try {
      const nuova = await rpc('offerta_ripristina', { p_id: o.id, p_modifiche: o.modifiche });
      if (mio !== giro) return;
      inSospeso = () => false;
      avviso(T.ripristinata);
      cacheOfferta = nuova;
      vistaOfferta(o.id);
    } catch (e) {
      if (mio !== giro) return;
      bottone.disabled = false;
      avviso(testoErrore(e), true);
    }
  }

  // ------------------------------------------------------------------ anteprima del documento
  // Il contenuto del documento con i dati come sono ora nella pagina, anche se non salvati, nella lingua
  // dell'offerta. Il PDF e il Word veri si fanno all'emissione, dalla copia salvata nel database.

  function daSalvata(o) {
    const ultima = (o.revisioni || [])[(o.revisioni || []).length - 1];
    return Object.assign({}, o, { emessa_il: ultima ? ultima.emessa_il : null });
  }
  function docSoldi(n, valuta, l) {
    const s = new Intl.NumberFormat(l === 'it' ? 'it-IT' : 'en-US',
      { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' }).format(Number(n));
    return l === 'it' ? `${s} ${valuta === 'EUR' ? '€' : valuta}` : ({ EUR: '€', USD: '$', GBP: '£' }[valuta] || valuta + ' ') + s;
  }
  // descrizioni del listino a blocchi, come nel modello: titoletti in maiuscolo, elenchi («- » o «1 »), testo
  function blocchi(t) {
    return String(t || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
      if (/^[-•]\s*/.test(l)) return { k: 'li', t: l.replace(/^[-•]\s*/, '') };
      if (/^\d+\s+\S/.test(l) && !/^\d+\s+(ore|hrs?)\b/i.test(l)) return { k: 'li', t: l.replace(/^\d+\s+/, '') };
      if (l.length > 3 && l === l.toUpperCase() && /[A-Z]/.test(l)) return { k: 'h', t: l };
      return { k: 'p', t: l };
    });
  }
  function descNodi(t) {
    const out = [];
    let ul = null;
    for (const b of blocchi(t)) {
      if (b.k === 'li') { if (!ul) { ul = el('ul'); out.push(ul); } ul.append(el('li', { text: b.t })); continue; }
      ul = null;
      out.push(el(b.k === 'h' ? 'h5' : 'p', { text: b.t }));
    }
    return out;
  }

  function apriAnteprima(c) {
    const l = c.lingua === 'en' ? 'en' : 'it';
    const D = window.TESTI_DOC[l];
    const s = societa(c.societa_id) || { nome: nomeSocieta(c.societa_id), riga: {}, termini: [] };
    const M = window.DOCUMENTI.marchio(c.societa_id);
    const sd = v => docSoldi(v, c.valuta, l);
    const num = v => new Intl.NumberFormat(l === 'it' ? 'it-IT' : 'en-US', { maximumFractionDigits: 2 }).format(Number(v));
    const giorno = d => d.toLocaleDateString(l === 'it' ? 'it-IT' : M.dataEn, { day: 'numeric', month: 'long', year: 'numeric' });
    const manca = t => el('span', { class: 'doc-manca', text: '[' + (t || D.manca) + ']' });
    const cli = c.cliente || {}, comm = c.commerciale || {}, testi = c.testi || {};
    const nomeCli = cli.nome || null;

    const voci = (c.righe || []).map(r => {
      const a = articolo(r.codice), pl = prezzoListino(r.codice);
      const proprio = r.prezzo === null || r.prezzo === undefined || r.prezzo === '' ? null : Number(r.prezzo);
      const vale = x => x !== null && x !== undefined && x !== '';
      return { r, prezzo: proprio !== null ? proprio : pl, nome: r.nome || (a ? inLingua(a.nome, l) : '') || r.codice,
        desc: vale(r.descrizione) ? r.descrizione : a ? soloLingua(a.descrizione, l) : '', unita: a ? inLingua(a.unita, l) : '' };
    });
    const t = CONTI.conti(voci.map(x => ({ prezzo: x.prezzo, quantita: x.r.quantita, sconto: x.r.sconto, facoltativa: x.r.facoltativa })), c.sconto_finale);
    voci.forEach((x, i) => { x.netto = t.righe[i].netto; });
    const nelTotale = voci.filter(x => !x.r.facoltativa), opzioni = voci.filter(x => x.r.facoltativa);

    const emessa = c.emessa_il ? new Date(c.emessa_il) : null;
    const base = emessa || new Date();
    const scade = new Date(base.getTime() + Number(c.validita_giorni || 30) * 86400000);
    const iva = c.valuta === 'USD' && D.ivaUsd ? D.ivaUsd : D.iva;
    const sezione = (n, titolo, ...figli) => el('section', { class: 'doc-sez' },
      el('h2', null, el('span', { class: 'doc-num', text: n }), titolo), ...figli);
    const scontoTxt = sc => (Number(sc) === 100 ? el('span', { class: 'doc-omaggio', text: D.omaggio })
      : Number(sc) ? el('span', { class: 'doc-sconto', text: '−' + num(sc) + '%' }) : '—');
    const prezzoTxt = x => (x.prezzo === null ? manca(D.senzaPrezzo) : [sd(x.prezzo), el('div', { class: 'doc-un', text: '/ ' + x.unita })]);
    const sr = t.sconti_righe, sf = t.sconto_finale;
    const tot = (et, v, cl) => el('tr', cl ? { class: cl } : null, el('td', { text: et }), el('td', { class: 'r', text: v }));
    const puntoNodo = p => {
      const m = p.match(/^([^:]{1,60}):\s*(.+)$/);
      return el('li', null, m ? [el('strong', { text: m[1] }), ' ' + m[2]] : p);
    };
    const firmaRighe = [el('div', { class: 'doc-linea' }), el('div', { class: 'doc-ll', text: D.nqd }),
      el('div', { class: 'doc-linea' }), el('div', { class: 'doc-ll', text: D.ft })];

    const doc = el('article', { class: 'doc', lang: l },
      c.stato === 'bozza' ? el('div', { class: 'doc-filigrana', text: T.anteprima.toUpperCase() + ' · ' + T.bozza.toUpperCase() }) : null,
      el('header', { class: 'doc-testa' },
        el('img', { src: M.logo === 'logo.jpg' ? 'logo-offerta.jpg' : 'doc/' + M.logo, alt: M.nome, width: 150, height: 56 }),
        el('div', { class: 'doc-id' }, el('div', { class: 'doc-kick', text: D.off }),
          el('div', { class: 'doc-n', text: c.codice ? `${D.n} ${c.codice} · rev. ${c.revisione}` : `${D.n} — (${D.bozza})` }))),
      el('section', { class: 'doc-copertina' },
        el('h1', null, c.titolo || manca(D.senzaTitolo)),
        el('div', { class: 'doc-griglia' },
          el('div', null, el('div', { class: 'doc-kick', text: D.per }),
            el('div', { class: 'doc-forte' }, nomeCli || manca()),
            cli.indirizzo ? el('div', { text: cli.indirizzo }) : null,
            cli.partita_iva ? el('div', { text: cli.partita_iva }) : null,
            c.cliente_finale ? [el('div', { class: 'doc-kick spazio', text: D.finale }), el('div', { class: 'doc-forte', text: c.cliente_finale })] : null),
          el('div', null, el('div', { class: 'doc-kick', text: D.ref }),
            el('div', { class: 'doc-forte' }, nomeCognome(comm) || manca()),
            comm.email ? el('div', { text: comm.email }) : null),
          el('div', null,
            el('div', { class: 'doc-kick', text: D.data }), el('div', { text: giorno(base) }),
            el('div', { class: 'doc-kick spazio', text: D.valida }), el('div', { text: giorno(scade) }))),
        el('div', { class: 'doc-banda' },
          el('div', null, el('div', { class: 'doc-kick', text: D.inv }),
            el('div', { class: 'doc-grande', text: sd(t.totale) }), el('div', { class: 'doc-piccolo', text: iva })),
          t.sconti > 0 ? el('div', { class: 'doc-destra' },
            el('div', null, D.list + ' ', el('b', { text: sd(t.listino) })),
            el('div', null, D.sc + ' ', el('b', { text: '−' + sd(t.sconti) }))) : null)),
      sezione('01', D.s01,
        testi.paragrafo ? el('p', { class: 'doc-testo', text: testi.paragrafo }) : null,
        (testi.punti || []).length ? [el('h3', { text: D.comprende }), el('ul', { class: 'doc-punti' }, testi.punti.map(puntoNodo))] : null,
        testi.libero ? el('p', { class: 'doc-testo', text: testi.libero }) : null,
        !testi.paragrafo && !(testi.punti || []).length && !testi.libero ? manca() : null),
      sezione('02', D.s02,
        nelTotale.length ? el('table', { class: 'doc-voci' },
          el('thead', null, el('tr', null, D.th.map((h, i) => el('th', { class: i ? (i === 2 || i === 3 ? 'c' : 'r') : '', text: h })))),
          el('tbody', null, nelTotale.map(x => el('tr', null,
            el('td', null, el('div', { class: 'doc-nome', text: x.nome }), el('div', { class: 'doc-desc' }, descNodi(x.desc)),
              x.r.nota ? el('div', { class: 'doc-nota', text: x.r.nota }) : null),
            el('td', { class: 'r' }, prezzoTxt(x)),
            el('td', { class: 'c', text: num(x.r.quantita) }),
            el('td', { class: 'c' }, scontoTxt(x.r.sconto)),
            el('td', { class: 'r' }, x.netto === null ? '—' : el('b', { text: sd(x.netto) })))))) : manca(),
        el('table', { class: 'doc-tot' }, el('tbody', null,
          sr || sf ? tot(D.totList, sd(t.listino)) : null,
          sr ? tot(D.totRighe, '−' + sd(sr), 's') : null,
          sr && sf ? tot(D.subtot, sd(t.subtotale)) : null,
          sf ? tot(D.totSc(num(c.sconto_finale)), '−' + sd(sf), 's') : null,
          tot(D.tot, sd(t.totale), 'g'))),
        el('p', { class: 'doc-piccolo', text: (D.valuta || {})[c.valuta] || '' }),
        opzioni.length ? [el('h3', { text: D.opz }), el('table', { class: 'doc-opz' }, el('tbody', null, opzioni.map(x => el('tr', null,
          el('td', null, el('div', { class: 'doc-nome', text: x.nome }),
            el('div', { class: 'doc-desc', text: x.r.nota || '' })),
          el('td', { class: 'r', text: x.prezzo === null ? D.suRichiesta
            : sd(Number(x.r.sconto) ? x.prezzo * (100 - Number(x.r.sconto)) / 100 : x.prezzo) + ' / ' + x.unita })))))] : null,
        el('div', { class: 'doc-riquadri' },
          el('div', { class: 'doc-riquadro' }, el('div', { class: 'doc-kick', text: D.pag }),
            testi.pagamento ? el('p', { class: 'doc-testo', text: testi.pagamento }) : el('p', { class: 'doc-testo' }, manca(D.senzaPagamento))),
          testi.condizioni_libere ? el('div', { class: 'doc-riquadro' }, el('div', { class: 'doc-kick', text: D.part }),
            el('p', { class: 'doc-testo', text: testi.condizioni_libere })) : null)),
      sezione('03', D.s03,
        el('p', { class: 'doc-avviso' + ((s.termini || []).includes(l) ? ' info' : ''),
          text: ((s.termini || []).includes(l) ? D.tcSi : D.tcNo)(s.nome, D.lingua[l]) })),
      sezione('04', D.s04,
        el('p', { class: 'doc-testo', text: D.accetta(nomeCli || '[' + D.manca + ']') }),
        el('div', { class: 'doc-firme' },
          el('div', { class: 'doc-firma' }, el('div', { class: 'doc-kick', text: D.perSoc(s.nome) }),
            el('div', { class: 'doc-forte' }, nomeCognome(comm) || manca()),
            comm.email ? el('div', { text: comm.email }) : null,
            el('div', { class: 'doc-piccolo spazio', text: emessa ? D.emessa + ' ' + giorno(emessa) : D.allEmissione })),
          el('div', { class: 'doc-firma' }, el('div', { class: 'doc-kick', text: D.perAcc(nomeCli || D.manca) }), firmaRighe)),
        c.societa_id === 'SRL' && l === 'it' ? el('div', { class: 'doc-firme' },
          el('div', { class: 'doc-firma largo' }, el('div', { class: 'doc-kick', text: D.apprKick }),
            el('p', { class: 'doc-piccolo', text: D.apprTxt(nomeCli || '[' + D.manca + ']') }), firmaRighe.map(n => n.cloneNode(true)))) : null),
      el('footer', { class: 'doc-piede', text: inLingua(s.riga, l) }));

    const bChiudi = el('button', { class: 'btn', type: 'button', text: T.chiudi });
    const velo = el('div', { class: 'velo anteprima-velo', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'antTitolo' },
      el('div', { class: 'anteprima-pannello' },
        el('div', { class: 'anteprima-testa' },
          el('div', null, el('h2', { id: 'antTitolo', text: T.anteprima_titolo }), el('p', { class: 'spiega', text: T.anteprima_nota })),
          bChiudi),
        doc));
    const prima = document.activeElement;
    const tasto = e => { if (e.key === 'Escape') chiudi(); };
    function chiudi() {
      document.removeEventListener('keydown', tasto);
      velo.remove();
      document.body.classList.remove('fermo');
      if (prima && prima.focus) prima.focus();
    }
    bChiudi.addEventListener('click', chiudi);
    velo.addEventListener('click', e => { if (e.target === velo) chiudi(); });
    document.addEventListener('keydown', tasto);
    document.body.classList.add('fermo');
    document.body.append(velo);
    bChiudi.focus();
  }
})();
