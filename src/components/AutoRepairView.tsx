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
   const commands=[
     'sfc /verifyonly',
     'DISM /Online /Cleanup-Image /ScanHealth',
     'DISM /Online /Cleanup-Image /RestoreHealth',
     'sfc /scannow',
     'chkdsk C: /scan',
     'ipconfig /flushdns'
   ];
   const results:{[key:string]:{success:boolean;stdout:string;stderr:string;exitCode:number}}={};
   let diagnosticsIndicateIssues=false;
   let restorePointCreated=false;
   try{
     // Steps 1-8 perform prerequisite checks and six real commands. Step 9 is report-only.
     for(let i=0;i<initialSteps.length-1;i++){
       setCurrent(i);setStep(i,{status:'running',logOutput:undefined});
       let out='',ok=true,code=0,err='';
       try{
         if(i===0){
           const r=await createRestorePoint();
           restorePointCreated=r.success===true;
           code=restorePointCreated?0:(typeof r.exitCode==='number'?r.exitCode:1);
           out=[r.message,r.stdout,r.stderr].filter((v)=>typeof v==='string'&&v.trim()).join('\n')||(restorePointCreated?'Restore point created.':'Restore point creation was not confirmed.');
           ok=restorePointCreated;
           if(!ok)err=r.error||'Windows did not confirm that a restore point was created.';
         }else if(i===1){
           out='OS: '+systemInfo.osVersion+' | Build: '+systemInfo.buildNumber+' | Arch: '+systemInfo.architecture+' | Admin: '+systemInfo.isAdmin;
         }else{
           const cmd=commands[i-2];
           const r=await executeWhitelistedCommand(cmd);
           out=r.stdout;err=r.stderr;code=r.exitCode;ok=r.success&&code===0;
           results[cmd]={success:ok,stdout:r.stdout,stderr:r.stderr,exitCode:code};
           const low=(out+'\n'+err).toLowerCase();
           const explicitlyClean=/no component store corruption detected|no corruption (?:was )?detected|did not find any integrity violations|no integrity violations found|windows resource protection did not find any integrity violations/.test(low);
           if(!explicitlyClean&&/corrupt|repairable|integrity violation/.test(low))diagnosticsIndicateIssues=true;
           if(!ok&&!err)err=r.error||('Command failed with exit code '+code+'.');
         }
       }catch(e){ok=false;err=String(e);out=err;code=1;}
       setStep(i,{status:ok?'completed':'failed',logOutput:out||err||('Exit code: '+code)});
       // Do not run repairs without a confirmed restore point.
       if(i===0&&!ok){
         for(let pending=1;pending<initialSteps.length-1;pending++)setStep(pending,{status:'skipped',logOutput:'Skipped because restore point creation was not confirmed.'});
         break;
       }
     }

     setCurrent(initialSteps.length-1);
     setStep(initialSteps.length-1,{status:'running',logOutput:undefined});
     const commandStatus=(command:string)=>{
       const r=results[command];
       if(!r)return 'Not run';
       return r.success?'Completed (exit code 0)':'Failed (exit code '+r.exitCode+')';
     };
     const failures=Object.entries(results).filter(([,r])=>!r.success);
     const anyFailure=!restorePointCreated||failures.length>0;
     const sfcStatus='Verify: '+commandStatus('sfc /verifyonly')+'; Repair scan: '+commandStatus('sfc /scannow');
     const dismStatus='Scan: '+commandStatus('DISM /Online /Cleanup-Image /ScanHealth')+'; Restore: '+commandStatus('DISM /Online /Cleanup-Image /RestoreHealth');
     const rep:RepairReportData={
       computerName:'Windows host',
       windowsVersion:systemInfo.osVersion,
       buildNumber:systemInfo.buildNumber,
       architecture:systemInfo.architecture,
       isAdmin:systemInfo.isAdmin,
       sfcStatus,
       dismStatus,
       diskStatus:commandStatus('chkdsk C: /scan'),
       networkStatus:commandStatus('ipconfig /flushdns'),
       problemsFound:diagnosticsIndicateIssues?'Indicated by command output':'Not determined from output',
       problemsRepaired:'Not determined',
       problemsRemaining:'Not determined',
       recommendation:!restorePointCreated
         ?'Repair was stopped because Windows did not confirm creation of a restore point. Review the step output before retrying.'
         :failures.length>0
           ?'One or more commands failed. Review their exit codes and output; this run must not be treated as fully successful.'
           :diagnosticsIndicateIssues
             ?'Windows output indicated possible integrity issues. Review the detailed command output to determine the exact findings and repair outcome.'
             :'Commands completed. Review detailed output; this tool does not infer an issue count from exit codes alone.',
       timestamp:new Date().toLocaleString()
     };
     setReport(rep);
     setStep(initialSteps.length-1,{status:'completed',logOutput:anyFailure?'Final report generated; one or more steps failed or were skipped.':'Final report generated from recorded command results.'});
     await createLogEntry({
       operation:'Auto_Repair_Wizard',
       command:'AUTO REPAIR 9-STEP WIZARD',
       exitCode:anyFailure?1:0,
       output:JSON.stringify(rep,null,2),
       errorOutput:failures.map(([cmd,r])=>cmd+': '+(r.stderr||('exit code '+r.exitCode))).join('\n'),
       result:!restorePointCreated?'FAILED':failures.length>0?'PARTIAL':'COMPLETED'
     });
   }catch(e){
     setError(String(e));
     await createLogEntry({operation:'Auto_Repair_Wizard',command:'AUTO REPAIR 9-STEP WIZARD',exitCode:1,output:'',errorOutput:String(e),result:'FAILED'});
   }finally{setIsRunning(false);setCurrent(-1);}
 };

 const reboot=async()=>{if(confirm('Restart Windows now?')){try{await restartWindows();setError('Windows restart scheduled in 5 seconds.');}catch(e){setError(String(e));}}};

 return <div className="p-6 space-y-6 max-w-7xl mx-auto">
  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 flex items-center justify-between gap-4"><div><h2 className="text-2xl font-black text-slate-100">Windows Auto Repair Wizard</h2><p className="text-xs text-slate-400 mt-1">Runs the actual Windows utilities on the server. No simulated success messages.</p></div><button onClick={()=>void run()} disabled={isRunning} className="px-6 py-3 rounded-xl bg-cyan-600 text-white font-black text-xs flex items-center gap-2 disabled:opacity-50">{isRunning?<RefreshCw className="w-5 h-5 animate-spin"/>:<Zap className="w-5 h-5"/>}{isRunning?'Running...':'Start Auto Repair'}</button></div>
  {error&&<div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 rounded-xl p-3 text-xs">{error}</div>}
  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">{steps.map((s,i)=><div key={s.id} className={'p-4 rounded-2xl border '+(s.status==='completed'?'border-emerald-500/30 bg-emerald-950/20':s.status==='failed'?'border-rose-500/30 bg-rose-950/20':s.status==='running'?'border-cyan-500/50 bg-cyan-950/20':'border-slate-800 bg-slate-900')}><div className="flex justify-between"><span className="text-[10px] font-mono text-slate-400">STEP {s.stepNumber}</span>{s.status==='completed'?<CheckCircle2 className="w-4 h-4 text-emerald-400"/>:s.status==='running'?<RefreshCw className="w-4 h-4 text-cyan-400 animate-spin"/>:null}</div><h4 className="text-xs font-bold text-slate-100 mt-2">{s.title}</h4><p className="text-[11px] text-slate-400 mt-1">{s.description}</p>{s.logOutput&&<pre className="mt-2 text-[10px] font-mono text-cyan-300 bg-slate-950 p-2 rounded max-h-28 overflow-auto">{s.logOutput}</pre>}</div>)}</div>
  {report&&<div className="bg-slate-900 border border-cyan-500/40 rounded-2xl p-6 space-y-5"><div className="flex items-center justify-between"><h3 className="text-lg font-black text-slate-100 flex items-center gap-2"><CheckCircle2 className="w-6 h-6 text-emerald-400"/>SYSTEM REPAIR REPORT</h3><div className="flex gap-2"><button onClick={()=>downloadReport('txt',report)} className="px-3 py-2 bg-slate-800 rounded-xl text-xs"><FileText className="w-3.5 h-3.5 inline mr-1"/>TXT</button><button onClick={()=>downloadReport('json',report)} className="px-3 py-2 bg-slate-800 rounded-xl text-xs"><FileCode className="w-3.5 h-3.5 inline mr-1"/>JSON</button><button onClick={()=>downloadReport('html',report)} className="px-3 py-2 bg-cyan-600 rounded-xl text-xs"><Download className="w-3.5 h-3.5 inline mr-1"/>HTML</button></div></div><div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs"><div><span className="text-slate-400">SFC</span><div className="font-bold text-slate-100">{report.sfcStatus}</div></div><div><span className="text-slate-400">DISM</span><div className="font-bold text-slate-100">{report.dismStatus}</div></div><div><span className="text-slate-400">Disk</span><div className="font-bold text-slate-100">{report.diskStatus}</div></div><div><span className="text-slate-400">Network</span><div className="font-bold text-slate-100">{report.networkStatus}</div></div></div><div className="grid grid-cols-3 gap-3 text-center text-xs"><div>Found <strong>{report.problemsFound}</strong></div><div>Fixed <strong>{report.problemsRepaired}</strong></div><div>Remaining <strong>{report.problemsRemaining}</strong></div></div><div className="flex items-center justify-between gap-4"><p className="text-sm text-amber-300">{report.recommendation}</p><button onClick={()=>void reboot()} className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"><RotateCcw className="w-4 h-4 inline mr-1"/>Restart Windows</button></div></div>}
 </div>;
};
