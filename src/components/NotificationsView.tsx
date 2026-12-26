import { Bell, CheckCheck } from 'lucide-react';
import { formatShortDate } from '../lib/api';
import { NotificationItem } from '../types';

interface NotificationsViewProps {
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
}

export function NotificationsView({ notifications, onMarkAllRead }: NotificationsViewProps) {
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-emerald-700">Workflow Event Feed</p>
          <h2 className="font-display text-2xl font-bold text-[#0B261C] mt-0.5">
            Notifications ({unreadCount} unread)
          </h2>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#0B261C] hover:bg-[#11382A] text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
          >
            <CheckCheck className="w-4 h-4" />
            Mark All Read
          </button>
        )}
      </div>

      <div className="bg-white border border-[#DDE7E1] rounded-xl divide-y divide-[#EDF3EF]">
        {notifications.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#54685E]">
            No workflow notifications yet. Events such as new reports, vehicle dispatches, and verifications appear here.
          </div>
        ) : (
          notifications.map((n) => (
            <div
              key={n.id}
              className={`p-5 flex items-start justify-between gap-4 ${
                n.is_read ? 'bg-white' : 'bg-emerald-50/40'
              }`}
            >
              <div className="flex items-start gap-3">
                <Bell
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    n.is_read ? 'text-[#8FAEA0]' : 'text-emerald-700'
                  }`}
                />
                <div>
                  <p className="text-sm font-semibold text-[#0B261C]">{n.title}</p>
                  <p className="text-xs text-[#4A5B52] mt-1 leading-relaxed">{n.message}</p>
                  <p className="text-[11px] font-mono text-[#64786D] mt-1.5">
                    {n.report_id ? `${n.report_id} · ` : ''}
                    {formatShortDate(n.created_at)}
                    {!n.is_read ? ' · Unread' : ''}
                  </p>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
