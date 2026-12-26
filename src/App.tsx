import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Camera,
  ClipboardList,
  Globe2,
  LogOut,
  MapPin,
  Menu,
  Navigation,
  Radio,
  Route,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, setAuthToken, subscribeRealtimeEvents } from './lib/api';
import { AuthUser, NotificationItem, PublicCentre, RegionStat } from './types';
import { BrandLogo } from './components/BrandLogo';
import { LandingPage } from './components/LandingPage';
import { FieldVisitPage } from './components/FieldVisitPage';
import { AuthModal } from './components/AuthModal';
import { CreatorDashboard } from './components/CreatorDashboard';
import { HeadDashboard } from './components/HeadDashboard';
import { UserDashboard } from './components/UserDashboard';
import { DriverTaskInterface } from './components/DriverTaskInterface';

interface NavItem {
  id: string;
  label: string;
  icon: typeof BarChart3;
}

function getNavForRole(role: AuthUser['role']): NavItem[] {
  if (role === 'creator') {
    return [
      { id: 'overview', label: 'Analytics Overview', icon: BarChart3 },
      { id: 'reports', label: 'All Waste Reports', icon: ClipboardList },
      { id: 'live-locations', label: 'Live Location Monitoring', icon: Radio },
      { id: 'satellite', label: 'Satellite Monitoring', icon: Globe2 },
      { id: 'centres', label: 'Collection Centres', icon: Building2 },
      { id: 'users', label: 'Users & Heads', icon: Users },
      { id: 'regions', label: 'Regions & Fleet', icon: MapPin },
      { id: 'notifications', label: 'Notifications', icon: Bell },
    ];
  }
  if (role === 'head') {
    return [
      { id: 'overview', label: 'Area Overview', icon: BarChart3 },
      { id: 'reports', label: 'Dispatch & Verify', icon: ClipboardList },
      { id: 'satellite', label: 'Satellite Monitoring', icon: Globe2 },
      { id: 'centre', label: 'My Collection Centre', icon: Building2 },
      { id: 'notifications', label: 'Notifications', icon: Bell },
    ];
  }
  if (role === 'driver') {
    return [
      { id: 'tasks', label: 'Assigned Pickups', icon: Truck },
      { id: 'notifications', label: 'Notifications', icon: Bell },
    ];
  }
  return [
    { id: 'overview', label: 'My Area Overview', icon: BarChart3 },
    { id: 'report', label: 'Report Waste', icon: Camera },
    { id: 'my-reports', label: 'My Reports', icon: ClipboardList },
    { id: 'route-map', label: 'Route Map', icon: Route },
    { id: 'live-location', label: 'Share Live Location', icon: Navigation },
    { id: 'notifications', label: 'Notifications', icon: Bell },
  ];
}

function roleLabel(role: AuthUser['role']): string {
  if (role === 'creator') return 'Super Admin';
  if (role === 'head') return 'Head · DWCC Manager';
  if (role === 'driver') return 'Driver · Restricted Tasks';
  return 'Public User';
}

export default function App() {
  const [view, setView] = useState<'landing' | 'field-visit' | 'app'>('landing');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authPresetEmail, setAuthPresetEmail] = useState<string | undefined>(undefined);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [regions, setRegions] = useState<RegionStat[]>([]);
  const [publicCentres, setPublicCentres] = useState<PublicCentre[]>([]);
  const [activeCentres, setActiveCentres] = useState<number>(3);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [realtimeTick, setRealtimeTick] = useState(0);

  const loadPublicOverview = useCallback(async () => {
    try {
      const [overviewRes, centresRes] = await Promise.all([
        apiRequest<{ regions: RegionStat[]; activeCentres: number }>('/api/public/overview'),
        apiRequest<{ centres: PublicCentre[] }>('/api/public/centres'),
      ]);
      setRegions(overviewRes.regions);
      setActiveCentres(overviewRes.activeCentres);
      setPublicCentres(centresRes.centres);
    } catch {
      // handled gracefully
    }
  }, []);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await apiRequest<{ notifications: NotificationItem[] }>('/api/notifications');
      setNotifications(res.notifications);
    } catch {
      // ignore if unauthenticated
    }
  }, []);

  useEffect(() => {
    loadPublicOverview();
  }, [loadPublicOverview]);

  useEffect(() => {
    if (user) {
      loadNotifications();
    }
  }, [user, activeTab, loadNotifications]);

  // Real-time Server-Sent Events subscription for instant cross-dashboard updates
  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeRealtimeEvents((eventName) => {
      if (
        eventName === 'report:created' ||
        eventName === 'report:updated' ||
        eventName === 'assignment:updated' ||
        eventName === 'location:updated' ||
        eventName === 'notification:created'
      ) {
        setRealtimeTick((t) => t + 1);
        loadNotifications();
        loadPublicOverview();
      }
    });
    return () => unsubscribe();
  }, [user, loadNotifications, loadPublicOverview]);

  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const handleOpenAuth = (presetEmail?: string) => {
    setAuthPresetEmail(presetEmail);
    setAuthModalOpen(true);
  };

  const handleAuthenticated = (authedUser: AuthUser) => {
    setUser(authedUser);
    setAuthModalOpen(false);
    setActiveTab(authedUser.role === 'driver' ? 'tasks' : 'overview');
    setView('app');
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
    setNotifications([]);
    setView('landing');
    setMobileMenuOpen(false);
  };

  const handleMarkAllRead = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' });
      loadNotifications();
    } catch {
      // ignore
    }
  };

  const refreshGlobal = () => {
    loadPublicOverview();
    loadNotifications();
    setRealtimeTick((t) => t + 1);
  };

  const quotaBanner = mapsQuotaExceeded ? (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  if (view === 'field-visit') {
    return (
      <>
        {quotaBanner}
        <FieldVisitPage
          onBack={() => setView(user ? 'app' : 'landing')}
          onOpenAuth={() => (user ? setView('app') : handleOpenAuth())}
        />
        {authModalOpen && (
          <AuthModal
            initialEmail={authPresetEmail}
            regions={regions}
            centres={publicCentres}
            onClose={() => setAuthModalOpen(false)}
            onAuthenticated={handleAuthenticated}
          />
        )}
      </>
    );
  }

  if (view === 'landing' || !user) {
    return (
      <>
        {quotaBanner}
        <LandingPage
          regions={regions}
          activeCentres={activeCentres}
          onOpenAuth={handleOpenAuth}
          onOpenFieldVisit={() => setView('field-visit')}
        />
        {authModalOpen && (
          <AuthModal
            initialEmail={authPresetEmail}
            regions={regions}
            centres={publicCentres}
            onClose={() => setAuthModalOpen(false)}
            onAuthenticated={handleAuthenticated}
          />
        )}
      </>
    );
  }

  const navItems = getNavForRole(user.role);
  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const activeNavLabel = navItems.find((i) => i.id === activeTab)?.label || 'Workspace';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0B261C] text-white">
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
        <button
          type="button"
          onClick={() => setView('landing')}
          className="cursor-pointer whitespace-nowrap"
        >
          <BrandLogo variant="light" size="sm" />
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-white/75 hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-5 py-4 border-b border-white/10">
        <p className="text-xs font-semibold text-white truncate">{user.name}</p>
        <p className="text-[11px] font-mono text-emerald-300 mt-0.5 truncate">
          {roleLabel(user.role)}
          {user.centre_name ? ` · ${user.centre_name}` : ''}
        </p>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-emerald-600 text-white font-semibold'
                  : 'text-[#CBE0D6] hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 truncate">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'notifications' && unreadCount > 0 && (
                <span className="font-mono text-[11px] font-semibold text-emerald-200">{unreadCount}</span>
              )}
            </button>
          );
        })}

        <div className="pt-4 mt-4 border-t border-white/10">
          <button
            type="button"
            onClick={() => {
              setView('field-visit');
              setMobileMenuOpen(false);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-medium text-[#CBE0D6] hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>Field Visit Insights</span>
          </button>
        </div>
      </nav>

      <div className="p-3 border-t border-white/10 space-y-1">
        <button
          type="button"
          onClick={() => handleOpenAuth()}
          className="w-full text-left px-3 py-2 rounded-lg text-xs text-emerald-300 hover:bg-white/10 cursor-pointer"
        >
          Switch Demo Role Account
        </button>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-[#CBE0D6] hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F6F9F7] text-[#141D19]">
      {quotaBanner}

      <div className="flex min-h-screen">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">{sidebarContent}</aside>

        {/* Mobile Slide-Over Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="w-64 h-full shadow-xl">{sidebarContent}</div>
            <div className="flex-1 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
          </div>
        )}

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 flex flex-col">
          <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-[#DDE7E1] px-4 sm:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 rounded-lg text-[#141D19] hover:bg-[#EDF3EF] cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="text-xs sm:text-sm text-[#54685E] truncate">
                <span className="font-semibold text-[#0B261C]">{roleLabel(user.role)}</span>
                <span className="mx-2">/</span>
                <span className="text-[#141D19] font-medium">{activeNavLabel}</span>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('notifications')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#2E3C35] hover:bg-[#EDF3EF] rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Bell className="w-4 h-4 text-emerald-700" />
                <span className="hidden sm:inline">Alerts</span>
                {unreadCount > 0 && <span className="font-mono font-semibold text-emerald-800">({unreadCount})</span>}
              </button>
              <button
                type="button"
                onClick={() => handleOpenAuth()}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0B261C] hover:bg-[#11382A] rounded-lg cursor-pointer whitespace-nowrap"
              >
                Switch Role
              </button>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
            {user.role === 'creator' && (
              <CreatorDashboard
                user={user}
                activeTab={activeTab}
                regions={regions}
                notifications={notifications}
                realtimeTick={realtimeTick}
                onRefreshGlobal={refreshGlobal}
                onMarkAllRead={handleMarkAllRead}
              />
            )}
            {user.role === 'head' && (
              <HeadDashboard
                user={user}
                activeTab={activeTab}
                regions={regions}
                notifications={notifications}
                realtimeTick={realtimeTick}
                onRefreshGlobal={refreshGlobal}
                onMarkAllRead={handleMarkAllRead}
              />
            )}
            {user.role === 'user' && (
              <UserDashboard
                user={user}
                activeTab={activeTab}
                regions={regions}
                centres={publicCentres}
                notifications={notifications}
                realtimeTick={realtimeTick}
                onRefreshGlobal={refreshGlobal}
                onMarkAllRead={handleMarkAllRead}
                onSwitchTab={setActiveTab}
              />
            )}
            {user.role === 'driver' && (
              <DriverTaskInterface
                user={user}
                activeTab={activeTab}
                notifications={notifications}
                realtimeTick={realtimeTick}
                onRefreshGlobal={refreshGlobal}
                onMarkAllRead={handleMarkAllRead}
              />
            )}
          </main>
        </div>
      </div>

      {authModalOpen && (
        <AuthModal
          initialEmail={authPresetEmail}
          regions={regions}
          centres={publicCentres}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={handleAuthenticated}
        />
      )}
    </div>
  );
}
