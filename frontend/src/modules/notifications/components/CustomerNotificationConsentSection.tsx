import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCircle2 } from 'lucide-react';
import { request } from '../../../utils/api';

type NotificationLanguage = 'en' | 'mr' | 'hi';

interface CustomerPreferenceDto {
  customerId: string;
  smsConsent: boolean;
  preferredLanguage: NotificationLanguage | null;
  consentUpdatedAt: string | null;
}

interface Props {
  customerId: string;
}

export function CustomerNotificationConsentSection({ customerId }: Props) {
  const [pref, setPref] = useState<CustomerPreferenceDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const loadPreference = useCallback(async () => {
    setLoading(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await request<CustomerPreferenceDto>(
        `/notifications/customers/${customerId}/preference`,
        'GET'
      );
      setPref(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load SMS consent preference');
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  useEffect(() => {
    loadPreference();
  }, [loadPreference]);

  const handleSaveConsent = async () => {
    if (!pref) return;
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await request<CustomerPreferenceDto>(
        `/notifications/customers/${customerId}/preference`,
        'PUT',
        {
          smsConsent: pref.smsConsent,
          preferredLanguage: pref.preferredLanguage,
        }
      );
      setPref(res);
      setSavedMsg('Farmer SMS preference saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save SMS consent preference');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pt-3 mt-3 border-t border-gray-200">
      <div className="flex items-center gap-1.5 mb-2">
        <Bell className="w-3.5 h-3.5 text-[#0052cc]" />
        <h5 className="text-[10px] font-bold text-[#091e42] uppercase tracking-wider">
          SMS Notification Consent
        </h5>
      </div>

      {loading && (
        <p className="text-[11px] text-gray-500">Loading farmer SMS preference...</p>
      )}

      {error && (
        <p className="text-[11px] text-red-600 mb-2">{error}</p>
      )}

      {savedMsg && (
        <p className="text-[11px] text-emerald-700 mb-2 flex items-center gap-1">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{savedMsg}</span>
        </p>
      )}

      {!loading && pref && (
        <div className="space-y-2.5 bg-[#f4f5f7] p-3 rounded-lg border border-gray-200">
          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={pref.smsConsent}
              onChange={(e) => {
                setSavedMsg(null);
                setPref({ ...pref, smsConsent: e.target.checked });
              }}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 text-[#0052cc]"
            />
            <span className="text-xs text-[#091e42]">
              <strong className="font-semibold">Farmer consented to SMS alerts</strong>
              <span className="block text-[10px] text-gray-500">
                Record consent only after obtaining farmer permission. Opting out overrides dairy-level settings.
              </span>
            </span>
          </label>

          <div className="flex items-center justify-between gap-2">
            <div className="flex-1">
              <label
                htmlFor="farmer-pref-lang"
                className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1"
              >
                Preferred Language
              </label>
              <select
                id="farmer-pref-lang"
                value={pref.preferredLanguage ?? ''}
                onChange={(e) => {
                  setSavedMsg(null);
                  const val = e.target.value;
                  setPref({
                    ...pref,
                    preferredLanguage: val ? (val as NotificationLanguage) : null,
                  });
                }}
                className="w-full light-input rounded py-1 px-2 text-xs"
              >
                <option value="">Use Dairy Default</option>
                <option value="en">English</option>
                <option value="mr">Marathi</option>
                <option value="hi">Hindi</option>
              </select>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={handleSaveConsent}
              className="mt-4 bg-[#0052cc] hover:bg-[#0747a6] disabled:bg-blue-300 text-white text-[11px] font-bold px-3 py-1.5 rounded transition cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Consent'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
