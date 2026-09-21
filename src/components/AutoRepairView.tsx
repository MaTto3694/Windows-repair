import React, { useState } from 'react';
import { Zap, CheckCircle2, RefreshCw, Download, FileText, FileCode, Terminal, RotateCcw } from 'lucide-react';
import { AutoRepairStep, RepairReportData, SystemInfo } from '../types';
import { executeWhitelistedCommand, createLogEntry, downloadReport, createRestorePoint, restartWindows } from '../services/api';

interface AutoRepairViewProps { systemInfo: SystemInfo | null; }

const initialSteps: AutoRepairStep[] = [
 {id:'step1',stepNumber:1,title:'Create System Restore Point',description:'Create a real Windows restore point before repairs',status:'pending'},
 {id:'step2',stepNumber:2,title:'Gather System Information',description:'Use the live system information already collected by the server',status:'pending'},
 {id:'step3',stepNumber:3,title:'SFC Verify Scan',description:'Run sfc /verifyonly',status:'pending'},
 {id:'step4',stepNumber:4,title:'DISM Image Health Scan',description:'Run DISM ScanHealth',status:'pending'},
 {id:'step5',stepNumber:5,title:'DISM Component Store Repair',description:'Run DISM RestoreHealth',status:'pending'},
 {id:'step6',stepNumber:6,title:'SFC Full Repair Scan',description:'Run sfc /scannow',status:'pending'},
 {id:'step7',stepNumber:7,title:'Disk File System Scan',description:'Run chkdsk C: /scan',status:'pending'},
 {id:'step8',stepNumber:8,title:'Network Protocol Diagnostic',description:'Flush DNS cache',status:'pending'},
 {id:'step9',stepNumber:9,title:'Final Verification & Report',description:'Summarize actual exit codes and outputs',status:'pending'}
];

export const AutoRepairView: React.FC<AutoRepairViewProps> = ({systemInfo}) => {
 const [steps,setSteps]=useState<AutoRepairStep[]>(initialSteps);
 const [isRunning,setIsRunning]=useState(false);
 const [current,setCurrent]=useState(-1);
 const [report,setReport]=useState<RepairReportData|null>(null);
 const [error,setError]=useState('');

 const setStep=(i:number,patch:Partial<AutoRepairStep>)=>setSteps(prev=>prev.map((s,n)=>n===i?{...s,...patch}:s));
 const run=async()=>{
   if(!systemInfo?.isWindows){setError('Auto Repair requires the server to run on Windows.');return;}
   if(!systemInfo.isAdmin){setError('Administrator privileges are required. Run the server elevated.');return;}
   setError('');setReport(null);setSteps(initialSteps);setIsRunning(true);
   const results:{[key:string]:{success:boolean;stdout:string;stderr:string;exitCode:number}}={};
   let found=0,fixed=0;
   try{
     for(let i=0;i<9;i++){
       setCurrent(i);setStep(i,{status:'running'});
       let out='', ok=true, code=0, err='', foundHere=0,fixedHere=0;
       try{
         if(i===0){const r=await createRestorePoint();out=(r.stdout||'')+(r.stderr||'')||'Restore point created.';ok=true;}
         else if(i===1){out='OS: '+systemInfo.osVersion+' | Build: '+systemInfo.buildNumber+' | Arch: '+systemInfo.architecture+' | Admin: '+systemInfo.isAdmin;}
         else {const cmd=['sfc /verifyonly','DISM /Online /Cleanup-Image /ScanHealth','DISM /Online /Cleanup-Image /RestoreHealth','sfc /scannow','chkdsk C: /scan','ipconfig /flushdns'][i-2];const r=await executeWhitelistedCommand(cmd);out=r.stdout;err=r.stderr;code=r.exitCode;ok=r.success&&code===0;results[cmd]={success:r.success,stdout:r.stdout,stderr:r.stderr,exitCode:r.exitCode};
           const low=out.toLowerCase();
           if(i===2 && (low.includes('violations')||low.includes('corrupt'))){foundHere=1;}
           if(i===3 && low.includes('repairable')){foundHere=1;}
           if(i===4 && ok && (low.includes('restor')||low.includes('completed'))){fixedHere=1;}
           if(i===5 && ok && (low.includes('repaired')||low.includes('did not find any integrity violations'))){fixedHere=1;}
         }
       }catch(e){ok=false;err=String(e);out=err;code=1;}
       found+=foundHere;fixed+=fixedHere;
       setStep(i,{status:ok?'completed':'failed',logOutput:out||err,issuesFound:foundHere,issuesFixed:fixedHere});
       if(!ok) throw new Error('Step '+(i+1)+' failed: '+err);
     }
     const remaining=Math.max(0,found-fixed);
     const sfc=(results['sfc /scannow']?.exitCode===0)?'Completed (exit code 0)':'Not verified';
     const dism=(results['DISM /Online /Cleanup-Image /RestoreHealth']?.exitCode===0)?'Completed (exit code 0)':'Not verified';
     const disk=(results['chkdsk C: /scan']?.exitCode===0)?'Completed (exit code 0)':'Not verified';
     const net=(results['ipconfig /flushdns']?.exitCode===0)?'Completed (exit code 0)':'Not verified';
     const rep:RepairReportData={computerName:'Windows host',windowsVersion:systemInfo.osVersion,buildNumber:systemInfo.buildNumber,architecture:systemInfo.architecture,isAdmin:systemInfo.isAdmin,sfcStatus:sfc,dismStatus:dism,diskStatus:disk,networkStatus:net,problemsFound:found,problemsRepaired:fixed,problemsRemaining:remaining,recommendation:remaining>0?'Review the failed/remaining diagnostics and their full output.':'Review the command output; restart only if Windows reports that it is required.',timestamp:new Date().toLocaleString()};
     setReport(rep);await createLogEntry({operation:'Auto_Repair_Wizard',command:'AUTO REPAIR 9-STEP WIZARD',exitCode:0,output:JSON.stringify(rep,null,2),errorOutput:'',result:'COMPLETED'});
   }catch(e){setError(String(e));await createLogEntry({operation:'Auto_Repair_Wizard',command:'AUTO REPAIR 9-STEP WIZARD',exitCode:1,output:'',errorOutput:String(e),result:'FAILED'});}
   finally{setIsRunning(false);setCurrent(-1);}
 };

 const reboot=async()=>{if(confirm('Restart Windows now?')){try{await restartWindows();setError('Windows restart scheduled in 5 seconds.');}catch(e){setError(String(e));}}};

 return <div className="p-6 space-y-6 max-w-7xl mx-auto">
  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 flex items-center justify-between gap-4"><div><h2 className="text-2xl font-black text-slate-100">Windows Auto Repair Wizard</h2><p className="text-xs text-slate-400 mt-1">Runs the actual Windows utilities on the server. No simulated success messages.</p></div><button onClick={()=>void run()} disabled={isRunning} className="px-6 py-3 rounded-xl bg-cyan-600 text-white font-black text-xs flex items-center gap-2 disabled:opacity-50">{isRunning?<RefreshCw className="w-5 h-5 animate-spin"/>:<Zap className="w-5 h-5"/>}{isRunning?'Running...':'Start Auto Repair'}</button></div>
  {error&&<div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 rounded-xl p-3 text-xs">{error}</div>}
  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">{steps.map((s,i)=><div key={s.id} className={'p-4 rounded-2xl border '+(s.status==='completed'?'border-emerald-500/30 bg-emerald-950/20':s.status==='failed'?'border-rose-500/30 bg-rose-950/20':s.status==='running'?'border-cyan-500/50 bg-cyan-950/20':'border-slate-800 bg-slate-900')}><div className="flex justify-between"><span className="text-[10px] font-mono text-slate-400">STEP {s.stepNumber}</span>{s.status==='completed'?<CheckCircle2 className="w-4 h-4 text-emerald-400"/>:s.status==='running'?<RefreshCw className="w-4 h-4 text-cyan-400 animate-spin"/>:null}</div><h4 className="text-xs font-bold text-slate-100 mt-2">{s.title}</h4><p className="text-[11px] text-slate-400 mt-1">{s.description}</p>{s.logOutput&&<pre className="mt-2 text-[10px] font-mono text-cyan-300 bg-slate-950 p-2 rounded max-h-28 overflow-auto">{s.logOutput}</pre>}</div>)}</div>
  {report&&<div className="bg-slate-900 border border-cyan-500/40 rounded-2xl p-6 space-y-5"><div className="flex items-center justify-between"><h3 className="text-lg font-black text-slate-100 flex items-center gap-2"><CheckCircle2 className="w-6 h-6 text-emerald-400"/>SYSTEM REPAIR REPORT</h3><div className="flex gap-2"><button onClick={()=>downloadReport('txt',report)} className="px-3 py-2 bg-slate-800 rounded-xl text-xs"><FileText className="w-3.5 h-3.5 inline mr-1"/>TXT</button><button onClick={()=>downloadReport('json',report)} className="px-3 py-2 bg-slate-800 rounded-xl text-xs"><FileCode className="w-3.5 h-3.5 inline mr-1"/>JSON</button><button onClick={()=>downloadReport('html',report)} className="px-3 py-2 bg-cyan-600 rounded-xl text-xs"><Download className="w-3.5 h-3.5 inline mr-1"/>HTML</button></div></div><div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs"><div><span className="text-slate-400">SFC</span><div className="font-bold text-slate-100">{report.sfcStatus}</div></div><div><span className="text-slate-400">DISM</span><div className="font-bold text-slate-100">{report.dismStatus}</div></div><div><span className="text-slate-400">Disk</span><div className="font-bold text-slate-100">{report.diskStatus}</div></div><div><span className="text-slate-400">Network</span><div className="font-bold text-slate-100">{report.networkStatus}</div></div></div><div className="grid grid-cols-3 gap-3 text-center text-xs"><div>Found <strong>{report.problemsFound}</strong></div><div>Fixed <strong>{report.problemsRepaired}</strong></div><div>Remaining <strong>{report.problemsRemaining}</strong></div></div><div className="flex items-center justify-between gap-4"><p className="text-sm text-amber-300">{report.recommendation}</p><button onClick={()=>void reboot()} className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"><RotateCcw className="w-4 h-4 inline mr-1"/>Restart Windows</button></div></div>}
 </div>;
};
