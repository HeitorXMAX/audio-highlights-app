const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktopAPI", {
  saveFile: (options) => ipcRenderer.invoke("save-file", options),
});
