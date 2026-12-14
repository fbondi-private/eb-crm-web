// CRM Eventboost — accesso. Stesso schema di Cockpit e HR, con cui condivide gli
// account: email e password, controllo anti-robot, codice dell'app di
// autenticazione ogni 10 giorni. La pagina non contiene dati: dopo l'accesso
// chiede al database crm.chi_sono(), che dice chi è la persona, per quali società
// può lavorare, o perché non può entrare. Poi passa la mano ad app.js.
// Ripreso da eb-hr/web/accesso.js: le correzioni a uno vanno portate anche nell'altro.
(function () {
  const C = window.CONFIG;
  const TS_KEY = C.TURNSTILE_SITE_KEY || '';
  const CON_TURNSTILE = !!TS_KEY && !TS_KEY.startsWith('__');
  const LS_LINGUA = 'eb-crm-lingua';

  // lingua: quella scelta l'ultima volta, se no quella del browser
  let lingua;
  try { lingua = localStorage.getItem(LS_LINGUA); } catch (e) { lingua = null; }
  if (lingua !== 'it' && lingua !== 'en') lingua = /^it\b/i.test(navigator.language || '') ? 'it' : 'en';
  let T = window.TESTI[lingua];

  const $ = id => document.getElementById(id);
  function traduciAccesso() {
    T = window.TESTI[lingua];
    document.documentElement.lang = lingua;
    document.querySelectorAll('#accesso [data-t]').forEach(el => {
      const v = T[el.dataset.t];
      if (typeof v === 'string') el.textContent = v;
    });
    $('accQr').alt = T.mfa_qr_alt;
  }
  traduciAccesso();

  const msg = (text, kind) => {
    const m = $('accMsg');
    m.textContent = text || '';
    m.className = 'acc-msg' + (kind ? ' ' + kind : '');
  };

  // I link delle email portano un codice monouso (token_hash). Non va usato
  // all'apertura: i filtri di sicurezza della posta aprono i link per
  // controllarli e lo consumerebbero prima della persona. Si usa solo quando
  // la persona salva la password, perché i filtri non compilano i moduli.
  const hash = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);
  const tipoCodice = query.get('type') || hash.get('type');
  const codice = ['invite', 'recovery'].includes(tipoCodice)
    ? (query.get('token_hash') || hash.get('token_hash')) : null;
  const erroreLink = hash.get('error_description') || hash.get('error');
  let codiceUsato = false;
  if (codice || erroreLink) history.replaceState(null, '', location.pathname);

  const sb = supabase.createClient(C.SUPABASE_URL, C.PUBLISHABLE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false,
            flowType: 'implicit' },
  });

  const SCHERMATE = {
    login: ['accForm', 'accDimenticata'], nuova: ['accNuova'],
    attiva: ['accAttiva', 'accEsci'], codice: ['accCodice', 'accEsci'],
    attesa: [], errore: ['accEsci'],
  };
  function mostra(nome) {
    document.body.classList.add('bloccato');
    const vis = new Set(SCHERMATE[nome]);
    ['accForm', 'accDimenticata', 'accNuova', 'accAttiva', 'accCodice', 'accEsci']
      .forEach(id => { $(id).hidden = !vis.has(id); });
    if (nome === 'login') avviaTurnstile();
    const campo = { nuova: 'accPw1', attiva: 'accOtp1', codice: 'accOtp2' }[nome];
    if (campo) $(campo).focus();
  }

  // chi è collegato, secondo il database
  async function carica() {
    msg(T.carico);
    let res;
    try { res = await sb.schema('crm').rpc('chi_sono'); } catch (e) { res = { error: e }; }
    if (res.error) { msg(T.errore_rete, 'err'); mostra('errore'); return; }
    const p = res.data || {};
    if (p.accesso !== true) {
      const motivo = p.motivo || 'non_abilitato';
      if (/^mfa_/.test(motivo)) { chiediCodice(motivo); return; }
      msg(T['motivo_' + motivo] || T.errore_rete, 'err');
      mostra('errore');
      return;
    }
    msg('');
    document.body.classList.remove('bloccato');
    window.avviaApp(p);
  }

  // Verifica in due passaggi: l'app è la stessa di Cockpit e HR (stesso account).
  let fattore = null;
  let dopoCodice = null;

  async function chiediCodice(motivo) {
    if (motivo !== 'mfa_da_attivare') {
      const { data, error } = await sb.auth.mfa.listFactors();
      if (error || !data) { msg(T.mfa_errore, 'err'); mostra('errore'); return; }
      const f = (data.totp || []).find(x => x.status === 'verified');
      if (f) {
        fattore = f.id;
        mostra('codice');
        msg(motivo === 'mfa_scaduto' ? T.mfa_scaduto : '');
        return;
      }
    }
    attivaApp();
  }

  async function attivaApp() {
    msg(T.verifico);
    mostra('attesa');
    const { data: l } = await sb.auth.mfa.listFactors();
    for (const f of ((l && l.all) || []).filter(x => x.status !== 'verified')) {
      await sb.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp',
      issuer: 'Eventboost', friendlyName: 'App ' + new Date().toISOString() });
    if (error || !data) { msg(T.mfa_errore, 'err'); mostra('errore'); return; }
    fattore = data.id;
    $('accQr').src = data.totp.qr_code;
    $('accSegreto').textContent = data.totp.secret.replace(/(.{4})(?=.)/g, '$1 ');
    mostra('attiva');
    msg('');
  }

  async function verificaCodice(campo) {
    const code = campo.value.replace(/\D/g, '');
    if (code.length !== 6) { msg(T.mfa_errato, 'err'); campo.focus(); return; }
    msg(T.verifico);
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: fattore, code });
    campo.value = '';
    if (error) {
      msg(error.status === 429 ? T.mfa_troppi : T.mfa_errato, 'err');
      campo.focus();
      return;
    }
    const poi = dopoCodice || carica;
    dopoCodice = null;
    mostra('attesa');
    await poi();
  }
  $('accAttiva').addEventListener('submit', e => { e.preventDefault(); verificaCodice($('accOtp1')); });
  $('accCodice').addEventListener('submit', e => { e.preventDefault(); verificaCodice($('accOtp2')); });

  // Controllo anti-robot di Cloudflare sull'accesso e sulla password
  // dimenticata: di norma non si vede. Ogni gettone vale una volta sola.
  let tsWidget = null, tsGettone = null, tsAvviato = false;
  const tsAttese = [];
  function avviaTurnstile() {
    if (!CON_TURNSTILE || tsAvviato) return;
    tsAvviato = true;
    window.__tsPronto = () => {
      tsWidget = turnstile.render('#accTurnstile', {
        sitekey: TS_KEY, language: lingua, appearance: 'interaction-only', size: 'flexible',
        callback: t => { tsGettone = t; tsAttese.splice(0).forEach(r => r()); },
        'expired-callback': () => { tsGettone = null; },
        'error-callback': () => { tsGettone = null; },
      });
    };
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__tsPronto';
    s.async = true;
    document.head.appendChild(s);
  }
  async function gettone() {
    if (!CON_TURNSTILE) return undefined;
    if (!tsGettone) await new Promise(r => { tsAttese.push(r); setTimeout(r, 30000); });
    const t = tsGettone;
    tsGettone = null;
    return t || undefined;
  }
  function nuovoGettone() {
    if (tsWidget !== null && window.turnstile) { tsGettone = null; turnstile.reset(tsWidget); }
  }
  const erroreControllo = err => !!err && (err.code === 'captcha_failed' || /captcha/i.test(err.message || ''));
  // password troppo debole o presente negli elenchi di password rubate
  const passwordDebole = err => !!err && (err.code === 'weak_password' || /weak|pwned|leaked/i.test(err.message || ''));

  // «Esci» chiude solo questo dispositivo, non le sessioni di Cockpit e HR altrove.
  async function esci() {
    try { await sb.auth.signOut({ scope: 'local' }); } catch (e) {}
    location.replace(location.pathname);
  }

  // Una sessione chiusa altrove (uscita da tutti i dispositivi, password cambiata, accesso tolto) qui
  // resta valida per il database fino alla scadenza del codice, al massimo un'ora. La si chiede al
  // server all'apertura e ogni volta che si torna sulla pagina; se non c'è più si torna all'accesso con
  // un messaggio. Senza rete non si fa nulla.
  const SS_CHIUSA = 'eb-crm-sessione-chiusa';
  const chiusa = e => !!e && (e.code === 'session_not_found' || e.code === 'user_not_found' ||
    e.name === 'AuthSessionMissingError' || e.status === 401 || e.status === 403);
  let inUscita = false;
  async function sessioneChiusa() {
    if (inUscita) return;
    inUscita = true;
    try { sessionStorage.setItem(SS_CHIUSA, '1'); } catch (e) {}
    try { await sb.auth.signOut({ scope: 'local' }); } catch (e) {}
    location.replace(location.pathname);
  }
  async function sessioneViva() {
    let r;
    try { r = await sb.auth.getUser(); } catch (e) { return true; }
    if (r && chiusa(r.error)) { await sessioneChiusa(); return false; }
    return true;
  }
  let ultimoControllo = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || document.body.classList.contains('bloccato')) return;
    if (Date.now() - ultimoControllo < 30000) return;
    ultimoControllo = Date.now();
    sessioneViva();
  });

  $('accForm').addEventListener('submit', async e => {
    e.preventDefault();
    msg(T.verifico);
    const captchaToken = await gettone();
    const { error } = await sb.auth.signInWithPassword({
      email: $('accEmail').value.trim(), password: $('accPw').value,
      options: captchaToken ? { captchaToken } : undefined });
    nuovoGettone();
    $('accPw').value = '';
    if (error) {
      msg(erroreControllo(error) ? T.ts_errore : passwordDebole(error) ? T.password_debole_accesso : T.credenziali, 'err');
      return;
    }
    mostra('attesa');
    carica();
  });

  $('accNuova').addEventListener('submit', async e => {
    e.preventDefault();
    const p1 = $('accPw1').value, p2 = $('accPw2').value;
    if (p1.length < 10) { msg(T.corta, 'err'); return; }
    if (p1 !== p2) { msg(T.diverse, 'err'); return; }
    if (codice && !codiceUsato) {
      msg(T.verifico);
      const { error: e1 } = await sb.auth.verifyOtp({ token_hash: codice, type: tipoCodice });
      if (e1) {
        $('accPw1').value = ''; $('accPw2').value = '';
        mostra('login');
        msg(T.link_scaduto, 'err');
        return;
      }
      codiceUsato = true;
    }
    $('accPw1').value = ''; $('accPw2').value = '';
    const salvaPassword = async () => {
      const { error } = await sb.auth.updateUser({ password: p1 });
      if (error) { msg(passwordDebole(error) ? T.password_debole : error.message, 'err'); mostra('nuova'); return; }
      mostra('attesa');
      carica();
    };
    // con l'app già collegata, Supabase vuole il codice prima di cambiare la password
    const { data: l } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (l && l.nextLevel === 'aal2' && l.currentLevel !== 'aal2') {
      dopoCodice = salvaPassword;
      chiediCodice('mfa_richiesto');
      return;
    }
    salvaPassword();
  });

  $('accDimenticata').addEventListener('click', async () => {
    const email = $('accEmail').value.trim();
    if (!email) { msg(T.serve_email, 'err'); return; }
    msg(T.verifico);
    let esito = {};
    try {
      const captchaToken = await gettone();
      esito = await sb.auth.resetPasswordForEmail(email,
        { redirectTo: location.origin + location.pathname, captchaToken });
    } catch (e) {}
    nuovoGettone();
    if (erroreControllo(esito && esito.error)) { msg(T.ts_errore, 'err'); return; }
    // stesso messaggio che l'indirizzo esista o no: non si rivela chi è abilitato
    msg(T.inviata, 'ok');
  });

  $('accEsci').addEventListener('click', esci);

  // per app.js: il client, la lingua, l'uscita, il controllo di nuovo
  window.ACCESSO = {
    sb,
    lingua: () => lingua,
    impostaLingua(l) {
      lingua = l;
      try { localStorage.setItem(LS_LINGUA, l); } catch (e) {}
      traduciAccesso();
    },
    esci,
    sessioneViva,
    // la sessione è stata chiusa altrove: di nuovo all'accesso, con il motivo
    sessioneChiusa,
    // la sessione c'è ma il database non la accetta più (es. codice scaduto)
    ricontrolla: () => { mostra('attesa'); carica(); },
  };

  // si parte quando anche app.js è caricato
  document.addEventListener('DOMContentLoaded', async () => {
    if (codice) { mostra('nuova'); return; }
    const { data } = await sb.auth.getSession();
    if (data && data.session) {
      // sessione chiusa altrove: sessioneChiusa sta già ricaricando la pagina col motivo
      if (!await sessioneViva()) return;
      mostra('attesa'); carica(); return;
    }
    mostra('login');
    let fuori = false;
    try { fuori = sessionStorage.getItem(SS_CHIUSA) === '1'; sessionStorage.removeItem(SS_CHIUSA); } catch (e) {}
    if (erroreLink) msg(T.link_scaduto, 'err');
    else if (fuori) msg(T.sessione_chiusa, 'err');
  });
})();
