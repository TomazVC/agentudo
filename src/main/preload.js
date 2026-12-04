const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('agentudo', {
  async call(nome, ...args) {
    const r = await ipcRenderer.invoke('api', nome, ...args);
    if (r && r.__erro) throw new Error(r.__erro);
    return r ? r.__ok : r;
  },
  on(canal, fn) {
    const ok = ['progresso', 'chat-evento', 'chat-concluido', 'navegar', 'atualizacao', 'mesa', 'rotina', 'whatsapp', 'agenda'];
    if (!ok.includes(canal)) return () => {};
    const h = (_e, data) => fn(data);
    ipcRenderer.on(canal, h);
    return () => ipcRenderer.removeListener(canal, h);
  },
  caminhoDoArquivo(file) { try { return webUtils.getPathForFile(file); } catch { return file.path || ''; } },
});
