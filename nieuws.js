/* Matchday Belgium: automatische matchverslagen en weekoverzichten per reeks.
   Gedeeld door de site (index.html, tabblad Nieuws) en update.html (vindbare pagina's voor Google).
   Invoer per match (compact): { id, d: '2026-12-13T15:00:00', h: [id, naam], a: [id, naam], sc: [thuis, uit], p: [{ t, n, s, e: [[type, minuut]] }] } */
var News = (function () {
  'use strict';
  const MONTHS = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const DAYS = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
  const escH = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const slug = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  // ---------- namen ----------
  // "K. SASSPORT BOEZINGE B" -> "Sassport Boezinge B", "K.S.V. DE RUITER ROESELARE A" -> "De Ruiter Roeselare A"
  function teamName(full) {
    let w = String(full || '').trim().split(/\s+/).filter(Boolean);
    while (w.length > 1 && /^[A-Z.]+$/.test(w[0]) && ((/\./.test(w[0]) && w[0].replace(/\./g, '').length <= 4) || /^[B-DF-HJ-NP-TV-Z]{2,5}$/.test(w[0]))) w.shift();
    const isUpper = String(full) === String(full).toUpperCase();
    return w.map(x => {
      if (!isUpper) return x;
      if (/^[A-Z]$/.test(x) || /^\d/.test(x)) return x;
      return x.toLowerCase().replace(/(^|[-'’])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase());
    }).join(' ');
  }
  // markeringen voor spelers en ploegen in de tekst: worden later een link of gewone tekst
  const P = (t, n) => `\u0001${t}\u0002${n}\u0001`;
  const T = id => `\u0003${id}\u0003`;
  const ord = n => n + 'e';
  const ORDW = ['', 'eerste', 'tweede', 'derde', 'vierde', 'vijfde', 'zesde', 'zevende', 'achtste', 'negende', 'tiende'];
  const ordw = n => ORDW[n] || ord(n);
  const dayOf = d => { const x = new Date(String(d).slice(0, 10) + 'T12:00:00Z'); return isNaN(x) ? '' : DAYS[x.getUTCDay()]; };
  const dateLong = d => { const x = String(d).slice(0, 10).split('-').map(Number); return x.length === 3 ? `${x[2]} ${MONTHS[x[1] - 1]} ${x[0]}` : ''; };
  function monday(d) {
    const [y, mo, dd] = String(d).slice(0, 10).split('-').map(Number);
    const dt = new Date(Date.UTC(y, mo - 1, dd)), wd = (dt.getUTCDay() + 6) % 7;
    dt.setUTCDate(dt.getUTCDate() - wd); return dt.toISOString().slice(0, 10);
  }
  const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  function weekLabel(mon) {
    const a = mon.split('-').map(Number), b = addDays(mon, 6).split('-').map(Number);
    return a[1] === b[1] ? `${a[2]} tot ${b[2]} ${MONTHS[b[1] - 1]} ${b[0]}` : `${a[2]} ${MONTHS[a[1] - 1]} tot ${b[2]} ${MONTHS[b[1] - 1]} ${b[0]}`;
  }
  const minOf = mi => Math.max(0, +mi || 0);

  // ---------- klassement uit de uitslagen ----------
  function standings(matches, until, teamsHint, adjust) {
    const S = new Map(), get = id => { let r = S.get(id); if (!r) S.set(id, r = { id, mp: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }); return r; };
    (teamsHint || []).forEach(id => get(String(id)));
    for (const m of matches) {
      if (!m.sc || m.sc[0] == null || m.sc[1] == null || !m.d || String(m.d) > until) continue;
      const h = get(m.h[0]), a = get(m.a[0]), hg = +m.sc[0], ag = +m.sc[1];
      h.mp++; a.mp++; h.gf += hg; h.ga += ag; a.gf += ag; a.ga += hg;
      if (hg > ag) { h.w++; a.l++; h.pts += 3; } else if (hg < ag) { a.w++; h.l++; a.pts += 3; } else { h.d++; a.d++; h.pts++; a.pts++; }
    }
    // correcties (bv. forfait of puntenaftrek die niet als uitslag in de kalender staan), vanaf de datum waarop ze gelden
    for (const c of adjust || []) { if (String(c.from) > until) continue; const r = get(c.id); ['mp', 'w', 'd', 'l', 'gf', 'ga', 'pts'].forEach(k => { r[k] += c[k] || 0; }); }
    const L = [...S.values()].sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || String(x.id).localeCompare(String(y.id)));
    L.forEach((r, i) => { r.pos = i > 0 && L[i - 1].pts === r.pts && (L[i - 1].gf - L[i - 1].ga) === (r.gf - r.ga) && L[i - 1].gf === r.gf ? L[i - 1].pos : i + 1; });
    return L;
  }
  // verschil tussen het officiële klassement en de uitslagen; openPast: matchen in het verleden zonder uitslag ({ d, h, a })
  function adjustments(matches, official, openPast) {
    if (!official || !official.length) return [];
    const comp = standings(matches, '9999', official.map(r => String(r.teamId))), out = [];
    for (const o of official) {
      const id = String(o.teamId), c = comp.find(r => r.id === id) || { mp: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
      const d = { id, mp: (+o.matchesPlayed || 0) - c.mp, w: (+o.matchesWon || 0) - c.w, d: (+o.matchesDrawn || 0) - c.d, l: (+o.matchesLost || 0) - c.l,
        gf: o.goalsFor == null ? 0 : +o.goalsFor - c.gf, ga: o.goalsAgainst == null ? 0 : +o.goalsAgainst - c.ga, pts: (+o.points || 0) - c.pts };
      if (!d.mp && !d.pts && !d.gf && !d.ga) continue;
      const op = (openPast || []).filter(m => m.h === id || m.a === id).map(m => String(m.d)).sort()[0];
      d.from = op || '0000'; out.push(d);
    }
    return out;
  }
  function streak(matches, team, untilD) {
    const own = matches.filter(m => m.sc && m.sc[0] != null && m.d && String(m.d) <= untilD && (m.h[0] === team || m.a[0] === team)).sort((a, b) => String(b.d).localeCompare(String(a.d)));
    let n = 0;
    for (const m of own) { const home = m.h[0] === team, f = +m.sc[home ? 0 : 1], g = +m.sc[home ? 1 : 0]; if (f > g) n++; else break; }
    return n;
  }

  // ---------- één match ----------
  function article(m, ctx) {
    const name = id => ctx.name(id, id === m.h[0] ? m.h[1] : m.a[1]);
    const H = m.h[0], A = m.a[0], hg = +m.sc[0], ag = +m.sc[1], score = `${hg}-${ag}`;
    const side = t => (t === H ? 'h' : 'a'), team = s => (s === 'h' ? H : A), other = s => (s === 'h' ? 'a' : 'h');
    // doelpunten in volgorde, met tussenstand
    const goals = [];
    for (const pl of m.p) for (const [ty, mi] of pl.e) {
      if (ty === 'goal' || ty === 'penalty') goals.push({ mi: minOf(mi), s: side(pl.t), t: pl.t, n: pl.n, pen: ty === 'penalty', og: false });
      else if (ty === 'owngoal') goals.push({ mi: minOf(mi), s: other(side(pl.t)), t: pl.t, n: pl.n, pen: false, og: true });
    }
    goals.sort((a, b) => a.mi - b.mi);
    let rh = 0, ra = 0; let trailedW = false;
    const W = hg > ag ? 'h' : hg < ag ? 'a' : null;
    for (const g of goals) { if (g.s === 'h') rh++; else ra++; g.st = `${rh}-${ra}`; g.rh = rh; g.ra = ra; if (W && ((W === 'h' && ra > rh) || (W === 'a' && rh > ra))) trailedW = true; }
    const complete = goals.length === hg + ag;
    // wie scoorde hoeveel (zonder eigen doelpunten)
    const cnt = new Map();
    goals.filter(g => !g.og).forEach(g => { const k = g.t + '|' + g.n; const r = cnt.get(k) || { t: g.t, n: g.n, s: g.s, g: 0, mins: [] }; r.g++; r.mins.push(g.mi); cnt.set(k, r); });
    const top = [...cnt.values()].sort((a, b) => b.g - a.g || a.mins[0] - b.mins[0]);
    const best = top[0];
    // winnende goal: het doelpunt waarmee de winnaar op (verliezer + 1) kwam
    let decisive = null;
    if (W && complete) { const need = (W === 'h' ? ag : hg) + 1; decisive = goals.find(g => g.s === W && (W === 'h' ? g.rh : g.ra) === need) || null; }
    const nm = (o) => P(o.t, o.n);
    const tW = W ? T(team(W)) : '', tL = W ? T(team(other(W))) : '';
    const before = ctx.before ? ctx.before(m) : null, leaderBefore = before && before.length && before[0].mp > 0 ? before[0].id : null;
    const vsL = W && leaderBefore === team(other(W)) ? 'leider ' : '';
    // ----- titel -----
    let headline, hero = null, kind = 'plain';
    const hat = top.find(x => x.g >= 3);
    if (hat) {
      hero = hat; kind = 'hattrick';
      const ht = T(hat.t), ho = T(hat.t === H ? A : H), w = W ? team(W) : null;
      const what = hat.g === 3 ? 'Hattrick' : `${hat.g} goals`;
      headline = !W ? `${what} van ${nm(hat)} levert ${ht} een punt op tegen ${ho}` : w === hat.t ? `${what} van ${nm(hat)} bezorgt ${ht} zege tegen ${vsL}${ho}` : `${what} van ${nm(hat)} niet genoeg voor ${ht} tegen ${ho}`;
    } else if (W) {
      const margin = Math.abs(hg - ag), wBest = top.find(x => x.s === W);
      if (margin >= 4) {
        if (wBest && wBest.g >= 2) { hero = wBest; kind = 'brace'; headline = `${nm(wBest)} leidt ${tW} naar ruime zege tegen ${vsL}${tL}`; }
        else headline = `${tW} haalt zwaar uit tegen ${vsL}${tL}`;
      } else if (wBest && wBest.g >= 2) { hero = wBest; kind = 'brace'; headline = `Twee goals van ${nm(wBest)} bezorgen ${tW} zege tegen ${vsL}${tL}`; }
      else if (decisive && !decisive.og) {
        hero = decisive; kind = decisive.mi >= 85 ? 'late' : 'winner';
        headline = trailedW ? `${nm(decisive)} bezorgt ${tW} zege na achterstand tegen ${vsL}${tL}` : kind === 'late' ? `Late goal van ${nm(decisive)} bezorgt ${tW} zege tegen ${vsL}${tL}` : `${nm(decisive)} bezorgt ${tW} zege tegen ${vsL}${tL}`;
      } else if (wBest) { hero = wBest; kind = 'scorer'; headline = `${tW} wint van ${vsL}${tL}`; }
      else headline = trailedW ? `${tW} keert achterstand om tegen ${vsL}${tL}` : `${tW} wint van ${vsL}${tL}`;
    } else {
      const last = goals[goals.length - 1];
      if (hg + ag === 0) headline = `${T(H)} en ${T(A)} blijven op 0-0 steken`;
      else if (complete && last && last.mi >= 85 && last.rh === last.ra && !last.og) { hero = last; kind = 'equalizer'; headline = `Late gelijkmaker van ${nm(last)} redt punt voor ${T(last.t)} tegen ${T(last.t === H ? A : H)}`; }
      else if (best && best.g >= 2) { hero = best; kind = 'brace'; headline = `Twee goals van ${nm(best)} leveren ${T(best.t)} een punt op tegen ${T(best.t === H ? A : H)}`; }
      else headline = `${T(H)} en ${T(A)} delen de punten`;
    }
    // ----- eerste zin (ook beschrijving voor Google) -----
    const day = dayOf(m.d);
    const paras = [];
    let lead;
    if (W) {
      const wHome = W === 'h';
      lead = wHome ? `${T(H)} won ${day} thuis met ${score} van ${T(A)}.` : `${T(A)} won ${day} met ${score} op het veld van ${T(H)}.`;
    } else lead = hg + ag === 0 ? `${T(H)} en ${T(A)} kwamen ${day} niet tot scoren: 0-0.` : `${T(H)} en ${T(A)} speelden ${day} ${score} gelijk.`;
    if (hero) {
      const tn = T(hero.t);
      if (kind === 'hattrick') lead += ` ${nm(hero)} van ${tn} scoorde ${hero.g} keer (${hero.mins.map(x => x + "'").join(', ')}).`;
      else if (kind === 'brace') lead += ` ${nm(hero)} van ${tn} scoorde twee keer (${hero.mins.map(x => x + "'").join(' en ')}).`;
      else if (kind === 'equalizer') lead += ` ${nm(hero)} van ${tn} maakte in de ${ord(hero.mi)} minuut de gelijkmaker.`;
      else if (kind === 'scorer') lead += ` ${nm(hero)} scoorde voor ${tn} (${hero.mins.map(x => x + "'").join(', ')}).`;
      else if (hg + ag === 1) lead += ` ${nm(hero)} van ${tn} maakte in de ${ord(hero.mi)} minuut het enige doelpunt van de match.`;
      else lead += ` ${nm(hero)} van ${tn} maakte in de ${ord(hero.mi)} minuut het winnende doelpunt${hero.pen ? ' vanop de stip' : ''}.`;
    }
    // ----- verloop -----
    if (goals.length && goals.length <= 8) {
      const s = []; let lh = 0, la = 0;
      goals.forEach((g, i) => {
        const same = i > 0 && !g.og && !goals[i - 1].og && goals[i - 1].n === g.n && goals[i - 1].t === g.t;
        const who = g.og ? `een eigen doelpunt van ${nm(g)}` : same ? 'hij' + (g.pen ? ' vanop de stip' : '') : nm(g) + (g.pen ? ' vanop de stip' : '');
        const tg = T(team(g.s)), lead0 = (g.s === 'h' ? lh - la : la - lh); // voorsprong van de scorende ploeg vóór deze goal
        let x;
        if (i === 0) x = g.og ? `${cap(who)} bracht ${tg} in de ${ord(g.mi)} minuut op voorsprong (${g.st}).` : `${cap(who)} opende in de ${ord(g.mi)} minuut de score (${g.st}).`;
        else if (lead0 === -1) x = `${cap(who)} zorgde in de ${ord(g.mi)} minuut voor de gelijkmaker (${g.st}).`;
        else if (lead0 === 0) x = `In de ${ord(g.mi)} minuut bracht ${who} ${tg} op voorsprong (${g.st}).`;
        else if (lead0 > 0) x = `${cap(who)} maakte er ${g.st} van (${g.mi}').`;
        else x = `${cap(who)} deed in de ${ord(g.mi)} minuut iets terug voor ${tg} (${g.st}).`;
        s.push(x); if (g.s === 'h') lh++; else la++;
      });
      paras.push(s.join(' '));
    } else if (goals.length > 8) {
      const by = sd => top.filter(x => x.s === sd).map(x => x.g > 1 ? `${nm(x)} (${x.g})` : nm(x)).join(', ');
      paras.push(`Doelpuntenmakers bij ${T(H)}: ${by('h') || 'geen'}. Bij ${T(A)}: ${by('a') || 'geen'}.`);
    }
    if (!complete && hg + ag > 0) paras.push('Niet alle doelpunten staan op het digitale wedstrijdblad.');
    // ----- kaarten -----
    const reds = [], yel = [];
    for (const pl of m.p) for (const [ty, mi] of pl.e) { if (ty === 'red' || ty === 'yellowred') reds.push({ t: pl.t, n: pl.n, mi: minOf(mi), two: ty === 'yellowred' }); else if (ty === 'yellow') yel.push(pl); }
    const cards = [];
    reds.sort((a, b) => a.mi - b.mi).forEach(r => cards.push(`${nm(r)} (${T(r.t)}) ${r.two ? 'kreeg zijn tweede gele kaart' : 'kreeg rood'} in de ${ord(r.mi)} minuut.`));
    if (yel.length) cards.push(`Er ${yel.length === 1 ? 'werd 1 gele kaart' : `werden ${yel.length} gele kaarten`} getrokken${ctx.ref && ctx.ref(m) ? ` door scheidsrechter ${ctx.ref(m)}` : ''}.`);
    if (cards.length) paras.push(cards.join(' '));
    // ----- klassement -----
    if (ctx.after) {
      const after = ctx.after(m), row = id => after.find(r => r.id === id);
      const ctxs = [];
      const say = (id, verb) => { const r = row(id); if (!r) return; const st = streak(ctx.all || [], id, String(m.d)); ctxs.push(`${T(id)} ${verb} ${r.pos === 1 ? 'leider' : ord(r.pos)} met ${r.pts} punten${st >= 3 && (W && team(W) === id) ? `, na de ${ordw(st)} zege op rij` : ''}.`); };
      if (W) { say(team(W), 'staat nu'); say(team(other(W)), 'staat'); } else { say(H, 'staat'); say(A, 'staat'); }
      if (ctxs.length) paras.push(ctxs.join(' '));
    }
    // ----- opstellingen -----
    const line = sid => {
      const ps = m.p.filter(p => p.t === sid);
      const start = ps.filter(p => p.s), inn = ps.filter(p => !p.s && p.e.some(e => e[0] === 'in')), bench = ps.filter(p => !p.s && !p.e.some(e => e[0] === 'in'));
      return { start, inn, bench };
    };
    const tags = []; const seen = new Set();
    const tag = p => { const k = p.t + '|' + p.n; if (!seen.has(k) && p.n) { seen.add(k); tags.push({ t: p.t, n: p.n }); } };
    goals.forEach(g => tag(g)); m.p.filter(p => p.s || p.e.some(e => e[0] === 'in')).forEach(tag);
    const path = `nieuws/${ctx.reeksSlug}/${String(m.d).slice(0, 10)}-${slug(ctx.name(H, m.h[1]))}-${slug(ctx.name(A, m.a[1]))}-${m.id}.html`;
    return { id: m.id, d: m.d, h: H, a: A, hg, ag, headline, lead, paras, goals, reds, lineup: { h: line(H), a: line(A) }, tags, kind, hero, path, week: monday(m.d) };
  }
  const cap = s => s.charAt(0) === '\u0001' || s.charAt(0) === '\u0003' ? s : s.charAt(0).toUpperCase() + s.slice(1);

  // ---------- één week in een reeks ----------
  function week(mon, matches, ctx) {
    const sun = addDays(mon, 6), inWeek = matches.filter(m => m.d && monday(m.d) === mon && m.sc && m.sc[0] != null).sort((a, b) => String(a.d).localeCompare(String(b.d)));
    const beforeT = standings(ctx.all, addDays(mon, -1) + 'T99', ctx.teams, ctx.adjust), afterT = standings(ctx.all, sun + 'T99', ctx.teams, ctx.adjust);
    const actx = Object.assign({}, ctx, { before: m => standings(ctx.all, String(m.d).slice(0, 10) + 'T00', ctx.teams, ctx.adjust), after: m => standings(ctx.all, String(m.d).slice(0, 10) + 'T99', ctx.teams, ctx.adjust) });
    const items = inWeek.map(m => article(m, actx));
    const goals = items.reduce((s, x) => s + x.hg + x.ag, 0);
    const lb = beforeT.find(r => r.mp > 0) ? beforeT[0] : null, la = afterT[0];
    const big = items.filter(x => Math.abs(x.hg - x.ag) >= 4).sort((a, b) => Math.abs(b.hg - b.ag) - Math.abs(a.hg - a.ag))[0];
    const hat = items.find(x => x.kind === 'hattrick');
    const rs = ctx.reeksShort || ctx.reeks;
    let headline;
    if (lb && la && la.id !== lb.id && la.pos === 1 && !(afterT[1] && afterT[1].pos === 1)) headline = `${T(la.id)} nieuwe leider in ${rs}`;
    else if (hat) headline = hat.headline;
    else if (big) headline = big.headline;
    else if (la && la.mp) headline = `${T(la.id)} blijft leider in ${rs}`;
    else headline = items[0] ? items[0].headline : `Speeldag in ${rs}`;
    const intro = [];
    if (items.length) intro.push(`Er vielen ${goals} goals in ${items.length} ${items.length === 1 ? 'match' : 'matchen'}${items.length > 1 ? ` (gemiddeld ${String((goals / items.length).toFixed(1)).replace('.', ',')} per match)` : ''}.`);
    if (lb && la && la.id !== lb.id && la.pos === 1) intro.push(`${T(lb.id)} is de leiding kwijt aan ${T(la.id)}.`);
    else if (la && la.mp) intro.push(`${T(la.id)} blijft leider met ${la.pts} punten.`);
    if (big && (!hat || big !== hat)) intro.push(`De grootste zege was voor ${T(big.hg > big.ag ? big.h : big.a)}: ${big.hg}-${big.ag}.`);
    // topscorers van de week
    const sc = new Map();
    items.forEach(x => x.goals.filter(g => !g.og).forEach(g => { const k = g.t + '|' + g.n; const r = sc.get(k) || { t: g.t, n: g.n, g: 0 }; r.g++; sc.set(k, r); }));
    const topW = [...sc.values()].sort((a, b) => b.g - a.g || a.n.localeCompare(b.n));
    const tags = []; const seen = new Set(); items.forEach(x => x.goals.forEach(g => { const k = g.t + '|' + g.n; if (!seen.has(k)) { seen.add(k); tags.push({ t: g.t, n: g.n }); } }));
    const prevPos = new Map(beforeT.map(r => [r.id, r.pos]));
    return { mon, sun, label: weekLabel(mon), headline, intro, items, table: afterT, prevPos, topW, tags, path: `nieuws/${ctx.reeksSlug}/week-${mon}.html` };
  }
  function weeks(matches) { return [...new Set(matches.filter(m => m.d && m.sc && m.sc[0] != null).map(m => monday(m.d)))].sort().reverse(); }

  // ---------- tekst met markeringen omzetten ----------
  function render(s, link) { // link: { p(t, n) -> html, team(id) -> html }
    return escH(s).replace(/\u0001([^\u0002]*)\u0002([^\u0001]*)\u0001/g, (x, t, n) => link.p(t, n)).replace(/\u0003([^\u0003]*)\u0003/g, (x, id) => link.team(id));
  }
  function plain(s, name) { return String(s).replace(/\u0001([^\u0002]*)\u0002([^\u0001]*)\u0001/g, (x, t, n) => n).replace(/\u0003([^\u0003]*)\u0003/g, (x, id) => name(id)); }

  // ---------- vindbare pagina's (update.html) ----------
  const CSS = 'body{margin:0;font:17px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#eef1f7;background:#0a0f1c}a{color:#ff6b7c}main a{color:inherit;text-decoration-color:rgba(255,77,97,.7);text-underline-offset:3px}main a:hover{color:#ff6b7c}' +
    'header{background:#121a2b;border-bottom:1px solid #222c42;padding:14px max(5vw,16px)}header a{font-weight:900;font-size:20px;color:#eef1f7;text-decoration:none}header a span{color:#ff4d61}' +
    'main{max-width:820px;margin:0 auto;padding:26px max(5vw,16px)}h1{font-size:clamp(28px,5vw,40px);line-height:1.12;margin:6px 0 14px}h2{margin:30px 0 10px;font-size:22px}h3{margin:18px 0 6px;font-size:18px}' +
    '.kick{color:#ff4d61;font-weight:700;margin:0;font-size:15px}.crumb{font-size:14px;color:#94a0b8;margin-bottom:6px}.crumb a{color:#94a0b8}' +
    '.box{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;background:#121a2b;border:1px solid #222c42;border-radius:16px;padding:16px;margin:16px 0;text-align:center;font-weight:800}' +
    '.box .sc{font-size:38px;font-weight:900;letter-spacing:.02em}.lead{font-size:19px;font-weight:600}' +
    'ol,ul{background:#121a2b;border:1px solid #222c42;border-radius:12px;padding:10px 10px 10px 34px}li{padding:4px 0}' +
    '.lu{display:grid;grid-template-columns:1fr 1fr;gap:14px}.lu div{background:#121a2b;border:1px solid #222c42;border-radius:12px;padding:10px 12px;font-size:15px}.lu b{display:block;margin-bottom:4px}' +
    '.tags{display:flex;flex-wrap:wrap;gap:8px}main .tags a{background:#18213a;border:1px solid #2a3550;border-radius:999px;padding:5px 12px;color:#eef1f7;text-decoration:none;font-size:14px}' +
    'main a.btn{display:inline-block;background:#e0213a;color:#fff;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:12px;margin:10px 0}.note{color:#94a0b8;font-size:14px}' +
    '.card{background:#121a2b;border:1px solid #222c42;border-radius:14px;padding:12px 14px;margin:10px 0}.card h3{margin:2px 0 4px}.card h3 a{text-decoration:none}.card p{margin:4px 0;color:#c9d1e2}' +
    'table{width:100%;border-collapse:collapse;background:#121a2b;border:1px solid #222c42;border-radius:12px;overflow:hidden;font-size:15px}th,td{padding:7px 9px;border-bottom:1px solid #222c42;text-align:left}th{background:#18213a;color:#94a0b8;font-size:13px}td.n,th.n{text-align:right}' +
    'footer{color:#94a0b8;font-size:14px;padding:24px max(5vw,16px);border-top:1px solid #222c42;background:#0d1424}@media(max-width:560px){.lu{grid-template-columns:1fr}}';
  function page(o) {
    const ld = o.ld ? `<script type="application/ld+json">${JSON.stringify(o.ld).replace(/</g, '\\u003c')}</script>\n` : '';
    return `<!DOCTYPE html>\n<html lang="nl-BE">\n<head>\n<meta charset="utf-8">\n<meta name="color-scheme" content="dark">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${escH(o.title)}</title>\n` +
      `<meta name="description" content="${escH(o.desc)}">\n<link rel="canonical" href="${escH(o.url)}">\n<meta property="og:type" content="${o.article ? 'article' : 'website'}">\n<meta property="og:site_name" content="Matchday Belgium">\n` +
      `<meta property="og:title" content="${escH(o.title)}">\n<meta property="og:description" content="${escH(o.desc)}">\n<meta property="og:url" content="${escH(o.url)}">\n` +
      (o.article ? `<meta property="article:published_time" content="${escH(o.article)}">\n` : '') + (o.keywords ? `<meta name="keywords" content="${escH(o.keywords)}">\n` : '') +
      `<link rel="icon" href="${o.icon || ''}">\n<link rel="stylesheet" href="${escH(o.home)}nieuws/nieuws.css">\n${ld}</head>\n<body>\n<header><a href="${escH(o.home)}">Matchday <span>Belgium</span></a></header>\n<main>\n${o.body}\n</main>\n` +
      `<footer>Automatisch verslag op basis van de digitale wedstrijdbladen van de RBFA. Kloppen er gegevens niet, dan staan ze zo op het wedstrijdblad.${o.date ? ` Bijgewerkt op ${escH(o.date)}.` : ''}</footer>\n</body>\n</html>\n`;
  }
  // series: { id, name, lvl }, matches: compact met sc, opt: { base, season, date, rankNames: Map(id -> naam), icon, levelName, todayIso, weeks: [maandagen om te maken] }
  function buildSeries(series, matches, opt) {
    const base = opt.base, rsl = slug(series.name), files = [], urls = [];
    const full = opt.rankNames || new Map();
    const nm = (id, fb) => teamName(full.get(String(id)) || fb || '');
    const teams = [...new Set(matches.flatMap(m => [m.h[0], m.a[0]]))];
    const fallback = new Map(); matches.forEach(m => { fallback.set(m.h[0], m.h[1]); fallback.set(m.a[0], m.a[1]); });
    const name = (id, fb) => nm(id, fb || fallback.get(id));
    const ctx = { name, all: matches, teams, reeks: series.name, reeksShort: series.name, reeksSlug: rsl, adjust: opt.adjust || [] };
    const prof = (t, n) => `${base}#speler/${encodeURIComponent(series.id)}/${encodeURIComponent(t)}/${encodeURIComponent(n)}`;
    const teamFile = id => `${base}ploeg/${slug(full.get(String(id)) || fallback.get(id) || 'ploeg') || 'ploeg'}-${id}.html`;
    const link = { p: (t, n) => `<a href="${escH(prof(t, n))}">${escH(n)}</a>`, team: id => `<a href="${escH(teamFile(id))}">${escH(name(id))}</a>` };
    const txt = s => plain(s, id => name(id));
    const all = weeks(matches), want = new Set(opt.weeks || all);
    const crumb = `<div class="crumb"><a href="${escH(base)}nieuws/">Nieuws</a> › <a href="${escH(base)}nieuws/${rsl}/">${escH(series.name)}</a></div>`;
    const out = { weeks: [] };
    for (const mon of all) {
      const w = week(mon, matches, ctx);
      out.weeks.push({ mon, headline: txt(w.headline), path: w.path, n: w.items.length });
      w.items.forEach(a => urls.push(base + a.path)); urls.push(base + w.path);
      if (!want.has(mon)) continue;
      // artikels
      for (const a of w.items) {
        const url = base + a.path, title = txt(a.headline), desc = txt(a.lead).slice(0, 300);
        const ln = sid => { const L = a.lineup[sid], f = p => link.p(p.t, p.n) + p.e.filter(e => e[0] === 'out').map(e => ` (${minOf(e[1])}' eruit)`).join('');
          return `<div><b>${link.team(sid === 'h' ? a.h : a.a)}</b>${L.start.map(f).join(', ') || '<span class="note">Geen opstelling op het wedstrijdblad</span>'}` +
            (L.inn.length ? `<br><span class="note">Ingevallen:</span> ${L.inn.map(p => link.p(p.t, p.n) + p.e.filter(e => e[0] === 'in').map(e => ` (${minOf(e[1])}')`).join('')).join(', ')}` : '') +
            (L.bench.length ? `<br><span class="note">Niet ingevallen:</span> ${L.bench.map(p => link.p(p.t, p.n)).join(', ')}` : '') + '</div>'; };
        const body = crumb + `<p class="kick">${escH(series.name)} · ${escH(dayOf(a.d))} ${escH(dateLong(a.d))}</p>\n<h1>${render(a.headline, link)}</h1>\n` +
          `<div class="box"><div>${link.team(a.h)}</div><div class="sc">${a.hg}-${a.ag}</div><div>${link.team(a.a)}</div></div>\n` +
          `<p class="lead">${render(a.lead, link)}</p>\n` + a.paras.map(p => `<p>${render(p, link)}</p>`).join('\n') +
          (a.goals.length ? `\n<h2>Doelpunten</h2>\n<ol>${a.goals.map(g => `<li>${g.mi}' · ${g.st} · ${link.p(g.t, g.n)}${g.pen ? ' (penalty)' : ''}${g.og ? ' (eigen doelpunt)' : ''}</li>`).join('')}</ol>` : '') +
          `\n<h2>Opstellingen</h2>\n<div class="lu">${ln('h')}${ln('a')}</div>\n` +
          (a.tags.length ? `<h2>Spelers in dit verslag</h2>\n<div class="tags">${a.tags.map(p => link.p(p.t, p.n)).join('')}</div>\n` : '') +
          `<p><a class="btn" href="${escH(base)}#wedstrijd/${encodeURIComponent(a.id)}">Bekijk het volledige wedstrijdblad</a></p>\n<p><a href="${escH(base + w.path)}">Alle uitslagen van de week van ${escH(w.label)}</a> · <a href="${escH(base)}reeks/${rsl}.html">Klassement en topscorers ${escH(series.name)}</a></p>`;
        const names = a.tags.map(p => p.n);
        files.push({ path: a.path, content: page({ title: `${title} | Matchday Belgium`, desc, url, home: base, icon: opt.icon, date: '', article: String(a.d).slice(0, 19), keywords: [name(a.h), name(a.a), series.name, ...names.slice(0, 20)].join(', '), body,
          ld: { '@context': 'https://schema.org', '@type': 'NewsArticle', headline: title.slice(0, 110), description: desc, datePublished: String(a.d).slice(0, 19), dateModified: String(a.d).slice(0, 19), inLanguage: 'nl-BE', mainEntityOfPage: url,
            author: { '@type': 'Organization', name: 'Matchday Belgium', url: base }, publisher: { '@type': 'Organization', name: 'Matchday Belgium', url: base },
            about: { '@type': 'SportsEvent', name: `${name(a.h)} - ${name(a.a)}`, startDate: String(a.d).slice(0, 19), homeTeam: { '@type': 'SportsTeam', name: name(a.h) }, awayTeam: { '@type': 'SportsTeam', name: name(a.a) } },
            mentions: a.tags.slice(0, 40).map(p => ({ '@type': 'Person', name: p.n })) } }) });
      }
      // weekoverzicht
      const url = base + w.path, title = `${txt(w.headline)}: ${series.name}, week van ${w.label}`;
      const body = crumb + `<p class="kick">${escH(series.name)} · week van ${escH(w.label)}</p>\n<h1>${render(w.headline, link)}</h1>\n<p class="lead">${w.intro.map(s => render(s, link)).join(' ')}</p>\n` +
        `<h2>Alle matchen</h2>\n` + w.items.map(a => `<div class="card"><h3><a href="${escH(base + a.path)}">${escH(txt(a.headline))}</a></h3><p><b>${escH(name(a.h))} ${a.hg}-${a.ag} ${escH(name(a.a))}</b></p><p>${render(a.lead, link)}</p></div>`).join('\n') +
        (w.topW.length ? `\n<h2>Doelpuntenmakers van de week</h2>\n<ul>${w.topW.slice(0, 20).map(r => `<li>${link.p(r.t, r.n)} (${escH(name(r.t))}): ${r.g} ${r.g === 1 ? 'goal' : 'goals'}</li>`).join('')}</ul>` : '') +
        `\n<h2>Klassement na deze week</h2>\n<table><thead><tr><th>#</th><th>Ploeg</th><th class="n">M</th><th class="n">Ptn</th><th class="n">DS</th></tr></thead><tbody>${w.table.filter(r => r.mp).map(r => { const pp = w.prevPos.get(r.id), d = pp && pp !== r.pos ? (pp > r.pos ? ` <span class="note">▲${pp - r.pos}</span>` : ` <span class="note">▼${r.pos - pp}</span>`) : ''; return `<tr><td>${r.pos}${d}</td><td>${link.team(r.id)}</td><td class="n">${r.mp}</td><td class="n"><b>${r.pts}</b></td><td class="n">${r.gf - r.ga > 0 ? '+' : ''}${r.gf - r.ga}</td></tr>`; }).join('')}</tbody></table>\n` +
        `<p class="note">Klassement berekend uit de uitslagen (3 punten per zege), aangevuld met wat het officiële klassement extra telt (bv. forfaits).</p>\n` +
        (w.tags.length ? `<h2>Spelers in dit overzicht</h2>\n<div class="tags">${w.tags.map(p => link.p(p.t, p.n)).join('')}</div>\n` : '') +
        `<p><a class="btn" href="${escH(base)}?reeks=${encodeURIComponent(series.id)}#r-nieuws">Bekijk alles live op Matchday Belgium</a></p>`;
      files.push({ path: w.path, content: page({ title: `${title} | Matchday Belgium`, desc: plain(w.intro.join(' '), id => name(id)).slice(0, 300) || title, url, home: base, icon: opt.icon, date: '', body, keywords: [series.name, ...w.tags.slice(0, 20).map(p => p.n)].join(', ') }) });
    }
    // overzicht van de reeks
    const iurl = `${base}nieuws/${rsl}/`;
    files.push({ path: `nieuws/${rsl}/index.html`, content: page({ title: `Nieuws ${series.name} ${opt.season}: verslagen per week | Matchday Belgium`, desc: `Alle matchverslagen en weekoverzichten van ${series.name} (${opt.levelName || ''}) in seizoen ${opt.season}.`, url: iurl, home: base, icon: opt.icon, date: opt.date,
      body: `<div class="crumb"><a href="${escH(base)}nieuws/">Nieuws</a></div><p class="kick">${escH(opt.levelName || '')} · seizoen ${escH(opt.season)}</p>\n<h1>Nieuws ${escH(series.name)}</h1>\n` +
        out.weeks.map(w => `<div class="card"><p class="note">Week van ${escH(weekLabel(w.mon))} · ${w.n} ${w.n === 1 ? 'match' : 'matchen'}</p><h3><a href="${escH(base + w.path)}">${escH(w.headline)}</a></h3></div>`).join('\n') }) });
    urls.push(iurl);
    out.files = files; out.urls = urls; out.slug = rsl; out.latest = out.weeks[0] || null;
    return out;
  }
  function buildIndex(list, opt) { // list: [{ series, latest, slug }]
    const base = opt.base, byLv = {};
    list.filter(x => x.latest).forEach(x => (byLv[x.series.lvl] = byLv[x.series.lvl] || []).push(x));
    const body = `<p class="kick">Seizoen ${escH(opt.season)}</p>\n<h1>Nieuws uit alle reeksen</h1>\n<p>Elke week automatisch: per match een verslag met de doelpuntenmakers, en per reeks een weekoverzicht met het klassement.</p>\n` +
      Object.keys(byLv).sort().map(l => `<h2>${escH(opt.levels[l] || '')}</h2>\n` + byLv[l].map(x => `<div class="card"><p class="note"><a href="${escH(base)}nieuws/${x.slug}/">${escH(x.series.name)}</a> · week van ${escH(weekLabel(x.latest.mon))}</p><h3><a href="${escH(base + x.latest.path)}">${escH(x.latest.headline)}</a></h3></div>`).join('\n')).join('\n');
    return { path: 'nieuws/index.html', url: base + 'nieuws/', content: page({ title: `Voetbalnieuws amateurvoetbal België ${opt.season}: verslagen per reeks | Matchday Belgium`, desc: 'Automatische matchverslagen en weekoverzichten van alle Belgische reeksen van 1e Afdeling tot 4e Provinciaal.', url: base + 'nieuws/', home: base, icon: opt.icon, date: opt.date, body }) };
  }

  return { teamName, standings, adjustments, article, week, weeks, monday, weekLabel, dateLong, dayOf, render, plain, slug, buildSeries, buildIndex, CSS };
})();
if (typeof module !== 'undefined') module.exports = News;
