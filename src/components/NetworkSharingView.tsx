import React, { useCallback, useEffect, useState } from 'react';
import {
  Share2, RefreshCw, ShieldCheck, AlertTriangle, CheckCircle2, CircleAlert,
  Network, Server, Laptop, LockKeyhole, FolderOpen, Copy, LoaderCircle
} from 'lucide-react';
import { NetworkSharingStatus, NetworkSharingActionResult } from '../types';
import { enableNetworkSharing, fetchNetworkSharingStatus } from '../services/api';

const serviceLabels: Record<string, string> = {
  LanmanServer: 'Server (hosts shared folders)',
  LanmanWorkstation: 'Workstation (connects to other PCs)',
  FDResPub: 'Function Discovery Resource Publication',
  fdPHost: 'Function Discovery Provider Host',
  SSDPSRV: 'SSDP Discovery',
};

const stateClass = (state: string) => {
  if (state === 'Running' || state === 'On' || state === 'OK') return 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10';
  if (state === 'ERROR' || state === 'Off' || state === 'Stopped' || state === 'Public') return 'text-amber-300 border-amber-500/30 bg-amber-500/10';
  return 'text-slate-300 border-slate-700 bg-slate-800';
};

export const NetworkSharingView: React.FC = () => {
  const [status, setStatus] = useState<NetworkSharingStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [trustedConfirmed, setTrustedConfirmed] = useState(false);
  const [actionResult, setActionResult] = useState<NetworkSharingActionResult | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setStatus(await fetchNetworkSharingStatus());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const applySharing = async () => {
    if (!trustedConfirmed || !status?.isAdmin || busy) return;
    setBusy(true);
    setError('');
    setActionResult(null);
    try {
      const result = await enableNetworkSharing(trustedConfirmed);
      setActionResult(result);
      await refresh();
      if (!result.success) setError(result.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const copyText = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      setError('Copy was blocked by Windows. Select and copy the address manually.');
    }
  };

  const addresses = status?.ipv4Addresses || [];

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
            <Share2 className="w-5 h-5 text-cyan-300" /> Network Sharing & Windows Compatibility
          </h2>
          <p className="mt-2 max-w-3xl text-xs leading-5 text-slate-400">
            Prepare this PC to discover and access shared folders across Windows 7, Windows 10 and Windows 11 on a trusted local network.
          </p>
        </div>
        <button onClick={() => void refresh()} disabled={loading || busy}
          className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-slate-700 bg-slate-900 text-slate-200 text-xs disabled:opacity-40">
          <RefreshCw className={'w-4 h-4 ' + (loading ? 'animate-spin' : '')} /> Check settings
        </button>
      </div>

      {error && <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
        <CircleAlert className="w-4 h-4 shrink-0 mt-0.5" /><span className="break-words">{error}</span>
      </div>}

      {status && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <div className="flex items-center gap-2 text-xs text-slate-400"><Laptop className="w-4 h-4" /> Computer name</div>
            <div className="mt-2 font-mono text-sm font-bold text-slate-100 break-all">{status.computerName || 'Unavailable'}</div>
            <div className="mt-1 text-[11px] text-slate-500">{status.windowsVersion || 'Windows version unavailable'} · {status.architecture || 'Architecture unknown'}</div>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <div className="flex items-center gap-2 text-xs text-slate-400"><Network className="w-4 h-4" /> IPv4 addresses</div>
            <div className="mt-2 space-y-1">
              {addresses.length ? addresses.map(ip => <button key={ip} onClick={() => void copyText(ip)} title="Copy address"
                className="flex items-center gap-2 font-mono text-sm font-bold text-cyan-300 hover:text-cyan-200">
                {ip} <Copy className="w-3 h-3" />
              </button>) : <div className="text-sm text-slate-500">No IPv4 address detected</div>}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Gateway: {status.gateways.join(', ') || 'Unavailable'}</div>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <div className="flex items-center gap-2 text-xs text-slate-400"><ShieldCheck className="w-4 h-4" /> Current network profile</div>
            <div className="mt-2"><span className={'inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ' + stateClass(status.networkCategory)}>{status.networkCategory || 'Unknown'}</span></div>
            <p className="mt-2 text-[11px] leading-4 text-slate-500">
              Sharing rules will only be added for Private and Domain profiles, never Public.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <div className="flex items-center gap-2 text-xs text-slate-400"><LockKeyhole className="w-4 h-4" /> Administrator access</div>
            <div className="mt-2"><span className={'inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ' + stateClass(status.isAdmin ? 'Running' : 'Stopped')}>{status.isAdmin ? 'Administrator' : 'Standard user'}</span></div>
            <p className="mt-2 text-[11px] leading-4 text-slate-500">{status.isAdmin ? 'Ready to apply sharing settings.' : 'Use the Administrator option in the top bar, then return here.'}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
        <section className="xl:col-span-3 rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/10 p-3"><Share2 className="w-5 h-5 text-cyan-300" /></div>
            <div className="flex-1">
              <h3 className="font-bold text-slate-100">Prepare this PC for file sharing</h3>
              <p className="mt-1 text-xs leading-5 text-slate-400">
                Starts the Windows file-sharing and discovery services, then creates narrowly scoped inbound firewall rules for SMB and network discovery.
              </p>
            </div>
          </div>

          <div className="space-y-2 text-xs leading-5 text-slate-300">
            <div className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 mt-0.5 text-emerald-300 shrink-0" /><span>Supports SMB negotiation between Windows 7 (SMB 2.1) and newer Windows versions.</span></div>
            <div className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 mt-0.5 text-emerald-300 shrink-0" /><span>Restricts the added firewall rules to the Private and Domain profiles.</span></div>
            <div className="flex items-start gap-2"><ShieldCheck className="w-4 h-4 mt-0.5 text-cyan-300 shrink-0" /><span>Does not enable SMB1, switch off the firewall, enable guest logons, or remove password protection.</span></div>
          </div>

          <label className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 cursor-pointer">
            <input type="checkbox" checked={trustedConfirmed} onChange={e => setTrustedConfirmed(e.target.checked)} className="mt-0.5 accent-cyan-400" />
            <span className="text-xs leading-5 text-slate-200">
              I confirm this is a trusted home or office LAN. I will not apply sharing rules on a public Wi-Fi network.
            </span>
          </label>

          <button onClick={() => void applySharing()} disabled={loading || busy || !status?.isAdmin || !trustedConfirmed}
            className="inline-flex items-center justify-center gap-2 w-full rounded-xl bg-cyan-500 px-4 py-3 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40">
            {busy ? <LoaderCircle className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />}
            {busy ? 'Applying settings…' : 'Enable file sharing & network discovery'}
          </button>
          {!status?.isAdmin && status && <p className="text-[11px] text-amber-300">Administrator permission is required to change Windows services and firewall rules.</p>}
          <p className="text-[11px] leading-4 text-slate-500">This prepares networking only. You must still share a specific folder and grant the intended Windows users access.</p>

          {actionResult && <div className={'rounded-xl border p-3 space-y-2 ' + (actionResult.success ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-amber-500/30 bg-amber-500/5')}>
            <div className="font-semibold text-sm text-slate-100">{actionResult.message}</div>
            <div className="space-y-1 max-h-64 overflow-y-auto">
              {actionResult.results.map((r, i) => <div key={r.type + r.name + i} className="flex items-start justify-between gap-3 border-t border-slate-800/70 pt-2 text-[11px]">
                <span className="text-slate-300 break-all">{r.name}</span>
                <span className={'shrink-0 rounded border px-2 py-0.5 ' + stateClass(r.status)}>{r.status}</span>
                <span className="text-slate-500 text-right break-words">{r.details}</span>
              </div>)}
            </div>
          </div>}
        </section>

        <section className="xl:col-span-2 rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
          <div className="flex items-center gap-2"><Server className="w-5 h-5 text-indigo-300" /><h3 className="font-bold text-slate-100">Live service status</h3></div>
          {loading && !status ? <div className="text-xs text-slate-400">Reading Windows service settings…</div> : (
            <div className="space-y-2">
              {(status?.services || []).map(s => <div key={s.name} className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div><div className="text-xs font-semibold text-slate-200">{serviceLabels[s.name] || s.displayName}</div><div className="mt-1 font-mono text-[10px] text-slate-500">{s.name} · {s.startupType}</div></div>
                  <span className={'rounded-full border px-2 py-0.5 text-[10px] font-semibold ' + stateClass(s.status)}>{s.status}</span>
                </div>
              </div>)}
              {!status?.services.length && <div className="text-xs text-slate-500">No service details are available yet.</div>}
            </div>
          )}
          {status && <div className="rounded-xl border border-slate-800 p-3 space-y-2">
            <div className="text-xs font-semibold text-slate-200">Windows Firewall profile state</div>
            <div className="grid grid-cols-3 gap-2 text-[10px]">
              {(['domain', 'private', 'public'] as const).map(profile => <div key={profile} className="space-y-1">
                <div className="uppercase tracking-wide text-slate-500">{profile}</div>
                <span className={'inline-flex rounded border px-2 py-1 ' + stateClass(status.firewallProfiles[profile])}>{status.firewallProfiles[profile]}</span>
              </div>)}
            </div>
          </div>}
        </section>
      </div>

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
        <div className="flex items-center gap-2"><FolderOpen className="w-5 h-5 text-cyan-300" /><h3 className="font-bold text-slate-100">Connect the Windows devices</h3></div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs leading-5 text-slate-300">
          <div className="space-y-2"><div className="font-semibold text-slate-100">1. Use a trusted network</div><p>On Windows 10/11, open Settings → Network & Internet → your connection → Network profile → Private. On Windows 7, choose Home or Work for a trusted LAN, not Public.</p></div>
          <div className="space-y-2"><div className="font-semibold text-slate-100">2. Share a folder</div><p>On the PC hosting the files, right-click the folder → Properties → Sharing → Advanced Sharing. Share it and grant access only to the users who need it. Keep password-protected sharing enabled.</p></div>
          <div className="space-y-2"><div className="font-semibold text-slate-100">3. Open it from the other PC</div><p>In File Explorer's address bar, enter the computer name or IP in UNC format. If name discovery fails, use the IPv4 address.</p></div>
        </div>
        <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-2">
          <div className="text-[11px] text-slate-500">Examples — replace with the host PC's details and actual share name</div>
          <code className="block text-sm text-cyan-300 break-all">\\COMPUTER-NAME\SHARE-NAME</code>
          {addresses[0] && <code className="block text-sm text-cyan-300 break-all">\\{addresses[0]}\SHARE-NAME</code>}
        </div>
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-[11px] leading-5 text-amber-100">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /><span>If the network profile is Public, switch it to Private only on a trusted LAN before sharing. Do not enable SMB1 as a workaround; if an older device still fails, diagnose its SMB version and authentication settings separately.</span>
        </div>
      </section>
    </div>
  );
};
