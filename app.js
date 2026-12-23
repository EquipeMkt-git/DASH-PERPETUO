/* Dash Perpétuo 4blue: front no GitHub Pages. Dados só depois do login, conferido no Apps Script. */
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const BRL = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'});
const NUM = new Intl.NumberFormat('pt-BR', {maximumFractionDigits:0});
const PCT = new Intl.NumberFormat('pt-BR', {style:'percent', minimumFractionDigits:2, maximumFractionDigits:2});
const fBRL = v => v == null ? '—' : BRL.format(v);
const fNUM = v => v == null ? '—' : NUM.format(v);
const fPCT = v => v == null ? '—' : PCT.format(v);
const div = (a, b) => b > 0 ? a / b : null;
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const S = {
  rows: [], filtered: [], level: 'campaign', drill: {camp:'', campName:'', adset:'', adsetName:''},
  token: '', user: '', targets: {}, config: null, diagnostics: null,
  statuses: {ads:{}, adsets:{}, campaigns:{}}, statusState: 'idle',
  prod: 'mdl', sort: {key:'leads', dir:'desc'}, view: [], chart: null, busy: false, pending: null, links: {}, base: [], view2: [], autoSince: '', autoUntil: ''
};
try { S.token = sessionStorage.getItem('perp_token') || ''; } catch (e) {}
const CFG = window.PERP_CONFIG || {};
const admin = () => !!(S.user && S.user.perfil === 'admin');
/* Chama o Apps Script por POST text/plain { action, token, args }. A sessão vai no corpo, nunca na URL. */
async function rpc(action, ...args) {
  let j;
  try {
    const r = await fetch(CFG.API_URL, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({action, token: S.token, args})});
    j = await r.json();
  } catch (e) { throw new Error('Não consegui falar com o servidor. Tente de novo em instantes.'); }
  if (j.sessao) { sair('Sua sessão expirou. Entre de novo.'); throw new Error(j.erro); }
  if (!j.ok) throw new Error(j.erro || 'Erro no servidor.');
  return j.r;
}
/* Dados por produto: guardados na memoria do navegador por 10 min; troca de produto fica instantanea. */
const MEMO = {}, MEMO_TTL = 600000;
function unpackRows(p) {
  if (!p || !p._pk) return p || [];
  return p.v.map(a => { const r = {}; for (let i = 0; i < p.k.length; i++) { const x = a[i]; if (x != null) r[p.k[i]] = p.s[i] ? p.d[x] : x; } return r; });
}
async function fetchProd(k, forcar) {
  const m = MEMO[k];
  if (!forcar && m && Date.now() - m.at < MEMO_TTL) return m.d;
  if (!forcar && m && m.p) return m.p;
  const p = rpc('getDashboardData', k, forcar === true).then(raw => {
    const w = typeof raw === 'string' ? JSON.parse(raw) : raw, d = w.d || w;
    d.rows = unpackRows(d.rows); d.vendas = unpackRows(d.vendas); d.trilha = unpackRows(d.trilha); d.targets = w.targets || {}; d.metaSyncedAt = w.metaSyncedAt || '';
    MEMO[k] = {d, at: Date.now()}; return d;
  }).catch(e => { if (MEMO[k] && MEMO[k].p) delete MEMO[k].p; throw e; });
  MEMO[k] = Object.assign({}, m || {at: 0}, {p}); if (!m || !m.d) MEMO[k].at = 0;
  return p;
}
/* Depois da primeira tela, baixa os outros produtos em segundo plano. */
function prefetchOutros() {
  if (S.prefetched || !S.token) return; S.prefetched = true;
  PRODS_DADOS.filter(k => k !== S.prod).forEach((k, i) => setTimeout(() => fetchProd(k).catch(() => {}), 1500 + i * 1500));
}
function limparMemo() { Object.keys(MEMO).forEach(k => delete MEMO[k]); S.prefetched = false; }
function notice(msgs, error) {
  const b = $('notice'); b.classList.toggle('error', !!error); b.hidden = !msgs.length;
  b.innerHTML = msgs.length ? '<ul>' + msgs.map(m => '<li>' + esc(m) + '</li>').join('') + '</ul>' : '';
}
/* ================= carga ================= */
async function load(silent) {
  if (S.busy || PRODS[S.prod].tipo !== 'lead') return;
  const k = S.prod;
  S.busy = true; $('refreshBtn').disabled = true; $('refreshBtn').textContent = 'Atualizando...';
  if (!silent) $('loading').hidden = false;
  try {
    const forcar = S.forcar === true; S.forcar = false;
    const d = await fetchProd(k, forcar);
    if (k !== S.prod) return;
    S.rows = d.rows || []; S.base = d.base || []; S.links = d.links || {}; S.targets = d.targets || {}; S.config = d.config; S.diagnostics = d.diagnostics; S.vendas = d.vendas || []; S.tri = d.trilha || [];
    setBrand(d.config);
    $('updated').innerHTML = 'Planilhas lidas<br>' + esc(d.updatedAt) + (d.metaSyncedAt ? '<br>Meta: ' + esc(new Date(d.metaSyncedAt).toLocaleString('pt-BR')) : '');
    resetStatusFresh(); setupFilters(); applyFilters();
    notice(buildWarnings(d));
    prefetchOutros();
  } catch (e) {
    if (k === S.prod) notice([e.message], true);
  } finally {
    S.busy = false; $('refreshBtn').disabled = false; $('refreshBtn').textContent = '↻ Atualizar dados'; $('loading').hidden = true;
    if (k !== S.prod) reloadCurrent(); // trocou de produto durante a carga
  }
}
const reunioesOk = () => !!(S.diagnostics && S.diagnostics.crm && S.diagnostics.crm.reunioesOk);
const semReuniaoTxt = () => { const u = S.diagnostics && S.diagnostics.crm && S.diagnostics.crm.ultimaReuniao; return u ? 'Fonte parada desde ' + u.split('-').reverse().join('/') : 'Fonte sem datas de reunião'; };
function buildWarnings(d) {
  const w = [], x = d.diagnostics;
  if (x.crm && x.crm.erro) w.push('CRM não foi lido por completo: ' + x.crm.erro);
  if (x.metaSemPagina) w.push(NUM.format(x.metaSemPagina) + ' registros Meta estão sem página (coluna Página).');
  if (x.metaSemId) w.push(NUM.format(x.metaSemId) + ' registros Meta sem Ad ID — não terão prévia/controles.');
  if (d.outrasOrigens && d.outrasOrigens.length) w.push(...avisoOrigens(d.outrasOrigens));
  if (x.match.semMatch) w.push(NUM.format(x.match.semMatch) + (x.match.semMatch === 1 ? ' lead veio' : ' leads vieram') + ' de campanha que não aparece no Meta neste período. ' + (x.match.semMatch === 1 ? 'Ele conta' : 'Eles contam') + ' normalmente em ' + SR_NOME[S.prod] + ', só sem investimento ligado. Se virar venda, ela entra aqui como não rastreada.');
  return w;
}
function setupFilters() {
  const days = S.rows.map(r => r.d).sort();
  const min = days[0] || S.config.dateStart, max = days[days.length - 1] || S.config.today;
  $('since').min = $('until').min = min; $('since').max = $('until').max = max;
  // Se o usuário não alterou a data, ela acompanha os dados novos (antes a data final ficava presa no dia da 1ª carga e escondia leads mais recentes).
  if (!$('since').value || $('since').value === S.autoSince) $('since').value = min;
  if (!$('until').value || $('until').value === S.autoUntil) $('until').value = max;
  S.autoSince = min; S.autoUntil = max;
  const camps = [...new Set(S.rows.map(r => r.c).filter(Boolean))].sort();
  $('campList').innerHTML = camps.map(c => '<option value="' + esc(c) + '"></option>').join('');
  const pages = [...new Set(S.rows.map(r => r.p || ''))].sort();
  const cur = $('pageFilter').value;
  $('pageFilter').innerHTML = '<option value="">Todas</option>' + pages.map(p => '<option value="' + esc(p) + '">' + esc(p || 'Sem página') + '</option>').join('');
  $('pageFilter').value = pages.indexOf(cur) > -1 ? cur : '';
  fillCascade();
}
function baseCampaignRows() {
  const q = norm($('campSearch').value);
  return q ? S.rows.filter(r => norm(r.c).indexOf(q) > -1) : S.rows;
}
function fillCascade(keepAdset) {
  const base = baseCampaignRows();
  const sets = [...new Set(base.map(r => r.a).filter(Boolean))].sort();
  const curSet = keepAdset ? $('adsetFilter').value : '';
  $('adsetFilter').innerHTML = '<option value="">Todos</option>' + sets.map(a => '<option value="' + esc(a) + '">' + esc(a) + '</option>').join('');
  $('adsetFilter').value = sets.indexOf(curSet) > -1 ? curSet : '';
  const sel = $('adsetFilter').value;
  const ads = [...new Set(base.filter(r => !sel || r.a === sel).map(r => r.n).filter(Boolean))].sort();
  const curAd = $('adFilter').value;
  $('adFilter').innerHTML = '<option value="">Todos</option>' + ads.map(a => '<option value="' + esc(a) + '">' + esc(a) + '</option>').join('');
  $('adFilter').value = ads.indexOf(curAd) > -1 ? curAd : '';
}
function inFilters(r) {
  const since = $('since').value, until = $('until').value;
  if (since && r.d < since) return false;
  if (until && r.d > until) return false;
  const q = norm($('campSearch').value);
  if (q && norm(r.c).indexOf(q) < 0) return false;
  const a = $('adsetFilter').value; if (a && r.a !== a) return false;
  const n = $('adFilter').value; if (n && r.n !== n) return false;
  const p = $('pageFilter').value; if (p && (r.p || '') !== p) return false;
  return true;
}
function applyFilters() { S.filtered = S.rows.filter(inFilters); renderAll(); }
/* ================= métricas ================= */
function sum(rows) {
  const t = {s:0, im:0, k:0, v:0, l:0, m:0, t:0, u:0, g:0, r:0, f:0, fv:0};
  rows.forEach(r => { for (const f in t) t[f] += r[f] || 0; });
  return t;
}
function metrics(t) {
  return {
    cpl: div(t.s, t.l), cpm: t.im > 0 ? t.s / t.im * 1000 : null, ctr: div(t.k, t.im),
    connect: div(t.v, t.k), conv: div(t.l, t.v), mqlRate: div(t.m, t.l), mqlCost: div(t.s, t.m), track: div(t.t, t.l),
    custoPv: div(t.s, t.v), custoAg: div(t.s, t.g), custoRe: div(t.s, t.r), caq: div(t.s, t.f), roas: div(t.fv, t.s), ticket: div(t.fv, t.f),
    txAg: div(t.g, t.l), txRe: div(t.r, t.g), txFe: div(t.f, t.r)
  };
}
/* Leads de base (Linketree, Instagram, ManyChat, e-mail, Vitalício): somados por data; só os filtros de data valem para eles. */
function sumBase(de, ate) {
  const t = {l:0, m:0};
  (S.base || []).forEach(r => { if ((!de || r.d >= de) && (!ate || r.d <= ate)) { t.l += r.l; t.m += r.m; } });
  return t;
}
function prevRange() {
  const a = $('since').value, b = $('until').value; if (!a || !b) return null;
  const A = new Date(a + 'T12:00:00Z'), B = new Date(b + 'T12:00:00Z');
  const n = Math.round((B - A) / 86400000) + 1;
  const e = new Date(A.getTime() - 86400000), s = new Date(e.getTime() - (n - 1) * 86400000);
  return {s: s.toISOString().slice(0, 10), e: e.toISOString().slice(0, 10)};
}
/* ================= render geral ================= */
function renderAll() { renderTri(); renderHidden(); renderGoals(); renderKpis(); renderChart(); renderFunnel(); renderTable(); renderDecision(); renderDiag(); }
/* Aviso quando algum filtro (data, campanha, público, anúncio, página) esconde leads: evita "sumirem" leads sem explicação. */
function renderHidden() {
  const el = $('hiddenLeads');
  const inData = r => { const a = $('since').value, b = $('until').value; return (!a || r.d >= a) && (!b || r.d <= b); };
  const noPer = S.rows.filter(inData), all = sum(noPer).l, shown = sum(S.filtered).l, hid = all - shown;
  if (hid <= 0) { el.hidden = true; el.textContent = ''; return; }
  el.hidden = false;
  el.innerHTML = '<strong>' + NUM.format(hid) + ' leads</strong> do período estão escondidos pelos filtros de campanha, público, anúncio ou página. <a href="#" id="clearHidden" style="color:inherit;text-decoration:underline">Limpar filtros</a>';
  $('clearHidden').onclick = e => { e.preventDefault(); $('resetBtn').click(); };
}
function renderKpis() {
  const t = sum(S.filtered), m = metrics(t);
  $('trackBadge').querySelector('b').textContent = fPCT(m.track);
  const pr = prevRange(), pv = pr ? sum(S.rows.filter(r => r.d >= pr.s && r.d <= pr.e)) : null, pm = pv ? metrics(pv) : null;
  const P = 'p', C = 'c', PC = 'pc', G = metasDe(S.prod), M = mesesDe($('since').value, $('until').value), sr = semRastreio(S.filtered);
  const all = [
    ['Investimento', fBRL(t.s), 'Meta Ads', 'accent', t.s, pv && pv.s, true, '', PC],
    ['Leads', fNUM(t.l), 'E-mails únicos inscritos', '', t.l, pv && pv.l, false, '', PC],
    ['MQL', fNUM(t.m), fPCT(m.mqlRate) + ' dos leads', '', t.m, pv && pv.m, false, '', PC],
    ['Taxa de MQL', fPCT(m.mqlRate), 'MQL ÷ leads', '', m.mqlRate, pm && pm.mqlRate, false, '', P, tagMeta(m.mqlRate, G.mqlRate, false, fPCT)],
    ['CPL', fBRL(m.cpl), 'Investimento ÷ leads', 'accent', m.cpl, pm && pm.cpl, true, '', P, tagMeta(m.cpl, G.cpl, true, fBRL)],
    ['Custo por MQL', fBRL(m.mqlCost), 'Investimento ÷ MQL', '', m.mqlCost, pm && pm.mqlCost, true, '', P, tagMeta(m.mqlCost, G.mqlCost, true, fBRL)],
    ['CPM', fBRL(m.cpm), 'Custo por mil impressões', '', m.cpm, pm && pm.cpm, true, '', P],
    ['CTR do link', fPCT(m.ctr), 'Cliques no link ÷ impressões', '', m.ctr, pm && pm.ctr, false, '', P, tagMeta(m.ctr, G.ctr, false, fPCT)],
    ['Page views', fNUM(t.v), fBRL(m.custoPv) + ' por page view', '', t.v, pv && pv.v, false, 'Visualizações da página de destino (Landing Page Views do Meta).', P],
    ['Connect Rate', fPCT(m.connect), 'Visualizações ÷ cliques', '', m.connect, pm && pm.connect, false, '', P, tagMeta(m.connect, G.connectRate, false, fPCT)],
    ['Conversão da página', fPCT(m.conv), 'Leads ÷ visualizações da página', '', m.conv, pm && pm.conv, false, '', P, tagMeta(m.conv, G.pageConversion, false, fPCT)],
    reunioesOk() ? ['Reuniões agendadas', fNUM(t.g), fBRL(m.custoAg) + ' por agendada', '', t.g, pv && pv.g, false, 'Pessoas com reunião no CRM (dados_pipe) a partir do dia da inscrição.', C]
      : ['Reuniões agendadas', 'Sem dados', semReuniaoTxt(), '', null, null, false, 'A aba dados_pipe não tem reuniões do período do painel.', C],
    reunioesOk() ? ['Reuniões realizadas', fNUM(t.r), fBRL(m.custoRe) + ' por realizada', '', t.r, pv && pv.r, false, 'Compareceu? = Compareceu no CRM, a partir do dia da inscrição.', C]
      : ['Reuniões realizadas', 'Sem dados', semReuniaoTxt(), '', null, null, false, 'A aba dados_pipe não tem reuniões do período do painel.', C],
    ['Vendas', fNUM(t.f), fPCT(div(t.f, t.l)) + ' dos leads', 'money', t.f, pv && pv.f, false, 'Negócio Ganho no Pipefy com a origem deste produto, uma vez por pessoa, na data do fechamento (tag Negocio Ganho no Active; sem ela, a data de entrada).', C, tagMeta(t.f, G.vendasMes * M, false, fMeta)],
    ['Faturamento', fBRL(t.fv), 'Valor final do negócio (Pipefy)', 'money', t.fv, pv && pv.fv, false, '', C, tagMeta(t.fv, G.fatMes * M, false, fBRL)],
    ['Vendas não rastreadas', fNUM(sr.n), sr.n ? fBRL(sr.v) + ' · já somadas nas vendas' : 'Todas ligadas a um anúncio', '', null, null, false, 'Vendas com a origem certa no Pipefy, mas sem campanha que bata com o Meta. Clique para ver quem são.', C, sr.n ? '<button type="button" class="mini" data-ver-sr="1">Ver leads</button>' : ''],
    ['CAQ', fBRL(m.caq), 'Investimento ÷ vendas', '', m.caq, pm && pm.caq, true, '', C],
    ['ROI', fX(m.roas), 'Faturamento ÷ investimento', 'accent', m.roas, pm && pm.roas, false, '', C, tagMeta(m.roas, G.roas, false, fX)],
    ['Ticket médio', fBRL(m.ticket), 'Faturamento ÷ vendas', '', m.ticket, pm && pm.ticket, false, '', C]
  ];
  const items = all.filter(x => x[8].indexOf(S.vis === 'com' ? 'c' : 'p') > -1);
  $('kpis').innerHTML = items.map(([label, value, foot, cls, cur, prev, inv, tip, , extra]) => {
    let d = '<span class="kpi-delta">Sem comparativo</span>';
    if (cur != null && prev) {
      const v = (cur - prev) / Math.abs(prev), good = inv ? v < 0 : v > 0;
      d = '<span class="kpi-delta ' + (Math.abs(v) < .005 ? '' : good ? 'good' : 'bad') + '">' + (v > 0 ? '↑ ' : v < 0 ? '↓ ' : '• ') + Math.abs(v * 100).toFixed(1).replace('.', ',') + '% vs período anterior</span>';
    }
    return '<div class="kpi"' + (tip ? ' title="' + esc(tip) + '"' : '') + '><div class="kpi-label">' + esc(label) + '</div><div class="kpi-value ' + cls + '">' + esc(value) + '</div><div class="kpi-footer">' + esc(foot) + '</div>' + (cur == null && label === 'Vendas não rastreadas' ? '' : d) + (extra || '') + '</div>';
  }).join('');
  const b = $('kpis').querySelector('[data-ver-sr]'); if (b) b.onclick = () => abrirNaoRastreadas(S.prod);
}
function renderChart() {
  const map = {};
  S.filtered.forEach(r => { const x = map[r.d] || (map[r.d] = {s:0, l:0, m:0}); x.s += r.s; x.l += r.l; x.m += r.m; });
  const days = Object.keys(map).sort();
  if (S.chart) { S.chart.destroy(); S.chart = null; }
  if (!window.Chart) { $('chartFallback').hidden = false; return; }
  $('chartFallback').hidden = true;
  const tick = {color: '#72757e', font: {size: 10}};
  try {
    S.chart = new Chart($('chart'), {
      data: {
        labels: days.map(d => d.slice(8, 10) + '/' + d.slice(5, 7)),
        datasets: [
          {type:'line', label:'Investimento', data: days.map(d => map[d].s), borderColor:'#5f6672', tension:.35, borderWidth:2, pointRadius:2.5, yAxisID:'money'},
          {type:'line', label:'CPL', data: days.map(d => map[d].l > 0 ? map[d].s / map[d].l : 0), borderColor:'#ffb020', tension:.35, borderWidth:2, pointRadius:2.5, yAxisID:'money'},
          {type:'bar', label:'Leads', data: days.map(d => map[d].l), backgroundColor:'rgba(8,127,245,.22)', borderColor:'#087ff5', borderWidth:1, borderRadius:6, yAxisID:'count'},
          {type:'bar', label:'MQL', data: days.map(d => map[d].m), backgroundColor:'rgba(32,200,117,.28)', borderColor:'#20c875', borderWidth:1, borderRadius:6, yAxisID:'count'}
        ]
      },
      options: {
        responsive:true, maintainAspectRatio:false, animation:false, interaction:{mode:'index', intersect:false},
        plugins: {
          legend: {labels: {color:'#a6a8b1', usePointStyle:true, boxWidth:10, font:{size:11}}},
          tooltip: {backgroundColor:'#18191f', titleColor:'#fff', bodyColor:'#c8cad0', borderColor:'#343740', borderWidth:1, callbacks: {
            title: it => it.length ? days[it[0].dataIndex] : '',
            label: c => c.dataset.label + ': ' + (c.dataset.yAxisID === 'money' ? fBRL(c.raw) : fNUM(c.raw))
          }}
        },
        scales: {
          x: {ticks: tick, grid: {display:false}},
          money: {position:'left', beginAtZero:true, ticks: Object.assign({callback: v => 'R$ ' + NUM.format(v)}, tick), grid: {color:'rgba(255,255,255,.055)'}},
          count: {position:'right', beginAtZero:true, ticks: Object.assign({precision:0}, tick), grid: {drawOnChartArea:false}}
        }
      }
    });
  } catch (e) { $('chartFallback').hidden = false; }
}
function renderFunnel() {
  const t = sum(S.filtered);
  const com = S.vis === 'com';
  $('funnelSub').textContent = com ? 'Do lead ao fechamento' : 'Da impressão ao lead qualificado';
  const st = com
    ? (reunioesOk() ? [['Leads', t.l, 'Inscritos'], ['MQL', t.m, 'Taxa de MQL'], ['Reunião agendada', t.g, 'MQL → agendada'], ['Reunião realizada', t.r, 'Comparecimento'], ['Vendas', t.f, 'Realizada → venda']]
      : [['Leads', t.l, 'Inscritos'], ['MQL', t.m, 'Taxa de MQL'], ['Vendas', t.f, 'MQL → venda']])
    : [['Impressões', t.im, 'Topo do funil'], ['Cliques no link', t.k, 'CTR'], ['Visualização de página', t.v, 'Connect Rate'], ['Leads', t.l, 'Conversão da página'], ['MQL', t.m, 'Taxa de MQL']];
  const widths = [100, 90, 80, 70, 60];
  $('funnelBox').innerHTML = st.map((s, i) => {
    let h = '<div class="stage" style="width:' + widths[i] + '%"><div><b>' + esc(s[0]) + '</b><small>' + esc(s[2]) + '</small></div><div class="v">' + fNUM(s[1]) + '</div></div>';
    if (i < st.length - 1) h += '<div class="conn"><span>↓</span><i>' + fPCT(div(st[i + 1][1], s[1]) || 0) + '</i></div>';
    return h;
  }).join('');
}
/* ================= detalhamento ================= */
/* Agrupamento pelo ID do Meta (campanhas, públicos e anúncios com o mesmo nome mas IDs diferentes ficam em linhas separadas).
   Só quando não há ID (lead sem correspondência) usa o nome, dentro da campanha/público de origem. */
const kCamp = r => r.ci ? 'id:' + r.ci : 'n:' + norm(r.c);
const kSet = r => r.ai ? 'id:' + r.ai : kCamp(r) + '|n:' + norm(r.a);
const kAd = r => r.ni ? 'id:' + r.ni : kSet(r) + '|n:' + norm(r.n);
function groupRows(level) {
  const map = {};
  S.filtered.forEach(r => {
    if (level === 'adset' || level === 'ad') {
      if (S.drill.camp && kCamp(r) !== S.drill.camp) return;
    }
    if (level === 'ad' && S.drill.adset && kSet(r) !== S.drill.adset) return;
    let key, name;
    if (level === 'campaign') { key = kCamp(r); name = r.c; }
    else if (level === 'adset') { key = kSet(r); name = r.a; }
    else if (level === 'ad') { key = kAd(r); name = r.n; }
    else { key = r.p || ''; name = r.p || 'Sem página'; }
    if (!name) return;
    const x = map[key] || (map[key] = {key, name, id:'', campKey:'', campName:'', adsetKey:'', adsetName:'', t:{s:0, im:0, k:0, v:0, l:0, m:0, t:0, u:0, g:0, r:0, f:0, fv:0}});
    const id = level === 'campaign' ? r.ci : level === 'adset' ? r.ai : level === 'ad' ? r.ni : '';
    if (id && !x.id) x.id = id;
    x.campKey = kCamp(r); x.campName = r.c;
    x.adsetKey = kSet(r); x.adsetName = r.a;
    ['s', 'im', 'k', 'v', 'l', 'm', 't', 'u', 'g', 'r', 'f', 'fv'].forEach(f => x.t[f] += r[f]);
  });
  return Object.values(map);
}
function scoreOf(t, m) {
  const g = S.targets || {}, W = {cpl:30, mql:25, ctr:15, conv:15, conn:10, vol:5};
  const neutral = w => w * .5;
  const hi = (v, tg, w) => tg > 0 ? w * Math.max(0, Math.min(1, (v || 0) / tg)) : neutral(w);
  const lo = (v, tg, w) => tg > 0 ? (v > 0 ? w * Math.max(0, Math.min(1, tg / v)) : 0) : neutral(w);
  let s = (t.l > 0 ? lo(m.cpl, g.cpl, W.cpl) : 0) + hi(m.mqlRate, g.mqlRate, W.mql) + hi(m.ctr, g.ctr, W.ctr) + hi(m.conv, g.pageConversion, W.conv) + hi(m.connect, g.connectRate, W.conn) + (g.minSpend > 0 ? W.vol * Math.min(1, t.s / g.minSpend) : neutral(W.vol));
  if (g.minSpend > 0 && t.s < g.minSpend) s = Math.min(s, 59);
  if (g.minSpend > 0 && t.s >= g.minSpend && t.l === 0) s = Math.min(s, 39);
  return Math.round(Math.max(0, Math.min(100, s)));
}
function worstKpis(t, m) {
  const g = S.targets || {};
  if (g.minSpend > 0 && t.s < g.minSpend) return [];
  const out = [];
  // menor é melhor
  if (g.cpl > 0) {
    if (t.s > 0 && t.l === 0) out.push({k:'CPL', dev:9.99, txt:'sem leads', det:'CPL: sem leads com ' + fBRL(t.s) + ' investidos (meta ' + fBRL(g.cpl) + ')'});
    else if (m.cpl != null && m.cpl > g.cpl) { const d = m.cpl / g.cpl - 1; out.push({k:'CPL', dev:d, txt:'+' + Math.round(d * 100) + '%', det:'CPL ' + fBRL(m.cpl) + ' · meta ' + fBRL(g.cpl) + ' (+' + Math.round(d * 100) + '%)'}); }
  }
  if (g.mqlCost > 0 && m.mqlCost != null && m.mqlCost > g.mqlCost) { const d = m.mqlCost / g.mqlCost - 1; out.push({k:'Custo MQL', dev:d, txt:'+' + Math.round(d * 100) + '%', det:'Custo por MQL ' + fBRL(m.mqlCost) + ' · meta ' + fBRL(g.mqlCost) + ' (+' + Math.round(d * 100) + '%)'}); }
  // maior é melhor
  [['Taxa MQL', m.mqlRate, g.mqlRate], ['CTR', m.ctr, g.ctr], ['Conv. página', m.conv, g.pageConversion], ['Connect Rate', m.connect, g.connectRate]].forEach(([k, v, meta]) => {
    if (!(meta > 0)) return;
    const val = v || 0;
    if (val < meta) { const d = 1 - val / meta; out.push({k, dev:d, txt:'−' + Math.round(d * 100) + '%', det:k + ' ' + fPCT(val) + ' · meta ' + fPCT(meta) + ' (−' + Math.round(d * 100) + '%)'}); }
  });
  return out.sort((a, b) => b.dev - a.dev);
}
function gargaloCell(e) {
  const w = e.worst || [];
  if (!w.length || (e.rec.cls !== 'pause' && e.rec.cls !== 'reduce')) return '<td class="gar-empty">—</td>';
  const tip = esc('Fora da meta, do pior para o menos pior:\n' + w.map(x => '• ' + x.det).join('\n'));
  return '<td title="' + tip + '" style="cursor:help"><span class="gar"><i></i>' + esc(w[0].k) + ' ' + esc(w[0].txt) + '</span>' + (w.length > 1 ? '<small class="gar-more">+' + (w.length - 1) + '</small>' : '') + '</td>';
}
function recOf(t, m, score) {
  const g = S.targets || {};
  if (g.minSpend > 0 && t.s < g.minSpend) return {label:'Aguardar dados', cls:''};
  if (g.minSpend > 0 && t.s >= g.minSpend && t.l === 0) return {label:'Pausar / revisar', cls:'pause'};
  const bad = [g.cpl > 0 && m.cpl > g.cpl * 1.2, g.mqlRate > 0 && (m.mqlRate || 0) < g.mqlRate * .8, g.ctr > 0 && (m.ctr || 0) < g.ctr * .8, g.pageConversion > 0 && (m.conv || 0) < g.pageConversion * .8, g.connectRate > 0 && (m.connect || 0) < g.connectRate * .8].filter(Boolean).length;
  if (score >= 80 && t.l >= 5) return {label:'Escalar', cls:'scale'};
  if (score < 40 || bad >= 3) return {label:'Pausar / revisar', cls:'pause'};
  if (score < 60 || bad >= 2) return {label:'Reduzir / revisar', cls:'reduce'};
  return {label:'Manter', cls:''};
}
function statusInfo(level, id) {
  const map = level === 'campaign' ? S.statuses.campaigns : level === 'adset' ? S.statuses.adsets : S.statuses.ads;
  return id ? map[id] : null;
}
function statusView(level, id) {
  const i = statusInfo(level, id);
  if (!i) return S.statusState === 'loading' || S.statusState === 'idle' ? {k:'unknown', label:'Carregando...', cls:'b-unk'} : {k:'unknown', label:id ? 'Indisponível' : 'Sem ID', cls:'b-unk'};
  if (i.status === 'PAUSED') return {k:'paused', label:'Desativado', cls:'b-off'};
  if (i.status === 'ACTIVE' && i.effective === 'ACTIVE') return {k:'active', label:'Ativo', cls:'b-on'};
  if (i.status === 'ACTIVE') return {k:'limited', label:'Não entregando', cls:'b-warn'};
  return {k:'unknown', label:i.status === 'UNKNOWN' ? 'Desconhecido' : i.status, cls:'b-unk'};
}
function budgetView(level, id) {
  const i = statusInfo(level, id);
  if (!i) return {label: S.statusState === 'ready' ? '—' : 'Carregando...', editable:false};
  if (i.dailyBudget > 0) return {label: fBRL(i.dailyBudget / 100) + ' / dia', type:'DAILY', value:i.dailyBudget / 100, editable: i.accountOk};
  if (i.lifetimeBudget > 0) return {label: fBRL(i.lifetimeBudget / 100) + ' total', note:'Vitalício', type:'LIFETIME', value:i.lifetimeBudget / 100, editable: i.accountOk};
  return {label: level === 'campaign' ? 'Nos conjuntos' : 'Na campanha', note: level === 'campaign' ? 'ABO' : 'CBO', editable:false};
}
const COLS = {
  campaign: {label:'Campanha', status:true, budget:true},
  adset: {label:'Público / Conjunto', status:true, budget:true},
  ad: {label:'Anúncio', status:true, budget:false},
  page: {label:'Página', status:false, budget:false}
};
function sortVal(e, key, total, level) {
  const m = e.m;
  return ({name: norm(e.name), status: statusView(level || S.level, e.id).label, spend: e.t.s, leads: e.t.l, cpl: m.cpl == null ? Infinity : m.cpl, mql: e.t.m,
    mqlCost: m.mqlCost == null ? Infinity : m.mqlCost, mqlRate: m.mqlRate || 0, ag: e.t.g, custoAg: m.custoAg == null ? Infinity : m.custoAg, re: e.t.r, custoRe: m.custoRe == null ? Infinity : m.custoRe, fe: e.t.f, fat: e.t.fv, roas: m.roas == null ? -1 : m.roas, cpm: m.cpm || 0, ctr: m.ctr || 0, pv: e.t.v, custoPv: m.custoPv == null ? Infinity : m.custoPv, connect: m.connect || 0, conv: m.conv || 0, track: m.track || 0,
    share: total > 0 ? e.t.s / total : 0, score: e.score, rec: e.rec.label})[key];
}
function renderTable() {
  const cfg = COLS[S.level];
  $('statusWrap').style.display = cfg.status ? 'flex' : 'none';
  loadStatuses();
  try {
    renderCrumb();
    renderLevelTable(S.level, 'thead', 'tbody', 'view');
  } catch (err) {
    // Mostra o erro real na tela (em vez de a tabela ficar vazia) para facilitar o diagnóstico.
    $('tbody').innerHTML = '<tr><td colspan="20" class="empty">Erro ao montar a tabela: ' + esc(err && err.message ? err.message : err) + '</td></tr>';
    if (window.console) console.error(err);
  }
}
function renderLevelTable(level, theadId, tbodyId, viewKey) {
  const cfg = COLS[level], hasStatus = cfg.status, hasBudget = cfg.budget;
  let list = groupRows(level);
  const total = list.reduce((a, e) => a + e.t.s, 0);
  list.forEach(e => { e.m = metrics(e.t); e.score = scoreOf(e.t, e.m); e.rec = recOf(e.t, e.m, e.score); e.worst = worstKpis(e.t, e.m); });
  const q = norm($('tableSearch').value), sf = $('statusFilter').value;
  list = list.filter(e => {
    if (q && norm(e.name + ' ' + e.campName + ' ' + e.adsetName).indexOf(q) < 0) return false;
    if (hasStatus && sf !== 'all' && statusView(level, e.id).k !== sf) return false;
    return true;
  });
  list.sort((a, b) => {
    const va = sortVal(a, S.sort.key, total, level), vb = sortVal(b, S.sort.key, total, level);
    const c = typeof va === 'string' ? va.localeCompare(vb, 'pt-BR') : va - vb;
    return S.sort.dir === 'asc' ? c : -c;
  });
  S[viewKey] = list;
  const arrow = k => S.sort.key === k ? '<span class="arrow">' + (S.sort.dir === 'asc' ? '▲' : '▼') + '</span>' : '';
  const th = (k, l) => '<th class="sortable" data-sort="' + k + '">' + esc(l) + arrow(k) + '</th>';
  $(theadId).innerHTML =
    (hasStatus ? '<th>Ativar / Desativar</th>' : '') + th('name', cfg.label) + (level === 'ad' ? '<th>Prévia</th>' : '') + (hasStatus ? th('status', 'Status') : '') + (hasBudget ? '<th>Orçamento</th>' : '') +
    th('score', 'Score') + th('rec', 'Ação recomendada') + th('spend', 'Investimento') + th('leads', 'Leads') + th('cpl', 'CPL') + th('mql', 'MQL') + th('mqlCost', 'Custo MQL') + th('mqlRate', 'Taxa MQL') + th('ag', 'R.Agend.') + th('custoAg', 'Custo R.Ag') + th('re', 'R.Realiz.') + th('custoRe', 'Custo R.Real') + th('fe', 'Vendas') + th('fat', 'Faturamento') + th('roas', 'ROI') +
    th('cpm', 'CPM') + th('ctr', 'CTR') + th('pv', 'Page views') + th('custoPv', 'Custo por PV') + th('connect', 'Connect Rate') + th('conv', 'Conv. página') + th('track', '% rastreados') + th('share', '% do investimento') + '<th>Pior KPI</th>';
  const colCount = $(theadId).children.length;
  if (!list.length) { $(tbodyId).innerHTML = '<tr><td colspan="' + colCount + '" class="empty">Nenhum resultado para os filtros selecionados.</td></tr>'; return; }
  const T = sum(list.map(e => e.t)); // total das linhas exibidas
  const Tt = {s:0, im:0, k:0, v:0, l:0, m:0, t:0, u:0, g:0, r:0, f:0, fv:0}; list.forEach(e => ['s', 'im', 'k', 'v', 'l', 'm', 't', 'u', 'g', 'r', 'f', 'fv'].forEach(f => Tt[f] += e.t[f]));
  const Tm = metrics(Tt);
  const pad = (hasStatus ? 1 : 0);
  let html = '<tr class="total">' + (hasStatus ? '<td>—</td>' : '') + '<td>Total (' + NUM.format(list.length) + (list.length === 1 ? ' item' : ' itens') + ')</td>' + (level === 'ad' ? '<td>—</td>' : '') +
    (hasStatus ? '<td>—</td>' : '') + (hasBudget ? '<td>—</td>' : '') + '<td>—</td><td>—</td>' +
    '<td>' + fBRL(Tt.s) + '</td><td>' + fNUM(Tt.l) + '</td><td>' + fBRL(Tm.cpl) + '</td><td>' + fNUM(Tt.m) + '</td><td>' + fBRL(Tm.mqlCost) + '</td>' + '<td>' + fPCT(Tm.mqlRate) + '</td>' + '<td>' + fNUM(Tt.g) + '</td><td>' + fBRL(Tm.custoAg) + '</td><td>' + fNUM(Tt.r) + '</td><td>' + fBRL(Tm.custoRe) + '</td><td>' + fNUM(Tt.f) + '</td><td>' + fBRL(Tt.fv) + '</td><td>' + fX(Tm.roas) + '</td>' +
    '<td>' + fBRL(Tm.cpm) + '</td><td>' + fPCT(Tm.ctr) + '</td><td>' + fNUM(Tt.v) + '</td><td>' + fBRL(Tm.custoPv) + '</td><td>' + fPCT(Tm.connect) + '</td><td>' + fPCT(Tm.conv) + '</td><td>' + fPCT(Tm.track) + '</td><td>100,00%</td><td>—</td></tr>';
  html += list.map((e, i) => {
    let nameCell;
    if (level === 'campaign') nameCell = '<button type="button" class="link" data-drill="campaign" data-i="' + i + '"><span>' + esc(e.name) + '</span><span class="ar">›</span></button>';
    else if (level === 'adset') nameCell = '<button type="button" class="link" data-drill="adset" data-i="' + i + '"><span>' + esc(e.name) + '</span><span class="ar">›</span></button>';
    else nameCell = esc(e.name);
    let statusTd = '', toggleTd = '', budgetTd = '';
    if (hasStatus) {
      const sv = statusView(level, e.id), info = statusInfo(level, e.id);
      statusTd = '<td><span class="badge ' + sv.cls + '">' + esc(sv.label) + '</span></td>';
      const can = !!(e.id && info && info.accountOk && (info.status === 'ACTIVE' || info.status === 'PAUSED'));
      const on = info && info.status === 'ACTIVE';
      toggleTd = '<td><div class="toggle-wrap"><button type="button" class="toggle ' + (on ? 'on' : '') + '" data-act="status" data-i="' + i + '" ' + (can ? '' : 'disabled ') +
        'aria-label="' + (on ? 'Desativar' : 'Ativar') + ' ' + esc(cfg.label.toLowerCase()) + '" title="' + (can ? (on ? 'Desativar' : 'Ativar') : (e.id ? 'Status indisponível' : 'Sem ID Meta')) + '"></button><span class="toggle-label">' + (on ? 'Ligado' : info && info.status === 'PAUSED' ? 'Desligado' : '—') + '</span></div></td>';
    }
    if (hasBudget) {
      const b = budgetView(level, e.id);
      budgetTd = '<td><div class="budget"><b>' + esc(b.label) + '</b>' + (b.note ? '<small>' + esc(b.note) + '</small>' : '') +
        (b.editable ? '<button type="button" class="edit" data-act="budget" data-i="' + i + '" title="Alterar orçamento">✎</button>' : '') + '</div></td>';
    }
    const sc = e.score >= 70 ? 'good' : e.score >= 45 ? 'mid' : 'bad';
    const prev = level === 'ad' ? '<td>' + (e.id ? '<button type="button" class="preview-btn" data-act="preview" data-i="' + i + '">Ver prévia ↗</button>' : '<span title="Sem Ad ID na aba Meta. Rode preencherIdsMeta no Apps Script.">Sem Ad ID</span>') + '</td>' : '';
    return '<tr>' + toggleTd + '<td class="name-cell" data-tip="' + esc(e.name) + '" data-tip2="' + esc(level === 'page' ? '' : level === 'campaign' ? 'Clique para abrir os conjuntos' : level === 'adset' ? 'Clique para abrir os anúncios · Campanha: ' + e.campName : 'Campanha: ' + e.campName + ' · Conjunto: ' + e.adsetName) + '">' + nameCell + '</td>' + prev + statusTd + budgetTd +
      '<td><span class="score ' + sc + '">' + e.score + '</span></td><td><span class="act ' + e.rec.cls + '">' + esc(e.rec.label) + '</span></td>' +
      '<td>' + fBRL(e.t.s) + '</td><td>' + fNUM(e.t.l) + '</td>' + '<td>' + fBRL(e.m.cpl) + '</td>' + '<td>' + fNUM(e.t.m) + '</td><td>' + fBRL(e.m.mqlCost) + '</td>' + '<td>' + fPCT(e.m.mqlRate) + '</td>' + '<td>' + fNUM(e.t.g) + '</td><td>' + fBRL(e.m.custoAg) + '</td><td>' + fNUM(e.t.r) + '</td><td>' + fBRL(e.m.custoRe) + '</td><td>' + fNUM(e.t.f) + '</td><td>' + fBRL(e.t.fv) + '</td><td>' + fX(e.m.roas) + '</td>' +
      '<td>' + fBRL(e.m.cpm) + '</td>' + '<td>' + fPCT(e.m.ctr) + '</td><td>' + fNUM(e.t.v) + '</td><td>' + fBRL(e.m.custoPv) + '</td>' + '<td>' + fPCT(e.m.connect) + '</td>' + '' + '<td>' + fPCT(e.m.conv) + '</td>' + '<td>' + fPCT(e.m.track) + '</td><td>' + fPCT(total > 0 ? e.t.s / total : 0) + '</td>' + gargaloCell(e) + '</tr>';
  }).join('');
  $(tbodyId).innerHTML = html;
  if (tbodyId === 'tbody') applyCols();
  const sr = semRastreio(S.filtered);
  $('tabNote').textContent = S.vis === 'com' && sr.n && level !== 'page' ? fNUM(sr.n) + ' venda(s) (' + fBRL(sr.v) + ') sem campanha que bata com o Meta. Entram nos totais do topo; as que não têm campanha nenhuma não aparecem nesta tabela.' : '';
}
/* Esconde as colunas que não são da visão atual (Perpétuo = mídia, Comercial = CRM). */
const COLS_OFF = {perp: ['ag', 'custoAg', 're', 'custoRe', 'fe', 'fat', 'roas'], com: ['mqlCost', 'cpm', 'ctr', 'pv', 'custoPv', 'connect', 'conv', 'track', 'share']};
function applyCols() {
  const off = (COLS_OFF[S.vis] || []).concat(reunioesOk() ? [] : ['ag', 'custoAg', 're', 'custoRe']), idx = [];
  [...$('thead').children].forEach((th, i) => { if (off.indexOf(th.dataset.sort) > -1 || (S.vis === 'com' && th.textContent === 'Pior KPI')) idx.push(i + 1); });
  let st = $('colsStyle'); if (!st) { st = document.createElement('style'); st.id = 'colsStyle'; document.head.appendChild(st); }
  st.textContent = idx.map(n => '#details table tr > :nth-child(' + n + ')').join(',') + (idx.length ? '{display:none}' : '');
}
function renderCrumb() {
  const el = $('crumb');
  const ativo = (S.level === 'adset' || S.level === 'ad') && (S.drill.campName || S.drill.adsetName);
  if (!ativo) { el.hidden = true; el.innerHTML = ''; return; }
  const chip = (rot, nome, acao) => '<span class="sel-chip"><span>' + rot + ': <b>' + esc(nome) + '</b></span><button type="button" data-crumb="' + acao + '" aria-label="Remover filtro de ' + rot.toLowerCase() + '" title="Remover">✕</button></span>';
  let c = '<span class="sel-label">Mostrando apenas:</span>';
  if (S.drill.campName) c += chip('Campanha', S.drill.campName, 'clearcamp');
  if (S.drill.adsetName && S.level === 'ad') c += chip('Conjunto', S.drill.adsetName, 'clearadset');
  el.innerHTML = c; el.hidden = false;
}
function setLevel(level, keepDrill) {
  S.level = level;
  if (!keepDrill) S.drill = {camp:'', campName:'', adset:'', adsetName:''};
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.level === level));
  $('tableSearch').value = '';
  $('detailSub').textContent = level === 'page' ? 'Compare as páginas no período selecionado' : 'Compare a performance por ' + COLS[level].label.toLowerCase();
  renderTable();
}
/* ================= decisão ================= */
function renderDecision() {
  const t = sum(S.filtered), m = metrics(t), g = S.targets || {};
  const pr = prevRange(), pv = pr ? sum(S.rows.filter(r => r.d >= pr.s && r.d <= pr.e)) : null, pm = pv ? metrics(pv) : null;
  const stages = [['Impressão → Clique', m.ctr], ['Clique → Visualização da página', m.connect], ['Visualização → Lead', m.conv], ['Lead → MQL', m.mqlRate]].filter(s => s[1] != null);
  const gargalo = stages.length ? stages.slice().sort((a, b) => a[1] - b[1])[0] : null;
  $('summary').innerHTML = 'No período foram <strong>' + fNUM(t.l) + ' leads</strong> (' + fNUM(t.m) + ' MQL) com <strong>' + fBRL(t.s) + '</strong> investidos; CPL de <strong>' + fBRL(m.cpl) + '</strong>' +
    (m.mqlCost != null ? ' e custo por MQL de <strong>' + fBRL(m.mqlCost) + '</strong>' : '') + '. ' +
    (gargalo ? 'A etapa mais fraca do funil é <strong>' + esc(gargalo[0]) + '</strong> (' + fPCT(gargalo[1]) + ').' : '');
  const camps = groupRows('campaign').map(e => ({e, m: metrics(e.t)}));
  const best = camps.filter(x => x.e.t.l > 0 && x.m.cpl != null).sort((a, b) => a.m.cpl - b.m.cpl)[0];
  const worst = camps.filter(x => x.e.t.s > 0 && x.m.cpl != null).sort((a, b) => b.m.cpl - a.m.cpl)[0];
  const pill = (txt, cls) => '<span class="pill ' + cls + '">' + txt + '</span>';
  $('pills').innerHTML = [
    best ? pill('Melhor CPL: ' + esc(best.e.name) + ' · ' + fBRL(best.m.cpl), 'good') : '',
    worst && worst !== best ? pill('Maior CPL: ' + esc(worst.e.name) + ' · ' + fBRL(worst.m.cpl), 'bad') : '',
    pill('CTR: ' + fPCT(m.ctr) + (g.ctr ? ' · meta ' + fPCT(g.ctr) : ''), g.ctr ? ((m.ctr || 0) < g.ctr ? 'bad' : 'good') : ''),
    pill('Taxa MQL: ' + fPCT(m.mqlRate) + (g.mqlRate ? ' · meta ' + fPCT(g.mqlRate) : ''), g.mqlRate ? ((m.mqlRate || 0) < g.mqlRate ? 'bad' : 'good') : '')
  ].join('');
  const al = [];
  const sp = camps.map(x => x.e.t.s).filter(v => v > 0).sort((a, b) => a - b), med = sp.length ? sp[Math.floor(sp.length / 2)] : 0;
  camps.forEach(x => { if (x.e.t.l === 0 && x.e.t.s >= med && med > 0) al.push({c:'critical', t: esc(x.e.name) + ' gastou ' + fBRL(x.e.t.s) + ' sem lead.'}); });
  if (pm && pm.cpl && m.cpl && (m.cpl - pm.cpl) / pm.cpl > .15) al.push({c:'critical', t:'CPL subiu ' + (((m.cpl - pm.cpl) / pm.cpl) * 100).toFixed(1).replace('.', ',') + '% versus o período anterior.'});
  if (pm && pm.ctr && m.ctr && (m.ctr - pm.ctr) / pm.ctr < -.15) al.push({c:'critical', t:'CTR caiu ' + (Math.abs((m.ctr - pm.ctr) / pm.ctr) * 100).toFixed(1).replace('.', ',') + '% versus o período anterior.'});
  if (g.cpl && m.cpl && m.cpl > g.cpl) al.push({c:'critical', t:'CPL atual (' + fBRL(m.cpl) + ') acima da meta (' + fBRL(g.cpl) + ').'});
  if (g.mqlCost && m.mqlCost && m.mqlCost > g.mqlCost) al.push({c:'critical', t:'Custo por MQL (' + fBRL(m.mqlCost) + ') acima da meta (' + fBRL(g.mqlCost) + ').'});
  if (g.mqlRate && (m.mqlRate || 0) < g.mqlRate) al.push({c:'critical', t:'Taxa de MQL (' + fPCT(m.mqlRate) + ') abaixo da meta (' + fPCT(g.mqlRate) + ').'});
  if (g.pageConversion && (m.conv || 0) < g.pageConversion) al.push({c:'critical', t:'Conversão da página (' + fPCT(m.conv) + ') abaixo da meta (' + fPCT(g.pageConversion) + ').'});
  if (best) al.push({c:'good', t:'Oportunidade: ' + esc(best.e.name) + ' tem o menor CPL do período.'});
  if (!al.length) al.push({c:'good', t:'Nenhum alerta crítico com os dados do período.'});
  $('alerts').innerHTML = al.slice(0, 6).map(a => '<div class="alert ' + a.c + '"><i></i><span>' + a.t + '</span></div>').join('');
}
function renderDiag() {
  const d = S.diagnostics; if (!d) return;
  const L = d.leads, M = d.match, C = d.crm || {};
  const li = [
    'Fonte de MQL: ' + d.mqlRegra + '.',
    'Meta: ' + NUM.format(d.metaRows) + ' registros (sem página: ' + NUM.format(d.metaSemPagina) + '; sem Ad ID: ' + NUM.format(d.metaSemId) + ').',
    'Inscritos (aba ' + d.fonte + '): ' + NUM.format(L.linhas) + ' linhas lidas · ' + NUM.format(d.leadsUnicos) + ' leads contados (' + NUM.format(d.pessoasUnicas || 0) + ' pessoas únicas) · ' + NUM.format(L.duplicados) + ' repetidos removidos.',
    'Contagem de leads: ' + (d.dedupModo === 'email' ? 'cada e-mail conta 1x no total.' : 'cada e-mail conta 1x por campanha.'),
    'Ignorados: ' + NUM.format(L.semEmail) + ' sem e-mail válido, ' + NUM.format(L.semData) + ' sem data, ' + NUM.format(L.antesDoInicio) + ' antes do início, ' + NUM.format(L.foraDaCampanha) + ' de outras campanhas · ' + NUM.format(L.semCampanha || 0) + ' sem campanha informada (contam como não rastreados).',
    'Cruzamento Meta x inscrito: ' + NUM.format(M.anuncio) + ' por anúncio · ' + NUM.format(M.conjunto) + ' por conjunto · ' + NUM.format(M.campanha) + ' por campanha · ' + NUM.format(M.semMatch) + ' sem correspondência.',
    'CRM: ' + NUM.format(C.linhasPipe || 0) + ' linhas em dados_pipe e ' + NUM.format(C.linhasPipefy || 0) + ' no Pipefy' + (C.erro ? ' · ERRO: ' + C.erro : '') + '. Última reunião na fonte: ' + (C.ultimaReuniao ? C.ultimaReuniao.split('-').reverse().join('/') : 'nenhuma') + '. Vendas: Pipefy, Negócio Ganho com origem ' + ((MEMO[S.prod] && MEMO[S.prod].d.origens) || []).join(' ou ').toUpperCase() + ', uma vez por pessoa.',
    d.semGasto ? ('Estrutura da campanha (Meta): ' + (d.semGasto.erro ? (d.semGasto.erro === 'desligado' ? 'desligada.' : 'não carregada — ' + d.semGasto.erro) : NUM.format(d.semGasto.adsets) + ' públicos e ' + NUM.format(d.semGasto.ads) + ' anúncios sem gasto incluídos na tabela.')) : ''
  ];
  $('diag').innerHTML = li.filter(Boolean).map(x => '<li>' + esc(x) + '</li>').join('');
}
/* ================= status Meta ================= */
/* Status/orçamento: busca só o que está na tela (nível atual + campanha/público selecionados) e guarda o último valor no navegador
   para aparecer na hora enquanto a Meta responde. */
const STATUS_LS = 'vita_status_cache_v1';
try { const c = JSON.parse(localStorage.getItem(STATUS_LS) || 'null'); if (c && c.s && Date.now() - c.t < 86400000) S.statuses = c.s; } catch (e) {}
S.fresh = {ads:{}, adsets:{}, campaigns:{}};
function saveStatusCache() { try { localStorage.setItem(STATUS_LS, JSON.stringify({t: Date.now(), s: S.statuses})); } catch (e) {} }
function resetStatusFresh() { S.fresh = {ads:{}, adsets:{}, campaigns:{}}; if (S.statusState !== 'loading') S.statusState = 'idle'; }
async function loadStatuses() {
  if (S.statusState === 'loading' || S.statusState === 'error') return;
  const ids = {ads:[], adsets:[], campaigns:[]};
  const add = (k, v) => { if (/^\d+$/.test(v || '') && !S.fresh[k][v] && ids[k].indexOf(v) < 0) ids[k].push(v); };
  const lvl = S.level;
  (S.filtered.length ? S.filtered : S.rows).forEach(r => {
    if (lvl === 'campaign') { add('campaigns', r.ci); return; }
    if (lvl !== 'adset' && lvl !== 'ad') return;
    if (S.drill.camp && kCamp(r) !== S.drill.camp) return;
    if (lvl === 'ad' && S.drill.adset && kSet(r) !== S.drill.adset) return;
    if (lvl === 'adset') add('adsets', r.ai); else add('ads', r.ni);
  });
  if (!ids.ads.length && !ids.adsets.length && !ids.campaigns.length) { if (S.statusState === 'idle') S.statusState = 'ready'; return; }
  S.statusState = 'loading';
  try {
    const r = await rpc('getEntityStatuses', ids);
    ['ads', 'adsets', 'campaigns'].forEach(k => { Object.assign(S.statuses[k], r[k] || {}); ids[k].forEach(id => { S.fresh[k][id] = true; }); });
    S.statusState = 'ready';
    saveStatusCache();
  } catch (e) { S.statusState = 'error'; notice([e.message], true); }
  renderTable();
}
/* ================= ações protegidas ================= */
function requireAuth(fn) { if (admin()) fn(); else alert('Sua conta só visualiza. Para alterar, peça acesso à coordenação.'); }
function refreshAuthUi() {
  document.body.classList.toggle('sou-admin', admin()); document.body.classList.toggle('sou-dono', dono());
  $('importBtn').hidden = $('vImportBtn').hidden = $('goalsBtn').hidden = !admin();
  $('goalsTopBtn').hidden = !admin() || S.prod === 'ven';
  $('userNome').textContent = S.user ? S.user.nome : ''; $('userPerfil').textContent = S.user ? (dono() ? 'Coordenação' : admin() ? 'Vê e altera' : 'Só visualiza') : '';
}
/* ================= login com a conta Google da 4blue ================= */
function telaLogin(erro) {
  $('loading').hidden = true; $('login').hidden = false; document.body.classList.add('sem-login'); $('loginErr').textContent = erro || '';
  const iniciar = () => {
    google.accounts.id.initialize({client_id: CFG.GOOGLE_CLIENT_ID, hd: CFG.DOMINIO, callback: entrarGoogle, ux_mode: 'popup'});
    google.accounts.id.renderButton($('botao-google'), {theme: 'filled_blue', size: 'large', text: 'signin_with', shape: 'pill', locale: 'pt-BR'});
  };
  if (window.google && google.accounts) return iniciar();
  const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = iniciar;
  s.onerror = () => { $('loginErr').textContent = 'O botão do Google não carregou. Confira a internet ou um bloqueador do navegador.'; };
  document.head.appendChild(s);
}
async function entrarGoogle(resp) {
  $('botao-google').innerHTML = '<p>Entrando…</p>'; $('loginErr').textContent = '';
  try {
    const r = await fetch(CFG.API_URL, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({action: 'login', credential: resp.credential})}).then(x => x.json());
    if (!r.ok) return telaLogin(r.erro);
    S.token = r.token; try { sessionStorage.setItem('perp_token', S.token); } catch (e) {}
    entrou(r.user);
  } catch (e) { telaLogin('Não consegui falar com o servidor. Tente de novo.'); }
}
function entrou(user) {
  S.user = user; $('login').hidden = true; document.body.classList.remove('sem-login');
  refreshAuthUi(); loadHistory(); reloadCurrent();
}
function sair(msg) {
  const t = S.token; S.token = ''; S.user = null; limparMemo();
  // Tira da tela e do navegador o que foi carregado na sessão.
  S.rows = []; S.filtered = []; S.vendas = []; S.tri = []; VS.tri = []; TRI.quentes = []; ACE.lista = []; VS.rows = []; VS.dias = []; VS.pos = null; VS.posLista = []; VEN.itens = []; VEN.lista = [];
  $('camModal').hidden = $('goalModal').hidden = $('aceModal').hidden = true; $('camLista').innerHTML = $('camTitle').textContent = '';
  ['kpis', 'vKpis', 'tbody', 'vtbody', 'historyBody', 'venBox', 'posBox', 'triBox', 'aceLista', 'goals'].forEach(id => { $(id).innerHTML = ''; });
  try { sessionStorage.removeItem('perp_token'); localStorage.removeItem(STATUS_LS); } catch (e) {}
  if (t && !msg) fetch(CFG.API_URL, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({action: 'sair', token: t})}).catch(() => {});
  telaLogin(msg);
}
async function checkSession() {
  if (!S.token) return telaLogin();
  try { entrou(await rpc('sessao')); } catch (e) { if (S.token) telaLogin(e.message); }
}
async function loadHistory() {
  const body = $('historyBody'); if (!S.token) return;
  body.innerHTML = '<tr><td colspan="6" class="empty">Carregando histórico...</td></tr>';
  try {
    const rows = await rpc('getAuditLog');
    body.innerHTML = rows.length ? rows.map(r => '<tr><td>' + esc(r.timestamp) + '</td><td>' + esc(r.user) + '</td><td>' + esc(r.entity) + '</td><td>' + esc(r.action) + '</td><td>' + esc(r.before) + '</td><td>' + esc(r.after) + '</td></tr>').join('') : '<tr><td colspan="6" class="empty">Nenhuma alteração registrada ainda.</td></tr>';
  } catch (e) { body.innerHTML = '<tr><td colspan="6" class="empty">' + esc(e.message) + '</td></tr>'; }
}
const TYPE = {campaign:'campaign', adset:'adset', ad:'ad'};
const TYPE_LABEL = {campaign:'campanha', adset:'conjunto/público', ad:'anúncio'};
function afterWrite() { S.statusState = 'idle'; resetStatusFresh(); renderTable(); loadHistory(); }
function toggleStatus(e, level) {
  level = level || S.level;
  const info = statusInfo(level, e.id); if (!info) return;
  const next = info.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
  if (!confirm('Deseja realmente ' + (next === 'PAUSED' ? 'desativar' : 'ativar') + ' esta ' + TYPE_LABEL[level] + '?\n\n' + e.name)) return;
  rpc('setEntityStatus', TYPE[level], e.id, next).then(afterWrite).catch(err => { notice([err.message], true); renderTable(); });
}
function editBudget(e, level) {
  level = level || S.level;
  const b = budgetView(level, e.id); if (!b.editable) return;
  const txt = prompt('Novo orçamento ' + (b.type === 'DAILY' ? 'diário' : 'vitalício') + ' em R$ para:\n' + e.name, b.value.toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2}));
  if (txt === null) return;
  let t = txt.trim().replace(/R\$|\s/g, ''); if (t.indexOf(',') > -1) t = t.replace(/\./g, '').replace(',', '.');
  const v = Number(t);
  if (!isFinite(v) || v < 1) { alert('Informe um valor de pelo menos R$ 1,00.'); return; }
  if (!confirm('Confirmar novo orçamento ' + (b.type === 'DAILY' ? 'diário' : 'vitalício') + ' de ' + fBRL(v) + '?')) return;
  rpc('setEntityBudget', TYPE[level], e.id, v, b.type).then(afterWrite).catch(err => { notice([err.message], true); renderTable(); });
}
/* ================= prévia ================= */
function igOk(u) { return /^https:\/\/([a-z0-9-]+\.)*(instagram|facebook)\.com\//i.test(u || ''); }
function openPreview(e) {
  const direto = S.links[e.id];
  if (igOk(direto)) { window.open(direto, '_blank', 'noopener'); return; }
  // Sem link salvo: abre a aba já no clique (evita bloqueio de pop-up) e redireciona quando a Meta responder.
  const w = window.open('', '_blank');
  if (w) { try { w.document.write('<p style="font-family:sans-serif;padding:24px">Abrindo prévia do anúncio…</p>'); } catch (x) {} }
  rpc('getAdPreview', e.id, 'INSTAGRAM_STANDARD').then(p => {
    const u = igOk(p.permalink) ? p.permalink : igOk(p.src) ? p.src : '';
    if (u && w) { w.location.href = u; }
    else { if (w) w.close(); notice(['Não foi possível abrir a prévia deste anúncio.' + (p.error ? ' ' + p.error : '')], true); }
  }).catch(err => { if (w) w.close(); notice(['Prévia: ' + err.message], true); });
}
/* ================= importação Meta ================= */
async function importMeta() {
  const box = $('importStatus'), btn = $('importBtn'); box.hidden = false; box.textContent = 'Importando os últimos 7 dias do Meta. Aguarde...'; btn.disabled = true;
  try {
    const r = await rpc('syncMetaPerpetuo', S.prod);
    box.textContent = 'Meta importado: ' + r.since + ' a ' + r.until + ' · ' + NUM.format(r.importedRows) + ' registros.' + (r.hasMore ? ' Houve limite de tempo; clique novamente.' : '');
    S.forcar = true; await load(true);
  } catch (e) { box.textContent = 'Falha na importação: ' + e.message; }
  finally { btn.disabled = false; }
}
/* ================= eventos ================= */
function setSidebar(colapsada) {
  document.body.classList.toggle('side-collapsed', colapsada);
  const b = $('sideToggle');
  b.textContent = colapsada ? '»' : '«';
  b.setAttribute('aria-expanded', String(!colapsada));
  b.setAttribute('aria-label', colapsada ? 'Expandir menu' : 'Recolher menu');
  b.title = colapsada ? 'Expandir menu' : 'Recolher menu';
  try { localStorage.setItem('vita_side_collapsed', colapsada ? '1' : '0'); } catch (e) {}
  setTimeout(() => { if (S.chart) S.chart.resize(); }, 250);
}
function bind() {
  $('sideToggle').onclick = () => setSidebar(!document.body.classList.contains('side-collapsed'));
  try { if (localStorage.getItem('vita_side_collapsed') === '1') setSidebar(true); } catch (e) {}
  $('refreshBtn').onclick = () => { S.forcar = true; reloadCurrent(); };
  ['since', 'until', 'pageFilter'].forEach(id => $(id).addEventListener('change', () => { if (id === 'pageFilter') fillCascade(true); applyFilters(); }));
  $('campSearch').addEventListener('input', () => { S.drill = {camp:'', campName:'', adset:'', adsetName:''}; fillCascade(false); applyFilters(); });
  $('adsetFilter').addEventListener('change', () => { $('adFilter').value = ''; fillCascade(true); applyFilters(); });
  $('adFilter').addEventListener('change', applyFilters);
  /* Tooltip com o nome completo, depois de 0,6 s com o mouse parado sobre o nome */
  (function () {
    const tip = document.createElement('div'); tip.id = 'nameTip'; document.body.appendChild(tip);
    let timer = null, cur = null;
    const hide = () => { clearTimeout(timer); timer = null; cur = null; tip.classList.remove('on'); };
    document.addEventListener('mouseover', ev => {
      const td = ev.target.closest && ev.target.closest('td.name-cell[data-tip]');
      if (td === cur) return;
      hide();
      if (!td) return;
      cur = td;
      timer = setTimeout(() => {
        tip.innerHTML = esc(td.dataset.tip) + (td.dataset.tip2 ? '<small>' + esc(td.dataset.tip2) + '</small>' : '');
        const r = td.getBoundingClientRect();
        tip.style.left = Math.max(8, Math.min(r.left, innerWidth - 540)) + 'px';
        tip.style.top = (r.bottom + 6) + 'px';
        tip.classList.add('on');
      }, 600);
    });
    document.addEventListener('mouseleave', hide);
    document.addEventListener('scroll', hide, true);
    document.addEventListener('click', hide, true);
  })();
  $('resetBtn').onclick = () => {
    ['campSearch', 'tableSearch'].forEach(id => $(id).value = ''); $('pageFilter').value = ''; $('statusFilter').value = 'all';
    const days = S.rows.map(r => r.d).sort(); $('since').value = days[0] || ''; $('until').value = days[days.length - 1] || '';
    fillCascade(false); setLevel('campaign'); applyFilters();
  };
  document.querySelectorAll('.tab').forEach(b => b.onclick = () => {
    const l = b.dataset.level;
    if (l === 'campaign' || l === 'page') setLevel(l, false);
    else { if (l === 'adset') { S.drill.adset = ''; S.drill.adsetName = ''; } setLevel(l, true); }
  });
  $('tableSearch').addEventListener('input', renderTable); $('statusFilter').addEventListener('change', renderTable);
  ['thead'].forEach(id => $(id).addEventListener('click', ev => {
    const th = ev.target.closest('th[data-sort]'); if (!th) return;
    const k = th.dataset.sort; S.sort = S.sort.key === k ? {key:k, dir:S.sort.dir === 'asc' ? 'desc' : 'asc'} : {key:k, dir:(k === 'name' || k === 'status') ? 'asc' : 'desc'};
    renderTable();
  }));
  $('crumb').addEventListener('click', ev => {
    const b = ev.target.closest('button[data-crumb]'); if (!b) return;
    if (b.dataset.crumb === 'clearcamp') S.drill = {camp:'', campName:'', adset:'', adsetName:''};
    else { S.drill.adset = ''; S.drill.adsetName = ''; }
    renderTable();
  });
  [['tbody', 'view', null]].forEach(([id, viewKey, fixo]) => $(id).addEventListener('click', ev => {
    const el = ev.target.closest('[data-i]'); if (!el) return;
    const e = (S[viewKey] || [])[Number(el.dataset.i)]; if (!e) return;
    const level = fixo || S.level;
    if (el.dataset.drill === 'campaign') { S.drill = {camp:e.campKey, campName:e.campName, adset:'', adsetName:''}; setLevel('adset', true); return; }
    if (el.dataset.drill === 'adset') { S.drill = {camp:e.campKey, campName:e.campName, adset:e.adsetKey, adsetName:e.adsetName}; setLevel('ad', true); return; }
    const act = el.dataset.act;
    if (act === 'preview') openPreview(e);
    else if (act === 'status') requireAuth(() => toggleStatus(e, level));
    else if (act === 'budget') requireAuth(() => editBudget(e, level));
  }));
  $('logoutBtn').onclick = $('logoutBtn2').onclick = () => sair(); $('goalsTopBtn').onclick = openGoals;
  $('camFechar').onclick = () => $('camModal').hidden = true; $('camModal').addEventListener('click', e => { if (e.target === $('camModal')) $('camModal').hidden = true; });
  $('goalsBtn').onclick = openGoals; $('goalCancel').onclick = () => $('goalModal').hidden = true; $('goalSave').onclick = saveGoals;
  $('goalModal').addEventListener('click', e => { if (e.target === $('goalModal')) $('goalModal').hidden = true; });
  $('importBtn').onclick = () => requireAuth(importMeta);
  document.querySelectorAll('.nav button').forEach(b => b.onclick = () => {
    if (b.id === 'acessosBtn') return;
    if (b.dataset.ir) { setProduto(b.dataset.ir); return; }
    if (triOn() && b.dataset.target !== 'top') { if (S.prod === 'plr') setPos('curso'); else setVis('perp'); }
    document.querySelectorAll('.nav button').forEach(x => x.classList.remove('active')); b.classList.add('active');
    const el = $(b.dataset.target); if (el) el.scrollIntoView({behavior:'smooth', block:'start'});
    if (b.dataset.target === 'history' && S.token) loadHistory();
    if ((S.prod === 'plr' || S.prod === 'ven') && b.dataset.target !== 'top' && b.dataset.target !== 'history') setProduto('mdl');
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    $('goalModal').hidden = true; $('camModal').hidden = $('aceModal').hidden = true;
  });
}
/* ==========================================================================
 * PRO LABORE & PLR (venda direta): dados de getDashboardData('plr'), datas próprias.
 * ========================================================================== */
const VS = {
  rows: [], dias: [], diag: null, cfg: null, err: '', links: {}, syncedAt: '', busy: false,
  level: 'campaign', drill: {camp:'', campName:'', adset:'', adsetName:''}, sort: {key:'receita', dir:'desc'},
  view: [], chart: null, state: 'idle', fresh: {ads:{}, adsets:{}, campaigns:{}}, autoSince: '', autoUntil: ''
};
const V_COLS = {campaign: {label:'Campanha', budget:true}, adset: {label:'Público / Conjunto', budget:true}, ad: {label:'Anúncio', budget:false}};
const fX = v => v == null ? '—' : v.toFixed(2).replace('.', ',') + 'x';
const vEmptyDrill = () => ({camp:'', campName:'', adset:'', adsetName:''});
const vIn = (r, de, ate) => (!de || r.d >= de) && (!ate || r.d <= ate);
const vRange = () => ({de: $('vSince').value, ate: $('vUntil').value});
function vNotice(msgs, error) {
  const b = $('vNotice'); b.classList.toggle('error', !!error); b.hidden = !msgs.length;
  b.innerHTML = msgs.length ? '<ul>' + msgs.map(m => '<li>' + esc(m) + '</li>').join('') + '</ul>' : '';
}
async function loadSales() {
  if (VS.busy) return;
  const k = S.prod;
  VS.busy = true; $('refreshBtn').disabled = true; $('loading').hidden = false;
  try {
    const forcar = S.forcar === true; S.forcar = false;
    const d = await fetchProd(k, forcar);
    if (k !== S.prod) return;
    VS.err = '';
    VS.rows = d.rows || []; VS.dias = d.dias || []; VS.diag = d.diag || null; VS.cfg = d.config || null;
    VS.pos = d.pos || null; VS.tri = d.trilha || []; VS.links = d.links || {}; S.config = d.config; VS.syncedAt = d.metaSyncedAt || '';
    VS.fresh = {ads:{}, adsets:{}, campaigns:{}}; if (VS.state !== 'loading') VS.state = 'idle';
    setBrand(d.config);
    $('updated').innerHTML = 'Planilhas lidas<br>' + esc(d.updatedAt) + (d.metaSyncedAt ? '<br>Meta: ' + esc(new Date(d.metaSyncedAt).toLocaleString('pt-BR')) : '');
    vSetupDates(); renderSales();
    prefetchOutros();
  } catch (e) {
    VS.err = e.message; renderSales();
  } finally { VS.busy = false; $('refreshBtn').disabled = false; $('loading').hidden = true; if (k !== S.prod) reloadCurrent(); }
}
function vSetupDates() {
  const days = VS.rows.map(r => r.d).concat(VS.dias.map(r => r.d)).filter(Boolean).sort();
  if (!days.length) return;
  const min = days[0], max = days[days.length - 1];
  $('vSince').min = $('vUntil').min = min; $('vSince').max = $('vUntil').max = max;
  if (!$('vSince').value || $('vSince').value === VS.autoSince) $('vSince').value = min;
  if (!$('vUntil').value || $('vUntil').value === VS.autoUntil) $('vUntil').value = max;
  VS.autoSince = min; VS.autoUntil = max;
}
function vPrevRange() {
  const a = $('vSince').value, b = $('vUntil').value; if (!a || !b) return null;
  const A = new Date(a + 'T12:00:00Z'), B = new Date(b + 'T12:00:00Z');
  const n = Math.round((B - A) / 86400000) + 1;
  const e = new Date(A.getTime() - 86400000), s = new Date(e.getTime() - (n - 1) * 86400000);
  return {s: s.toISOString().slice(0, 10), e: e.toISOString().slice(0, 10)};
}
const V_ZERO = () => ({s:0, im:0, k:0, v:0, ic:0, vn:0, vr:0, ob:0, obr:0, lq:0, rn:0, rr:0, un:0, ur:0});
function vSum(rows) { const t = V_ZERO(); rows.forEach(r => { for (const f in t) t[f] += r[f] || 0; }); return t; }
function vSumDias(de, ate) {
  const t = {n:0, r:0, ob:0, obr:0, lq:0, rn:0, rr:0};
  VS.dias.forEach(x => { if (vIn(x, de, ate)) for (const f in t) t[f] += x[f] || 0; });
  return t;
}
function vMetrics(t) {
  return {roas: div(t.vr, t.s), cpa: div(t.s, t.vn), ticket: div(t.vr, t.vn), cpm: t.im > 0 ? t.s / t.im * 1000 : null, ctr: div(t.k, t.im), connect: div(t.v, t.k), conv: div(t.vn, t.v),
    custoPv: div(t.s, t.v), pageCk: div(t.ic, t.v), ckVenda: div(t.vn, t.ic), custoCk: div(t.s, t.ic), obRate: div(t.ob, t.vn)};
}
function vKpiCards(items) {
  return items.map(([label, value, foot, cls, cur, prev, inv, tip, extra]) => {
    let d = '<span class="kpi-delta">Sem comparativo</span>';
    if (cur != null && prev) {
      const v = (cur - prev) / Math.abs(prev), good = inv ? v < 0 : v > 0;
      d = '<span class="kpi-delta ' + (Math.abs(v) < .005 ? '' : good ? 'good' : 'bad') + '">' + (v > 0 ? '↑ ' : v < 0 ? '↓ ' : '• ') + Math.abs(v * 100).toFixed(1).replace('.', ',') + '% vs período anterior</span>';
    }
    return '<div class="kpi"' + (tip ? ' title="' + esc(tip) + '"' : '') + '><div class="kpi-label">' + esc(label) + '</div><div class="kpi-value ' + cls + '">' + esc(value) + '</div><div class="kpi-footer">' + esc(foot) + '</div>' + (cur === undefined ? '' : d) + (extra || '') + '</div>';
  }).join('');
}
function renderSales() { vRenderTop(); vRenderTable(); vRenderDiag(); renderPos(); renderTri(); }
function vRenderTop() {
  const msgs = [];
  if (VS.err) msgs.push('Vendas: ' + VS.err);
  vNotice(msgs, !!VS.err);
  if (VS.cfg) $('vSub').textContent = 'Hotmart (aba ' + ((VS.diag && VS.diag.fonte) || 'de vendas') + ') x Meta Ads (campanhas com "' + VS.cfg.filtro + '")' + (VS.syncedAt ? ' · Meta atualizado em ' + new Date(VS.syncedAt).toLocaleString('pt-BR') : '') + '.';
  const {de, ate} = vRange(), pr = vPrevRange();
  const t = vSum(VS.rows.filter(r => vIn(r, de, ate))), T = vSumDias(de, ate);
  const pt = pr ? vSum(VS.rows.filter(r => vIn(r, pr.s, pr.e))) : null, PT = pr ? vSumDias(pr.s, pr.e) : null;
  const lucro = T.lq - t.s, plucro = PT && pt ? PT.lq - pt.s : null;
  const G = metasDe('plr'), M = mesesDe(de, ate), cv = div(t.vn, t.v), pcv = pt && div(pt.vn, pt.v), pvC = div(t.s, t.v);
  renderGoals();
  $('vKpis').innerHTML = vKpiCards([
    ['Investimento', fBRL(t.s), 'Meta Ads', 'accent', t.s, pt && pt.s, true],
    ['Vendas', fNUM(T.n), 'Curso, com e sem rastreio', '', T.n, PT && PT.n, false, '', tagMeta(T.n, G.vendasMes * M, false, fMeta)],
    ['Vendas rastreadas', fNUM(t.vn), 'Ligadas a campanha do Meta' + (T.n > t.vn ? ' · ' + fNUM(T.n - t.vn) + ' sem rastreio' : ''), '', t.vn, pt && pt.vn, false, 'Vendas com campanha/conjunto/anúncio que bate com o Meta.'],
    ['Page views', fNUM(t.v), fBRL(pvC) + ' por page view', '', t.v, pt && pt.v, false, 'Visualizações da página de destino (Landing Page Views do Meta).'],
    ['CPA', fBRL(div(t.s, T.n)), 'Investimento ÷ vendas', '', div(t.s, T.n), pt && PT && div(pt.s, PT.n), true, '', tagMeta(div(t.s, T.n), G.cpa, true, fBRL)],
    ['Faturamento total', fBRL(T.r), 'Principal + order bump', 'money', T.r, PT && PT.r, false, '', tagMeta(T.r, G.fatMes * M, false, fBRL)],
    ['ROAS', fX(div(T.r, t.s)), 'Faturamento total ÷ investimento', 'accent', div(T.r, t.s), pt && PT && div(PT.r, pt.s), false, '', tagMeta(div(T.r, t.s), G.roas, false, fX)],
    ['Ticket médio', fBRL(div(T.r, T.n)), 'Faturamento ÷ vendas', '', div(T.r, T.n), PT && div(PT.r, PT.n), false],
    ['Lucro após mídia', fBRL(lucro), 'Faturamento líquido − investimento', lucro >= 0 ? 'money' : '', lucro, plucro, false],
    ['Conversão order bump', fPCT(div(T.ob, T.n)), fNUM(T.ob) + ' bumps · ' + fBRL(T.obr), '', div(T.ob, T.n), PT && div(PT.ob, PT.n), false],
    ['Conversão da página', fPCT(cv), 'Vendas rastreadas ÷ page views', '', cv, pcv, false, 'Fim do fluxo: de cada 100 pessoas que abriram a página vindas do anúncio, quantas compraram.', tagMeta(cv, G.pageConversion, false, fPCT)]
  ]);
  vRenderFunnel(t, T);
  vRenderChart(de, ate);
}
function vRenderFunnel(t, T) {
  const st = [['Impressões', t.im, 'Topo do funil'], ['Cliques no link', t.k, 'CTR'], ['Visualização de página', t.v, 'Connect Rate'],
    ['Checkout iniciado', t.ic, 'Página → checkout'], ['Vendas rastreadas', t.vn, 'Checkout → venda']];
  const widths = [100, 90, 80, 70, 60];
  $('vFunnel').innerHTML = st.map((s, i) => {
    let h = '<div class="stage" style="width:' + widths[i] + '%"><div><b>' + esc(s[0]) + '</b><small>' + esc(s[2]) + '</small></div><div class="v">' + fNUM(s[1]) + '</div></div>';
    if (i < st.length - 1) h += '<div class="conn"><span>↓</span><i>' + fPCT(div(st[i + 1][1], s[1]) || 0) + '</i></div>';
    return h;
  }).join('');
  $('vFunnelFoot').innerHTML = 'CPA <b>' + esc(fBRL(div(t.s, T.n))) + '</b> · Custo por checkout <b>' + esc(fBRL(div(t.s, t.ic))) + '</b> · Página → venda <b>' + esc(fPCT(div(t.vn, t.v))) + '</b>' +
    (t.ic ? '' : '<br><span style="color:var(--yellow)">Sem checkouts no período: confira se o pixel dispara InitiateCheckout no checkout da Hotmart.</span>');
}
function vRenderChart(de, ate) {
  const map = {}, get = d => map[d] || (map[d] = {p:0, b:0, s:0});
  VS.dias.forEach(x => { if (!vIn(x, de, ate)) return; const y = get(x.d); y.p += x.r - x.obr; y.b += x.obr; });
  VS.rows.forEach(r => { if (vIn(r, de, ate) && r.s) get(r.d).s += r.s; });
  const days = Object.keys(map).sort();
  if (VS.chart) { VS.chart.destroy(); VS.chart = null; }
  if (!window.Chart || !days.length) return;
  const tick = {color: '#72757e', font: {size: 10}};
  try {
    VS.chart = new Chart($('vChart'), {
      data: {
        labels: days.map(d => d.slice(8, 10) + '/' + d.slice(5, 7)),
        datasets: [
          {type:'bar', label:'Produto principal', data: days.map(d => map[d].p), backgroundColor:'#087ff566', borderColor:'#087ff5', borderWidth:1, borderRadius:4, stack:'rev', yAxisID:'money'},
          {type:'bar', label:'Order bump', data: days.map(d => map[d].b), backgroundColor:'#20c87566', borderColor:'#20c875', borderWidth:1, borderRadius:4, stack:'rev', yAxisID:'money'},
          {type:'line', label:'Investimento', data: days.map(d => map[d].s), borderColor:'#c8cad0', backgroundColor:'#c8cad0', tension:.35, borderWidth:2, pointRadius:2.5, stack:'inv', yAxisID:'money'}
        ]
      },
      options: {
        responsive:true, maintainAspectRatio:false, animation:false, interaction:{mode:'index', intersect:false},
        plugins: {
          legend: {labels: {color:'#a6a8b1', usePointStyle:true, boxWidth:10, font:{size:11}}},
          tooltip: {backgroundColor:'#18191f', titleColor:'#fff', bodyColor:'#c8cad0', borderColor:'#343740', borderWidth:1, callbacks: {
            title: it => it.length ? days[it[0].dataIndex] : '', label: c => c.dataset.label + ': ' + fBRL(c.raw)
          }}
        },
        scales: {
          x: {stacked:true, ticks: tick, grid: {display:false}},
          money: {stacked:true, position:'left', beginAtZero:true, ticks: Object.assign({callback: v => 'R$ ' + NUM.format(v)}, tick), grid: {color:'rgba(255,255,255,.055)'}}
        }
      }
    });
  } catch (e) { if (window.console) console.error(e); }
}
function vStatusView(level, id) {
  const i = statusInfo(level, id);
  if (!i) return VS.state === 'loading' || VS.state === 'idle' ? {k:'unknown', label:'Carregando...', cls:'b-unk'} : {k:'unknown', label:id ? 'Indisponível' : 'Sem ID', cls:'b-unk'};
  if (i.status === 'PAUSED') return {k:'paused', label:'Desativado', cls:'b-off'};
  if (i.status === 'ACTIVE' && i.effective === 'ACTIVE') return {k:'active', label:'Ativo', cls:'b-on'};
  if (i.status === 'ACTIVE') return {k:'limited', label:'Não entregando', cls:'b-warn'};
  return {k:'unknown', label:i.status === 'UNKNOWN' ? 'Desconhecido' : i.status, cls:'b-unk'};
}
function vBudgetView(level, id) {
  const i = statusInfo(level, id);
  if (!i) return {label: VS.state === 'ready' ? '—' : 'Carregando...', editable:false};
  if (i.dailyBudget > 0) return {label: fBRL(i.dailyBudget / 100) + ' / dia', type:'DAILY', value:i.dailyBudget / 100, editable: i.accountOk};
  if (i.lifetimeBudget > 0) return {label: fBRL(i.lifetimeBudget / 100) + ' total', note:'Vitalício', type:'LIFETIME', value:i.lifetimeBudget / 100, editable: i.accountOk};
  return {label: level === 'campaign' ? 'Nos conjuntos' : 'Na campanha', note: level === 'campaign' ? 'ABO' : 'CBO', editable:false};
}
async function vLoadStatuses() {
  if (VS.state === 'loading' || VS.state === 'error') return;
  const ids = {ads:[], adsets:[], campaigns:[]}, lvl = VS.level, {de, ate} = vRange();
  const add = (k, v) => { if (/^\d+$/.test(v || '') && !VS.fresh[k][v] && ids[k].indexOf(v) < 0) ids[k].push(v); };
  VS.rows.forEach(r => {
    if (!vIn(r, de, ate)) return;
    if (lvl === 'campaign') { add('campaigns', r.ci); return; }
    if (VS.drill.camp && kCamp(r) !== VS.drill.camp) return;
    if (lvl === 'ad' && VS.drill.adset && kSet(r) !== VS.drill.adset) return;
    if (lvl === 'adset') add('adsets', r.ai); else add('ads', r.ni);
  });
  if (!ids.ads.length && !ids.adsets.length && !ids.campaigns.length) { if (VS.state === 'idle') VS.state = 'ready'; return; }
  VS.state = 'loading';
  try {
    const r = await rpc('getEntityStatuses', ids);
    ['ads', 'adsets', 'campaigns'].forEach(k => { Object.assign(S.statuses[k], r[k] || {}); ids[k].forEach(id => { VS.fresh[k][id] = true; }); });
    VS.state = 'ready';
    saveStatusCache();
  } catch (e) { VS.state = 'error'; vNotice([e.message], true); }
  vRenderTable();
}
function vGroup(level) {
  const {de, ate} = vRange(), map = {};
  VS.rows.forEach(r => {
    if (!vIn(r, de, ate)) return;
    if (level !== 'campaign' && VS.drill.camp && kCamp(r) !== VS.drill.camp) return;
    if (level === 'ad' && VS.drill.adset && kSet(r) !== VS.drill.adset) return;
    let key, name;
    if (level === 'campaign') { key = kCamp(r); name = r.c; }
    else if (level === 'adset') { key = kSet(r); name = r.a; }
    else { key = kAd(r); name = r.n; }
    if (!name) return;
    const x = map[key] || (map[key] = {key, name, id:'', campKey:'', campName:'', adsetKey:'', adsetName:'', t: V_ZERO()});
    const id = level === 'campaign' ? r.ci : level === 'adset' ? r.ai : r.ni;
    if (id && !x.id) x.id = id;
    x.campKey = kCamp(r); x.campName = r.c; x.adsetKey = kSet(r); x.adsetName = r.a;
    for (const f in x.t) x.t[f] += r[f] || 0;
  });
  return Object.values(map);
}
function vSortVal(e, key, total) {
  const m = e.m;
  return ({name: norm(e.name), status: vStatusView(VS.level, e.id).label, spend: e.t.s, vendas: e.t.vn, receita: e.t.vr,
    roas: m.roas == null ? -1 : m.roas, cpa: m.cpa == null ? Infinity : m.cpa, ticket: m.ticket || 0, ob: e.t.ob, obRate: m.obRate || 0, reemb: e.t.rn,
    cpm: m.cpm || 0, ctr: m.ctr || 0, pv: e.t.v, custoPv: m.custoPv == null ? Infinity : m.custoPv, connect: m.connect || 0, conv: m.conv || 0, share: total > 0 ? e.t.s / total : 0,
    ck: e.t.ic, pageCk: m.pageCk || 0, ckVenda: m.ckVenda || 0, custoCk: m.custoCk == null ? Infinity : m.custoCk})[key];
}
function vRenderTable() {
  const level = VS.level, cfg = V_COLS[level];
  vLoadStatuses();
  try {
    const cr = $('vCrumb'), ativo = level !== 'campaign' && (VS.drill.campName || VS.drill.adsetName);
    if (!ativo) { cr.hidden = true; cr.innerHTML = ''; }
    else {
      const chip = (rot, nome, acao) => '<span class="sel-chip"><span>' + rot + ': <b>' + esc(nome) + '</b></span><button type="button" data-vcrumb="' + acao + '" aria-label="Remover filtro de ' + rot.toLowerCase() + '" title="Remover">✕</button></span>';
      cr.innerHTML = '<span class="sel-label">Mostrando apenas:</span>' + (VS.drill.campName ? chip('Campanha', VS.drill.campName, 'clearcamp') : '') + (VS.drill.adsetName && level === 'ad' ? chip('Conjunto', VS.drill.adsetName, 'clearadset') : '');
      cr.hidden = false;
    }
    let list = vGroup(level);
    const total = list.reduce((a, e) => a + e.t.s, 0);
    list.forEach(e => { e.m = vMetrics(e.t); });
    const q = norm($('vSearch').value), sf = $('vStatus').value;
    list = list.filter(e => {
      if (q && norm(e.name + ' ' + e.campName + ' ' + e.adsetName).indexOf(q) < 0) return false;
      if (sf !== 'all' && vStatusView(level, e.id).k !== sf) return false;
      return true;
    });
    list.sort((a, b) => {
      const va = vSortVal(a, VS.sort.key, total), vb = vSortVal(b, VS.sort.key, total);
      const c = typeof va === 'string' ? va.localeCompare(vb, 'pt-BR') : va - vb;
      return VS.sort.dir === 'asc' ? c : -c;
    });
    VS.view = list;
    const arrow = k => VS.sort.key === k ? '<span class="arrow">' + (VS.sort.dir === 'asc' ? '▲' : '▼') + '</span>' : '';
    const th = (k, l) => '<th class="sortable" data-vsort="' + k + '">' + esc(l) + arrow(k) + '</th>';
    $('vthead').innerHTML = '<th>Ativar / Desativar</th>' + th('name', cfg.label) + (level === 'ad' ? '<th>Prévia</th>' : '') + th('status', 'Status') + (cfg.budget ? '<th>Orçamento</th>' : '') +
      th('spend', 'Investimento') + th('vendas', 'Vendas') + th('receita', 'Faturamento') + th('roas', 'ROAS') + th('cpa', 'CPA') + th('ticket', 'Ticket médio') + th('ob', 'Order bumps') + th('obRate', '% bump') + th('reemb', 'Reembolsos') +
      th('cpm', 'CPM') + th('ctr', 'CTR') + th('pv', 'Page views') + th('custoPv', 'Custo por PV') + th('connect', 'Connect Rate') + th('ck', 'Checkouts') + th('custoCk', 'Custo por checkout') + th('pageCk', 'Página → checkout') + th('ckVenda', 'Checkout → venda') + th('conv', 'Página → venda') + th('share', '% do investimento');
    const colCount = $('vthead').children.length;
    if (!list.length) {
      $('vtbody').innerHTML = '<tr><td colspan="' + colCount + '" class="empty">' + (VS.rows.length ? 'Nenhum resultado para os filtros selecionados.' : 'Ainda sem dados do Meta neste período.') + '</td></tr>';
    } else {
      const T = V_ZERO();
      list.forEach(e => { for (const f in T) T[f] += e.t[f]; });
      const Tm = vMetrics(T);
      const roasCls = v => v == null ? '' : v >= 1 ? 'roas-good' : 'roas-bad';
      let html = '<tr class="total"><td>—</td><td>Total (' + NUM.format(list.length) + (list.length === 1 ? ' item' : ' itens') + ')</td>' + (level === 'ad' ? '<td>—</td>' : '') + '<td>—</td>' + (cfg.budget ? '<td>—</td>' : '') +
        '<td>' + fBRL(T.s) + '</td><td>' + fNUM(T.vn) + '</td><td>' + fBRL(T.vr) + '</td><td>' + fX(Tm.roas) + '</td><td>' + fBRL(Tm.cpa) + '</td><td>' + fBRL(Tm.ticket) + '</td><td>' + fNUM(T.ob) + '</td><td>' + fPCT(Tm.obRate) + '</td><td>' + fNUM(T.rn) + '</td>' +
        '<td>' + fBRL(Tm.cpm) + '</td><td>' + fPCT(Tm.ctr) + '</td><td>' + fNUM(T.v) + '</td><td>' + fBRL(Tm.custoPv) + '</td><td>' + fPCT(Tm.connect) + '</td><td>' + fNUM(T.ic) + '</td><td>' + fBRL(Tm.custoCk) + '</td><td>' + fPCT(Tm.pageCk) + '</td><td>' + fPCT(Tm.ckVenda) + '</td><td>' + fPCT(Tm.conv) + '</td><td>100,00%</td></tr>';
      html += list.map((e, i) => {
        const nameCell = level === 'ad' ? esc(e.name) : '<button type="button" class="link" data-vdrill="' + level + '" data-vi="' + i + '"><span>' + esc(e.name) + '</span><span class="ar">›</span></button>';
        const sv = vStatusView(level, e.id), info = statusInfo(level, e.id);
        const can = !!(e.id && info && info.accountOk && (info.status === 'ACTIVE' || info.status === 'PAUSED'));
        const on = info && info.status === 'ACTIVE';
        const toggleTd = '<td><div class="toggle-wrap"><button type="button" class="toggle ' + (on ? 'on' : '') + '" data-vact="status" data-vi="' + i + '" ' + (can ? '' : 'disabled ') +
          'aria-label="' + (on ? 'Desativar' : 'Ativar') + ' ' + esc(cfg.label.toLowerCase()) + '" title="' + (can ? (on ? 'Desativar' : 'Ativar') : (e.id ? 'Status indisponível' : 'Sem ID Meta')) + '"></button><span class="toggle-label">' + (on ? 'Ligado' : info && info.status === 'PAUSED' ? 'Desligado' : '—') + '</span></div></td>';
        const statusTd = '<td><span class="badge ' + sv.cls + '">' + esc(sv.label) + '</span></td>';
        let budgetTd = '';
        if (cfg.budget) {
          const b = vBudgetView(level, e.id);
          budgetTd = '<td><div class="budget"><b>' + esc(b.label) + '</b>' + (b.note ? '<small>' + esc(b.note) + '</small>' : '') +
            (b.editable ? '<button type="button" class="edit" data-vact="budget" data-vi="' + i + '" title="Alterar orçamento">✎</button>' : '') + '</div></td>';
        }
        const prev = level === 'ad' ? '<td>' + (e.id ? '<button type="button" class="preview-btn" data-vact="preview" data-vi="' + i + '">Ver prévia ↗</button>' : '<span>Sem Ad ID</span>') + '</td>' : '';
        const tip2 = level === 'campaign' ? 'Clique para abrir os conjuntos' : level === 'adset' ? 'Clique para abrir os anúncios · Campanha: ' + e.campName : 'Campanha: ' + e.campName + ' · Conjunto: ' + e.adsetName;
        return '<tr>' + toggleTd + '<td class="name-cell" data-tip="' + esc(e.name) + '" data-tip2="' + esc(tip2) + '">' + nameCell + '</td>' + prev + statusTd + budgetTd +
          '<td>' + fBRL(e.t.s) + '</td><td>' + fNUM(e.t.vn) + '</td><td>' + fBRL(e.t.vr) + '</td><td class="' + roasCls(e.m.roas) + '">' + fX(e.m.roas) + '</td><td>' + fBRL(e.m.cpa) + '</td><td>' + fBRL(e.m.ticket) + '</td><td>' + fNUM(e.t.ob) + '</td><td>' + fPCT(e.m.obRate) + '</td><td>' + fNUM(e.t.rn) + '</td>' +
          '<td>' + fBRL(e.m.cpm) + '</td><td>' + fPCT(e.m.ctr) + '</td><td>' + fNUM(e.t.v) + '</td><td>' + fBRL(e.m.custoPv) + '</td><td>' + fPCT(e.m.connect) + '</td><td>' + fNUM(e.t.ic) + '</td><td>' + fBRL(e.m.custoCk) + '</td><td>' + fPCT(e.m.pageCk) + '</td><td>' + fPCT(e.m.ckVenda) + '</td><td>' + fPCT(e.m.conv) + '</td><td>' + fPCT(total > 0 ? e.t.s / total : 0) + '</td></tr>';
      }).join('');
      $('vtbody').innerHTML = html;
    }
    const {de, ate} = vRange(), un = vSum(VS.rows.filter(r => vIn(r, de, ate)));
    $('vNote').textContent = un.un ? fNUM(un.un) + ' vendas (' + fBRL(un.ur) + ') sem rastreio até a campanha: sem campanha/conjunto/anúncio que bata com o Meta. Entram nos totais do topo, mas não nesta tabela.' : '';
  } catch (err) {
    $('vtbody').innerHTML = '<tr><td colspan="20" class="empty">Erro ao montar a tabela de vendas: ' + esc(err && err.message ? err.message : err) + '</td></tr>';
    if (window.console) console.error(err);
  }
}
function vSetLevel(level) {
  VS.level = level;
  document.querySelectorAll('.vtab').forEach(b => b.classList.toggle('active', b.dataset.vlevel === level));
  $('vSearch').value = '';
  vRenderTable();
}
function vRenderDiag() {
  const V = VS.diag, li = [];
  if (VS.err) li.push('Erro ao ler vendas: ' + VS.err);
  if (V) {
    const M = V.match || {};
    li.push('Vendas (aba ' + V.fonte + '): ' + NUM.format(V.linhas) + ' linhas · ' + NUM.format(V.aprovadas) + ' aprovadas · ' + NUM.format(V.reembolsadas) + ' reembolso/chargeback · ' + NUM.format(V.outros) + ' com outro status (não contam) · ' + NUM.format(V.duplicadas) + ' repetidas.' +
      (V.statusVistos && V.statusVistos.length ? ' Status vistos: ' + V.statusVistos.join(', ') + '.' : ''));
    li.push('Sem data: ' + NUM.format(V.semData) + ' · antes do início: ' + NUM.format(V.antesDoInicio) + '.');
    li.push('Cruzamento venda x Meta (por nome de campanha, conjunto e anúncio): ' + NUM.format(M.anuncio || 0) + ' por anúncio · ' + NUM.format(M.conjunto || 0) + ' por conjunto · ' + NUM.format(M.campanha || 0) + ' por campanha · ' + NUM.format(M.semMatch || 0) + ' sem rastreio.');
    li.push('Meta: ' + NUM.format(V.metaRows || 0) + ' registros (sem Ad ID: ' + NUM.format(V.metaSemId || 0) + ') · checkouts iniciados (pixel): ' + NUM.format(V.metaCheckouts || 0) + '.');
  }
  $('vDiag').innerHTML = li.length ? li.map(x => '<li>' + esc(x) + '</li>').join('') : '<li>Aguardando dados.</li>';
}
function vAfterWrite() { VS.state = 'idle'; VS.fresh = {ads:{}, adsets:{}, campaigns:{}}; vRenderTable(); loadHistory(); }
function vToggleStatus(e, level) {
  const info = statusInfo(level, e.id); if (!info) return;
  const next = info.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
  if (!confirm('Deseja realmente ' + (next === 'PAUSED' ? 'desativar' : 'ativar') + ' este item (' + TYPE_LABEL[level] + ')?\n\n' + e.name)) return;
  rpc('setEntityStatus', TYPE[level], e.id, next).then(vAfterWrite).catch(err => { vNotice([err.message], true); vRenderTable(); });
}
function vEditBudget(e, level) {
  const b = vBudgetView(level, e.id); if (!b.editable) return;
  const txt = prompt('Novo orçamento ' + (b.type === 'DAILY' ? 'diário' : 'vitalício') + ' em R$ para:\n' + e.name, b.value.toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2}));
  if (txt === null) return;
  let t = txt.trim().replace(/R\$|\s/g, ''); if (t.indexOf(',') > -1) t = t.replace(/\./g, '').replace(',', '.');
  const v = Number(t);
  if (!isFinite(v) || v < 1) { alert('Informe um valor de pelo menos R$ 1,00.'); return; }
  if (!confirm('Confirmar novo orçamento ' + (b.type === 'DAILY' ? 'diário' : 'vitalício') + ' de ' + fBRL(v) + '?')) return;
  rpc('setEntityBudget', TYPE[level], e.id, v, b.type).then(vAfterWrite).catch(err => { vNotice([err.message], true); vRenderTable(); });
}
function vOpenPreview(e) {
  if (igOk(VS.links[e.id])) { window.open(VS.links[e.id], '_blank', 'noopener'); return; }
  openPreview(e);
}
async function vImport() {
  const btn = $('vImportBtn'); btn.disabled = true; vNotice(['Importando os últimos 7 dias do Meta. Aguarde...']);
  try {
    const r = await rpc('syncMetaPerpetuo', S.prod);
    vNotice(['Meta importado: ' + r.since + ' a ' + r.until + ' · ' + NUM.format(r.importedRows) + ' registros.' + (r.hasMore ? ' Houve limite de tempo; clique novamente.' : '')]);
    S.forcar = true; await loadSales();
  } catch (e) { vNotice(['Falha na importação: ' + e.message], true); }
  finally { btn.disabled = false; }
}
/* ================= produtos (MDL, Iluminismo, Pro Labore) ================= */
const PRODS = {mdl: {label:'MDL', tipo:'lead'}, ilu: {label:'Iluminismo', tipo:'lead'}, plr: {label:'Pro Labore & PLR', tipo:'venda'}, ven: {label:'Vendas', tipo:'vendas'}};
const PRODS_DADOS = ['mdl', 'ilu', 'plr'];
function setBrand(cfg) {
  if (!cfg) return;
  cfg = Object.assign({}, cfg, {title: String(cfg.title).replace('Perpetuo', 'Perpétuo')});
  $('title').textContent = cfg.title; $('sideTitle').textContent = cfg.title; document.title = cfg.title + ' · ' + cfg.label;
  $('brandSub').textContent = cfg.label + (PRODS[S.prod] && PRODS[S.prod].tipo === 'venda' ? ' · Meta Ads + Hotmart' : ' · Meta Ads + Inscritos + CRM');
}
function marcarProduto() {
  document.querySelectorAll('.view-switch button').forEach(b => b.classList.toggle('active', b.dataset.prod === S.prod));
  document.body.classList.toggle('view-sales', PRODS[S.prod].tipo === 'venda');
  document.body.classList.toggle('view-ven', S.prod === 'ven');
  document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('active', S.prod === 'ven' ? b.dataset.ir === 'ven' : b.dataset.target === 'top'));
  refreshAuthUi();
}
function setVis(v) {
  S.vis = v === 'com' || v === 'tri' ? v : 'perp';
  try { localStorage.setItem('perp_vis', S.vis); } catch (e) {}
  const nome = PRODS[S.prod] ? PRODS[S.prod].label : '';
  document.querySelectorAll('#visSwitch button').forEach(b => { b.classList.toggle('active', b.dataset.vis === S.vis); b.textContent = b.dataset.vis === 'tri' ? 'Trilha dos leads' : nome + ' ' + (b.dataset.vis === 'com' ? 'Comercial' : 'Perpétuo'); });
  marcarTrilha();
  if (S.rows && S.rows.length) renderAll();
}
/* Atalhos de período. Como no Meta, "últimos N dias" termina ontem. */
function marcarPreset(p) { document.querySelectorAll('#presets button').forEach(b => b.classList.toggle('active', b.dataset.p === p)); }
function aplicarPreset(p) {
  const venda = PRODS[S.prod].tipo === 'venda', ven = S.prod === 'ven';
  const ids = ven ? ['nSince', 'nUntil'] : venda ? ['vSince', 'vUntil'] : ['since', 'until'];
  const hoje = (S.config && S.config.today) || new Date().toISOString().slice(0, 10);
  const dia = n => { const d = new Date(hoje + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  let a, b;
  if (p === 'all') {
    const days = ven ? venDias() : venda ? VS.rows.map(r => r.d).concat(VS.dias.map(r => r.d)).filter(Boolean).sort() : S.rows.map(r => r.d).sort();
    a = days[0] || ''; b = days[days.length - 1] || '';
  } else { b = dia(1); a = dia(Number(p)); }
  $(ids[0]).value = a; $(ids[1]).value = b;
  marcarPreset(p);
  if (ven) renderVen(); else if (venda) renderSales(); else applyFilters();
}
function reloadCurrent() { if (S.prod === 'ven') loadVen(); else if (PRODS[S.prod].tipo === 'venda') loadSales(); else load(false); }
function setProduto(k) {
  if (!PRODS[k]) k = 'mdl';
  const trocou = k !== S.prod;
  S.prod = k;
  try { localStorage.setItem('perp_prod', k); } catch (e) {}
  if (trocou) {
    // Cada produto começa com filtros limpos e datas do próprio período.
    S.rows = []; S.filtered = []; S.drill = {camp:'', campName:'', adset:'', adsetName:''}; VS.rows = []; VS.dias = []; VS.drill = vEmptyDrill();
    ['since', 'until', 'campSearch', 'tableSearch', 'vSince', 'vUntil', 'vSearch', 'nSince', 'nUntil', 'nBusca'].forEach(id => { $(id).value = ''; }); $('nProd').value = $('nRs').value = '';
    $('pageFilter').value = ''; S.autoSince = S.autoUntil = VS.autoSince = VS.autoUntil = '';
  }
  marcarProduto(); setVis(S.vis); if (trocou) { marcarPreset('all'); scrollTo({top: 0, behavior: 'instant'}); }
  if (!S.user) return;
  reloadCurrent();
}
function bindSales() {
  document.querySelectorAll('.view-switch button').forEach(b => b.addEventListener('click', () => setProduto(b.dataset.prod)));
  ['vSince', 'vUntil'].forEach(id => $(id).addEventListener('change', renderSales));
  ['since', 'until', 'vSince', 'vUntil'].forEach(id => $(id).addEventListener('change', () => marcarPreset('')));
  document.querySelectorAll('#presets button').forEach(b => b.addEventListener('click', () => aplicarPreset(b.dataset.p)));
  document.querySelectorAll('#visSwitch button').forEach(b => b.addEventListener('click', () => setVis(b.dataset.vis)));
  $('resetBtn').addEventListener('click', () => marcarPreset('all'));
  $('vResetBtn').addEventListener('click', () => marcarPreset('all'));
  $('vResetBtn').onclick = () => {
    $('vSearch').value = ''; $('vStatus').value = 'all'; VS.drill = vEmptyDrill();
    const days = VS.rows.map(r => r.d).concat(VS.dias.map(r => r.d)).filter(Boolean).sort();
    $('vSince').value = days[0] || ''; $('vUntil').value = days[days.length - 1] || '';
    vSetLevel('campaign'); renderSales();
  };
  document.querySelectorAll('.vtab').forEach(b => b.onclick = () => {
    const l = b.dataset.vlevel;
    if (l === 'campaign') VS.drill = vEmptyDrill();
    else if (l === 'adset') { VS.drill.adset = ''; VS.drill.adsetName = ''; }
    vSetLevel(l);
  });
  $('vSearch').addEventListener('input', vRenderTable); $('vStatus').addEventListener('change', vRenderTable);
  $('vthead').addEventListener('click', ev => {
    const th = ev.target.closest('th[data-vsort]'); if (!th) return;
    const k = th.dataset.vsort;
    VS.sort = VS.sort.key === k ? {key:k, dir:VS.sort.dir === 'asc' ? 'desc' : 'asc'} : {key:k, dir:(k === 'name' || k === 'status') ? 'asc' : 'desc'};
    vRenderTable();
  });
  $('vCrumb').addEventListener('click', ev => {
    const b = ev.target.closest('button[data-vcrumb]'); if (!b) return;
    if (b.dataset.vcrumb === 'clearcamp') VS.drill = vEmptyDrill();
    else { VS.drill.adset = ''; VS.drill.adsetName = ''; }
    vRenderTable();
  });
  $('vtbody').addEventListener('click', ev => {
    const el = ev.target.closest('[data-vi]'); if (!el) return;
    const e = VS.view[Number(el.dataset.vi)]; if (!e) return;
    const level = VS.level;
    if (el.dataset.vdrill === 'campaign') { VS.drill = {camp:e.campKey, campName:e.campName, adset:'', adsetName:''}; vSetLevel('adset'); return; }
    if (el.dataset.vdrill === 'adset') { VS.drill = {camp:e.campKey, campName:e.campName, adset:e.adsetKey, adsetName:e.adsetName}; vSetLevel('ad'); return; }
    const act = el.dataset.vact;
    if (act === 'preview') vOpenPreview(e);
    else if (act === 'status') requireAuth(() => vToggleStatus(e, level));
    else if (act === 'budget') requireAuth(() => vEditBudget(e, level));
  });
  $('vImportBtn').onclick = () => requireAuth(vImport);
}
