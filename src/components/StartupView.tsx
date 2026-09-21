import React, { useState } from 'react';
import { 
  Layers, 
  Power, 
  CheckCircle2, 
  XCircle, 
  Search,
  ShieldCheck,
  AlertCircle
} from 'lucide-react';
import { StartupItem } from '../types';
import { INITIAL_STARTUP_ITEMS } from '../data/mockData';
import { createLogEntry } from '../services/api';
import { ConfirmationModal } from './ConfirmationModal';

export const StartupView: React.FC = () => {
  const [items, setItems] = useState<StartupItem[]>(INITIAL_STARTUP_ITEMS);
  const [pendingItem, setPendingItem] = useState<StartupItem | null>(null);

  const toggleStatus = async (item: StartupItem) => {
    const newStatus = item.status === 'Enabled' ? 'Disabled' : 'Enabled';
    
    setItems((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, status: newStatus } : i))
    );

    await createLogEntry({
      operation: 'Startup_Toggle',
      command: `Startup Entry ${item.name} set to ${newStatus}`,
      exitCode: 0,
      output: `Modified HKCU/HKLM registry state for ${item.name} to ${newStatus}.`,
      errorOutput: '',
      result: 'SUCCESS'
    });

    setPendingItem(null);
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
          <Layers className="w-5 h-5 text-cyan-400" />
          Startup Programs & Boot Diagnostics
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Inspect and toggle background applications that launch automatically during Windows boot. Entries are non-destructively toggled without deletion.
        </p>
      </div>

      {/* Safety Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-center gap-3 text-xs text-slate-300">
        <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
        <div>
          <strong>Non-Destructive Safety Guarantee:</strong>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Windows Repair Tool never deletes startup registry keys or task files. You can safely enable or re-disable entries at any time.
          </p>
        </div>
      </div>

      {/* Startup Items List */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950 text-slate-400 font-semibold border-b border-slate-800 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-4 py-3">Program Name</th>
                <th className="px-4 py-3">Publisher</th>
                <th className="px-4 py-3">Boot Impact</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Toggle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-slate-800/40 transition-colors">
                  <td className="px-4 py-3.5">
                    <div className="font-bold text-slate-100">{item.name}</div>
                    <div className="font-mono text-[10px] text-slate-500 truncate max-w-xs">{item.command}</div>
                  </td>

                  <td className="px-4 py-3.5 text-slate-400">
                    {item.publisher}
                  </td>

                  <td className="px-4 py-3.5">
                    <span className={`px-2 py-0.5 rounded font-semibold text-[10px] ${
                      item.impact === 'High' 
                        ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                        : item.impact === 'Medium'
                        ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                        : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                    }`}>
                      {item.impact} Impact
                    </span>
                  </td>

                  <td className="px-4 py-3.5">
                    {item.status === 'Enabled' ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        Enabled
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-800 text-slate-400 border border-slate-700">
                        Disabled
                      </span>
                    )}
                  </td>

                  <td className="px-4 py-3.5 text-right">
                    <button
                      onClick={() => {
                        if (item.status === 'Enabled') {
                          setPendingItem(item);
                        } else {
                          toggleStatus(item);
                        }
                      }}
                      className={`px-3 py-1.5 rounded-xl font-semibold text-xs border transition-all ${
                        item.status === 'Enabled'
                          ? 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border-rose-500/30'
                          : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                      }`}
                    >
                      {item.status === 'Enabled' ? 'Disable' : 'Enable'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Modal */}
      <ConfirmationModal
        isOpen={pendingItem !== null}
        title="Disable Startup Entry"
        message={`Are you sure you want to disable "${pendingItem?.name}" from automatically starting with Windows?`}
        confirmLabel="Disable Entry"
        cancelLabel="Cancel"
        onConfirm={() => {
          if (pendingItem) {
            toggleStatus(pendingItem);
          }
        }}
        onCancel={() => setPendingItem(null)}
      />
    </div>
  );
};
