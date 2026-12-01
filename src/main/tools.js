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
  { name: 'listar_calendario', description: 'Lista itens do calendário editorial.', parameters: S({ de: str('AAAA-MM-DD'), ate: str('AAAA-MM-DD'), status: str(editorial.STATUS.join('|')), canal: str(editorial.CANAIS.join('|')) }) },
  { name: 'adicionar_ao_calendario', description: 'Adiciona item ao calendário editorial.', parameters: S({ titulo: str('título do conteúdo'), data: str('AAAA-MM-DD'), hora: str('HH:MM'), canal: str(editorial.CANAIS.join('|')), formato: str(editorial.FORMATOS.join('|')), status: str(editorial.STATUS.join('|')), pilar: str('pilar de conteúdo'), responsavel: str('responsável'), notas: str('observações'), roteiro: str('roteiro'), legenda: str('legenda') }, ['titulo', 'data']) },
  { name: 'atualizar_item_calendario', description: 'Atualiza um item do calendário editorial (status, data, roteiro, legenda…).', parameters: S({ id: str('id do item'), campos: { type: 'object', description: 'campos a alterar' } }, ['id', 'campos']) },
  { name: 'remover_item_calendario', description: 'Remove item do calendário editorial (pede confirmação).', parameters: S({ id: str('id do item') }, ['id']) },
  { name: 'listar_eventos_agenda', description: 'Lista compromissos da agenda (Google Agenda e Outlook/Teams) num período.', parameters: S({ de: str('data/hora ISO inicial'), ate: str('data/hora ISO final') }) },
  { name: 'criar_evento_agenda', description: 'Cria evento na agenda Google ou Outlook (pede confirmação).', parameters: S({ titulo: str('título'), inicio: str('ISO 8601 com fuso, ex.: 2026-12-03T10:00:00-03:00'), fim: str('ISO 8601'), descricao: str('descrição'), local: str('local'), onde: str('google|outlook'), teams: { type: 'boolean', description: 'criar reunião do Teams (Outlook)' } }, ['titulo', 'inicio']) },
  { name: 'listar_emails', description: 'Lista e-mails recentes do Gmail ou Outlook.', parameters: S({ origem: str('gmail|outlook'), consulta: str('consulta do Gmail, ex.: is:unread newer_than:1d'), max: numero('quantidade') }) },
  { name: 'enviar_email', description: 'Envia e-mail pelo Gmail ou Outlook (pede confirmação).', parameters: S({ origem: str('gmail|outlook'), para: str('destinatários'), assunto: str('assunto'), corpo: str('texto') }, ['para', 'assunto', 'corpo']) },
  { name: 'listar_chats_teams', description: 'Lista conversas recentes do Microsoft Teams.', parameters: S({}) },
  { name: 'listar_reunioes', description: 'Lista reuniões do Granola (cache local) e reuniões já organizadas no THE-Memory.', parameters: S({ limite: numero('quantidade') }) },
  { name: 'ler_reuniao', description: 'Lê as notas de uma reunião (id do Granola ou caminho .md do vault).', parameters: S({ id: str('id ou caminho') }, ['id']) },
  { name: 'buscar_drive', description: 'Busca arquivos no Google Drive.', parameters: S({ consulta: str('texto') }, ['consulta']) },
  { name: 'desempenho_semana', description: 'Ranking dos vídeos, carrosséis e posts que mais performaram (Instagram, Facebook, LinkedIn, YouTube, Metricool, CSV importado).', parameters: S({ dias: numero('janela em dias (padrão 7)') }) },
  { name: 'listar_referencias', description: 'Lista análises de vídeos de referência já estudadas (playbooks aprendidos).', parameters: S({ limite: numero('quantidade') }) },
  { name: 'aplicar_preset_video', description: 'Edita um vídeo local com um preset: reels-vertical, corte-podcast, legenda-queimada, remover-silencios, tutorial-acelerado, teaser, narracao-com-trilha, whatsapp-leve, gif-loop, youtube-horizontal.', parameters: S({ arquivo: str('caminho do vídeo'), preset: str('id do preset'), opcoes: { type: 'object', description: 'inicio, fim, duracao, velocidade, limiarDb, narracao, trilha' } }, ['arquivo', 'preset']) },
  { name: 'aplicar_preset_imagem', description: 'Edita imagem local: post-feed, story, carrossel-dividir, thumbnail-youtube, marca-dagua, pb-editorial, comprimir-web, linkedin-post.', parameters: S({ arquivo: str('caminho da imagem'), preset: str('id do preset'), opcoes: { type: 'object', description: 'slides, logo' } }, ['arquivo', 'preset']) },
  { name: 'gerar_voz', description: 'Gera narração (voiceover) com a voz aprendida. Estilos: narracao-documental, reels-energetico, calmo-explicativo, institucional, conversa. Pausas: [pausa 1s].', parameters: S({ texto: str('texto a narrar'), estilo: str('estilo') }, ['texto']) },
  { name: 'transcrever', description: 'Transcreve áudio/vídeo local (Whisper).', parameters: S({ arquivo: str('caminho') }, ['arquivo']) },
  { name: 'publicar', description: 'Publica conteúdo numa rede (pede confirmação). instagram: tipo imagem|reels|carrossel + urls públicas; facebook: arquivo local opcional; linkedin: texto + arquivo de imagem opcional; youtube: arquivo de vídeo.', parameters: S({ rede: str('instagram|facebook|linkedin|youtube'), legenda: str('legenda/texto'), tipo: str('imagem|reels|carrossel'), urls: { type: 'array', items: { type: 'string' } }, arquivo: str('arquivo local'), titulo: str('título (YouTube)') }, ['rede']) },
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
      case 'listar_reunioes': return require('./integrations/granola').listar(a);
      case 'ler_reuniao': return require('./integrations/granola').ler(a.id);
      case 'buscar_drive': return { arquivos: await require('./integrations/google').searchDrive(a) };
      case 'desempenho_semana': { const r = await require('./integrations/social').semana(a); const { itens, ...resto } = r; return { ...resto, totalItens: itens.length }; }
      case 'listar_referencias': return { referencias: require('./media').listarReferencias(a.limite || 10).map((r) => ({ ...r, analise: r.analise.slice(0, 3000) })) };
      case 'aplicar_preset_video': return require('./media').aplicarPresetVideo(a);
      case 'aplicar_preset_imagem': return require('./media').aplicarPresetImagem(a);
      case 'gerar_voz': return require('./voice').gerarVoz(a);
      case 'transcrever': return require('./media').transcrever({ arquivo: a.arquivo });
      case 'publicar': {
        if (!store.getSettings().permissoes.publicarRedes) return { erro: 'Publicação desativada em Configurações > Permissões.' };
        if (!(await confirmador(`Publicar no ${a.rede}?\n\n${String(a.legenda || a.titulo || '').slice(0, 500)}`))) return { erro: 'Usuário não confirmou a publicação.' };
        const social = require('./integrations/social');
        if (a.rede === 'instagram') return social.publicarInstagram(a);
        if (a.rede === 'facebook') return social.publicarFacebook(a);
        if (a.rede === 'linkedin') return social.publicarLinkedin({ texto: a.legenda, arquivo: a.arquivo });
        if (a.rede === 'youtube') return require('./integrations/google').uploadYoutube({ arquivo: a.arquivo, titulo: a.titulo || 'Vídeo', descricao: a.legenda });
        return { erro: 'Rede não suportada.' };
      }
      case 'enviar_notificacao': notificador(a.titulo, a.mensagem); return { ok: true };
      default: return { erro: `Ferramenta desconhecida: ${nome}` };
    }
  } catch (e) {
    return { erro: e.message };
  }
}

module.exports = { definicoes, executar, setConfirmador, setNotificador, eventosAgenda };
