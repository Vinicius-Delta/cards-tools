import { contextBridge, ipcRenderer, webUtils } from 'electron';

contextBridge.exposeInMainWorld('api', {
  args: () => ipcRenderer.invoke('app:args'),
  loading: (text: string, done: number) => ipcRenderer.invoke('app:loading', text, done),
  ready: () => ipcRenderer.invoke('app:ready'),
  about: () => ipcRenderer.invoke('app:about'),
  present: (show: unknown) => ipcRenderer.invoke('present:start', show),
  presentData: () => ipcRenderer.invoke('present:data'),
  presentExit: () => ipcRenderer.invoke('present:exit'),
  presentSwap: () => ipcRenderer.invoke('present:swap'),
  exportStart: (opts: unknown) => ipcRenderer.invoke('export:start', opts),
  exportFrame: (rgba: Uint8Array) => ipcRenderer.invoke('export:frame', rgba),
  exportRepeat: () => ipcRenderer.invoke('export:repeat'),
  pathForFile: (file: File) => webUtils.getPathForFile(file),
  addMedia: (path: string) => ipcRenderer.invoke('media:add', path),
  openDocument: (bytes: Uint8Array) => ipcRenderer.invoke('import:open', bytes),
  documentPicture: (n: number) => ipcRenderer.invoke('import:picture', n),
  closeDocument: () => ipcRenderer.invoke('import:close'),
  recordPage: (address: string, device: string) => ipcRenderer.invoke('site:record', address, device),
  exportEnd: () => ipcRenderer.invoke('export:end'),
  exportAbort: () => ipcRenderer.invoke('export:abort'),
  revealExport: (target: string) => ipcRenderer.invoke('export:reveal', target),
  savePage: (o: unknown) => ipcRenderer.invoke('html:save', o),
  openProject: (dir: string | null) => ipcRenderer.invoke('project:open', dir),
  lastProject: () => ipcRenderer.invoke('project:last'),
  reloadProject: (dir: string) => ipcRenderer.invoke('project:reload', dir),
  onAgent: (listen: (event: unknown) => void) => {
    const heard = (_e: unknown, event: unknown): void => listen(event);
    ipcRenderer.on('agent:event', heard);
    return () => ipcRenderer.removeListener('agent:event', heard);
  },
  watchAgent: (dir: string | null) => ipcRenderer.invoke('agent:watch', dir),
  ackAgent: (token: string, ok: boolean) => ipcRenderer.invoke('agent:ack', token, ok),
  takeOverAgent: () => ipcRenderer.invoke('agent:take'),
  resumeAgent: () => ipcRenderer.invoke('agent:resume'),
  agentsInfo: () => ipcRenderer.invoke('agents:info'),
  onAgentsInfo: (listen: (info: unknown) => void) => {
    const heard = (_e: unknown, info: unknown): void => listen(info);
    ipcRenderer.on('agent:info', heard);
    return () => ipcRenderer.removeListener('agent:info', heard);
  },
  chooseAgentsFolder: () => ipcRenderer.invoke('agents:choose'),
  useDefaultAgentsFolder: () => ipcRenderer.invoke('agents:default'),
  loadThemes: () => ipcRenderer.invoke('themes:load'),
  saveThemes: (files: unknown) => ipcRenderer.invoke('themes:save', files),
  saveProject: (o: unknown) => ipcRenderer.invoke('project:save', o),
  pickExportPath: (suggested: string) => ipcRenderer.invoke('export:pick', suggested),
  pickPngFolder: (name: string) => ipcRenderer.invoke('png:pick', name),
  writePng: (name: string, png: Uint8Array) => ipcRenderer.invoke('png:write', name, png),
  saveStill: (name: string, png: Uint8Array) => ipcRenderer.invoke('still:save', name, png),
  quit: (code: number, message: string) => ipcRenderer.invoke('app:quit', code, message),
});
