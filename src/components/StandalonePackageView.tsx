import React, { useState } from 'react';
import { 
  PackageCheck, 
  FileCode, 
  Download, 
  Copy, 
  Check, 
  Terminal, 
  Folder, 
  ChevronRight,
  ShieldCheck,
  Zap,
  HardDrive
} from 'lucide-react';
import { STANDALONE_PROJECT_FILES } from '../data/mockData';

export const StandalonePackageView: React.FC = () => {
  const [activeFile, setActiveFile] = useState<string>('build.bat');
  const [copied, setCopied] = useState<boolean>(false);

  const fileContent = STANDALONE_PROJECT_FILES[activeFile as keyof typeof STANDALONE_PROJECT_FILES] || '';

  const handleCopy = () => {
    navigator.clipboard.writeText(fileContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadAll = () => {
    const blob = new Blob([fileContent], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.replace('/', '_');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
          <PackageCheck className="w-5 h-5 text-cyan-400" />
          Standalone Windows Executable (PyInstaller / PyQt6) Source & Build
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Complete desktop project structure, UAC Administrator elevation wrapper, PyInstaller compilation script (<code className="text-cyan-400 font-mono">build.bat</code>), and unit test suite for generating <code className="text-cyan-400 font-mono">dist/WindowsRepairTool.exe</code>.
        </p>
      </div>

      {/* Quick Build Instruction Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Zap className="w-5 h-5 text-amber-400" />
            <h3 className="text-sm font-bold text-slate-100">One-Command Standalone EXE Build Instructions</h3>
          </div>
          <span className="px-2.5 py-1 text-[10px] font-bold bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 rounded-full font-mono">
            PyInstaller + UAC Admin Manifest
          </span>
        </div>

        <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-center justify-between text-xs font-mono text-emerald-400">
          <span>build.bat --{`>`} dist/WindowsRepairTool.exe</span>
          <button
            onClick={() => {
              navigator.clipboard.writeText('build.bat');
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-sans flex items-center gap-1"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>Copy Command</span>
          </button>
        </div>

        <p className="text-xs text-slate-400 leading-relaxed">
          Running <code className="text-cyan-400 font-mono">build.bat</code> on any Windows 10/11 system automatically validates Python dependencies, compiles the windowed PyQt6 user interface, injects the UAC admin privilege manifest, and outputs a self-contained executable to <code className="text-emerald-400 font-mono">dist/WindowsRepairTool.exe</code>.
        </p>
      </div>

      {/* File Explorer & Code Previewer */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Project Files Tree */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
            Project Source Tree
          </div>

          <div className="space-y-1">
            {Object.keys(STANDALONE_PROJECT_FILES).map((filePath) => {
              const isSelected = activeFile === filePath;
              return (
                <button
                  key={filePath}
                  onClick={() => setActiveFile(filePath)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs font-mono flex items-center gap-2.5 transition-all ${
                    isSelected
                      ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300 font-semibold'
                      : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                  }`}
                >
                  <FileCode className={`w-4 h-4 shrink-0 ${isSelected ? 'text-cyan-400' : 'text-slate-500'}`} />
                  <span className="truncate">{filePath}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Code Content Viewer */}
        <div className="lg:col-span-2 bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col h-[560px]">
          <div className="bg-slate-900 px-4 py-3 border-b border-slate-800 flex items-center justify-between text-xs text-slate-300 font-mono">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-cyan-400" />
              <span>{activeFile}</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleCopy}
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-sans flex items-center gap-1 transition-all"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>

              <button
                onClick={handleDownloadAll}
                className="px-2.5 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-bold text-[11px] font-sans flex items-center gap-1 transition-all"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download File</span>
              </button>
            </div>
          </div>

          <pre className="p-4 text-xs font-mono text-cyan-300 leading-relaxed overflow-auto flex-1 whitespace-pre-wrap">
            {fileContent}
          </pre>
        </div>
      </div>
    </div>
  );
};
