// Pagina del cliente per l'offerta (crm_11, PROPOSTA-LINK-OFFERTA.md). Nessun accesso e nessun dato nella pagina:
// il codice dopo il «#» va alla funzione crm-offerta-cliente, che risponde con quello che serve qui.
// Testi in italiano e in inglese, nella lingua dell'offerta.
(function () {
  'use strict';
  const C = window.CONFIG || {};
  const URL_FUNZIONE = C.SUPABASE_URL + '/functions/v1/crm-offerta-cliente';
  const RINNOVA_MS = 4 * 60 * 1000;   // il link al PDF dura 5 minuti: dopo 4 se ne chiede uno nuovo

  const TESTI = {
    it: {
      offerta: 'Offerta', revisione: (n) => 'revisione ' + n, data: 'Data', valida: 'Valida fino al', da: 'Da',
      accettata: 'Offerta accettata. Questa pagina resta disponibile per i tuoi documenti.',
      aggiornata: (n) => 'Questa è la revisione ' + n + ' dell\'offerta: sostituisce le versioni che hai ricevuto prima.',
      scarica: 'Scarica il PDF', pdf_ko: 'Il PDF non è disponibile in questo momento: riprova tra poco o contatta il tuo referente.',
      referente: 'Il tuo referente', domande: 'Per domande scrivi a',
      spenta: 'Questa offerta non è più disponibile.', contatta: 'Per informazioni contatta',
      non_trovata: 'Link non valido. Controlla di aver aperto il link completo dall\'email ricevuta.',
      troppe: 'Troppi tentativi in poco tempo: riprova tra qualche minuto.',
      errore: 'Non è stato possibile aprire l\'offerta. Riprova tra poco.',
      interno: 'Sei collegato al CRM: questa apertura non viene contata e non scrive la nota nel deal. Il cliente vede la stessa pagina, senza questo avviso.',
    },
    en: {
      offerta: 'Quote', revisione: (n) => 'revision ' + n, data: 'Date', valida: 'Valid until', da: 'From',
      accettata: 'Quote accepted. This page remains available for your records.',
      aggiornata: (n) => 'This is revision ' + n + ' of the quote: it replaces the versions you received earlier.',
      scarica: 'Download the PDF', pdf_ko: 'The PDF is not available right now: please try again shortly or contact your account manager.',
      referente: 'Your account manager', domande: 'For any questions, write to',
      spenta: 'This quote is no longer available.', contatta: 'For information, please contact',
      non_trovata: 'Invalid link. Please make sure you opened the full link from the email you received.',
      troppe: 'Too many attempts in a short time: please try again in a few minutes.',
      errore: 'The quote could not be opened. Please try again shortly.',
      interno: 'You are signed in to the CRM: this visit is not counted and adds no note to the deal. The client sees the same page, without this notice.',
    },
  };

  const box = document.getElementById('contenuto');
  let lingua = (navigator.language || '').toLowerCase().startsWith('it') ? 'it' : 'en';
  let T = TESTI[lingua];

  function el(tag, attr, ...figli) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attr || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'text') e.textContent = v; else if (k === 'class') e.className = v; else e.setAttribute(k, v);
    }
    for (const f of figli) if (f) e.append(f);
    return e;
  }
  function giorno(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
  }
  function nomeCompleto(c) { return [c && c.nome, c && c.cognome].filter(Boolean).join(' '); }
  function email(c) {
    const e = c && typeof c.email === 'string' && /^[^\s@<>"]+@[^\s@<>"]+$/.test(c.email) ? c.email : null;
    return e ? el('a', { href: 'mailto:' + e, text: e }) : null;
  }
  function imposta(l) {
    lingua = l === 'it' ? 'it' : 'en'; T = TESTI[lingua];
    document.documentElement.lang = lingua;
  }
  function metti(...figli) { box.replaceChildren(...figli.filter(Boolean)); }   // senza i null (diventerebbero testo)
  function messaggio(testo) { box.replaceChildren(el('p', { class: 'errore', text: testo })); }

  const codice = decodeURIComponent((location.hash || '').replace(/^#/, '')).trim();
  let presoIl = 0, pdf = null;

  // crm_11b: chi lavora nel CRM e apre il link nello stesso browser non conta come cliente. Se qui c'è un accesso al
  // CRM (la stessa chiave che usa Quotes, sullo stesso sito), si carica la libreria di Supabase solo per leggerlo, e
  // rinnovarlo se è scaduto, e lo si manda alla funzione, che lo controlla. Per il cliente non cambia nulla: niente
  // accesso, niente libreria. Se non si riesce entro 4 secondi, l'apertura conta come del cliente.
  const CHIAVE_ACCESSO = 'sb-' + new URL(C.SUPABASE_URL).hostname.split('.')[0] + '-auth-token';
  let accesso = null;
  function libreria() {
    return new Promise((ok, ko) => {
      if (window.supabase) return ok();
      const s = document.createElement('script');
      s.src = '../comune/vendor/supabase-2.117.1.js'; s.onload = ok; s.onerror = ko;
      document.head.append(s);
    });
  }
  async function leggiAccesso() {
    try { if (!localStorage.getItem(CHIAVE_ACCESSO)) return null; } catch (e) { return null; }
    await libreria();
    const sb = window.supabase.createClient(C.SUPABASE_URL, C.PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false, flowType: 'implicit' },
    });
    const { data } = await sb.auth.getSession();
    return data && data.session ? data.session.access_token : null;
  }
  function accessoCrm() {
    if (!accesso) accesso = Promise.race([leggiAccesso().catch(() => null), new Promise((r) => setTimeout(() => r(null), 4000))]);
    return accesso;
  }

  async function chiedi() {
    const t = await accessoCrm();
    const headers = { 'Content-Type': 'application/json', 'apikey': C.PUBLISHABLE_KEY };
    if (t) headers.Authorization = 'Bearer ' + t;
    const r = await fetch(URL_FUNZIONE, {
      method: 'POST', cache: 'no-store', referrerPolicy: 'no-referrer', headers,
      body: JSON.stringify({ codice }),
    });
    if (r.status === 429) return { stato: 'troppe' };
    if (!r.ok) return { stato: 'errore' };
    return r.json();
  }

  function disegna(d) {
    imposta(d.lingua);
    document.title = T.offerta + ' ' + d.codice + ' · ' + marchio(d).nome;
    const titolo = d.titolo ? d.titolo : T.offerta + ' ' + d.codice;
    const righe = el('dl', {},
      el('dt', { text: T.data }), el('dd', { text: giorno(d.data) }),
      d.accettata ? null : el('dt', { text: T.valida }), d.accettata ? null : el('dd', { text: giorno(d.scade_il) }),
      d.societa ? el('dt', { text: T.da }) : null, d.societa ? el('dd', { text: d.societa }) : null);
    const bottone = el('a', { class: 'scarica', href: d.pdf || '#', rel: 'noopener noreferrer', text: T.scarica,
      'aria-disabled': d.pdf ? null : 'true' });
    bottone.addEventListener('click', async (ev) => {
      if (Date.now() - presoIl < RINNOVA_MS && pdf) return;   // link ancora buono: va da solo
      ev.preventDefault();
      const n = await chiedi().catch(() => null);
      if (n && n.stato === 'ok' && n.pdf) { presoIl = Date.now(); pdf = n.pdf; bottone.href = pdf; location.assign(pdf); }
      else if (n && n.stato !== 'ok') mostra(n);
      else box.append(el('p', { class: 'errore', text: T.pdf_ko }));
    });
    const c = d.commerciale || {};
    const contatto = nomeCompleto(c) || email(c) ? el('p', { class: 'contatto' },
      T.referente + ': ', el('strong', { text: nomeCompleto(c) }), c.qualifica ? ', ' + c.qualifica : '',
      email(c) ? el('br') : null, email(c) ? T.domande + ' ' : '', email(c)) : null;
    metti(
      d.interno ? el('p', { class: 'avviso interno', text: T.interno }) : null,
      el('h1', { text: titolo }),
      el('p', { class: 'codice', text: T.offerta + ' ' + d.codice + ' · ' + T.revisione(d.revisione) }),
      d.accettata ? el('p', { class: 'avviso ok', text: T.accettata }) : null,
      !d.accettata && d.aggiornata ? el('p', { class: 'avviso', text: T.aggiornata(d.revisione) }) : null,
      righe, bottone, d.pdf ? null : el('p', { class: 'errore', text: T.pdf_ko }), contatto);
  }

  // Il logo è di chi emette l'offerta: Eventboost, oppure Shocklogic per Eduversal. A link spento la risposta non
  // dice la società: la si riconosce dall'email del referente.
  function marchio(d) {
    const shocklogic = /^eduversal\b/i.test((d && d.societa) || '') || /@shocklogic\.com$/i.test((d && d.commerciale && d.commerciale.email) || '');
    return shocklogic ? { nome: 'Shocklogic', logo: '../quotes/doc/logo-shocklogic.jpg' } : { nome: 'Eventboost', logo: '../quotes/logo-offerta.jpg' };
  }
  function mettiLogo(d) {
    const img = document.querySelector('img.logo'), m = marchio(d);
    img.src = m.logo; img.alt = m.nome;
    document.title = m.nome;
  }

  function mostra(d) {
    mettiLogo(d);
    if (!d || !d.stato) return messaggio(T.errore);
    if (d.stato === 'ok') { presoIl = Date.now(); pdf = d.pdf || null; return disegna(d); }
    if (d.stato === 'non_disponibile') {
      imposta(d.lingua);
      const c = d.commerciale || {};
      return metti(el('h1', { text: T.spenta }),
        nomeCompleto(c) || email(c) ? el('p', { class: 'contatto' }, T.contatta + ' ', el('strong', { text: nomeCompleto(c) }),
          email(c) ? ' — ' : '', email(c)) : null);
    }
    if (d.stato === 'troppe') return messaggio(T.troppe);
    if (d.stato === 'non_trovato') return messaggio(T.non_trovata);
    return messaggio(T.errore);
  }

  if (!/^[A-Za-z0-9_-]{43}$/.test(codice)) { mostra({ stato: 'non_trovato' }); return; }
  chiedi().then(mostra, () => mostra({ stato: 'errore' }));
})();
