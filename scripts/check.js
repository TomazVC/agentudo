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
  if (vaultReal && fs.existsSync(vaultReal)) {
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

  console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.');
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(falhas ? 1 : 0);
})();
