/* Dash Perpétuo 4blue: trilha dos leads (tempo até a venda, perdas, leads quentes) e tela de Acessos. */
'use strict';
const TRI = {linhas: [], quentes: [], max: 25, soQuentes: true};
const TRI_ST = {g: 'Venda', o: 'Venda por outra origem', a: 'Em aberto', q: 'Desqualificado', p: 'Negócio perdido', n: 'Sem card no comercial'};
const triOn = () => S.prod === 'plr' ? S.pos === 'tri' : S.prod !== 'ven' && S.vis === 'tri';
const difDias = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5);
/* Valor em que p% da lista já coube (lista em ordem). */
const corte = (l, p) => l.length ? l[Math.min(l.length - 1, Math.ceil(l.length * p) - 1)] : null;
const txtDias = n => n == null ? '—' : n === 0 ? 'no dia' : plural(n, 'dia', 'dias');
function marcarTrilha() { document.body.classList.toggle('tri-on', triOn()); if (!triOn()) $('triBox').innerHTML = ''; }
function triRows() {
  if (S.prod === 'plr') { const {de, ate} = vRange(); return (VS.tri || []).filter(x => vIn(x, de, ate)); }
  return (S.tri || []).filter(inFilters);
}
const triTempos = l => l.filter(x => x.st === 'g' && x.fc && x.df >= x.d).map(x => difDias(x.d, x.df)).sort((a, b) => a - b);
const barra = (nome, n, max, det, cls) => '<div class="tb"><span class="tb-n">' + esc(nome) + '</span><span class="tb-t"><i class="' + (cls || '') + '" style="width:' + (max ? n / max * 100 : 0).toFixed(1) + '%"></i></span><b>' + fNUM(n) + '</b><small>' + esc(det || '') + '</small></div>';
const bloco = (t, sub, h) => '<div class="bloco"><h3>' + t + '</h3><div class="panel-sub">' + sub + '</div>' + h + '</div>';
const tabela = (cab, linhas) => '<div class="table-wrap"><table><thead><tr>' + cab.map(c => '<th' + (c[0] === '#' ? ' class="n">' + c.slice(1) : '>' + c) + '</th>').join('') + '</tr></thead><tbody>' + linhas.join('') + '</tbody></table></div>';
const cel = (v, n) => '<td' + (n ? ' class="n"' : '') + '>' + v + '</td>';

function renderTri() {
  if (!triOn()) return;
  const box = $('triBox'), plr = S.prod === 'plr', erro = plr && MEMO.plr && MEMO.plr.d && MEMO.plr.d.trilhaErro;
  if (erro) { box.innerHTML = '<div class="empty">Não consegui montar a trilha: ' + esc(erro) + '</div>'; return; }
  const L = triRows(), N = L.length;
  if (!N) { box.innerHTML = '<div class="empty">Nenhum lead neste período e filtro.</div>'; return; }
  const hoje = (S.config && S.config.today) || new Date().toISOString().slice(0, 10);
  const st = k => L.filter(x => x.st === k), qn = l => l.filter(x => x.q).length;
  const g = st('g'), ab = st('a'), ds = st('q'), pe = st('p'), se = st('n'), ou = st('o');
  const T = triTempos(L), med = corte(T, .5), p80 = corte(T, .8), semData = g.length - g.filter(x => x.fc).length;
  const lista = L.filter(x => x.sc).sort((a, b) => b.sc - a.sc || (b.ut || '').localeCompare(a.ut || '')), qt = lista.filter(x => x.sc >= 60);
  const lead = plr ? 'compradores' : 'leads', entrada = plr ? 'da compra do curso' : 'da entrada';
  const k = (l, v, f, c) => '<div class="kpi"><div class="kpi-label">' + l + '</div><div class="kpi-value ' + (c || '') + '">' + esc(v) + '</div><div class="kpi-footer">' + esc(f) + '</div></div>';
  const mqlFora = L.filter(x => x.q && 'qpn'.indexOf(x.st) > -1);
  const cards = '<div class="kpis">' +
    k(plr ? 'Compradores do curso' : 'Leads', fNUM(N), plr ? '1ª compra no período' : fNUM(qn(L)) + ' MQL · entraram no período') +
    k(plr ? 'Compraram de novo' : 'Viraram venda', fNUM(g.length), fPCT(div(g.length, N)) + ' dos ' + lead + ' · ' + fBRL(g.reduce((t, x) => t + (x.v || 0), 0)), 'money') +
    k('Tempo até a venda', txtDias(med), 'Mediana, contando ' + entrada) +
    k('80% das vendas saem em até', txtDias(p80), '8 em cada 10 fecham nesse prazo') +
    k('Em aberto agora', fNUM(ab.length), (plr ? '' : fNUM(qn(ab)) + ' MQL · ') + 'com card no comercial') +
    k('Leads quentes', fNUM(qt.length), 'Mais ' + fNUM(lista.length - qt.length) + ' mornos', 'accent') +
    (plr ? k('Nunca foram ao comercial', fNUM(se.length), fPCT(div(se.length, N)) + ' dos compradores') + k('Compraram e não falaram com o comercial', fNUM(g.filter(x => !x.dc).length), 'Já compraram outro produto na Hotmart')
      : k('MQL que saíram do caminho', fNUM(mqlFora.length), fPCT(div(mqlFora.length, qn(L))) + ' dos MQL') + k('MQL sem card no comercial', fNUM(qn(se)), 'Preencheram e não estão no Pipefy')) + '</div>';

  // Caminho: cada etapa contém a seguinte.
  const com = L.filter(x => x.dc || x.st === 'g'), pas = com.filter(x => x.st !== 'q');
  const et = [[plr ? 'Compraram o curso' : 'Entraram como lead', L], ['Chegaram ao comercial', com], ['Não foram desqualificados', pas], [plr ? 'Compraram de novo' : 'Venda', g]];
  if (plr) et.splice(1, 2); // no curso, a maior parte recompra direto na Hotmart: o comercial não é etapa obrigatória
  const caminho = bloco(plr ? 'Do curso até a nova venda' : 'Onde os leads param', plr ? 'Quem comprou o curso no período e o que aconteceu depois.' : 'Do formulário até a venda. O número menor mostra quantos seguiram da etapa anterior.',
    '<div class="tbs">' + et.map((e, i) => barra(e[0], e[1].length, N, i ? fPCT(div(e[1].length, et[i - 1][1].length)) + (plr ? ' dos compradores' : ' da etapa anterior') : '100%')).join('') +
    (plr ? barra('Foram ao comercial', L.filter(x => x.dc).length, N, fPCT(div(L.filter(x => x.dc).length, N)) + ' dos compradores') : '') + '</div>');
  const sit = [['n', se], ['q', ds], ['p', pe], ['a', ab], ['o', ou], ['g', g]].filter(x => x[1].length);
  const perdas = bloco('Situação de cada lead hoje', plr ? 'Pela fase do card no Pipefy e pelas compras na Hotmart.' : 'As três primeiras linhas são as perdas do caminho. MQL perdido merece conferência: tinha perfil para comprar.',
    tabela(['Situação', '#Leads', '#% do total'].concat(plr ? [] : ['#MQL', '#% dos MQL']), sit.map(([c, l]) => '<tr>' + cel('<b>' + (plr && c === 'g' ? 'Comprou de novo' : TRI_ST[c]) + '</b>') + cel(fNUM(l.length), 1) + cel(fPCT(div(l.length, N)), 1) + (plr ? '' : cel(fNUM(qn(l)), 1) + cel(fPCT(div(qn(l), qn(L))), 1)) + '</tr>')));

  const fx = [['No mesmo dia', 0, 0], ['1 a 3 dias', 1, 3], ['4 a 7 dias', 4, 7], ['8 a 15 dias', 8, 15], ['16 a 30 dias', 16, 30], ['31 a 60 dias', 31, 60], ['Mais de 60 dias', 61, 1e9]].map(f => [f[0], T.filter(n => n >= f[1] && n <= f[2]).length]);
  const contatos = g.filter(x => x.fc && x.nd).map(x => x.nd).sort((a, b) => a - b), mx = Math.max(...fx.map(f => f[1]));
  const tempo = bloco('Tempo de conversão', plural(T.length, 'venda', 'vendas') + ' com data de fechamento.' + (semData ? ' ' + plural(semData, 'venda ainda está', 'vendas ainda estão') + ' sem a tag "Negocio Ganho" no Active e ' + (semData === 1 ? 'fica' : 'ficam') + ' fora do cálculo.' : ''),
    T.length ? '<div class="tbs">' + fx.map(f => barra(f[0], f[1], mx, fPCT(div(f[1], T.length)))).join('') + '</div>' + (contatos.length ? '<p class="tri-nota">Até comprar, a pessoa teve contato com a 4blue em <b>' + plural(corte(contatos, .5), 'dia diferente', 'dias diferentes') + '</b> (mediana).</p>' : '') : '<div class="empty">Ainda não há venda com data de fechamento neste filtro.</div>');

  // Quentes
  TRI.quentes = TRI.soQuentes ? qt : lista;
  if (TRI.quentes.length - TRI.max < 10) TRI.max = Math.max(TRI.max, TRI.quentes.length);
  const sitTxt = x => x.st === 'a' ? x.fs : x.st === 'g' ? 'Comprou na Hotmart' : TRI_ST[x.st];
  const quentes = bloco('Leads quentes', 'Quem ainda não fechou e tem mais sinais de compra. A nota soma fase no comercial, ' + (plr ? '' : 'perfil MQL, ') + 'ação recente e retorno. Quente = 60 ou mais. Clique no nome para ver o caminho.',
    '<label class="check"><input type="checkbox" id="triSo"' + (TRI.soQuentes ? ' checked' : '') + '>Só os quentes</label>' +
    (TRI.quentes.length ? tabela(['Lead', '#Nota', 'Situação', 'Por que está na lista', 'Última ação', 'Campanha e anúncio'], TRI.quentes.slice(0, TRI.max).map((x, i) => '<tr>' + cel('<button type="button" class="nome-btn" data-tri="' + i + '">' + esc(x.nm || x.em) + '</button><small>' + esc(x.em) + '</small>') + cel('<span class="badge ' + (x.sc >= 60 ? 'b-warn' : 'b-unk') + '">' + x.sc + '</span>', 1) + cel(esc(sitTxt(x)) + '<small>Desde ' + fDia(x.dc || x.d) + '</small>') + cel(esc((x.mv || []).join(' · '))) + cel(fDia(x.ut) + '<small>há ' + plural(Math.max(0, difDias(x.ut, hoje)), 'dia', 'dias') + '</small>') + cel(esc([x.c, x.n].filter(Boolean).join(' · ') || 'Sem UTM')) + '</tr>')) +
      (TRI.quentes.length > TRI.max ? '<button type="button" class="btn mais" id="triMais">Mostrar mais ' + Math.min(50, TRI.quentes.length - TRI.max) + ' de ' + fNUM(TRI.quentes.length - TRI.max) + '</button>' : '') : '<div class="empty">Nenhum lead quente neste filtro.</div>'));

  // Em aberto por fase e idade
  const fases = {}; ab.forEach(x => { (fases[x.fs] = fases[x.fs] || []).push(x); });
  const idade = x => difDias(x.dc || x.d, hoje), lim = p80 == null ? 30 : Math.max(7, p80);
  const abertos = !ab.length ? '' : bloco('Em aberto no comercial, por fase', 'Há quantos dias o card entrou. Quem passou de ' + lim + ' dias já está além do prazo em que saem 80% das vendas.',
    tabela(['Fase', '#Leads'].concat(plr ? [] : ['#MQL'], ['#Até 7 dias', '#8 a 30 dias', '#Mais de 30 dias', '#Além de ' + lim + ' dias']), Object.keys(fases).sort((a, b) => fases[b].length - fases[a].length).map(f => { const l = fases[f], c = (a, b) => fNUM(l.filter(x => idade(x) >= a && idade(x) <= b).length);
      return '<tr>' + cel('<b>' + esc(f) + '</b>') + cel(fNUM(l.length), 1) + (plr ? '' : cel(fNUM(qn(l)), 1)) + cel(c(-9, 7), 1) + cel(c(8, 30), 1) + cel(c(31, 1e9), 1) + cel(c(lim + 1, 1e9), 1) + '</tr>'; })));

  const grupo = (l, f) => { const o = {}; l.forEach(x => { const c = f(x); (o[c] = o[c] || []).push(x); }); return o; };
  const linhaG = (nome, l) => { const v = l.filter(x => x.st === 'g'), t = triTempos(l); return '<tr>' + cel('<b>' + esc(nome) + '</b>') + cel(fNUM(l.length), 1) + (plr ? cel(fNUM(l.filter(x => x.dc).length), 1) : cel(fPCT(div(qn(l), l.length)), 1) + cel(fPCT(div(l.filter(x => x.st === 'q').length, l.length)), 1)) + cel(fNUM(v.length), 1) + cel(fPCT(div(v.length, l.length)), 1) + cel(txtDias(corte(t, .5)), 1) + cel(fNUM(l.filter(x => x.st === 'a').length), 1) + '</tr>'; };
  const cabG = p => [p, plr ? '#Compradores' : '#Leads'].concat(plr ? ['#Foram ao comercial'] : ['#MQL', '#Desqualificados'], ['#Vendas', '#Conversão', '#Tempo até a venda', '#Em aberto']);
  const M = grupo(L, x => x.d.slice(0, 7)), C = grupo(L.filter(x => x.c), x => x.c);
  const meses = bloco('Por mês de entrada', 'Cada linha acompanha quem entrou naquele mês. Os meses mais novos ainda têm venda para sair.', tabela(cabG('Mês'), Object.keys(M).sort().reverse().map(m => linhaG(m.slice(5) + '/' + m.slice(0, 4), M[m]))));
  const camps = Object.keys(C).filter(c => C[c].length >= 10).sort((a, b) => C[b].filter(x => x.st === 'g').length - C[a].filter(x => x.st === 'g').length || C[b].length - C[a].length).slice(0, 12);
  const campanhas = !camps.length ? '' : bloco('Qualidade por campanha', 'Campanhas com 10 ' + lead + ' ou mais, das que mais viraram venda para as que menos viraram.', tabela(cabG('Campanha'), camps.map(c => linhaG(c, C[c]))));

  // Trilha das vendas: mesmos leads do filtro
  const vend = (plr ? (VS.pos && VS.pos.itens || []).filter(x => vIn(x, vRange().de, vRange().ate)) : (S.vendas || []).filter(v => inFilters(Object.assign({}, v, {d: v.de || v.d, p: ''})) || ($('pageFilter').value && L.some(x => x.st === 'g' && x.em === v.em))));
  const tags = {}, comTag = vend.filter(x => (x.tq || []).some(t => t.t === 'tag'));
  comTag.forEach(x => { const fim = x.dv || x.d, v = {}; x.tq.forEach(t => { if (t.t === 'tag' && t.d <= fim && t.x.toLowerCase() !== 'negocio ganho') v[t.x] = 1; }); Object.keys(v).forEach(t => { tags[t] = (tags[t] || 0) + 1; }); });
  const tg = Object.keys(tags).sort((a, b) => tags[b] - tags[a]).filter(t => tags[t] > 1).slice(0, 12);
  const blocoTags = !tg.length ? '' : bloco('Tags mais comuns antes da venda', 'Tags do ActiveCampaign recebidas até o dia da venda por ' + plural(comTag.length, 'pessoa', 'pessoas') + ' que compraram.', '<div class="tbs">' + tg.map(t => barra(t, tags[t], comTag.length, fPCT(div(tags[t], comTag.length)))).join('') + '</div>');
  box.innerHTML = cards + '<div class="tri-duo">' + caminho + tempo + '</div>' + quentes + perdas + abertos + meses + campanhas + caminhosHtml(vend) + blocoTags;
  $('triSo').onchange = e => { TRI.soQuentes = e.target.checked; TRI.max = 25; renderTri(); };
  if ($('triMais')) $('triMais').onclick = () => { TRI.max += 50; renderTri(); };
}

/* ================= Acessos (só a coordenação; mesma regra do Dash Workshop PE) ================= */
const dono = () => !!(S.user && S.user.dono);
const ACE = {lista: [], ocupado: false};
async function pedirAcessos(...a) {
  if (ACE.ocupado) return false;
  ACE.ocupado = true; $('aceErr').textContent = '';
  try { const l = await rpc(...a); if (!S.user) return false; ACE.lista = l; desenharAcessos(); return true; }
  catch (e) { $('aceErr').textContent = e.message; return false; } finally { ACE.ocupado = false; }
}
function abrirAcessos() { if (!dono()) return; $('aceModal').hidden = false; $('aceLista').innerHTML = '<div class="empty">Carregando...</div>'; pedirAcessos('listarAcessos'); }
function desenharAcessos() {
  const P = {dono: ['Coordenação', 'b-on'], editor: ['Vê e altera', 'b-warn'], leitura: ['Só visualiza', 'b-unk']};
  $('aceLista').innerHTML = ACE.lista.map(x => '<div class="ace-l"><div><b>' + esc(x.nome || x.email.split('@')[0]) + '</b><small>' + esc(x.email) + (x.ultimo ? ' · último acesso ' + fDia(x.ultimo) : ' · ainda não entrou') + '</small></div><span class="badge ' + P[x.papel][1] + '">' + P[x.papel][0] + '</span>' +
    (x.papel === 'dono' ? '' : '<button type="button" class="btn" data-ace="' + esc(x.email) + '" data-on="' + (x.papel === 'editor' ? '' : '1') + '">' + (x.papel === 'editor' ? 'Retirar' : 'Liberar') + '</button>') + '</div>').join('');
}
function bindTrilha() {
  $('triBox').addEventListener('click', e => { const b = e.target.closest('[data-tri]'); if (b) { const x = TRI.quentes[+b.dataset.tri]; abrirCaminho(x, ''); } });
  $('acessosBtn').onclick = $('acessosBtn2').onclick = abrirAcessos;
  $('aceFechar').onclick = () => { $('aceModal').hidden = true; };
  $('aceModal').addEventListener('click', e => { if (e.target === $('aceModal')) $('aceModal').hidden = true; });
  $('aceLista').addEventListener('click', e => { const b = e.target.closest('[data-ace]'); if (b) { b.disabled = true; pedirAcessos('salvarAcesso', b.dataset.ace, !!b.dataset.on).finally(() => { b.disabled = false; }); } });
  $('aceForm').addEventListener('submit', e => { e.preventDefault(); pedirAcessos('salvarAcesso', $('aceEmail').value.trim().toLowerCase(), true).then(ok => { if (ok) $('aceEmail').value = ''; }); });
}
