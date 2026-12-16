const fs = require("fs");
const path = require("path");
const { app, BrowserWindow, dialog, ipcMain } = require("electron");

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1080,
    height: 780,
    minWidth: 840,
    minHeight: 620,
    backgroundColor: "#0d0f14",
    autoHideMenuBar: true,
    title: "Audio Highlights — Best Moments",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, "index.html"));
}

ipcMain.handle("save-file", async (_event, { defaultName, content, filters }) => {
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: "Salvar arquivo",
    defaultPath: defaultName,
    filters: filters || [{ name: "Todos os arquivos", extensions: ["*"] }],
  });

  if (canceled || !filePath) {
    return { saved: false };
  }

  fs.writeFileSync(filePath, content, "utf-8");
  return { saved: true, filePath };
});

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
