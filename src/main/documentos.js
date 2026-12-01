// Documentos para o agente ler e editar: Word (.docx), PDF (só leitura), Markdown, texto, CSV, JSON e HTML.
// A edição sempre gera um arquivo novo (nunca sobrescreve o original).
const fs = require('fs');
const os = require('os');
const path = require('path');
const store = require('./store');

const TEXTO = /\.(txt|md|markdown|csv|tsv|json|html?|xml|yml|yaml|srt|log)$/i;
const LIMITE = 200000; // caracteres devolvidos ao agente

async function ler(caminho) {
  if (!caminho || !fs.existsSync(caminho)) throw new Error(`Arquivo não encontrado: ${caminho}`);
  const ext = path.extname(caminho).toLowerCase();
  let texto;
  if (ext === '.docx') {
    const mammoth = require('mammoth');
    texto = (await mammoth.convertToMarkdown({ path: caminho })).value;
  } else if (ext === '.pdf') {
    const pdf = require('pdf-parse/lib/pdf-parse.js');
    texto = (await pdf(fs.readFileSync(caminho))).text;
  } else if (TEXTO.test(caminho)) {
    texto = fs.readFileSync(caminho, 'utf8');
  } else {
    throw new Error('Formato não suportado. Use .docx, .pdf, .md, .txt, .csv, .json ou .html.');
  }
  return { caminho, formato: ext.slice(1), caracteres: texto.length, texto: texto.slice(0, LIMITE), cortado: texto.length > LIMITE };
}

function pastaSaida(original) {
  const escolhida = store.getSettings().pastas?.documentos;
  const d = escolhida || (original ? path.dirname(original) : path.join(os.homedir(), 'Documents', 'Agentudo', 'Documentos'));
  fs.mkdirSync(d, { recursive: true });
  return d;
}

function nomeLivre(dir, base, ext) {
  let f = path.join(dir, `${base}.${ext}`);
  for (let i = 2; fs.existsSync(f); i++) f = path.join(dir, `${base} (${i}).${ext}`);
  return f;
}

// Markdown simples -> parágrafos do Word (títulos, listas, negrito e itálico).
function markdownParaDocx(md) {
  const { Paragraph, TextRun, HeadingLevel } = require('docx');
  const runs = (linha) => {
    const partes = [];
    const re = /(\*\*[^*]+\*\*|\*[^*]+\*|_[^_]+_)/g;
    let ultimo = 0; let m;
    while ((m = re.exec(linha))) {
      if (m.index > ultimo) partes.push(new TextRun(linha.slice(ultimo, m.index)));
      const t = m[0];
      partes.push(t.startsWith('**') ? new TextRun({ text: t.slice(2, -2), bold: true }) : new TextRun({ text: t.slice(1, -1), italics: true }));
      ultimo = m.index + t.length;
    }
    if (ultimo < linha.length) partes.push(new TextRun(linha.slice(ultimo)));
    return partes;
  };
  const NIVEIS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4];
  return String(md).replace(/\r/g, '').split('\n').map((l) => {
    const t = l.match(/^(#{1,4})\s+(.*)$/);
    if (t) return new Paragraph({ heading: NIVEIS[t[1].length - 1], children: runs(t[2]) });
    const li = l.match(/^\s*[-*]\s+(.*)$/);
    if (li) return new Paragraph({ bullet: { level: 0 }, children: runs(li[1]) });
    const num = l.match(/^\s*\d+[.)]\s+(.*)$/);
    if (num) return new Paragraph({ children: runs(l.trim()) });
    return new Paragraph({ children: runs(l) });
  });
}

/**
 * Salva uma versão editada. formato: docx | md | txt | html | csv | json (padrão: o do original, ou md).
 */
async function salvar({ conteudo, original = '', nome = '', formato = '' }) {
  if (!conteudo) throw new Error('Nada para salvar.');
  let ext = (formato || (original ? path.extname(original).slice(1) : '') || 'md').toLowerCase();
  if (ext === 'pdf') ext = 'docx'; // PDF não é editável aqui: gera Word
  const base = nome ? nome.replace(/[\\/:*?"<>|]/g, '-').replace(/\.[a-z0-9]+$/i, '') : `${original ? path.basename(original, path.extname(original)) : 'documento'}-editado`;
  const arquivo = nomeLivre(pastaSaida(original), base, ext);
  if (ext === 'docx') {
    const { Document, Packer } = require('docx');
    const doc = new Document({ sections: [{ children: markdownParaDocx(conteudo) }] });
    fs.writeFileSync(arquivo, await Packer.toBuffer(doc));
  } else {
    fs.writeFileSync(arquivo, conteudo, 'utf8');
  }
  return { arquivo, formato: ext };
}

module.exports = { ler, salvar };
