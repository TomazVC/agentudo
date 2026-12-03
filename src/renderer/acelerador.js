// Converte um keydown em atalho do Electron (accelerator) e mostra o atalho de forma legível.
// Funções puras: usadas em Configurações e testadas em scripts/check.js.

const ESPECIAIS = {
  Space: 'Space', Enter: 'Enter', NumpadEnter: 'Enter', Tab: 'Tab', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert',
  Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
  Minus: '-', Equal: '=', Comma: ',', Period: '.', Slash: '/', Backslash: '\\', BracketLeft: '[', BracketRight: ']',
  Semicolon: ';', Quote: "'", Backquote: '`', PrintScreen: 'PrintScreen',
  NumpadAdd: 'numadd', NumpadSubtract: 'numsub', NumpadMultiply: 'nummult', NumpadDivide: 'numdiv', NumpadDecimal: 'numdec',
};
const MODIFICADORES = ['Control', 'Shift', 'Alt', 'Meta', 'OS', 'AltGraph'];

/** Tecla principal (sem modificadores) no formato do Electron, ou null. */
export function teclaPrincipal(code) {
  const c = String(code || '');
  if (/^Key[A-Z]$/.test(c)) return c.slice(3);
  if (/^Digit[0-9]$/.test(c)) return c.slice(5);
  if (/^Numpad[0-9]$/.test(c)) return `num${c.slice(6)}`;
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(c)) return c;
  return ESPECIAIS[c] || null;
}

/**
 * Evento de teclado -> accelerator do Electron (ex.: "CommandOrControl+Shift+Space").
 * Devolve null enquanto só há modificadores ou se a combinação não serve como atalho global
 * (precisa de Ctrl, Alt ou Win/Cmd; teclas F sozinhas também valem).
 */
export function eventoParaAcelerador(e, plataforma = 'win32') {
  if (!e || MODIFICADORES.includes(e.key)) return null;
  const tecla = teclaPrincipal(e.code);
  if (!tecla) return null;
  const mac = plataforma === 'darwin';
  const partes = [];
  if (mac) {
    if (e.metaKey) partes.push('CommandOrControl');
    if (e.ctrlKey) partes.push('Control');
  } else {
    if (e.ctrlKey) partes.push('CommandOrControl');
    if (e.metaKey) partes.push('Super');
  }
  if (e.altKey) partes.push('Alt');
  if (e.shiftKey) partes.push('Shift');
  const forte = partes.some((p) => p !== 'Shift');
  if (!forte && !/^F\d+$/.test(tecla)) return null;
  return [...partes, tecla].join('+');
}

/** Accelerator -> texto para mostrar (ex.: "Ctrl + Shift + Espaço"). */
export function mostrarAcelerador(acc, plataforma = 'win32') {
  const mac = plataforma === 'darwin';
  const NOMES = {
    CommandOrControl: mac ? 'Cmd' : 'Ctrl', CmdOrCtrl: mac ? 'Cmd' : 'Ctrl', Command: 'Cmd', Cmd: 'Cmd', Control: 'Ctrl', Ctrl: 'Ctrl',
    Super: 'Win', Meta: mac ? 'Cmd' : 'Win', Alt: mac ? 'Option' : 'Alt', Option: 'Option', Shift: 'Shift',
    Space: 'Espaço', Enter: 'Enter', Up: 'Seta para cima', Down: 'Seta para baixo', Left: 'Seta para a esquerda', Right: 'Seta para a direita',
  };
  return String(acc || '').split('+').filter(Boolean).map((p) => NOMES[p] || p).join(' + ');
}
