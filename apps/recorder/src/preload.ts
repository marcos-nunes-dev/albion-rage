// Exposes the main process API to the window as `window.recorder` (context isolated).

import { contextBridge, ipcRenderer } from 'electron'
import type { AppState, RecorderApi } from './shared/api'

const api: RecorderApi = {
  getState: () => ipcRenderer.invoke('getState'),
  onState: (listener) => {
    const handler = (_e: unknown, state: AppState) => listener(state)
    ipcRenderer.on('state', handler)
    return () => ipcRenderer.removeListener('state', handler)
  },
  saveSettings: (patch) => ipcRenderer.invoke('saveSettings', patch),
  openSession: (request) => ipcRenderer.invoke('openSession', request),
  closeSession: () => ipcRenderer.invoke('closeSession'),
  accept: (id) => ipcRenderer.invoke('accept', id),
  decline: (id) => ipcRenderer.invoke('decline', id),
  captureKey: () => ipcRenderer.invoke('captureKey'),
  copy: (text) => ipcRenderer.invoke('copy', text),
  saveNow: () => ipcRenderer.invoke('saveNow'),
  openFolder: () => ipcRenderer.invoke('openFolder'),
  signIn: () => ipcRenderer.invoke('signIn'),
  signOut: () => ipcRenderer.invoke('signOut'),
  installUpdate: () => ipcRenderer.invoke('installUpdate'),
}

contextBridge.exposeInMainWorld('recorder', api)
