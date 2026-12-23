/* Dash Perpétuo 4blue: metas, aba Vendas do PER, vendas após a compra do Pro Labore e caminho do lead. */
'use strict';
const SR_NOME = {mdl: 'MDL', ilu: 'Iluminismo', plr: 'Pro Labore & PLR'};
const fDia = d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '—';
const fMeta = v => v == null ? '—' : new Intl.NumberFormat('pt-BR', {maximumFractionDigits: v < 10 ? 1 : 0}).format(v);
const plural = (n, um, varios) => fNUM(n) + ' ' + (n === 1 ? um : varios);

/* ================= metas ================= */
/* Metas salvas no painel; META_CPL e META_CPA das Propriedades valem quando não há meta salva. */
function metasDe(k) {
  const d = (MEMO[k] && MEMO[k].d) || {}, g = Object.assign({}, d.targets), c = (d.config && d.config.metas) || {};
  if (!g.cpl && c.cpl) g.cpl = c.cpl;
  if (!g.cpa && c.cpa) g.cpa = c.cpa;
  ['vendasMes', 'fatMes', 'posVendasMes', 'posFatMes'].forEach(x => { g[x] = g[x] || 0; });
  return g;
}
/* Quantos meses cabem no período: dias de cada mês ÷ tamanho do mês. A meta mensal é multiplicada por isso. */
function mesesDe(a, b) {
  if (!a || !b || a > b) return 0;
  let t = 0;
  for (let y = +a.slice(0, 4), m = +a.slice(5, 7); ; ) {
    const dias = new Date(Date.UTC(y, m, 0)).getUTCDate(), ch = y + '-' + String(m).padStart(2, '0');
    const i = a.slice(0, 7) === ch ? +a.slice(8, 10) : 1, f = b.slice(0, 7) === ch ? +b.slice(8, 10) : dias;
    t += (f - i + 1) / dias;
    if (b.slice(0, 7) <= ch) return t;
    if (++m > 12) { m = 1; y++; }
  }
}
/* inv = menor é melhor. "Perto" = até 10% fora da meta. */
function estadoMeta(v, meta, inv) {
  if (!(meta > 0) || v == null) return null;
  if (inv ? v <= meta : v >= meta) return 'ok';
  return (inv ? v <= meta * 1.1 : v >= meta * .9) ? 'perto' : 'fora';
}
const META_TXT = {ok: 'Na meta', perto: 'Perto da meta', fora: 'Fora da meta'};
function tagMeta(v, meta, inv, fmt, tipo) {
  if (!(meta > 0)) return '';
  const e = estadoMeta(v, meta, inv);
  return '<div class="kmeta ' + (e || '') + '"><i></i><span>' + (e ? '<b>' + META_TXT[e] + '</b> · ' : '') + (tipo === 'taxa' ? 'taxa ' : '') + (inv ? 'até ' : 'mín. ') + esc(fmt(meta)) + '</span></div>';
}
function barraMeta(nome, v, meta, inv, fmt, dica) {
  if (!(meta > 0)) return '';
  const e = estadoMeta(v, meta, inv), max = Math.max(v || 0, meta) * 1.15, cls = e === 'fora' ? 'over' : e || '';
  return '<div class="tgoal" title="' + esc((e ? META_TXT[e] + '. ' : '') + dica) + '"><div class="tg-row"><span class="tg-label">' + esc(nome) + '</span><b>' + esc(fmt(v)) + '</b><span class="tg-of">/ ' + esc(fmt(meta)) + '</span><span class="tg-st ' + cls + '">' + (v == null ? '—' : Math.round(v / meta * 100) + '%') + '</span></div>' +
    '<div class="tg-bar"><i class="' + cls + '" style="width:' + ((v || 0) / max * 100).toFixed(1) + '%"></i><u style="left:' + (meta / max * 100).toFixed(1) + '%"></u></div></div>';
}
function renderGoals() {
  const el = $('goals'), G = metasDe(S.prod), noPer = 'Período e filtros selecionados.', prop = 'Meta mensal proporcional ao período selecionado.';
  let h = '';
  if (S.prod === 'plr') {
    const {de, ate} = vRange(), M = mesesDe(de, ate);
    if (S.pos === 'pos') {
      const r = posResumo();
      h = barraMeta('Vendas após', r.vendas, G.posVendasMes * M, false, fMeta, prop) + barraMeta('Fat. após', r.fat, G.posFatMes * M, false, fBRL, prop);
    } else {
      const t = vSum(VS.rows.filter(r => vIn(r, de, ate))), T = vSumDias(de, ate);
      h = barraMeta('CPA', div(t.s, T.n), G.cpa, true, fBRL, noPer) + barraMeta('Vendas', T.n, G.vendasMes * M, false, fMeta, prop) + barraMeta('Faturamento', T.r, G.fatMes * M, false, fBRL, prop) +
        barraMeta('ROAS', div(T.r, t.s), G.roas, false, fX, noPer) + barraMeta('Conv. página', div(t.vn, t.v), G.pageConversion, false, fPCT, noPer);
    }
  } else if (S.prod !== 'ven') {
    const t = sum(S.filtered), m = metrics(t), M = mesesDe($('since').value, $('until').value);
    if (S.vis === 'com') h = barraMeta('Vendas', t.f, G.vendasMes * M, false, fMeta, prop) + barraMeta('Faturamento', t.fv, G.fatMes * M, false, fBRL, prop) + barraMeta('ROI', m.roas, G.roas, false, fX, noPer);
    else {
      const c = (S.config && S.config.metas) || {};
      h = barraMeta('CPL', m.cpl, G.cpl, true, fBRL, noPer) + barraMeta('Custo MQL', m.mqlCost, G.mqlCost, true, fBRL, noPer) + barraMeta('Taxa MQL', m.mqlRate, G.mqlRate, false, fPCT, noPer) +
        barraMeta('Leads', sum(S.rows).l + sumBase('', '').l, c.leads, false, fNUM, 'Campanha inteira: leads de anúncio + base. Ignora os filtros.');
    }
  }
  el.hidden = !h; el.innerHTML = h;
}
const METAS_CAMPOS = {
  lead: [['Aquisição'], ['cpl', 'CPL máximo (R$)'], ['mqlCost', 'Custo por MQL máximo (R$)'], ['mqlRate', 'Taxa de MQL mínima (%)', 1], ['ctr', 'CTR mínimo (%)', 1], ['pageConversion', 'Conversão da página mínima (%)', 1], ['connectRate', 'Connect Rate mínimo (%)', 1], ['minSpend', 'Gasto mínimo para avaliar (R$)'],
    ['Comercial'], ['vendasMes', 'Vendas por mês'], ['fatMes', 'Faturamento por mês (R$)'], ['roas', 'ROI mínimo (x)']],
  venda: [['Vendas do curso'], ['vendasMes', 'Vendas por mês'], ['fatMes', 'Faturamento por mês (R$)'], ['cpa', 'CPA máximo (R$)'], ['roas', 'ROAS mínimo (x)'], ['pageConversion', 'Conversão da página mínima (%)', 1], ['ctr', 'CTR mínimo (%)', 1], ['connectRate', 'Connect Rate mínimo (%)', 1],
    ['Vendas após a compra'], ['posVendasMes', 'Vendas por mês'], ['posFatMes', 'Faturamento por mês (R$)']]
};
function openGoals() {
  requireAuth(() => {
    const P = PRODS[S.prod], g = metasDe(S.prod);
    if (!METAS_CAMPOS[P.tipo]) return;
    if (!(MEMO[S.prod] && MEMO[S.prod].d)) { alert('Espere os dados carregarem para editar as metas.'); return; }
    $('goalTitle').textContent = 'Metas · ' + P.label;
    $('goalSub').textContent = 'Deixe em branco o que não tiver meta. As metas por mês são ajustadas ao período que estiver selecionado no painel.';
    $('goalGrid').innerHTML = METAS_CAMPOS[P.tipo].map(([k, nome, pct]) => !nome ? '<h3 class="goal-sec">' + k + '</h3>' :
      '<div class="field"><label for="g_' + k + '">' + nome + '</label><input id="g_' + k + '" data-meta="' + k + '" data-pct="' + (pct || '') + '" type="number" min="0" step="any" value="' + (g[k] ? Number((g[k] * (pct ? 100 : 1)).toFixed(4)) : '') + '"></div>').join('');
    $('goalErr').textContent = ''; $('goalModal').hidden = false;
  });
}
async function saveGoals() {
  const b = $('goalSave'), k = S.prod, p = {};
  $('goalGrid').querySelectorAll('[data-meta]').forEach(i => { p[i.dataset.meta] = Number(i.value || 0) / (i.dataset.pct ? 100 : 1); });
  b.disabled = true; b.textContent = 'Salvando...';
  try {
    const t = await rpc('saveTargets', p, k);
    if (MEMO[k] && MEMO[k].d) MEMO[k].d.targets = t;
    $('goalModal').hidden = true; loadHistory();
    if (S.prod === k) { S.targets = t; if (k === 'plr') renderSales(); else renderAll(); }
  } catch (e) { $('goalErr').textContent = e.message; }
  finally { b.disabled = false; b.textContent = 'Salvar metas'; }
}

/* ================= vendas sem rastreio (cards do Comercial) ================= */
function semRastreio() {
  const a = $('since').value, b = $('until').value, q = norm($('campSearch').value), set = $('adsetFilter').value, ad = $('adFilter').value, pg = $('pageFilter').value;
  // Com filtro de campanha, público, anúncio ou página, só conta a venda que bate com o filtro.
  const l = (S.vendas || []).filter(v => !v.rs && vIn(v, a, b) && (!q || norm(v.c).indexOf(q) > -1) && (!set || v.a === set) && (!ad || v.n === ad) && !pg);
  return {n: l.length, v: l.reduce((t, x) => t + (x.v || 0), 0)};
}
function abrirNaoRastreadas(k) {
  const a = $('since').value, b = $('until').value;
  setProduto('ven');
  $('nSince').value = a; $('nUntil').value = b; $('nProd').value = k; $('nRs').value = 'nao'; marcarPreset('');
}

/* ================= aba Vendas do PER ================= */
const VEN = {itens: [], meta: [], erros: [], active: null, busy: false, max: 50, lista: [], autoA: '', autoB: ''};
function venDias() { return VEN.itens.map(x => x.d).concat(VEN.meta.map(x => x.d)).filter(Boolean).sort(); }
async function loadVen() {
  if (VEN.busy) return;
  VEN.busy = true; $('refreshBtn').disabled = true; $('loading').hidden = false;
  const forcar = S.forcar === true; S.forcar = false;
  try {
    const rs = await Promise.all(PRODS_DADOS.map(k => fetchProd(k, forcar).then(d => ({k, d}), e => ({k, e}))));
    if (S.prod !== 'ven' || !S.user) return;
    VEN.itens = []; VEN.meta = []; VEN.erros = [];
    rs.forEach(({k, d, e}) => {
      if (e) { VEN.erros.push(SR_NOME[k] + ': ' + e.message); return; }
      S.config = d.config; if (d.active) VEN.active = d.active;
      (d.vendas || []).forEach(v => VEN.itens.push(Object.assign({k}, v)));
      (d.rows || []).forEach(r => { if (r.s) VEN.meta.push({k, d: r.d, s: r.s}); });
      if (d.diagnostics && d.diagnostics.crm && d.diagnostics.crm.erro) VEN.erros.push(SR_NOME[k] + ': ' + d.diagnostics.crm.erro);
      $('updated').innerHTML = 'Planilhas lidas<br>' + esc(d.updatedAt);
    });
    VEN.itens.sort((a, b) => (b.d || '').localeCompare(a.d || '') || (b.v || 0) - (a.v || 0));
    const dias = venDias().sort(), a = dias[0] || '', b = dias[dias.length - 1] || '';
    if (!$('nSince').value || $('nSince').value === VEN.autoA) $('nSince').value = a;
    if (!$('nUntil').value || $('nUntil').value === VEN.autoB) $('nUntil').value = b;
    VEN.autoA = a; VEN.autoB = b;
    renderVen();
  } finally {
    VEN.busy = false; $('refreshBtn').disabled = false; $('loading').hidden = true;
    if (S.prod !== 'ven' && S.user) reloadCurrent();
  }
}
function venFiltra() {
  const a = $('nSince').value, b = $('nUntil').value, p = $('nProd').value, rs = $('nRs').value, q = norm($('nBusca').value);
  return VEN.itens.filter(x => vIn(x, a, b) && (!p || x.k === p) && (!rs || (rs === 'sim') === !!x.rs) &&
    (!q || norm([x.nm, x.em, x.o, x.p, x.c, x.a, x.n].join(' ')).indexOf(q) > -1));
}
/* Order bump soma no faturamento, mas não conta como outra venda (igual à aba Pro Labore). */
const nVendas = l => l.reduce((t, x) => t + (x.b ? 0 : 1), 0);
const totV = l => l.reduce((t, x) => t + (x.v || 0), 0);
const quem = (x, i) => x.k === 'plr' ? (x.b ? 'Order bump na Hotmart' : 'Venda na Hotmart') + '<small>' + esc(x.p || 'Pro Labore') + '</small>' :
  '<button type="button" class="nome-btn" data-cam="' + i + '">' + esc(x.nm || x.em || 'Sem nome') + '</button><small>' + esc(x.em || '') + '</small>';
const utmDe = x => [x.c, x.a, x.n].filter(Boolean).map(esc).join('<br>') || 'Sem UTM';
function renderVen() {
  const er = $('nNotice'); er.hidden = !VEN.erros.length; er.textContent = VEN.erros.join(' · ');
  $('title').textContent = 'Perpétuo 4blue'; $('sideTitle').textContent = 'Perpétuo 4blue'; $('brandSub').textContent = 'Vendas · MDL + Iluminismo + Pro Labore';
  document.title = 'Perpétuo 4blue · Vendas';
  const a = $('nSince').value, b = $('nUntil').value, p = $('nProd').value, M = mesesDe(a, b);
  const L = VEN.lista = venFiltra(), sr = L.filter(x => !x.rs), fat = totV(L), parcial = $('nRs').value || $('nBusca').value.trim();
  const inv = k => VEN.meta.reduce((t, r) => t + ((!k || r.k === k) && vIn(r, a, b) ? r.s : 0), 0), I = inv(p);
  const idx = new Map(L.map((x, i) => [x, i]));
  const kp = [
    ['Vendas', fNUM(nVendas(L)), 'Com e sem rastreio', ''], ['Faturamento', fBRL(fat), 'Ticket médio ' + fBRL(div(fat, nVendas(L))), 'money'],
    ['Investimento', fBRL(I), 'Meta Ads no período', 'accent'],
    ['ROAS', parcial ? '—' : fX(div(fat, I)), parcial ? 'Limpe rastreio e busca para ver' : 'Faturamento ÷ investimento', 'accent'],
    ['Não rastreadas', fNUM(nVendas(sr)), fBRL(totV(sr)) + ' · ' + fPCT(div(nVendas(sr), nVendas(L))) + ' das vendas', '']
  ];
  const cards = kp.map(x => '<div class="kpi"><div class="kpi-label">' + x[0] + '</div><div class="kpi-value ' + x[3] + '">' + esc(x[1]) + '</div><div class="kpi-footer">' + esc(x[2]) + '</div></div>').join('');
  // Por produto: ignora rastreio e busca, para a meta comparar com o total.
  const todos = VEN.itens.filter(x => vIn(x, a, b));
  const prod = PRODS_DADOS.filter(k => !p || k === p).map(k => {
    const l = todos.filter(x => x.k === k), f = totV(l), i = inv(k), g = metasDe(k), q = nVendas(l), n = nVendas(l.filter(x => !x.rs));
    return '<tr><td><b>' + esc(SR_NOME[k]) + '</b></td><td class="n">' + fNUM(q) + tagMeta(q, g.vendasMes * M, false, fMeta) + '</td><td class="n">' + fNUM(n) + '</td><td class="n">' + fBRL(f) + tagMeta(f, g.fatMes * M, false, fBRL) + '</td><td class="n">' + fBRL(i) + '</td><td class="n">' + fBRL(div(i, q)) + '</td><td class="n">' + fX(div(f, i)) + tagMeta(div(f, i), g.roas, false, fX) + '</td></tr>';
  }).join('');
  const mot = {}; sr.forEach(x => { mot[x.mot] = (mot[x.mot] || 0) + 1; });
  const linhaSr = x => '<tr><td>' + fDia(x.d) + '</td><td>' + esc(SR_NOME[x.k]) + '</td><td>' + quem(x, idx.get(x)) + '</td><td class="n">' + fBRL(x.v) + '</td><td>' + esc(x.o || 'Sem origem') + '</td><td>' + utmDe(x) + '</td><td>' + esc(x.mot) + '</td></tr>';
  const linha = x => '<tr><td>' + fDia(x.d) + (x.fx ? '<small>Ganho visto em ' + fDia(x.fx) + '</small>' : '') + '</td><td>' + esc(SR_NOME[x.k]) + '</td><td>' + quem(x, idx.get(x)) + '</td><td class="n">' + fBRL(x.v) + '</td><td>' + esc(x.o || 'Sem origem') + '</td><td>' + utmDe(x) + '</td><td>' + (x.rs ? '<span class="badge b-on">Rastreada</span>' : '<span class="badge b-warn">Não rastreada</span>') + '</td></tr>';
  const cab = u => '<thead><tr><th>Data</th><th>Produto</th><th>Lead</th><th class="n">Valor</th><th>Origem</th><th>Campanha, público e anúncio</th><th>' + u + '</th></tr></thead>';
  $('venBox').innerHTML = '<div class="kpis">' + cards + '</div>' +
    '<div class="bloco"><h3>Por produto</h3><div class="panel-sub">Metas mensais proporcionais ao período. Não considera os filtros de rastreio e busca.</div><div class="table-wrap"><table class="tab-prod"><thead><tr><th>Produto</th><th class="n">Vendas</th><th class="n">Não rastreadas</th><th class="n">Faturamento</th><th class="n">Investimento</th><th class="n">Custo por venda</th><th class="n">ROAS</th></tr></thead><tbody>' + prod + '</tbody></table></div></div>' +
    '<div class="cartao-sr" id="cartaoSr"><h3>Leads não rastreados: ' + plural(nVendas(sr), 'venda', 'vendas') + ' · ' + esc(fBRL(totV(sr))) + '</h3><div class="panel-sub">A origem é do perpétuo, mas a campanha não bateu com o Meta. Já estão somadas no total. Quando o dado for corrigido na planilha, a venda sai daqui sozinha.' + (sr.some(x => x.b) ? ' Order bump aparece em linha própria e não conta como outra venda.' : '') + '</div>' +
    (sr.length ? '<div class="motivos">' + Object.keys(mot).sort((x, y) => mot[y] - mot[x]).map(m => '<span class="pill">' + esc(m) + ': <b>' + mot[m] + '</b></span>').join('') + '</div><div class="table-wrap" style="max-height:420px"><table>' + cab('Motivo') + '<tbody>' + sr.map(linhaSr).join('') + '</tbody></table></div>' : '<div class="empty">Nenhuma venda sem rastreio neste filtro.</div>') + '</div>' +
    caminhosHtml(L.filter(x => x.k !== 'plr')) +
    '<div class="bloco"><h3>Todas as vendas</h3><div class="panel-sub">MDL e Iluminismo pela data de entrada do lead (o Pipefy não informa a data do fechamento). Pro Labore pela data da compra. Clique no nome para ver o caminho do lead.</div>' +
    (L.length ? '<div class="table-wrap"><table>' + cab('Rastreio') + '<tbody>' + L.slice(0, VEN.max).map(linha).join('') + '</tbody></table></div>' : '<div class="empty">Nenhuma venda neste filtro.</div>') +
    (L.length > VEN.max ? '<button type="button" class="btn mais" id="nMais">Mostrar mais ' + Math.min(200, L.length - VEN.max) + ' de ' + fNUM(L.length - VEN.max) + '</button>' : '') + '</div>';
  if ($('nMais')) $('nMais').onclick = () => { VEN.max += 200; renderVen(); };
}

/* ================= caminho do lead ================= */
const PASSO = {insc: t => t.x, compra: () => 'Compra na Hotmart', pipe: () => 'Comercial', reuniao: () => 'Reunião', tag: () => 'Tag no Active'};
const activeLigado = () => !!(VEN.active && VEN.active.configurado);
function caminhosHtml(l) {
  const c = {}; let n = 0;
  l.forEach(x => {
    const s = [];
    (x.tq || []).forEach(t => { const nome = PASSO[t.t] ? PASSO[t.t](t) : t.x; if (s[s.length - 1] !== nome) s.push(nome); });
    if (!s.length) return;
    n++; const k = s.join('|'); c[k] = (c[k] || 0) + 1;
  });
  const ks = Object.keys(c).sort((a, b) => c[b] - c[a]).slice(0, 6);
  if (!n) return '';
  return '<div class="bloco"><h3>Caminhos mais comuns até a venda</h3><div class="panel-sub">Pontos de contato de ' + plural(n, 'lead', 'leads') + ' de MDL e Iluminismo.' + (activeLigado() ? '' : ' As tags do ActiveCampaign entram aqui assim que a chave da API for cadastrada.') + '</div><ul class="caminhos">' +
    ks.map(k => '<li><b>' + plural(c[k], 'lead', 'leads') + '</b>' + k.split('|').map(p => '<span class="passo">' + esc(p) + '</span>').join('<span class="seta">→</span>') + '<span class="seta">→</span><span class="passo">Venda</span></li>').join('') + '</ul></div>';
}
function abrirCaminho(x, venda) {
  $('camTitle').textContent = x.nm || x.em || 'Lead';
  $('camSub').textContent = venda + ' · ' + fBRL(x.v) + (activeLigado() ? '' : '. As tags do ActiveCampaign ainda não estão ligadas.');
  $('camLista').innerHTML = (x.tq || []).map(t => '<li><time>' + fDia(t.d) + '</time><b>' + esc(t.x) + '</b>' + (t.y ? '<small>' + esc(t.y) + '</small>' : '') + '</li>').join('') +
    '<li class="venda"><time>' + (x.t === 'hot' ? fDia(x.dv) : x.fx ? 'Visto em ' + fDia(x.fx) : 'Data do fechamento não informada pelo Pipefy') + '</time><b>Venda: ' + esc(fBRL(x.v)) + '</b><small>' + esc(venda) + '</small></li>';
  $('camModal').hidden = false; $('camFechar').focus();
}

/* ================= Pro Labore: vendas após a compra ================= */
function posResumo() {
  const {de, ate} = vRange(), p = VS.pos || {}, novo = S.posNovo !== false;
  const dias = (p.dias || []).filter(x => vIn(x, de, ate)), it = (p.itens || []).filter(x => vIn(x, de, ate) && (!novo || x.nv));
  const s = (a, b) => dias.reduce((t, x) => t + (x[novo ? b : a] || 0), 0), com = it.filter(x => x.t === 'com'), hot = it.filter(x => x.t === 'hot');
  return {itens: it, comp: s('n', 'nn'), cm: s('cm', 'cmn'), ab: s('ab', 'abn'), com, hot, vendas: it.length, fat: totV(it)};
}
function renderPos() {
  const box = $('posBox'), p = VS.pos;
  if (!p || p.erro) { box.innerHTML = '<div class="empty">' + esc(p && p.erro ? 'Não consegui ler as vendas após a compra: ' + p.erro : 'Sem dados.') + '</div>'; return; }
  const {de, ate} = vRange(), M = mesesDe(de, ate), G = metasDe('plr'), r = posResumo(), inv = vSum(VS.rows.filter(x => vIn(x, de, ate))).s, T = vSumDias(de, ate);
  const dias = r.itens.map(x => Math.round((new Date(x.dv) - new Date(x.d)) / 864e5)).filter(n => n >= 0).sort((a, b) => a - b);
  VS.posLista = r.itens.slice().sort((a, b) => (b.dv || '').localeCompare(a.dv || ''));
  const k = (l, v, f, c, m) => '<div class="kpi"><div class="kpi-label">' + l + '</div><div class="kpi-value ' + (c || '') + '">' + esc(v) + '</div><div class="kpi-footer">' + esc(f) + '</div>' + (m || '') + '</div>';
  box.innerHTML = '<label class="check"><input type="checkbox" id="posNovo"' + (S.posNovo !== false ? ' checked' : '') + '>Só quem entrou na 4blue pelo curso de Pro Labore</label><div class="kpis">' +
    k('Compradores do curso', fNUM(r.comp), 'Compraram no período selecionado') +
    k('Foram ao comercial', fNUM(r.cm), fPCT(div(r.cm, r.comp)) + ' dos compradores · ' + fNUM(r.ab) + ' em aberto') +
    k('Vendas após a compra', fNUM(r.vendas), fNUM(r.com.length) + ' do comercial · ' + fNUM(r.hot.length) + ' na Hotmart', '', tagMeta(r.vendas, G.posVendasMes * M, false, fMeta)) +
    k('Faturamento após a compra', fBRL(r.fat), 'Comercial ' + fBRL(totV(r.com)) + ' · Hotmart ' + fBRL(totV(r.hot)), 'money', tagMeta(r.fat, G.posFatMes * M, false, fBRL)) +
    k('Receita extra por comprador', fBRL(div(r.fat, r.comp)), 'Faturamento após ÷ compradores') +
    k('Investimento', fBRL(inv), 'Anúncios do Pro Labore', 'accent') +
    k('ROAS só do curso', fX(div(T.r, inv)), 'Faturamento do curso ÷ investimento') +
    k('ROAS com pós-compra', fX(div(T.r + r.fat, inv)), 'Curso + vendas após a compra', 'accent') +
    k('Conversão em nova venda', fPCT(div(new Set(r.itens.map(x => x.em)).size, r.comp)), 'Compradores que compraram de novo') +
    k('Tempo até a nova venda', dias.length ? plural(dias[Math.floor(dias.length / 2)], 'dia', 'dias') : '—', 'Mediana. No comercial, até a entrada no Pipefy') + '</div>' +
    '<div class="bloco"><h3>Vendas para leads Pro Labore após a compra</h3><div class="panel-sub">O período filtra pela data de compra do curso. Clique no nome para ver o caminho do lead.</div>' +
    (VS.posLista.length ? '<div class="table-wrap"><table><thead><tr><th>Comprou o curso</th><th>Lead</th><th>Venda seguinte</th><th>Canal</th><th class="n">Valor</th><th>Campanha do curso</th></tr></thead><tbody>' + VS.posLista.map((x, i) => '<tr><td>' + fDia(x.d) + '</td><td><button type="button" class="nome-btn" data-pos-i="' + i + '">' + esc(x.nm || x.em) + '</button><small>' + esc(x.em) + '</small></td><td>' + esc(x.p) + '<small>' + (x.t === 'com' ? 'Entrou no Pipefy em ' : 'Comprou em ') + fDia(x.dv) + '</small></td><td>' + (x.t === 'com' ? 'Comercial' : 'Hotmart') + '</td><td class="n">' + fBRL(x.v) + '</td><td>' + esc([x.c, x.n].filter(Boolean).join(' · ') || 'Sem UTM') + '</td></tr>').join('') + '</tbody></table></div>' : '<div class="empty">Nenhuma venda após a compra neste período.</div>') +
    (p.antes && (p.antes.n || p.antes.nh) ? '<div class="panel-sub" style="margin-top:12px">Fora desta conta: quem comprou o curso antes de ' + fDia(VS.cfg && VS.cfg.dateStart) + ' gerou ' + plural(p.antes.n, 'venda', 'vendas') + ' no comercial (' + fBRL(p.antes.v) + ') e ' + plural(p.antes.nh, 'compra', 'compras') + ' na Hotmart (' + fBRL(p.antes.vh) + ').</div>' : '') + '</div>';
  $('posNovo').onchange = e => { S.posNovo = e.target.checked; renderGoals(); renderPos(); };
}
function setPos(v) {
  S.pos = v; document.body.classList.toggle('pos-on', v === 'pos');
  document.querySelectorAll('#posSwitch button').forEach(b => b.classList.toggle('active', b.dataset.pos === v));
  if (S.prod === 'plr' && VS.rows.length) renderSales();
}

/* ================= início ================= */
function bindVen() {
  ['nSince', 'nUntil'].forEach(id => $(id).addEventListener('change', () => marcarPreset('')));
  ['nSince', 'nUntil', 'nProd', 'nRs'].forEach(id => $(id).addEventListener('change', () => { VEN.max = 50; renderVen(); }));
  let espera; $('nBusca').addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(() => { VEN.max = 50; renderVen(); }, 200); });
  $('nReset').onclick = () => { $('nProd').value = $('nRs').value = $('nBusca').value = ''; aplicarPreset('all'); };
  $('venBox').addEventListener('click', e => { const b = e.target.closest('[data-cam]'); if (b) { const x = VEN.lista[+b.dataset.cam]; abrirCaminho(x, SR_NOME[x.k] + ' · ' + (x.o || 'sem origem')); } });
  $('posBox').addEventListener('click', e => { const b = e.target.closest('[data-pos-i]'); if (b) { const x = VS.posLista[+b.dataset.posI]; abrirCaminho(x, (x.t === 'com' ? 'Comercial · ' : 'Hotmart · ') + x.p); } });
  document.querySelectorAll('#posSwitch button').forEach(b => b.addEventListener('click', () => setPos(b.dataset.pos)));
}
bind(); bindSales(); bindVen();
try { const p = localStorage.getItem('perp_prod'); if (PRODS[p]) S.prod = p; } catch (e) {}
try { S.vis = localStorage.getItem('perp_vis') === 'com' ? 'com' : 'perp'; } catch (e) { S.vis = 'perp'; }
marcarProduto(); setVis(S.vis); setPos('curso');
checkSession();
