const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("vanityDesktop", {
  isAvailable: true,
  listCoins: () => ipcRenderer.invoke("vanity:listCoins"),
  listDevices: () => ipcRenderer.invoke("vanity:listDevices"),
  start: (payload) => ipcRenderer.invoke("vanity:start", payload),
  stop: (jobId) => ipcRenderer.invoke("vanity:stop", { jobId }),
  onProgress: (cb) => {
    if (typeof cb === "function")
      ipcRenderer.on("vanity:progress", (_e, data) => cb(data));
  },
  onFound: (cb) => {
    if (typeof cb === "function")
      ipcRenderer.on("vanity:found", (_e, data) => cb(data));
  },
  onError: (cb) => {
    if (typeof cb === "function")
      ipcRenderer.on("vanity:error", (_e, data) => cb(data));
  },
});
