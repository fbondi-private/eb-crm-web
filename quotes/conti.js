// CRM Eventboost — Offerte: i conti di un'offerta, gli stessi di crm._totali nel database.
//   lordo = prezzo × quantità; netto = lordo − sconto di riga, arrotondato al centesimo;
//   subtotale = somma dei netti; sconto finale = % sul subtotale, arrotondato al centesimo;
//   totale = subtotale − sconto finale.
// Dal 18/12/2026 (crm_09) una voce può avere un prezzo proprio al posto di quello di listino: il cliente lo vede
// come prezzo. Lo sconto complessivo e il segnale «oltre il 30%» si calcolano però sul listino di riferimento
// («listino_rif»: il prezzo di listino dove c'è, altrimenti quello della voce), al decimo: abbassare un prezzo
// conta come uno sconto. Le righe facoltative si calcolano ma restano fuori dal totale; quelle senza prezzo si
// contano a parte.
// I conti si fanno in interi (centesimi e decimillesimi), con gli arrotondamenti di Postgres
// (metà lontano da zero): così la pagina mostra al centesimo quello che salverà il database.
// Prezzi, quantità e sconti hanno al massimo due decimali, come le colonne del database.
(function (radice) {
  const cento = v => BigInt(Math.round(Number(v || 0) * 100));
  function arrotonda(n, d) {
    return n >= 0n ? (2n * n + d) / (2n * d) : -((-2n * n + d) / (2n * d));
  }
  const euro = c => Number(c) / 100;

  // righe: [{ prezzo (già risolto: della voce o di listino; null se manca), quantita, sconto, facoltativa,
  //          rif (prezzo di listino di riferimento; se manca vale il prezzo) }]
  function conti(righe, scontoFinale) {
    let listinoX = 0n, rifX = 0n, sub = 0n, senza = 0;
    const perRiga = (righe || []).map(r => {
      const p = r.prezzo === null || r.prezzo === undefined || r.prezzo === '' ? null : Number(r.prezzo);
      if (p === null || isNaN(p)) {
        if (!r.facoltativa) senza++;
        return { prezzo: null, lordo: null, netto: null };
      }
      const x = cento(p) * cento(r.quantita);                         // lordo in decimillesimi
      const netto = arrotonda(x * (10000n - cento(r.sconto)), 1000000n); // in centesimi
      const rif = r.rif === null || r.rif === undefined || r.rif === '' || isNaN(Number(r.rif)) ? p : Number(r.rif);
      if (!r.facoltativa) { listinoX += x; rifX += cento(rif) * cento(r.quantita); sub += netto; }
      return { prezzo: p, lordo: euro(arrotonda(x, 100n)), netto: euro(netto) };
    });
    const listino = arrotonda(listinoX, 100n);
    const rifL = arrotonda(rifX, 100n);
    const sfi = arrotonda(sub * cento(scontoFinale), 10000n);
    const tot = sub - sfi;
    return {
      listino: euro(listino), sconti_righe: euro(listino - sub), subtotale: euro(sub),
      sconto_finale: euro(sfi), totale: euro(tot), sconti: euro(listino - tot), listino_rif: euro(rifL),
      sconto_pct: rifL > 0n ? Number(arrotonda((rifL - tot) * 1000n, rifL)) / 10 : 0,
      segnala: rifL > 0n && (rifL - tot) * 10n > rifL * 3n,
      senza_prezzo: senza, righe: perRiga,
    };
  }

  const C = { conti };
  if (typeof module === 'object' && module.exports) module.exports = C;
  else radice.CONTI = C;
})(typeof window !== 'undefined' ? window : globalThis);
