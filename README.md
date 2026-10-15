# Windows Repair & Diagnostic Tool

A local Windows maintenance UI for system diagnostics, repair commands, logs, and license-status checks.

## Supported Windows versions

- **Windows 10 and Windows 11:** build and run with a current Node.js release that satisfies Vite 8 (Node.js 20.19+).
- **Windows 7 SP1:** run a prebuilt production package only. Build the application on Windows 10/11 first, then copy the `dist` folder and `package.json` to the Windows 7 computer. Install the legacy Node.js 12.22.12 runtime only if you must run it on Windows 7, then run `npm install --production --package-lock=false` and `npm start`.

Windows 7 and Node.js 12 are both out of support. Use the Windows 7 setup only for offline/local legacy maintenance, keep the tool bound to loopback, and prefer Windows 10/11 wherever possible. Do not expose this server to a network.

## Build on Windows 10/11

1. Install a current Node.js version meeting Vite 8's requirement (20.19+).
2. Run `npm install --include=optional`.
3. Run `npm run lint`.
4. Run `npm run build`.
5. Run `npm start` to serve the prebuilt UI at `http://127.0.0.1:3000`.

The production server needs only the runtime dependency listed under `dependencies`; Vite and the frontend build stack are development dependencies. The production server bundle is compiled for Node.js 12.22 syntax so a prebuilt package can run on a Windows 7 legacy runtime. The build itself still needs a modern Node.js runtime.

## Windows desktop EXE

The GitHub Actions workflow builds two Windows x64 executables on every successful main-branch build:
- `Trust Key Windows Repair-1.0.0-Setup.exe`: interactive Windows installer with Start Menu and Desktop shortcuts.
- `Trust Key Windows Repair-1.0.0-Portable.exe`: portable executable that does not require an installer.

Download them from the **Artifacts** section of the successful `Verify and package` workflow run. The desktop package includes its own Chromium/Electron runtime and does not require a separate Node.js installation on the target PC. Windows system repair and activation tasks still require Windows, and actions marked as administrator-only require elevating the app and approving the Windows UAC prompt.

The GitHub Actions workflow publishes two separate desktop builds:
- **Modern build** (`trust-key-windows-repair-exe`): Electron 44, Windows 10/11 x64.
- **Legacy build** (`trust-key-windows-repair-win7-x86-x64`): Electron 22.3.27 / Chromium 108, with one installer that selects x64 or ia32 and separate portable executables for x64 and ia32. Electron 22 is the last Electron major line to run on Windows 7; it is out of security support, so the legacy package is intended only for local/offline maintenance and should not be used for general web browsing.

Download the matching ZIP from the **Artifacts** section of the successful `Verify and package` workflow run. The portable EXE needs no separate Node.js installation. The installer/portable package has not been tested on every physical Windows 7 device; use Windows 7 SP1 and test on a non-critical machine first. Windows repair actions that require administrator rights still prompt for UAC.

The EXEs are not code-signed, so Windows SmartScreen may show an unknown-publisher warning.


Desktop startup diagnostics are written to `startup.log` under the app's Windows user-data folder (usually `%APPDATA%\Trust Key Windows Repair\`, or the Legacy product-name folder for the Windows 7 build). If the UI does not appear, include that log when reporting the problem.

For local development, run `npm install --include=optional` then `npm run desktop`. Build the current Windows 10/11 x64 EXEs with `npm run dist:win`, or build the legacy Windows 7 x86/x64 EXEs on Windows with `npm run dist:win:legacy`.

## Windows and Office activation

The Activation page checks Windows activation using the built-in `slmgr.vbs /xpr` command and requests Windows activation using `slmgr.vbs /ato`. For Office installs that contain `ospp.vbs`, it checks `/dstatusall` and requests activation with `/act`. Activation uses the license already installed; it does not generate product keys or bypass licensing. Run as Administrator for activation attempts.

The OSPP check covers supported perpetual/volume Office installations. Microsoft 365 Apps subscription activation may need to be checked from an Office application using the licensed account. The tool cannot activate a product without a valid license or entitlement.

## Browser requirements for Windows 7

The Windows 7 UI build uses Tailwind CSS 3 and targets Chrome 109-era browser capabilities. Use Chrome 109 or Microsoft Edge 109 or another browser with equivalent support. These are legacy, unsupported browser releases; Chrome 109 was the last Chrome version to support Windows 7, and Edge 109 was the last Edge version to support it. Do not use this legacy setup for general internet browsing or expose the repair UI outside localhost. See [Google's Chrome support timeline](https://support.google.com/chrome/a/answer/7100626?hl=en) and [Microsoft Edge lifecycle](https://learn.microsoft.com/en-us/lifecycle/products/microsoft-edge).

## Windows 7-specific behavior

The backend uses WMI-compatible queries for legacy Windows PowerShell 2.0 environments and reports Windows-only actions as unavailable on non-Windows hosts. DISM online image-repair options and `chkdsk /scan` are rejected on Windows 7 because they are not supported there; use the Windows 7-compatible diagnostic options instead.

Windows 7 support ended on January 14, 2020. Current Microsoft 365 Apps are not supported on Windows 7. See [Windows 7 lifecycle](https://learn.microsoft.com/en-us/lifecycle/products/windows-7), [Vite's Node.js requirement](https://v8.vite.dev/guide/), and [Microsoft's Office activation command reference](https://learn.microsoft.com/en-us/office/volume-license-activation/tools-to-manage-volume-activation-of-office).
