// Verificação automática (sem interface): sintaxe, memória, calendário, skills, MCP e mídia.
// Uso: npm run check  (opcional: node scripts/check.js "<caminho do vault real>")
const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agentudo-check-'));
process.env.AGENTUDO_DATA = tmp;
let falhas = 0;
async function t(n, fn) { try { await fn(); console.log('OK  ', n); } catch (e) { falhas++; console.log('FALHA', n, '-', e && e.message ? e.message : e); } }
function arquivos(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? arquivos(path.join(dir, d.name)) : d.name.endsWith('.js') ? [path.join(dir, d.name)] : [])); }

(async () => {
  for (const f of arquivos(path.join(ROOT, 'src'))) {
    // a interface usa módulos ES: valida como .mjs para pegar erros que o navegador pegaria
    const alvo = f.includes(`${path.sep}renderer${path.sep}`) ? path.join(tmp, `chk-${path.basename(f, '.js')}.mjs`) : f;
    if (alvo !== f) fs.copyFileSync(f, alvo);
    await t(`sintaxe ${path.relative(ROOT, f)}`, () => execFileSync(process.execPath, ['--check', alvo], { stdio: 'pipe' }));
  }

  const store = require('../src/main/store');
  const vaultReal = process.argv[2] || store.getSettings().vaultPath;
  const vtmp = path.join(tmp, 'vault');
  fs.mkdirSync(path.join(vtmp, 'Codex', 'Sessoes'), { recursive: true });
  fs.writeFileSync(path.join(vtmp, 'CONTEXTO.md'), '# Contexto\nPreferências de comunicação em português.\n');
  fs.writeFileSync(path.join(vtmp, 'Codex', 'INDICE.md'), '# Índice\n\n## Sessões recentes\n\n- [[Sessoes/antiga|Antiga]]\n');
  store.setSettings({ vaultPath: vtmp });
  const memory = require('../src/main/memory');

  await t('memória: busca', () => { if (!memory.search('comunicação português').length) throw new Error('sem resultados'); });
  await t('memória: salvar nota', () => { const r = memory.saveNote({ titulo: 'Teste', conteudo: 'olá mundo' }); if (!fs.existsSync(path.join(vtmp, r.caminho))) throw new Error('não gravou'); });
  await t('memória: recusa segredo', () => { let aceitou = false; try { memory.saveNote({ titulo: 'x', conteudo: 'sk-ant-abcdefghijklmnopqrstuvwxyz' }); aceitou = true; } catch {} if (aceitou) throw new Error('aceitou segredo'); });
  await t('memória: checkpoint + índice', () => {
    const r = memory.saveCheckpoint({ titulo: 'Checkpoint teste', aprendido: ['a'] });
    const idx = fs.readFileSync(path.join(vtmp, 'Codex', 'INDICE.md'), 'utf8');
    if (!idx.includes(r.id) || !idx.includes('Sessoes/antiga')) throw new Error(idx);
    if (fs.existsSync(path.join(vtmp, '.memory.lock'))) throw new Error('trava ficou');
  });
  if (vaultReal && fs.existsSync(vaultReal) && (process.argv[2] || fs.readdirSync(vaultReal).some((f) => f.endsWith('.md')))) {
    store.setSettings({ vaultPath: vaultReal });
    await t('memória real: índice, busca e contexto base (somente leitura)', () => {
      memory.buildIndex(true);
      const r = memory.search('Granola reuniões marketing conteúdo');
      if (!memory.stats().notas || !r.length || !memory.baseContext()) throw new Error('vault sem dados');
      console.log('      ', memory.stats().notas, 'notas; melhor resultado:', r[0].caminho);
    });
    store.setSettings({ vaultPath: vtmp });
  }

  const ed = require('../src/main/editorial');
  await t('calendário editorial: criar/atualizar/remover', () => {
    const a = ed.add({ titulo: 'Reels', data: '2026-12-05', formato: 'reels' });
    ed.update(a.id, { status: 'roteiro' });
    if (ed.list({ de: '2026-12-01', ate: '2026-12-31' })[0].status !== 'roteiro') throw new Error('update');
    ed.remove(a.id);
    if (ed.list().length) throw new Error('remove');
  });

  const skills = require('../src/main/skills');
  await t('skills embutidas', () => {
    const l = skills.listar().filter((s) => s.origem === 'embutida');
    if (l.length < 16) throw new Error(`só ${l.length}`);
    for (const s of l) if (!s.descricao) throw new Error(`${s.nome} sem descrição`);
    skills.ler('roteiro');
  });
  await t('catálogo de skills', () => { if (skills.catalogo().length < 30) throw new Error('catálogo curto'); });

  const tools = require('../src/main/tools');
  await t('ferramentas do agente', async () => {
    if (tools.definicoes().length < 20) throw new Error('poucas');
    const r = await tools.executar('buscar_memoria', { consulta: 'contexto' });
    if (r.erro) throw new Error(r.erro);
  });

  await t('servidor MCP (stdio)', () => new Promise((res, rej) => {
    store.setSettings({ permissoes: { claudeDesktop: true } });
    const p = spawn(process.execPath, [path.join(ROOT, 'src', 'mcp', 'server.js')], { env: { ...process.env } });
    let buf = '';
    const timer = setTimeout(() => { p.kill(); rej(new Error('timeout')); }, 8000);
    p.stdout.on('data', (d) => {
      buf += d;
      const linhas = buf.split('\n').filter(Boolean);
      if (linhas.length >= 3) {
        clearTimeout(timer); p.kill();
        const r = JSON.parse(linhas[2]);
        if (!r.result || r.result.isError) rej(new Error(linhas[2])); else res();
      }
    });
    for (const m of [{ id: 1, method: 'initialize', params: {} }, { id: 2, method: 'tools/list' }, { id: 3, method: 'tools/call', params: { name: 'buscar_memoria', arguments: { consulta: 'contexto' } } }]) p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
  }));

  await t('servidor MCP em modo ponte (conta do Claude/ChatGPT)', () => new Promise((res, rej) => {
    const http = require('http');
    const chamadas = [];
    const srv = http.createServer((req, resp) => {
      let corpo = ''; req.on('data', (d) => { corpo += d; });
      req.on('end', async () => {
        if (req.headers.authorization !== 'Bearer tk') { resp.writeHead(403); return resp.end(); }
        const r = req.url === '/ferramentas' ? tools.definicoes() : (chamadas.push(JSON.parse(corpo)), await tools.executar(JSON.parse(corpo).nome, JSON.parse(corpo).args));
        resp.end(JSON.stringify(r));
      });
    }).listen(0, '127.0.0.1', () => {
      store.setSettings({ permissoes: { claudeDesktop: false } });
      const p = spawn(process.execPath, [path.join(ROOT, 'src', 'mcp', 'server.js')], { env: { ...process.env, AGENTUDO_PONTE: `http://127.0.0.1:${srv.address().port}`, AGENTUDO_PONTE_TOKEN: 'tk' } });
      let buf = '';
      const fim = (e) => { clearTimeout(timer); p.kill(); srv.close(); e ? rej(e) : res(); };
      const timer = setTimeout(() => fim(new Error('timeout')), 8000);
      p.stdout.on('data', (d) => {
        buf += d;
        const linhas = buf.split('\n').filter(Boolean);
        if (linhas.length < 2) return;
        const lista = JSON.parse(linhas[0]).result.tools;
        const chamada = JSON.parse(linhas[1]).result;
        if (lista.length !== tools.definicoes().length) return fim(new Error(`ponte listou ${lista.length} ferramentas`));
        if (chamada.isError || chamadas[0]?.nome !== 'buscar_memoria') return fim(new Error(JSON.stringify(chamada).slice(0, 200)));
        fim();
      });
      for (const m of [{ id: 1, method: 'tools/list' }, { id: 2, method: 'tools/call', params: { name: 'buscar_memoria', arguments: { consulta: 'contexto' } } }]) p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
    });
  }));

  await t('contas: status e pedido montado', () => {
    const contas = require('../src/main/contas');
    const st = contas.status();
    if (!st['claude-conta'] || !st['chatgpt-conta'] || !st['claude-conta'].comandoInstalar) throw new Error(JSON.stringify(st));
    const pedido = contas.montarPedido('SISTEMA', [{ role: 'user', content: 'oi' }, { role: 'assistant', content: 'olá' }, { role: 'user', content: 'tudo bem?' }]);
    if (!pedido.includes('SISTEMA') || !pedido.includes('Agentudo: olá') || !pedido.trim().endsWith('tudo bem?')) throw new Error(pedido);
  });

  await t('Microsoft: erros de licença em português', () => {
    const ms = require('../src/main/integrations/microsoft');
    if (!/Exchange Online/.test(ms.traduzirErro('The mailbox is either inactive, soft-deleted, or is hosted on-premise.'))) throw new Error('e-mail');
    if (!/licença do Microsoft Teams/.test(ms.traduzirErro('Failed to get license information for the user. Ensure user has a valid Office365 license assigned to them.'))) throw new Error('teams');
  });

  await t('sem emojis na interface e nas skills', () => {
    const emo = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/u;
    const listar = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? listar(path.join(d, x.name)) : [path.join(d, x.name)]));
    const achados = [...listar(path.join(ROOT, 'src')), ...listar(path.join(ROOT, 'skills')), path.join(ROOT, 'README.md')]
      .filter((f) => /\.(js|md|html|css)$/.test(f))
      .flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').map((l, i) => [f, i + 1, l]))
      .filter(([, , l]) => emo.test(l.replace(/[✓✕]/g, '')));
    if (achados.length) throw new Error(achados.slice(0, 5).map(([f, n]) => `${path.relative(ROOT, f)}:${n}`).join(', '));
  });

  const media = require('../src/main/media');
  const vid = path.join(tmp, 'teste.mp4');
  await t('ffmpeg: vídeo de teste', () => media.run(media.FFMPEG, ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', vid]));
  for (const p of ['reels-vertical', 'corte-podcast', 'teaser', 'whatsapp-leve', 'gif-loop', 'youtube-horizontal', 'tutorial-acelerado', 'remover-silencios']) {
    await t(`vídeo: ${p}`, async () => { const r = await media.aplicarPresetVideo({ arquivo: vid, preset: p, opcoes: { inicio: '1', fim: '4', duracao: '3' } }); if (!fs.statSync(r.saida).size) throw new Error('vazio'); });
  }
  await t('pastas de exportação: vídeo e imagem', async () => {
    const pv = path.join(tmp, 'export-video'); const pi = path.join(tmp, 'export-imagem');
    fs.mkdirSync(pv); fs.mkdirSync(pi);
    store.setSettings({ pastas: { video: pv, imagem: pi } });
    const r = await media.aplicarPresetVideo({ arquivo: vid, preset: 'teaser', opcoes: { duracao: '2' } });
    if (path.dirname(r.saida) !== pv) throw new Error(`vídeo saiu em ${r.saida}`);
    const img2 = path.join(tmp, 'x.png');
    await require('sharp')({ create: { width: 800, height: 800, channels: 3, background: '#888' } }).png().toFile(img2);
    const ri = await media.aplicarPresetImagem({ arquivo: img2, preset: 'story' });
    if (path.dirname(ri.saida) !== pi) throw new Error(`imagem saiu em ${ri.saida}`);
    store.setSettings({ pastas: { video: '', imagem: '' } });
  });
  const aud = path.join(tmp, 'voz.mp3');
  await t('vídeo: narracao-com-trilha', async () => {
    await media.run(media.FFMPEG, ['-y', '-f', 'lavfi', '-i', 'sine=frequency=220', '-t', '4', aud]);
    const r = await media.aplicarPresetVideo({ arquivo: vid, preset: 'narracao-com-trilha', opcoes: { narracao: aud, trilha: aud } });
    if (!fs.statSync(r.saida).size) throw new Error('vazio');
  });
  const img = path.join(tmp, 'teste.png');
  await t('sharp: imagem de teste', () => require('sharp')({ create: { width: 2400, height: 1200, channels: 3, background: '#8899aa' } }).png().toFile(img));
  for (const p of ['post-feed', 'story', 'carrossel-dividir', 'thumbnail-youtube', 'pb-editorial', 'comprimir-web', 'linkedin-post']) {
    await t(`imagem: ${p}`, async () => { const r = await media.aplicarPresetImagem({ arquivo: img, preset: p }); if (!fs.existsSync(r.saida)) throw new Error('sem saída'); });
  }
  await t('imagem: marca-dagua', () => media.aplicarPresetImagem({ arquivo: img, preset: 'marca-dagua', opcoes: { logo: path.join(ROOT, 'build', 'icon.png') } }));

  await t('edição livre: vídeo (cortar, 9:16, texto, juntar) e imagem (recorte, texto, colagem)', async () => {
    const ed = require('../src/main/edicao');
    const r = await ed.editarVideo({ arquivo: vid, operacoes: [{ tipo: 'cortar', inicio: 1, fim: 3 }, { tipo: 'formato', proporcao: '9:16' }, { tipo: 'texto', texto: 'Teste 100% ok', posicao: 'topo' }] });
    const i = await media.probe(r.saida);
    if (i.largura !== 1080 || i.altura !== 1920 || Math.abs(i.duracao - 2) > 0.3) throw new Error(JSON.stringify(i));
    const j = await ed.editarVideo({ arquivos: [vid, vid] });
    if ((await media.probe(j.saida)).duracao < 10) throw new Error('juntar');
    const im = await ed.editarImagem({ arquivo: img, operacoes: [{ tipo: 'recortar', proporcao: '4:5' }, { tipo: 'texto', texto: 'Olá' }] });
    const m = await require('sharp')(im.saida).metadata();
    if (Math.abs(m.width / m.height - 0.8) > 0.01) throw new Error(`${m.width}x${m.height}`);
    await ed.montarGrade({ arquivos: [img, img, img], colunas: 3 });
    if (!tools.arquivosGerados(r).length) throw new Error('arquivos gerados');
  });

  const social = require('../src/main/integrations/social');
  await t('CSV de métricas (Appfy/mLabs/planilha)', async () => {
    const csv = path.join(tmp, 'm.csv');
    fs.writeFileSync(csv, 'Rede;Legenda;Data;Tipo;Alcance;Curtidas;Comentários;Salvos;Compartilhamentos\ninstagram;Post A;2026-11-28;carrossel;1000;80;10;30;5\ninstagram;Reel B;2026-11-29;reels;5000;300;20;40;60\n');
    social.importCsv(csv);
    const r = await social.semana({});
    if (r.topVideos[0]?.titulo !== 'Reel B' || r.topCarrosseis[0]?.titulo !== 'Post A') throw new Error(JSON.stringify(r.topGeral));
  });

  await t('equipe: divisão em JSON, dependências e trava de recursão', async () => {
    const eq = require('../src/main/equipe');
    const time = require('../src/main/agentes').PADRAO.filter((a) => ['ceo', 'growth', 'copy', 'cs'].includes(a.id));
    const j = eq.extrairJson('Segue:\n```json\n{"estrategia":"x","tarefas":[{"agente":"Caio","tarefa":"posts {a}","entregavel":"e","dependeDe":["Bruna","Caio"]},{"agente":"Head de Growth","tarefa":"g","dependeDe":["ceo"]},{"agente":"Head de CS","tarefa":"c"},]}\n```');
    if (!j || j.tarefas.length !== 3) throw new Error(`json: ${JSON.stringify(j)}`);
    if (eq.extrairJson('sem json aqui') !== null) throw new Error('inventou json');
    const d = eq.normalizarDivisao(j, time, 'lançar X');
    if (d.tarefas.length !== 4 || !d.tarefas.find((t) => t.agenteId === 'ceo').tarefa) throw new Error('faltou tarefa padrão');
    if (d.tarefas.find((t) => t.agenteId === 'copy').dependeDe.join() !== 'growth') throw new Error('dependências');
    if (d.tarefas.find((t) => t.agenteId === 'cs').tarefa !== 'c') throw new Error('Head de CS virou outro agente');
    const ordem = eq.ordenarPorDependencia(d.tarefas).map((t) => t.agenteId);
    if (ordem.indexOf('ceo') > ordem.indexOf('growth') || ordem.indexOf('growth') > ordem.indexOf('copy')) throw new Error(ordem.join());
    if (eq.ordenarPorDependencia([{ agenteId: 'a', dependeDe: ['b'] }, { agenteId: 'b', dependeDe: ['a'] }]).length !== 2) throw new Error('ciclo');
    if (!eq.sugerirPorPalavras('Lançar o produto X', time).includes('copy')) throw new Error('sugestão');
    eq.emExecucao.add('conv-teste');
    const r = await eq.ferramentas[0].executar({ objetivo: 'x' }, { agenteId: 'copy', conversaId: 'conv-teste', automatico: true });
    eq.emExecucao.delete('conv-teste');
    if (!r.erro) throw new Error('recursão não bloqueada');
    if (!tools.definicoes().some((f) => f.name === 'reunir_agentes')) throw new Error('ferramenta não registrada');
  });

  await t('atalho global: tecla vira accelerator do Electron', async () => {
    const alvo = path.join(tmp, 'chk-acelerador-teste.mjs');
    fs.copyFileSync(path.join(ROOT, 'src', 'renderer', 'acelerador.js'), alvo);
    const { eventoParaAcelerador: ac, mostrarAcelerador: mo } = await import(require('url').pathToFileURL(alvo).href);
    const ev = (code, mods = {}) => ({ code, key: code, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods });
    const casos = [
      [ac(ev('Space', { ctrlKey: true, shiftKey: true })), 'CommandOrControl+Shift+Space'],
      [ac(ev('KeyK', { altKey: true })), 'Alt+K'],
      [ac(ev('Digit1', { ctrlKey: true, altKey: true })), 'CommandOrControl+Alt+1'],
      [ac(ev('F9')), 'F9'],
      [ac(ev('KeyA', { metaKey: true }), 'darwin'), 'CommandOrControl+A'],
      [ac(ev('KeyA', { shiftKey: true })), null],
      [ac(ev('KeyA')), null],
      [ac({ ...ev('ControlLeft', { ctrlKey: true }), key: 'Control' }), null],
      [mo('CommandOrControl+Shift+Space'), 'Ctrl + Shift + Espaço'],
    ];
    for (const [obtido, esperado] of casos) if (obtido !== esperado) throw new Error(`${obtido} != ${esperado}`);
  });

  await t('canal do YouTube: link, @, legendas VTT/json3/XML e frequência', () => {
    const yt = require('../src/main/youtube-canal');
    const eq = (a, b, n) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${n}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`); };
    eq(yt.normalizarCanal('@manualdomundo').url, 'https://www.youtube.com/@manualdomundo', '@');
    eq(yt.normalizarCanal('https://m.youtube.com/@Canal/videos?x=1').valor, '@Canal', 'url @');
    eq(yt.normalizarCanal('youtube.com/channel/UCKHhA5hN2UohhFDfNXB_cvQ').tipo, 'id', 'channel');
    eq(yt.normalizarCanal('UCKHhA5hN2UohhFDfNXB_cvQ').tipo, 'id', 'id solto');
    eq(yt.normalizarCanal('https://www.youtube.com/c/NomeAntigo').valor, 'c/NomeAntigo', '/c/');
    eq(yt.normalizarCanal('https://youtu.be/abc123XYZ_-').tipo, 'video', 'youtu.be');
    eq(yt.normalizarCanal('https://www.youtube.com/shorts/abc123XYZ_-').valor, 'abc123XYZ_-', 'shorts');
    let recusou = false; try { yt.normalizarCanal('https://vimeo.com/123'); } catch { recusou = true; } if (!recusou) throw new Error('aceitou link de fora');
    const vtt = 'WEBVTT\nKind: captions\n\n00:00:00.000 --> 00:00:02.000 align:start\nOlá<00:00:00.500><c> pessoal</c>\n\n00:00:02.000 --> 00:00:04.000\nOlá pessoal\nhoje &amp; amanhã\n\n00:00:16.000 --> 00:00:18.000\nfim';
    const sv = yt.parseLegenda(vtt);
    eq(sv.map((s) => s.texto), ['Olá pessoal', 'hoje & amanhã', 'fim'], 'vtt');
    eq(yt.trechoInicial(sv), 'Olá pessoal hoje & amanhã', 'primeiros 15 s');
    eq(yt.textoCorrido(yt.parseLegenda(JSON.stringify({ events: [{ tStartMs: 0, segs: [{ utf8: 'um' }, { utf8: ' dois' }] }, { tStartMs: 900 }, { tStartMs: 1000, segs: [{ utf8: '\n' }] }, { tStartMs: 2000, segs: [{ utf8: 'três' }] }] }))), 'um dois três', 'json3');
    eq(yt.textoCorrido(yt.parseLegenda('<?xml version="1.0"?><transcript><text start="0.5" dur="1">it&amp;#39;s ok</text><text start="2" dur="1">[Música]</text></transcript>')), "it's ok", 'xml');
    eq(yt.textoCorrido(yt.parseLegenda('<timedtext format="3"><body><p t="0" d="900"><s>a</s><s> b</s></p></body></timedtext>')), 'a b', 'srv3');
    eq(yt.extrairJson('x var ytInitialData = {"a":"}{\\"","b":[1,{"c":2}]};</script>', 'ytInitialData = '), { a: '}{"', b: [1, { c: 2 }] }, 'extrairJson');
    eq(yt.parseRss('<feed><entry><yt:videoId>abc</yt:videoId><title>A &amp; B</title><published>2026-11-01T10:00:00+00:00</published></entry></feed>'), [{ id: 'abc', titulo: 'A & B', publicado: '2026-11-01T10:00:00+00:00' }], 'rss');
    const f = yt.frequencia(['2026-11-01T12:00:00Z', '2026-11-08T12:00:00Z', '2026-11-15T12:00:00Z']);
    eq([f.intervaloMedioDias, f.porSemana], [7, 1], 'frequência');
    eq(yt.nomePasta('A/B: "C"?'), 'A B C', 'nome de pasta');
    const ferr = yt.ferramentas[0];
    if (ferr.name !== 'estudar_canal_youtube' || !ferr.parameters.required.includes('url') || typeof yt.api['youtube.estudarCanal'] !== 'function') throw new Error('contrato do módulo');
  });

  // ---- Mesa de aprovação, rotinas, aprender com o uso, painel do dia ----
  await t('mesa: propor, aprovar nota e pacote, descartar', async () => {
    const mesa = require('../src/main/mesa');
    const a = mesa.propor({ tipo: 'nota', titulo: 'Nota da mesa', dados: { titulo: 'Nota aprovada', conteudo: 'conteúdo da mesa' } });
    if (mesa.pendentes() < 1) throw new Error('não ficou pendente');
    const r = await mesa.aprovar(a.id, { conteudo: 'editado antes de aprovar' });
    if (!fs.readFileSync(path.join(store.getSettings().vaultPath, r.resultado.caminho), 'utf8').includes('editado antes')) throw new Error('edição não aplicada');
    const p = mesa.propor({ tipo: 'pacote', titulo: 'Pacote', dados: { itens: [{ tipo: 'regra', titulo: 'r', dados: { texto: 'Sempre responder em tópicos.' } }, { tipo: 'inexistente', titulo: 'x', dados: {} }] } });
    const rp = await mesa.aprovar(p.id);
    if (rp.resultado.itens.filter((x) => x.ok).length !== 1) throw new Error('pacote: esperava 1 ok e 1 falha');
    const d = mesa.propor({ tipo: 'texto', titulo: 'Descartar', dados: { conteudo: 'x' } });
    mesa.descartar(d.id);
    if (mesa.listar().some((x) => x.id === d.id)) throw new Error('descartado continuou pendente');
    let recusou = false; try { mesa.propor({ tipo: 'bobagem', titulo: 'x', dados: {} }); } catch { recusou = true; }
    if (!recusou) throw new Error('aceitou tipo inválido');
  });
  await t('ferramentas: modo automático não executa ações externas', async () => {
    const tools = require('../src/main/tools');
    const r = await tools.executar('enviar_email', { para: 'a@b.c', assunto: 'x', corpo: 'y' }, { automatico: true });
    if (!/Mesa de aprovação/.test(r.erro || '')) throw new Error(JSON.stringify(r));
    const nomes = tools.definicoes().map((d) => d.name);
    for (const n of ['propor_para_aprovacao', 'criar_rotina', 'propor_aprendizado']) if (!nomes.includes(n)) throw new Error(`falta ${n}`);
  });
  await t('rotinas: modelos, horário e período', () => {
    const r = require('../src/main/rotinas');
    const l = r.listar();
    if (l.length < 6 || l.some((x) => x.ativa)) throw new Error('modelos devem vir desligados');
    const seg = { data: '2026-12-07', hora: '08:05', dia: 1, diaMes: 7, mes: 12 };
    const rot = { ativa: true, quando: { freq: 'semanal', dias: [1], hora: '08:00' } };
    if (!r.devida(rot, seg)) throw new Error('segunda 8h deveria rodar');
    if (r.devida({ ...rot, ultimoPeriodo: '2026-12-07' }, seg)) throw new Error('rodou duas vezes no dia');
    if (r.devida(rot, { ...seg, hora: '07:59' })) throw new Error('rodou antes da hora');
    if (!r.devida({ ativa: true, quando: { freq: 'trimestral', diaMes: 1, hora: '10:00' } }, { data: '2027-01-01', hora: '10:30', dia: 5, diaMes: 1, mes: 1 })) throw new Error('trimestral');
    if (r.descreverQuando({ freq: 'semanal', dias: [1, 2, 3, 4, 5], hora: '08:15' }) !== 'Dias úteis às 08:15') throw new Error('descrição');
    const s = r.salvar({ nome: 'Teste', prompt: 'faça algo', quando: { freq: 'diaria', hora: '07:00' } });
    r.remover(s.id);
  });
  await t('aprendizado: regras e skills pessoais entram no prompt', () => {
    const ap = require('../src/main/aprendizado');
    ap.salvarRegra({ texto: 'Em legendas de Reels, tudo em minúsculas.', escopo: 'legendas' });
    if (!ap.salvarRegra({ texto: 'em legendas de reels, tudo em minúsculas.' }).repetida) throw new Error('duplicou regra');
    ap.salvarSkill({ nome: 'Legendar Reels do meu jeito', descricao: 'quando legendar', instrucoes: '1. passo' });
    const p = ap.paraPrompt();
    if (!p.includes('minúsculas') || !p.includes('legendar-reels-do-meu-jeito')) throw new Error(p);
    if (!require('../src/main/skills').listar().some((x) => x.nome === 'legendar-reels-do-meu-jeito')) throw new Error('skill pessoal não aparece');
    if (ap.extrairJson('```json\n{"tipo":"regra"}\n```').tipo !== 'regra') throw new Error('json');
  });
  await t('painel do dia: semana e preparação de reunião', () => {
    const pn = require('../src/main/painel');
    if (!/^\d{4}-W\d{2}$/.test(pn.semanaISO(new Date('2026-12-03T12:00:00Z')))) throw new Error('semana');
    const notas = [{ titulo: '2026-12-03 10h00 — Reunião com Cliente Alfa sobre proposta', caminho: 'Agentudo/Agenda/x.md' }];
    if (pn.preparacaoDe({ titulo: 'Cliente Alfa: proposta', inicio: '2026-12-03T10:00:00-03:00' }, notas) !== 'Agentudo/Agenda/x.md') throw new Error('não achou a preparação');
    if (pn.preparacaoDe({ titulo: 'Outra coisa', inicio: '2026-12-03T10:00:00-03:00' }, notas)) throw new Error('achou preparação errada');
    pn.salvarPrioridades(['a', '', 'b', 'c', 'd']);
    if (pn.prioridades().itens.join() !== 'a,b,c') throw new Error('prioridades');
  });
  await t('agenda: só no Agentudo, editar, conflitos e cancelar', async () => {
    const tools = require('../src/main/tools'); const ag = require('../src/main/agenda-acoes');
    ag.definirConfig({ destino: 'agentudo' });
    const c = await tools.executar('criar_evento_agenda', { titulo: 'Foco', inicio: '2026-12-07T09:00:00-03:00', fim: '2026-12-07T10:00:00-03:00' });
    if (c.origem !== 'agentudo') throw new Error(JSON.stringify(c));
    await tools.executar('criar_evento_agenda', { titulo: 'Outro', inicio: '2026-12-07T09:30:00-03:00' });
    const l = await tools.executar('listar_eventos_agenda', { de: '2026-12-07T00:00:00-03:00', ate: '2026-12-08T00:00:00-03:00' });
    if (l.eventos.filter((e) => e.origem === 'agentudo').length !== 2) throw new Error('lista local');
    const k = await tools.executar('conflitos_agenda', { de: '2026-12-07T00:00:00-03:00', ate: '2026-12-08T00:00:00-03:00' });
    if (k.conflitos.length !== 1) throw new Error('conflito não detectado');
    const e = await tools.executar('editar_evento_agenda', { id: c.id, origem: 'agentudo', inicio: '2026-12-07T14:00:00-03:00', titulo: 'Foco: proposta' });
    if (e.evento.titulo !== 'Foco: proposta' || new Date(e.evento.fim) - new Date(e.evento.inicio) !== 3600e3) throw new Error('editar/duração');
    const r = await tools.executar('cancelar_evento_agenda', { id: c.id, origem: 'agentudo' });
    if (!r.ok || ag.listarLocal().some((x) => x.id === c.id)) throw new Error('cancelar');
    ag.definirConfig({ destino: 'conta' });
  });
  await t('agenda: evento com convidados nunca muda direto', async () => {
    const tools = require('../src/main/tools'); const g = require('../src/main/integrations/google'); const mesa = require('../src/main/mesa');
    const orig = { getEvent: g.getEvent, updateEvent: g.updateEvent }; let mudou = false;
    g.getEvent = async (id) => ({ id, origem: 'google', titulo: 'Reunião cliente', inicio: '2026-12-07T10:00:00-03:00', fim: '2026-12-07T11:00:00-03:00', convidados: 3, organizador: true });
    g.updateEvent = async () => { mudou = true; return { ok: true }; };
    try {
      const sem = await tools.executar('editar_evento_agenda', { id: 'g1', origem: 'google', inicio: '2026-12-07T15:00:00-03:00' });
      if (mudou || !/não confirmou/.test(sem.erro || '')) throw new Error('mudou sem confirmação');
      const auto = await tools.executar('editar_evento_agenda', { id: 'g1', origem: 'google', inicio: '2026-12-07T15:00:00-03:00' }, { automatico: true });
      if (mudou || !mesa.listar().some((x) => x.id === auto.id && x.tipo === 'evento_editar')) throw new Error('não foi para a Mesa');
      await mesa.aprovar(auto.id);
      if (!mudou) throw new Error('aprovar na Mesa não aplicou');
    } finally { Object.assign(g, orig); }
  });
  await t('agenda: calendário editorial e prioridades pelo chat', async () => {
    const tools = require('../src/main/tools'); const mesa = require('../src/main/mesa');
    const cal = await tools.executar('criar_calendario_editorial', { nome: 'LinkedIn do CEO', canal: 'linkedin' });
    if (!cal.id) throw new Error(JSON.stringify(cal));
    const ed = await tools.executar('editar_calendario_editorial', { calendario: 'linkedin do ceo', nome: 'LinkedIn CEO' });
    if (ed.nome !== 'LinkedIn CEO') throw new Error('editar calendário');
    const p = await tools.executar('definir_prioridades_semana', { itens: ['fechar proposta', 'gravar 3 Reels', 'revisar orçamento'] }, { automatico: true });
    await mesa.aprovar(p.id);
    if ((await tools.executar('ver_prioridades_semana', {})).itens[1] !== 'gravar 3 Reels') throw new Error('prioridades via Mesa');
  });

  // ---- memória organizada: caixa de entrada, organizador, respostas, decisões, privacidade e painel ----
  {
    store.setSettings({ vaultPath: vtmp, memoriaEscrita: true });
    const org = require('../src/main/memoria-org');
    const dec = require('../src/main/decisoes');
    const entradaAbs = path.join(vtmp, 'Agentudo', 'Entrada');
    await t('memória: ocultar dados pessoais', () => {
      const r = org.mascarar('Fale com ana@x.com ou eu@meu.com, (11) 98765-4321, +55 21 3333-4444, CPF 123.456.789-09, CNPJ 12.345.678/0001-90, ano 2025-2026', ['eu@meu.com']);
      for (const x of ['ana@x.com', '98765-4321', '3333-4444', '123.456.789-09', '12.345.678/0001-90']) if (r.includes(x)) throw new Error(r);
      if (!r.includes('eu@meu.com') || !r.includes('2025-2026') || !r.includes('[telefone oculto]') || !r.includes('[documento oculto]')) throw new Error(r);
    });
    await t('memória: JSON do modelo com cercas', () => { if (org.extrairJson('ok:\n```json\n{"a":{"b":"}"}}\n```').a.b !== '}') throw new Error('parse'); });
    await t('memória: jogar na caixa de entrada (original intacto, somente leitura)', async () => {
      const src = path.join(tmp, 'ata.txt');
      fs.writeFileSync(src, 'Ata original');
      const r1 = await org.jogar({ arquivos: [src], texto: 'Reunião com Ana Souza sobre o Projeto Alfa.', titulo: 'Reunião Alfa' });
      const r2 = await org.jogar({ arquivos: [src] });
      if (r1.itens.length !== 2 || r2.itens.length !== 1) throw new Error('itens');
      if (r2.itens[0].caminho === r1.itens[0].caminho || !/ata \(2\)\.txt$/.test(r2.itens[0].caminho)) throw new Error(r2.itens[0].caminho);
      const copia = path.join(vtmp, r1.itens[0].caminho);
      if (fs.readFileSync(copia, 'utf8') !== 'Ata original') throw new Error('cópia alterada');
      let gravou = false; try { fs.writeFileSync(copia, 'x'); gravou = true; } catch {}
      if (gravou) throw new Error('não ficou somente leitura');
      if (!fs.existsSync(path.join(entradaAbs, 'LEIA-ME.md'))) throw new Error('sem LEIA-ME');
      if (org.listar().length !== 3 || org.listar()[0].status !== 'aguardando') throw new Error('registro');
    });
    const falso = async ({ prompt }) => JSON.stringify({
      resumo: 'Reunião sobre o Projeto Alfa.',
      entidades: [
        { tipo: 'pessoa', nome: 'Ana Souza', aliases: [/Ata/.test(prompt) ? 'ANA' : 'Aninha'], fatos: ['Ana lidera o Projeto Alfa.'], pendencias: [{ quem: 'Ana Souza', oque: 'Enviar proposta', prazo: '2026-12-10' }] },
        { tipo: 'projeto', nome: 'Projeto Alfa', aliases: [], fatos: ['Entrega prevista para janeiro.'], pendencias: [] },
      ],
      decisoes: ['Usar o fornecedor B'], previsoes: [],
    });
    await t('memória: organizar cria páginas, pendências e índice sem duplicar', async () => {
      const r = await org.organizar({ completar: falso });
      if (r.processados !== 3 || r.erros.length || r.paginasCriadas !== 2) throw new Error(JSON.stringify(r));
      const ana = fs.readFileSync(path.join(vtmp, 'Agentudo', 'Pessoas', 'Ana Souza.md'), 'utf8');
      if (!/tipo: pessoa/.test(ana) || !/## Fatos[\s\S]*— fonte: \[\[Agentudo\/Entrada\/\d{4}-\d{2}-\d{2}\//.test(ana) || !ana.includes('[[Agentudo/Projetos/Projeto Alfa|Projeto Alfa]]')) throw new Error(ana);
      if (!/aliases: \["(ANA|Aninha)"/.test(ana) || (ana.match(/"ana"/gi) || []).length > 1) throw new Error(`apelidos: ${ana.split('\n')[2]}`);
      // reprocessar o mesmo material não duplica fato+fonte
      const reg = store.readJson('entrada.json', []); for (const it of reg) it.processado = false; store.writeJson('entrada.json', reg);
      await org.organizar({ completar: falso });
      const ana2 = fs.readFileSync(path.join(vtmp, 'Agentudo', 'Pessoas', 'Ana Souza.md'), 'utf8');
      if ((ana2.match(/Ana lidera o Projeto Alfa/g) || []).length !== 3) throw new Error('fatos duplicados (esperado 1 por fonte)');
      const pend = fs.readFileSync(path.join(vtmp, 'Agentudo', 'Pendências.md'), 'utf8');
      if (!/## Ana Souza\n- \[ \] Enviar proposta \(prazo: 2026-12-10\)/.test(pend) || (pend.match(/Enviar proposta/g) || []).length !== 1) throw new Error(pend);
      if (!fs.readFileSync(path.join(vtmp, 'Agentudo', 'Índice da memória.md'), 'utf8').includes('[[Agentudo/Pessoas/Ana Souza|Ana Souza]]')) throw new Error('índice');
      if (dec.listar({ tipo: 'decisao' }).filter((d) => d.decisao === 'Usar o fornecedor B').length !== 1) throw new Error('decisão extraída');
    });
    await t('memória: resposta salva com links', () => {
      const r = org.salvarResposta({ pergunta: 'Quem lidera o Alfa?', resposta: 'A Ana.', fontes: ['memória: Agentudo/Pessoas/Ana Souza.md', 'https://exemplo.com'] });
      const txt = fs.readFileSync(path.join(vtmp, r.caminho), 'utf8');
      if (!r.caminho.startsWith('Agentudo/Respostas/') || !txt.includes('- [[Agentudo/Pessoas/Ana Souza]]') || !txt.includes('## Pergunta')) throw new Error(txt);
    });
    await t('memória: ocultar dados ao salvar nota', () => {
      memory.salvarConfigMemoria({ ocultarDadosPessoais: true, excecoes: 'eu@meu.com' });
      const r = memory.saveNote({ titulo: 'Contato', conteudo: 'ana@x.com e eu@meu.com' });
      const txt = fs.readFileSync(path.join(vtmp, r.caminho), 'utf8');
      memory.salvarConfigMemoria({ ocultarDadosPessoais: false });
      if (txt.includes('ana@x.com') || !txt.includes('eu@meu.com')) throw new Error(txt);
    });
    await t('decisões e previsões: registrar, vencer, conferir', () => {
      const p = dec.registrar({ tipo: 'previsao', previsao: 'O Reels vai passar de 10 mil views', confianca: 70, conferirEm: '2020-01-01' });
      if (!dec.vencidas().some((x) => x.id === p.id)) throw new Error('não venceu');
      const c = dec.conferir(p.id, { status: 'errou', resultado: '6 mil', aprendizado: 'Gancho fraco' });
      if (c.status !== 'errou' || dec.vencidas().some((x) => x.id === p.id)) throw new Error('conferir');
      const nota = fs.readFileSync(path.join(vtmp, c.nota), 'utf8');
      if (!nota.includes('Gancho fraco') || !nota.includes('status: errou')) throw new Error(nota);
      let aceitou = false; try { dec.conferir(p.id, { status: 'revisada' }); aceitou = true; } catch {}
      if (aceitou) throw new Error('aceitou status inválido');
      dec.remover(p.id);
      if (dec.listar({ status: 'todas' }).some((x) => x.id === p.id)) throw new Error('remover');
    });
    await t('memória: conversa marcada vai para a caixa de entrada', async () => {
      store.writeJson('conversas.json', [{ id: 'c1', titulo: 'Plano de dezembro', mensagens: [{ role: 'user', content: 'Vamos lançar dia 10' }, { role: 'assistant', content: 'Combinado' }] }]);
      org.api['memoria.marcarConversa']('c1');
      const r = await org.coletarNovidades();
      const r2 = await org.coletarNovidades();
      if (r.conversas !== 1 || r2.conversas !== 0 || !store.readJson('conversas.json', [])[0].memoriaColetada) throw new Error(JSON.stringify(r));
    });
    await t('memória: painel', () => {
      memory.buildIndex(true);
      const p = org.painel();
      if (p.paginasPorTipo.pessoa !== 1 || p.wikiLinks < 3 || p.semanas.length !== 12 || !p.maisLigadas.length || p.respostasSalvas !== 1 || p.entrada.pendentes !== 1) throw new Error(JSON.stringify({ ...p, semanas: undefined }));
    });
    // devolve permissão de escrita aos originais para a limpeza da pasta temporária
    const liberar = (d) => { try { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) liberar(f); else fs.chmodSync(f, 0o666); } } catch {} };
    liberar(entradaAbs);
  }

  // ---- WhatsApp (experimental, só leitura) ----
  {
    const cr = require('crypto');
    const wad = require('../src/main/whatsapp-dados');
    const novaChave = () => cr.randomBytes(32).toString('base64');
    await t('whatsapp: sessão cifrada (ida e volta)', async () => {
      const B = await import('@whiskeysockets/baileys');
      const dir = path.join(tmp, 'wa-sessao'); const k = novaChave();
      const a = wad.estadoCifrado(dir, k, B);
      a.state.creds.me = { id: '5511999990000:3@s.whatsapp.net', name: 'Teste' }; a.state.creds.registered = true;
      await a.saveCreds();
      await a.state.keys.set({ 'pre-key': { 1: { public: Buffer.from('pub'), private: Buffer.from('priv') } }, 'app-state-sync-key': { AAA: { keyData: Buffer.from('k1') } } });
      const b = wad.estadoCifrado(dir, k, B);
      if (!b.state.creds.noiseKey.private.equals(a.state.creds.noiseKey.private) || b.state.creds.me.id !== a.state.creds.me.id || !b.state.creds.registered) throw new Error('creds');
      const pk = await b.state.keys.get('pre-key', ['1', '2']);
      if (!Buffer.from(pk['1'].private).equals(Buffer.from('priv')) || pk['2'] !== null) throw new Error('pre-key');
      const sk = await b.state.keys.get('app-state-sync-key', ['AAA']);
      if (!Buffer.from(sk.AAA.keyData).equals(Buffer.from('k1'))) throw new Error('app-state-sync-key');
      for (const f of fs.readdirSync(dir)) {
        const c = fs.readFileSync(path.join(dir, f));
        if (f.includes('5511') || c.includes('5511999990000') || c.includes('registered') || c.includes('pre-key')) throw new Error(`texto puro em ${f}`);
      }
      const outra = wad.estadoCifrado(dir, novaChave(), B);
      if (outra.state.creds.registered || outra.state.creds.me) throw new Error('chave errada abriu a sessão');
      let abriu = false; try { wad.decifrar(fs.readFileSync(path.join(dir, wad.nomeArquivo(k, 'creds'))), novaChave(), 'creds'); abriu = true; } catch {}
      if (abriu) throw new Error('decifrou com chave errada');
      await b.state.keys.set({ 'pre-key': { 1: null } });
      if ((await b.state.keys.get('pre-key', ['1']))['1'] !== null) throw new Error('remoção');
    });
    await t('whatsapp: só guarda mensagens das conversas liberadas', () => {
      const dir = path.join(tmp, 'wa-msgs'); const k = novaChave();
      const arm = new wad.Armazem({ dir, chave: k, permitidas: ['5511911112222@s.whatsapp.net', '1203630@g.us'] });
      const msg = (jid, id, conteudo, i = 0, extra = {}) => ({ key: { remoteJid: jid, id, fromMe: false, ...extra }, pushName: 'Ana', messageTimestamp: 1767000000 + i, message: conteudo });
      arm.receber([
        msg('5511911112222@s.whatsapp.net', 'a1', { conversation: 'oi cliente' }),
        msg('5511900000000@s.whatsapp.net', 'b1', { conversation: 'segredo da familia' }),
        msg('1203630@g.us', 'g1', { imageMessage: { caption: 'foto do projeto', url: 'https://mmg.whatsapp.net/x' } }, 1, { participant: '5511933334444@s.whatsapp.net' }),
        msg('1203630@g.us', 'g2', { reactionMessage: { text: 'ok' } }, 2),
        msg('status@broadcast', 's1', { conversation: 'status' }),
      ]);
      arm.gravar();
      if (fs.readdirSync(dir).length !== 2) throw new Error(`arquivos: ${fs.readdirSync(dir).length}`);
      for (const f of fs.readdirSync(dir)) { const c = fs.readFileSync(path.join(dir, f)); if (c.includes('cliente') || c.includes('familia') || c.includes('projeto')) throw new Error('texto puro'); }
      const [m] = wad.lerMensagens(dir, k, '5511911112222@s.whatsapp.net');
      if (!m || m.id !== 'a1' || m.chatId !== '5511911112222@s.whatsapp.net' || m.de !== 'Ana' || m.deMim !== false || m.texto !== 'oi cliente' || m.tipo !== 'texto' || !/^\d{4}-\d\d-\d\dT/.test(m.em)) throw new Error(JSON.stringify(m));
      if (wad.lerMensagens(dir, k, '5511900000000@s.whatsapp.net').length) throw new Error('guardou conversa não liberada');
      const g = wad.lerMensagens(dir, k, '1203630@g.us');
      if (g.length !== 1 || g[0].tipo !== 'imagem' || g[0].texto !== 'foto do projeto' || JSON.stringify(g).includes('mmg.whatsapp')) throw new Error(JSON.stringify(g));
      arm.permitir(['1203630@g.us']);
      if (wad.lerMensagens(dir, k, '5511911112222@s.whatsapp.net').length || fs.readdirSync(dir).length !== 1) throw new Error('não apagou ao revogar');
      arm.receber([msg('5511911112222@s.whatsapp.net', 'a2', { conversation: 'depois de revogar' })]);
      arm.receber(Array.from({ length: 2100 }, (_, i) => msg('1203630@g.us', `m${i}`, { conversation: `x${i}` }, 10 + i)));
      arm.gravar();
      const lg = wad.lerMensagens(dir, k, '1203630@g.us');
      if (lg.length !== 2000 || lg[lg.length - 1].texto !== 'x2099' || fs.readdirSync(dir).length !== 1) throw new Error(`limite: ${lg.length}`);
    });
    await t('whatsapp: quem ficou sem resposta', () => {
      const agora = Date.parse('2026-12-03T12:00:00Z');
      const h = (n) => new Date(agora - n * 3600000).toISOString();
      const conv = [{ id: 'a', nome: 'A' }, { id: 'b', nome: 'B' }, { id: 'c', nome: 'C' }, { id: 'g', nome: 'G', grupo: true }, { id: 'd', nome: 'D' }, { id: 'e', nome: 'E' }];
      const ms = {
        a: [{ deMim: true, em: h(10) }, { deMim: false, de: 'A', texto: 'e aí?', em: h(7) }, { deMim: false, de: 'A', texto: 'consegue hoje?', em: h(6) }],
        b: [{ deMim: false, em: h(8) }, { deMim: true, em: h(5) }],
        c: [{ deMim: false, em: h(1) }],
        g: [{ deMim: false, em: h(6) }],
        d: [{ deMim: false, em: h(24 * 30) }],
        e: [],
      };
      const r = wad.semResposta(conv, (id) => ms[id], { horas: 4, agora });
      if (r.length !== 1 || r[0].chatId !== 'a' || r[0].mensagensSemResposta !== 2 || r[0].ultimaMensagem !== 'consegue hoje?' || r[0].aguardandoHaHoras !== 6) throw new Error(JSON.stringify(r));
      const r2 = wad.semResposta(conv, (id) => ms[id], { horas: 4, agora, incluirGrupos: true });
      if (r2.map((x) => x.chatId).sort().join() !== 'a,g') throw new Error(JSON.stringify(r2));
    });
    const wa = require('../src/main/whatsapp');
    const mesa = require('../src/main/mesa');
    await t('whatsapp: recusa conectar sem aceitar o risco', async () => {
      for (const arg of [undefined, {}, { aceitouRisco: 'sim' }, { aceitouRisco: false }]) {
        let ativou = false; try { await wa.api['whatsapp.ativar'](arg); ativou = true; } catch {}
        if (ativou) throw new Error(`ativou com ${JSON.stringify(arg)}`);
      }
      const s = await wa.api['whatsapp.status']();
      if (wa._teste.filho() || s.ativo || s.estado !== 'desligado' || store.readJson('whatsapp-config.json', {}).ativo) throw new Error(JSON.stringify(s));
      const nomes = tools.definicoes().map((d) => d.name);
      for (const n of ['whatsapp_conversas', 'whatsapp_ler', 'whatsapp_buscar', 'whatsapp_sem_resposta', 'whatsapp_rascunho']) if (!nomes.includes(n)) throw new Error(`falta ${n}`);
      const r = await tools.executar('whatsapp_ler', { conversa: 'qualquer' });
      if (!r.erro || !/não está conectado/.test(r.erro)) throw new Error(`leu desconectado: ${JSON.stringify(r)}`);
    });
    await t('whatsapp: ferramentas só leem conversas liberadas e avisam que é conteúdo de terceiros', async () => {
      const k = novaChave(); store.setSecret('whatsappChave', k);
      const cli = '5511988887777@s.whatsapp.net', fam = '5511977776666@s.whatsapp.net';
      wa._teste.definirConversas([{ id: cli, nome: 'Cliente Ana', grupo: false, ultimaEm: new Date().toISOString(), naoLidas: 1 }, { id: fam, nome: 'Mãe', grupo: false, ultimaEm: new Date().toISOString(), naoLidas: 0 }]);
      wa._teste.definirEstado({ estado: 'conectado' });
      const arm = new wad.Armazem({ dir: wa._teste.MENSAGENS, chave: k, permitidas: [cli] });
      arm.receber([{ key: { remoteJid: cli, id: 'x1', fromMe: false }, pushName: 'Ana', messageTimestamp: Math.floor(Date.now() / 1000) - 60, message: { conversation: 'Me manda o orçamento? ana@cliente.com' } }]);
      arm.gravar();
      if (!(await tools.executar('whatsapp_ler', { conversa: 'Cliente Ana' })).erro) throw new Error('leu sem liberar');
      wa.permitir(cli, true);
      const r = await tools.executar('whatsapp_ler', { conversa: 'cliente ana', dias: 1 });
      if (r.erro || !/terceiros/.test(r.aviso) || r.mensagens[0].texto !== 'Me manda o orçamento? ana@cliente.com') throw new Error(JSON.stringify(r));
      if (!(await tools.executar('whatsapp_ler', { conversa: 'Mãe' })).erro) throw new Error('leu conversa não liberada');
      const busca = await tools.executar('whatsapp_buscar', { consulta: 'orcamento' });
      if (busca.total !== 1 || !busca.aviso) throw new Error(JSON.stringify(busca));
      memory.salvarConfigMemoria({ ocultarDadosPessoais: true });
      const mascarado = await tools.executar('whatsapp_ler', { conversa: 'Cliente Ana', dias: 1 });
      memory.salvarConfigMemoria({ ocultarDadosPessoais: false });
      if (JSON.stringify(mascarado).includes('ana@cliente.com')) throw new Error('não mascarou');
    });
    await t('whatsapp: rascunho aprovado só copia e abre o WhatsApp (nada é enviado)', async () => {
      const chamadas = [];
      wa._teste.definirSistema({ clipboard: { writeText: (x) => chamadas.push(['copiar', x]) }, shell: { openExternal: async (u) => { chamadas.push(['abrir', u]); } } });
      const r = await tools.executar('whatsapp_rascunho', { conversa: 'Cliente Ana', texto: 'Oi Ana, envio amanhã.' });
      if (r.erro || r.enviado !== false) throw new Error(JSON.stringify(r));
      const item = mesa.listar().find((x) => x.tipo === 'whatsapp');
      if (!item || item.dados.numero !== '5511988887777' || mesa.TIPOS.whatsapp !== 'Rascunho de WhatsApp') throw new Error(JSON.stringify(item));
      const ap = await mesa.aprovar(item.id);
      if (ap.resultado?.mensagem !== 'Texto copiado; envie pelo WhatsApp.') throw new Error(JSON.stringify(ap));
      if (JSON.stringify(chamadas) !== JSON.stringify([['copiar', 'Oi Ana, envio amanhã.'], ['abrir', 'https://wa.me/5511988887777?text=Oi%20Ana%2C%20envio%20amanh%C3%A3.']])) throw new Error(JSON.stringify(chamadas));
      if (wa._teste.filho()) throw new Error('usou a conexão');
      // grupo: só copia
      chamadas.length = 0;
      await wa.executarRascunho({ chatId: '1203630@g.us', nome: 'Grupo', numero: null, texto: 'Combinado!' });
      if (chamadas.length !== 1 || chamadas[0][0] !== 'copiar') throw new Error(JSON.stringify(chamadas));
      // a ponte não tem nenhum caminho de envio, leitura confirmada ou presença
      const ponte = fs.readFileSync(path.join(ROOT, 'src', 'main', 'whatsapp-ponte.js'), 'utf8');
      if (/\b(sendMessage|readMessages|sendPresenceUpdate|sendReceipts?|relayMessage|chatModify|sendMessageAck)\b/.test(ponte)) throw new Error('a ponte chama uma função de envio');
      if (!/markOnlineOnConnect:\s*false/.test(ponte) || !/syncFullHistory:\s*false/.test(ponte)) throw new Error('opções de discrição');
      wa._teste.definirSistema(null);
      wa._teste.definirEstado({ estado: 'desligado' });
      const d = await wa.api['whatsapp.desconectar']();
      if (!d.ok || fs.existsSync(wa._teste.BASE) || store.getSecret('whatsappChave') || store.readJson('whatsapp-config.json', {}).permitidas.length) throw new Error('desconectar não apagou tudo');
    });
  }

  console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.');
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(falhas ? 1 : 0);
})();
