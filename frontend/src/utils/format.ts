import type { BalanceStatus } from '../types';

/**
 * Format a balance string as Indian currency with ₹ symbol.
 * Example: "3500.00" → "₹3,500"
 */
export function formatCurrency(value: string | number): string {
  const num = typeof value === 'string' ? parseFloat(value) : value;
  if (isNaN(num)) return '₹0';

  const abs = Math.abs(num);
  return '₹' + abs.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

/**
 * Format a date string or Date for display.
 * Example: "2026-09-02" → "02 Sep"
 */
export function formatDate(dateStr: string): string {
  if (!dateStr) return '';
  const date = new Date(dateStr + 'T00:00:00'); // Avoid timezone issues
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  });
}

/**
 * Format a date string for display with year.
 */
export function formatDateFull(dateStr: string): string {
  if (!dateStr) return '';
  const date = new Date(dateStr + 'T00:00:00');
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Convert any Date object to local YYYY-MM-DD string without UTC timezone skew.
 */
export function toInputDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Get today's date as YYYY-MM-DD for form default values (local time).
 */
export function todayAsInputDate(): string {
  return toInputDate(new Date());
}

/**
 * Get current time as HH:MM for time input fields.
 */
export function todayAsInputTime(): string {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/**
 * Format a timestamp or ISO string into friendly local time (e.g. "10:45 AM").
 */
export function formatTime(dateStrOrIso?: string): string {
  if (!dateStrOrIso) return '';
  const date = new Date(dateStrOrIso);
  if (isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Display explicit business transaction_time (HH:MM[:SS]) when recorded,
 * falling back to audit created_at timestamp for older entries.
 */
export function formatTransactionTime(timeStr?: string | null, createdAtIso?: string): string {
  if (timeStr) {
    const parts = timeStr.split(':');
    const hours = parseInt(parts[0], 10);
    const minutes = parseInt(parts[1], 10);
    if (!isNaN(hours) && !isNaN(minutes)) {
      const dummy = new Date();
      dummy.setHours(hours, minutes, 0, 0);
      return dummy.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
    }
  }
  return formatTime(createdAtIso);
}

/**
 * Return greeting based on current hour.
 */
export function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/**
 * Get display label for balance status.
 */
export function getBalanceLabel(status: BalanceStatus): string {
  switch (status) {
    case 'due': return 'Due';
    case 'settled': return 'Settled';
    case 'advance': return 'Advance';
  }
}

/**
 * Extract a human-readable error message from an Axios error or generic error.
 */
export function getErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error && typeof error === 'object') {
    // Check for Axios response errors
    if ('response' in error) {
      const resp = (error as { response?: { data?: Record<string, unknown>; status?: number } }).response;
      const data = resp?.data;
      if (data && typeof data === 'object') {
        const rawMsg = (typeof data.message === 'string' && data.message)
          || (typeof data.error === 'string' && data.error)
          || (typeof data.detail === 'string' && data.detail)
          || '';

        if (rawMsg) {
          const lower = rawMsg.toLowerCase();
          if (lower.includes('refresh token') || lower.includes('token is invalid') || lower.includes('token is expired')) {
            return 'Your session has expired. Please sign in again.';
          }
          return rawMsg;
        }
        // Check for field-specific errors e.g. { email: ["User already exists."] }
        for (const val of Object.values(data)) {
          if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'string') {
            return val[0];
          }
          if (typeof val === 'string' && val) {
            return val;
          }
        }
      }
      return fallback;
    }

    // Check for timeout or aborted connections
    const errObj = error as { code?: string; message?: string };
    if (errObj.code === 'ECONNABORTED' || errObj.message?.toLowerCase().includes('timeout')) {
      return 'The server took too long to respond. Render may be waking up from sleep — please try again in a few seconds.';
    }
  }
  return 'Could not connect to the server. Check your internet connection.';
}
