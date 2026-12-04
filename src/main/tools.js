// Ferramentas que o agente pode usar. Ações externas passam por permissão (Configurações) + confirmação na tela.
const store = require('./store');
const memory = require('./memory');
const editorial = require('./editorial');
const skills = require('./skills');

let confirmador = async () => false;
let notificador = () => {};
function setConfirmador(fn) { confirmador = fn; }

// Arquivos que uma ferramenta gerou (para a conversa mostrar prévia e botão de baixar).
function arquivosGerados(res) {
  if (!res || typeof res !== 'object' || res.erro) return [];
  const fs = require('fs');
  const lista = [res.saida, ...(Array.isArray(res.saidas) ? res.saidas : []), res.arquivo, res.srt, res.legenda];
  return [...new Set(lista.filter((f) => typeof f === 'string' && f.length > 3 && fs.existsSync(f)))];
}
function setNotificador(fn) { notificador = fn; }

const S = (props, required = []) => ({ type: 'object', properties: props, required });
const str = (description) => ({ type: 'string', description });
const numero = (description) => ({ type: 'number', description });

const DEFS = [
  { name: 'buscar_memoria', description: 'Busca no segundo cérebro (pasta de memória + notas do Agentudo) por relevância. Use antes de responder sobre projetos, reuniões, decisões e histórico.', parameters: S({ consulta: str('termos de busca'), limite: numero('máximo de resultados (padrão 8)') }, ['consulta']) },
  { name: 'ler_nota', description: 'Lê uma nota do vault pelo caminho relativo retornado em buscar_memoria.', parameters: S({ caminho: str('caminho relativo da nota') }, ['caminho']) },
  { name: 'listar_notas', description: 'Lista notas recentes, opcionalmente de uma pasta (ex.: "Agentudo/", "Reunioes/", "Codex/Sessoes/").', parameters: S({ pasta: str('prefixo da pasta'), limite: numero('quantidade') }) },
  { name: 'salvar_nota', description: 'Salva uma nota nova no segundo cérebro (pasta Agentudo do vault). Use para ideias, aprendizados, roteiros, decisões.', parameters: S({ titulo: str('título'), conteudo: str('conteúdo em Markdown'), pasta: str('subpasta: Notas, Ideias, Roteiros, Referencias, Marketing, Reunioes, Diario'), tags: { type: 'array', items: { type: 'string' } } }, ['titulo', 'conteudo']) },
  { name: 'registrar_checkpoint', description: 'Registra um resumo da sessão na memória (fatos, decisões, hipóteses e pendências). Pede confirmação ao usuário.', parameters: S({ titulo: str('título'), projeto: str('projeto'), aprendido: { type: 'array', items: { type: 'string' } }, alterado: { type: 'array', items: { type: 'string' } }, decisoes: { type: 'array', items: { type: 'string' } }, hipoteses: { type: 'array', items: { type: 'string' } }, pendencias: { type: 'array', items: { type: 'string' } }, referencias: { type: 'array', items: { type: 'string' } } }, ['titulo']) },
  { name: 'buscar_skills', description: 'Procura entre TODAS as skills instaladas (centenas) as que servem para a tarefa, pelo assunto. Use antes de tarefas especializadas (ex.: "legenda vídeo", "anúncio meta", "proposta comercial", "SEO", "planilha").', parameters: S({ consulta: str('assunto da tarefa'), limite: numero('quantas (padrão 8)') }, ['consulta']) },
  { name: 'usar_skill', description: 'Carrega as instruções completas de uma skill para seguir na tarefa atual. Devolve também a lista de arquivos de apoio da skill.', parameters: S({ nome: str('nome da skill') }, ['nome']) },
  { name: 'ler_arquivo_skill', description: 'Lê um arquivo de apoio de uma skill (referências, exemplos, modelos) citado nas instruções.', parameters: S({ nome: str('nome da skill'), arquivo: str('caminho relativo, ex.: references/looks.md') }, ['nome', 'arquivo']) },
  { name: 'listar_calendario', description: 'Lista itens do calendário editorial. Filtre por calendario (nome ou id) ou calendarios (lista).', parameters: S({ de: str('AAAA-MM-DD'), ate: str('AAAA-MM-DD'), status: str(editorial.STATUS.join('|')), canal: str(editorial.CANAIS.join('|')), calendario: str('nome ou id do calendário (ex.: LinkedIn da empresa)'), calendarios: { type: 'array', items: { type: 'string' }, description: 'nomes ou ids de calendários' } }) },
  { name: 'adicionar_ao_calendario', description: 'Adiciona item ao calendário editorial. Informe calendario (nome ou id); veja listar_calendarios_editoriais.', parameters: S({ titulo: str('título do conteúdo'), data: str('AAAA-MM-DD'), hora: str('HH:MM'), calendario: str('nome ou id do calendário (ex.: Instagram da marca)'), canal: str(editorial.CANAIS.join('|')), formato: str(editorial.FORMATOS.join('|')), status: str(editorial.STATUS.join('|')), pilar: str('pilar de conteúdo'), responsavel: str('responsável'), notas: str('observações'), roteiro: str('roteiro'), legenda: str('legenda') }, ['titulo', 'data']) },
  { name: 'atualizar_item_calendario', description: 'Atualiza um item do calendário editorial (status, data, roteiro, legenda, calendario…).', parameters: S({ id: str('id do item'), campos: { type: 'object', description: 'campos a alterar; use calendario (nome ou id) para mover de calendário' } }, ['id', 'campos']) },
  { name: 'remover_item_calendario', description: 'Remove item do calendário editorial (pede confirmação).', parameters: S({ id: str('id do item') }, ['id']) },
  { name: 'listar_calendarios_editoriais', description: 'Lista os calendários editoriais (id, nome, cor, canal).', parameters: S({}) },
  { name: 'listar_eventos_agenda', description: 'Lista compromissos da agenda (Google Agenda, Outlook/Teams e a agenda do próprio Agentudo) num período. Cada evento traz id, origem (google|outlook|agentudo), convidados (quantas outras pessoas) e organizador (se você organiza): use id e origem para editar_evento_agenda e cancelar_evento_agenda.', parameters: S({ de: str('data/hora ISO inicial'), ate: str('data/hora ISO final') }) },
  { name: 'criar_evento_agenda', description: 'Cria evento na agenda. onde: google, outlook ou agentudo (só no Agentudo, sem mexer nas contas). Sem onde, segue a configuração da agenda (configuracao_agenda). Nas contas pede confirmação; em rotinas vai para a Mesa.', parameters: S({ titulo: str('título'), inicio: str('ISO 8601 com fuso, ex.: 2026-12-03T10:00:00-03:00'), fim: str('ISO 8601'), descricao: str('descrição'), local: str('local'), onde: str('google|outlook|agentudo'), teams: { type: 'boolean', description: 'criar reunião do Teams (Outlook)' } }, ['titulo', 'inicio']) },
  { name: 'listar_emails', description: 'Lista e-mails recentes do Gmail ou Outlook.', parameters: S({ origem: str('gmail|outlook'), consulta: str('consulta do Gmail, ex.: is:unread newer_than:1d'), max: numero('quantidade') }) },
  { name: 'enviar_email', description: 'Envia e-mail pelo Gmail ou Outlook (pede confirmação).', parameters: S({ origem: str('gmail|outlook'), para: str('destinatários'), assunto: str('assunto'), corpo: str('texto') }, ['para', 'assunto', 'corpo']) },
  { name: 'listar_chats_teams', description: 'Lista conversas recentes do Microsoft Teams.', parameters: S({}) },
  { name: 'ver_imagem', description: 'Olha uma imagem do computador (foto, print, criativo, thumbnail) e responde a pergunta sobre ela. Use para imagens anexadas pelo usuário.', parameters: S({ caminho: str('caminho completo da imagem'), pergunta: str('o que você quer saber ou avaliar na imagem') }, ['caminho']) },
  { name: 'ler_documento', description: 'Lê um documento do computador (Word .docx, PDF, Markdown, texto, CSV, JSON, HTML) e devolve o texto. Use para documentos anexados pelo usuário.', parameters: S({ caminho: str('caminho completo do arquivo') }, ['caminho']) },
  { name: 'salvar_documento', description: 'Salva a versão editada de um documento como arquivo NOVO (nunca sobrescreve o original). Escreva o conteúdo em Markdown; em .docx títulos, listas, negrito e itálico viram formatação do Word. formato: docx, md, txt, html, csv ou json (padrão: o do original). PDF vira .docx.', parameters: S({ conteudo: str('conteúdo completo da nova versão'), original: str('caminho do documento original (opcional)'), nome: str('nome do arquivo novo, sem extensão (opcional)'), formato: str('docx | md | txt | html | csv | json') }, ['conteudo']) },
  { name: 'listar_reunioes', description: 'Lista reuniões: do Granola (conta conectada; ou cache local antigo) e as já organizadas na memória.', parameters: S({ limite: numero('quantidade'), dias: numero('quantos dias para trás (padrão 14)') }) },
  { name: 'consultar_granola', description: 'Usa o conector oficial do Granola (notas, transcrições, decisões e ações de reuniões). Sem "ferramenta", lista as ferramentas disponíveis com seus parâmetros. Exemplos de ferramentas: list_meetings, get_meetings, search_transcripts, get_meeting_transcript.', parameters: S({ ferramenta: str('nome da ferramenta do Granola'), argumentos: { type: 'object', description: 'argumentos da ferramenta' } }) },
  { name: 'ler_reuniao', description: 'Lê as notas de uma reunião (id do Granola ou caminho .md do vault).', parameters: S({ id: str('id ou caminho') }, ['id']) },
  { name: 'buscar_drive', description: 'Busca arquivos no Google Drive.', parameters: S({ consulta: str('texto') }, ['consulta']) },
  { name: 'desempenho_semana', description: 'Ranking dos vídeos, carrosséis e posts que mais performaram (Instagram, Facebook, LinkedIn, YouTube, Metricool, CSV importado).', parameters: S({ dias: numero('janela em dias (padrão 7)') }) },
  { name: 'listar_referencias', description: 'Lista análises de vídeos de referência já estudadas (playbooks aprendidos).', parameters: S({ limite: numero('quantidade') }) },
  { name: 'editar_video', description: 'Edita vídeo(s) do computador como um editor: aplica operações em ordem e salva um arquivo NOVO. Para juntar vídeos, passe "arquivos" (na ordem). Operações (campo tipo): cortar {inicio,fim em segundos ou mm:ss}; formato {proporcao 9:16|4:5|1:1|16:9|4:3, modo recortar|barras|desfocado}; redimensionar {largura,altura}; velocidade {fator 0.25-4}; volume {fator}; normalizar_audio; sem_audio; girar {graus 90|180|270}; espelhar; fade {entrada,saida em s}; cor {brilho -1..1, contraste, saturacao}; texto {texto, posicao topo|centro|base, tamanho, cor, inicio, fim}; legendas (transcreve e queima legenda); remover_silencios; trilha {arquivo de áudio, volume 0-1, abaixa sob a fala}; comprimir {qualidade alta|media|baixa}; filtro {video, audio: filtros ffmpeg}. saida: mp4 (padrão) | gif | audio | quadros.', parameters: S({ arquivo: str('vídeo de entrada'), arquivos: { type: 'array', items: { type: 'string' }, description: 'vários vídeos para juntar, na ordem' }, operacoes: { type: 'array', items: { type: 'object' }, description: 'lista de operações, ex.: [{"tipo":"cortar","inicio":"0:05","fim":"0:35"},{"tipo":"formato","proporcao":"9:16"},{"tipo":"legendas"}]' }, saida: str('mp4 | gif | audio | quadros'), nome: str('nome do arquivo novo, sem extensão'), pasta: str('pasta onde salvar (opcional; padrão: pasta de vídeos configurada)') }) },
  { name: 'editar_imagem', description: 'Edita uma imagem do computador e salva um arquivo NOVO. Operações (campo tipo): recortar {proporcao "4:5" ou x,y,largura,altura}; formato {proporcao 9:16|4:5|1:1|16:9, modo recortar|barras, fundo}; redimensionar {largura,altura}; girar {graus}; espelhar {vertical}; cor {brilho, contraste, saturacao (1 = igual)}; pb; nitidez {intensidade}; desfoque {intensidade}; texto {texto, posicao topo|centro|base, tamanho, cor}; marca_dagua {logo, posicao, escala}; borda {tamanho, cor}. formato do arquivo: jpg|png|webp.', parameters: S({ arquivo: str('imagem de entrada'), operacoes: { type: 'array', items: { type: 'object' }, description: 'lista de operações em ordem' }, formato: str('jpg | png | webp'), nome: str('nome do arquivo novo'), pasta: str('pasta onde salvar (opcional)') }, ['arquivo']) },
  { name: 'montar_colagem', description: 'Junta várias imagens numa grade/colagem quadrada (ex.: antes e depois, mosaico).', parameters: S({ arquivos: { type: 'array', items: { type: 'string' } }, colunas: numero('colunas (padrão 2)'), largura: numero('largura final em px (padrão 1080)'), fundo: str('cor de fundo'), nome: str('nome do arquivo'), pasta: str('pasta onde salvar') }, ['arquivos']) },
  { name: 'aplicar_preset_video', description: 'Atalho de edição pronta (aceita pasta). Preset: reels-vertical, corte-podcast, legenda-queimada, remover-silencios, tutorial-acelerado, teaser, narracao-com-trilha, whatsapp-leve, gif-loop, youtube-horizontal.', parameters: S({ arquivo: str('caminho do vídeo'), preset: str('id do preset'), opcoes: { type: 'object', description: 'inicio, fim, duracao, velocidade, limiarDb, narracao, trilha' } }, ['arquivo', 'preset']) },
  { name: 'aplicar_preset_imagem', description: 'Edita imagem local: post-feed, story, carrossel-dividir, thumbnail-youtube, marca-dagua, pb-editorial, comprimir-web, linkedin-post.', parameters: S({ arquivo: str('caminho da imagem'), preset: str('id do preset'), opcoes: { type: 'object', description: 'slides, logo' } }, ['arquivo', 'preset']) },
  { name: 'gerar_voz', description: 'Gera narração (voiceover) com a voz aprendida. Estilos: narracao-documental, reels-energetico, calmo-explicativo, institucional, conversa. Pausas: [pausa 1s].', parameters: S({ texto: str('texto a narrar'), estilo: str('estilo') }, ['texto']) },
  { name: 'transcrever', description: 'Transcreve áudio/vídeo local. Sem chave de API usa o Whisper local (baixa o modelo uma vez). formato "srt" gera legenda.', parameters: S({ arquivo: str('caminho'), formato: str('text ou srt'), idioma: str('ex.: pt') }, ['arquivo']) },
  { name: 'listar_perfis_publicacao', description: 'Lista os perfis de publicação (Instagram, LinkedIn, YouTube) com id e nome. Use antes de publicar.', parameters: S({ rede: str('instagram|linkedin|youtube (opcional)') }) },
  { name: 'publicar', description: 'Publica ou agenda um post em um ou mais perfis (pede confirmação). instagram: tipo imagem|carrossel|reels|story + urls públicas (JPG/MP4), legenda, primeiroComentario. linkedin: tipo texto|imagem|imagens|video|documento|artigo|enquete + legenda, arquivos locais, titulo, artigo {url,titulo,descricao}, enquete {pergunta,opcoes,duracao}. youtube: arquivo de vídeo local, titulo, legenda (descrição), tags, privacidade, shorts. agendarPara (ISO) agenda; no YouTube vira publicação programada.', parameters: S({ rede: str('instagram|linkedin|youtube'), perfis: { type: 'array', items: { type: 'string' }, description: 'ids ou nomes dos perfis (listar_perfis_publicacao)' }, tipo: str('formato (ver descrição)'), legenda: str('legenda/texto/descrição'), urls: { type: 'array', items: { type: 'string' }, description: 'Instagram: links públicos das mídias' }, arquivos: { type: 'array', items: { type: 'string' }, description: 'LinkedIn: arquivos locais' }, arquivo: str('YouTube: vídeo local'), titulo: str('título (YouTube; vídeo/documento do LinkedIn)'), primeiroComentario: str('Instagram'), tags: str('YouTube: tags separadas por vírgula'), privacidade: str('YouTube: public|unlisted|private'), shorts: { type: 'boolean' }, visibilidade: str('LinkedIn: PUBLIC|CONNECTIONS'), artigo: { type: 'object', description: 'LinkedIn: { url, titulo, descricao }' }, enquete: { type: 'object', description: 'LinkedIn: { pergunta, opcoes (2-4), duracao: ONE_DAY|THREE_DAYS|SEVEN_DAYS|FOURTEEN_DAYS }' }, agendarPara: str('ISO 8601 com fuso (opcional)') }, ['rede']) },
  { name: 'enviar_notificacao', description: 'Mostra uma notificação no computador agora.', parameters: S({ titulo: str('título'), mensagem: str('mensagem') }, ['titulo', 'mensagem']) },
];

// Módulos com ferramentas próprias (cada um exporta ferramentas: [{ name, description, parameters, executar(args, ctx) }]).
const MODULOS = ['./mesa', './rotinas', './aprendizado', './memoria-org', './decisoes', './equipe', './youtube-canal', './whatsapp', './agenda-acoes'];
function extras() {
  const out = [];
  for (const m of MODULOS) { try { out.push(...(require(m).ferramentas || [])); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') console.error(m, e.message); } }
  return out;
}
function definicoes() { return [...DEFS, ...extras().map(({ name, description, parameters }) => ({ name, description, parameters }))]; }

const AVISO_AUTOMATICO = 'Execução automática (sem o usuário presente): não executo ações externas sozinho. Use propor_para_aprovacao para deixar isso pronto na Mesa de aprovação.';
const PRECISA_CONFIRMAR = new Set(['registrar_checkpoint', 'remover_item_calendario', 'enviar_email', 'publicar']);

async function eventosAgenda({ de, ate }) {
  const google = require('./integrations/google');
  const ms = require('./integrations/microsoft');
  const out = []; const avisos = [];
  if (google.connected()) { try { out.push(...(await google.listEvents({ de, ate }))); } catch (e) { avisos.push(e.message); } }
  if (ms.connected()) { try { out.push(...(await ms.listEvents({ de, ate }))); } catch (e) { avisos.push(e.message); } }
  try { out.push(...require('./agenda-acoes').listarLocal({ de, ate })); } catch (e) { avisos.push(e.message); }
  if (!google.connected() && !ms.connected()) avisos.push('Nenhuma conta de agenda conectada (Google ou Microsoft 365): só a agenda do Agentudo aparece.');
  out.sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)));
  return { eventos: out, avisos };
}

async function executar(nome, a = {}, ctx = {}) {
  if (ctx.automatico && PRECISA_CONFIRMAR.has(nome)) return { erro: AVISO_AUTOMATICO };
  const extra = extras().find((f) => f.name === nome);
  if (extra) { try { return (await extra.executar(a || {}, ctx)) ?? { ok: true }; } catch (e) { return { erro: e.message }; } }
  try {
    switch (nome) {
      case 'buscar_memoria': return { resultados: memory.search(a.consulta, a.limite || 8) };
      case 'ler_nota': return { caminho: a.caminho, texto: memory.readNote(a.caminho) ?? 'Nota não encontrada.' };
      case 'listar_notas': return { notas: memory.listNotes({ pasta: a.pasta, limite: a.limite || 30 }) };
      case 'salvar_nota': return memory.saveNote(a);
      case 'registrar_checkpoint':
        if (!(await confirmador(`Registrar checkpoint na memória?\n\n“${a.titulo}”`))) return { erro: 'Usuário não confirmou.' };
        return memory.saveCheckpoint(a);
      case 'buscar_skills': return { skills: skills.buscar(a.consulta, a.limite || 8) };
      case 'usar_skill': { const s = skills.ler(a.nome); return { nome: s.nome, instrucoes: s.instrucoes, arquivosDeApoio: s.arquivosDeApoio }; }
      case 'ler_arquivo_skill': return skills.lerArquivoDeApoio(a.nome, a.arquivo);
      case 'listar_calendario': return { itens: editorial.list(a) };
      case 'listar_calendarios_editoriais': return { calendarios: editorial.calendarios() };
      case 'adicionar_ao_calendario': return editorial.add(a);
      case 'atualizar_item_calendario': return editorial.update(a.id, a.campos || {});
      case 'remover_item_calendario':
        if (!(await confirmador('Remover este item do calendário editorial?'))) return { erro: 'Usuário não confirmou.' };
        return editorial.remove(a.id);
      case 'listar_eventos_agenda': return eventosAgenda(a);
      case 'criar_evento_agenda': {
        return require('./agenda-acoes').criarEvento(a, { pedir: confirmador, automatico: ctx.automatico, conversaId: ctx.conversaId, agenteId: ctx.agenteId });
      }
      case 'listar_emails': return { emails: await (a.origem === 'outlook' ? require('./integrations/microsoft') : require('./integrations/google')).listEmails(a) };
      case 'enviar_email': {
        if (!(await confirmador(`Enviar e-mail?\n\nPara: ${a.para}\nAssunto: ${a.assunto}\n\n${String(a.corpo).slice(0, 600)}`))) return { erro: 'Usuário não confirmou o envio.' };
        return (a.origem === 'outlook' ? require('./integrations/microsoft') : require('./integrations/google')).sendEmail(a);
      }
      case 'listar_chats_teams': return { chats: await require('./integrations/microsoft').listChats() };
      case 'ver_imagem': {
        const sharp = require('sharp');
        const b64 = (await sharp(a.caminho).rotate().resize(1568, 1568, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer()).toString('base64');
        return { resposta: await require('./llm').completar({ prompt: a.pergunta || 'Descreva esta imagem em detalhes úteis para criação de conteúdo.', imagens: [b64] }) };
      }
      case 'ler_documento': return require('./documentos').ler(a.caminho);
      case 'salvar_documento': return require('./documentos').salvar(a);
      case 'listar_reunioes': {
        const local = require('./integrations/granola').listar(a);
        const gm = require('./integrations/granola-mcp');
        if (gm.conectado()) { try { return { ...local, granolaConta: await gm.reunioesRecentes({ dias: a.dias || 14 }) }; } catch (e) { return { ...local, avisoGranola: e.message }; } }
        return local;
      }
      case 'consultar_granola': {
        const gm = require('./integrations/granola-mcp');
        if (!a.ferramenta) return { ferramentas: (await gm.listarFerramentas()).map((f) => ({ nome: f.name, descricao: f.description, parametros: f.inputSchema?.properties })) };
        return { resultado: (await gm.chamar(a.ferramenta, a.argumentos || {})).slice(0, 60000) };
      }
      case 'ler_reuniao': return require('./integrations/granola').ler(a.id);
      case 'buscar_drive': return { arquivos: await require('./integrations/google').searchDrive(a) };
      case 'desempenho_semana': { const r = await require('./integrations/social').semana(a); const { itens, ...resto } = r; return { ...resto, totalItens: itens.length }; }
      case 'listar_referencias': return { referencias: require('./media').listarReferencias(a.limite || 10).map((r) => ({ ...r, analise: r.analise.slice(0, 3000) })) };
      case 'editar_video': return require('./edicao').editarVideo(a);
      case 'editar_imagem': return require('./edicao').editarImagem(a);
      case 'montar_colagem': return require('./edicao').montarGrade(a);
      case 'aplicar_preset_video': {
        const r = await require('./media').aplicarPresetVideo(a);
        return a.pasta ? { ...r, saida: require('./edicao').moverPara(r.saida, a.pasta) } : r;
      }
      case 'aplicar_preset_imagem': {
        const r = await require('./media').aplicarPresetImagem(a);
        const mv = (f) => require('./edicao').moverPara(f, a.pasta);
        return a.pasta ? { ...r, saida: mv(r.saida), ...(r.saidas ? { saidas: r.saidas.map(mv) } : {}) } : r;
      }
      case 'gerar_voz': return require('./voice').gerarVoz(a);
      case 'transcrever': return require('./media').transcrever({ arquivo: a.arquivo, formato: a.formato || 'text', idioma: a.idioma || 'pt' });
      case 'listar_perfis_publicacao': return { perfis: require('./publicacao').perfis(a.rede).map(({ id, rede, nome, conectado }) => ({ id, rede, nome, conectado })) };
      case 'publicar': return require('./publicacao').publicar(a, { confirmar: confirmador });
      case 'enviar_notificacao': notificador(a.titulo, a.mensagem); return { ok: true };
      default: return { erro: `Ferramenta desconhecida: ${nome}` };
    }
  } catch (e) {
    return { erro: e.message };
  }
}

module.exports = { arquivosGerados, definicoes, executar, setConfirmador, setNotificador, eventosAgenda, confirmar: (msg) => confirmador(msg) };
