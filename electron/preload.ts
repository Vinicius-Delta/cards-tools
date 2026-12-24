import { contextBridge, ipcRenderer, webUtils } from 'electron';

contextBridge.exposeInMainWorld('api', {
  args: () => ipcRenderer.invoke('app:args'),
  exportStart: (opts: unknown) => ipcRenderer.invoke('export:start', opts),
  exportFrame: (rgba: Uint8Array) => ipcRenderer.invoke('export:frame', rgba),
  exportRepeat: () => ipcRenderer.invoke('export:repeat'),
  pathForFile: (file: File) => webUtils.getPathForFile(file),
  addMedia: (path: string) => ipcRenderer.invoke('media:add', path),
  recordPage: (address: string, device: string) => ipcRenderer.invoke('site:record', address, device),
  exportEnd: () => ipcRenderer.invoke('export:end'),
  exportAbort: () => ipcRenderer.invoke('export:abort'),
  revealExport: (target: string) => ipcRenderer.invoke('export:reveal', target),
  savePage: (o: unknown) => ipcRenderer.invoke('html:save', o),
  openProject: (dir: string | null) => ipcRenderer.invoke('project:open', dir),
  lastProject: () => ipcRenderer.invoke('project:last'),
  saveProject: (o: unknown) => ipcRenderer.invoke('project:save', o),
  pickExportPath: (suggested: string) => ipcRenderer.invoke('export:pick', suggested),
  pickPngFolder: (name: string) => ipcRenderer.invoke('png:pick', name),
  writePng: (name: string, png: Uint8Array) => ipcRenderer.invoke('png:write', name, png),
  saveStill: (name: string, png: Uint8Array) => ipcRenderer.invoke('still:save', name, png),
  quit: (code: number, message: string) => ipcRenderer.invoke('app:quit', code, message),
});
