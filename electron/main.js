const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");

let mainWindow;
const jobs = new Map();
let lastDevices = [];
let lastCoins = [];
let nextJobId = 1;

function resolveIconPath() {
  const candidates = [
    path.join(process.resourcesPath || "", "icons", "icon-256x256.png"),
    path.join(__dirname, "..", "resources", "icons", "icon-256x256.png"),
  ];
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {}
  }
  return undefined;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 760,
    icon: resolveIconPath(),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  // Diagnostics for blank screen
  mainWindow.webContents.on("did-fail-load", (_e, code, desc, url) => {
    console.error("did-fail-load", { code, desc, url });
  });
  mainWindow.webContents.on("render-process-gone", (_e, details) => {
    console.error("render-process-gone", details);
  });
  mainWindow.webContents.on("crashed", () => {
    console.error("renderer crashed");
  });
  if (devUrl) {
    mainWindow.loadURL(devUrl).catch(() => {
      // Fallback to built file if dev server unavailable
      const filePath = path.join(__dirname, "..", "dist", "index.html");
      console.warn("Falling back to local file:", filePath);
      mainWindow
        .loadFile(filePath)
        .catch((err) => console.error("loadFile failed", err));
    });
    // Helpful when debugging blank screens in dev
    if (process.env.ELECTRON_OPEN_DEVTOOLS === "1") {
      mainWindow.webContents.once("dom-ready", () => {
        try {
          mainWindow.webContents.openDevTools({ mode: "detach" });
        } catch {}
      });
    }
  } else {
    const indexPath = path.join(__dirname, "..", "dist", "index.html");
    mainWindow
      .loadFile(indexPath)
      .catch((err) => console.error("loadFile failed", err));
  }
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

function wireLineEmitter(stream, cb) {
  let buf = "";
  stream.on("data", (chunk) => {
    buf += chunk.toString();
    const parts = buf.split(/\r?\n|\r/);
    buf = parts.pop() || "";
    // Preserve leading whitespace so callers can distinguish indented lines
    for (const part of parts) {
      if (part.trim()) cb(part);
    }
  });
}

function resolveVanityBin() {
  const override = process.env.OCLVANITYGEN_BIN;
  if (override && fs.existsSync(override)) return override;
  const isWin = process.platform === "win32";
  const name = isWin ? "oclvanitygen.exe" : "oclvanitygen";
  const candidates = [];
  if (process.resourcesPath)
    candidates.push(path.join(process.resourcesPath, "bin", name));
  candidates.push(
    isWin
      ? path.join(__dirname, "..", "resources", "bin", "win", name)
      : path.join(__dirname, "..", "resources", "bin", name)
  );
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {}
  }
  return candidates[0];
}

ipcMain.handle("vanity:listCoins", async () => {
  const bin = resolveVanityBin();
  return new Promise((resolve) => {
    try {
      const child = spawn(bin, ["-C", "LIST"], {
        stdio: ["ignore", "pipe", "pipe"],
        cwd: path.dirname(bin),
      });
      const coins = [];
      const seen = new Set();
      const handleLine = (line) => {
        // Format: CODE : Name : Prefix
        const m = line.match(
          /^\s*([A-Za-z0-9]+)\s*:\s*([^:]+?)\s*:\s*(.+)\s*$/
        );
        if (m) {
          const code = m[1].trim();
          if (seen.has(code)) return;
          seen.add(code);
          const name = m[2].trim();
          const prefix = m[3].trim();
          coins.push({ code, name, prefix });
        }
      };
      wireLineEmitter(child.stdout, handleLine);
      wireLineEmitter(child.stderr, handleLine);
      child.on("close", () => {
        lastCoins = coins;
        resolve(coins);
      });
      child.on("error", () => resolve([]));
    } catch {
      resolve([]);
    }
  });
});

ipcMain.handle("vanity:listDevices", async () => {
  const bin = resolveVanityBin();
  return new Promise((resolve) => {
    try {
      const child = spawn(bin, ["-L"], {
        stdio: ["ignore", "pipe", "pipe"],
        cwd: path.dirname(bin),
      });
      const devices = [];
      let currentPlatform = null;
      const handleLine = (line) => {
        // Try to match devices first (they include a comma after the device name)
        const devM = line.match(/^\s*(\d+):\s+\[[^\]]+\]\s+([^,]+),/);
        if (devM && currentPlatform !== null) {
          const devIdx = parseInt(devM[1], 10);
          const devName = devM[2].trim();
          const devStr = `${currentPlatform}:${devIdx}`;
          devices.push({
            id: devices.length,
            name: `${devName}`,
            devStr,
            platform: currentPlatform,
            device: devIdx,
          });
          return;
        }
        // Platforms don't include a comma
        const platM = line.match(/^(\d+):\s+\[[^\]]+\]\s+(.+)$/);
        if (platM) {
          currentPlatform = parseInt(platM[1], 10);
          return;
        }
      };
      wireLineEmitter(child.stdout, handleLine);
      wireLineEmitter(child.stderr, handleLine);
      child.on("close", () => {
        lastDevices = devices;
        resolve(devices);
      });
      child.on("error", () => resolve([]));
    } catch {
      resolve([]);
    }
  });
});

ipcMain.handle("vanity:start", async (_e, payload) => {
  const jobId = String(nextJobId++);
  const {
    pattern,
    caseSensitive,
    compressed,
    deviceId,
    devStr,
    extraArgs,
    coin,
  } = payload || {};
  if (!pattern) throw new Error("pattern required");

  const coinCode =
    typeof coin === "string" && coin.trim() ? coin.trim() : "AVN";
  const args = ["-C", coinCode, "-1"];
  const useCompressed =
    compressed === undefined || compressed === null
      ? true
      : compressed === true ||
        compressed === "true" ||
        compressed === 1 ||
        compressed === "1";
  if (useCompressed) args.push("-F", "compressed");
  if (typeof devStr === "string" && devStr.trim()) {
    args.push("-D", devStr.trim());
  }
  if (!caseSensitive) args.push("-i");
  if (Array.isArray(extraArgs)) args.push(...extraArgs);
  const user = String(pattern || "");
  // Determine coin-specific visible prefix to prepend if missing (e.g., 0x, 1, R, L, ...)
  let coinPrefix;
  try {
    const c = Array.isArray(lastCoins)
      ? lastCoins.find((x) => x.code === coinCode)
      : undefined;
    coinPrefix = c?.prefix;
  } catch {}
  if (!coinPrefix && coinCode === "AVN") coinPrefix = "R";
  let finalPattern = user;
  if (coinPrefix) {
    const startsWith =
      user.slice(0, coinPrefix.length).toLowerCase() ===
      String(coinPrefix).toLowerCase();
    finalPattern = startsWith ? user : String(coinPrefix) + user;
  }
  args.push(finalPattern);

  const bin = resolveVanityBin();
  const child = spawn(bin, args, {
    stdio: ["ignore", "pipe", "pipe"],
    cwd: path.dirname(bin),
  });
  jobs.set(jobId, { child, startedAt: Date.now() });

  const send = (channel, data) => {
    if (mainWindow && !mainWindow.isDestroyed())
      mainWindow.webContents.send(channel, { jobId, ...data });
  };

  const parseProgress = (line) => {
    const unitM =
      line.match(/\[([\d.,]+)\s*([kMGT])?key\/?s\]/i) ||
      line.match(/([\d.,]+)\s*([kMGT])?keys\/?s/i);
    const totalM = line.match(/\[total\s+([\d,]+)\]/i);
    const probM = line.match(/\[Prob\s+([\d.,]+)%\]/i);
    const halfM = line.match(/\[50%\s+in\s+([\d.,]+)s\]/i);
    if (unitM || totalM || probM || halfM) {
      let rate;
      if (unitM) {
        const val = parseFloat(unitM[1].replace(/,/g, ""));
        const unit = (unitM[2] || "").toUpperCase();
        const mult =
          unit === "G"
            ? 1e9
            : unit === "M"
            ? 1e6
            : unit === "T"
            ? 1e12
            : unit === "K"
            ? 1e3
            : 1;
        rate = Math.round((isFinite(val) ? val : 0) * mult);
      }
      const total = totalM
        ? parseInt(totalM[1].replace(/,/g, ""), 10)
        : undefined;
      const prob = probM ? parseFloat(probM[1].replace(/,/g, "")) : undefined;
      const eta50s = halfM ? parseFloat(halfM[1].replace(/,/g, "")) : undefined;
      send("vanity:progress", { rateKps: rate, total, prob, eta50s });
    }

    const csv = /^[A-Z]{2,},/;
    if (csv.test(line)) {
      const parts = line.split(",");
      if (parts.length >= 4) {
        const address = parts[2].trim();
        const wif = parts[3].trim();
        // Accept generic address format here
        if (address) send("vanity:found", { address, wif });
      }
      return;
    }
    // Single-line address + key
    const foundM = line.match(
      /Address[:\s]+(\S+).*?(?:WIF|Privkey)[:\s]+(\S+)/i
    );
    if (foundM) {
      send("vanity:found", { address: foundM[1], wif: foundM[2] });
      return;
    }
    // Two-line address and key
    if (!parseProgress._partial) parseProgress._partial = {};
    const p = parseProgress._partial;
    const addrM = line.match(/Address[:\s]+(\S+)/i);
    if (addrM) p.address = addrM[1];
    const wifM = line.match(/(?:WIF|Privkey)[:\s]+(\S+)/i);
    if (wifM) p.wif = wifM[1];
    if (p.address && p.wif) {
      send("vanity:found", { address: p.address, wif: p.wif });
      parseProgress._partial = {};
    }
  };

  wireLineEmitter(child.stdout, parseProgress);
  wireLineEmitter(child.stderr, (l) => parseProgress(l));
  child.on("error", (err) =>
    send("vanity:error", { message: String(err?.message || err) })
  );
  child.on("close", (code) => {
    if (code !== 0)
      send("vanity:error", {
        message: `oclvanitygen exited with code ${code}`,
      });
    jobs.delete(jobId);
  });

  return { jobId };
});

ipcMain.handle("vanity:stop", async (_e, { jobId }) => {
  const job = jobs.get(jobId);
  if (job?.child) {
    try {
      job.child.kill("SIGTERM");
    } catch {}
    try {
      job.child.kill("SIGKILL");
    } catch {}
  }
  jobs.delete(jobId);
  return { ok: true };
});
