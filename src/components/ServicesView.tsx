import React, { useState } from 'react';
import { 
  Cpu, 
  Play, 
  Square, 
  RotateCcw, 
  CheckCircle2, 
  AlertTriangle, 
  Search,
  ShieldAlert
} from 'lucide-react';
import { WindowsServiceItem } from '../types';
import { INITIAL_SERVICES } from '../data/mockData';
import { createLogEntry } from '../services/api';
import { ConfirmationModal } from './ConfirmationModal';

export const ServicesView: React.FC = () => {
  const [services, setServices] = useState<WindowsServiceItem[]>(INITIAL_SERVICES);
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingAction, setPendingAction] = useState<{
    service: WindowsServiceItem;
    action: 'Start' | 'Stop' | 'Restart';
  } | null>(null);

  const filteredServices = services.filter((s) =>
    s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    s.displayName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    s.description.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleServiceActionClick = (service: WindowsServiceItem, action: 'Start' | 'Stop' | 'Restart') => {
    if (service.isCritical && action === 'Stop') {
      setPendingAction({ service, action });
    } else {
      executeServiceAction(service, action);
    }
  };

  const executeServiceAction = async (service: WindowsServiceItem, action: 'Start' | 'Stop' | 'Restart') => {
    setPendingAction(null);

    setServices((prev) =>
      prev.map((s) => {
        if (s.id === service.id) {
          const newStatus = action === 'Stop' ? 'Stopped' : 'Running';
          return { ...s, status: newStatus };
        }
        return s;
      })
    );

    await createLogEntry({
      operation: `Service_${action}`,
      command: `net ${action.toLowerCase()} ${service.name}`,
      exitCode: 0,
      output: `Service ${service.displayName} (${service.name}) action ${action} executed successfully.`,
      errorOutput: '',
      result: 'SUCCESS'
    });
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
            <Cpu className="w-5 h-5 text-indigo-400" />
            Windows Services Manager & Diagnostic
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Monitor state and manage critical background system services required for Windows Update, Security, and Networking.
          </p>
        </div>

        {/* Search Bar */}
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search services..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Services Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950 text-slate-400 font-semibold border-b border-slate-800 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-4 py-3">Service Name</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Startup Type</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredServices.map((service) => (
                <tr key={service.id} className="hover:bg-slate-800/40 transition-colors">
                  <td className="px-4 py-3.5">
                    <div className="font-bold text-slate-100 flex items-center gap-2">
                      <span>{service.displayName}</span>
                      {service.isCritical && (
                        <span className="px-1.5 py-0.5 text-[9px] bg-rose-500/10 text-rose-400 border border-rose-500/20 rounded font-semibold">
                          CRITICAL
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">{service.name}</div>
                  </td>

                  <td className="px-4 py-3.5">
                    {service.status === 'Running' ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                        Running
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-800 text-slate-400 border border-slate-700">
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-500"></span>
                        Stopped
                      </span>
                    )}
                  </td>

                  <td className="px-4 py-3.5">
                    <span className="px-2 py-1 rounded bg-slate-950 text-slate-300 font-mono text-[10px] border border-slate-800">
                      {service.startupType}
                    </span>
                  </td>

                  <td className="px-4 py-3.5 max-w-xs text-slate-400 text-[11px] leading-relaxed truncate">
                    {service.description}
                  </td>

                  <td className="px-4 py-3.5 text-right">
                    <div className="flex items-center justify-end gap-1">
                      {service.status === 'Stopped' ? (
                        <button
                          onClick={() => handleServiceActionClick(service, 'Start')}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 font-semibold text-[11px] flex items-center gap-1 transition-all"
                        >
                          <Play className="w-3 h-3" />
                          <span>Start</span>
                        </button>
                      ) : (
                        <button
                          onClick={() => handleServiceActionClick(service, 'Stop')}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 font-semibold text-[11px] flex items-center gap-1 transition-all"
                        >
                          <Square className="w-3 h-3" />
                          <span>Stop</span>
                        </button>
                      )}

                      <button
                        onClick={() => handleServiceActionClick(service, 'Restart')}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[11px] transition-all"
                        title="Restart Service"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Modal */}
      <ConfirmationModal
        isOpen={pendingAction !== null}
        title={`Confirm Stopping Critical Service`}
        message={`Warning: ${pendingAction?.service.displayName} is a core Windows dependency. Stopping this service may impact system functionality. Are you sure you want to proceed?`}
        confirmLabel="Stop Service"
        cancelLabel="Cancel"
        isDangerous={true}
        onConfirm={() => {
          if (pendingAction) {
            executeServiceAction(pendingAction.service, pendingAction.action);
          }
        }}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
};
