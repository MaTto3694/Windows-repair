const { app, BrowserWindow, dialog, shell } = require("electron");
const http = require("http");
const net = require("net");
const path = require("path");
const fs = require("fs");

let mainWindow = null;
let serverPort = null;
let startupInProgress = false;
let startupLogPath = null;
let focusRequested = false;
let fatalErrorShown = false;
let desktopReady = false;

function log(message) {
  const line = "[" + new Date().toISOString() + "] " + String(message) + "\r\n";
  console.log(line.trimEnd());
  if (startupLogPath) {
    try { fs.appendFileSync(startupLogPath, line, "utf8"); } catch (_) {}
  }
}

function showStartupError(error) {
  const message = error && error.stack ? error.stack : String(error);
  log("FATAL STARTUP ERROR: " + message);
  if (fatalErrorShown) return;
  fatalErrorShown = true;
  dialog.showErrorBox(
    "Trust Key Windows Repair - startup error",
    (error && error.message ? error.message : String(error)) +
      "\r\n\r\nDiagnostic log:\r\n" +
      (startupLogPath || "The log could not be initialized.")
  );
  app.quit();
}

process.on("uncaughtException", (error) => {
  if (!desktopReady) {
    showStartupError(error);
  } else {
    log("RUNTIME UNCAUGHT EXCEPTION: " + (error && error.stack ? error.stack : String(error)));
  }
});
process.on("unhandledRejection", (error) => {
  if (!desktopReady) {
    showStartupError(error);
  } else {
    log("RUNTIME UNHANDLED REJECTION: " + (error && error.stack ? error.stack : String(error)));
  }
});

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    } else {
      // If a second launch happens while the service is still starting,
      // remember to show the window once startup is complete.
      focusRequested = true;
      if (!startupInProgress) startDesktop().catch(showStartupError);
    }
  });

  app.whenReady().then(() => startDesktop()).catch(showStartupError);

  app.on("activate", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    } else if (serverPort) {
      createWindow(serverPort);
    } else if (!startupInProgress) {
      startDesktop().catch(showStartupError);
    }
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}

async function startDesktop() {
  if (startupInProgress) return;
  startupInProgress = true;

  const dataDirectory = app.getPath("userData");
  fs.mkdirSync(dataDirectory, { recursive: true });
  startupLogPath = path.join(dataDirectory, "startup.log");
  log("Application starting.");
  log("Electron=" + process.versions.electron + " Node=" + process.versions.node + " Chrome=" + process.versions.chrome);
  log("OS=" + process.platform + " arch=" + process.arch + " version=" + osRelease());
  log("App path=" + app.getAppPath());

  process.env.NODE_ENV = "production";
  process.env.TRUSTKEY_APP_DIST = path.join(app.getAppPath(), "dist");
  process.env.TRUSTKEY_APP_DATA = dataDirectory;

  const serverBundle = path.join(process.env.TRUSTKEY_APP_DIST, "server.cjs");
  const webBundle = path.join(process.env.TRUSTKEY_APP_DIST, "index.html");
  log("Frontend path=" + webBundle);
  log("Server bundle path=" + serverBundle);
  if (!fs.existsSync(serverBundle) || !fs.existsSync(webBundle)) {
    throw new Error("Production files are missing. Reinstall the application or download the correct package.");
  }

  serverPort = await findAvailablePort();
  process.env.TRUSTKEY_PORT = String(serverPort);
  log("Selected local port " + serverPort + ".");

  // Let the backend release the single-instance lock before a UAC relaunch.
  global.__trustKeyPrepareElevation = () => app.releaseSingleInstanceLock();
  global.__trustKeyRestoreSingleInstanceLock = () => app.requestSingleInstanceLock();

  log("Loading local Express server.");
  require(serverBundle);
  await waitForServer(serverPort);
  desktopReady = true;
  log("Local Express server responded successfully.");

  if (app.commandLine.hasSwitch("trustkey-smoke-test")) {
    log("Smoke-test switch detected; exiting after local service health check.");
    app.exit(0);
    return;
  }

  createWindow(serverPort);
}

function osRelease() {
  try { return require("os").release(); } catch (_) { return "unknown"; }
}

function findAvailablePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", (error) => {
      log("Could not allocate local port: " + (error.stack || error));
      reject(error);
    });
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
    let lastFailure = "No response was received.";
    const maxAttempts = 80;

    const poll = () => {
      const request = http.get({
        hostname: "127.0.0.1",
        port,
        // Test the static app shell, not the WMI-dependent system-info endpoint.
        path: "/",
        headers: { Host: "127.0.0.1:" + port },
      }, (response) => {
        response.resume();
        if (response.statusCode === 200) {
          log("Local service health check returned HTTP 200.");
          return resolve();
        }
        lastFailure = "HTTP " + response.statusCode;
        retry();
      });

      request.setTimeout(2000, () => {
        lastFailure = "HTTP health check timed out.";
        request.destroy(new Error(lastFailure));
      });
      request.on("error", (error) => {
        lastFailure = error.code ? error.code + ": " + error.message : error.message;
        retry();
      });
    };

    const retry = () => {
      attempts += 1;
      if (attempts >= maxAttempts) {
        reject(new Error("The local service did not become ready after " + attempts +
          " attempts. Last error: " + lastFailure + ". See startup.log for details."));
      } else {
        setTimeout(poll, 250);
      }
    };
    poll();
  });
}

function createWindow(port) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
    return;
  }

  const baseUrl = "http://127.0.0.1:" + port;
  log("Creating desktop window for " + baseUrl + ".");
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

  mainWindow.webContents.on("did-finish-load", () => {
    log("Desktop page finished loading.");
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      mainWindow.show();
    }
    if (mainWindow && !mainWindow.isDestroyed() && focusRequested) {
      mainWindow.focus();
      focusRequested = false;
    }
  });

  mainWindow.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    log("Page load failed: code=" + errorCode + " description=" + errorDescription +
      " url=" + validatedURL + " mainFrame=" + isMainFrame);
    if (isMainFrame && !fatalErrorShown) {
      showStartupError(new Error("The app window could not load its local UI (" +
        errorCode + ": " + errorDescription + "). Check startup.log."));
    }
  });

  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    log("Renderer process exited: " + JSON.stringify(details));
  });

  mainWindow.webContents.on("console-message", (_event, level, message, line, sourceId) => {
    if (level >= 2) log("Renderer console error at " + sourceId + ":" + line + " " + message);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) shell.openExternal(url).catch((error) => log("External link error: " + error));
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (url === baseUrl || url.startsWith(baseUrl + "/") || url.startsWith(baseUrl + "?")) return;
    event.preventDefault();
    if (url.startsWith("https://")) shell.openExternal(url).catch((error) => log("External link error: " + error));
  });

  mainWindow.once("ready-to-show", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      log("Window ready-to-show event fired.");
      mainWindow.show();
    }
  });

  mainWindow.on("closed", () => { mainWindow = null; });
  mainWindow.loadURL(baseUrl).catch((error) => showStartupError(error));

  // Avoid a permanently invisible window if ready-to-show is not emitted on an older PC.
  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      log("Window display fallback timer fired.");
      mainWindow.show();
    }
  }, 8000);
}
