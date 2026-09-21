import { WindowsServiceItem, StartupItem, WhitelistedCommand } from '../types';

export const INITIAL_SERVICES: WindowsServiceItem[] = [
  {
    id: 'wuauserv',
    name: 'wuauserv',
    displayName: 'Windows Update',
    status: 'Running',
    startupType: 'Automatic',
    description: 'Enables the detection, download, and installation of updates for Windows and other programs.',
    isCritical: true,
  },
  {
    id: 'bits',
    name: 'BITS',
    displayName: 'Background Intelligent Transfer Service',
    status: 'Running',
    startupType: 'Automatic',
    description: 'Transfers files in the background using idle network bandwidth.',
    isCritical: true,
  },
  {
    id: 'windefend',
    name: 'WinDefend',
    displayName: 'Microsoft Defender Antivirus Service',
    status: 'Running',
    startupType: 'Automatic',
    description: 'Helps protect users against malware and other unwanted software.',
    isCritical: true,
  },
  {
    id: 'rpcss',
    name: 'RpcSs',
    displayName: 'Remote Procedure Call (RPC)',
    status: 'Running',
    startupType: 'Automatic',
    description: 'The RPCSS service is the Service Control Manager for OLE and DCOM servers.',
    isCritical: true,
  },
  {
    id: 'msiserver',
    name: 'msiserver',
    displayName: 'Windows Installer',
    status: 'Stopped',
    startupType: 'Manual',
    description: 'Adds, modifies, and removes applications provided as a Windows Installer (*.msi) package.',
    isCritical: false,
  },
  {
    id: 'dhcp',
    name: 'Dhcp',
    displayName: 'DHCP Client',
    status: 'Running',
    startupType: 'Automatic',
    description: 'Registers and updates IP addresses and DNS records for this computer.',
    isCritical: true,
  },
  {
    id: 'dnscache',
    name: 'Dnscache',
    displayName: 'DNS Client',
    status: 'Running',
    startupType: 'Automatic',
    description: 'Resolves and caches Domain Name System (DNS) names for this computer.',
    isCritical: true,
  },
  {
    id: 'cryptsvc',
    name: 'CryptSvc',
    displayName: 'Cryptographic Services',
    status: 'Running',
    startupType: 'Automatic',
    description: 'Provides key management, catalog database, and root certificate services.',
    isCritical: true,
  },
  {
    id: 'spooler',
    name: 'Spooler',
    displayName: 'Print Spooler',
    status: 'Running',
    startupType: 'Automatic',
    description: 'Spools print jobs and handles interaction with the printer.',
    isCritical: false,
  },
  {
    id: 'eventlog',
    name: 'EventLog',
    displayName: 'Windows Event Log',
    status: 'Running',
    startupType: 'Automatic',
    description: 'Manages events and event logs. It supports logging events, querying events, and subscription.',
    isCritical: true,
  }
];

export const INITIAL_STARTUP_ITEMS: StartupItem[] = [
  {
    id: 'onedrive',
    name: 'Microsoft OneDrive',
    publisher: 'Microsoft Corporation',
    command: '"C:\\Program Files\\Microsoft OneDrive\\OneDrive.exe" /background',
    location: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
    status: 'Enabled',
    impact: 'High',
  },
  {
    id: 'securityhealth',
    name: 'Windows Security Notification',
    publisher: 'Microsoft Corporation',
    command: '%windir%\\system32\\SecurityHealthSystray.exe',
    location: 'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
    status: 'Enabled',
    impact: 'Low',
  },
  {
    id: 'realtek',
    name: 'Realtek HD Audio Universal Service',
    publisher: 'Realtek Semiconductor',
    command: '"C:\\Program Files\\Realtek\\Audio\\HDA\\RtkAudioService.exe"',
    location: 'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
    status: 'Enabled',
    impact: 'Medium',
  },
  {
    id: 'msteams',
    name: 'Microsoft Teams',
    publisher: 'Microsoft Corporation',
    command: '"C:\\Users\\User\\AppData\\Local\\Microsoft\\Teams\\Update.exe" --processStart "Teams.exe"',
    location: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
    status: 'Disabled',
    impact: 'High',
  },
  {
    id: 'discord',
    name: 'Discord',
    publisher: 'Discord Inc.',
    command: '"C:\\Users\\User\\AppData\\Local\\Discord\\Update.exe" --processStart "Discord.exe"',
    location: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
    status: 'Disabled',
    impact: 'High',
  }
];

export const WHITELISTED_COMMANDS: WhitelistedCommand[] = [
  {
    id: 'sfc-verify',
    command: 'sfc /verifyonly',
    description: 'Verify integrity of system files without repairing.',
    category: 'System',
    requiresAdmin: true,
  },
  {
    id: 'sfc-scannow',
    command: 'sfc /scannow',
    description: 'Scan and automatically repair corrupt Windows system files.',
    category: 'System',
    requiresAdmin: true,
  },
  {
    id: 'dism-checkhealth',
    command: 'DISM /Online /Cleanup-Image /CheckHealth',
    description: 'Detect quickly if corrupt flags exist in Windows image.',
    category: 'DISM',
    requiresAdmin: true,
  },
  {
    id: 'dism-scanhealth',
    command: 'DISM /Online /Cleanup-Image /ScanHealth',
    description: 'Scan Component Store deeply for image corruption.',
    category: 'DISM',
    requiresAdmin: true,
  },
  {
    id: 'dism-restorehealth',
    command: 'DISM /Online /Cleanup-Image /RestoreHealth',
    description: 'Repair corrupted component store using Windows Update / Source.',
    category: 'DISM',
    requiresAdmin: true,
  },
  {
    id: 'dism-analyze',
    command: 'DISM /Online /Cleanup-Image /AnalyzeComponentStore',
    description: 'Analyze component store WinSxS size and cleanup status.',
    category: 'DISM',
    requiresAdmin: true,
  },
  {
    id: 'dism-cleanup',
    command: 'DISM /Online /Cleanup-Image /StartComponentCleanup',
    description: 'Clean up superseded components in WinSxS store.',
    category: 'DISM',
    requiresAdmin: true,
  },
  {
    id: 'chkdsk-scan',
    command: 'chkdsk C: /scan',
    description: 'Run online non-destructive disk check on drive C:.',
    category: 'Disk',
    requiresAdmin: true,
  },
  {
    id: 'chkdsk-f',
    command: 'chkdsk C: /f',
    description: 'Fix file system errors (schedules restart check if locked).',
    category: 'Disk',
    requiresAdmin: true,
  },
  {
    id: 'flushdns',
    command: 'ipconfig /flushdns',
    description: 'Flush and reset the contents of the DNS client resolver cache.',
    category: 'Network',
    requiresAdmin: false,
  },
  {
    id: 'release-ip',
    command: 'ipconfig /release',
    description: 'Release current DHCP IP address configuration.',
    category: 'Network',
    requiresAdmin: false,
  },
  {
    id: 'renew-ip',
    command: 'ipconfig /renew',
    description: 'Renew DHCP IP address configuration.',
    category: 'Network',
    requiresAdmin: false,
  },
  {
    id: 'winsock-reset',
    command: 'netsh winsock reset',
    description: 'Reset Winsock catalog back to clean state.',
    category: 'Network',
    requiresAdmin: true,
  },
  {
    id: 'ip-reset',
    command: 'netsh int ip reset',
    description: 'Reset TCP/IP stack configuration.',
    category: 'Network',
    requiresAdmin: true,
  },
  {
    id: 'systeminfo',
    command: 'systeminfo',
    description: 'Display detailed configuration information about the PC and OS.',
    category: 'Diagnostics',
    requiresAdmin: false,
  },
  {
    id: 'ping-dns',
    command: 'ping 8.8.8.8',
    description: 'Ping Google Public DNS to verify WAN connectivity.',
    category: 'Network',
    requiresAdmin: false,
  }
];

export const STANDALONE_PROJECT_FILES = {
  'build.bat': `@echo off
title Building Windows Repair & Diagnostic Tool Standalone EXE
color 0A
echo ================================================================
echo    WINDOWS REPAIR & DIAGNOSTIC TOOL - STANDALONE BUILD SCRIPT
echo ================================================================
echo.

:: Check Python installation
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Python is not installed or not in PATH!
    echo Please install Python 3.10+ from python.org
    pause
    exit /b 1
)

echo [1/4] Checking dependencies...
pip install -r requirements.txt --quiet
if %errorlevel% neq 0 (
    echo [ERROR] Failed to install requirements!
    pause
    exit /b 1
)

echo [2/4] Cleaning previous build artifacts...
if exist dist rmdir /s /q dist
if exist build rmdir /s /q build

echo [3/4] Compiling WindowsRepairTool.exe with PyInstaller...
pyinstaller --clean ^
    --onefile ^
    --windowed ^
    --uac-admin ^
    --name "WindowsRepairTool" ^
    --icon "app/ui/assets/icon.ico" ^
    --add-data "app;app" ^
    main.py

if %errorlevel% neq 0 (
    echo [ERROR] PyInstaller compilation failed!
    pause
    exit /b 1
)

echo.
echo ================================================================
echo [SUCCESS] Build completed! Executable generated at:
echo           dist\\WindowsRepairTool.exe
echo ================================================================
echo.
pause
`,
  'requirements.txt': `PyQt6>=6.6.0
pywin32>=306
psutil>=5.9.8
requests>=2.31.0
colorama>=0.4.6
pyinstaller>=6.5.0
pytest>=8.0.0
`,
  'README.md': `# Windows Repair & Diagnostic Tool

A professional, safe, and modern Windows system diagnostic and repair application with administrative elevation, safe command execution, whitelisting, DISM/SFC engine, CHKDSK scheduler, Windows Update repair, services manager, and comprehensive logging.

## Features
- **Dashboard**: Real-time OS version, build, RAM, CPU, Admin privileges status, and health indicators.
- **System Scan**: Quick SFC verify & full \`sfc /scannow\` repair with live output parsing.
- **DISM Repair**: CheckHealth, ScanHealth, RestoreHealth, Component Store cleanup, and ISO/WIM repair source picker.
- **Disk Check**: Non-destructive \`chkdsk /scan\` and safe reboot scheduling for \`chkdsk /f\`.
- **Windows Update Repair**: Automated reset of update services & caches with event logging.
- **Network Repair**: Flush DNS, release/renew IP, Winsock reset, TCP/IP reset.
- **Auto Repair Wizard**: 🚀 9-step automated system recovery process producing detailed reports.
- **Command Console**: Whitelisted command execution with privilege verification and cancellation.
- **Security & Safety**: Enforces Administrator checks via UAC, strictly non-destructive (never deletes user files).

## Build Instructions (Windows EXE)
1. Double-click \`build.bat\`
2. Output binary will be produced in \`dist/WindowsRepairTool.exe\`

## Running Tests
\`\`\`bash
pytest tests/
\`\`\`
`,
  'main.py': `import sys
import ctypes
import os
from PyQt6.QtWidgets import QApplication, QMessageBox
from app.ui.main_window import MainWindow
from app.core.admin_check import is_admin, run_as_admin

def main():
    app = QApplication(sys.argv)
    app.setApplicationName("Windows Repair & Diagnostic Tool")
    
    # Verify Admin Rights
    if not is_admin():
        reply = QMessageBox.warning(
            None,
            "Administrator Rights Required",
            "Windows Repair & Diagnostic Tool requires Administrator privileges to perform system repairs.\\n\\nDo you want to restart as Administrator?",
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No
        )
        if reply == QMessageBox.StandardButton.Yes:
            run_as_admin()
        sys.exit(0)
        
    window = MainWindow()
    window.show()
    sys.exit(app.exec())

if __name__ == "__main__":
    main()
`,
  'app/core/command_runner.py': `import subprocess
import os
import time

WHITELIST = [
    "sfc /verifyonly",
    "sfc /scannow",
    "dism /online /cleanup-image /checkhealth",
    "dism /online /cleanup-image /scanhealth",
    "dism /online /cleanup-image /restorehealth",
    "chkdsk c: /scan",
    "chkdsk c: /f",
    "ipconfig /flushdns",
    "netsh winsock reset",
    "netsh int ip reset"
]

def execute_command_safely(command: str, timeout: int = 300) -> tuple[int, str, str]:
    cmd_clean = command.strip().lower()
    if not any(cmd_clean.startswith(allowed) for allowed in WHITELIST):
        raise ValueError(f"Security Alert: Command '{command}' is not in the whitelist.")
        
    try:
        process = subprocess.run(
            command,
            shell=True,
            capture_output=True,
            text=True,
            timeout=timeout
        )
        return process.returncode, process.stdout, process.stderr
    except subprocess.TimeoutExpired:
        return -1, "", "Command timed out."
    except Exception as e:
        return -1, "", str(e)
`,
  'tests/test_repair_tool.py': `import pytest
from app.core.command_runner import WHITELIST, execute_command_safely

def test_command_whitelist_validation():
    unauthorized_cmd = "rmdir /s /q C:\\\\Windows"
    with pytest.raises(ValueError):
        execute_command_safely(unauthorized_cmd)

def test_valid_whitelist_items():
    assert "sfc /scannow" in WHITELIST
    assert "chkdsk c: /scan" in WHITELIST
    assert "ipconfig /flushdns" in WHITELIST
`
};
