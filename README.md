# GPU Vanity Address Generator

Standalone GPU vanity address generator for multiple coins, built with Electron + React + Vite.

Platform

- Windows only.

Features

- Multi-coin support via oclvanitygen `-C` (coin list discovered from `-C LIST`).
- Device selection from dropdown; passes `-D <platform:device>` (e.g. `0:0`, `1:0`).
- Streams progress: rate, total attempts, probability, and 50% ETA.
- Displays found Address and WIF/Privkey (coin-agnostic parsing).
- Auto-adds the coin’s visible prefix (e.g. `R`, `1`, `0x`) in front of your pattern.
- Compressed key option: checkbox maps to `-F compressed` (default ON). Uncheck to generate an uncompressed key (flag omitted).

Dev

```cmd
pnpm i
pnpm dev
```

Build (Windows)

```cmd
pnpm build
```

Place binaries

- resources/bin/win/oclvanitygen.exe
- resources/bin/win/calc_addrs.cl
- resources/bin/win/base58prefix.txt

Binary source

- The `oclvanitygen.exe` used by this app is built from: https://github.com/cdonnachie/vanitygen-plusplus-ported-for-VS2019

Notes

- In dev, the renderer runs at http://localhost:5173 and Electron loads it when ready.
- In prod, Vite builds to `dist/` and Electron loads `dist/index.html`.
- Asset base is configured for file:// loading (Vite `base: './'`).

Security and offline usage

- Run in Airplane mode/offline while generating keys. The app doesn’t need the Internet; this reduces risk of clipboard snooping or exfiltration.
- Save these safely:
  - Address: public; you can share and fund it.
  - WIF/Privkey: secret; never share. Store offline (paper backup or an encrypted password manager). Consider removing from clipboard after use.
- How to use them:
  - To receive funds: use the Address.
  - To spend or move funds: import the WIF/Privkey into a wallet that supports the selected coin (menu item often called “Import private key” or “WIF”).
  - After importing, many wallets allow you to sweep the key to a new wallet—recommended for hygiene.
