import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCircle2, Info, Lock, Save } from 'lucide-react';
import { request } from '../../../utils/api';

type NotificationLanguage = 'en' | 'mr' | 'hi';
type NotificationCategoryKey =
  | 'milkCollection'
  | 'feedSales'
  | 'billingSettlement'
  | 'advanceTransactions'
  | 'paymentConfirmation'
  | 'dailyMilkSummary';

type MilkFrequency = 'AFTER_EVERY_SHIFT' | 'DAILY_CONSOLIDATED' | 'BILLING_PERIOD_ONLY';

interface CategoryAvailability {
  supported: boolean;
  events: string[];
  reason?: string;
}

interface DairyNotificationSettingsDto {
  smsEnabled: boolean;
  defaultLanguage: NotificationLanguage;
  milkFrequency: MilkFrequency;
  categories: Record<NotificationCategoryKey, boolean>;
  availability: Record<NotificationCategoryKey, CategoryAvailability>;
  maxAttempts: number;
  updatedAt: string | null;
}

const CATEGORY_META: Array<{
  key: NotificationCategoryKey;
  label: string;
  description: string;
}> = [
  {
    key: 'milkCollection',
    label: 'Milk Collection',
    description: 'Sends SMS on milk collection creation, correction, and reversal.',
  },
  {
    key: 'billingSettlement',
    label: 'Billing Settlement',
    description: 'Sends SMS when a farmer billing settlement is finalized.',
  },
  {
    key: 'advanceTransactions',
    label: 'Advance Transactions',
    description: 'Sends SMS when an advance is issued or repaid.',
  },
  {
    key: 'feedSales',
    label: 'Feed Sales',
    description: 'Sends SMS when cattle feed is sold to a farmer.',
  },
  {
    key: 'paymentConfirmation',
    label: 'Payment Confirmation',
    description: 'Sends SMS when a payment is recorded or reversed.',
  },
  {
    key: 'dailyMilkSummary',
    label: 'Daily Consolidated Summary',
    description: 'Sends a single end-of-day milk summary SMS.',
  },
];

export function NotificationSettingsSection() {
  const [settings, setSettings] = useState<DairyNotificationSettingsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await request<DairyNotificationSettingsDto>('/notifications/settings', 'GET');
      setSettings(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load notification settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await request<DairyNotificationSettingsDto>(
        '/notifications/settings',
        'PUT',
        {
          smsEnabled: settings.smsEnabled,
          defaultLanguage: settings.defaultLanguage,
          milkFrequency: 'AFTER_EVERY_SHIFT',
          categories: {
            milkCollection: settings.categories.milkCollection,
            billingSettlement: settings.categories.billingSettlement,
            advanceTransactions: settings.categories.advanceTransactions,
          },
        }
      );
      setSettings(res);
      setSavedMsg('Notification settings saved successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save notification settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-[#dfe1e6] p-6 mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4 mb-5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-blue-50 text-[#0052cc] flex items-center justify-center">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#091e42]">Send Notifications</h3>
            <p className="text-xs text-gray-500">
              Configure SMS alerts for farmers. Disabled by default until enabled here and consented by each farmer.
            </p>
          </div>
        </div>
      </div>

      {loading && (
        <div className="py-6 text-xs text-gray-500">Loading notification settings...</div>
      )}

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
          {error}
        </div>
      )}

      {savedMsg && (
        <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}

      {!loading && settings && (
        <div className="space-y-6">
          {/* Master SMS Toggle + Default Language */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-lg bg-[#f4f5f7] border border-gray-200">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.smsEnabled}
                onChange={(e) => {
                  setSavedMsg(null);
                  setSettings({ ...settings, smsEnabled: e.target.checked });
                }}
                className="mt-1 h-4 w-4 rounded border-gray-300 text-[#0052cc] focus:ring-[#0052cc]"
              />
              <div>
                <div className="text-sm font-bold text-[#091e42]">
                  Enable SMS Notifications (Master Toggle)
                </div>
                <div className="text-xs text-gray-600 mt-0.5">
                  When off, no SMS notifications are queued or sent. Your category selections below are preserved.
                </div>
              </div>
            </label>

            <div>
              <label
                htmlFor="notif-default-lang"
                className="block text-xs font-semibold text-gray-600 mb-1"
              >
                Default SMS Language
              </label>
              <select
                id="notif-default-lang"
                value={settings.defaultLanguage}
                disabled={!settings.smsEnabled}
                onChange={(e) => {
                  setSavedMsg(null);
                  setSettings({
                    ...settings,
                    defaultLanguage: e.target.value as NotificationLanguage,
                  });
                }}
                className="w-full light-input rounded-lg px-3 py-2 text-xs disabled:opacity-60"
              >
                <option value="en">English (en)</option>
                <option value="mr">Marathi (mr)</option>
                <option value="hi">Hindi (hi)</option>
              </select>
            </div>
          </div>

          {/* Notification Categories */}
          <div>
            <h4 className="text-xs font-bold text-[#091e42] uppercase tracking-wider mb-3">
              Notification Categories
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {CATEGORY_META.map((cat) => {
                const avail = settings.availability[cat.key];
                const isSupported = avail?.supported ?? false;
                const isDisabled = !isSupported || !settings.smsEnabled;
                const isChecked = isSupported ? settings.categories[cat.key] : false;

                return (
                  <label
                    key={cat.key}
                    className={`flex items-start gap-3 p-3.5 rounded-lg border transition ${
                      !isSupported
                        ? 'bg-gray-50 border-gray-200 opacity-75 cursor-not-allowed'
                        : !settings.smsEnabled
                        ? 'bg-gray-50 border-gray-200 opacity-70 cursor-not-allowed'
                        : 'bg-white border-gray-200 hover:border-blue-300 cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      disabled={isDisabled}
                      onChange={(e) => {
                        if (!isSupported) return;
                        setSavedMsg(null);
                        setSettings({
                          ...settings,
                          categories: {
                            ...settings.categories,
                            [cat.key]: e.target.checked,
                          },
                        });
                      }}
                      className="mt-1 h-4 w-4 rounded border-gray-300 text-[#0052cc] focus:ring-[#0052cc] disabled:opacity-50"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-[#091e42]">{cat.label}</span>
                        {!isSupported && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800">
                            <Lock className="w-2.5 h-2.5" />
                            {cat.key === 'feedSales' ? 'Unavailable' : 'Coming Soon'}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-gray-500 mt-0.5">{cat.description}</p>
                      {!isSupported && avail?.reason && (
                        <p className="text-[11px] text-amber-700 mt-1 flex items-center gap-1">
                          <Info className="w-3 h-3 shrink-0" />
                          <span>{avail.reason}</span>
                        </p>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Milk Notification Frequency */}
          <div>
            <h4 className="text-xs font-bold text-[#091e42] uppercase tracking-wider mb-3">
              Milk Notification Frequency
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="flex items-start gap-2.5 p-3 rounded-lg border border-blue-200 bg-blue-50/40 cursor-pointer">
                <input
                  type="radio"
                  name="milkFrequency"
                  checked={settings.milkFrequency === 'AFTER_EVERY_SHIFT'}
                  disabled={!settings.smsEnabled}
                  onChange={() => {}}
                  className="mt-0.5 text-[#0052cc]"
                />
                <div>
                  <div className="text-xs font-bold text-[#091e42]">After every shift</div>
                  <div className="text-[11px] text-gray-500">
                    Sends SMS immediately after each milk collection shift is recorded.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-lg border border-gray-200 bg-gray-50 opacity-75 cursor-not-allowed">
                <input
                  type="radio"
                  name="milkFrequency"
                  checked={false}
                  disabled
                  readOnly
                  className="mt-0.5"
                />
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-gray-700">Daily consolidated SMS</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800">
                      Coming Soon
                    </span>
                  </div>
                  <div className="text-[11px] text-gray-500">
                    Scheduled daily summary is not implemented yet.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-lg border border-gray-200 bg-gray-50 opacity-75 cursor-not-allowed">
                <input
                  type="radio"
                  name="milkFrequency"
                  checked={false}
                  disabled
                  readOnly
                  className="mt-0.5"
                />
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-gray-700">Billing period only</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800">
                      Coming Soon
                    </span>
                  </div>
                  <div className="text-[11px] text-gray-500">
                    Period-level milk aggregation is not implemented yet.
                  </div>
                </div>
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end pt-2 border-t border-gray-100">
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="bg-[#0052cc] hover:bg-[#0747a6] disabled:bg-blue-300 text-white font-bold text-xs py-2.5 px-5 rounded-lg transition shadow-sm flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving Notification Settings...' : 'Save Notification Settings'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
