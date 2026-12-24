// CRM Eventboost — Offerte, fase B: il PDF e il Word di una revisione emessa.
// Si costruiscono dalla copia salvata all'emissione (crm.revisioni.contenuto), mai dai dati della pagina:
// i numeri sono quelli del CRM e il documento di una revisione resta lo stesso anche se poi il listino cambia.
// Impaginazione del modello (modello-offerta/prototipo/gen/genera.js): copertina, 01 progetto, 02 investimento,
// 03 termini e condizioni su una sola pagina a due colonne, 04 accettazione.
// Dal 18/12/2026 versione leggera per la stampa (richiesta di Franco): niente foto in copertina, niente fondi scuri;
// la banda dell'investimento e l'intestazione della tabella hanno un fondo chiaro.
// Librerie e caratteri si caricano solo quando servono, dalla pagina stessa (nessuna risorsa da internet):
// lib/pdfmake.min.js (0.3.16, MIT), lib/docx.iife.js (9.16.2, MIT), doc/ (caratteri Inter, logo, OFL).
// Testi dei documenti in testi.js (TESTI_DOC), nella lingua dell'offerta.
(function () {
  'use strict';

  const C = { or: 'FF5C02', ink: '1B1F2A', grey: '5E6674', lgrey: '8A92A0', soft: 'E7ECF1', panel: 'F3F5F8',
    green: '1C9770', greenBg: 'E3F4EE', body: '3A4050' };
  const H = k => '#' + C[k];                       // colori per pdfmake
  // Il marchio nei documenti e nell'anteprima. Si vende come Eventboost, tranne Eduversal che vende come Shocklogic
  // (Franco, 24/12/2026): cambiano logo (stesse proporzioni, 1200×444), sito, date all'inglese di Londra e la nota
  // sulle imposte in dollari (IVA, non «sales tax»). La grafica resta la stessa.
  const EVENTBOOST = { nome: 'Eventboost', logo: 'logo.jpg', sito: 'eventboost.com', creatore: 'Eventboost CRM', dataEn: 'en-US', ivaUsd: 'ivaNotaUsd' };
  const MARCHI = { EDU: { nome: 'Shocklogic', logo: 'logo-shocklogic.jpg', sito: 'shocklogic.com', creatore: 'Shocklogic', dataEn: 'en-GB', ivaUsd: 'ivaNotaUsdUk' } };
  const marchio = societa => MARCHI[societa] || EVENTBOOST;
  const TC_PT = { it: 6.9, en: 7.5 };              // corpo delle T&C, come nel modello (verificato in Chrome e in Word)
  const TC_LH = 1.34;
  const MM = 72 / 25.4;
  // pdfmake moltiplica l'interlinea naturale del carattere (per Inter 1,21 volte il corpo), il CSS il corpo
  const lh = css => css / 1.21;

  // ------------------------------------------------------------------ caricamento, una volta sola

  const attesi = {};
  function libreria(src, nome) {
    if (window[nome]) return Promise.resolve(window[nome]);
    if (!attesi[src]) {
      attesi[src] = new Promise((ok, ko) => {
        const s = document.createElement('script');
        s.src = src;
        s.async = true;
        s.onload = () => (window[nome] ? ok(window[nome]) : ko(new Error('libreria_non_caricata')));
        s.onerror = () => { s.remove(); ko(new Error('libreria_non_caricata')); };
        document.head.append(s);
      }).catch(e => { delete attesi[src]; throw e; });
    }
    return attesi[src];
  }
  function file(nome) {
    if (!attesi[nome]) {
      attesi[nome] = fetch('doc/' + nome, { cache: 'force-cache' })
        .then(r => { if (!r.ok) throw new Error('file_non_caricato'); return r.arrayBuffer(); })
        .then(b => new Uint8Array(b))
        .catch(e => { delete attesi[nome]; throw e; });
    }
    return attesi[nome];
  }
  const base64 = u8 => new Promise((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1]);
    r.onerror = () => ko(new Error('file_non_caricato'));
    r.readAsDataURL(new Blob([u8]));
  });
  const CARATTERI = ['Inter-regular.ttf', 'Inter-bold.ttf', 'Inter-italic.ttf', 'Inter-boldItalic.ttf', 'InterMedium-regular.ttf'];

  let pdfPronto = null;
  function pdfmake() {
    if (!pdfPronto) {
      pdfPronto = (async () => {
        const pm = await libreria('lib/pdfmake.min.js', 'pdfMake');
        const dati = await Promise.all(CARATTERI.map(n => file(n).then(base64)));
        const vfs = {};
        CARATTERI.forEach((n, i) => { vfs[n] = dati[i]; });
        pm.addVirtualFileSystem(vfs);
        pm.setFonts({
          Inter: { normal: 'Inter-regular.ttf', bold: 'Inter-bold.ttf', italics: 'Inter-italic.ttf', bolditalics: 'Inter-boldItalic.ttf' },
          Medium: { normal: 'InterMedium-regular.ttf', bold: 'Inter-bold.ttf', italics: 'InterMedium-regular.ttf', bolditalics: 'Inter-bold.ttf' },
        });
        pm.setUrlAccessPolicy(() => false);   // niente da internet: immagini e caratteri sono già qui
        return pm;
      })().catch(e => { pdfPronto = null; throw e; });
    }
    return pdfPronto;
  }

  // ------------------------------------------------------------------ dati del documento

  const num = v => (v === null || v === undefined || v === '' ? null : Number(v));
  function soldi(n, valuta, l) {
    const s = new Intl.NumberFormat(l === 'it' ? 'it-IT' : 'en-US',
      { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' }).format(Number(n));
    return l === 'it' ? `${s} ${valuta === 'EUR' ? '€' : valuta}` : ({ EUR: '€', USD: '$', GBP: '£' }[valuta] || valuta + ' ') + s;
  }
  function giorno(iso, l, en) {
    const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return '';
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString(l === 'it' ? 'it-IT' : en || 'en-US',
      { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  }
  // descrizioni del listino a blocchi, come nel modello: titoletti in maiuscolo, elenchi («- » o «1 »), testo
  function blocchi(t) {
    return String(t || '').split('\n').map(x => x.trim()).filter(Boolean).map(x => {
      if (/^[-•]\s*/.test(x)) return { k: 'li', t: x.replace(/^[-•]\s*/, '') };
      if (/^\d+\s+\S/.test(x) && !/^\d+\s+(ore|hrs?)\b/i.test(x)) return { k: 'li', t: x.replace(/^\d+\s+/, '') };
      if (x.length > 3 && x === x.toUpperCase() && /[A-Z]/.test(x)) return { k: 'h', t: x };
      return { k: 'p', t: x };
    });
  }
  // la partita IVA come la scrive il commerciale: si aggiunge l'etichetta solo se non c'è già
  const ETICHETTA_IVA = /^\s*(p\.?\s*iva|partita|iva|vat|tva|mwst|ust|uid|che[-\s]|ein|tax|c\.?\s*f\.?|codice)/i;
  const lettera = i => String.fromCharCode(97 + (i % 26)) + ')';

  function prepara(d) {
    if (!d || !d.offerta || !Array.isArray(d.voci) || !d.termini || !d.codice) throw new Error('documento_non_valido');
    const o = d.offerta, l = o.lingua === 'en' ? 'en' : 'it', D = window.TESTI_DOC[l];
    const val = o.valuta, c = o.cliente || {}, dest = o.destinatario || {}, comm = d.commerciale || {}, soc = d.societa || {};
    const nf = v => new Intl.NumberFormat(l === 'it' ? 'it-IT' : 'en-US', { maximumFractionDigits: 2 }).format(Number(v));
    const voci = d.voci.map(v => ({ nome: v.nome || v.codice, desc: v.descrizione || '', unita: v.unita || '', nota: v.nota || '',
      q: Number(v.quantita), sconto: Number(v.sconto) || 0, prezzo: num(v.prezzo), netto: num(v.netto), facoltativa: v.facoltativa === true }));
    const indirizzo = [c.indirizzo, c.paese && !(c.indirizzo || '').toLowerCase().includes(String(c.paese).toLowerCase()) ? c.paese : null]
      .filter(Boolean).join(', ');
    const piva = c.partita_iva ? (ETICHETTA_IVA.test(c.partita_iva) ? c.partita_iva : D.pivaEt + ' ' + c.partita_iva) : '';
    const testi = o.testi || {};
    const punti = (testi.punti || []).map(p => {
      const m = String(p).match(/^([^:\n]{1,60}):\s*([\s\S]+)$/);
      return m ? [m[1].trim(), m[2].trim()] : ['', String(p)];
    });
    const t = d.totali || {};
    const finale = String(o.cliente_finale || '').trim() || D.nonAppl;
    const tc = d.termini || {};
    const M = marchio(soc.id || o.societa_id);
    return {
      l, D, M, val, nf, sd: n => soldi(n, val, l), giorno: iso => giorno(iso, l, M.dataEn),
      codice: d.codice, rev: d.revisione, data: d.data, scade: d.scade_il, prova: o.prova === true || /^PROVA-/.test(d.codice),
      idDoc: `${D.doc} ${d.codice} · rev. ${d.revisione}`,
      titolo: o.titolo || '', socId: soc.id || o.societa_id, socNome: soc.nome || '', riga: soc.riga || soc.nome || '',
      cliente: c.nome || '', indirizzo, piva, clienteFinale: o.cliente_finale || '',
      dest: { nome: dest.nome || '', ruolo: dest.ruolo || '', email: dest.email || '', telefono: dest.telefono || '' },
      comm: { nome: [comm.nome, comm.cognome].filter(Boolean).join(' '), qualifica: comm.qualifica || '', email: comm.email || '' },
      voci, nelTotale: voci.filter(v => !v.facoltativa), opzioni: voci.filter(v => v.facoltativa),
      testi: { paragrafo: testi.paragrafo || '', libero: testi.libero || '', pagamento: testi.pagamento || '', condizioni: testi.condizioni_libere || '' },
      punti, scontoFinale: Number(o.sconto_finale) || 0,
      t: { listino: num(t.listino) || 0, sr: num(t.sconti_righe) || 0, subtotale: num(t.subtotale) || 0, sf: num(t.sconto_finale) || 0,
        totale: num(t.totale) || 0, sconti: num(t.sconti) || 0 },
      iva: val === 'USD' && D.ivaUsd ? D.ivaUsd : D.iva,
      ivaNota: val === 'USD' && D[M.ivaUsd] ? D[M.ivaUsd] : D.ivaNota,
      valutaTxt: (D.valuta || {})[val] || '',
      tc: { intro: tc.intro || [], articoli: tc.articoli || [], appr: tc.approvazione_specifica || null },
      // se il nome finisce già con un punto («Inc.», «S.p.A.») non si aggiunge quello della frase
      riempi: s => String(s).replace(/\{\{CLIENTE_FINALE\}\}(\.?)/g, (_, punto) => finale + (finale.endsWith('.') ? '' : punto)),
      tcPt: TC_PT[l],
      // il nome dei file scaricati: «SA-2027-0001-rev1»
      nomeFile: `${d.codice}-rev${d.revisione}`,
    };
  }
  const opzionePrezzo = (p, v) => (v.prezzo === null ? p.D.suRichiesta : v.sconto >= 100 ? p.D.omaggio
    : p.sd(v.sconto ? v.prezzo * (100 - v.sconto) / 100 : v.prezzo) + ' / ' + v.unita);

  // ================================================================== PDF (pdfmake)

  const PAG = { w: 595.28, h: 841.89, top: 24 * MM, lato: 18 * MM, fondo: 20 * MM };
  const W = PAG.w - 2 * PAG.lato;
  const TCP = { top: 15.5 * MM, lato: 15 * MM, spazio: 7 * MM };   // pagina delle T&C: margini più stretti, come nel modello
  const W_TC = PAG.w - 2 * TCP.lato;
  const COL_TC = (W_TC - TCP.spazio) / 2;
  const Y_COL_TC = TCP.top + 34;                    // sotto il titolo «03 Termini e condizioni»

  const kick = (t, o = {}) => ({ text: String(t).toUpperCase(), bold: true, fontSize: 7, characterSpacing: 0.98, lineHeight: 1,
    color: o.colore || H('or'), alignment: o.al, margin: o.margin || [0, 0, 0, 0] });
  const sottotitolo = t => kick(t, { margin: [0, 6.5 * MM, 0, 2.5 * MM] });
  function titoloSez(n, t, o = {}) {
    return [
      { text: [{ text: n + '   ', fontSize: o.sn || 11, color: H('or'), characterSpacing: 0.44 }, { text: t, fontSize: o.s || 19, characterSpacing: -0.19 }],
        bold: true, lineHeight: 1, pageBreak: o.pb ? 'before' : undefined, margin: [0, 0, 0, (o.pad || 3) * MM] },
      { canvas: [{ type: 'line', x1: 0, y1: 0, x2: o.w || W, y2: 0, lineWidth: 0.75, lineColor: H('soft') }], margin: [0, 0, 0, (o.af || 6) * MM] },
    ];
  }
  // celle a riquadri (biglietti, funzioni, pagamento): fondo chiaro e filo arancione sopra; le colonne dispari fanno da spazio
  const riquadro = (stack, colore) => ({ stack, fillColor: H('panel'), border: [false, true, false, false], borderColor: [null, H(colore || 'or'), null, null] });
  const vuota = () => ({ text: '', border: [false, false, false, false] });
  const layoutRiquadri = (pv, po, pb) => ({
    hLineWidth: i => (i === 0 ? 2 : 0), vLineWidth: () => 0,
    paddingLeft: i => (i % 2 ? 0 : po), paddingRight: i => (i % 2 ? 0 : po), paddingTop: () => pv, paddingBottom: () => pb,
  });

  // una descrizione lunga diventa più righe di tabella dello stesso colore: il salto pagina cade fra un pezzo e l'altro
  const PEZZO = 10;
  function pezzi(bl) {
    const out = [];
    let cur = [];
    bl.forEach(b => {
      cur.push(b);
      if (cur.length >= PEZZO) {
        const coda = [];
        while (cur.length > 1 && cur[cur.length - 1].k === 'h') coda.unshift(cur.pop());   // un titoletto resta col suo elenco
        out.push(cur);
        cur = coda;
      }
    });
    if (cur.length || !out.length) out.push(cur);
    return out;
  }
  // prima/dopo: il blocco che chiude il pezzo precedente e quello che apre il seguente (un elenco che continua non lascia spazi)
  function descPdf(bl, prima, dopo) {
    const out = [];
    let ul = null;
    bl.forEach((b, i) => {
      if (b.k === 'li') {
        if (!ul) {
          const continua = i === 0 && prima && prima.k === 'li';
          ul = { ul: [], type: 'square', markerColor: H('or'), margin: [0, continua ? 0 : 0.6 * MM, 0, 1 * MM] };
          out.push(ul);
        }
        if (i === bl.length - 1 && dopo && dopo.k === 'li') ul.margin[3] = 0;
        ul.ul.push({ text: b.t, fontSize: 8, color: H('grey'), lineHeight: lh(1.45), margin: [0, 0, 0, 0.25 * MM] });
        return;
      }
      ul = null;
      out.push(b.k === 'h'
        ? { text: b.t, bold: true, fontSize: 6.8, characterSpacing: 0.68, lineHeight: 1, margin: [0, 1.8 * MM, 0, 0.5 * MM] }
        : { text: b.t, fontSize: 8, color: H('grey'), lineHeight: lh(1.45), margin: [0, 0, 0, 0.3 * MM] });
    });
    return out;
  }

  // Termini e condizioni: titolo dell'articolo in grassetto all'inizio del primo paragrafo, elenchi a lettere.
  // Un nodo per paragrafo e per punto, così le due colonne si possono dividere fra un nodo e l'altro.
  function nodiTc(p, pt) {
    const st = { fontSize: pt, lineHeight: lh(TC_LH), color: H('body') };
    const AF = 0.9 * MM, AFL = 0.4 * MM;
    const nodi = [];
    p.tc.intro.forEach(t => nodi.push(Object.assign({ text: p.riempi(t), margin: [0, 0, 0, AF] }, st)));
    p.tc.articoli.forEach(a => {
      const testa = `${a.n}. ${a.titolo}`;
      (a.blocchi || []).forEach((b, i) => {
        if (b.p !== undefined && b.p !== null) {
          const pezzi = i === 0 ? [{ text: testa + '. ', bold: true, color: H('ink') }, p.riempi(b.p)] : [p.riempi(b.p)];
          nodi.push(Object.assign({ text: pezzi, margin: [0, 0, 0, AF] }, st));
          return;
        }
        if (i === 0) nodi.push(Object.assign({}, st, { text: testa, bold: true, color: H('ink'), margin: [0, 0, 0, AFL] }));
        const el = b.elenco || [];
        el.forEach((e, j) => nodi.push({
          columns: [
            { width: 3.4 * MM, text: lettera(j), bold: true, color: H('or'), fontSize: pt, lineHeight: lh(TC_LH) },
            Object.assign({ width: '*', text: p.riempi(e) }, st),
          ],
          columnGap: 0, margin: [0, 0, 0, j === el.length - 1 ? AF : AFL],
        }));
      });
    });
    return nodi;
  }

  // Le colonne di pdfmake non scorrono da una all'altra: si misura ogni nodo su una pagina altissima, larga una
  // colonna, e si divide dove le due colonne vengono più pari. Se non stanno nella pagina, il corpo scende di poco.
  async function impaginaTc(pm, p) {
    // pdfmake ferma anche i blocchi a posizione fissa al margine basso del documento (20 mm), non a quello del modello (15 mm)
    const disponibile = PAG.h - PAG.fondo - Y_COL_TC - 1;
    for (let pt = p.tcPt; pt >= p.tcPt - 0.8; pt = Math.round((pt - 0.1) * 10) / 10) {
      const nodi = nodiTc(p, pt).map((n, i) => Object.assign(n, { id: 'tc' + i }));
      nodi.push({ text: '.', fontSize: 1, id: 'tcfine' });
      const alto = {};
      await pm.createPdf({
        pageSize: { width: COL_TC, height: 14000 }, pageMargins: [0, 0, 0, 0], defaultStyle: { font: 'Inter' }, content: nodi,
        pageBreakBefore: n => { if (n.id && n.startPosition) alto[n.id] = n.startPosition.top; return false; },
      }).getBuffer();
      const tops = nodi.map(n => alto[n.id]);
      if (tops.some(x => typeof x !== 'number')) throw new Error('tc_non_misurabili');
      const tot = tops[tops.length - 1];
      let k = tops.findIndex(y => y >= tot / 2);
      if (k < 1) k = 1;
      if (k > 1 && Math.max(tops[k - 1], tot - tops[k - 1]) <= Math.max(tops[k], tot - tops[k])) k -= 1;
      const altezza = Math.max(tops[k], tot - tops[k]);
      if (window.DOCUMENTI_TRACCIA) window.DOCUMENTI_TRACCIA({ pt, tot, sx: tops[k], dx: tot - tops[k], disponibile });
      if (altezza <= disponibile) {
        return { pt, k };
      }
    }
    throw new Error('tc_troppo_lunghe');
  }

  function definizionePdf(p, img, tc, giro) {
    const D = p.D;
    const nodi = nodiTc(p, tc.pt);   // nodi nuovi a ogni giro: pdfmake li modifica
    // ---- copertina
    const cw = (W - 8 * MM) / 3, gap = 4 * MM;
    const riga = (t, o = {}) => ({ text: t, fontSize: 8.5, lineHeight: lh(1.6), color: H(o.ink ? 'ink' : 'grey'),
      font: o.ink ? 'Medium' : undefined, margin: [0, o.sopra ? 1.6 * MM : 0, 0, 0] });
    const biglietto = (titolo, principale, righe) => riquadro([kick(titolo),
      { text: principale || ' ', bold: true, fontSize: 10.5, lineHeight: lh(1.3), margin: [0, 1.6 * MM, 0, 1.2 * MM] }, ...righe]);
    const persona = [p.dest.nome, p.dest.ruolo].filter(Boolean).join(' · ');
    const contatti = [p.dest.email, p.dest.telefono].filter(Boolean);
    const bCliente = biglietto(D.cli, p.cliente, [
      p.indirizzo ? riga(p.indirizzo) : null, p.piva ? riga(p.piva) : null,
      p.clienteFinale ? riga(`${D.finale}: ${p.clienteFinale}`) : null,
      persona ? riga(persona, { ink: true, sopra: true }) : null,
      ...contatti.map((x, i) => riga(x, { sopra: !persona && i === 0 })),
    ].filter(Boolean));
    const bRef = biglietto(D.ref, p.comm.nome, [p.comm.qualifica ? riga(p.comm.qualifica) : null, riga(p.socNome),
      p.comm.email ? riga(p.comm.email, { ink: true, sopra: true }) : null, riga(p.M.sito)].filter(Boolean));
    const bOff = biglietto(D.offerta, `${D.n} ${p.codice}`, [riga(`${D.rev} ${p.rev}`), riga(`${D.data}: ${p.giorno(p.data)}`),
      riga(`${D.valida} ${p.giorno(p.scade)}`, { ink: true, sopra: true }), riga(p.valutaTxt)]);
    const destraBanda = [
      p.t.sconti > 0 ? { text: [D.list + '  ', { text: p.sd(p.t.listino), color: H('ink'), font: 'Medium' }] } : null,
      p.t.sconti > 0 ? { text: [D.sc + '  ', { text: '−' + p.sd(p.t.sconti), color: H('ink'), font: 'Medium' }] } : null,
      { text: [D.vf + '  ', { text: p.giorno(p.scade), color: H('ink'), font: 'Medium' }] },
    ].filter(Boolean).map(x => Object.assign(x, { fontSize: 9, color: H('grey'), alignment: 'right', lineHeight: lh(1.8) }));
    const copertina = [
      { columns: [
        { width: 15 * MM * 1200 / 444, image: img.logo, height: 15 * MM },
        { width: '*', stack: [kick(D.off, { al: 'right' }),
          { text: `${D.n} ${p.codice} · rev. ${p.rev}`, font: 'Medium', fontSize: 9, color: H('grey'), alignment: 'right', margin: [0, 1 * MM, 0, 0] }],
          margin: [0, 13, 0, 0] },
      ], margin: [0, -(PAG.top - 14 * MM), 0, 7 * MM] },
      kick(`${D.per} ${p.cliente}`, { margin: [0, 30 * MM, 0, 0] }),
      { text: p.titolo, bold: true, fontSize: 28, lineHeight: lh(1.12), characterSpacing: -0.56, margin: [0, 2 * MM, 0, 2.5 * MM] },
      { table: { widths: [cw - 9 * MM, gap, cw - 9 * MM, gap, cw - 9 * MM], body: [[bCliente, vuota(), bRef, vuota(), bOff]], dontBreakRows: true },
        layout: layoutRiquadri(4 * MM, 4.5 * MM, 4.5 * MM), margin: [0, 6.5 * MM, 0, 0] },
      { table: { widths: ['*', 'auto'], dontBreakRows: true, body: [[
        { stack: [kick(D.inv),
          { text: p.sd(p.t.totale), bold: true, fontSize: 27, color: H('or'), characterSpacing: -0.27, lineHeight: lh(1.15), margin: [0, 1 * MM, 0, 0] },
          { text: p.iva, fontSize: 8, color: H('grey') }], fillColor: H('panel'), verticalAlignment: 'middle' },
        { stack: destraBanda, fillColor: H('panel'), verticalAlignment: 'middle' },
      ]] }, layout: { hLineWidth: i => (i === 0 ? 2 : 0), hLineColor: () => H('or'), vLineWidth: () => 0,
        paddingLeft: i => (i ? 4 * MM : 8 * MM), paddingRight: i => (i ? 8 * MM : 4 * MM),
        paddingTop: () => 7 * MM, paddingBottom: () => 7 * MM }, margin: [0, 8 * MM, 0, 0] },
    ];

    // ---- 01 il progetto (se c'è qualcosa da dire)
    const s01 = [];
    if (p.testi.paragrafo || p.punti.length || p.testi.libero) {
      s01.push(...titoloSez('01', D.s01, { pb: true }));
      if (p.testi.paragrafo) s01.push({ text: p.testi.paragrafo, fontSize: 11, lineHeight: lh(1.65) });
      if (p.punti.length) {
        s01.push(sottotitolo(D.comprende));
        const half = (W - gap) / 2;
        const cella = ([t, x]) => riquadro([t ? { text: t, bold: true, fontSize: 10.5, lineHeight: lh(1.35), margin: [0, 0, 0, 1 * MM] } : null,
          { text: x, fontSize: 8.8, color: H(t ? 'grey' : 'ink'), lineHeight: lh(1.5) }].filter(Boolean));
        for (let i = 0; i < p.punti.length; i += 2) {
          const b = p.punti[i + 1];
          s01.push({ table: { widths: [half - 10 * MM, gap, half - 10 * MM], dontBreakRows: true, body: [[cella(p.punti[i]), vuota(), b ? cella(b) : vuota()]] },
            layout: layoutRiquadri(4 * MM, 5 * MM, 4.5 * MM), margin: [0, 0, 0, 4 * MM] });
        }
      }
      if (p.testi.libero) s01.push({ text: p.testi.libero, lineHeight: lh(1.6), margin: [0, (p.punti.length ? 2 : 6) * MM, 0, 0] });
    }

    // ---- 02 investimento
    const pesi = [4416, 1550, 850, 1350, 1700], somma = pesi.reduce((a, b) => a + b, 0);
    const larg = pesi.map(x => x * W / somma - 6 * MM);   // al netto dei 3 mm per lato di ogni cella
    const th = (t, al) => ({ text: String(t).toUpperCase(), bold: true, fontSize: 6.8, characterSpacing: 0.82, lineHeight: 1,
      color: H('ink'), fillColor: H('soft'), alignment: al });
    const corpo = [[th(D.th[0]), th(D.th[1], 'right'), th(D.th[2], 'center'), th(D.th[3], 'center'), th(D.th[4], 'right')]];
    const seguito = new Set();   // righe che continuano la descrizione della voce sopra
    p.nelTotale.forEach((v, i) => {
      const bg = i % 2 ? H('panel') : undefined;
      const pz = pezzi(blocchi(v.desc));
      const nota = v.nota ? { text: v.nota, fontSize: 8, italics: true, color: H('body'), lineHeight: lh(1.45), margin: [0, 1 * MM, 0, 0] } : null;
      const sc = v.sconto >= 100
        ? { text: ' ' + D.omaggio.toUpperCase() + ' ', background: H('greenBg'), color: H('green'), bold: true, fontSize: 7, characterSpacing: 0.56 }
        : v.sconto ? { text: '−' + p.nf(v.sconto) + '%', color: H('green'), bold: true } : { text: '—', color: H('lgrey') };
      corpo.push([
        { stack: [{ text: v.nome, bold: true, fontSize: 9.5, lineHeight: lh(1.4) }, { stack: descPdf(pz[0], null, pz[1] && pz[1][0]), margin: [0, 0.8 * MM, 0, 0] },
          pz.length === 1 ? nota : null].filter(Boolean), fillColor: bg },
        { stack: [{ text: v.prezzo === null ? '—' : p.sd(v.prezzo), alignment: 'right' },
          v.unita ? { text: '/ ' + v.unita, fontSize: 7, color: H('lgrey'), alignment: 'right', margin: [0, 0.6 * MM, 0, 0] } : null].filter(Boolean), fillColor: bg },
        { text: p.nf(v.q), alignment: 'center', fillColor: bg },
        Object.assign(sc, { alignment: 'center', fillColor: bg }),
        { text: v.netto === null ? '—' : p.sd(v.netto), bold: true, alignment: 'right', fillColor: bg },
      ]);
      pz.slice(1).forEach((b, j) => {
        seguito.add(corpo.length);
        const prima = pz[j][pz[j].length - 1], dopo = pz[j + 2] && pz[j + 2][0];
        corpo.push([{ stack: [{ stack: descPdf(b, prima, dopo) }, j === pz.length - 2 ? nota : null].filter(Boolean), fillColor: bg },
          ...[1, 2, 3, 4].map(() => ({ text: '', fillColor: bg }))]);
      });
    });
    const righeTot = [];
    const tr = (et, v, o = {}) => righeTot.push([
      { text: et, color: o.c ? H(o.c) : undefined, bold: o.g, verticalAlignment: 'middle' },
      { text: v, alignment: 'right', color: o.g ? H('or') : o.c ? H(o.c) : undefined, bold: o.g, fontSize: o.g ? 17 : 9.5, lineHeight: o.g ? 1 : undefined, verticalAlignment: 'middle' },
    ]);
    const t = p.t;
    if (t.sr || t.sf) tr(D.totList, p.sd(t.listino));
    if (t.sr) tr(D.totRighe, '−' + p.sd(t.sr), { c: 'green' });
    if (t.sr && t.sf) tr(D.subtot, p.sd(t.subtotale));
    if (t.sf) tr(D.totSc(p.nf(p.scontoFinale)), '−' + p.sd(t.sf), { c: 'green' });
    tr(D.tot, p.sd(t.totale), { g: true });
    const ultima = righeTot.length - 1;
    const s02 = [
      ...titoloSez('02', D.s02, { pb: true }),
      { table: { headerRows: 1, dontBreakRows: true, widths: larg, body: corpo },
        layout: { hLineWidth: i => (i < 2 || seguito.has(i) ? 0 : 0.75), hLineColor: () => H('soft'), vLineWidth: () => 0,
          paddingLeft: () => 3 * MM, paddingRight: () => 3 * MM,
          paddingTop: i => (i === 0 ? 2.6 : seguito.has(i) ? 0 : 2.3) * MM,
          paddingBottom: i => (i === 0 ? 2.6 : seguito.has(i + 1) ? 0 : 2.3) * MM } },
      { columns: [{ width: '*', text: '' }, { width: 90 * MM, table: { widths: ['*', 'auto'], body: righeTot, dontBreakRows: true },
        layout: { hLineWidth: i => (i === ultima ? 1.5 : 0), hLineColor: () => H('ink'), vLineWidth: () => 0,
          paddingLeft: () => 3 * MM, paddingRight: () => 3 * MM,
          paddingTop: i => (i === ultima ? 3 : 1.7) * MM, paddingBottom: () => 1.7 * MM } }], margin: [0, 3.5 * MM, 0, 0] },
      { text: p.ivaNota, alignment: 'right', fontSize: 7.8, color: H('lgrey'), margin: [0, 0, 3 * MM, 0] },
    ];
    if (p.opzioni.length) {
      s02.push(sottotitolo(D.opz), { table: { widths: ['*', 'auto'], dontBreakRows: true, body: p.opzioni.map(v => [
        { stack: [{ text: v.nome, bold: true, fontSize: 9 }, v.nota ? { text: v.nota, fontSize: 8, color: H('grey') } : null].filter(Boolean) },
        { text: opzionePrezzo(p, v), font: 'Medium', alignment: 'right' }]) },
      layout: { hLineWidth: i => (i === 0 ? 0 : 0.75), hLineColor: () => H('soft'), vLineWidth: () => 0,
        paddingLeft: () => 3 * MM, paddingRight: () => 3 * MM, paddingTop: () => 2.2 * MM, paddingBottom: () => 2.2 * MM } });
    }
    const callout = (kk, testo) => riquadro([kick(kk, { margin: [0, 0, 0, 1.5 * MM] }), { text: testo, fontSize: 8.8, color: H('body'), lineHeight: lh(1.5) }]);
    const half = (W - gap) / 2;
    s02.push(p.testi.condizioni
      ? { table: { widths: [half - 10 * MM, gap, half - 10 * MM], dontBreakRows: true, body: [[callout(D.pag, p.testi.pagamento), vuota(), callout(D.part, p.testi.condizioni)]] },
        layout: layoutRiquadri(4 * MM, 5 * MM, 4.5 * MM), margin: [0, 6 * MM, 0, 0] }
      : { table: { widths: ['*'], dontBreakRows: true, body: [[callout(D.pag, p.testi.pagamento)]] },
        layout: layoutRiquadri(4 * MM, 5 * MM, 4.5 * MM), margin: [0, 6 * MM, 0, 0] });

    // ---- 03 termini e condizioni: una pagina, due colonne, margini più stretti (posizioni fisse)
    const yCol = Y_COL_TC;
    const s03 = [
      { text: ' ', fontSize: 1, pageBreak: 'before' },
      { id: 'tc-inizio', absolutePosition: { x: TCP.lato, y: TCP.top }, stack: titoloSez('03', D.s03, { s: 15, sn: 10, pad: 2, af: 3.5, w: W_TC }) },
      { absolutePosition: { x: TCP.lato, y: yCol }, columns: [{ width: COL_TC, stack: nodi.slice(0, tc.k) }] },
      { absolutePosition: { x: TCP.lato + COL_TC + TCP.spazio, y: yCol }, columns: [{ width: COL_TC, stack: nodi.slice(tc.k) }] },
    ];

    // ---- 04 accettazione
    const hf = (W - 5 * MM) / 2, interno = hf - 10 * MM - 1;   // celle delle firme: 5 mm di margine interno e filo da 0,75
    const linee = () => [D.nqd, D.ft].flatMap(x => [
      { canvas: [{ type: 'line', x1: 0, y1: 10 * MM, x2: interno, y2: 10 * MM, lineWidth: 0.75, lineColor: H('lgrey') }] },
      { text: x.toUpperCase(), fontSize: 7, color: H('lgrey'), characterSpacing: 0.42, margin: [0, 1 * MM, 0, 0] }]);
    const firma = (kk, nome, ruolo, extra) => ({ stack: [kick(kk), { text: nome || ' ', bold: true, fontSize: 10.5, margin: [0, 1.6 * MM, 0, 0] },
      { text: ruolo || ' ', fontSize: 8.5, color: H('grey') }, ...extra],
    border: [true, true, true, true], borderColor: [H('soft'), H('ink'), H('soft'), H('soft')] });
    const layFirme = { hLineWidth: i => (i === 0 ? 2 : 0.75), vLineWidth: () => 0.75, hLineColor: () => H('soft'), vLineColor: () => H('soft'),
      paddingLeft: i => (i === 1 ? 0 : 5 * MM), paddingRight: i => (i === 1 ? 0 : 5 * MM), paddingTop: () => 5 * MM, paddingBottom: () => 4 * MM };
    const s04 = [
      ...titoloSez('04', D.s04, { pb: true }),
      { text: D.accetta(p.cliente), margin: [0, 0, 0, 6 * MM] },
      { table: { widths: [interno, 5 * MM - 1, interno], dontBreakRows: true, body: [[
        firma(D.perSoc(p.socNome), p.comm.nome, p.comm.email,
          [{ text: D.emessa + ' ' + p.giorno(p.data), fontSize: 8, color: H('lgrey'), margin: [0, 6 * MM, 0, 0] }]),
        vuota(), firma(D.perAcc(p.cliente), ' ', ' ', linee())]] }, layout: layFirme },
    ];
    if (p.tc.appr && D.apprArt) {
      s04.push({ table: { widths: [interno, 5 * MM - 1, interno], dontBreakRows: true, body: [[
        Object.assign(riquadro([kick(D.apprKick, { margin: [0, 0, 0, 1.8 * MM] }),
          { text: D.apprArt(p.tc.appr, p.cliente), fontSize: 8.8, color: H('body'), lineHeight: lh(1.5) }]), { borderColor: [H('soft'), H('or'), H('soft'), H('soft')] }),
        vuota(), firma(D.perAcc(p.cliente), ' ', ' ', linee())]] }, layout: layFirme, margin: [0, 5 * MM, 0, 0] });
    }

    const grigio = { font: 'Medium', fontSize: 7.5, color: H('lgrey') };
    // la pagina delle T&C ha margini più stretti: intestazione e piè di pagina la seguono. pdfmake disegna
    // intestazioni e piè prima di dire dove cade ogni blocco, quindi il numero della pagina viene dal giro precedente.
    const lato = n => (n === giro.paginaTc ? TCP.lato : PAG.lato);
    return {
      pageBreakBefore: n => { if (n.id === 'tc-inizio' && n.startPosition) giro.paginaTc = n.startPosition.pageNumber; return false; },
      pageSize: 'A4', pageMargins: [PAG.lato, PAG.top, PAG.lato, PAG.fondo],
      info: { title: `${p.idDoc} – ${p.cliente}`, author: p.socNome, creator: p.M.creatore, producer: p.M.creatore },
      defaultStyle: { font: 'Inter', fontSize: 9.5, lineHeight: lh(1.5), color: H('ink') },
      watermark: p.prova ? { text: D.prova, color: H('or'), opacity: 0.07, bold: true } : undefined,
      header: n => (n === 1 ? null : { columns: [Object.assign({ text: p.idDoc }, grigio), Object.assign({ text: p.cliente, alignment: 'right' }, grigio)],
        margin: [lato(n), 10 * MM - 9, lato(n), 0] }),
      footer: (n, tot) => ({ columns: [
        { width: '*', text: p.riga, fontSize: 7, color: H('lgrey') },
        { width: 'auto', noWrap: true, text: `${p.M.sito}   ·   ${n} / ${tot}`, font: 'Medium', fontSize: 7, color: H('lgrey') }],
      columnGap: 6 * MM, margin: [lato(n), PAG.fondo - 12 * MM, lato(n), 0] }),
      content: [...copertina, ...s01, ...s02, ...s03, ...s04],
    };
  }

  async function immagini(p) {
    return { logo: await file(p.M.logo) };
  }

  async function pdf(d) {
    const p = prepara(d);
    const [pm, img] = await Promise.all([pdfmake(), immagini(p)]);
    const dataUrl = async u8 => 'data:image/jpeg;base64,' + await base64(u8);
    const im = { logo: await dataUrl(img.logo) };
    const tc = await impaginaTc(pm, p);
    const giro = { paginaTc: 0 };
    await pm.createPdf(definizionePdf(p, im, tc, giro)).getBuffer();   // primo giro: in che pagina cadono le T&C
    if (!giro.paginaTc) throw new Error('tc_non_trovate');
    return pm.createPdf(definizionePdf(p, im, tc, giro)).getBlob();
  }

  // ================================================================== WORD (docx)

  async function word(d) {
    const p = prepara(d);
    const [X, img, ...car] = await Promise.all([libreria('lib/docx.iife.js', 'docx'), immagini(p),
      ...['Inter-regular.ttf', 'Inter-bold.ttf', 'Inter-italic.ttf', 'Inter-boldItalic.ttf', 'InterMedium-regular.ttf'].map(file)]);
    const [fReg, fBold, fIt, fBoldIt, fMed] = car;
    const D = p.D;
    const PAGE = { size: { width: 11906, height: 16838 }, margin: { top: 1361, bottom: 1134, left: 1020, right: 1020, header: 567, footer: 454 } };
    const PAGE_TC = { size: PAGE.size, margin: { top: 964, bottom: 851, left: 851, right: 851, header: 397, footer: 340 } };
    const WW = 9866;
    const NONE = { style: X.BorderStyle.NONE, size: 0, color: 'FFFFFF' };
    const NB = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };
    const line = (c, s) => ({ style: X.BorderStyle.SINGLE, size: s, color: c });
    const cb = (o = {}) => ({ top: o.top || NONE, bottom: o.bottom || NONE, left: o.left || NONE, right: o.right || NONE });
    // Word per Mac attiva solo la variante normale di ogni carattere incorporato: il grassetto è una famiglia a sé, «Inter Bold».
    const R = (text, o = {}) => new X.TextRun({ text, font: o.b && !o.f ? 'Inter Bold' : (o.f || 'Inter'), size: Math.round((o.s || 9.5) * 2), bold: false,
      italics: o.i, color: o.c || C.ink, characterSpacing: o.sp, allCaps: o.caps, break: o.br, shading: o.bg ? { fill: o.bg, type: X.ShadingType.CLEAR, color: 'auto' } : undefined });
    const P = (ch, o = {}) => new X.Paragraph({ children: Array.isArray(ch) ? ch : [ch], alignment: o.al,
      spacing: { before: o.bf || 0, after: o.af || 0, line: o.ln || 288, lineRule: o.lr }, border: o.border, keepNext: o.kn, keepLines: o.kl,
      pageBreakBefore: o.pb, indent: o.ind, tabStops: o.tabs, numbering: o.num });
    const RR = (text, o = {}) => String(text).split('\n').map((x, i) => R(x, Object.assign({}, o, { br: i ? 1 : undefined })));
    const kickW = (x, o = {}) => P(R(String(x), { s: 7, b: true, c: o.c || C.or, sp: 20, caps: true }), { af: o.af === undefined ? 60 : o.af, kn: true, al: o.al });
    const cell = (children, o = {}) => new X.TableCell({ children, width: { size: o.w, type: X.WidthType.DXA },
      shading: o.bg ? { fill: o.bg, type: X.ShadingType.CLEAR, color: 'auto' } : undefined,
      margins: { top: o.mt || 0, bottom: o.mb || 0, left: o.ml || 0, right: o.mr || 0 }, borders: o.bd || cb(), verticalAlign: o.va });
    const table = (rows, widths, o = {}) => new X.Table({ rows, width: { size: widths.reduce((a, b) => a + b, 0), type: X.WidthType.DXA },
      columnWidths: widths, borders: NB, alignment: o.al, layout: X.TableLayoutType.FIXED });
    const row = (cells, o = {}) => new X.TableRow({ children: cells, cantSplit: !o.split, tableHeader: o.head,
      height: o.h ? { value: o.h, rule: X.HeightRule.EXACT } : undefined });
    const gapCell = w => cell([P(R(''))], { w });
    const spacerRow = (n, h = 227) => row(Array.from({ length: n }, () => cell([P(R('', { s: 1 }), { ln: 240 })], { w: 100 })), { h });
    const panelCell = (children, w) => cell(children, { w, bg: C.panel, mt: 200, mb: 220, ml: 240, mr: 240, bd: cb({ top: line(C.or, 16) }) });
    const sectionTitle = (n, x, o = {}) => P([R(n + '   ', { s: o.sn || 11, b: true, c: C.or }), R(x, { s: o.s || 19, b: true })],
      { pb: o.pb, af: o.af === undefined ? 300 : o.af, bf: o.bf || 0, kn: true, border: { bottom: { style: X.BorderStyle.SINGLE, size: 6, color: C.soft, space: 6 } } });
    const subTitle = x => P(R(x, { s: 7, b: true, c: C.or, sp: 20, caps: true }), { bf: 400, af: 160, kn: true });
    const imgD = (data, w, h) => new X.ImageRun({ type: 'jpg', data, transformation: { width: w, height: h } });
    const RT = X.AlignmentType.RIGHT, CE = X.AlignmentType.CENTER;
    const half = 4820, gw = 226;

    // ---- copertina
    const logoW = 153, logoH = Math.round(153 * 444 / 1200);
    const cover = [
      table([row([cell([P(imgD(img.logo, logoW, logoH))], { w: 5000, va: X.VerticalAlign.CENTER }),
        cell([kickW(D.off, { al: RT }), P(R(`${D.n} ${p.codice} · rev. ${p.rev}`, { s: 9, f: 'Inter Medium', c: C.grey }), { al: RT })],
          { w: WW - 5000, va: X.VerticalAlign.CENTER })])], [5000, WW - 5000]),
      P(R(`${D.per} ${p.cliente}`, { s: 7, b: true, c: C.or, sp: 20, caps: true }), { bf: 1700, af: 80 }),
      P(R(p.titolo, { s: 28, b: true }), { af: 480, ln: 260 }),
    ];
    const g = (s, c, o = {}) => P(R(s, { s: 8.5, c: c || C.grey, f: o.f }), { ln: 300, bf: o.bf || 0 });
    const cw = 3138;
    const persona = [p.dest.nome, p.dest.ruolo].filter(Boolean).join(' · ');
    const contatti = [p.dest.email, p.dest.telefono].filter(Boolean);
    cover.push(table([row([
      panelCell([kickW(D.cli), P(R(p.cliente, { s: 10.5, b: true }), { af: 80 }),
        ...[p.indirizzo, p.piva, p.clienteFinale ? `${D.finale}: ${p.clienteFinale}` : ''].filter(Boolean).map(x => g(x)),
        ...(persona ? [g(persona, C.ink, { f: 'Inter Medium', bf: 100 })] : []),
        ...contatti.map((x, i) => g(x, null, { bf: !persona && i === 0 ? 100 : 0 }))], cw), gapCell(gw),
      panelCell([kickW(D.ref), P(R(p.comm.nome || ' ', { s: 10.5, b: true }), { af: 80 }), ...(p.comm.qualifica ? [g(p.comm.qualifica)] : []), g(p.socNome),
        ...(p.comm.email ? [g(p.comm.email, C.ink, { f: 'Inter Medium', bf: 100 })] : []), g(p.M.sito)], cw), gapCell(gw),
      panelCell([kickW(D.offerta), P(R(`${D.n} ${p.codice}`, { s: 10.5, b: true }), { af: 80 }), g(`${D.rev} ${p.rev}`), g(`${D.data}: ${p.giorno(p.data)}`),
        g(`${D.valida} ${p.giorno(p.scade)}`, C.ink, { f: 'Inter Medium', bf: 100 }), g(p.valutaTxt)], cw),
    ])], [cw, gw, cw, gw, cw]));
    cover.push(P(R('', { s: 4 }), { af: 360 }));
    const bandL = 5200;
    const bandaDx = [
      ...(p.t.sconti > 0 ? [[D.list, p.sd(p.t.listino)], [D.sc, '−' + p.sd(p.t.sconti)]] : []),
      [D.vf, p.giorno(p.scade)],
    ].map(([a, b]) => P([R(a + '  ', { s: 9, c: C.grey }), R(b, { s: 9, c: C.ink, f: 'Inter Medium' })], { al: RT, ln: 380 }));
    cover.push(table([row([
      cell([kickW(D.inv, { af: 40 }), P(R(p.sd(p.t.totale), { s: 27, b: true, c: C.or }), { ln: 240 }), P(R(p.iva, { s: 8, c: C.grey }), { bf: 40 })],
        { w: bandL, bg: C.panel, mt: 380, mb: 380, ml: 450, mr: 100, va: X.VerticalAlign.CENTER, bd: cb({ top: line(C.or, 16) }) }),
      cell(bandaDx, { w: WW - bandL, bg: C.panel, mt: 380, mb: 380, ml: 100, mr: 450, va: X.VerticalAlign.CENTER, bd: cb({ top: line(C.or, 16) }) }),
    ])], [bandL, WW - bandL]));

    // ---- 01 progetto
    const progetto = [];
    if (p.testi.paragrafo || p.punti.length || p.testi.libero) {
      progetto.push(sectionTitle('01', D.s01, { pb: true }));
      if (p.testi.paragrafo) progetto.push(P(RR(p.testi.paragrafo, { s: 11 }), { ln: 396 }));
      if (p.punti.length) {
        progetto.push(subTitle(D.comprende));
        const featRows = [];
        for (let i = 0; i < p.punti.length; i += 2) {
          if (i) featRows.push(spacerRow(3));
          const coppia = p.punti.slice(i, i + 2);
          const celle = coppia.flatMap(([x, dsc], j) => {
            const c = panelCell([...(x ? [P(R(x, { s: 10.5, b: true }), { af: 60 })] : []), P(RR(dsc, { s: 8.8, c: x ? C.grey : C.ink }), { ln: 300 })], half);
            return j ? [gapCell(gw), c] : [c];
          });
          if (coppia.length === 1) celle.push(gapCell(gw), gapCell(half));
          featRows.push(row(celle));
        }
        progetto.push(table(featRows, [half, gw, half]));
      }
      if (p.testi.libero) progetto.push(P(RR(p.testi.libero), { bf: 300, ln: 330 }));
    }

    // ---- 02 investimento
    const cols = p.l === 'en' ? [4266, 1550, 850, 1500, 1700] : [4616, 1550, 850, 1150, 1700];
    const th = (x, w, al) => cell([P(R(x, { s: 6.8, b: true, c: C.ink, sp: 16, caps: true }), { al })], { w, bg: C.soft, mt: 140, mb: 140, ml: 170, mr: 170 });
    const costRows = [row([th(D.th[0], cols[0]), th(D.th[1], cols[1], RT), th(D.th[2], cols[2], CE), th(D.th[3], cols[3], CE), th(D.th[4], cols[4], RT)], { head: true })];
    p.nelTotale.forEach((v, i) => {
      const bg = i % 2 ? C.panel : undefined;
      const td = (ch, w) => cell(ch, { w, bg, mt: 130, mb: 130, ml: 170, mr: 170, bd: cb({ bottom: line(C.soft, 6) }) });
      const sc = v.sconto >= 100 ? R(' ' + D.omaggio.toUpperCase() + ' ', { s: 7, b: true, c: C.green, sp: 12, bg: C.greenBg })
        : v.sconto ? R('−' + p.nf(v.sconto) + '%', { b: true, c: C.green }) : R('—', { c: C.lgrey });
      const bl = blocchi(v.desc);
      const descP = bl.map(b => (b.k === 'li'
        ? P(R(b.t, { s: 8, c: C.grey }), { num: { reference: 'quad', level: 0 }, ln: 264 })
        : b.k === 'h' ? P(R(b.t, { s: 6.8, b: true, sp: 14 }), { bf: 90, af: 20 })
          : P(R(b.t, { s: 8, c: C.grey }), { ln: 264, af: 20 })));
      if (v.nota) descP.push(P(RR(v.nota, { s: 8, c: C.body, i: true }), { ln: 264, bf: 60 }));
      costRows.push(row([td([P(R(v.nome, { b: true }), { af: 40 }), ...descP], cols[0]),
        td([P(R(v.prezzo === null ? '—' : p.sd(v.prezzo)), { al: RT }), ...(v.unita ? [P(R('/ ' + v.unita, { s: 7, c: C.lgrey }), { al: RT })] : [])], cols[1]),
        td([P(R(p.nf(v.q)), { al: CE })], cols[2]), td([P(sc, { al: CE })], cols[3]),
        td([P(R(v.netto === null ? '—' : p.sd(v.netto), { b: true }), { al: RT })], cols[4])], { split: bl.length > 10 }));
    });
    const totRow = (l, v, o = {}) => row([
      cell([P(R(l, { b: o.g, c: o.c }))], { w: 2900, mt: o.g ? 180 : 90, mb: 90, ml: 170, bd: cb({ top: o.g ? line(C.ink, 12) : NONE }), va: X.VerticalAlign.CENTER }),
      cell([P(R(v, { s: o.g ? 17 : 9.5, b: o.g, c: o.g ? C.or : o.c }), { al: RT, ln: 240 })],
        { w: 2200, mt: o.g ? 180 : 90, mb: 90, mr: 170, bd: cb({ top: o.g ? line(C.ink, 12) : NONE }), va: X.VerticalAlign.CENTER })]);
    const t = p.t, tot = [];
    if (t.sr || t.sf) tot.push(totRow(D.totList, p.sd(t.listino)));
    if (t.sr) tot.push(totRow(D.totRighe, '−' + p.sd(t.sr), { c: C.green }));
    if (t.sr && t.sf) tot.push(totRow(D.subtot, p.sd(t.subtotale)));
    if (t.sf) tot.push(totRow(D.totSc(p.nf(p.scontoFinale)), '−' + p.sd(t.sf), { c: C.green }));
    tot.push(totRow(D.tot, p.sd(t.totale), { g: true }));
    const invest = [sectionTitle('02', D.s02, { pb: true }), table(costRows, cols), P(R(''), { af: 200 }),
      table(tot, [2900, 2200], { al: RT }),
      P(R(p.ivaNota, { s: 7.8, c: C.lgrey }), { al: RT, bf: 80, ind: { right: 170 } })];
    if (p.opzioni.length) {
      invest.push(subTitle(D.opz), table(p.opzioni.map(v => row([
        cell([P(R(v.nome, { s: 9, b: true })), ...(v.nota ? [P(RR(v.nota, { s: 8, c: C.grey }))] : [])], { w: 7166, mt: 140, mb: 140, ml: 170, bd: cb({ bottom: line(C.soft, 6) }) }),
        cell([P(R(opzionePrezzo(p, v), { f: 'Inter Medium' }), { al: RT })], { w: 2700, mt: 140, mb: 140, mr: 170, bd: cb({ bottom: line(C.soft, 6) }) })])), [7166, 2700]));
    }
    invest.push(P(R(''), { af: 400 }));
    const callW = (kk, x, w) => panelCell([kickW(kk), P(RR(x, { s: 8.8, c: C.body }), { ln: 300 })], w);
    invest.push(p.testi.condizioni
      ? table([row([callW(D.pag, p.testi.pagamento, half), gapCell(gw), callW(D.part, p.testi.condizioni, half)])], [half, gw, half])
      : table([row([callW(D.pag, p.testi.pagamento, WW)])], [WW]));

    // ---- 03 termini: una pagina a due colonne; interlinea esatta, come nel PDF
    const TCPT = p.tcPt, TCL = Math.round(TCPT * TC_LH * 20), TCA = Math.round(0.9 * 56.7);
    const termPars = [sectionTitle('03', D.s03, { s: 15, sn: 10, af: 200 })];
    let elenchi = 0;
    p.tc.intro.forEach(x => termPars.push(P(RR(p.riempi(x), { s: TCPT, c: C.body }), { af: TCA, ln: TCL, lr: X.LineRuleType.EXACT })));
    p.tc.articoli.forEach(a => {
      const head = `${a.n}. ${a.titolo}`;
      (a.blocchi || []).forEach((b, i) => {
        if (b.p !== undefined && b.p !== null) {
          termPars.push(P([...(i === 0 ? [R(head + '. ', { s: TCPT, b: true })] : []), ...RR(p.riempi(b.p), { s: TCPT, c: C.body })],
            { af: TCA, ln: TCL, lr: X.LineRuleType.EXACT }));
          return;
        }
        if (i === 0) termPars.push(P(R(head, { s: TCPT, b: true }), { af: 23, ln: TCL, lr: X.LineRuleType.EXACT, kn: true }));
        elenchi += 1;
        const el = b.elenco || [];
        el.forEach((e, j) => termPars.push(P(RR(p.riempi(e), { s: TCPT, c: C.body }),
          { num: { reference: 'lett', level: 0, instance: elenchi }, af: j === el.length - 1 ? TCA : 23, ln: TCL, lr: X.LineRuleType.EXACT })));
      });
    });

    // ---- 04 accettazione
    const sigLine = l => [P(R(''), { af: 440, border: { bottom: { style: X.BorderStyle.SINGLE, size: 6, color: C.lgrey, space: 1 } } }),
      P(R(l, { s: 7, c: C.lgrey, sp: 12, caps: true }), { bf: 40, af: 120 })];
    const sig = (kk, nm, rl, l1, l2) => cell([kickW(kk), P(R(nm, { s: 10.5, b: true })), P(R(rl, { s: 8.5, c: C.grey })),
      ...(l1 ? [...sigLine(l1), ...sigLine(l2)] : [P(R(D.emessa + ' ' + p.giorno(p.data), { s: 8, c: C.lgrey }), { bf: 300 })])],
    { w: half, mt: 260, mb: 160, ml: 260, mr: 260, bd: cb({ top: line(C.ink, 16), bottom: line(C.soft, 6), left: line(C.soft, 6), right: line(C.soft, 6) }) });
    const accetta = [sectionTitle('04', D.s04, { pb: true }),
      P(R(D.accetta(p.cliente)), { af: 300, kn: true }),
      table([row([sig(D.perSoc(p.socNome), p.comm.nome || ' ', p.comm.email || ' '), gapCell(gw),
        sig(D.perAcc(p.cliente), ' ', ' ', D.nqd, D.ft)])], [half, gw, half])];
    if (p.tc.appr && D.apprArt) {
      accetta.push(P(R(''), { af: 280 }),
        table([row([panelCell([kickW(D.apprKick), P(R(D.apprArt(p.tc.appr, p.cliente), { s: 8.8, c: C.body }), { ln: 300 })], half), gapCell(gw),
          sig(D.perAcc(p.cliente), ' ', ' ', D.nqd, D.ft)])], [half, gw, half]));
    }

    // ---- intestazioni e piè di pagina
    const testa = w => new X.Header({ children: [P([imgD(img.logo, 76, 28),
      R('\t' + p.idDoc + '   ·   ' + p.cliente, { s: 7.5, c: C.lgrey, f: 'Inter Medium' })],
    { tabs: [{ type: X.TabStopType.RIGHT, position: w }], border: { bottom: { style: X.BorderStyle.SINGLE, size: 4, color: C.soft, space: 4 } } })] });
    const piede = w => new X.Footer({ children: [P([R(p.riga, { s: 7, c: C.lgrey }), R('\t' + p.M.sito + '   ·   ', { s: 7, c: C.lgrey, f: 'Inter Medium' }),
      new X.TextRun({ children: [X.PageNumber.CURRENT, ' / ', X.PageNumber.TOTAL_PAGES], font: 'Inter Medium', size: 14, color: C.lgrey })],
    { tabs: [{ type: X.TabStopType.RIGHT, position: w }] })] });
    const W_TCW = PAGE_TC.size.width - PAGE_TC.margin.left - PAGE_TC.margin.right;

    const doc = new X.Document({
      creator: p.socNome, title: `${p.idDoc} – ${p.cliente}`,
      styles: { default: { document: { run: { font: 'Inter', size: 19, color: C.ink }, paragraph: { spacing: { line: 288 } } } } },
      numbering: { config: [
        { reference: 'quad', levels: [{ level: 0, format: X.LevelFormat.BULLET, text: '▪', alignment: X.AlignmentType.LEFT,
          style: { run: { color: C.or }, paragraph: { indent: { left: 200, hanging: 200 } } } }] },
        { reference: 'lett', levels: [{ level: 0, format: X.LevelFormat.LOWER_LETTER, text: '%1)', alignment: X.AlignmentType.LEFT,
          style: { run: { color: C.or, font: 'Inter Bold', size: Math.round(TCPT * 2) }, paragraph: { indent: { left: 193, hanging: 193 } } } }] },
      ] },
      fonts: [{ name: 'Inter', data: fReg, bold: fBold, italic: fIt, boldItalic: fBoldIt, characterSet: X.CharacterSet.ANSI },
        { name: 'Inter Medium', data: fMed, characterSet: X.CharacterSet.ANSI },
        { name: 'Inter Bold', data: fBold, characterSet: X.CharacterSet.ANSI }],
      sections: [
        { properties: { page: PAGE, titlePage: true }, headers: { default: testa(WW), first: new X.Header({ children: [P(R(p.prova ? D.provaAvviso : '', { s: 7, b: true, c: C.or, sp: 20, caps: true }), { al: RT })] }) },
          footers: { default: piede(WW), first: piede(WW) }, children: [...cover, ...progetto, ...invest] },
        { properties: { page: PAGE_TC, type: X.SectionType.NEXT_PAGE, column: { count: 2, space: 397, equalWidth: true } },
          headers: { default: testa(W_TCW) }, footers: { default: piede(W_TCW) }, children: termPars },
        { properties: { page: PAGE, type: X.SectionType.NEXT_PAGE }, headers: { default: testa(WW) }, footers: { default: piede(WW) }, children: accetta },
      ],
    });
    const blob = await X.Packer.toBlob(doc);
    return new Blob([blob], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  window.DOCUMENTI = { marchio, pdf, word, prepara };
})();
