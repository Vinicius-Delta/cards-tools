import { contextBridge, ipcRenderer } from 'electron';

// only the toolbar of the "Record page" window gets this; the web page itself gets nothing
contextBridge.exposeInMainWorld('capture', {
  send: (action: string, value?: string) => ipcRenderer.send('capture:do', action, value),
  on: (fn: (state: unknown) => void) => ipcRenderer.on('capture:state', (_e, state) => fn(state)),
});
