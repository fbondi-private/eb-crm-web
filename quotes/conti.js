// CRM Eventboost — Offerte: i conti di un'offerta, gli stessi di crm._totali nel database.
//   lordo = prezzo × quantità; netto = lordo − sconto di riga, arrotondato al centesimo;
//   subtotale = somma dei netti; sconto finale = % sul subtotale, arrotondato al centesimo;
//   totale = subtotale − sconto finale; sconto complessivo = (listino − totale) / listino, al decimo.
// Le righe facoltative si calcolano ma restano fuori dal totale; quelle senza prezzo si contano a parte.
// I conti si fanno in interi (centesimi e decimillesimi), con gli arrotondamenti di Postgres
// (metà lontano da zero): così la pagina mostra al centesimo quello che salverà il database.
// Prezzi, quantità e sconti hanno al massimo due decimali, come le colonne del database.
(function (radice) {
  const cento = v => BigInt(Math.round(Number(v || 0) * 100));
  function arrotonda(n, d) {
    return n >= 0n ? (2n * n + d) / (2n * d) : -((-2n * n + d) / (2n * d));
  }
  const euro = c => Number(c) / 100;

  // righe: [{ prezzo (già risolto: di listino o scritto nella riga; null se manca), quantita, sconto, facoltativa }]
  function conti(righe, scontoFinale) {
    let listinoX = 0n, sub = 0n, senza = 0;
    const perRiga = (righe || []).map(r => {
      const p = r.prezzo === null || r.prezzo === undefined || r.prezzo === '' ? null : Number(r.prezzo);
      if (p === null || isNaN(p)) {
        if (!r.facoltativa) senza++;
        return { prezzo: null, lordo: null, netto: null };
      }
      const x = cento(p) * cento(r.quantita);                         // lordo in decimillesimi
      const netto = arrotonda(x * (10000n - cento(r.sconto)), 1000000n); // in centesimi
      if (!r.facoltativa) { listinoX += x; sub += netto; }
      return { prezzo: p, lordo: euro(arrotonda(x, 100n)), netto: euro(netto) };
    });
    const listino = arrotonda(listinoX, 100n);
    const sfi = arrotonda(sub * cento(scontoFinale), 10000n);
    const tot = sub - sfi;
    return {
      listino: euro(listino), sconti_righe: euro(listino - sub), subtotale: euro(sub),
      sconto_finale: euro(sfi), totale: euro(tot), sconti: euro(listino - tot),
      sconto_pct: listino > 0n ? Number(arrotonda((listino - tot) * 1000n, listino)) / 10 : 0,
      segnala: listino > 0n && (listino - tot) * 10n > listino * 3n,
      senza_prezzo: senza, righe: perRiga,
    };
  }

  const C = { conti };
  if (typeof module === 'object' && module.exports) module.exports = C;
  else radice.CONTI = C;
})(typeof window !== 'undefined' ? window : globalThis);
