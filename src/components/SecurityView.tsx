import React, { useEffect, useState } from 'react';
import { ShieldCheck, ShieldAlert, Play, RefreshCw, CheckCircle2, Terminal, Lock } from 'lucide-react';
import { DefenderStatus } from '../types';
import { fetchDefenderStatus, runDefenderQuickScan, createLogEntry } from '../services/api';

interface SecurityViewProps { defenderStatus: DefenderStatus; }

export const SecurityView: React.FC<SecurityViewProps> = ({ defenderStatus }) => {
  const [status,setStatus]=useState<DefenderStatus>(defenderStatus);
  const [isScanning,setIsScanning]=useState(false);
  const [terminalOutput,setTerminalOutput]=useState('');
  const [error,setError]=useState('');
  const [lastScanResult,setLastScanResult]=useState<string|null>(null);

  const refresh=async()=>{try{setStatus(await fetchDefenderStatus());setError('');}catch(e){setError(String(e));}};
  useEffect(()=>{void refresh();},[]);

  const scan=async()=>{
    setIsScanning(true);setError('');setTerminalOutput('Starting Microsoft Defender Quick Scan on the Windows host...');
    try{
      const r=await runDefenderQuickScan();
      const output=(r.stdout||'')+'\n'+(r.stderr||'')+'\nExit Code: '+(r.exitCode??0);
      setTerminalOutput(output);setLastScanResult((r.exitCode??1)===0?'Completed successfully':'Scan failed');
      await createLogEntry({operation:'Defender_QuickScan',command:'MpCmdRun.exe -Scan -ScanType 1',exitCode:r.exitCode??1,output:r.stdout||'',errorOutput:r.stderr||'',result:(r.exitCode??1)===0?'SUCCESS':'FAILED'});
      await refresh();
    }catch(e){setError(String(e));setTerminalOutput(String(e));}finally{setIsScanning(false);}
  };

  return <div className="p-6 space-y-6 max-w-7xl mx-auto">
    <div><h2 className="text-xl font-bold text-slate-100 flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-emerald-400"/>Microsoft Defender Security & Antivirus Diagnostics</h2><p className="text-xs text-slate-400 mt-1">Live Defender status and real Microsoft Defender Quick Scan results from the Windows host.</p></div>
    {error&&<div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 rounded-xl p-3 text-xs">{error}</div>}
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-2"><span className="text-xs font-semibold text-slate-400">Real-time Protection</span><div className={'text-lg font-bold flex items-center gap-2 '+(status.realTimeProtection?'text-emerald-400':'text-rose-400')}>{status.realTimeProtection?<CheckCircle2 className="w-5 h-5"/>:<ShieldAlert className="w-5 h-5"/>}{status.realTimeProtection?'Enabled':'Disabled'}</div></div>
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-2"><span className="text-xs font-semibold text-slate-400">Antivirus</span><div className="text-sm font-mono font-bold text-slate-100">{status.antivirusEnabled?'Enabled':'Disabled'}</div><p className="text-[11px] text-slate-500">Signature: {status.signatureVersion}</p><p className="text-[11px] text-slate-500">Updated: {status.lastUpdate}</p></div>
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3"><span className="text-xs font-semibold text-slate-400">Quick Scan</span><button onClick={()=>void scan()} disabled={isScanning} className="w-full py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50">{isScanning?<RefreshCw className="w-4 h-4 animate-spin"/>:<Play className="w-4 h-4"/>}{isScanning?'Scanning...':'Run Quick Scan'}</button></div>
    </div>
    {lastScanResult&&<div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 text-xs text-slate-200"><strong>Latest scan:</strong> {lastScanResult}</div>}
    <div className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden"><div className="bg-slate-900 px-4 py-2.5 border-b border-slate-800 flex items-center gap-2 text-xs text-slate-400 font-mono"><Terminal className="w-4 h-4 text-emerald-400"/>Microsoft Defender Command Utility</div><pre className="p-4 text-xs font-mono text-emerald-300 leading-relaxed overflow-x-auto min-h-[160px] max-h-[360px]">{terminalOutput||'// Ready. Run a real Defender Quick Scan.'}</pre></div>
  </div>;
};
