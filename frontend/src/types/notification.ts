export type NotificationKind =
  | 'daily_summary'
  | 'overdue_invoice'
  | 'stale_due'
  | 'test'
  | 'system';

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  url: string;
  kind: NotificationKind;
  is_read: boolean;
  created_at: string;
}

export interface NotificationListResponse {
  unread_count: number;
  results: NotificationItem[];
}

export interface NotificationPreferences {
  push_enabled: boolean;
  daily_summary_enabled: boolean;
  daily_summary_hour: number;
  invoice_due_enabled: boolean;
  due_alerts_enabled: boolean;
  due_days_threshold: number;
  show_amounts_in_push: boolean;
  active_subscriptions_count: number;
  vapid_configured: boolean;
}

export type UpdateNotificationPreferences = Partial<
  Pick<
    NotificationPreferences,
    | 'push_enabled'
    | 'daily_summary_enabled'
    | 'daily_summary_hour'
    | 'invoice_due_enabled'
    | 'due_alerts_enabled'
    | 'due_days_threshold'
    | 'show_amounts_in_push'
  >
>;

export interface VapidKeyResponse {
  configured: boolean;
  public_key: string;
}

export interface PushTestResponse {
  message: string;
  delivered: number;
  failed: number;
}
