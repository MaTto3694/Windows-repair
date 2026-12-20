import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileCode,
  FileText,
  RefreshCw,
  Search,
  Terminal,
} from "lucide-react";
import { useI18n } from "../i18n";
import { downloadReport, fetchDiagnosticReportState, fetchLogFiles } from "../services/api";
import { DiagnosticReportState, LogFileEntry } from "../types";

interface LogsReportsViewProps {
  onRefreshLogsCount?: (count: number) => void;
}

export const LogsReportsView: React.FC<LogsReportsViewProps> = ({ onRefreshLogsCount }) => {
  const { lang, t } = useI18n();
  const [logs, setLogs] = useState<LogFileEntry[]>([]);
  const [report, setReport] = useState<DiagnosticReportState | null>(null);
  const [selectedLog, setSelectedLog] = useState<LogFileEntry | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);

  const loadAll = async () => {
    setLoading(true);
    const [list, rep] = await Promise.all([
      fetchLogFiles(),
      fetchDiagnosticReportState().catch(() => null),
    ]);
    setLogs(list);
    setReport(rep);
    if (list.length > 0 && !selectedLog) setSelectedLog(list[0]);
    if (onRefreshLogsCount) onRefreshLogsCount(list.length);
    setLoading(false);
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const filteredLogs = logs.filter(
    (l) =>
      l.filename.toLowerCase().includes(searchQuery.toLowerCase()) ||
      l.content.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-slate-100">
            <FileText className="h-5 w-5 text-cyan-400" />
            {t("التقرير الشامل وسجلات الفحص الحقيقية", "Real Diagnostic Report & Execution Logs")}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            {t(
              "يجمع نتائج الفحص والإصلاح الحقيقية لهذا الجهاز (بدون أي بيانات وهمية) ويتيح تصديرها بالعربية أو الإنجليزية.",
              "Aggregates real diagnostic and repair results collected from this PC (no hardcoded sample data) and exports in AR/EN."
            )}
          </p>
        </div>
        <button
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-cyan-400 ${loading ? "animate-spin" : ""}`} />
          {t("تحديث السجلات", "Refresh")}
        </button>
      </div>

      {/* Real Aggregated Report Summary & Export */}
      <div className="space-y-4 rounded-2xl border border-cyan-500/25 bg-slate-900 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              {t("تصدير التقرير الفعلي للجهاز", "Export Live Aggregated PC Report")}
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              {report
                ? `${report.computerName} · ${report.windowsVersion} (${report.buildNumber || "—"}) · ${t("آخر تحديث:", "Updated:")} ${new Date(report.updatedAt).toLocaleString()}`
                : t("جارٍ تحميل حالة التقرير...", "Loading report state...")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => void downloadReport("txt", lang)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              <FileText className="h-3.5 w-3.5 text-cyan-400" />
              .TXT
            </button>
            <button
              onClick={() => void downloadReport("json", lang)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              <FileCode className="h-3.5 w-3.5 text-amber-400" />
              .JSON
            </button>
            <button
              onClick={() => void downloadReport("html", lang)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-3.5 py-2 text-xs font-bold text-slate-950 hover:from-cyan-400 hover:to-blue-500"
            >
              <Download className="h-3.5 w-3.5" />
              {t("تقرير HTML", "HTML Report")}
            </button>
          </div>
        </div>

        {report && (
          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl bg-slate-950 p-3">
              <div className="text-[10px] text-slate-500">{t("إصلاح النظام (OS Repair)", "OS Integrity")}</div>
              <div className="mt-1 font-bold text-slate-100">
                {report.osRepair ? `${report.osRepair.outcome} (${report.osRepair.repairedFiles.length}✓ / ${report.osRepair.unrepairedFiles.length}✕)` : t("لم يُشغّل بعد", "Not run yet")}
              </div>
            </div>
            <div className="rounded-xl bg-slate-950 p-3">
              <div className="text-[10px] text-slate-500">{t("المكونات والحرارة", "Hardware & Stress")}</div>
              <div className="mt-1 font-bold text-slate-100">
                {report.hardware
                  ? `${report.hardware.diskHealthSummary}${report.hardware.maxCpuTempC != null ? ` · ${report.hardware.maxCpuTempC}°C` : ""}`
                  : t("لم يُفحص بعد", "Not checked")}
              </div>
            </div>
            <div className="rounded-xl bg-slate-950 p-3">
              <div className="text-[10px] text-slate-500">{t("الشبكة والشير", "Network & Sharing")}</div>
              <div className="mt-1 font-bold text-slate-100">
                {report.network ? `${report.network.internetStatus} (${report.network.diagnosis})` : t("لم يُفحص بعد", "Not checked")}
              </div>
            </div>
            <div className="rounded-xl bg-slate-950 p-3">
              <div className="text-[10px] text-slate-500">{t("التعريفات والتفعيل", "Drivers & Activation")}</div>
              <div className="mt-1 font-bold text-slate-100">
                {report.drivers ? `${report.drivers.problemDevices} ${t("عطل", "err")}` : "—"} ·{" "}
                {report.activation ? report.activation.windowsStatus : "—"}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Logs Browser */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="relative">
            <Search className="absolute start-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("ابحث في السجلات...", "Search log files...")}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 py-2 pe-3 ps-9 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
            />
          </div>
          <div className="max-h-[460px] space-y-1.5 overflow-y-auto">
            {filteredLogs.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                {t("لا توجد سجلات مسجلة بعد.", "No log files recorded yet.")}
              </div>
            ) : (
              filteredLogs.map((log) => (
                <button
                  key={log.filename}
                  onClick={() => setSelectedLog(log)}
                  className={`w-full rounded-xl border p-3 text-start text-xs transition ${
                    selectedLog?.filename === log.filename
                      ? "border-cyan-500/40 bg-cyan-500/10 font-semibold text-cyan-300"
                      : "border-slate-800 bg-slate-950/60 text-slate-300 hover:bg-slate-800/60"
                  }`}
                >
                  <div className="truncate font-mono" dir="ltr">{log.filename}</div>
                  <div className="mt-1 flex justify-between text-[10px] text-slate-500">
                    <span>{(log.size / 1024).toFixed(1)} KB</span>
                    <span>{new Date(log.modifiedAt).toLocaleString()}</span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="flex h-[540px] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-4 py-3 font-mono text-xs text-slate-300">
            <span className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-cyan-400" />
              {selectedLog?.filename || t("لم يتم اختيار سجل", "No Log Selected")}
            </span>
          </div>
          <pre dir="ltr" className="flex-1 overflow-auto whitespace-pre-wrap p-4 font-mono text-xs leading-5 text-cyan-200">
            {selectedLog?.content || t("// اختر ملف سجل من القائمة لعرض مخرجاته الكاملة.", "// Select a log file to inspect its stdout/stderr history.")}
          </pre>
        </div>
      </div>
    </div>
  );
};
