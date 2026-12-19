// CRM Eventboost — Aziende: revisione dei dati trovati da Claude (PROPOSTA-ARRICCHIMENTO-AZIENDE.md).
// Solo per la direzione: il database (crm.aziende_elenco, crm.azienda_decidi) e la funzione crm-azienda («applica»)
// controllano chi chiama; la pagina non vede tabelle né il token di Pipedrive.
// I dati vengono anche dal web: si scrivono solo con textContent, e i link alle fonti solo se http(s).
(function () {
  const A = window.ACCESSO;
  const sb = A.sb;
  const C = window.CONFIG;
  const $ = id => document.getElementById(id);
  const CAMPI = ['ragione_sociale', 'indirizzo', 'partita_iva', 'sito', 'telefono'];
  const SCHEDE = ['da_rivedere', 'applicata', 'scartata', 'errore', 'esclusa'];
  const PAGINA = 40;
  let T = window.TESTI.it, lingua = 'it', io = null;
  let stato = 'da_rivedere', dati = null, filtro = '', mostrate = PAGINA, giro = 0;

  // ------------------------------------------------------------------ utilità
  const PROPRIETA = new Set(['value', 'checked', 'disabled', 'hidden']);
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

  let tAvviso = null;
  function avviso(testo, err) {
    const a = $('avviso');
    a.textContent = testo;
    a.className = 'avviso' + (err ? ' err' : '');
    a.hidden = false;
    clearTimeout(tAvviso);
    tAvviso = setTimeout(() => { a.hidden = true; }, err ? 8000 : 4000);
  }

  function conferma(titolo, testo, si, classe) {
    return new Promise(risolvi => {
      const chiudi = esito => { document.removeEventListener('keydown', tasto); velo.remove(); risolvi(esito); };
      const tasto = e => { if (e.key === 'Escape') chiudi(false); };
      const bSi = el('button', { class: 'btn ' + (classe || 'primary'), type: 'button', text: si, onclick: () => chiudi(true) });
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

  class Errore extends Error { constructor(codice) { super(codice); this.codice = codice; } }
  const testoErrore = e => T['err_' + String((e && e.codice) || '')] || T.err_generico;

  async function rpc(nome, args) {
    let r;
    try { r = await sb.schema('crm').rpc(nome, args || {}); } catch (e) { throw new Errore('rete'); }
    if (r.error) {
      const m = String(r.error.message || ''), c = String(r.error.code || '');
      if (m === 'accesso_negato' || c === '42501' || /^PGRST30/.test(c)) { A.ricontrolla(); throw new Errore('accesso_negato'); }
      if (!c && (/fetch|network|load failed/i.test(m) || !m)) throw new Errore('rete');
      throw new Errore(m || 'errore');
    }
    return r.data;
  }

  async function funzione(body) {
    let r;
    try { r = await sb.functions.invoke('crm-azienda', { body }); } catch (e) { throw new Errore('rete'); }
    if (r.error) {
      let codice = 'rete', stato = 0;
      const ctx = r.error.context;
      if (ctx && typeof ctx.json === 'function') {
        stato = ctx.status || 0;
        try { const j = await ctx.json(); codice = (j && typeof j.errore === 'string') ? j.errore : 'errore'; } catch (e) { codice = 'errore'; }
      }
      if (stato === 401 || stato === 403 || codice === 'accesso_negato') { if (await A.sessioneViva()) A.ricontrolla(); }
      throw new Errore(codice);
    }
    return r.data;
  }

  const loc = () => (lingua === 'it' ? 'it-IT' : 'en-GB');
  const quando = iso => { try { return new Date(iso).toLocaleString(loc(), { dateStyle: 'short', timeStyle: 'short' }); } catch (e) { return ''; } };
  const NOMI_PAESE = (() => { try { return new Intl.DisplayNames(['it'], { type: 'region' }); } catch (e) { return null; } })();
  const nomePaese = c => (c && /^[A-Z]{2}$/.test(c) ? ((NOMI_PAESE && NOMI_PAESE.of(c)) || c) : c);
  // come la scrive la funzione in Pipedrive: «Via Roma 1, 20100 Milano MI, Italia»
  function rigaIndirizzo(i) {
    if (!i) return null;
    const citta = [i.cap, i.citta, i.provincia].filter(Boolean).join(' ');
    return [i.via, citta, nomePaese(i.paese || null)].filter(Boolean).join(', ');
  }
  const linkSicuro = u => (typeof u === 'string' && /^https?:\/\/[^\s]+$/i.test(u) ? u : null);
  function host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return T.fonte; } }
  // per capire se il valore proposto è già quello in Pipedrive
  function norma(campo, v) {
    let s = String(v || '').toLowerCase().trim();
    if (campo === 'sito') s = s.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
    if (campo === 'telefono') s = s.replace(/\D/g, '').replace(/^00/, '');
    return s.replace(/[^a-z0-9]/g, '');
  }
  const nomeAzienda = a => (a.attuale && a.attuale.nome) || ('#' + a.org_id);

  // ------------------------------------------------------------------ avvio
  let avviata = false;
  window.avviaApp = function (p) {
    io = p;
    lingua = A.lingua();
    T = window.TESTI[lingua];
    document.documentElement.lang = lingua;
    document.title = T.titolo_pagina;
    $('appTitolo').textContent = T.app_titolo;
    $('chiSono').textContent = [p.utente && p.utente.nome, p.utente && p.utente.cognome].filter(Boolean).join(' ');
    $('lingua').textContent = lingua === 'it' ? 'EN' : 'IT';
    $('lingua').title = T.cambia_lingua;
    $('esci').textContent = T.esci;
    $('testata').hidden = false;
    $('app').hidden = false;
    if (!avviata) {
      avviata = true;
      $('esci').addEventListener('click', () => A.esci());
      $('lingua').addEventListener('click', () => { A.impostaLingua(lingua === 'it' ? 'en' : 'it'); window.avviaApp(io); });
    }
    if (!p.puo_approvare) {
      $('app').replaceChildren(el('div', { class: 'card' }, el('p', { class: 'vuoto', text: T.solo_direzione })));
      return;
    }
    carica();
  };

  async function carica() {
    const mio = ++giro;
    $('app').replaceChildren(el('p', { class: 'vuoto', text: '…' }));
    try {
      // tutte le schede insieme (pochi dati in più): la ricerca per nome guarda in tutte, le schede filtrano qui
      const d = await rpc('aziende_elenco', { p_stato: null });
      if (mio !== giro) return;
      dati = d;
      mostrate = PAGINA;
      disegna();
    } catch (e) {
      if (mio !== giro) return;
      $('app').replaceChildren(el('div', { class: 'card' }, el('p', { class: 'vuoto', text: testoErrore(e) }),
        el('button', { class: 'btn', type: 'button', text: '↻', onclick: carica })));
    }
  }

  // ------------------------------------------------------------------ elenco
  function disegna() {
    const tot = dati.totali || {};
    const attesa = (tot.in_coda || 0) + (tot.in_corso || 0);
    const schede = el('div', { class: 'filtri' }, SCHEDE.map(s => el('button', {
      class: 'btn piccolo' + (s === stato ? ' primary' : ''), type: 'button', 'aria-pressed': s === stato ? 'true' : 'false',
      text: T.stati[s] + ' · ' + (tot[s] || 0),
      onclick: () => { if (s !== stato) { stato = s; filtro = ''; carica(); } } })),
      el('button', { class: 'btn piccolo', type: 'button', title: '↻', text: '↻', onclick: carica }));
    const cerca = el('input', { type: 'search', class: 'filtro-testo', placeholder: T.cerca, 'aria-label': T.cerca, value: filtro,
      oninput: e => { filtro = e.target.value; mostrate = PAGINA; disegnaSchede(); } });
    const info = el('p', { class: 'spiega' }, T.costo(Number(dati.costo_usd || 0).toFixed(2)),
      attesa ? ' · ' + T.stati.in_coda + ': ' + attesa : '');
    $('app').replaceChildren(
      el('div', { class: 'sezione-testa' }, el('div', {}, el('h1', { text: T.app_titolo }), el('p', { class: 'spiega', text: T.intro }), info)),
      schede, el('div', { class: 'filtri' }, cerca), el('div', { id: 'schede' }));
    disegnaSchede();
  }

  function disegnaSchede() {
    const f = filtro.trim().toLowerCase();
    // senza testo: le aziende della scheda aperta; con un testo: quelle di tutte le schede (Franco, 19/12)
    const tutte = (dati.aziende || []).filter(a => SCHEDE.includes(a.stato) && (f ? (nomeAzienda(a).toLowerCase().includes(f)
      || String(a.org_id) === f || ((a.proposta && a.proposta.ragione_sociale && a.proposta.ragione_sociale.valore) || '').toLowerCase().includes(f))
      : a.stato === stato));
    const box = $('schede');
    if (!tutte.length) { box.replaceChildren(el('p', { class: 'vuoto', text: f ? T.nessuna_ricerca : T.nessuna })); return; }
    box.replaceChildren(...tutte.slice(0, mostrate).map(scheda));
    if (tutte.length > mostrate) {
      box.append(el('button', { class: 'btn', type: 'button', text: T.mostra_altre(Math.min(PAGINA, tutte.length - mostrate)),
        onclick: () => { mostrate += PAGINA; disegnaSchede(); } }));
    }
  }

  // ------------------------------------------------------------------ una azienda
  function scheda(a) {
    const p = a.proposta || {};
    const at = a.attuale || {};
    const pd = 'https://' + C.PIPEDRIVE_ACCOUNT + '.pipedrive.com/organization/' + a.org_id;
    const testa = el('div', { class: 'az-testa' },
      el('div', {}, el('h2', { text: nomeAzienda(a) }),
        el('span', { class: 'sotto' }, '#' + a.org_id,
          p.certezza ? el('span', { class: 'stato ' + (p.certezza === 'alta' ? 'approvata' : p.certezza === 'media' ? 'richiesta' : 'rifiutata'),
            text: T.certezza[p.certezza] }) : null,
          a.costo_usd ? el('span', { text: '$ ' + Number(a.costo_usd).toFixed(2) }) : null,
          filtro.trim() ? el('span', { class: 'stato', text: T.stati[a.stato] || a.stato }) : null)),
      el('a', { href: pd, target: '_blank', rel: 'noopener noreferrer', text: T.apri_pd }));
    const card = el('section', { class: 'card az', 'data-org': a.org_id }, testa);

    if (a.stato === 'esclusa' || (a.stato === 'errore' && !a.proposta)) {
      const m = a.errore && a.errore.motivo;
      card.append(el('p', { class: 'vuoto', text: (T.motivi[m] || m || '') }));
      if (a.stato === 'errore') card.append(azioni(a, card, null));
      return card;
    }
    if (p.stessa_azienda === false) card.append(el('p', { class: 'az-allarme', text: T.altra_azienda }));
    if (p.nota) card.append(el('p', { class: 'az-nota', text: p.nota }));

    const spunte = {};
    const righe = CAMPI.map(c => {
      const prop = p[c];
      const valore = c === 'indirizzo' ? rigaIndirizzo(prop) : (prop && prop.valore);
      const ora = c === 'ragione_sociale' ? at.nome : at[c];
      const fonte = linkSicuro(prop && prop.fonte);
      const uguale = valore && ora && norma(c, valore) === norma(c, ora);
      const sovrascrive = valore && ora && !uguale;
      let segno = null;
      if (valore && !uguale) {
        // spunta già messa sui campi vuoti in Pipedrive; mai sulla ragione sociale; la partita IVA solo se VIES la conferma
        // valida (decisione di Franco del 19/12)
        const predefinito = !ora && c !== 'ragione_sociale' && (c !== 'partita_iva' || (prop && prop.verifica === 'verificata_vies'))
          && p.stessa_azienda !== false && p.certezza !== 'bassa';
        spunte[c] = el('input', { type: 'checkbox', checked: predefinito, disabled: a.in_corso,
          'aria-label': T.col_scrivi + ' ' + T.campi[c] });
        segno = spunte[c];
      }
      const note = [];
      if (uguale) note.push(el('span', { class: 'sotto', text: T.uguale }));
      if (sovrascrive && c !== 'ragione_sociale') note.push(el('span', { class: 'sotto avviso-arancio', text: T.sovrascrive }));
      if (c === 'ragione_sociale' && valore && !uguale) note.push(el('span', { class: 'sotto avviso-arancio', text: T.nome_avviso }));
      if (c === 'partita_iva' && prop) {
        if (prop.verifica) note.push(el('span', { class: 'stato ' + (prop.verifica === 'verificata_vies' ? 'approvata'
          : prop.verifica === 'non_valida_vies' ? 'rifiutata' : 'annullata'), text: T.vies[prop.verifica] || prop.verifica }));
        if (prop.vies && prop.vies.nome) note.push(el('span', { class: 'sotto', text: T.vies_nome(prop.vies.nome) }));
      }
      return el('tr', { class: sovrascrive || (c === 'ragione_sociale' && valore && !uguale) ? 'arancio' : '' },
        el('th', { scope: 'row', text: T.campi[c] }),
        el('td', { text: ora || T.vuoto }),
        el('td', {}, el('span', { text: valore || T.vuoto }), note),
        el('td', {}, fonte ? el('a', { href: fonte, target: '_blank', rel: 'noopener noreferrer nofollow', text: host(fonte) }) : T.vuoto),
        el('td', { class: 'centro' }, segno));
    });
    card.append(el('div', { class: 'tabella-box' }, el('table', { class: 'az-tab' },
      el('thead', {}, el('tr', {}, [T.col_campo, T.col_ora, T.col_proposta, T.col_fonte, T.col_scrivi].map(t => el('th', { scope: 'col', text: t })))),
      el('tbody', {}, righe))));

    // già scritto in Pipedrive: cosa e quando
    for (const s of (a.scelti || []).filter(x => x && !x.errore && Array.isArray(x.campi))) {
      const nota = s.nota ? ' ' + (s.nota.errore ? T.storia_nota_ko : T.storia_nota_ok) : '';
      card.append(el('p', { class: 'az-fatto', text: T.applicati(s.campi.map(c => T.campi[c] || c).join(', '), quando(s.il)) + nota }));
    }
    card.append(azioni(a, card, spunte));
    return card;
  }

  function azioni(a, card, spunte) {
    const box = el('div', { class: 'azioni-modulo' });
    if (a.in_corso) { box.append(el('span', { class: 'sotto', text: T.occupata })); return box; }
    const esito = el('p', { class: 'az-esito', role: 'status' });
    const blocca = si => box.querySelectorAll('button').forEach(b => { b.disabled = si; });
    if (spunte && Object.keys(spunte).length && (a.stato === 'da_rivedere' || a.stato === 'applicata')) {
      // la nota della ricerca in Pipedrive: spunta già messa (decisione di Franco del 19/12)
      const conNota = el('input', { type: 'checkbox', checked: true });
      box.append(el('label', { class: 'az-spunta-nota' }, conNota, el('span', { text: T.nota_casella })));
      box.append(el('button', { class: 'btn primary', type: 'button', text: T.applica, onclick: async () => {
        const campi = CAMPI.filter(c => spunte[c] && spunte[c].checked);
        if (!campi.length) { avviso(T.nessun_campo, true); return; }
        const at = a.attuale || {};
        const sovr = campi.filter(c => (c === 'ragione_sociale' ? at.nome : at[c])).map(c => T.campi[c]).join(', ');
        const nota = conNota.checked;
        if (!await conferma(T.conf_titolo, T.conf_testo(nomeAzienda(a), campi.map(c => T.campi[c]).join(', '), sovr)
          + (nota ? T.conf_nota : ''), T.conf_si)) return;
        blocca(true);
        try {
          const r = await funzione({ azione: 'applica', org_id: a.org_id, campi, nota });
          const nomi = (r.campi || campi).map(c => T.campi[c] || c).join(', ');
          const notaOk = r.nota && !r.nota.errore;
          card.replaceChildren(card.firstChild, el('p', { class: 'az-fatto', text: T.fatto(nomi) + (notaOk ? ' ' + T.nota_ok : '') }));
          if (r.diversi && r.diversi.length) card.append(el('p', { class: 'az-allarme', text: T.diversi(r.diversi.map(c => T.campi[c] || c).join(', ')) }));
          if (r.nota && r.nota.errore) card.append(el('p', { class: 'az-allarme', text: T.nota_ko }));
          conta(a.stato, 'applicata');
          togli(a);
          avviso(T.fatto(nomi));
        } catch (e) {
          esito.textContent = testoErrore(e);
          esito.className = 'az-esito err';
          blocca(false);
        }
      } }));
    }
    if (a.stato === 'da_rivedere' || a.stato === 'errore') {
      box.append(el('button', { class: 'btn neg', type: 'button', text: T.scarta, onclick: async () => {
        if (!await conferma(T.scarta_titolo, T.scarta_testo(nomeAzienda(a)), T.scarta, 'neg')) return;
        blocca(true);
        try {
          await rpc('azienda_decidi', { p_org: a.org_id, p_azione: 'scarta' });
          conta(a.stato, 'scartata');
          togli(a);
          card.remove();
          avviso(T.scartata_ok);
        } catch (e) { esito.textContent = testoErrore(e); esito.className = 'az-esito err'; blocca(false); }
      } }));
    }
    if (a.stato === 'scartata' && a.proposta) {
      box.append(el('button', { class: 'btn', type: 'button', text: T.riapri, onclick: async () => {
        blocca(true);
        try {
          await rpc('azienda_decidi', { p_org: a.org_id, p_azione: 'riapri' });
          conta('scartata', 'da_rivedere');
          togli(a);
          card.remove();
          avviso(T.riaperta_ok);
        } catch (e) { esito.textContent = testoErrore(e); esito.className = 'az-esito err'; blocca(false); }
      } }));
    }
    box.append(esito);
    return box;
  }

  // l'azienda decisa esce dall'elenco caricato (una nuova ricerca per nome non la ridisegna con dati vecchi)
  function togli(a) { dati.aziende = (dati.aziende || []).filter(x => x !== a); }

  // i numeri delle schede seguono le decisioni senza ricaricare
  function conta(da, a) {
    const t = dati.totali || (dati.totali = {});
    if (da === a) return;
    t[da] = Math.max(0, (t[da] || 0) - 1);
    t[a] = (t[a] || 0) + 1;
    document.querySelectorAll('.filtri button[aria-pressed]').forEach((b, i) => { b.textContent = T.stati[SCHEDE[i]] + ' · ' + (t[SCHEDE[i]] || 0); });
  }
})();
