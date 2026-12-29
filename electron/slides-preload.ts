import { contextBridge, ipcRenderer } from 'electron';

// all the slide page may do: ask for the file it is to draw
contextBridge.exposeInMainWorld('slidesFile', () => ipcRenderer.invoke('slides:file'));
