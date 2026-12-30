import React, { useEffect, useState, useCallback } from 'react';
import { Modal } from '../ui/Modal';
import { showToast } from '../ui/Toast';
import { getErrorMessage } from '../../utils/format';
import {
  getBrowserNotificationPermission,
  isIOSDevice,
  isPushSupported,
  isStandaloneMode,
  notificationService,
  type BrowserPermissionState,
} from '../../services/notification.service';
import type { NotificationPreferences } from '../../types/notification';

interface NotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, hour) => {
  const period = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return { value: hour, label: `${displayHour}:00 ${period} IST` };
});

export function NotificationsModal({ isOpen, onClose }: NotificationsModalProps) {
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [permission, setPermission] = useState<BrowserPermissionState>('default');
  const [deviceSubscribed, setDeviceSubscribed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');

  const supported = isPushSupported();
  const needsIOSInstall = isIOSDevice() && !isStandaloneMode();

  const loadState = useCallback(async () => {
    setLoading(true);
    setError('');
    setPermission(getBrowserNotificationPermission());
    try {
      const [serverPrefs, existingSub] = await Promise.all([
        notificationService.getPreferences(),
        notificationService.getCurrentSubscription().catch(() => null),
      ]);
      setPrefs(serverPrefs);
      setDeviceSubscribed(Boolean(existingSub));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      void loadState();
    }
  }, [isOpen, loadState]);

  async function handleEnableDevice() {
    setSavingKey('device');
    setError('');
    try {
      const result = await notificationService.subscribeThisDevice();
      setPermission(getBrowserNotificationPermission());

      if (result.status === 'subscribed') {
        setDeviceSubscribed(true);
        const updated = await notificationService.getPreferences();
        setPrefs(updated);
        showToast('Phone/browser alerts turned on!', 'success');
      } else if (result.status === 'denied') {
        showToast('Permission blocked. Allow notifications in browser/phone settings.', 'info');
      } else {
        showToast('Notification permission was dismissed.', 'info');
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSavingKey(null);
    }
  }

  async function handleDisableDevice() {
    setSavingKey('device');
    setError('');
    try {
      await notificationService.unsubscribeThisDevice();
      setDeviceSubscribed(false);
      const updated = await notificationService.getPreferences();
      setPrefs(updated);
      showToast('Notifications turned off for this device.', 'info');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSavingKey(null);
    }
  }

  async function handleToggle(
    key:
      | 'daily_summary_enabled'
      | 'invoice_due_enabled'
      | 'due_alerts_enabled'
      | 'show_amounts_in_push',
    nextValue: boolean
  ) {
    if (!prefs) return;
    setSavingKey(key);
    setError('');
    try {
      const updated = await notificationService.updatePreferences({ [key]: nextValue });
      setPrefs(updated);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSavingKey(null);
    }
  }

  async function handleChangeField(
    key: 'daily_summary_hour' | 'due_days_threshold',
    value: number
  ) {
    if (!prefs) return;
    setSavingKey(key);
    setError('');
    try {
      const updated = await notificationService.updatePreferences({ [key]: value });
      setPrefs(updated);
      showToast('Notification schedule updated.', 'success');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSavingKey(null);
    }
  }

  async function handleSendTest() {
    setTesting(true);
    setError('');
    try {
      const res = await notificationService.sendTest();
      if (res.delivered > 0) {
        showToast(`Test notification sent to ${res.delivered} device${res.delivered > 1 ? 's' : ''}!`, 'success');
      } else {
        showToast(res.message || 'Test notification added to your in-app bell.', 'info');
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setTesting(false);
    }
  }

  const statusBadge = deviceSubscribed
    ? { text: '✓ Active on this device', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' }
    : permission === 'denied'
    ? { text: 'Blocked in browser', cls: 'bg-rose-100 text-rose-800 border-rose-300' }
    : !supported
    ? { text: 'Not supported', cls: 'bg-stone-200 text-stone-700 border-stone-300' }
    : { text: 'Off on this device', cls: 'bg-amber-100 text-amber-800 border-amber-300' };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="App Notifications">
      <div className="space-y-4 pt-1 max-h-[75vh] overflow-y-auto pr-0.5">
        {error && (
          <div className="bg-rose-50 border border-rose-300 text-rose-800 text-xs font-bold rounded-xl p-3 leading-relaxed">
            {error}
          </div>
        )}

        {/* Device Push Status Card */}
        <div className="bg-parchment-200/60 rounded-xl p-4 border border-parchment-300 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-base">🔔</span>
              <h3 className="text-xs font-bold text-stone-900 font-serif">Phone & Browser Alerts</h3>
            </div>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap ${statusBadge.cls}`}>
              {statusBadge.text}
            </span>
          </div>

          <p className="text-[11px] text-stone-600 leading-relaxed">
            Free Web Push notifications arrive on Android, desktop browsers, and installed iPhone web apps even when HisabPoint is closed.
          </p>

          {needsIOSInstall && (
            <div className="bg-amber-50 border border-amber-300 text-amber-900 text-[11px] rounded-lg p-2.5 leading-relaxed">
              On iPhone/iPad, tap <strong>Share → Add to Home Screen</strong> first, then open HisabPoint from your Home Screen to enable alerts.
            </div>
          )}

          {prefs && !prefs.vapid_configured && (
            <div className="bg-amber-50 border border-amber-300 text-amber-900 text-[11px] rounded-lg p-2.5 leading-relaxed">
              Server push keys aren&apos;t set yet. In-app bell alerts still work—add VAPID keys to enable phone pop-ups.
            </div>
          )}

          {permission === 'denied' && (
            <div className="bg-rose-50 border border-rose-200 text-rose-800 text-[11px] rounded-lg p-2.5 leading-relaxed">
              Notifications are blocked. Open your phone or browser site settings, set Notifications to <strong>Allow</strong>, then return here.
            </div>
          )}

          <div className="flex gap-2 pt-1">
            {deviceSubscribed ? (
              <button
                type="button"
                onClick={handleDisableDevice}
                disabled={savingKey === 'device'}
                className="flex-1 py-2 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-bold rounded-xl border border-rose-300 transition-colors disabled:opacity-50"
              >
                {savingKey === 'device' ? 'Turning off…' : 'Turn Off on This Device'}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleEnableDevice}
                disabled={savingKey === 'device' || !supported || permission === 'denied'}
                className="flex-1 py-2 btn-forest text-white text-xs font-bold rounded-xl shadow-md transition-all active:scale-95 disabled:opacity-50"
              >
                {savingKey === 'device' ? 'Enabling…' : 'Enable Alerts'}
              </button>
            )}
          </div>

          {prefs && (
            <p className="text-[10px] text-stone-500">
              Active devices on your account: <strong>{prefs.active_subscriptions_count}</strong>
            </p>
          )}
        </div>

        {/* Alert Preferences */}
        {loading && !prefs ? (
          <div className="text-center py-6 text-xs text-stone-500 font-semibold">Loading preferences…</div>
        ) : prefs ? (
          <div className="bg-parchment-200/40 rounded-xl p-4 border border-parchment-300 space-y-3">
            <h3 className="text-xs font-bold text-stone-900 font-serif">What to Notify Me About</h3>

            <ToggleRow
              title="Daily Khata Summary"
              subtitle="End-of-day credit & collection recap"
              checked={prefs.daily_summary_enabled}
              disabled={savingKey === 'daily_summary_enabled'}
              onChange={(v) => void handleToggle('daily_summary_enabled', v)}
            />

            {prefs.daily_summary_enabled && (
              <div className="pl-2 flex items-center justify-between gap-2 text-[11px]">
                <label htmlFor="notif-summary-hour" className="text-stone-600 font-semibold">
                  Summary time
                </label>
                <select
                  id="notif-summary-hour"
                  value={prefs.daily_summary_hour}
                  disabled={savingKey === 'daily_summary_hour'}
                  onChange={(e) => void handleChangeField('daily_summary_hour', Number(e.target.value))}
                  className="bg-parchment-50 border border-parchment-300 rounded-lg px-2 py-1 text-[11px] font-bold text-stone-900"
                >
                  {HOUR_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <ToggleRow
              title="Overdue Bills & Invoices"
              subtitle="Alerts when unpaid invoices pass their due date"
              checked={prefs.invoice_due_enabled}
              disabled={savingKey === 'invoice_due_enabled'}
              onChange={(v) => void handleToggle('invoice_due_enabled', v)}
            />

            <ToggleRow
              title="Pending Customer Dues"
              subtitle="Reminds you when customers haven't paid in a while"
              checked={prefs.due_alerts_enabled}
              disabled={savingKey === 'due_alerts_enabled'}
              onChange={(v) => void handleToggle('due_alerts_enabled', v)}
            />

            {prefs.due_alerts_enabled && (
              <div className="pl-2 flex items-center justify-between gap-2 text-[11px]">
                <label htmlFor="notif-due-days" className="text-stone-600 font-semibold">
                  Remind after no payment for
                </label>
                <select
                  id="notif-due-days"
                  value={prefs.due_days_threshold}
                  disabled={savingKey === 'due_days_threshold'}
                  onChange={(e) => void handleChangeField('due_days_threshold', Number(e.target.value))}
                  className="bg-parchment-50 border border-parchment-300 rounded-lg px-2 py-1 text-[11px] font-bold text-stone-900"
                >
                  <option value={3}>3 days</option>
                  <option value={7}>7 days</option>
                  <option value={14}>14 days</option>
                  <option value={30}>30 days</option>
                </select>
              </div>
            )}

            <div className="border-t border-parchment-300 pt-2.5">
              <ToggleRow
                title="Show ₹ amounts on lock screen"
                subtitle="Off by default to keep your shop totals private"
                checked={prefs.show_amounts_in_push}
                disabled={savingKey === 'show_amounts_in_push'}
                onChange={(v) => void handleToggle('show_amounts_in_push', v)}
              />
            </div>
          </div>
        ) : null}

        {/* Test & Done buttons */}
        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={handleSendTest}
            disabled={testing || loading}
            className="flex-1 py-2.5 bg-parchment-200 hover:bg-parchment-300 text-stone-800 font-bold text-xs rounded-xl border border-parchment-300 disabled:opacity-50"
          >
            {testing ? 'Sending…' : 'Send Test Alert'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 btn-forest text-white font-bold text-xs rounded-xl shadow-md"
          >
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}

function ToggleRow({
  title,
  subtitle,
  checked,
  disabled,
  onChange,
}: {
  title: string;
  subtitle: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 cursor-pointer">
      <div className="min-w-0">
        <p className="text-xs font-bold text-stone-900">{title}</p>
        <p className="text-[10px] text-stone-500 leading-snug">{subtitle}</p>
      </div>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="w-4 h-4 accent-forest-700 cursor-pointer flex-shrink-0"
      />
    </label>
  );
}
