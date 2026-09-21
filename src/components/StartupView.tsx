import React, { useEffect, useState } from 'react';
import { Layers, ShieldCheck, RefreshCw } from 'lucide-react';
import { StartupItem } from '../types';
import { fetchStartupItems } from '../services/api';

export const StartupView: React.FC = () => {
  const [items,setItems]=useState<StartupItem[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const load=async()=>{setLoading(true);setError('');try{setItems(await fetchStartupItems());}catch(e){setError(String(e));}finally{setLoading(false);}};
  useEffect(()=>{void load();},[]);
  return <div className="p-6 space-y-6 max-w-7xl mx-auto">
    <div className="flex items-center justify-between gap-4"><div><h2 className="text-xl font-bold text-slate-100 flex items-center gap-2"><Layers className="w-5 h-5 text-cyan-400"/>Startup Programs & Boot Diagnostics</h2><p className="text-xs text-slate-400 mt-1">Live startup entries reported by Windows. This view does not fake enable/disable state.</p></div><button onClick={()=>void load()} className="p-2 rounded-xl bg-slate-900 border border-slate-800"><RefreshCw className="w-4 h-4 text-slate-300"/></button></div>
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex gap-3 text-xs text-slate-300"><ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0"/><div><strong>Read-only diagnostics</strong><p className="text-[11px] text-slate-400 mt-0.5">Windows startup entries can vary by registry, scheduled task, and application installer. The tool reports the live WMI inventory instead of pretending a toggle succeeded.</p></div></div>
    {error&&<div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 rounded-xl p-3 text-xs">{error}</div>}
    <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">{loading?<div className="p-8 text-sm text-slate-400">Loading live startup inventory...</div>:<div className="overflow-x-auto"><table className="w-full text-left text-xs text-slate-300"><thead className="bg-slate-950 text-slate-400"><tr><th className="px-4 py-3">Program</th><th className="px-4 py-3">User</th><th className="px-4 py-3">Location</th><th className="px-4 py-3">Command</th><th className="px-4 py-3">Status</th></tr></thead><tbody className="divide-y divide-slate-800/60">{items.map(item=><tr key={item.id}><td className="px-4 py-3 font-bold text-slate-100">{item.name}</td><td className="px-4 py-3 text-slate-400">{item.publisher}</td><td className="px-4 py-3 text-slate-400">{item.location}</td><td className="px-4 py-3 font-mono text-[10px] text-slate-400 max-w-lg break-all">{item.command}</td><td className="px-4 py-3"><span className="text-emerald-400">{item.status}</span></td></tr>)}</tbody></table></div>}</div>
  </div>;
};
