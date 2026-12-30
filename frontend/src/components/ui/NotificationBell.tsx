import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { notificationService } from '../../services/notification.service';
import type { NotificationItem } from '../../types/notification';

interface NotificationBellProps {
  variant?: 'desktop' | 'mobile';
}

function formatTimeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function NotificationBell({ variant = 'desktop' }: NotificationBellProps) {
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const fetchNotifications = useCallback(async () => {
    try {
      const data = await notificationService.list(15);
      setItems(data.results || []);
      setUnreadCount(data.unread_count || 0);
    } catch {
      // Silently fail so header stays responsive
    }
  }, []);

  useEffect(() => {
    void fetchNotifications();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchNotifications();
      }
    }, 60000);
    return () => window.clearInterval(timer);
  }, [fetchNotifications]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  async function handleToggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      setLoading(true);
      await fetchNotifications();
      setLoading(false);
    }
  }

  async function handleMarkAllRead() {
    try {
      const res = await notificationService.markRead();
      setUnreadCount(res.unread_count);
      setItems((prev) => prev.map((item) => ({ ...item, is_read: true })));
    } catch {
      // ignore
    }
  }

  async function handleItemClick(item: NotificationItem) {
    if (!item.is_read) {
      try {
        const res = await notificationService.markRead(item.id);
        setUnreadCount(res.unread_count);
        setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)));
      } catch {
        // ignore
      }
    }
    setOpen(false);
    const safeUrl = item.url && item.url.startsWith('/') && !item.url.startsWith('//') ? item.url : '/dashboard';
    navigate(safeUrl);
  }

  const buttonClass =
    variant === 'mobile'
      ? 'relative p-2 min-h-[40px] min-w-[40px] bg-forest-900/90 border border-gold-500/50 rounded-full text-gold-300 flex items-center justify-center cursor-pointer active:scale-95'
      : 'relative p-2.5 bg-parchment-50 border border-parchment-300 rounded-2xl shadow-sm hover:border-amber-600 transition-all text-stone-700 flex items-center justify-center cursor-pointer';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => void handleToggle()}
        className={buttonClass}
        aria-label="Notifications"
        title="Notifications"
        id={`btn-notifications-${variant}`}
      >
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 01-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center border border-white shadow-sm">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-parchment-50 text-stone-900 rounded-2xl border-2 border-parchment-300 shadow-2xl z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-parchment-300 bg-parchment-100">
            <h3 className="text-xs font-black font-serif text-stone-900">Notifications</h3>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkAllRead()}
                  className="text-[10px] font-bold text-forest-800 hover:underline cursor-pointer"
                >
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate('/settings');
                }}
                className="text-[10px] font-bold text-stone-500 hover:text-stone-800 cursor-pointer"
              >
                Settings
              </button>
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-parchment-200">
            {loading && items.length === 0 ? (
              <p className="p-4 text-center text-xs text-stone-500">Loading…</p>
            ) : items.length === 0 ? (
              <div className="p-6 text-center space-y-1">
                <p className="text-lg">🔕</p>
                <p className="text-xs font-bold text-stone-700">No alerts yet</p>
                <p className="text-[10px] text-stone-500">
                  Turn on App Notifications in Settings to get daily recaps and overdue reminders.
                </p>
              </div>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleItemClick(item)}
                  className={`w-full text-left px-4 py-3 hover:bg-parchment-100 transition-colors cursor-pointer ${
                    !item.is_read ? 'bg-amber-50/70' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-bold text-stone-900 leading-snug">{item.title}</p>
                    {!item.is_read && (
                      <span className="w-2 h-2 rounded-full bg-emerald-600 flex-shrink-0 mt-1" />
                    )}
                  </div>
                  <p className="text-[11px] text-stone-600 mt-0.5 leading-snug">{item.body}</p>
                  <p className="text-[10px] text-stone-400 mt-1">{formatTimeAgo(item.created_at)}</p>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
