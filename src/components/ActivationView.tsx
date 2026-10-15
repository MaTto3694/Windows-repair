import React, { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, CircleAlert, Clock3, KeyRound, LoaderCircle, RefreshCw, ShieldCheck } from 'lucide-react';
import { ActivationDetails, ActivationStatus } from '../types';
import { activateOffice, activateWindows, fetchActivationStatus } from '../services/api';

type ProductKey = 'windows' | 'office';

const statusLabels: Record<ActivationDetails['status'], string> = {
  activated: 'Activated',
  expiring: 'Activated — expiration reported',
  not_activated: 'Not activated',
  mixed: 'Mixed license states',
  unknown: 'Status unclear',
  unavailable: 'Unavailable',
};

const statusStyles: Record<ActivationDetails['status'], string> = {
  activated: 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10',
  expiring: 'text-amber-300 border-amber-500/30 bg-amber-500/10',
  not_activated: 'text-rose-300 border-rose-500/30 bg-rose-500/10',
  mixed: 'text-amber-300 border-amber-500/30 bg-amber-500/10',
  unknown: 'text-slate-300 border-slate-700 bg-slate-800',
  unavailable: 'text-slate-400 border-slate-800 bg-slate-900',
};

export const ActivationView: React.FC = () => {
  const [status, setStatus] = useState<ActivationStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<ProductKey | null>(null);
  const [error, setError] = useState('');
  const [operationOutput, setOperationOutput] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setStatus(await fetchActivationStatus());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const runActivation = async (product: ProductKey) => {
    setBusy(product);
    setError('');
    setOperationOutput('');
    try {
      const result = product === 'windows' ? await activateWindows() : await activateOffice();
      setOperationOutput(result.output || result.message || 'The activation command returned no output.');
      if (!result.success) setError(result.message || 'The activation command did not complete successfully.');
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const renderProduct = (product: ProductKey, details?: ActivationDetails) => {
    const isWindows = product === 'windows';
    const Icon = isWindows ? ShieldCheck : KeyRound;
    const title = isWindows ? 'Windows Activation' : 'Microsoft Office Activation';
    const description = isWindows
      ? 'Checks the Windows license and asks Windows to activate using the license already installed.'
      : 'Checks supported Office perpetual/volume licenses and requests activation using the installed license.';
    const item = details || { available: false, status: 'unavailable' as const, message: 'Status has not been loaded.', output: '' };

    return (
      <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4" key={product}>
        <div className="flex items-start gap-3">
          <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/20">
            <Icon className="w-5 h-5 text-cyan-300" />
          </div>
          <div className="flex-1">
            <h3 className="font-bold text-slate-100">{title}</h3>
            <p className="text-xs leading-5 text-slate-400 mt-1">{description}</p>
          </div>
        </div>

        <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-semibold ${statusStyles[item.status]}`}>
          {item.status === 'activated' ? <BadgeCheck className="w-4 h-4" /> :
            item.status === 'expiring' || item.status === 'mixed' ? <Clock3 className="w-4 h-4" /> :
              <CircleAlert className="w-4 h-4" />}
          {statusLabels[item.status]}
        </div>

        <p className="text-xs leading-5 text-slate-300">{item.message}</p>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => void runActivation(product)}
            disabled={loading || busy !== null || !item.available || item.status === 'activated'}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-cyan-400"
          >
            {busy === product ? <LoaderCircle className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
            {busy === product ? 'Requesting activation…' : 'Try official activation'}
          </button>
          <button
            onClick={() => void refresh()}
            disabled={loading || busy !== null}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-xs disabled:opacity-40"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Check status
          </button>
        </div>

        {item.output && (
          <details className="text-xs">
            <summary className="cursor-pointer text-slate-400 hover:text-slate-200">View diagnostic output</summary>
            <pre className="mt-2 p-3 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 whitespace-pre-wrap break-words overflow-x-auto">{item.output}</pre>
          </details>
        )}
      </section>
    );
  };

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2"><KeyRound className="w-5 h-5 text-cyan-300" /> Windows & Office Activation</h2>
          <p className="mt-2 text-xs leading-5 text-slate-400">Checks license status and runs Microsoft's built-in activation commands. It uses an existing valid license and never generates keys or bypasses licensing.</p>
        </div>
        <button onClick={() => void refresh()} disabled={loading || busy !== null} aria-label="Refresh activation status" className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 disabled:opacity-40">
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {error && <div className="flex items-start gap-2 bg-rose-500/10 border border-rose-500/30 text-rose-200 rounded-xl p-3 text-xs"><CircleAlert className="w-4 h-4 shrink-0 mt-0.5" /><span>{error}</span></div>}
      {operationOutput && <div className="bg-slate-900 border border-slate-800 rounded-xl p-4"><h3 className="text-xs font-bold text-slate-200 mb-2">Activation attempt output</h3><pre className="text-xs text-slate-300 whitespace-pre-wrap break-words">{operationOutput}</pre></div>}

      {loading && !status ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-sm text-slate-400 flex items-center gap-2"><LoaderCircle className="w-4 h-4 animate-spin" /> Checking installed license status…</div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {renderProduct('windows', status?.windows)}
          {renderProduct('office', status?.office)}
        </div>
      )}

      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-xs leading-5 text-slate-400">
        <strong className="text-slate-300">Compatibility notes:</strong> Windows activation uses the installed product license. Office activation through OSPP is intended for Office versions that include <code>ospp.vbs</code>; Microsoft 365 Apps subscriptions may need to be activated from an Office app using the licensed account. Windows 7 is out of Microsoft support, and current Microsoft 365 Apps are not supported on it.
      </div>
      <section className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5 space-y-3">
        <div>
          <h3 className="font-bold text-slate-100">Third-party activation tools</h3>
          <p className="mt-1 text-xs leading-5 text-slate-300">
            Microsoft Activation Scripts (MAS) is an external community project, separate from Trust Key. This app does not download or execute its PowerShell commands.
            Review the upstream source and understand the licensing implications before using any third-party activation tool.
          </p>
        </div>
        <a
          href="https://github.com/massgravel/Microsoft-Activation-Scripts"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-100 hover:bg-slate-700"
        >
          Review MAS source on GitHub ↗
        </a>
      </section>
    </div>
  );
};
