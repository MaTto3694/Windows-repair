const { app, BrowserWindow, dialog, shell } = require("electron");
const http = require("http");
const net = require("net");
const path = require("path");
const fs = require("fs");

let mainWindow = null;
let serverPort = null;
let startupInProgress = false;

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => startDesktop()).catch(showStartupError);

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0 && serverPort) {
      createWindow(serverPort);
    }
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}

async function startDesktop() {
  if (startupInProgress) return;
  startupInProgress = true;

  process.env.NODE_ENV = "production";
  process.env.TRUSTKEY_APP_DIST = path.join(app.getAppPath(), "dist");
  process.env.TRUSTKEY_APP_DATA = app.getPath("userData");

  const serverBundle = path.join(process.env.TRUSTKEY_APP_DIST, "server.cjs");
  const webBundle = path.join(process.env.TRUSTKEY_APP_DIST, "index.html");
  if (!fs.existsSync(serverBundle) || !fs.existsSync(webBundle)) {
    throw new Error("The app's production files are missing. Rebuild the Windows package and try again.");
  }

  serverPort = await findAvailablePort();
  process.env.TRUSTKEY_PORT = String(serverPort);

  // Let the backend release the single-instance lock before a UAC relaunch.
  global.__trustKeyPrepareElevation = () => app.releaseSingleInstanceLock();
  global.__trustKeyRestoreSingleInstanceLock = () => app.requestSingleInstanceLock();

  // The Express backend runs locally inside the Electron main process.
  require(serverBundle);
  await waitForServer(serverPort);
  createWindow(serverPort);
}

function findAvailablePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      if (!address || typeof address === "string") {
        probe.close();
        reject(new Error("Could not allocate a local application port."));
        return;
      }
      probe.close((error) => error ? reject(error) : resolve(address.port));
    });
  });
}

function waitForServer(port) {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    const poll = () => {
      const request = http.get({
        hostname: "127.0.0.1",
        port,
        // Probe the static app shell, not /api/system/info: the latter executes
        // WMI/PowerShell diagnostics and may fail on older Windows even when Express is up.
        path: "/",
        headers: { Host: "127.0.0.1:" + port },
      }, (response) => {
        response.resume();
        if (response.statusCode === 200) return resolve();
        retry();
      });
      request.setTimeout(1500, () => request.destroy(new Error("Local server startup timed out.")));
      request.on("error", retry);
    };
    const retry = () => {
      attempts += 1;
      if (attempts >= 80) {
        reject(new Error("The local Windows Repair service did not start. Check whether security software blocked it."));
      } else {
        setTimeout(poll, 250);
      }
    };
    poll();
  });
}

function createWindow(port) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.focus();
    return;
  }

  const baseUrl = "http://127.0.0.1:" + port;
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1000,
    minHeight: 650,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: "#020617",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) shell.openExternal(url).catch(() => {});
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (url === baseUrl || url.startsWith(baseUrl + "/") || url.startsWith(baseUrl + "?")) return;
    event.preventDefault();
    if (url.startsWith("https://")) shell.openExternal(url).catch(() => {});
  });

  mainWindow.once("ready-to-show", () => mainWindow && mainWindow.show());
  mainWindow.on("closed", () => { mainWindow = null; });
  mainWindow.loadURL(baseUrl).catch((error) => showStartupError(error));
}

function showStartupError(error) {
  const message = error && error.message ? error.message : String(error);
  dialog.showErrorBox("Trust Key Windows Repair", message);
  app.quit();
}
