// Ferramentas que o agente pode usar. Ações externas passam por permissão (Configurações) + confirmação na tela.
const store = require('./store');
const memory = require('./memory');
const editorial = require('./editorial');
const skills = require('./skills');

let confirmador = async () => false;
let notificador = () => {};
function setConfirmador(fn) { confirmador = fn; }
function setNotificador(fn) { notificador = fn; }

const S = (props, required = []) => ({ type: 'object', properties: props, required });
const str = (description) => ({ type: 'string', description });
const numero = (description) => ({ type: 'number', description });

const DEFS = [
  { name: 'buscar_memoria', description: 'Busca no segundo cérebro (vault THE-Memory + notas do Agentudo) por relevância. Use antes de responder sobre projetos, reuniões, decisões e histórico.', parameters: S({ consulta: str('termos de busca'), limite: numero('máximo de resultados (padrão 8)') }, ['consulta']) },
  { name: 'ler_nota', description: 'Lê uma nota do vault pelo caminho relativo retornado em buscar_memoria.', parameters: S({ caminho: str('caminho relativo da nota') }, ['caminho']) },
  { name: 'listar_notas', description: 'Lista notas recentes, opcionalmente de uma pasta (ex.: "Agentudo/", "Reunioes/", "Codex/Sessoes/").', parameters: S({ pasta: str('prefixo da pasta'), limite: numero('quantidade') }) },
  { name: 'salvar_nota', description: 'Salva uma nota nova no segundo cérebro (pasta Agentudo do vault). Use para ideias, aprendizados, roteiros, decisões.', parameters: S({ titulo: str('título'), conteudo: str('conteúdo em Markdown'), pasta: str('subpasta: Notas, Ideias, Roteiros, Referencias, Marketing, Reunioes, Diario'), tags: { type: 'array', items: { type: 'string' } } }, ['titulo', 'conteudo']) },
  { name: 'registrar_checkpoint', description: 'Registra um checkpoint de sessão na THE-Memory (Codex/Sessoes) seguindo o PROTOCOLO.md. Pede confirmação ao usuário.', parameters: S({ titulo: str('título'), projeto: str('projeto'), aprendido: { type: 'array', items: { type: 'string' } }, alterado: { type: 'array', items: { type: 'string' } }, decisoes: { type: 'array', items: { type: 'string' } }, hipoteses: { type: 'array', items: { type: 'string' } }, pendencias: { type: 'array', items: { type: 'string' } }, referencias: { type: 'array', items: { type: 'string' } } }, ['titulo']) },
  { name: 'usar_skill', description: 'Carrega as instruções completas de uma skill da lista para seguir na tarefa atual.', parameters: S({ nome: str('nome da skill') }, ['nome']) },
  { name: 'listar_calendario', description: 'Lista itens do calendário editorial. Filtre por calendario (nome ou id) ou calendarios (lista).', parameters: S({ de: str('AAAA-MM-DD'), ate: str('AAAA-MM-DD'), status: str(editorial.STATUS.join('|')), canal: str(editorial.CANAIS.join('|')), calendario: str('nome ou id do calendário (ex.: LinkedIn THE)'), calendarios: { type: 'array', items: { type: 'string' }, description: 'nomes ou ids de calendários' } }) },
  { name: 'adicionar_ao_calendario', description: 'Adiciona item ao calendário editorial. Informe calendario (nome ou id); veja listar_calendarios_editoriais.', parameters: S({ titulo: str('título do conteúdo'), data: str('AAAA-MM-DD'), hora: str('HH:MM'), calendario: str('nome ou id do calendário (ex.: Instagram Dani)'), canal: str(editorial.CANAIS.join('|')), formato: str(editorial.FORMATOS.join('|')), status: str(editorial.STATUS.join('|')), pilar: str('pilar de conteúdo'), responsavel: str('responsável'), notas: str('observações'), roteiro: str('roteiro'), legenda: str('legenda') }, ['titulo', 'data']) },
  { name: 'atualizar_item_calendario', description: 'Atualiza um item do calendário editorial (status, data, roteiro, legenda, calendario…).', parameters: S({ id: str('id do item'), campos: { type: 'object', description: 'campos a alterar; use calendario (nome ou id) para mover de calendário' } }, ['id', 'campos']) },
  { name: 'remover_item_calendario', description: 'Remove item do calendário editorial (pede confirmação).', parameters: S({ id: str('id do item') }, ['id']) },
  { name: 'listar_calendarios_editoriais', description: 'Lista os calendários editoriais (id, nome, cor, canal).', parameters: S({}) },
  { name: 'listar_eventos_agenda', description: 'Lista compromissos da agenda (Google Agenda e Outlook/Teams) num período.', parameters: S({ de: str('data/hora ISO inicial'), ate: str('data/hora ISO final') }) },
  { name: 'criar_evento_agenda', description: 'Cria evento na agenda Google ou Outlook (pede confirmação).', parameters: S({ titulo: str('título'), inicio: str('ISO 8601 com fuso, ex.: 2026-12-03T10:00:00-03:00'), fim: str('ISO 8601'), descricao: str('descrição'), local: str('local'), onde: str('google|outlook'), teams: { type: 'boolean', description: 'criar reunião do Teams (Outlook)' } }, ['titulo', 'inicio']) },
  { name: 'listar_emails', description: 'Lista e-mails recentes do Gmail ou Outlook.', parameters: S({ origem: str('gmail|outlook'), consulta: str('consulta do Gmail, ex.: is:unread newer_than:1d'), max: numero('quantidade') }) },
  { name: 'enviar_email', description: 'Envia e-mail pelo Gmail ou Outlook (pede confirmação).', parameters: S({ origem: str('gmail|outlook'), para: str('destinatários'), assunto: str('assunto'), corpo: str('texto') }, ['para', 'assunto', 'corpo']) },
  { name: 'listar_chats_teams', description: 'Lista conversas recentes do Microsoft Teams.', parameters: S({}) },
  { name: 'ver_imagem', description: 'Olha uma imagem do computador (foto, print, criativo, thumbnail) e responde a pergunta sobre ela. Use para imagens anexadas pelo usuário.', parameters: S({ caminho: str('caminho completo da imagem'), pergunta: str('o que você quer saber ou avaliar na imagem') }, ['caminho']) },
  { name: 'ler_documento', description: 'Lê um documento do computador (Word .docx, PDF, Markdown, texto, CSV, JSON, HTML) e devolve o texto. Use para documentos anexados pelo usuário.', parameters: S({ caminho: str('caminho completo do arquivo') }, ['caminho']) },
  { name: 'salvar_documento', description: 'Salva a versão editada de um documento como arquivo NOVO (nunca sobrescreve o original). Escreva o conteúdo em Markdown; em .docx títulos, listas, negrito e itálico viram formatação do Word. formato: docx, md, txt, html, csv ou json (padrão: o do original). PDF vira .docx.', parameters: S({ conteudo: str('conteúdo completo da nova versão'), original: str('caminho do documento original (opcional)'), nome: str('nome do arquivo novo, sem extensão (opcional)'), formato: str('docx | md | txt | html | csv | json') }, ['conteudo']) },
  { name: 'listar_reunioes', description: 'Lista reuniões: do Granola (conta conectada; ou cache local antigo) e as já organizadas no THE-Memory.', parameters: S({ limite: numero('quantidade'), dias: numero('quantos dias para trás (padrão 14)') }) },
  { name: 'consultar_granola', description: 'Usa o conector oficial do Granola (notas, transcrições, decisões e ações de reuniões). Sem "ferramenta", lista as ferramentas disponíveis com seus parâmetros. Exemplos de ferramentas: list_meetings, get_meetings, search_transcripts, get_meeting_transcript.', parameters: S({ ferramenta: str('nome da ferramenta do Granola'), argumentos: { type: 'object', description: 'argumentos da ferramenta' } }) },
  { name: 'ler_reuniao', description: 'Lê as notas de uma reunião (id do Granola ou caminho .md do vault).', parameters: S({ id: str('id ou caminho') }, ['id']) },
  { name: 'buscar_drive', description: 'Busca arquivos no Google Drive.', parameters: S({ consulta: str('texto') }, ['consulta']) },
  { name: 'desempenho_semana', description: 'Ranking dos vídeos, carrosséis e posts que mais performaram (Instagram, Facebook, LinkedIn, YouTube, Metricool, CSV importado).', parameters: S({ dias: numero('janela em dias (padrão 7)') }) },
  { name: 'listar_referencias', description: 'Lista análises de vídeos de referência já estudadas (playbooks aprendidos).', parameters: S({ limite: numero('quantidade') }) },
  { name: 'aplicar_preset_video', description: 'Edita um vídeo local com um preset: reels-vertical, corte-podcast, legenda-queimada, remover-silencios, tutorial-acelerado, teaser, narracao-com-trilha, whatsapp-leve, gif-loop, youtube-horizontal.', parameters: S({ arquivo: str('caminho do vídeo'), preset: str('id do preset'), opcoes: { type: 'object', description: 'inicio, fim, duracao, velocidade, limiarDb, narracao, trilha' } }, ['arquivo', 'preset']) },
  { name: 'aplicar_preset_imagem', description: 'Edita imagem local: post-feed, story, carrossel-dividir, thumbnail-youtube, marca-dagua, pb-editorial, comprimir-web, linkedin-post.', parameters: S({ arquivo: str('caminho da imagem'), preset: str('id do preset'), opcoes: { type: 'object', description: 'slides, logo' } }, ['arquivo', 'preset']) },
  { name: 'gerar_voz', description: 'Gera narração (voiceover) com a voz aprendida. Estilos: narracao-documental, reels-energetico, calmo-explicativo, institucional, conversa. Pausas: [pausa 1s].', parameters: S({ texto: str('texto a narrar'), estilo: str('estilo') }, ['texto']) },
  { name: 'transcrever', description: 'Transcreve áudio/vídeo local (Whisper).', parameters: S({ arquivo: str('caminho') }, ['arquivo']) },
  { name: 'listar_perfis_publicacao', description: 'Lista os perfis de publicação (Instagram, LinkedIn, YouTube) com id e nome. Use antes de publicar.', parameters: S({ rede: str('instagram|linkedin|youtube (opcional)') }) },
  { name: 'publicar', description: 'Publica ou agenda um post em um ou mais perfis (pede confirmação). instagram: tipo imagem|carrossel|reels|story + urls públicas (JPG/MP4), legenda, primeiroComentario. linkedin: tipo texto|imagem|imagens|video|documento|artigo|enquete + legenda, arquivos locais, titulo, artigo {url,titulo,descricao}, enquete {pergunta,opcoes,duracao}. youtube: arquivo de vídeo local, titulo, legenda (descrição), tags, privacidade, shorts. agendarPara (ISO) agenda; no YouTube vira publicação programada.', parameters: S({ rede: str('instagram|linkedin|youtube'), perfis: { type: 'array', items: { type: 'string' }, description: 'ids ou nomes dos perfis (listar_perfis_publicacao)' }, tipo: str('formato (ver descrição)'), legenda: str('legenda/texto/descrição'), urls: { type: 'array', items: { type: 'string' }, description: 'Instagram: links públicos das mídias' }, arquivos: { type: 'array', items: { type: 'string' }, description: 'LinkedIn: arquivos locais' }, arquivo: str('YouTube: vídeo local'), titulo: str('título (YouTube; vídeo/documento do LinkedIn)'), primeiroComentario: str('Instagram'), tags: str('YouTube: tags separadas por vírgula'), privacidade: str('YouTube: public|unlisted|private'), shorts: { type: 'boolean' }, visibilidade: str('LinkedIn: PUBLIC|CONNECTIONS'), artigo: { type: 'object', description: 'LinkedIn: { url, titulo, descricao }' }, enquete: { type: 'object', description: 'LinkedIn: { pergunta, opcoes (2-4), duracao: ONE_DAY|THREE_DAYS|SEVEN_DAYS|FOURTEEN_DAYS }' }, agendarPara: str('ISO 8601 com fuso (opcional)') }, ['rede']) },
  { name: 'enviar_notificacao', description: 'Mostra uma notificação no computador agora.', parameters: S({ titulo: str('título'), mensagem: str('mensagem') }, ['titulo', 'mensagem']) },
];

function definicoes() { return DEFS; }

async function eventosAgenda({ de, ate }) {
  const google = require('./integrations/google');
  const ms = require('./integrations/microsoft');
  const out = []; const avisos = [];
  if (google.connected()) { try { out.push(...(await google.listEvents({ de, ate }))); } catch (e) { avisos.push(e.message); } }
  if (ms.connected()) { try { out.push(...(await ms.listEvents({ de, ate }))); } catch (e) { avisos.push(e.message); } }
  if (!google.connected() && !ms.connected()) avisos.push('Nenhuma agenda conectada (Google ou Microsoft 365).');
  out.sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)));
  return { eventos: out, avisos };
}

async function executar(nome, a = {}) {
  try {
    switch (nome) {
      case 'buscar_memoria': return { resultados: memory.search(a.consulta, a.limite || 8) };
      case 'ler_nota': return { caminho: a.caminho, texto: memory.readNote(a.caminho) ?? 'Nota não encontrada.' };
      case 'listar_notas': return { notas: memory.listNotes({ pasta: a.pasta, limite: a.limite || 30 }) };
      case 'salvar_nota': return memory.saveNote(a);
      case 'registrar_checkpoint':
        if (!(await confirmador(`Registrar checkpoint na THE-Memory?\n\n“${a.titulo}”`))) return { erro: 'Usuário não confirmou.' };
        return memory.saveCheckpoint(a);
      case 'usar_skill': { const s = skills.ler(a.nome); return { nome: s.nome, instrucoes: s.instrucoes }; }
      case 'listar_calendario': return { itens: editorial.list(a) };
      case 'listar_calendarios_editoriais': return { calendarios: editorial.calendarios() };
      case 'adicionar_ao_calendario': return editorial.add(a);
      case 'atualizar_item_calendario': return editorial.update(a.id, a.campos || {});
      case 'remover_item_calendario':
        if (!(await confirmador('Remover este item do calendário editorial?'))) return { erro: 'Usuário não confirmou.' };
        return editorial.remove(a.id);
      case 'listar_eventos_agenda': return eventosAgenda(a);
      case 'criar_evento_agenda': {
        if (!(await confirmador(`Criar evento na agenda?\n\n${a.titulo}\n${a.inicio}`))) return { erro: 'Usuário não confirmou.' };
        const alvo = a.onde === 'outlook' ? require('./integrations/microsoft') : require('./integrations/google');
        return alvo.createEvent(a);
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
      case 'aplicar_preset_video': return require('./media').aplicarPresetVideo(a);
      case 'aplicar_preset_imagem': return require('./media').aplicarPresetImagem(a);
      case 'gerar_voz': return require('./voice').gerarVoz(a);
      case 'transcrever': return require('./media').transcrever({ arquivo: a.arquivo });
      case 'listar_perfis_publicacao': return { perfis: require('./publicacao').perfis(a.rede).map(({ id, rede, nome, conectado }) => ({ id, rede, nome, conectado })) };
      case 'publicar': return require('./publicacao').publicar(a, { confirmar: confirmador });
      case 'enviar_notificacao': notificador(a.titulo, a.mensagem); return { ok: true };
      default: return { erro: `Ferramenta desconhecida: ${nome}` };
    }
  } catch (e) {
    return { erro: e.message };
  }
}

module.exports = { definicoes, executar, setConfirmador, setNotificador, eventosAgenda };
