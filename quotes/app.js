// CRM Eventboost — Offerte, percorso A (crm_18): elenco con il prossimo passo, «Nuova offerta» in un clic dal deal di
// Pipedrive, bozza in quattro passi che si salva da sola, pagina dell'offerta emessa con che cosa fare adesso.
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
  // l'ultimo giorno intero prima di una scadenza a mezzanotte, ora di Roma («fino al 26/01 alle 00:00» = 25/01)
  function ultimoGiorno(iso) {
    const d = new Date(new Date(iso).getTime() - 1);
    return !iso || isNaN(d) ? '' : d.toLocaleDateString(loc(), { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function dataOra(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleString(loc(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  // I modelli email in Pipedrive, con il nome che hanno lì: uno per lingua dell'offerta (non della pagina),
  // più quello di Shocklogic per le offerte Eduversal (l'oggetto degli altri dice «Eventboost»).
  const MODELLI_EMAIL = { it: 'Invio Offerta "EB_Quotes"', en: 'English Quote send', EDU: 'Shocklogic Quote send' };
  const modelloEmail = o => (o.societa_id === 'EDU' ? MODELLI_EMAIL.EDU : MODELLI_EMAIL[o.lingua]) || MODELLI_EMAIL.en;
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

  // finestra di conferma: risolve true o false. «testo» può essere un nodo, o una funzione che riceve «chiudi».
  function conferma(titolo, testo, si, classe) {
    return new Promise(risolvi => {
      const chiudi = esito => { document.removeEventListener('keydown', tasto); velo.remove(); risolvi(esito); };
      const tasto = e => { if (e.key === 'Escape') chiudi(false); };
      const corpo = typeof testo === 'function' ? testo(chiudi) : testo;
      const bSi = el('button', { class: 'btn ' + (classe || 'neg'), type: 'button', text: si, onclick: () => chiudi(true) });
      const velo = el('div', { class: 'velo centro', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dlgTitolo' },
        el('div', { class: 'dialogo' },
          el('h2', { id: 'dlgTitolo', text: titolo }),
          corpo instanceof Node ? corpo : el('p', { text: corpo }),
          el('div', { class: 'azioni-modulo' },
            el('button', { class: 'btn', type: 'button', text: T.annulla, onclick: () => chiudi(false) }), bSi)));
      velo.addEventListener('click', e => { if (e.target === velo) chiudi(false); });
      document.addEventListener('keydown', tasto);
      document.body.append(velo);
      bSi.focus();
    });
  }

  // Menu a comparsa: sta in fondo alla pagina, così una tabella che scorre non lo taglia.
  let menuAperto = null;
  function chiudiMenu(rimetti) {
    const m = menuAperto;
    if (!m) return;
    menuAperto = null;
    m.nodo.remove();
    m.bottone.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', m.fuori, true);
    window.removeEventListener('resize', m.via);
    if (rimetti) m.bottone.focus();
  }
  function apriMenu(bottone, voci) {
    if (menuAperto && menuAperto.bottone === bottone) { chiudiMenu(true); return; }
    chiudiMenu();
    const nodo = el('div', { class: 'menu', role: 'menu' }, voci.filter(Boolean).map(v => el('button', { type: 'button', role: 'menuitem',
      class: v.classe, text: v.testo, disabled: v.spento, onclick: () => { chiudiMenu(); v.fai(); } })));
    const fuori = e => { if (!nodo.contains(e.target) && !bottone.contains(e.target)) chiudiMenu(); };
    const via = () => chiudiMenu();
    nodo.addEventListener('keydown', e => {
      const b = [...nodo.querySelectorAll('button:not(:disabled)')], i = b.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.stopPropagation(); chiudiMenu(true); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); b[(i + 1) % b.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); b[(i - 1 + b.length) % b.length].focus(); }
      else if (e.key === 'Tab') chiudiMenu(true);
    });
    document.body.append(nodo);
    const r = bottone.getBoundingClientRect(), w = nodo.offsetWidth, h = nodo.offsetHeight;
    const sopra = r.bottom + h + 8 > window.innerHeight && r.top - h - 8 > 0;
    nodo.style.left = Math.max(8, Math.min(r.right - w, document.documentElement.clientWidth - w - 8)) + window.scrollX + 'px';
    nodo.style.top = (sopra ? r.top - h - 4 : r.bottom + 4) + window.scrollY + 'px';
    menuAperto = { nodo, bottone, fuori, via };
    bottone.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', fuori, true);
    window.addEventListener('resize', via);
    const primo = nodo.querySelector('button:not(:disabled)');
    if (primo) primo.focus({ preventScroll: true });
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
      // chi passa ad altro (un'altra scheda, un'altra finestra) lascia la bozza salvata
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && inSospeso()) salvaOra(); else tornata(); });
      window.addEventListener('focus', tornata);
    }
    ultimoHash = location.hash;
    mostraVista();
  };

  // La bozza aperta: ci sono modifiche non ancora salvate? Come si salvano subito, e come si ferma il salvataggio.
  let inSospeso = () => false, salvaOra = async () => {}, fermaBozza = () => {};
  let ultimoHash = '';
  function lasciaBozza() {
    fermaBozza();
    inSospeso = () => false; salvaOra = async () => {}; fermaBozza = () => {};
  }
  // Prima si prova a salvare; si chiede solo se qualcosa resta fuori (un campo sbagliato, la connessione assente).
  async function puoLasciare() {
    if (inSospeso()) await salvaOra();
    if (inSospeso() && !await conferma(T.lascia_titolo, T.lascia_testo, T.lascia_si)) return false;
    lasciaBozza();
    return true;
  }
  async function suHash() {
    const verso = location.hash;
    if (inSospeso()) {
      history.replaceState(null, '', ultimoHash || '#/');   // si resta sulla bozza finché non è salvata o non si conferma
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

  // «#/offerta/<id>/<sezione>»: la sezione è il passo della bozza o la scheda dell'offerta emessa
  const INDIRIZZO = /^#\/offerta\/([0-9a-f-]{36})(?:\/([a-z]+))?$/i;
  const indirizzo = (id, sezione) => '#/offerta/' + id + (sezione ? '/' + sezione : '');
  // cambiare passo non aggiunge una tappa: «indietro» del browser torna all'elenco
  function segnaSezione(id, sezione) {
    history.replaceState(null, '', indirizzo(id, sezione));
    ultimoHash = location.hash;
  }

  // Lo stato di un'offerta emessa è quello del suo deal: Won e Lost si segnano in Pipedrive e la funzione crm-pipedrive li
  // riporta nel database. Si rilegge aprendo l'elenco o un'offerta, e tornando sulla pagina (di solito da Pipedrive).
  let suRitorno = null, ultimoRitorno = 0;
  function tornata() {
    if (!suRitorno || document.visibilityState !== 'visible' || Date.now() - ultimoRitorno < 2000) return;
    ultimoRitorno = Date.now();
    suRitorno();
  }
  // restituisce quante offerte sono cambiate
  async function leggiStati(id) {
    const r = await pipedrive(id ? { azione: 'stati', offerta_id: id } : { azione: 'stati' });
    return (r && r.cambiate) || 0;
  }

  function mostraVista() {
    lasciaBozza();
    suRitorno = null;
    chiudiMenu();
    const h = location.hash, m = h.match(INDIRIZZO);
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
  function campiCliente(cliente) {
    const c = cliente || {};
    const i = {
      nome: el('input', { type: 'text', maxlength: 300, value: c.nome || '' }),
      indirizzo: el('input', { type: 'text', maxlength: 500, value: c.indirizzo || '' }),
      paese: el('input', { type: 'text', maxlength: 100, value: c.paese || '' }),
      partita_iva: el('input', { type: 'text', maxlength: 50, value: c.partita_iva || '', autocomplete: 'off' }),
    };
    return {
      nodi: [campo(T.cliente_nome, i.nome), campo(T.cliente_indirizzo, i.indirizzo, null, 'largo'),
             campo(T.cliente_paese, i.paese), campo(T.partita_iva, i.partita_iva, T.partita_iva_aiuto)],
      input: Object.values(i),
      cliente: () => Object.assign({}, c, {
        nome: pulito(i.nome.value) || null, indirizzo: pulito(i.indirizzo.value) || null,
        paese: pulito(i.paese.value) || null, partita_iva: pulito(i.partita_iva.value) || null }),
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

  // ------------------------------------------------------------------ il prossimo passo
  // Che cosa manca a una bozza: gli stessi controlli del database (crm._mancano), per dirli prima di emettere.

  const PASSI = ['cliente', 'voci', 'testi', 'emetti'];
  const PASSO_DI = { cliente: 'cliente', titolo: 'cliente', termini: 'cliente', voci: 'voci', prezzi: 'voci', pagamento: 'voci',
    completare: 'testi', approvazione: 'emetti' };
  const testoManca = m => (m.c === 'correggere' ? T.salva_correggi + ' ' + m.testo : m.c === 'prezzi' ? T.fai_prezzi(m.n) : T['fai_' + m.c]);

  // «oggi», «ieri», «4 giorni fa», poi la data
  const giornoRoma = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  function quando(iso) {
    const n = Math.round((Date.parse(giornoRoma(new Date())) - Date.parse(giornoRoma(new Date(iso)))) / 86400000);
    return n <= 0 ? T.oggi : n === 1 ? T.ieri : n <= 30 ? T.giorni_fa(n) : T.il_giorno(data(iso));
  }
  // il link è lo stesso per tutte le revisioni: conta solo se il cliente l'ha aperto dopo l'ultima emissione
  const apertaDalCliente = (link, emessaIl) => !!link && link.aperture > 0 && !!link.ultima_apertura
    && (!emessaIl || new Date(link.ultima_apertura) >= new Date(emessaIl));

  // Per l'elenco: in quale linguetta va l'offerta, che cosa c'è da fare e a quale passo aprirla. «primo»: va in cima.
  // I campi nuovi arrivano con crm_18; se mancano, si dice quello che si sa.
  function prossimoPasso(o) {
    if (o.stato === 'bozza') {
      const fare = (testo, altro) => Object.assign({ gruppo: 'bozze', testo, warn: true }, altro);
      if (o.da_approvare && io.puo_approvare) return fare(T.passo_approva, { passo: 'emetti', primo: true });
      let manca = (o.mancano || (o.senza_prezzo > 0 ? ['prezzi'] : [])).map(c => ({ c, n: o.senza_prezzo }));
      if (io.puo_approvare) manca = manca.filter(m => m.c !== 'approvazione');
      if (!manca.length) return o.mancano ? fare(T.passo_pronta, { passo: 'emetti', warn: false }) : fare(T.passo_completa, { warn: false });
      if (manca[0].c === 'approvazione') {
        return o.da_approvare ? fare(T.passo_attesa_ok, { passo: 'emetti', warn: false }) : fare(o.respinta ? T.passo_respinta : T.fai_approvazione, { passo: 'emetti' });
      }
      return fare(testoManca(manca[0]), { passo: PASSO_DI[manca[0].c], altre: manca.length - 1 });
    }
    const gruppo = o.stato === 'emessa' ? 'attesa' : 'chiuse';
    const fare = (testo, passo) => ({ gruppo, testo, warn: true, primo: true, passo });
    if (o.documenti_mancano) return fare(T.crea_documenti, 'documenti');
    if (o.pipedrive_da_fare) return fare(T.pd_aggiorna);
    if (gruppo === 'chiuse') return { gruppo, testo: o.esito_il ? T.passo_chiusa(T['stato_' + o.stato] || o.stato, quando(o.esito_il)) : '—', spento: true };
    if (o.da_scegliere) return fare(T.passo_scegli);
    if (o.oltre_validita) return fare(T.passo_scaduta(data(o.scade_il)));
    const attesa = testo => ({ gruppo, testo });
    if (apertaDalCliente(o.link, o.emessa_il)) return attesa(T.passo_aperta(o.link.aperture, quando(o.link.ultima_apertura)));
    if (!o.emessa_il) return attesa(T.passo_attesa);
    return attesa(o.link ? T.passo_mai_aperta(quando(o.emessa_il)) : T.passo_emessa(quando(o.emessa_il)));
  }

  // ------------------------------------------------------------------ elenco

  const filtri = { gruppo: 'bozze', societa_id: '', commerciale: '', segnale: '', testo: '' };
  const GRUPPI = ['bozze', 'attesa', 'chiuse', 'tutte'];
  const SEGNALI = {
    da_approvare: o => o.da_approvare,
    sconto_alto: o => o.segnala,
    modificate: o => o.voci_modificate > 0,
    pipedrive: o => o.pipedrive_da_fare,
    prove: o => o.prova,
  };
  const LIMITE_ELENCO = 500;

  function vistaElenco() {
    const mio = ++giro;
    let tutte = null, tTesto = null, ultima = 0;
    const box = el('div', { class: 'card' }, el('p', { class: 'carica', text: T.carico }));
    const nota = el('p', { class: 'conta-righe', role: 'status' });
    const linguette = el('div', { class: 'linguette', role: 'tablist', 'aria-label': T.offerte });
    const scelta = (chiave, etichetta, tutti) => {
      const s = el('select', { class: 'filtro', 'aria-label': etichetta }, el('option', { value: '', text: tutti }));
      s.addEventListener('change', () => { filtri[chiave] = s.value; disegna(); });
      return s;
    };
    const selSoc = (io.societa || []).length > 1 ? scelta('societa_id', T.filtro_societa, T.tutte_le_societa) : null;
    if (selSoc) { selSoc.append(...io.societa.map(s => el('option', { value: s.id, text: s.nome }))); selSoc.value = filtri.societa_id; }
    const selComm = scelta('commerciale', T.commerciale, T.tutti_i_commerciali);
    selComm.hidden = true;
    const selSegn = scelta('segnale', T.filtro_segnali, T.tutti_i_segnali);
    selSegn.append(...Object.keys(SEGNALI).map(k => el('option', { value: k, text: T['segnale_' + k] })));
    selSegn.value = filtri.segnale;
    const testo = el('input', { class: 'cerca-testo', type: 'search', placeholder: T.cerca_offerte, 'aria-label': T.cerca_offerte,
      value: filtri.testo, maxlength: 100 });
    testo.addEventListener('input', () => {
      clearTimeout(tTesto);
      tTesto = setTimeout(() => { filtri.testo = testo.value.trim(); carica(); }, 350);
    });

    const nuova = el('button', { class: 'btn primary', type: 'button', text: T.nuova_offerta,
      onclick: () => { azzeraNuova(); vai('#/nuova'); } });
    nuova.disabled = !(io.societa || []).length;
    metti($('app'),
      el('div', { class: 'sezione-testa' },
        el('div', null, el('h1', { text: T.offerte }), el('p', { class: 'spiega', text: T.offerte_spiega })),
        el('div', { class: 'strumenti' }, nuova)),
      (io.societa || []).length ? null : el('p', { class: 'gia-fatte', text: T.nessuna_societa }),
      linguette,
      el('div', { class: 'filtri' }, testo, selSoc, selComm, selSegn),
      box, nota);
    carica().then(() => controlla(false));
    suRitorno = () => controlla(true);

    // I deal delle offerte si rileggono in Pipedrive: se qualcuno è stato vinto, perso o riaperto, l'elenco si ridisegna.
    async function controlla(ritorno) {
      if (mio !== giro || !tutte) return;
      let n = 0, errore = false;
      if (tutte.length || filtri.testo) try { n = await leggiStati(); } catch (e) { errore = true; }
      if (mio !== giro) return;
      nota.textContent = errore ? T.stati_non_letti : '';
      if (n || ritorno) carica();
    }

    async function carica() {
      const qui = ++ultima;
      let righe;
      try { righe = await rpc('offerte_elenco', { filtri: filtri.testo ? { testo: filtri.testo.slice(0, 100) } : {} }); }
      catch (e) {
        if (mio !== giro || qui !== ultima) return;
        metti(box, el('p', { class: 'msg err', text: testoErrore(e) }),
          el('button', { class: 'btn', type: 'button', text: T.riprova, onclick: carica }));
        return;
      }
      if (mio !== giro || qui !== ultima) return;
      tutte = (righe || []).map(o => ({ o, p: prossimoPasso(o) }));
      const nomi = new Map(tutte.filter(x => x.o.commerciale).map(x => [x.o.commerciale.id, nomeCognome(x.o.commerciale)]));
      if (filtri.commerciale && !nomi.has(filtri.commerciale) && !filtri.testo) filtri.commerciale = '';
      metti(selComm, el('option', { value: '', text: T.tutti_i_commerciali }),
        [...nomi].sort((a, b) => a[1].localeCompare(b[1])).map(([id, n]) => el('option', { value: id, text: n })));
      selComm.value = nomi.has(filtri.commerciale) ? filtri.commerciale : '';
      selComm.hidden = nomi.size < 2;
      disegna();
    }

    function disegna() {
      if (!tutte) return;
      const scelte = tutte.filter(({ o }) => (!filtri.societa_id || o.societa_id === filtri.societa_id)
        && (!filtri.commerciale || (o.commerciale || {}).id === filtri.commerciale)
        && (!filtri.segnale || SEGNALI[filtri.segnale](o)));
      const del = g => (g === 'tutte' ? scelte : scelte.filter(x => x.p.gruppo === g));
      // nelle offerte emesse un segno dice che qualcosa è rimasto a metà o va scelto
      const segno = g => { const n = g === 'attesa' || g === 'chiuse' ? del(g).filter(x => x.p.primo).length : 0;
        return n ? el('span', { class: 'da-sistemare', title: T.da_sistemare(n), 'aria-label': T.da_sistemare(n), role: 'img' }) : null; };
      metti(linguette, GRUPPI.map(g => el('button', { type: 'button', role: 'tab', 'aria-selected': String(filtri.gruppo === g),
        onclick: () => { filtri.gruppo = g; disegna(); const b = linguette.querySelector('[aria-selected="true"]'); if (b) b.focus(); } },
        T['gruppo_' + g], ' ', el('span', { class: 'n', text: String(del(g).length) }), segno(g))));
      const righe = del(filtri.gruppo);
      if (filtri.gruppo !== 'tutte') righe.sort((a, b) => (b.p.primo ? 1 : 0) - (a.p.primo ? 1 : 0));
      if (!righe.length) {
        metti(box, el('p', { class: 'vuoto', text: !tutte.length && !filtri.testo ? T.nessuna_offerta : scelte.length ? T['vuoto_' + filtri.gruppo] : T.nessuna_offerta_filtro }),
          scelte.length ? el('button', { class: 'btn', type: 'button', text: T.vedi_tutte(scelte.length), onclick: () => { filtri.gruppo = 'tutte'; disegna(); } }) : null);
        return;
      }
      metti(box,
        el('div', { class: 'tabella-box' }, el('table', { class: 'elenco' },
          el('thead', null, el('tr', null, el('th', { text: T.col_offerta }), el('th', { text: T.col_stato }),
            el('th', { text: T.col_prossimo }), el('th', { class: 'via', text: T.col_commerciale }), el('th', { class: 'num', text: T.col_totale }))),
          el('tbody', null, righe.map(rigaElenco)))),
        el('p', { class: 'conta-righe', text: tutte.length >= LIMITE_ELENCO ? T.solo_ultime(LIMITE_ELENCO) : T.quante(righe.length) }));
    }
  }

  const chiuso = stato => stato === 'won' || stato === 'lost';
  function rigaElenco({ o, p }) {
    const verso = indirizzo(o.id, p.passo);
    const codice = o.codice ? o.codice + (o.revisione > 1 ? ' rev. ' + o.revisione : '') : null;
    const chip = (testo, classe) => el('span', { class: 'chip ' + classe, text: testo });
    return el('tr', { class: 'cliccabile', onclick: e => { if (!e.target.closest('a')) vai(verso); } },
      el('td', null,
        el('a', { class: 'nome-off', href: verso, text: o.cliente || o.titolo || T.senza_cliente }),
        el('span', { class: 'titolo', text: [o.cliente ? o.titolo : null, codice].filter(Boolean).join(' · ') })),
      el('td', null, etichettaStato(o.stato),
        o.stato === 'bozza' && o.revisione > 0 ? el('span', { class: 'sotto', text: T.passo_revisione(o.revisione + 1) }) : null,
        o.stato === 'bozza' && chiuso(o.deal_stato) ? el('span', { class: 'sotto' }, chip(T['deal_' + o.deal_stato], o.deal_stato === 'won' ? 'ok' : 'neg')) : null,
        o.prova ? el('span', { class: 'sotto' }, chip(T.prova, 'info')) : null),
      el('td', null, el('span', { class: 'prossimo' + (p.warn ? ' warn' : '') + (p.spento ? ' spento' : ''), text: p.testo }),
        p.altre > 0 ? el('span', { class: 'sotto', text: T.passo_altre(p.altre) }) : null),
      el('td', { class: 'via' }, nomeCognome(o.commerciale) || '—', el('span', { class: 'sotto', text: nomeSocieta(o.societa_id) })),
      el('td', { class: 'num' }, soldi(o.totale, o.valuta),
        o.segnala ? el('span', { class: 'sotto' }, chip(T.sconto_pct_alto(pct(o.sconto_pct)), 'warn')) : null,
        o.voci_modificate > 0 ? el('span', { class: 'sotto' }, chip(T.voci_modificate(o.voci_modificate), 'info')) : null));
  }

  // ------------------------------------------------------------------ nuova offerta
  // L'elenco di tutti i deal aperti delle società di chi guarda: si filtra e si cerca qui, senza altre chiamate a Pipedrive.
  // Un clic sul deal crea la bozza con i suoi dati: si controllano nel primo passo della bozza.

  const DEAL_PER_VOLTA = 50;
  // Lo stato resta fra un disegno e l'altro (cambio di lingua della pagina, ritorno dalla scheda). «deal»: null = da leggere.
  let N = null;
  function azzeraNuova() { N = { testo: '', societa_id: '', deal: null, troppi: false, mostra: DEAL_PER_VOLTA, fatte: null, prova: false }; }

  function vistaNuova() {
    const mio = ++giro;
    if (!N) azzeraNuova();
    if (!(io.societa || []).length) { vai('#/'); return; }
    let creo = false, leggo = false;
    const input = el('input', { type: 'search', placeholder: T.cerca_deal_ph, 'aria-label': T.cerca_deal_ph,
      maxlength: 200, value: N.testo, autocomplete: 'off' });
    const selSoc = io.societa.length > 1 ? el('select', { class: 'filtro', 'aria-label': T.filtro_societa },
      el('option', { value: '', text: T.tutte_le_societa }), io.societa.map(s => el('option', { value: s.id, text: s.nome }))) : null;
    if (selSoc) {
      selSoc.value = N.societa_id;
      selSoc.addEventListener('change', () => { N.societa_id = selSoc.value; N.mostra = DEAL_PER_VOLTA; disegna(); });
    }
    const msg = el('p', { class: 'msg', role: 'status' });
    const elenco = el('div', { class: 'risultati' });
    const prova = el('input', { type: 'checkbox', checked: N.prova });
    prova.addEventListener('change', () => { N.prova = prova.checked; });
    const scrivi = (t, err) => { msg.textContent = t || ''; msg.className = 'msg' + (err ? ' err' : ''); };
    input.addEventListener('input', () => { N.testo = input.value; N.mostra = DEAL_PER_VOLTA; disegna(); });

    // Si cerca per parole, senza badare ad accenti e maiuscole, in titolo, azienda, titolare e pipeline; un numero o il
    // link del deal trovano quel deal.
    function trovati() {
      const t = N.testo.trim(), link = (t.match(/\/deal\/(\d+)/) || [])[1], parole = normale(t).split(/\s+/).filter(Boolean);
      return N.deal.filter(d => (!N.societa_id || d.societa_id === N.societa_id) && (link ? d.deal_id === Number(link)
        : t === String(d.deal_id) || parole.every(w => normale([d.titolo, d.organizzazione, d.titolare, d.pipeline].join(' ')).includes(w))));
    }
    const rileggi = () => el('button', { class: 'btn link', type: 'button', text: T.deal_rileggi, onclick: () => leggi() });

    function disegna() {
      if (!N.deal) { metti(elenco, leggo ? el('p', { class: 'carica', text: T.carico_deal }) : null); return; }
      const lista = trovati(), visibili = lista.slice(0, N.mostra);
      if (!lista.length) {
        metti(elenco, el('p', { class: 'vuoto', text: N.deal.length ? T.nessun_deal_filtro : T.nessun_deal }), el('p', { class: 'conta-righe' }, T.deal_non_trovi + ' ', rileggi()));
        return;
      }
      metti(elenco,
        el('div', { class: 'tabella-box' }, el('table', { class: 'elenco' },
          el('thead', null, el('tr', null, el('th', { text: T.col_deal }), el('th', { class: 'via', text: T.col_pipeline }),
            el('th', { class: 'via', text: T.col_titolare }), el('th', { class: 'num via', text: T.col_valore }), el('th'))),
          el('tbody', null, visibili.map(rigaDeal)))),
        lista.length > visibili.length ? el('p', { class: 'altri-deal' }, el('button', { class: 'btn', type: 'button', text: T.deal_altri(Math.min(DEAL_PER_VOLTA, lista.length - visibili.length)),
          onclick: () => { const n = N.mostra; N.mostra += DEAL_PER_VOLTA; disegna(); const b = elenco.querySelectorAll('tbody .btn')[n]; if (b) b.focus(); } })) : null,
        el('p', { class: 'conta-righe' }, T.deal_quanti(lista.length) + ' ', N.troppi ? T.troppi_deal + ' ' : null, T.deal_non_trovi + ' ', rileggi()));
    }
    function rigaDeal(d) {
      const fatte = (N.fatte && N.fatte.get(d.deal_id)) || [];
      const b = el('button', { class: 'btn', type: 'button', text: T.crea_offerta, disabled: creo, onclick: () => crea(d, b) });
      return el('tr', null,
        el('td', null, el('span', { class: 'nome-off', text: d.organizzazione || d.titolo || '—' }),
          d.organizzazione && d.titolo ? el('span', { class: 'titolo', text: d.titolo }) : null,
          fatte.length ? el('span', { class: 'sotto' }, T.gia_fatte_breve(fatte.length) + ' ', linkOfferte(fatte)) : null),
        el('td', { class: 'via' }, d.fase || '—', el('span', { class: 'sotto', text: d.pipeline || '' })),
        el('td', { class: 'via' }, d.titolare || '—', d.aggiornato ? el('span', { class: 'sotto', text: T.aggiornato_il(data(d.aggiornato)) }) : null),
        el('td', { class: 'num via', text: d.valore ? soldi(d.valore, d.valuta) : '—' }),
        el('td', { class: 'azioni' }, b));
    }
    const linkOfferte = (lista, prima) => lista.map((o, i) => [i ? ', ' : '', el('a', { href: indirizzo(o.id), onclick: prima,
      text: (o.codice ? o.codice + ' · ' : '') + (T['stato_' + o.stato] || o.stato).toLowerCase() })]);

    async function crea(d, b) {
      if (creo) return;
      creo = true;
      const occupa = si => { creo = si; elenco.querySelectorAll('td.azioni .btn').forEach(x => { x.disabled = si; }); };
      occupa(true);
      b.textContent = T.creo;
      scrivi('');
      try {
        const [x, gia] = await Promise.all([
          pipedrive({ azione: 'leggi', deal_id: Number(d.deal_id) }),
          rpc('offerte_elenco', { filtri: { deal_id: Number(d.deal_id) } }),
        ]);
        if (mio !== giro) return;
        if ((gia || []).length && !await conferma(T.gia_titolo, chiudi => el('p', null, T.gia_fatte(gia.length), ' ',
          linkOfferte(gia, () => chiudi(false)), '. ', T.gia_domanda), T.gia_crea, 'primary')) {
          if (mio === giro) { occupa(false); b.textContent = T.crea_offerta; }
          return;
        }
        if (mio !== giro) return;
        const s = societa(x.societa_id), dl = x.deal || {};
        if (!s) throw new Errore('societa_non_abilitata');
        // chiuso in Pipedrive dopo che l'elenco era stato letto: esce dall'elenco
        if (chiuso(x.stato)) { N.deal = N.deal.filter(y => y.deal_id !== d.deal_id); creo = false; disegna(); throw new Errore('deal_chiuso'); }
        const l = linguaProposta(s, (x.cliente || {}).paese);
        const o = await rpc('offerta_crea', { dati: {
          societa_id: s.id, lingua: l, valuta: valutaProposta(s, l, dl.valuta), deal_id: Number(x.deal_id), deal: dl,
          titolo: dl.titolo || null, cliente: x.cliente || {}, cliente_finale: null,
          destinatario: senzaPrincipale((x.persone || []).find(p => p.principale) || x.destinatario), prova: N.prova } });
        azzeraNuova();
        cacheOfferta = o;
        avviso(T.bozza_creata);
        vai(indirizzo(o.id, 'cliente'));
      } catch (err) {
        if (mio !== giro) return;
        occupa(false);
        b.textContent = T.crea_offerta;
        scrivi(testoErrore(err), true);
      }
    }

    metti($('app'),
      el('div', { class: 'sezione-testa' },
        el('div', null, el('h1', { text: T.nuova_titolo }), el('p', { class: 'spiega', text: T.nuova_spiega })),
        el('div', { class: 'strumenti' },
          el('button', { class: 'btn', type: 'button', text: T.torna_elenco, onclick: () => vai('#/') }))),
      el('div', { class: 'card' }, el('div', { class: 'ricerca' }, input, selSoc),
        el('label', { class: 'campo spunta spunta-prova' }, prova, T.offerta_prova), msg, elenco));
    // I deal aperti. Se l'elenco c'è già (ritorno sulla pagina), resta visibile mentre si rilegge.
    async function leggi() {
      if (leggo || creo) return;
      const n = N;
      leggo = true;
      if (!n.deal) disegna();   // con l'elenco già a video non si tocca niente finché non arriva quello nuovo
      try {
        const r = await pipedrive({ azione: 'aperti' });
        n.deal = (r && r.deal) || []; n.troppi = !!(r && r.troppi);
        if (mio === giro) scrivi('');
      } catch (e) {
        if (mio === giro) {
          scrivi(testoErrore(e), true);
          msg.append(' ', el('button', { class: 'btn link', type: 'button', text: T.riprova, onclick: () => leggi() }));
        }
      }
      leggo = false;
      if (mio === giro && n === N && !creo) disegna();
    }
    if (N.deal) disegna(); else leggi();
    suRitorno = leggi;
    input.focus();
    // le offerte già fatte su ciascun deal
    if (N.fatte === null) {
      const n = N;
      rpc('offerte_elenco', { filtri: {} }).then(l => {
        n.fatte = new Map();
        for (const o of l || []) n.fatte.set(o.deal_id, (n.fatte.get(o.deal_id) || []).concat(o));
        if (mio === giro && n === N && !creo) disegna();
      }, () => {});
    }
  }

  // ------------------------------------------------------------------ scheda dell'offerta

  let cacheOfferta = null;
  // modifiche rimaste fuori perché l'accesso è scaduto: si rimettono appena la stessa persona rientra
  let recupero = null;

  async function vistaOfferta(id) {
    lasciaBozza();
    suRitorno = null;
    const mio = ++giro;
    const sezione = (location.hash.match(INDIRIZZO) || [])[2];
    const errore = (testo, riprova) => metti($('app'), el('div', { class: 'card' }, el('p', { class: 'msg err', text: testo }),
      el('div', { class: 'azioni-modulo' },
        riprova ? el('button', { class: 'btn primary', type: 'button', text: T.riprova, onclick: riprova }) : null,
        el('button', { class: 'btn', type: 'button', text: T.torna_elenco, onclick: () => vai('#/') }))));
    let o = cacheOfferta && cacheOfferta.id === id ? cacheOfferta : null;
    cacheOfferta = null;
    if (!o) {
      metti($('app'), el('p', { class: 'carica', text: T.carico }));
      try { o = await rpc('offerta_leggi', { p_id: id }); }
      catch (e) {
        if (mio === giro) errore(testoErrore(e), e.codice === 'offerta_non_trovata' ? null : () => vistaOfferta(id));
        return;
      }
      if (mio !== giro) return;
    }
    if (recupero && recupero.id === id) {
      const r = recupero;
      recupero = null;
      if (o.stato === 'bozza' && r.modifiche === o.modifiche && r.chi === io.utente.email) {
        try { o = await rpc('offerta_salva', { p_id: id, p_modifiche: r.modifiche, dati: r.dati }); avviso(T.recuperate); }
        catch (e) { avviso(T.non_recuperate, true); }
      } else avviso(T.non_recuperate, true);
      if (mio !== giro) return;
    }
    // Il listino dà nomi, descrizioni, unità e prezzi delle voci. Per modificare una bozza è indispensabile;
    // per leggere un'offerta emessa, senza listino si mostra il codice.
    const conLink = o.stato !== 'bozza' && o.pipedrive_previsto && o.revisione > 0;
    const [listino, link] = await Promise.all([
      LISTINO ? true : caricaListino().then(() => true, () => false),
      conLink ? rpc('offerta_link', { p_id: id }).catch(() => null) : null,
    ]);
    if (mio !== giro) return;
    if (o.stato !== 'bozza') { disegnaEmessa(o, mio, sezione, link); return; }
    if (!listino) { errore(T.err_listino_non_caricato, () => { cacheOfferta = o; vistaOfferta(id); }); return; }
    disegnaBozza(o, mio, sezione);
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
    let t = String(s === null || s === undefined ? '' : s).replace(/[\s'’]/g, '');
    if (t === '') return null;
    // migliaia: «2.300», «2.300,50», «2,300.50». I decimali sono al massimo due, quindi tre cifre dopo il segno sono migliaia.
    if (/^[1-9]\d{0,2}(\.\d{3})+(,\d{1,2})?$/.test(t)) t = t.replace(/\./g, '');
    else if (/^[1-9]\d{0,2}(,\d{3})+(\.\d{1,2})?$/.test(t)) t = t.replace(/,/g, '');
    t = t.replace(',', '.');
    return /^\d{1,9}(\.\d{1,2})?$/.test(t) ? Number(t) : NaN;
  }
  const valido = (n, min, max) => n !== null && !isNaN(n) && n >= min && n <= max;
  const testoNumero = n => (n === null || n === undefined || n === '' ? '' : String(Number(n)).replace('.', lingua === 'it' ? ',' : '.'));

  // ------------------------------------------------------------------ dati in sola lettura

  function schedaDeal(o) {
    return el('div', { class: 'card' }, el('h2', { text: T.deal_pipedrive }), datiDeal(o));
  }
  function datiDeal(o) {
    const dl = o.deal || {};
    return [
      el('dl', { class: 'dati' },
        dato(T.col_deal, dl.titolo || '—', el('span', { class: 'sotto' }, linkPipedrive(o.deal_id))),
        dato(T.col_pipeline, dl.pipeline || '—', dl.fase ? el('span', { class: 'sotto', text: dl.fase }) : null),
        dato(T.col_titolare, dl.titolare || '—', dl.titolare_email ? el('span', { class: 'sotto', text: dl.titolare_email }) : null),
        dato(T.col_valore, dl.valore ? soldi(dl.valore, dl.valuta) : '—'),
        dato(T.commerciale, nomeCognome(o.commerciale) || '—',
          o.commerciale && o.commerciale.email ? el('span', { class: 'sotto', text: o.commerciale.email }) : null)),
      el('p', { class: 'nota-campo', text: T.dati_al_momento })];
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

  // ------------------------------------------------------------------ bozza: quattro passi, si salva da sola
  // Si mandano solo i campi cambiati, con il contatore delle modifiche: se intanto un'altra persona ha salvato, il
  // database rifiuta e si ricarica. La pagina non si ridisegna dopo un salvataggio: il cursore resta dov'è.

  const ATTESA = 2500, MASSIMA = 20000, RIPROVA = 10000;   // millisecondi: dall'ultimo tasto, dalla prima modifica, dopo un errore di rete

  // Che cosa è cambiato rispetto all'ultimo salvataggio. «errori()» dà i messaggi per campo: un campo sbagliato
  // resta fuori dal salvataggio, gli altri si salvano lo stesso.
  function sorveglia(valori, errori) {
    const base = {};
    for (const [k, v] of Object.entries(valori())) base[k] = JSON.stringify(v);
    const cambiati = () => {
      const d = {};
      for (const [k, v] of Object.entries(valori())) if (JSON.stringify(v) !== base[k]) d[k] = v;
      return d;
    };
    return {
      cambiati,
      controlla: () => Object.values(errori()).flat(),
      salvabili() {
        const d = cambiati(), e = errori();
        for (const k of Object.keys(d)) if (e[k] && e[k].length) delete d[k];
        return { dati: d, fatto: () => { for (const k of Object.keys(d)) base[k] = JSON.stringify(d[k]); } };
      },
    };
  }

  function disegnaBozza(o, mio, sezione) {
    const dati = editorDati(o, mio);
    const progetto = editorProgetto(o);
    const righe = editorRighe(o, { societa: () => dati.valori().societa_id, lingua: () => dati.valori().lingua,
      valuta: () => dati.valori().valuta, salvaPrima });
    const parti = [dati, progetto, righe];
    const cambiato = () => parti.some(p => Object.keys(p.cambiati()).length > 0);
    // quello che manca più i campi scritti male, che restano fuori dal salvataggio
    const problemi = (c, t) => [[dati, 'voci'], [righe, 'voci'], [progetto, 'testi']]
      .flatMap(([p, dove]) => p.controlla().map(testo => ({ c: 'correggere', testo, dove }))).concat(mancanze(c, t));
    // l'offerta com'è ora nella pagina, anche se non ancora salvata
    const corrente = () => Object.assign({}, o, dati.valori(),
      { testi: progetto.valori(), righe: righe.perAnteprima(), sconto_finale: righe.scontoFinale() });

    // ---- salvataggio
    let timer = null, primaModifica = 0, incorso = null, salvando = false, errore = null, chiusa = false;
    let fermo = null;          // «conflitto»: qualcun altro ha salvato; «approvata»: salvare toglie l'approvazione
    let okPerdere = false;     // il commerciale ha detto di salvare anche se serve un nuovo OK
    let salvataAlle = null;
    const statoSalva = el('span', { class: 'salvato', role: 'status' });
    const boxFermo = el('div');

    function salva() {
      clearTimeout(timer);
      incorso = (incorso || Promise.resolve()).then(salvaUna);
      return incorso;
    }
    async function salvaUna() {
      if (mio !== giro || chiusa || fermo === 'conflitto') return;
      const foto = parti.map(p => p.salvabili());
      const d = Object.assign({}, ...foto.map(f => f.dati));
      if (!Object.keys(d).length) { mostraStato(); return; }
      if ((o.approvazione || {}).valida && !io.puo_approvare && !okPerdere) { fermo = 'approvata'; mostraFermo(); aggiorna(); return; }
      const attesi = righe.conti(), conErrori = righe.controlla().length > 0;
      salvando = true; errore = null; primaModifica = 0;
      mostraStato();
      try {
        const nuova = await rpc('offerta_salva', { p_id: o.id, p_modifiche: o.modifiche, dati: d });
        foto.forEach(f => f.fatto());
        Object.assign(o, nuova);
        salvataAlle = new Date();
        // i conti della pagina e quelli del database devono coincidere al centesimo
        const tot = nuova && nuova.totali;
        if (mio === giro && tot && !conErrori && Math.round(Number(tot.totale) * 100) !== Math.round(attesi.totale * 100)) {
          console.error('Totale diverso fra pagina e database', attesi.totale, tot.totale);
          avviso(T.totale_diverso, true);
        }
      } catch (e) {
        if (['modificata_da_altri', 'offerta_non_modificabile', 'offerta_non_trovata'].includes(e.codice)) { fermo = 'conflitto'; errore = e; mostraFermo(); }
        else if (e.codice === 'accesso_negato') recupero = { id: o.id, modifiche: o.modifiche, dati: d, chi: io.utente.email };
        else errore = e;
      }
      salvando = false;
      if (mio !== giro || chiusa) return;
      if (errore && errore.codice === 'rete') { clearTimeout(timer); timer = setTimeout(salva, RIPROVA); }
      else if (!errore && cambiato()) programma();
      aggiorna();
      if (passo === 'emetti' && !errore) disegnaControlla();
    }
    function programma() {
      clearTimeout(timer);
      if (fermo || chiusa) return;
      if (!primaModifica) primaModifica = Date.now();
      timer = setTimeout(salva, Math.max(0, Math.min(ATTESA, primaModifica + MASSIMA - Date.now())));
    }
    // da chiamare prima di una cosa che lavora sull'offerta salvata: true se non resta niente fuori
    async function salvaPrima() {
      await salva();
      return !cambiato();
    }
    function segna() {
      if (errore && errore.codice !== 'rete' && fermo !== 'conflitto') errore = null;
      if (cambiato()) programma();
      else { clearTimeout(timer); primaModifica = 0; if (fermo === 'approvata') { fermo = null; mostraFermo(); } }
      aggiorna();
    }
    const ricarica = () => { lasciaBozza(); vistaOfferta(o.id); };

    function mostraStato() {
      const sbagli = cambiato() ? parti.flatMap(p => p.controlla()) : [];
      let testo, classe = '';
      if (fermo === 'conflitto') { testo = T.salva_fermo; classe = 'err'; }
      else if (salvando) testo = T.salvo;
      else if (fermo === 'approvata') { testo = T.salva_fermo; classe = 'warn'; }
      else if (errore) { testo = errore.codice === 'rete' ? T.salva_rete : T.salva_no + ' ' + testoErrore(errore); classe = 'err'; }
      else if (sbagli.length) { testo = T.salva_correggi + ' ' + sbagli[0] + (sbagli.length > 1 ? ' ' + T.altri_errori(sbagli.length - 1) : ''); classe = 'warn'; }
      else if (cambiato()) testo = T.salva_fra_poco;
      else testo = salvataAlle ? T.salvata_alle(salvataAlle.toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' })) : T.salva_da_sola;
      statoSalva.className = 'salvato' + (classe ? ' ' + classe : '');
      if (statoSalva.textContent !== testo) statoSalva.textContent = testo;
    }
    function mostraFermo() {
      metti(boxFermo, !fermo ? null : el('div', { class: 'gia-fatte', role: 'alert' },
        el('p', { text: fermo === 'approvata' ? T.fermo_approvata : errore && errore.codice !== 'modificata_da_altri' ? testoErrore(errore) : T.fermo_conflitto }),
        el('div', { class: 'fila' },
          fermo === 'approvata' ? el('button', { class: 'btn', type: 'button', text: T.fermo_salva,
            onclick: () => { okPerdere = true; fermo = null; mostraFermo(); aggiorna(); salva(); } }) : null,
          el('button', { class: 'btn', type: 'button', text: fermo === 'approvata' ? T.fermo_annulla : T.ricarica, onclick: ricarica }))));
    }

    // ---- i quattro passi
    let passo = null;
    const nodi = {
      cliente: el('section', null, dati.nodo),
      voci: el('section', null, righe.nodo,
        el('div', { class: 'card' }, el('h2', { text: T.sconto_e_pagamento }),
          el('div', { class: 'modulo' }, righe.sconto, dati.validita, progetto.pagamento))),
      testi: el('section', null, progetto.nodo),
      emetti: el('section'),
    };
    const ai = pannelloAI(o, mio, dati, progetto, salvaPrima);
    progetto.nodo.insertBefore(ai.nodo, progetto.nodo.querySelector('.modulo'));

    const bottoni = PASSI.map((p, i) => {
      const num = el('span', { class: 'num', 'aria-hidden': 'true' }), nota = el('small');
      const b = el('button', { type: 'button', onclick: () => mostraPasso(p) }, num, el('span', null, el('strong', { text: T['passo_' + p] }), nota));
      return { p, i, b, num, nota, li: el('li', null, b) };
    });
    const bIndietro = el('button', { class: 'btn', type: 'button', text: T.indietro, onclick: () => cambiaDi(-1) });
    const bAvanti = el('button', { class: 'btn primary', type: 'button', onclick: () => cambiaDi(1) });
    const cambiaDi = d => { mostraPasso(PASSI[PASSI.indexOf(passo) + d]); testaPassi.scrollIntoView({ block: 'start' }); };
    const testaPassi = el('ol', { class: 'passi' }, bottoni.map(x => x.li));

    function mostraPasso(p) {
      if (passo && passo !== p && cambiato()) salva();
      passo = p;
      for (const [k, n] of Object.entries(nodi)) n.hidden = k !== p;
      bottoni.forEach(x => { if (x.p === p) x.b.setAttribute('aria-current', 'step'); else x.b.removeAttribute('aria-current'); });
      const i = PASSI.indexOf(p);
      bIndietro.hidden = i === 0;
      bAvanti.hidden = i === PASSI.length - 1;
      if (!bAvanti.hidden) bAvanti.textContent = T.avanti(T['passo_' + PASSI[i + 1]]);
      bAnteprima.hidden = p === 'emetti';
      segnaSezione(o.id, p);
      if (p === 'voci') righe.attiva();
      if (p === 'emetti') disegnaControlla();
      aggiorna();
    }
    // porta al campo da completare
    function vaiCampo(m) {
      const c = m.c;
      let dove = m.dove || PASSO_DI[c], x = null;
      if (c === 'completare') { x = dati.daCompletare() || progetto.daCompletare(); dove = dati.daCompletare() ? 'cliente' : x === progetto.campoPagamento ? 'voci' : 'testi'; }
      mostraPasso(dove);
      if (c === 'correggere') x = nodi[dove].querySelector('.errato');
      else if (c === 'cliente') x = dati.apri('cliente');
      else if (c === 'titolo') x = dati.campoTitolo;
      else if (c === 'termini') x = dati.apri('societa');
      else if (c === 'voci') x = righe.cerca;
      else if (c === 'prezzi') x = righe.primoSenzaPrezzo();
      else if (c === 'pagamento') x = progetto.campoPagamento;
      if (!x) return;
      x.scrollIntoView({ block: 'center' });
      x.focus({ preventScroll: true });
    }

    // ---- riquadro a destra: totale e che cosa manca, sempre in vista
    const totale = el('div', { class: 'tot' }), conti = el('dl'), segnali = el('div', { class: 'segnali-lato' }), boxManca = el('div');
    const bAnteprima = el('button', { class: 'btn', type: 'button', text: T.anteprima, onclick: () => apriAnteprima(corrente()) });
    const lato = el('aside', { class: 'card lato', 'aria-label': T.totale_offerta }, el('span', { class: 'et', text: T.totale_offerta }),
      totale, conti, segnali, boxManca, el('div', { class: 'colonna' }, bAnteprima));
    let vistaManca = null;
    function aggiorna() {
      const c = corrente(), t = righe.conti(), v = c.valuta;
      const manca = problemi(c, t);
      const riga = (et, valore, classe) => el('div', classe ? { class: classe } : null, el('dt', { text: et }), el('dd', { text: valore }));
      totale.textContent = soldi(t.totale, v);
      metti(conti,
        t.sconti_righe || t.sconto_finale ? riga(T.tot_listino, soldi(t.listino, v)) : null,
        t.sconti_righe ? riga(T.sconti_righe, '− ' + soldi(t.sconti_righe, v), 'sconto') : null,
        t.sconto_finale ? riga(T.sconto_finale(pct(c.sconto_finale)), '− ' + soldi(t.sconto_finale, v), 'sconto') : null);
      const nMod = righe.modificate();
      metti(segnali,
        Number(t.sconto_pct) > 0 ? el('span', { class: 'chip ' + (t.segnala ? 'warn' : 'info'),
          text: (Number(t.listino_rif) > Number(t.listino) ? T.sotto_listino(pct(t.sconto_pct)) : T.sconto_complessivo(pct(t.sconto_pct)))
            + (t.segnala ? ' · ' + T.segnalata : '') }) : null,
        nMod ? el('span', { class: 'chip info', text: T.voci_modificate(nMod) }) : null,
        righe.facoltative() ? el('p', { class: 'nota-campo', text: T.facoltative_fuori }) : null);
      // il riquadro si ridisegna solo se cambia: chi ci sta sopra con la tastiera non perde il posto
      const firma = JSON.stringify([manca, !!fermo]);
      if (firma !== vistaManca) {
        vistaManca = firma;
        metti(boxManca, manca.length
          ? el('div', { class: 'manca-box' }, el('span', { text: T.manca_titolo_box }),
              manca.map(m => el('button', { type: 'button', text: testoManca(m), onclick: () => (m.c === 'approvazione' ? mostraPasso('emetti') : vaiCampo(m)) })))
          : fermo ? null : el('div', { class: 'manca-box ok', text: T.manca_niente }));
      }
      for (const x of bottoni) {
        const qui = manca.filter(m => (m.dove || PASSO_DI[m.c]) === x.p), altri = manca.length;
        const fatto = x.p === 'emetti' ? !altri : x.p === 'testi' ? !qui.length && progetto.scritto() : !qui.length;
        const male = x.p === 'emetti' ? false : qui.length > 0;
        x.li.className = male ? 'manca' : fatto ? 'fatto' : '';
        x.num.textContent = fatto && x.p !== 'emetti' ? '✓' : String(x.i + 1);
        x.nota.textContent = male ? testoManca(qui[0])
          : x.p === 'cliente' ? (c.cliente || {}).nome || ''
          : x.p === 'voci' ? T.n_voci(c.righe.length)
          : x.p === 'testi' ? (progetto.scritto() ? T.testi_scritti : T.testi_vuoti)
          : altri ? T.mancano_n(altri) : T.passo_pronta_breve;
      }
      titolo.textContent = (c.cliente || {}).nome || T.senza_cliente;
      sotto.textContent = [c.titolo, o.codice ? o.codice + ' rev. ' + o.revisione : null].filter(Boolean).join(' · ');
      mostraStato();
    }

    // ---- passo 4: controlla ed emetti
    function disegnaControlla() {
      const c = corrente(), manca = problemi(c, righe.conti()), a = o.approvazione || {};
      const punto = (codici, testo) => {
        const m = manca.find(x => codici.includes(x.c));
        return el('li', null, el('span', { class: 'segno' + (m ? ' no' : ''), 'aria-hidden': 'true', text: m ? '!' : '✓' }),
          el('span', { text: m ? testoManca(m) : testo }),
          m && m.c !== 'approvazione' ? el('button', { class: 'btn piccolo', type: 'button', text: T.vai_al_campo, onclick: () => vaiCampo(m) }) : null);
      };
      const bEmetti = el('button', { class: 'btn primary', type: 'button', text: T.emetti_offerta, disabled: manca.length > 0 || !!fermo, onclick: ev => prova(ev.currentTarget) });
      async function prova(b) {
        b.disabled = true;
        const ok = await salvaPrima();
        if (mio !== giro) return;
        if (!ok) { b.disabled = false; avviso(T.emetti_prima_salva, true); return; }
        if (mancanze(o).length) { disegnaControlla(); return; }
        if (!await conferma(T.emetti_titolo, T.emetti_testo(o.revisione + 1, o.prova, o.pipedrive_previsto), T.emetti, 'primary')) { b.disabled = false; return; }
        if (mio !== giro) return;
        chiusa = true;
        if (!await emetti(o, mio)) chiusa = false;
        b.disabled = false;
      }
      metti(nodi.emetti,
        el('div', { class: 'card' }, el('h2', { text: T.passo_emetti }),
          el('ul', { class: 'controlli' },
            manca.some(m => m.c === 'correggere') ? punto(['correggere']) : null,
            punto(['cliente'], T.ok_cliente), punto(['titolo'], T.ok_titolo), punto(['termini'], T.ok_termini),
            punto(['voci', 'prezzi'], T.ok_voci), punto(['pagamento'], T.ok_pagamento), punto(['completare'], T.ok_testi),
            progetto.scritto() ? null : el('li', null, el('span', { class: 'segno info', 'aria-hidden': 'true', text: 'i' }), el('span', { text: T.consiglio_testi }),
              el('button', { class: 'btn piccolo', type: 'button', text: T.vai_al_campo, onclick: () => mostraPasso('testi') })),
            a.serve ? punto(['approvazione'], a.valida ? T.ok_approvata : T.appr_puoi) : null),
          el('div', { class: 'azioni-modulo' }, bEmetti, el('span', { class: 'aiuto-emetti', text: o.pipedrive_previsto ? T.emetti_poi : T.emetti_poi_senza }))),
        a.serve ? schedaApprovazione(o, mio, salvaPrima, nuova => { Object.assign(o, nuova); okPerdere = false; vistaManca = null; aggiorna(); disegnaControlla(); }, ricarica) : null,
        el('div', { class: 'card anteprima-pagina' }, el('h2', { text: T.anteprima_cliente }), documentoNodo(c)));
    }

    // ---- la pagina
    const titolo = el('h1'), sotto = el('span');
    const strumenti = [statoSalva, el('button', { class: 'btn', type: 'button', text: T.torna_elenco, onclick: () => vai('#/') })];
    if (o.revisione > 0) {
      strumenti.push(el('button', { class: 'btn neg', type: 'button', text: T.annulla_revisione, onclick: async ev => {
        const b = ev.currentTarget;
        if (!await conferma(T.ripristina_titolo, T.ripristina_testo(o.revisione), T.annulla_revisione)) return;
        b.disabled = true;
        chiusa = true;                     // niente salvataggi mentre si torna indietro
        clearTimeout(timer);
        if (incorso) await incorso;
        if (!await ripristina(o, mio)) { chiusa = false; b.disabled = false; programma(); }
      } }));
      if (io.puo_approvare) {
        strumenti.push(el('button', { class: 'btn neg', type: 'button', text: T.elimina_offerta, onclick: ev => eliminaOfferta(o, ev.currentTarget, async () => {
          chiusa = true;
          clearTimeout(timer);
          if (incorso) await incorso;
        }, () => { chiusa = false; programma(); }) }));
      }
    } else {
      strumenti.push(el('button', { class: 'btn neg', type: 'button', text: T.elimina_bozza, onclick: async ev => {
        const b = ev.currentTarget;
        if (!await conferma(T.elimina_titolo, T.elimina_testo, T.elimina_bozza)) return;
        b.disabled = true;
        chiusa = true;
        clearTimeout(timer);
        if (incorso) await incorso;
        try {
          await rpc('offerta_elimina', { p_id: o.id });
          lasciaBozza();
          avviso(T.bozza_eliminata); vai('#/');
        } catch (err) { chiusa = false; b.disabled = false; avviso(testoErrore(err), true); }
      } }));
    }
    let precedenti = null;
    if (ultimaRevisione(o)) {
      precedenti = el('details', { class: 'precedenti' }, el('summary', { text: T.revisioni_emesse }));
      precedenti.addEventListener('toggle', () => {
        if (precedenti.open && precedenti.children.length === 1) precedenti.append(...[schedaDocumenti(o, mio), schedaLink(o, mio)].filter(Boolean));
      });
    }
    metti($('app'),
      el('div', { class: 'sezione-testa' },
        el('div', null,
          el('div', { class: 'intestazione-offerta' }, titolo, etichettaStato(o.stato), o.prova ? el('span', { class: 'chip info', text: T.prova }) : null),
          el('p', { class: 'spiega' }, sotto)),
        el('div', { class: 'strumenti' }, strumenti)),
      o.revisione > 0 ? el('p', { class: 'gia-fatte', text: T.revisione_aperta(o.revisione + 1) }) : null,
      chiuso((o.deal_stato || {}).stato) ? el('p', { class: 'gia-fatte' }, T['bozza_deal_' + o.deal_stato.stato](data(o.deal_stato.il)) + ' ', linkPipedrive(o.deal_id)) : null,
      boxFermo, testaPassi,
      el('div', { class: 'due' },
        el('div', { class: 'principale' }, Object.values(nodi), el('div', { class: 'pie' }, bIndietro, bAvanti)), lato),
      precedenti,
      el('p', { class: 'conta-righe', text: T.storia(dataOra(o.creata_il), nomeCognome(o.creata_da) || '—', dataOra(o.aggiornata_il)) }));

    parti.forEach(p => p.suModifica(segna));
    dati.suCambioSocieta(() => righe.ridisegna());   // nomi, valute e prezzi delle voci seguono lingua e valuta
    inSospeso = () => !chiusa && cambiato();
    salvaOra = salva;
    fermaBozza = () => { chiusa = true; clearTimeout(timer); };
    const manca = mancanze(corrente(), righe.conti());
    mostraPasso(PASSI.includes(sezione) ? sezione : manca.length ? manca[0].dove || PASSO_DI[manca[0].c] : 'emetti');
  }

  // Che cosa manca per emettere, nell'ordine dei passi: gli stessi controlli del database, per dirli tutti insieme.
  function mancanze(o, conti) {
    const m = [], t = conti || o.totali || {}, s = societa(o.societa_id), a = o.approvazione || {}, testi = o.testi || {};
    if (!(o.cliente || {}).nome) m.push({ c: 'cliente' });
    if (!pulito(o.titolo || '')) m.push({ c: 'titolo' });
    if (!s || !(s.termini || []).includes(o.lingua)) m.push({ c: 'termini' });
    if (!(o.righe || []).some(r => !r.facoltativa)) m.push({ c: 'voci' });
    if (Number(t.senza_prezzo) > 0) m.push({ c: 'prezzi', n: Number(t.senza_prezzo) });
    if (!testi.pagamento) m.push({ c: 'pagamento' });
    if (haSegnaposto(o)) m.push({ c: 'completare', dove: SEGNAPOSTO.test(o.titolo || '') ? 'cliente' : SEGNAPOSTO.test(testi.pagamento || '') ? 'voci' : 'testi' });
    if (a.serve && !a.valida && !io.puo_approvare) m.push({ c: 'approvazione' });
    return m;
  }

  // ---- passo 1: cliente, destinatario, chi emette, titolo. I dati di Pipedrive si leggono; «Correggi» apre i campi.
  function editorDati(o, mio) {
    const scelta = sceltaSocieta({ societa_id: o.societa_id, lingua: o.lingua, valuta: o.valuta },
      (o.cliente || {}).paese, o.valuta, !!o.codice);
    const cli = campiCliente(o.cliente);
    const titolo = el('input', { type: 'text', maxlength: 200, value: o.titolo || '' });
    const validita = el('input', { type: 'number', min: 1, max: 365, step: 1, value: String(o.validita_giorni) });
    const agenzia = el('input', { type: 'checkbox', checked: !!o.cliente_finale });
    const finale = el('input', { type: 'text', maxlength: 300, value: o.cliente_finale || '' });
    const campoFinale = campo(T.cliente_finale, finale, T.cliente_finale_aiuto, 'largo');
    const ascolti = [];
    const avvisa = () => { riassumi(); ascolti.forEach(f => f()); };

    // destinatario: si cambia rileggendo le persone da Pipedrive
    let dest = null;
    const destinatario = () => (dest ? senzaPrincipale(dest.scelto()) : o.destinatario || {});
    const boxDest = el('div', { class: 'modulo blocco-aperto', hidden: true });
    async function apriDestinatario(b) {
      if (dest) { boxDest.hidden = !boxDest.hidden; return; }
      b.disabled = true; b.textContent = T.leggo_deal;
      try {
        const r = await pipedrive({ azione: 'leggi', deal_id: Number(o.deal_id) });
        if (mio !== giro) return;
        if (!(r.persone || []).length) { avviso(T.nessuna_persona, true); return; }
        const attuale = o.destinatario || {};
        dest = sceltaDestinatario(r.persone, attuale);
        dest.sel.addEventListener('change', avvisa);
        metti(boxDest, dest.nodo);
        boxDest.hidden = false;
        dest.sel.focus();
        avvisa();
      } catch (err) { if (mio === giro) avviso(testoErrore(err), true); }
      finally { b.disabled = false; b.textContent = T.cambia; }
    }

    const boxCliente = el('div', { class: 'modulo blocco-aperto', hidden: true }, cli.nodi);
    const boxSocieta = el('div', { class: 'modulo blocco-aperto', hidden: true }, scelta.nodi);
    const r = { cliente: el('dd'), destinatario: el('dd'), societa: el('dd') };
    const correggi = (testo, fai) => el('button', { class: 'btn link', type: 'button', text: testo, onclick: ev => fai(ev.currentTarget) });
    const commuta = box => () => { box.hidden = !box.hidden; if (!box.hidden) { const x = box.querySelector('input, select'); if (x) x.focus(); } };
    const riassunto = el('dl', { class: 'riassunto' },
      el('div', null, el('dt', { text: T.il_cliente }), r.cliente, correggi(T.correggi, commuta(boxCliente))),
      el('div', null, el('dt', { text: T.a_chi_va }), r.destinatario, correggi(T.cambia, apriDestinatario)),
      el('div', null, el('dt', { text: T.chi_emette }), r.societa, correggi(T.correggi, commuta(boxSocieta))));
    function riassumi() {
      const c = cli.cliente(), d = destinatario(), s = scelta.valori(), sotto = t => (t ? el('span', { class: 'sotto', text: t }) : null);
      metti(r.cliente, el('strong', { text: c.nome || T.manca_nome }), sotto(c.indirizzo), sotto(c.indirizzo && c.paese && c.indirizzo.includes(c.paese) ? null : c.paese),
        sotto(c.partita_iva ? T.partita_iva + ' ' + c.partita_iva : T.senza_piva));
      metti(r.destinatario, el('strong', { text: d.nome || T.nessun_destinatario }), sotto(d.ruolo), sotto(d.email), sotto(d.telefono));
      const so = societa(s.societa_id), senzaTc = so && !(so.termini || []).includes(s.lingua);
      metti(r.societa, el('strong', { text: nomeSocieta(s.societa_id) }), sotto([T['lingua_' + s.lingua] || s.lingua, s.valuta].join(' · ')),
        senzaTc ? el('span', { class: 'chip warn', text: T.senza_tc }) : null);
      campoFinale.hidden = !agenzia.checked;
    }

    const valori = () => {
      const v = scelta.valori();
      return {
        societa_id: v.societa_id, lingua: v.lingua, valuta: v.valuta,
        titolo: pulito(titolo.value) || '',
        cliente: cli.cliente(), cliente_finale: agenzia.checked ? pulito(finale.value) || null : null,
        validita_giorni: Number(validita.value),
        destinatario: destinatario(),
      };
    };
    const validitaOk = () => { const v = Number(validita.value); return validita.value !== '' && Number.isInteger(v) && v >= 1 && v <= 365; };
    const spia = sorveglia(valori, () => ({ validita_giorni: validitaOk() ? [] : [T.err_validita_non_valida] }));

    scelta.suCambio(avvisa);
    [titolo, validita, finale, ...cli.input].forEach(i => i.addEventListener('input', avvisa));
    agenzia.addEventListener('change', () => { avvisa(); if (agenzia.checked) finale.focus(); });
    titolo.addEventListener('input', () => segnaSegnaposto(titolo));
    segnaSegnaposto(titolo);
    validita.addEventListener('input', () => validita.classList.toggle('errato', !validitaOk()));
    if (!(o.cliente || {}).nome) boxCliente.hidden = false;
    riassumi();

    const nodo = el('div', { class: 'card' },
      el('h2', { text: T.passo_cliente }),
      el('p', { class: 'spiega', text: T.cliente_spiega }),
      riassunto, boxCliente, boxDest, boxSocieta,
      el('div', { class: 'modulo campi-titolo' },
        campo(T.titolo_offerta, titolo, null, 'largo'),
        el('label', { class: 'campo spunta largo' }, agenzia, T.agenzia),
        campoFinale),
      el('details', { class: 'nel-deal' }, el('summary', { text: T.deal_pipedrive }), datiDeal(o)));
    return Object.assign({
      nodo, valori, validita: campo(T.validita, validita, T.validita_aiuto),
      suModifica: f => ascolti.push(f), suCambioSocieta: f => scelta.suCambio(f),
      campoTitolo: titolo, daCompletare: () => (titolo.classList.contains('da-completare') ? titolo : null),
      apri: quale => { const b = quale === 'cliente' ? boxCliente : boxSocieta; b.hidden = false; return b.querySelector('input, select:not(:disabled)'); },
      titolo: { leggi: () => titolo.value, imposta: v => { titolo.value = v; segnaSegnaposto(titolo); avvisa(); } },
    }, spia);
  }

  // ---- passo 3: i testi. Le clausole già scelte (testi.condizioni) restano come sono; il pagamento sta nel passo 2.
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
    const paragrafo = area(t.paragrafo, 5000, 5);
    const punti = area((t.punti || []).join('\n'), 20000, 8);
    const libero = area(t.libero, 10000, 4);
    const pagamento = area(t.pagamento, 2000, 3);
    pagamento.placeholder = T.pagamento_esempio;
    const condizioni = area(t.condizioni_libere, 5000, 4);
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
    const spia = sorveglia(() => ({ testi: valori() }), () => ({ testi: errori() }));

    // i campi meno usati stanno chiusi finché non servono
    const apri = el('div', { class: 'apri' });
    const aRichiesta = (nodo, x, testo) => {
      if (x.value) return nodo;
      nodo.hidden = true;
      const b = el('button', { class: 'btn link', type: 'button', text: testo, onclick: () => { nodo.hidden = false; b.remove(); x.focus(); } });
      apri.append(b);
      return nodo;
    };
    const nodo = el('div', { class: 'card' },
      el('h2', { text: T.il_progetto }),
      el('p', { class: 'spiega', text: T.progetto_spiega }),
      el('div', { class: 'modulo' },
        campo(T.paragrafo, paragrafo, T.paragrafo_aiuto, 'largo'),
        el('label', { class: 'campo largo' }, T.punti, punti, aiutoPunti),
        aRichiesta(campo(T.testo_libero, libero, T.testo_libero_aiuto, 'largo'), libero, T.aggiungi_testo),
        aRichiesta(campo(T.condizioni, condizioni, T.condizioni_aiuto, 'largo'), condizioni, T.aggiungi_condizioni)),
      apri);
    const scrivi = (x, v) => { x.value = v; segnaSegnaposto(x); aggiorna(); avvisa(); };
    return Object.assign({
      nodo, valori: () => valori(), suModifica: f => ascolti.push(f),
      pagamento: campo(T.pagamento, pagamento, T.pagamento_aiuto, 'largo'), campoPagamento: pagamento,
      scritto: () => !!(pulito(paragrafo.value) || listaPunti().length || pulito(libero.value)),
      daCompletare: () => [paragrafo, punti, libero, condizioni, pagamento].find(x => x.classList.contains('da-completare')) || null,
      paragrafo: { leggi: () => paragrafo.value, imposta: v => scrivi(paragrafo, v) },
      punti: { leggi: () => punti.value, imposta: v => scrivi(punti, v) },
    }, spia);
  }

  const SEGNAPOSTO = /\[\s*(da completare|to be completed)/i;
  function segnaSegnaposto(x) { x.classList.toggle('da-completare', SEGNAPOSTO.test(x.value)); }
  const haSegnaposto = o => SEGNAPOSTO.test(o.titolo || '') || SEGNAPOSTO.test(JSON.stringify(o.testi || {}));

  // Riquadro «Scrivi con l'AI» nella sezione «Il progetto» (crm_12, PROPOSTA-BOZZA-AI.md).
  // L'AI legge il brief, le voci salvate e, con la spunta, email e note del deal; propone titolo, descrizione e
  // «cosa comprende». I testi vanno nei campi solo con «Usa»; poi si salvano da soli, come tutto il resto.
  function pannelloAI(o, mio, dati, progetto, salvaPrima) {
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
      bScrivi.disabled = true; brief.disabled = true; spunta.disabled = true;
      // l'AI legge le voci salvate: prima si salva quello che è appena cambiato
      const avvisoVoci = await salvaPrima() ? '' : T.ai_voci_non_salvate;
      if (mio !== giro) return;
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

  // ---- passo 2: voci e prezzi. Gli articoli vengono dal listino; con «Modifica» si cambiano nome, descrizione e
  // prezzo di una voce (crm_09): il cliente vede i valori nuovi come se fossero quelli di listino, mentre qui la voce
  // resta segnata «modificata», con il listino del momento accanto. Una voce cambiata si può salvare come «fuori
  // listino» della società, per riusarla in altre offerte; chi l'ha salvata può rinominarla o archiviarla (crm_18).
  function editorRighe(o, ctx) {
    let k = 0;
    // «ps»: la società del prodotto fuori listino da cui viene la voce; se la società dell'offerta cambia, il legame cade
    const nuova = (r, ps) => ({ k: ++k, codice: r.codice, quantita: testoNumero(r.quantita), prezzo: testoNumero(r.prezzo),
      sconto: Number(r.sconto) ? testoNumero(r.sconto) : '', facoltativa: !!r.facoltativa, nome: r.nome || '', nota: r.nota || '',
      descrizione: r.descrizione || '', prodotto_id: r.prodotto_id || null, ps, aperta: false, conNota: !!r.nota });
    const righe = (o.righe || []).map(r => nuova(r, o.societa_id));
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
        nome, nota: pulito(r.nota) || null, descrizione: desc, prodotto_id: (r.ps === ctx.societa() && r.prodotto_id) || null,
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

    function erroriRighe() {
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
      if (righe.length > 100) e.push(T.err_troppe_righe);
      return e;
    }
    const scontoOk = () => { const s = leggiNumero(inSconto.value); return s === null || valido(s, 0, 100); };
    const spia = sorveglia(
      () => ({ righe: righe.map(perDb), sconto_finale: leggiNumero(inSconto.value) === null ? 0 : leggiNumero(inSconto.value) }),
      () => ({ righe: erroriRighe(), sconto_finale: scontoOk() ? [] : [T.err_sconto_finale] }));

    // ---- tabella delle voci
    const corpo = el('tbody');
    const vuoto = el('p', { class: 'vuoto', text: T.nessuna_riga });
    const boxTabella = el('div', { class: 'tabella-box righe-box' },
      el('table', { class: 'righe voci' },
        el('thead', null, el('tr', null,
          el('th', { text: T.col_articolo }), el('th', { class: 'num', text: T.col_quantita }),
          el('th', { class: 'num', text: T.col_prezzo }), el('th', { class: 'num', text: T.col_sconto + ' %' }),
          el('th', { class: 'num', text: T.col_netto }), el('th', null, el('span', { class: 'solo-lettori', text: T.col_azioni })))),
        corpo));
    const boxTolta = el('p', { class: 'tolta', role: 'status', hidden: true });
    const vivi = new Map();   // per ogni riga: le celle da aggiornare senza ridisegnare (il cursore resta dov'è)

    function disegnaRighe(fuoco) {
      vivi.clear();
      const l = ctx.lingua(), v = ctx.valuta();
      metti(corpo, righe.map((r, i) => rigaNodo(r, i, l, v)));
      boxTabella.hidden = !righe.length;
      vuoto.hidden = righe.length > 0;
      aggiornaConti();
      const x = fuoco && vivi.get(fuoco.k);
      if (x && x[fuoco.su]) x[fuoco.su].focus();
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
      const nota = r.conNota ? ingresso('nota', { maxlength: 2000, class: 'nota-riga', placeholder: T.nota_ph, 'aria-label': T.nota }) : null;
      const netto = el('td', { class: 'num netto', 'data-et': T.col_netto });
      const nomeEl = libera ? null : el('span', { class: 'nome-articolo' });
      const chipMod = el('span', { class: 'chip warn', text: T.modificata, hidden: true });
      const rif = el('span', { class: 'sotto riferimento', hidden: true });
      const prezzoBox = pl === null ? null : el('span', { class: 'prezzo-voce' });
      const pannello = r.aperta ? pannelloModifica(r, a, pl, libera, l, v) : null;
      const bModifica = el('button', { class: 'btn link piccolo', type: 'button', text: r.aperta ? T.chiudi : T.modifica, 'aria-expanded': String(r.aperta),
        'aria-label': (r.aperta ? T.chiudi : T.modifica_voce) + ': ' + nomeOra(r, l), disabled: !a, onclick: () => apri(r) });
      const bMenu = el('button', { class: 'icona', type: 'button', text: '⋯', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
        'aria-label': T.altre_azioni(nomeOra(r, l)), onclick: () => apriMenu(bMenu, vociMenu(r, i, a, libera)) });
      vivi.set(r.k, { netto, q, p, s, nome, nota, nomeEl, chipMod, rif, prezzoBox, menu: bMenu, modifica: bModifica,
        pp: pannello && pannello.prezzo, pn: pannello && pannello.primo });
      const chip = a && a.stato === 'Al costo' ? T.al_costo : a && a.stato === 'Listino SMS a parte' ? T.listino_sms : null;
      const tr = el('tr', r.aperta ? { class: 'aperta' } : null,
        el('td', { class: 'articolo' },
          libera ? nome : nomeEl,
          el('span', { class: 'sotto' }, r.codice, ' · ', bModifica, chipMod,
            r.prodotto_id && r.ps === ctx.societa() ? el('span', { class: 'chip info', text: T.da_prodotto }) : null,
            r.facoltativa ? el('span', { class: 'chip info', text: T.facoltativa }) : null,
            chip ? el('span', { class: 'chip info', text: chip }) : null,
            !a ? el('span', { class: 'chip neg', text: T.fuori_listino }) : null,
            a && !ammesso(a, l, v) ? el('span', { class: 'chip warn', text: T.non_in_valuta(v) }) : null),
          rif, nota),
        el('td', { class: 'num', 'data-et': T.col_quantita }, q),
        el('td', { class: 'num', 'data-et': T.col_prezzo }, pl === null ? p : prezzoBox,
          a ? el('span', { class: 'sotto', text: '/ ' + inLingua(a.unita, l) }) : null),
        el('td', { class: 'num', 'data-et': T.col_sconto + ' %' }, s),
        netto,
        el('td', { class: 'azioni' }, bMenu));
      return pannello ? [tr, pannello.tr] : tr;
    }

    function apri(r) {
      r.aperta = !r.aperta;
      disegnaRighe({ k: r.k, su: r.aperta ? 'pn' : 'modifica' });
    }
    function vociMenu(r, i, a, libera) {
      const sposta = d => () => { const j = i + d; [righe[i], righe[j]] = [righe[j], righe[i]]; disegnaRighe({ k: r.k, su: 'menu' }); avvisa(); };
      return [
        a ? { testo: r.aperta ? T.chiudi_modifica : T.modifica_voce, fai: () => apri(r) } : null,
        a && !r.conNota ? { testo: T.nota_aggiungi, fai: () => { r.conNota = true; disegnaRighe({ k: r.k, su: 'nota' }); } } : null,
        { testo: r.facoltativa ? T.facoltativa_no : T.facoltativa_si,
          fai: () => { r.facoltativa = !r.facoltativa; disegnaRighe({ k: r.k, su: 'menu' }); avvisa(); } },
        a && (modificata(r) || libera) ? { testo: T.pm_salva, fai: () => salvaProdotto(r) } : null,
        i > 0 ? { testo: T.su, fai: sposta(-1) } : null,
        i < righe.length - 1 ? { testo: T.giu, fai: sposta(1) } : null,
        { testo: T.togli, classe: 'neg', fai: () => togli(r) },
      ];
    }
    // con il salvataggio automatico una voce tolta per sbaglio si rimette da qui
    function togli(r) {
      const i = righe.indexOf(r);
      if (i < 0) return;
      righe.splice(i, 1);
      disegnaRighe(); disegnaRisultati(); avvisa();
      const b = el('button', { class: 'btn link', type: 'button', text: T.rimetti, onclick: () => {
        if (righe.length >= 100) { avviso(T.massimo_righe, true); return; }
        righe.splice(Math.min(i, righe.length), 0, r);
        nascondiTolta(); disegnaRighe({ k: r.k, su: 'menu' }); disegnaRisultati(); avvisa();
      } });
      metti(boxTolta, T.tolta(nomeOra(r, ctx.lingua())) + ' ', b);
      boxTolta.hidden = false;
      b.focus({ preventScroll: true });
    }
    const nascondiTolta = () => { boxTolta.hidden = true; boxTolta.replaceChildren(); };

    // «Modifica»: nome, descrizione e prezzo della voce; «Torna al listino»; «Salva come fuori listino»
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
        disegnaRighe({ k: r.k, su: 'pn' }); avvisa();
      };
      const tr = el('tr', { class: 'modifica-voce' }, el('td', { colspan: 6 },
        el('div', { class: 'pannello-voce' },
          el('p', { class: 'aiuto', text: libera ? T.modifica_libera_aiuto : T.modifica_aiuto }),
          el('div', { class: 'modulo' },
            inNome ? campo(T.nome_voce, inNome, T.listino_valore(inLingua(a.nome, l)), 'largo') : null,
            inPrezzo ? campo(T.prezzo_voce, inPrezzo, T.prezzo_voce_aiuto(soldi(pl, v))) : null,
            campo(T.descrizione_voce, inDesc, T.descrizione_aiuto, 'largo')),
          el('div', { class: 'azioni-modulo' },
            bSalvaPm,
            libera ? null : el('button', { class: 'btn', type: 'button', text: T.torna_listino, onclick: torna }),
            el('button', { class: 'btn link', type: 'button', text: T.chiudi, onclick: () => apri(r) })),
          el('p', { class: 'nota-campo', text: T.pm_salva_aiuto }),
          msg)));
      return { tr, prezzo: inPrezzo, primo: inNome || inDesc };
    }

    function aggiornaConti() {
      const l = ctx.lingua(), v = ctx.valuta();
      const c = contiOra();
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
        if (x.p) { x.p.classList.toggle('errato', pErr); x.p.classList.toggle('da-completare', p === null && !r.facoltativa); }
        if (x.pp) x.pp.classList.toggle('errato', pErr);
        const s = leggiNumero(r.sconto);
        x.s.classList.toggle('errato', s !== null && !valido(s, 0, 100));
        if (x.nome) x.nome.classList.toggle('errato', !pulito(r.nome));
        // nome, prezzo e segno «modificata» seguono quello che si scrive in «Modifica»
        const a = articolo(r.codice), pl = prezzoListino(r.codice), mod = modificata(r);
        if (x.nomeEl) x.nomeEl.textContent = nomeOra(r, l);
        x.chipMod.hidden = !mod;
        if (x.prezzoBox) {
          const proprio = valido(p, 0, 10000000) && p !== pl;
          metti(x.prezzoBox, soldi(proprio ? p : pl, v),
            proprio ? el('span', { class: 'sotto barrato', text: T.listino_breve + ' ' + soldi(pl, v) }) : null);
        }
        const d = mod && a ? perDb(r) : null;
        const era = d ? [d.nome !== null ? '«' + inLingua(a.nome, l) + '»' : null, d.descrizione !== null ? T.descrizione_cambiata : null].filter(Boolean) : [];
        x.rif.hidden = !era.length;
        if (era.length) x.rif.textContent = T.listino_era(era.join(' · '));
      });
      inSconto.classList.toggle('errato', !scontoOk());
    }

    // ---- ricerca, sopra la tabella: nel listino o fra i fuori listino della società
    let fonte = 'listino';
    const cerca = el('input', { type: 'search', class: 'cerca-testo', maxlength: 60, placeholder: T.cerca_listino, 'aria-label': T.cerca_listino });
    const fonti = ['listino', 'pm'].map(f => ({ f, b: el('button', { type: 'button', role: 'tab', onclick: () => { fonte = f; disegnaRisultati(); } }) }));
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
    const paroleCercate = () => normale(cerca.value).split(/\s+/).filter(Boolean);
    function trova() {
      const l = ctx.lingua(), v = ctx.valuta(), parole = paroleCercate();
      if (!parole.length && !selFam.value) return null;
      return LISTINO_ORDINE.filter(a => ammesso(a, l, v)
        && (!selFam.value || inLingua(a.famiglia, 'it') === selFam.value)
        && (!selMar.value || a.marchio === selMar.value)
        && parole.every(p => normale([a.codice, inLingua(a.nome, 'it'), inLingua(a.nome, 'en'),
          inLingua(a.famiglia, 'it'), inLingua(a.famiglia, 'en'), a.marchio].join(' ')).includes(p)));
    }
    function trovaPm() {
      const elenco = PM.get(chiavePm()), parole = paroleCercate();
      return !Array.isArray(elenco) ? null : elenco.filter(m => parole.every(p => normale([m.codice, m.nome, m.deal_titolo, m.cliente,
        (m.listino || {}).nome].join(' ')).includes(p)));
    }
    function disegnaRisultati() {
      const pm = fonte === 'pm', salvati = trovaPm();
      for (const x of fonti) {
        x.b.setAttribute('aria-selected', String(x.f === fonte));
        // quanti fuori listino corrispondono alla ricerca: si vede anche mentre si cerca nel listino
        metti(x.b, x.f === 'listino' ? T.fonte_listino : T.fonte_modificati, x.f === 'pm' && salvati ? el('span', { class: 'n', text: ' ' + salvati.length }) : null);
      }
      selFam.hidden = pm; selMar.hidden = pm;
      cerca.placeholder = pm ? T.cerca_modificati : T.cerca_listino;
      cerca.setAttribute('aria-label', cerca.placeholder);
      if (pm) { disegnaPm(salvati); return; }
      const ris = trova();
      if (ris === null) { metti(boxRis); return; }
      if (!ris.length) { metti(boxRis, el('p', { class: 'vuoto', text: T.listino_nessuno })); return; }
      const l = ctx.lingua(), v = ctx.valuta(), pieno = righe.length >= 100;
      metti(boxRis,
        pieno ? el('p', { class: 'msg err', text: T.massimo_righe }) : null,
        el('ul', { class: 'listino-lista' }, ris.slice(0, 40).map(a => el('li', null,
          el('button', { class: 'btn piccolo', type: 'button', text: T.aggiungi, 'aria-label': T.aggiungi + ': ' + (inLingua(a.nome, l) || a.codice), disabled: pieno, onclick: () => aggiungi(a.codice) }),
          el('span', { class: 'voce' },
            el('span', { class: 'nome-articolo', text: inLingua(a.nome, l) || a.codice }),
            el('span', { class: 'sotto', text: [a.codice, inLingua(a.famiglia, lingua), a.marchio].filter(Boolean).join(' · ') })),
          el('span', { class: 'prezzo' }, a.prezzo === null || a.prezzo === undefined
            ? el('span', { class: 'chip info', text: T.prezzo_in_offerta })
            : soldi(a.prezzo, v) + ' / ' + inLingua(a.unita, l))))),
        ris.length > 40 ? el('p', { class: 'aiuto', text: T.listino_troppi(ris.length) }) : null);
    }

    // ---- fuori listino: si leggono una volta per società, lingua e valuta dell'offerta
    const PM = new Map();
    let rinomino = null;   // l'id del prodotto di cui si sta scrivendo il nome
    const chiavePm = () => [ctx.societa(), ctx.lingua(), ctx.valuta()].join('|');
    async function caricaPm() {
      const c = chiavePm();
      PM.set(c, null);
      let r;
      try { r = await rpc('prodotti_modificati_elenco', { filtri: { societa_id: ctx.societa(), lingua: ctx.lingua(), valuta: ctx.valuta() } }); }
      catch (e) { PM.set(c, { errore: testoErrore(e) }); }
      if (r !== undefined) PM.set(c, r || []);
      if (chiavePm() === c) disegnaRisultati();
    }
    const suTutti = f => { for (const [c, lista] of PM) if (Array.isArray(lista)) PM.set(c, f(lista)); };
    function disegnaPm(ris) {
      const c = chiavePm();
      if (!PM.has(c)) caricaPm();
      const elenco = PM.get(c);
      if (elenco === null) { metti(boxRis, el('p', { class: 'carica', text: T.carico })); return; }
      if (!Array.isArray(elenco)) {
        metti(boxRis, el('p', { class: 'msg err' }, elenco.errore,
          ' ', el('button', { class: 'btn link', type: 'button', text: T.riprova, onclick: () => { caricaPm(); disegnaRisultati(); } })));
        return;
      }
      if (!elenco.length) { metti(boxRis, el('p', { class: 'vuoto', text: T.pm_nessuno })); return; }
      if (!ris.length) { metti(boxRis, el('p', { class: 'vuoto', text: T.pm_nessuno_ricerca })); return; }
      const v = ctx.valuta(), pieno = righe.length >= 100;
      metti(boxRis,
        el('p', { class: 'aiuto', text: T.pm_aiuto }),
        pieno ? el('p', { class: 'msg err', text: T.massimo_righe }) : null,
        el('ul', { class: 'listino-lista' }, ris.slice(0, 40).map(m => (rinomino === m.id ? rigaRinomina(m) : rigaPm(m, v, pieno)))),
        ris.length > 40 ? el('p', { class: 'aiuto', text: T.listino_troppi(ris.length) }) : null);
    }
    function rigaPm(m, v, pieno) {
      const lp = m.listino && m.listino.prezzo !== null && m.listino.prezzo !== undefined ? Number(m.listino.prezzo) : null;
      const nomeListino = (m.listino || {}).nome;
      return el('li', null,
        el('button', { class: 'btn piccolo', type: 'button', text: T.aggiungi, 'aria-label': T.aggiungi + ': ' + m.nome, disabled: pieno || !articolo(m.codice), onclick: () => aggiungiProdotto(m) }),
        el('span', { class: 'voce' },
          el('span', { class: 'nome-articolo', text: m.nome }),
          el('span', { class: 'sotto', text: [m.codice, nomeListino && nomeListino !== m.nome ? T.listino_era('«' + nomeListino + '»') : null].filter(Boolean).join(' · ') }),
          el('span', { class: 'sotto', text: [T.pm_salvato(nomeCognome(m.creato_da) || '—', data(m.creato_il)), m.cliente || m.deal_titolo].filter(Boolean).join(' · ') })),
        el('span', { class: 'prezzo' },
          m.prezzo === null || m.prezzo === undefined ? el('span', { class: 'chip info', text: T.prezzo_in_offerta }) : soldi(m.prezzo, v),
          lp !== null && lp !== Number(m.prezzo) ? el('span', { class: 'sotto barrato', text: T.listino_breve + ' ' + soldi(lp, v) }) : null,
          m.mio || io.puo_listino ? el('span', { class: 'azioni-pm' },
            el('button', { class: 'btn link', type: 'button', text: T.rinomina, 'data-rinomina': m.id, 'aria-label': T.rinomina + ': ' + m.nome, onclick: () => { rinomino = m.id; disegnaRisultati(); } }),
            el('button', { class: 'btn link', type: 'button', text: T.archivia, 'aria-label': T.archivia + ': ' + m.nome, onclick: ev => archiviaPm(m, ev.currentTarget) })) : null));
    }
    function rigaRinomina(m) {
      const x = el('input', { type: 'text', maxlength: 200, value: m.nome, autocomplete: 'off' });
      const msg = el('span', { class: 'aiuto', role: 'status', text: T.rinomina_aiuto });
      const bSalva = el('button', { class: 'btn primary', type: 'submit', text: T.salva_nome });
      const chiudi = () => {
        rinomino = null; disegnaRisultati();
        const b = [...boxRis.querySelectorAll('[data-rinomina]')].find(n => n.dataset.rinomina === m.id);
        if (b) b.focus();
      };
      const f = el('form', { class: 'rinomina' }, campo(T.nuovo_nome, x), msg,
        el('div', { class: 'fila' }, bSalva, el('button', { class: 'btn', type: 'button', text: T.annulla, onclick: chiudi })));
      const errore = t => { msg.textContent = t; msg.className = 'aiuto errore'; x.focus(); };
      x.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); chiudi(); } });
      f.addEventListener('submit', async e => {
        e.preventDefault();
        const nome = pulito(x.value);
        if (!nome) { errore(T.err_nome_mancante); return; }
        if (nome === m.nome) { chiudi(); return; }
        bSalva.disabled = true;
        let r;
        try { r = await rpc('prodotto_modificato_rinomina', { p_id: m.id, p_nome: nome }); }
        catch (err) { bSalva.disabled = false; errore(testoErrore(err)); return; }
        suTutti(lista => lista.map(y => (y.id === m.id ? r : y)));
        avviso(T.pm_rinominato(r.nome));
        chiudi();
      });
      setTimeout(() => { x.focus(); x.select(); });
      return el('li', { class: 'in-rinomina' }, f);
    }
    async function archiviaPm(m, b) {
      if (!await conferma(T.archivia_titolo, T.archivia_testo(m.nome), T.archivia, 'primary')) return;
      b.disabled = true;
      try { await rpc('prodotto_modificato_archivia', { p_id: m.id, p_attivo: false }); }
      catch (e) { b.disabled = false; avviso(testoErrore(e), true); return; }
      suTutti(lista => lista.filter(x => x.id !== m.id));
      avviso(T.pm_archiviato(m.nome));
      disegnaRisultati();
    }
    // dal pannello «Modifica» (con il suo messaggio) o dal menu della voce (con l'avviso in basso)
    async function salvaProdotto(r, msg, b) {
      const scrivi = (t, err) => {
        if (msg) { msg.textContent = t || ''; msg.className = 'msg' + (err ? ' err' : ''); } else if (err) avviso(t, true);
      };
      const libera = rigaLibera(r.codice);
      if (!modificata(r) && !(libera && pulito(r.nome))) { scrivi(libera ? T.err_nome_mancante : T.pm_niente, true); return; }
      const p = leggiNumero(r.prezzo);
      if (p !== null && !valido(p, 0, 10000000)) { scrivi(T.err_prezzo_non_valido, true); return; }
      if (senzaCr(r.descrizione).length > 4000) { scrivi(T.err_descrizione_lunga, true); return; }
      if (b) b.disabled = true;
      scrivi(T.salvo);
      // società, lingua e valuta del prodotto sono quelle dell'offerta salvata: prima si salva quella
      const altra = () => ctx.societa() !== o.societa_id || ctx.lingua() !== o.lingua || ctx.valuta() !== o.valuta;
      if (altra()) await ctx.salvaPrima();
      if (altra()) { if (b) b.disabled = false; scrivi(T.pm_salva_prima, true); return; }
      const x = perDb(r);
      let m;
      try {
        m = await rpc('prodotto_modificato_salva', { p_offerta: o.id,
          dati: { codice: r.codice, nome: x.nome, descrizione: x.descrizione, prezzo: x.prezzo } });
      } catch (e) { if (b) b.disabled = false; scrivi(testoErrore(e), true); return; }
      r.prodotto_id = m.id;   // la voce ricorda da quale prodotto viene (si salva con l'offerta)
      r.ps = m.societa_id;
      const c = chiavePm(), lista = PM.get(c);
      if (Array.isArray(lista)) PM.set(c, [m].concat(lista));
      disegnaRighe({ k: r.k, su: r.aperta ? 'modifica' : 'menu' }); disegnaRisultati(); avvisa();
      avviso(T.pm_salvato_ok(m.nome));
    }

    // Scelta la voce, la ricerca è finita: si svuota e la lista si chiude. Dai fuori listino si torna al listino, perché
    // lì l'elenco è aperto anche senza cercare. Il marchio resta: da solo non apre niente.
    function chiudiRicerca() {
      cerca.value = ''; selFam.value = ''; fonte = 'listino'; rinomino = null;
      disegnaRisultati();
    }
    function aggiunta(r, nome) {
      if (righe.length >= 100) return;
      nascondiTolta();
      righe.push(r);
      chiudiRicerca();
      const senzaNome = rigaLibera(r.codice) && !r.nome;
      disegnaRighe(senzaNome ? { k: r.k, su: 'nome' } : null);
      // pronti per la voce successiva; sul telefono no, si aprirebbe la tastiera sopra la tabella
      if (!senzaNome && !matchMedia('(pointer: coarse)').matches) cerca.focus();
      avvisa();
      avviso(T.aggiunta(nome));
    }
    const aggiungi = codice => aggiunta(nuova({ codice, quantita: 1 }, ctx.societa()), nomeArticolo({ codice }, ctx.lingua()));
    const aggiungiProdotto = m => { if (articolo(m.codice)) aggiunta(nuova(Object.assign({}, m, { quantita: 1, sconto: 0, nota: '', prodotto_id: m.id }), m.societa_id), m.nome); };
    cerca.addEventListener('input', disegnaRisultati);
    selFam.addEventListener('change', disegnaRisultati);
    selMar.addEventListener('change', disegnaRisultati);

    opzioniFiltri();
    disegnaRighe();
    disegnaRisultati();
    const nodo = el('div', { class: 'card' },
      el('h2', { text: T.passo_voci }),
      el('p', { class: 'spiega', text: T.righe_spiega }),
      el('div', { class: 'linguette fonti', role: 'tablist', 'aria-label': T.fonte }, fonti.map(x => x.b)),
      el('div', { class: 'filtri' }, cerca, selFam, selMar),
      boxRis, vuoto, boxTabella, boxTolta);
    return Object.assign({
      nodo, sconto: campo(T.sconto_totale, inSconto, T.sconto_totale_aiuto), cerca,
      suModifica: f => ascolti.push(f), conti: contiOra, scontoFinale,
      ridisegna: () => { opzioniFiltri(); rinomino = null; disegnaRighe(); attiva(); disegnaRisultati(); },
      attiva, modificate: () => righe.filter(modificata).length, facoltative: () => righe.some(r => r.facoltativa),
      primoSenzaPrezzo: () => { const r = righe.find((x, i) => !x.facoltativa && contiOra().righe[i].prezzo === null); return r && vivi.get(r.k).p; },
      perAnteprima: () => righe.map(r => { const x = perDb(r);
        return Object.assign(perConti(r), { codice: r.codice, nome: x.nome, descrizione: x.descrizione, nota: x.nota }); }),
    }, spia);
    // i fuori listino si leggono quando serve: al primo ingresso nel passo, o se cambiano società, lingua o valuta
    function attiva() { if (!nodo.closest('[hidden]') && !PM.has(chiavePm())) caricaPm(); }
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

  // Restituisce true se l'offerta è stata emessa.
  async function emetti(o, mio) {
    const prog = progresso(T.emetto);
    let r;
    try { r = await rpc('offerta_emetti', { p_id: o.id, p_modifiche: o.modifiche }); }
    catch (e) {
      prog.chiudi();
      if (mio !== giro) return false;
      avviso(testoErrore(e), true);
      if (e.codice === 'modificata_da_altri') { lasciaBozza(); vistaOfferta(o.id); }
      return false;
    }
    lasciaBozza();
    const d = r.documento || {};
    try {
      await creaDocumenti(d, { pdf: r.file_pdf, word: r.file_docx }, prog.testo);
    } catch (e) {
      prog.chiudi();
      console.error('Documenti non creati', e);
      avviso(T.documenti_ko(senzaPunto(testoErrore(e))), true);
      if (mio === giro) vistaOfferta(o.id);
      return true;
    }
    // con il PDF salvato, l'offerta va in Pipedrive (se previsto)
    const pd = await scriviPipedrive(o.id, 'emissione', d.revisione, statoPd(ultimaRevisione(r.offerta || {})), prog);
    prog.chiudi();
    avviso(T.emessa_ok(d.codice + ' rev. ' + d.revisione) + pd.testo, pd.errore);
    if (mio === giro) vistaOfferta(o.id);
    return true;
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

  function nomeFirmata(o, v) {
    return `${o.codice || 'offerta'}-rev${v.revisione}-${T.firmata_nome}.${(v.firmata.match(/\.(pdf|jpg|png)$/i) || [])[1] || 'pdf'}`;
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
      if (v.firmata_presente) return scarica(true, v.firmata, nomeFirmata(o, v));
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
  // crm-pipedrive-scrivi, che aggiorna anche il campo del deal. «suCambio» riceve lo stato nuovo del link.
  function schedaLink(o, mio, suCambio) {
    if (!o.pipedrive_previsto || !(o.revisione > 0)) return null;
    const corpo = el('div', null, el('p', { class: 'spiega', text: T.link_carico }));
    const card = el('div', { class: 'card' }, el('h2', { text: T.link_titolo }), el('p', { class: 'spiega', text: T.link_spiega(modelloEmail(o)) }), corpo);
    function disegna(s, url) {
      if (mio !== giro || !s) return;
      const mai = !s.esiste && !s.ultimo_spento_il;   // offerta senza link (per esempio emessa prima di crm_11)
      const pezzi = [
        el('p', null, el('span', { class: 'chip ' + (s.attivo ? 'ok' : mai ? 'info' : 'neg'), text: s.attivo ? T.link_attivo : mai ? T.link_nessuno : T.link_spento }), ' ',
          s.attivo ? T.link_valido_fino(ultimoGiorno(s.valido_fino))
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
        if (suCambio && mio === giro && x && x.link) suCambio(x.link);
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
  // «salvaPrima» salva quello che è rimasto fuori, «fatto» riceve l'offerta aggiornata.
  function schedaApprovazione(o, mio, salvaPrima, fatto, ricarica) {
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
      const testo = pulito(nota.value) || null;
      msg.className = 'msg err';
      if (azione === 'respingi' && !testo) { msg.textContent = T.err_motivo_mancante; nota.focus(); return; }
      msg.className = 'msg'; msg.textContent = '';
      bottoni.forEach(b => { b.disabled = true; });
      try {
        if (!await salvaPrima()) throw new Errore('appr_prima_salva');
        if (mio !== giro) return;
        const nuova = await rpc('offerta_approvazione', { p_id: o.id, p_modifiche: o.modifiche, p_azione: azione, p_nota: testo });
        if (mio !== giro) return;
        avviso({ chiedi: T.richiesta_ok, approva: T.approvata_ok, respingi: T.respinta_ok }[azione]);
        fatto(nuova);
      } catch (e) {
        if (mio !== giro) return;
        bottoni.forEach(b => { b.disabled = false; });
        msg.className = 'msg err';
        msg.textContent = testoErrore(e);
        if (e.codice === 'modificata_da_altri') {
          msg.append(' ', el('button', { class: 'btn link', type: 'button', text: T.ricarica, onclick: ricarica }));
        }
      }
    }
    return el('div', { class: 'card' }, testa, stato,
      el('div', { class: 'modulo' }, campo(decide ? T.appr_nota_approva : T.appr_nota, nota, null, 'largo')),
      el('div', { class: 'azioni-modulo' }, bottoni), msg);
  }

  // ------------------------------------------------------------------ offerta emessa: a che punto è e che cosa fare adesso

  const SCHEDE = ['contenuto', 'documenti', 'link'];

  function disegnaEmessa(o, mio, sezione, link) {
    const ultima = ultimaRevisione(o), e = o.esito;
    const oltre = o.stato === 'emessa' && !!ultima && !!ultima.scade_il && ultima.scade_il < oggiRoma();
    const boxTraccia = el('ol', { class: 'traccia' }), boxPasso = el('section', { class: 'card passo-dopo', 'aria-live': 'polite' });
    let modulo = null;   // «annullata» o «firmata»: il modulo aperto al posto del passo

    const bottone = (testo, classe, fai) => el('button', { class: 'btn' + (classe ? ' ' + classe : ''), type: 'button', text: testo, onclick: ev => fai(ev.currentTarget) });
    const apriDeal = primario => el('a', { class: 'btn' + (primario ? ' primary' : ''), href: linkDeal(o.deal_id), target: '_blank', rel: 'noopener noreferrer', text: T.apri_deal });
    const scaricaPdf = () => (ultima && ultima.pdf ? bottone(T.scarica_pdf, '', () => scaricaFile(ultima.file_pdf)) : null);
    const collega = (testo, fai) => el('button', { class: 'btn link', type: 'button', text: testo, onclick: ev => fai(ev.currentTarget) });
    const linkOfferta = x => el('a', { href: indirizzo(x.id), text: (x.codice || x.titolo) + (x.revisione > 1 ? ' rev. ' + x.revisione : '') });
    function apriModulo(m) { modulo = m; disegnaPasso(); const x = boxPasso.querySelector('textarea, input, button'); if (x) x.focus(); }

    // Rilegge il deal in Pipedrive e poi l'offerta: se qualcosa è cambiato, la pagina si ridisegna. «b» è il bottone
    // «Controlla adesso»; senza bottone si fa in silenzio e non si disturba chi ha un modulo o una finestra aperta.
    const comeSta = x => JSON.stringify([x.stato, x.revisione, x.modifiche, x.esito, !!x.da_scegliere, x.altre_offerte || []]);
    async function controlla(b, ritorno) {
      if (b) b.disabled = true;
      try {
        const n = await leggiStati(o.id);
        if (mio === giro && (n || b || ritorno)) {
          const nuova = await rpc('offerta_leggi', { p_id: o.id });
          if (mio !== giro) return;
          if (comeSta(nuova) !== comeSta(o)) {
            if (b || (!modulo && !document.querySelector('.velo'))) { cacheOfferta = nuova; vistaOfferta(o.id); }
            return;
          }
          if (b) avviso(o.stato === 'emessa' && !o.da_scegliere ? T.deal_ancora_aperto : T.deal_come_prima);
        }
      } catch (e) {
        if (mio !== giro) return;
        if (e.codice === 'offerta_non_trovata') { vistaOfferta(o.id); return; }
        if (b) avviso(testoErrore(e), true);
      }
      if (b) b.disabled = false;
    }

    // ---- la linea: emessa, mandata, esito
    function disegnaTraccia() {
      const aperta = apertaDalCliente(link, ultima && ultima.emessa_il), chiusa = o.stato !== 'emessa';
      const tappa = (classe, titolo, testo) => el('li', { class: classe }, el('strong', { text: titolo }), testo);
      metti(boxTraccia,
        tappa('si', T.stato_emessa, ultima ? data(ultima.emessa_il) : ''),
        tappa(aperta || chiusa ? 'si' : 'ora', T.tappa_mandata, aperta ? T.tappa_aperta(link.aperture, quando(link.ultima_apertura))
          : !o.pipedrive_previsto ? T.tappa_prova : link && link.esiste ? T.tappa_mai_aperta : T.tappa_senza_link),
        tappa(chiusa ? 'si' : aperta || oltre || o.da_scegliere ? 'ora' : '', T.esito, o.da_scegliere ? T.passo_scegli : chiusa ? (T['stato_' + o.stato] || o.stato) + (e && e.il ? ' · ' + data(e.il) : '')
          : oltre ? T.tappa_scaduta(data(ultima.scade_il)) : ultima && ultima.scade_il ? T.tappa_attesa(data(ultima.scade_il)) : ''));
    }

    // ---- una cosa sola da fare adesso
    function disegnaPasso() {
      metti(boxPasso, modulo ? moduloEsito() : passo());
    }
    function passo() {
      const st = statoPd(ultima), aperta = apertaDalCliente(link, ultima && ultima.emessa_il);
      const titolo = t => el('h2', { text: t }), testo = (...t) => el('p', null, ...t), fila = (...b) => el('div', { class: 'fila' }, ...b);
      // quello che è rimasto a metà viene prima di tutto
      if (ultima && (!ultima.pdf || !ultima.word)) {
        return [titolo(T.fai_documenti), testo(T.fai_documenti_testo),
          fila(bottone(T.crea_documenti, 'primary', b => { b.disabled = true; rifaiDocumenti(o, ultima, mio).finally(() => { b.disabled = false; }); }))];
      }
      if (daScrivere(st)) {
        const err = st === 'errore' && ultima.pipedrive.errore ? T.pd_ultimo_errore(testoErrore({ codice: ultima.pipedrive.errore.codice })) : '';
        return [titolo(T.fai_pipedrive), testo(T.fai_pipedrive_testo, err ? ' ' + err : ''),
          fila(bottone(T.pd_aggiorna, 'primary', b => { b.disabled = true; aggiornaPipedrive(o, 'emissione', ultima.revisione, st, mio).finally(() => { b.disabled = false; }); }))];
      }
      // deal vinto con più offerte emesse: lo dice chi vende quale è stata accettata
      if (o.da_scegliere) {
        return [titolo(T.scegli_titolo), testo(T.scegli_testo + ' ', (o.altre_offerte || []).map((x, i) => [i ? ', ' : '', linkOfferta(x)]), '.'),
          fila(bottone(T.scegli_si, 'primary', scegli), apriDeal(false))];
      }
      if (o.stato === 'emessa') {
        const manda = !aperta && !oltre;
        const vale = ultima && ultima.scade_il && !oltre ? T.vale_fino(data(ultima.scade_il)) : '';
        return [
          titolo(manda ? T.fai_manda : oltre ? T.scaduta_titolo(data(ultima.scade_il)) : T.aperta_titolo),
          testo(!manda ? [aperta ? T.aperta_testo(link.aperture, dataOra(link.ultima_apertura)) : T.link_mai_aperto, vale].filter(Boolean).join(' ')
            : !o.pipedrive_previsto ? T.fai_manda_prova : link && !link.esiste ? T.fai_manda_senza_link : T.fai_manda_testo((o.destinatario || {}).nome, modelloEmail(o))),
          testo(T.esito_dal_deal),
          fila(apriDeal(true), bottone(manda ? T.nuova_revisione : T.chiede_modifiche, '', b => rivedi(o, mio, b)), collega(T.controlla_deal, b => controlla(b))),
          el('p', { class: 'altri-esiti' }, T.per_errore + ' ', collega(T.annulla_offerta, () => apriModulo('annullata')))];
      }
      // offerta chiusa: che cosa dice il deal, e quello che può servire ancora
      const dalDeal = !!e && e.origine === 'deal';
      const chi = !e ? null : testo(!dalDeal ? T.esito_attuale(T['stato_' + e.stato] || e.stato, nomeCognome(e.da) || '—', dataOra(e.il))
        : [o.stato === 'accettata' ? T.deal_won_il(data(e.il)) : o.stato === 'rifiutata' ? T.deal_lost_il(data(e.il)) : T.accettata_altra + ' ',
          e.vinta ? [linkOfferta({ id: e.vinta, codice: e.vinta_codice }), '.'] : e.scelta_da ? ' ' + T.scelta_da(nomeCognome(e.scelta_da)) : null]);
      const nota = e && e.nota ? el('p', { class: 'appr-nota', text: '«' + e.nota + '»' }) : null;
      const pd = e && !dalDeal ? notaPipedrive(o, e, mio) : null, ricontrolla = collega(T.controlla_deal, b => controlla(b));
      if (o.stato === 'accettata') {
        const firmata = ultima && ultima.firmata, c = firmata && ultima.firmata_presente;
        return [titolo(T.stato_accettata), chi, nota, pd,
          testo(c ? T.firmata_si : firmata ? T.firmata_a_meta : T.firmata_no),
          fila(c ? bottone(T.firmata_scarica, '', () => scaricaFile(ultima.firmata, nomeFirmata(o, ultima)))
            : firmata ? bottone(T.firmata_carica, 'primary', () => mostraScheda('documenti')) : bottone(T.firmata_carica, 'primary', () => apriModulo('firmata')),
            apriDeal(false), ricontrolla)];
      }
      if (o.stato === 'annullata') {
        return [titolo(T.stato_annullata), chi, nota, pd, dalDeal ? testo(T.scegli_altra_testo) : null,
          fila(dalDeal ? bottone(T.scegli_altra, '', scegli) : bottone(T.annulla_togli, '', b => togliAnnullamento(b)), apriDeal(false), dalDeal ? ricontrolla : null)];
      }
      return [titolo(T['stato_' + o.stato] || o.stato), chi, nota, pd, testo(T.riapri_testo), fila(apriDeal(true), ricontrolla)];
    }

    async function scegli(b) {
      if (o.stato === 'annullata' && !await conferma(T.scegli_altra_titolo, T.scegli_altra_conferma(o.codice, o.esito.vinta_codice), T.scegli_altra, 'primary')) return;
      b.disabled = true;
      try { await rpc('offerta_scelta', { p_id: o.id }); avviso(T.scelta_ok(o.codice)); if (mio === giro) vistaOfferta(o.id); }
      catch (err) { if (mio === giro) { b.disabled = false; avviso(testoErrore(err), true); } }
    }
    async function togliAnnullamento(b) {
      if (!await conferma(T.annulla_togli_titolo, T.annulla_togli_testo, T.annulla_togli, 'primary')) return;
      b.disabled = true;
      await salvaEsito(o, mio, 'emessa', null, err => { b.disabled = false; avviso(testoErrore(err), true); });
    }

    // ---- annullare un'offerta emessa per errore, o caricare la copia firmata di una vinta
    function moduloEsito() {
      const indietro = () => { modulo = null; disegnaPasso(); };
      const firmata = modulo === 'firmata';
      const nota = el('textarea', { rows: 2, maxlength: 1000 });
      const file = el('input', { type: 'file', accept: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png' });
      const msg = el('p', { class: 'msg', role: 'status' });
      const bSalva = el('button', { class: 'btn ' + (firmata ? 'primary' : 'neg'), type: 'button', text: firmata ? T.firmata_carica : T.annulla_offerta });
      const seErrore = err => { bSalva.disabled = false; msg.className = 'msg err'; msg.textContent = testoErrore(err); };
      bSalva.addEventListener('click', async () => {
        const testo = pulito(nota.value) || null, f = file.files[0];
        const manca = firmata ? (f ? controllaFile(f) : T.scegli_file) : testo ? null : T.err_motivo_mancante;
        if (manca) { msg.className = 'msg err'; msg.textContent = manca; (firmata ? file : nota).focus(); return; }
        msg.className = 'msg'; msg.textContent = '';
        bSalva.disabled = true;
        await (firmata ? salvaFirmata(o, mio, f, seErrore) : salvaEsito(o, mio, 'annullata', testo, seErrore));
      });
      return [
        el('h2', { text: firmata ? T.firmata_carica : T.annulla_titolo }),
        firmata ? null : el('p', { text: T.annulla_testo }),
        el('div', { class: 'modulo' }, firmata ? campo(T.copia_firmata_sola, file, T.copia_aiuto, 'largo') : campo(T.esito_motivo, nota, null, 'largo')),
        el('div', { class: 'azioni-modulo' }, bSalva, collega(T.lascia, indietro)), msg];
    }

    // ---- le tre schede
    const linguette = el('div', { class: 'linguette', role: 'tablist' }), boxScheda = el('div');
    let scheda = null;
    function mostraScheda(s) {
      scheda = s;
      segnaSezione(o.id, s === 'contenuto' ? '' : s);
      metti(linguette, SCHEDE.map(x => el('button', { type: 'button', role: 'tab', 'aria-selected': String(x === s), text: T['scheda_' + x],
        onclick: () => { mostraScheda(x); const b = linguette.querySelector('[aria-selected="true"]'); if (b) b.focus(); } })));
      metti(boxScheda, s === 'documenti' ? (ultima ? schedaDocumenti(o, mio) : null)
        : s === 'link' ? schedaLink(o, mio, nuovo => { link = nuovo; disegnaTraccia(); if (!modulo) disegnaPasso(); }) || el('div', { class: 'card' }, el('p', { class: 'vuoto', text: T.link_non_previsto }))
        : [schedaRighe(o), schedaProgettoLettura(o), schedaLettura(o), schedaDeal(o)]);
    }

    const codice = o.codice ? o.codice + (o.revisione > 1 ? ' rev. ' + o.revisione : '') : null;
    metti($('app'),
      el('div', { class: 'sezione-testa' },
        el('div', null,
          el('div', { class: 'intestazione-offerta' }, el('h1', { text: (o.cliente || {}).nome || o.titolo || T.senza_cliente }), etichettaStato(o.stato),
            o.prova ? el('span', { class: 'chip info', text: T.prova }) : null),
          el('p', { class: 'spiega', text: [o.titolo, codice, soldi((o.totali || {}).totale, o.valuta)].filter(Boolean).join(' · ') })),
        el('div', { class: 'strumenti' },
          ultima && ultima.pdf ? scaricaPdf() : bottone(T.anteprima, '', () => apriAnteprima(daSalvata(o))),
          bottone(T.torna_elenco, '', () => vai('#/')),
          io.puo_approvare ? bottone(T.elimina_offerta, 'neg', b => eliminaOfferta(o, b)) : null)),
      boxTraccia, boxPasso, linguette, boxScheda,
      el('p', { class: 'conta-righe', text: T.storia(dataOra(o.creata_il), nomeCognome(o.creata_da) || '—', dataOra(o.aggiornata_il)) }));
    disegnaTraccia();
    disegnaPasso();
    mostraScheda(SCHEDE.includes(sezione) ? sezione : 'contenuto');
    controlla();
    suRitorno = () => controlla(null, true);
  }

  // A mano si annulla soltanto (o si toglie l'annullamento): Won e Lost arrivano dal deal. Poi si scrive la nota nel deal.
  async function salvaEsito(o, mio, esito, nota, seErrore) {
    let r;
    try { r = await rpc('offerta_esito', { p_id: o.id, p_esito: esito, p_nota: nota, p_file: null }); }
    catch (err) { if (mio === giro) seErrore(err); return; }
    const stPd = statoPd(r && r.esito);
    const prog = daScrivere(stPd) ? progresso(T.aggiorno_pipedrive) : null;
    const pd = await scriviPipedrive(o.id, 'esito', null, stPd, prog);
    if (prog) prog.chiudi();
    avviso((esito === 'annullata' ? T.annullata_ok : T.annulla_tolta) + pd.testo, pd.errore);
    if (mio === giro) vistaOfferta(o.id);
  }

  // La copia firmata: il database dice dove va, poi si carica.
  async function salvaFirmata(o, mio, f, seErrore) {
    let r;
    try { r = await rpc('offerta_firmata', { p_id: o.id, p_file: estensione(f) }); }
    catch (err) { if (mio === giro) seErrore(err); return; }
    const prog = progresso(T.carico_file);
    try { await caricaFile(r.carica, f, TIPI[estensione(f)]); prog.chiudi(); avviso(T.file_caricato); }
    catch (err) { prog.chiudi(); avviso(T.firmata_ko(senzaPunto(testoErrore(err))), true); }
    if (mio === giro) vistaOfferta(o.id);
  }

  // Solo la direzione. L'offerta sparisce da Quotes e il link del cliente si spegne; il campo «Proposal Link» del deal si
  // svuota prima, se il link è di questa offerta soltanto. «prima» e «seNo» servono alla bozza, che si salva da sola.
  async function eliminaOfferta(o, bottone, prima, seNo) {
    if (!await conferma(T.canc_titolo, el('div', null,
      el('p', null, el('strong', { text: [o.codice, (o.cliente || {}).nome || o.titolo, soldi((o.totali || {}).totale, o.valuta)].filter(Boolean).join(' · ') })),
      el('p', { text: T.canc_testo }), el('p', { text: o.pipedrive_previsto ? T.canc_deal : T.canc_deal_prova })), T.elimina_offerta)) return;
    bottone.disabled = true;
    let campo = true;   // false: il campo del deal può contenere ancora un link
    try {
      if (prima) await prima();
      if (o.pipedrive_previsto) {
        const [link, stesse] = await Promise.all([rpc('offerta_link', { p_id: o.id }), rpc('offerte_elenco', { filtri: { deal_id: o.deal_id } })]);
        if (link && link.esiste) {
          if ((stesse || []).some(x => x.id !== o.id && x.link)) campo = false;
          else try { await pipedrive({ azione: 'link_spegni', offerta_id: o.id }, 'crm-pipedrive-scrivi'); } catch (e) { campo = false; }
        }
      }
      await rpc('offerta_cancella', { p_id: o.id });
    } catch (e) {
      bottone.disabled = false;
      if (seNo) seNo();
      avviso(testoErrore(e), true);
      return;
    }
    lasciaBozza();
    avviso(campo ? T.canc_ok : T.canc_ok_campo, !campo);
    vai('#/');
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
      segnaSezione(o.id, 'voci');   // chi apre una revisione di solito cambia voci e prezzi
      vistaOfferta(o.id);
    } catch (e) {
      if (mio !== giro) return;
      bottone.disabled = false;
      avviso(testoErrore(e), true);
    }
  }
  // Restituisce true se è tornata la versione emessa; la conferma la chiede la bozza.
  async function ripristina(o, mio) {
    try {
      await rpc('offerta_ripristina', { p_id: o.id, p_modifiche: o.modifiche });
      if (mio !== giro) return true;
      lasciaBozza();
      avviso(T.ripristinata);
      vistaOfferta(o.id);   // riletta: qui serve anche lo stato del deal
      return true;
    } catch (e) {
      if (mio === giro) avviso(testoErrore(e), true);
      return false;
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

  // Il documento per la pagina: nel passo «Controlla ed emetti» e nella finestra dell'anteprima.
  function documentoNodo(c) {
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

    return el('article', { class: 'doc', lang: l },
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
  }

  function apriAnteprima(c) {
    const bChiudi = el('button', { class: 'btn', type: 'button', text: T.chiudi });
    const velo = el('div', { class: 'velo anteprima-velo', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'antTitolo' },
      el('div', { class: 'anteprima-pannello' },
        el('div', { class: 'anteprima-testa' },
          el('div', null, el('h2', { id: 'antTitolo', text: T.anteprima_titolo }), el('p', { class: 'spiega', text: T.anteprima_nota })),
          bChiudi),
        documentoNodo(c)));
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
