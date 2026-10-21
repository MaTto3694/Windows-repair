import React, { useEffect, useState } from 'react';
import { Cpu, Play, Square, RotateCcw, Search, RefreshCw } from 'lucide-react';
import { WindowsServiceItem } from '../types';
import { fetchServices, serviceAction } from '../services/api';
import { ConfirmationModal } from './ConfirmationModal';

export const ServicesView: React.FC = () => {
  const [services,setServices]=useState<WindowsServiceItem[]>([]);
  const [searchQuery,setSearchQuery]=useState('');
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [pendingAction,setPendingAction]=useState<{service:WindowsServiceItem;action:'Start'|'Stop'|'Restart'}|null>(null);

  const load=async()=>{setLoading(true);setError('');try{setServices(await fetchServices());}catch(e){setError(String(e));}finally{setLoading(false);}};
  useEffect(()=>{void load();},[]);

  const execute=async()=>{if(!pendingAction)return;const {service,action}=pendingAction;setPendingAction(null);setError('');try{const updated=await serviceAction(service.name,action);setServices(prev=>prev.map(s=>s.id===updated.id?updated:s));}catch(e){setError(String(e));}};
  const filtered=services.filter(s=>s.name.toLowerCase().includes(searchQuery.toLowerCase())||s.displayName.toLowerCase().includes(searchQuery.toLowerCase())||s.description.toLowerCase().includes(searchQuery.toLowerCase()));

  return <div className="p-6 space-y-6 max-w-7xl mx-auto">
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
      <div><h2 className="text-xl font-bold text-slate-100 flex items-center gap-2"><Cpu className="w-5 h-5 text-indigo-400"/>Windows Services Manager & Diagnostic</h2><p className="text-xs text-slate-400 mt-1">Live service state from Windows. Actions are executed on the Windows host and require Administrator privileges.</p></div>
      <div className="flex gap-2 w-full sm:w-auto"><div className="relative w-full sm:w-64"><Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5"/><input value={searchQuery} onChange={e=>setSearchQuery(e.target.value)} placeholder="Search services..." className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-200"/></div><button onClick={()=>void load()} className="p-2 rounded-xl bg-slate-900 border border-slate-800"><RefreshCw className="w-4 h-4 text-slate-300"/></button></div>
    </div>
    {error && <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 rounded-xl p-3 text-xs">{error}</div>}
    <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
      {loading?<div className="p-8 text-sm text-slate-400">Loading live Windows services...</div>:<div className="overflow-x-auto"><table className="w-full text-left text-xs text-slate-300"><thead className="bg-slate-950 text-slate-400 font-semibold"><tr><th className="px-4 py-3">Service</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Startup</th><th className="px-4 py-3">Description</th><th className="px-4 py-3 text-right">Actions</th></tr></thead><tbody className="divide-y divide-slate-800/60">
        {filtered.map(service=><tr key={service.id}><td className="px-4 py-3"><div className="font-bold text-slate-100">{service.displayName}{service.isCritical&&<span className="ml-2 px-1.5 py-0.5 text-[9px] bg-rose-500/10 text-rose-400 border border-rose-500/20 rounded">CRITICAL</span>}</div><div className="font-mono text-[10px] text-slate-500">{service.name}</div></td>
        <td className="px-4 py-3">{service.status==='Running'?<span className="text-emerald-400">● Running</span>:<span className="text-slate-400">● Stopped</span>}</td><td className="px-4 py-3 font-mono text-[10px]">{service.startupType}</td><td className="px-4 py-3 max-w-sm text-slate-400">{service.description||'—'}</td>
        <td className="px-4 py-3 text-right"><div className="flex justify-end gap-1">{service.status==='Stopped'?<button onClick={()=>setPendingAction({service,action:'Start'})} className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-400"><Play className="w-3 h-3 inline mr-1"/>Start</button>:<button disabled={service.isCritical} title={service.isCritical?'Protected Windows service cannot be stopped here':undefined} onClick={()=>setPendingAction({service,action:'Stop'})} className={'px-2.5 py-1.5 rounded-lg bg-rose-500/10 text-rose-400 '+(service.isCritical?'opacity-40 cursor-not-allowed':'')}><Square className="w-3 h-3 inline mr-1"/>Stop</button>}<button disabled={service.isCritical} title={service.isCritical?'Protected Windows service cannot be restarted here':undefined} onClick={()=>setPendingAction({service,action:'Restart'})} className={'p-1.5 rounded-lg bg-slate-800 text-slate-300 '+(service.isCritical?'opacity-40 cursor-not-allowed':'')}><RotateCcw className="w-3.5 h-3.5"/></button></div></td></tr>)}
      </tbody></table></div>}
    </div>
    <ConfirmationModal isOpen={pendingAction!==null} title={pendingAction?.action==='Stop'?'Confirm Stopping Service':'Confirm Service Action'} message={pendingAction?('Run '+pendingAction.action+' on '+pendingAction.service.displayName+'? This changes the live Windows service state.'):''} confirmLabel="Continue" cancelLabel="Cancel" isDangerous={pendingAction?.action==='Stop'} onConfirm={()=>void execute()} onCancel={()=>setPendingAction(null)}/>
  </div>;
};
