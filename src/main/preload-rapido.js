// Preload da caixinha do atalho global: mesma interface window.agentudo da janela principal.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('agentudo', {
  async call(nome, ...args) {
    const r = await ipcRenderer.invoke('api', nome, ...args);
    if (r && r.__erro) throw new Error(r.__erro);
    return r ? r.__ok : r;
  },
  on(canal, fn) {
    const ok = ['rapido-evento', 'rapido-captura'];
    if (!ok.includes(canal)) return () => {};
    const h = (_e, data) => fn(data);
    ipcRenderer.on(canal, h);
    return () => ipcRenderer.removeListener(canal, h);
  },
  caminhoDoArquivo(file) { try { return webUtils.getPathForFile(file); } catch { return file.path || ''; } },
});
