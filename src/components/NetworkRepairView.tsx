import React, { useState } from 'react';
import { 
  Wifi, 
  Terminal, 
  Play, 
  RefreshCw, 
  Globe, 
  CheckCircle2, 
  AlertCircle,
  RotateCcw,
  ShieldAlert
} from 'lucide-react';
import { executeWhitelistedCommand, createLogEntry } from '../services/api';
import { ConfirmationModal } from './ConfirmationModal';

export const NetworkRepairView: React.FC = () => {
  const [isRunning, setIsRunning] = useState(false);
  const [activeCommand, setActiveCommand] = useState<string | null>(null);
  const [terminalOutput, setTerminalOutput] = useState('');
  const [confirmationCommand, setConfirmationCommand] = useState<string | null>(null);

  const [netStatus, setNetStatus] = useState({
    ipAddress: '192.168.1.105',
    gateway: '192.168.1.1',
    dnsServer: '8.8.8.8 / 1.1.1.1',
    internet: 'Connected (1000 Mbps Full Duplex)'
  });

  const executeNetworkCmd = async (cmd: string) => {
    setIsRunning(true);
    setActiveCommand(cmd);
    setTerminalOutput(`Executing ${cmd}...\n`);

    const result = await executeWhitelistedCommand(cmd);
    setIsRunning(false);
    setActiveCommand(null);

    setTerminalOutput(result.stdout || result.stderr);

    // Update status if renewal or reset occurred
    if (cmd.includes('flushdns')) {
      setNetStatus((prev) => ({ ...prev, dnsServer: '8.8.8.8 (Flushed Cache)' }));
    } else if (cmd.includes('release')) {
      setNetStatus((prev) => ({ ...prev, ipAddress: '0.0.0.0 (Released)', internet: 'Disconnected' }));
    } else if (cmd.includes('renew')) {
      setNetStatus((prev) => ({ ...prev, ipAddress: '192.168.1.105 (DHCP Renewed)', internet: 'Connected (1000 Mbps)' }));
    } else if (cmd.includes('winsock') || cmd.includes('int ip')) {
      setNetStatus((prev) => ({ ...prev, internet: 'Connected (Stack Reset Required Reboot)' }));
    }

    await createLogEntry({
      operation: 'Network_Repair',
      command: cmd,
      exitCode: result.exitCode,
      output: result.stdout,
      errorOutput: result.stderr,
      result: result.exitCode === 0 ? 'SUCCESS' : 'FAILED'
    });
  };

  const handleSensitiveCommandRequest = (cmd: string) => {
    // Show modal before running netsh winsock reset or netsh int ip reset
    setConfirmationCommand(cmd);
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
          <Wifi className="w-5 h-5 text-cyan-400" />
          Network Protocol Stack Diagnostics & Reset
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Flush DNS resolver caches, renew DHCP IP leases, reset Winsock Catalog, and rebuild TCP/IP protocol sockets using official Windows <code className="text-cyan-400 font-mono">netsh</code> and <code className="text-cyan-400 font-mono">ipconfig</code> utilities.
        </p>
      </div>

      {/* Network Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <span className="text-[11px] text-slate-400 font-medium">IPv4 Address</span>
          <div className="text-sm font-bold text-slate-100 mt-1 font-mono">{netStatus.ipAddress}</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <span className="text-[11px] text-slate-400 font-medium">Default Gateway</span>
          <div className="text-sm font-bold text-slate-100 mt-1 font-mono">{netStatus.gateway}</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <span className="text-[11px] text-slate-400 font-medium">DNS Servers</span>
          <div className="text-sm font-bold text-slate-100 mt-1 font-mono">{netStatus.dnsServer}</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <span className="text-[11px] text-slate-400 font-medium">Internet Connectivity</span>
          <div className="text-sm font-bold text-emerald-400 mt-1 flex items-center gap-1.5">
            <Globe className="w-4 h-4" />
            <span>{netStatus.internet}</span>
          </div>
        </div>
      </div>

      {/* Network Actions Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Flush DNS */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-cyan-400" />
            ipconfig /flushdns
          </h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Clears outdated and corrupted DNS resolver entries to resolve website loading issues.
          </p>
          <button
            onClick={() => executeNetworkCmd('ipconfig /flushdns')}
            disabled={isRunning}
            className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 font-semibold text-xs flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            {activeCommand === 'ipconfig /flushdns' ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 text-cyan-400" />}
            <span>Flush DNS Cache</span>
          </button>
        </div>

        {/* DHCP Release & Renew */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-blue-400" />
            IP Release & Renew
          </h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Rebinds local IP address with the router via <code className="text-blue-400 bg-slate-950 px-1 py-0.5 rounded">ipconfig /release</code> and <code className="text-blue-400 bg-slate-950 px-1 py-0.5 rounded">/renew</code>.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => executeNetworkCmd('ipconfig /release')}
              disabled={isRunning}
              className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs border border-slate-700 disabled:opacity-50"
            >
              Release IP
            </button>
            <button
              onClick={() => executeNetworkCmd('ipconfig /renew')}
              disabled={isRunning}
              className="py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs shadow-md shadow-blue-600/20 disabled:opacity-50"
            >
              Renew IP
            </button>
          </div>
        </div>

        {/* Winsock & TCP/IP Reset */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400" />
            Winsock & TCP/IP Stack Reset
          </h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Resets corrupt socket catalogs via <code className="text-amber-400 bg-slate-950 px-1 py-0.5 rounded">netsh winsock reset</code> and rebuilds TCP/IP stack.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => handleSensitiveCommandRequest('netsh winsock reset')}
              disabled={isRunning}
              className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold text-xs border border-slate-700 disabled:opacity-50"
            >
              Reset Winsock
            </button>
            <button
              onClick={() => handleSensitiveCommandRequest('netsh int ip reset')}
              disabled={isRunning}
              className="py-2 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-slate-950 font-bold text-xs shadow-md shadow-amber-600/20 disabled:opacity-50"
            >
              Reset TCP/IP
            </button>
          </div>
        </div>
      </div>

      {/* Terminal Command Output */}
      <div className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="bg-slate-900 px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400 font-mono">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-cyan-400" />
            <span>Administrator: Network Diagnostic Console Output</span>
          </div>
          <span>Winsock Catalog Status</span>
        </div>
        <pre className="p-4 text-xs font-mono text-cyan-300 leading-relaxed overflow-x-auto min-h-[160px] max-h-[320px]">
          {terminalOutput || '// Ready to perform network diagnostics...\n// Select an operation above.'}
        </pre>
      </div>

      {/* Confirmation Modal for Reset */}
      <ConfirmationModal
        isOpen={confirmationCommand !== null}
        title="Confirm Network Socket Reset"
        message={`Are you sure you want to execute "${confirmationCommand}"? This operation will reset socket binding entries. A system reboot will be required afterwards.`}
        confirmLabel="Execute Socket Reset"
        cancelLabel="Cancel"
        onConfirm={() => {
          if (confirmationCommand) {
            const cmd = confirmationCommand;
            setConfirmationCommand(null);
            executeNetworkCmd(cmd);
          }
        }}
        onCancel={() => setConfirmationCommand(null)}
      />
    </div>
  );
};
