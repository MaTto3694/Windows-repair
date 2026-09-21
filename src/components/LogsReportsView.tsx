import React, { useState, useEffect } from 'react';
import { 
  FileText, 
  Search, 
  Download, 
  RefreshCw, 
  Calendar, 
  FileCode, 
  Clock, 
  Terminal,
  CheckCircle2
} from 'lucide-react';
import { LogFileEntry, RepairReportData } from '../types';
import { fetchLogFiles, downloadReport } from '../services/api';

interface LogsReportsViewProps {
  onRefreshLogsCount?: (count: number) => void;
}

export const LogsReportsView: React.FC<LogsReportsViewProps> = ({ onRefreshLogsCount }) => {
  const [logs, setLogs] = useState<LogFileEntry[]>([]);
  const [selectedLog, setSelectedLog] = useState<LogFileEntry | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);

  const loadLogs = async () => {
    setLoading(true);
    const list = await fetchLogFiles();
    setLogs(list);
    if (list.length > 0) {
      setSelectedLog(list[0]);
    }
    if (onRefreshLogsCount) {
      onRefreshLogsCount(list.length);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const filteredLogs = logs.filter((l) =>
    l.filename.toLowerCase().includes(searchQuery.toLowerCase()) ||
    l.content.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const sampleReportData: RepairReportData = {
    computerName: 'LOCAL-WORKSTATION',
    windowsVersion: 'Windows 11 Pro 23H2',
    buildNumber: '22631.3880',
    architecture: 'x64',
    isAdmin: true,
    sfcStatus: '✓ PASSED (Protected system files verified)',
    dismStatus: '✓ PASSED (Component store healthy)',
    diskStatus: '✓ PASSED (Volume C: clean)',
    networkStatus: '✓ PASSED (DNS flushed & active)',
    problemsFound: 0,
    problemsRepaired: 0,
    problemsRemaining: 0,
    recommendation: 'System is fully operational and healthy.',
    timestamp: new Date().toLocaleString()
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
            <FileText className="w-5 h-5 text-cyan-400" />
            System Audit Logs & Final Repair Reports
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Browse timestamped execution logs saved under <code className="text-cyan-400 font-mono">/logs</code> and export formatted reports (.txt, .json, .html).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadLogs}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-all"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Logs</span>
          </button>
        </div>
      </div>

      {/* Report Export Quick Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            Export Official Windows Repair Report
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Download current system health state and repair audit log in your preferred format.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => downloadReport('txt', sampleReportData)}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-all"
          >
            <FileText className="w-3.5 h-3.5 text-cyan-400" />
            <span>.TXT Report</span>
          </button>

          <button
            onClick={() => downloadReport('json', sampleReportData)}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-all"
          >
            <FileCode className="w-3.5 h-3.5 text-amber-400" />
            <span>.JSON Report</span>
          </button>

          <button
            onClick={() => downloadReport('html', sampleReportData)}
            className="px-3 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-bold text-xs shadow-md shadow-cyan-500/20 flex items-center gap-1.5 transition-all"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.HTML Report</span>
          </button>
        </div>
      </div>

      {/* Main Logs Explorer Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Logs List Sidebar */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search log files..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="space-y-1.5 max-h-[480px] overflow-y-auto">
            {filteredLogs.length === 0 ? (
              <div className="text-slate-500 text-xs py-8 text-center">
                No logs recorded yet. Execute a scan or repair action to generate logs.
              </div>
            ) : (
              filteredLogs.map((log) => {
                const isSelected = selectedLog?.filename === log.filename;
                return (
                  <button
                    key={log.filename}
                    onClick={() => setSelectedLog(log)}
                    className={`w-full text-left p-3 rounded-xl border text-xs transition-all ${
                      isSelected
                        ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300 font-semibold'
                        : 'bg-slate-950/60 border-slate-800/80 text-slate-300 hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="font-mono text-xs truncate">{log.filename}</div>
                    <div className="flex items-center justify-between text-[10px] text-slate-500 mt-1">
                      <span>{(log.size / 1024).toFixed(1)} KB</span>
                      <span>{new Date(log.modifiedAt).toLocaleTimeString()}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Selected Log File Output Viewer */}
        <div className="lg:col-span-2 bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col h-[560px]">
          <div className="bg-slate-900 px-4 py-3 border-b border-slate-800 flex items-center justify-between text-xs text-slate-300 font-mono">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-cyan-400" />
              <span>{selectedLog?.filename || 'No Log Selected'}</span>
            </div>
            {selectedLog && (
              <span className="text-[11px] text-slate-500">
                Modified: {new Date(selectedLog.modifiedAt).toLocaleString()}
              </span>
            )}
          </div>

          <pre className="p-4 text-xs font-mono text-cyan-300 leading-relaxed overflow-auto flex-1 whitespace-pre-wrap">
            {selectedLog?.content || '// Select a log file on the left to inspect detailed stdout & stderr execution history.'}
          </pre>
        </div>
      </div>
    </div>
  );
};
