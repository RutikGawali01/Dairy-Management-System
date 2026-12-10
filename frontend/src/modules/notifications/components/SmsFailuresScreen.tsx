import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw, XCircle } from 'lucide-react';
import { request } from '../../../utils/api';

interface FailedNotificationItem {
  id: string;
  eventType: string;
  referenceId: string;
  status: string;
  failureReason: string | null;
  lastErrorCode: string | null;
  attemptCount: number;
  maxAttempts: number;
  failedAt: string | null;
  createdAt: string;
  expiresAt: string | null;
  customer: {
    id: string;
    code: number;
    name: string;
    mobile: string;
  };
  gatewayDevice: {
    id: string;
    name: string;
    externalDeviceId: string;
    isActive: boolean;
  } | null;
}

interface GatewayPauseAlertItem {
  gatewayDeviceId: string;
  name: string;
  externalDeviceId: string;
  reasonCode: string | null;
  message: string | null;
  updatedAt: string;
}

interface FailuresResponse {
  failures: FailedNotificationItem[];
  gatewayAlerts: GatewayPauseAlertItem[];
}

export function SmsFailuresScreen() {
  const [failures, setFailures] = useState<FailedNotificationItem[]>([]);
  const [gatewayAlerts, setGatewayAlerts] = useState<GatewayPauseAlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await request<FailuresResponse>('/notifications/failures', 'GET');
      setFailures(res.failures ?? []);
      setGatewayAlerts(res.gatewayAlerts ?? []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load SMS failure records');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRetry = async (notificationId: string) => {
    if (busyId) return;
    setBusyId(notificationId);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      await request(`/notifications/failures/${encodeURIComponent(notificationId)}/retry`, 'POST');
      setFeedbackMsg('Manual retry scheduled for notification.');
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Retry failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleDismiss = async (notificationId: string) => {
    if (busyId) return;
    setBusyId(notificationId);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      await request(`/notifications/failures/${encodeURIComponent(notificationId)}/dismiss`, 'POST');
      setFeedbackMsg('Failed notification dismissed and cancelled.');
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Dismiss failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
        <div>
          <h2 className="text-base font-semibold text-slate-900">SMS Dead Letter & Failure Recovery</h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Review failed SMS notifications, gateway pause alerts, and trigger authorized manual retries.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {gatewayAlerts.length > 0 && (
        <div className="space-y-2">
          {gatewayAlerts.map((alert) => (
            <div
              key={alert.gatewayDeviceId}
              className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-amber-900"
            >
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-semibold">
                  Gateway Device Paused: {alert.name} ({alert.externalDeviceId})
                </p>
                <p className="mt-0.5 text-amber-800">
                  {alert.reasonCode ? `[${alert.reasonCode}] ` : ''}
                  {alert.message || 'Check gateway credentials or SIM card status.'}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {feedbackMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          {feedbackMsg}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
        {loading ? (
          <div className="p-6 text-xs text-slate-500">Loading failed notifications...</div>
        ) : failures.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">No failed or dead-lettered SMS notifications.</div>
        ) : (
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Event</th>
                <th className="px-4 py-3 text-left font-medium">Farmer</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-left font-medium">Failure Reason</th>
                <th className="px-4 py-3 text-left font-medium">Attempts</th>
                <th className="px-4 py-3 text-left font-medium">Failed At</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {failures.map((item) => {
                const isBusy = busyId === item.id;
                const canRetry = item.status === 'DEAD_LETTER';
                const canDismiss = item.status !== 'UNKNOWN_OUTCOME';
                return (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium whitespace-nowrap">{item.eventType}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-medium">{item.customer.name}</div>
                      <div className="text-slate-500">
                        #{item.customer.code} · {item.customer.mobile}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-red-100 text-red-800">
                        {item.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <div className="truncate" title={item.failureReason || item.lastErrorCode || ''}>
                        {item.failureReason || item.lastErrorCode || 'Unknown failure'}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {item.attemptCount} / {item.maxAttempts}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      {item.failedAt ? new Date(item.failedAt).toLocaleString() : '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right space-x-2">
                      <button
                        type="button"
                        disabled={!canRetry || isBusy}
                        onClick={() => handleRetry(item.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 text-white font-medium hover:bg-emerald-700 disabled:opacity-40"
                        title={
                          canRetry
                            ? 'Retry notification'
                            : 'Only DEAD_LETTER notifications can be retried'
                        }
                      >
                        <RotateCcw className="w-3 h-3" />
                        Retry
                      </button>
                      <button
                        type="button"
                        disabled={!canDismiss || isBusy}
                        onClick={() => handleDismiss(item.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white text-slate-700 font-medium hover:bg-slate-100 disabled:opacity-40"
                      >
                        <XCircle className="w-3 h-3" />
                        Dismiss
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

