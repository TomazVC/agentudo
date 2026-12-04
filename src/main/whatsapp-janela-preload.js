// Roda antes do WhatsApp Web, na janela escondida do Agentudo. Faz a página se comportar como uma aba
// em segundo plano: você não aparece "online" e nenhuma conversa é marcada como lida por estar na tela.
// Não expõe nada do Agentudo para a página.
try {
  Object.defineProperty(Document.prototype, 'visibilityState', { get: () => 'hidden', configurable: true });
  Object.defineProperty(Document.prototype, 'hidden', { get: () => true, configurable: true });
  Document.prototype.hasFocus = function hasFocus() { return false; };
  window.addEventListener('focus', (e) => e.stopImmediatePropagation(), true);
} catch {}
