import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell, LogOut, Menu, X, CheckCircle2, Clock,
  Home, Receipt, Package, CalendarClock, ShoppingBag, Truck, Users, FileText, BarChart3, Settings, Cross,
  FileScan, SearchCheck, TrendingDown, AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../lib/api.js';

const topNavItems = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/billing', label: 'Billing', icon: Receipt },
  { to: '/inventory', label: 'Inventory', icon: Package },
  { to: '/customers', label: 'Customers', icon: Users },
  { to: '/reports', label: 'Reports', icon: FileText },
];

const navItems = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/billing', label: 'Billing', icon: Receipt },
  { to: '/inventory', label: 'Inventory', icon: Package },
  { to: '/customers', label: 'Customers', icon: Users },
  { to: '/reports', label: 'Reports', icon: FileText },
  { to: '/prescription-translator', label: 'Rx Translator', icon: FileScan },
  { to: '/medicine-finder', label: 'Med Finder', icon: SearchCheck },
  { to: '/analytics?tab=expiry-loss', label: 'Expiry Loss', icon: TrendingDown },
  { to: '/analytics?tab=stockout', label: 'Stockouts', icon: AlertCircle },
  { to: '/expiry', label: 'Expiry', icon: CalendarClock },
  { to: '/purchases', label: 'Purchases', icon: ShoppingBag },
  { to: '/suppliers', label: 'Suppliers', icon: Truck },
  { to: '/history', label: 'History', icon: FileText },
  { to: '/analytics', label: 'P&L', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export default function Layout() {
  const { user, store, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  async function loadNotifications() {
    try {
      const data = await api('/notifications');
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // ignore transient error
    }
  }

  useEffect(() => {
    loadNotifications();
    const timer = setInterval(loadNotifications, 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'F2') {
        e.preventDefault();
        navigate('/billing');
      } else if (e.key === 'F3') {
        e.preventDefault();
        navigate('/billing?scan=1');
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate]);

  async function updateNotifStatus(id, status) {
    await api(`/notifications/${id}/status`, { method: 'PATCH', body: { status, snoozeHours: 24 } });
    loadNotifications();
  }

  async function markAllRead() {
    await api('/notifications/mark-all-read', { method: 'POST' });
    loadNotifications();
  }

  async function requestPushPermission() {
    if (!('Notification' in window)) return;
    const perm = await Notification.requestPermission();
    if (perm === 'granted' && notifications.length > 0) {
      new Notification('KYSA Alerts Enabled', {
        body: `You have ${unreadCount} active pharmacy alerts.`,
      });
    }
  }

  const initials = (user?.full_name || 'YS')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="relative h-screen flex flex-col overflow-hidden bg-transparent text-[#111827]">
      {/* Floating Aqua-White App Bar */}
      <div className="relative px-3 lg:px-6 pt-3 shrink-0 z-30">
        <header className="h-15 glass-bar rounded-2xl px-4 lg:px-5 flex items-center justify-between gap-4 max-w-[1440px] mx-auto">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => navigate('/')}
              className="flex items-center gap-2.5 shrink-0"
            >
              <div className="w-9 h-9 rounded-xl bg-[#159B91] flex items-center justify-center shadow-xs">
                <Cross className="w-5 h-5 text-white" strokeWidth={2.6} />
              </div>
              <div className="text-left">
                <div className="font-extrabold text-[#111827] text-base leading-none tracking-[0.12em] uppercase">
                  KYSA
                </div>
                <div className="text-[10px] font-semibold text-[#52647A] leading-tight">
                  Pharmacy OS
                </div>
              </div>
            </button>

            <div className="hidden sm:flex items-center gap-2 pl-3 border-l border-[#DCE9EA] text-xs text-[#52647A]">
              <span className="w-2 h-2 rounded-full bg-[#159B91]" />
              <span className="truncate max-w-[190px] font-semibold text-[#111827]">{store?.name || 'Pharmacy'}</span>
            </div>
          </div>

          {/* Desktop Module Strip */}
          <nav className="hidden xl:flex items-center gap-1">
            {topNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                      isActive
                        ? 'bg-[#159B91] text-white shadow-xs'
                        : 'text-[#52647A] hover:text-[#111827] hover:bg-[#E7F4F4]'
                    }`
                  }
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold text-[#52647A] hover:text-[#111827] hover:bg-[#E7F4F4]"
            >
              Modules
            </button>
          </nav>

          <div className="flex items-center gap-2">
            <button
              onClick={() => { setNotifOpen(!notifOpen); loadNotifications(); }}
              className="relative p-2.5 rounded-xl bg-white border border-[#DCE9EA] hover:border-[#159B91] text-[#159B91] transition-colors"
              title="Notification Centre"
            >
              <Bell className="w-5 h-5" strokeWidth={2.4} />
              {unreadCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-[#159B91] text-white text-[10px] font-extrabold flex items-center justify-center">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#E7F4F4] border border-[#DCE9EA] text-xs font-bold text-[#111827]">
              {initials}
            </div>

            <button
              onClick={() => setMobileMenuOpen(true)}
              className="xl:hidden p-2.5 rounded-xl bg-white border border-[#DCE9EA] text-[#159B91] hover:border-[#159B91]"
              title="All Modules"
            >
              <Menu className="w-5 h-5" strokeWidth={2.4} />
            </button>

            <button
              onClick={() => { logout(); navigate('/auth'); }}
              className="hidden sm:inline-flex p-2.5 rounded-xl bg-white border border-[#DCE9EA] hover:border-red-400 text-[#52647A] hover:text-red-600 transition-colors"
              title={`Sign Out (${user?.full_name || ''})`}
            >
              <LogOut className="w-5 h-5" strokeWidth={2.3} />
            </button>
          </div>
        </header>
      </div>

      {/* Scrollable App Workspace */}
      <main className="relative z-10 flex-1 overflow-y-auto">
        <div className="min-h-full flex flex-col w-full max-w-[1440px] mx-auto px-4 lg:px-8 py-5 pb-24 md:pb-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname + location.search}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="flex-1 flex flex-col"
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {/* Mobile Bottom App Tab Bar */}
      <nav className="md:hidden shrink-0 h-17 glass-bar border-t border-[#DCE9EA] grid grid-cols-5 items-center px-1 z-30">
        {[
          { to: '/', label: 'Home', icon: Home, end: true },
          { to: '/billing', label: 'Billing', icon: Receipt },
          { to: '/inventory', label: 'Inventory', icon: Package },
          { to: '/expiry', label: 'Expiry', icon: CalendarClock },
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.end}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-1 py-1 text-[10px] font-bold ${
                  isActive ? 'text-[#159B91]' : 'text-[#52647A]'
                }`
              }
            >
              <Icon className="w-6 h-6" strokeWidth={2.4} />
              <span>{tab.label}</span>
            </NavLink>
          );
        })}
        <button
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-1 py-1 text-[10px] font-bold text-[#159B91]"
        >
          <Menu className="w-6 h-6" strokeWidth={2.4} />
          <span>Modules</span>
        </button>
      </nav>

      {/* App Switcher Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-[#111827]/30 backdrop-blur-xs" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-80 bg-[#F7FBFB] border-l border-[#DCE9EA] h-full flex flex-col z-10 shadow-2xl">
            <div className="h-15 flex items-center justify-between px-4 border-b border-[#DCE9EA]">
              <span className="font-extrabold text-[#111827] tracking-[0.14em] uppercase text-sm">KYSA MODULES</span>
              <button onClick={() => setMobileMenuOpen(false)} className="p-1.5 rounded-lg text-[#52647A] hover:bg-[#E7F4F4]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-4 py-3 border-b border-[#DCE9EA] bg-[#E7F4F4]/60">
              <p className="text-xs font-bold text-[#111827] truncate">{store?.name}</p>
              <p className="text-[11px] text-[#52647A] truncate">{user?.full_name} • {user?.role}</p>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 grid grid-cols-2 gap-2.5 content-start">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex flex-col items-center justify-center gap-2 p-3.5 rounded-2xl text-xs font-bold border transition-all ${
                        isActive
                          ? 'bg-[#159B91] text-white border-[#159B91] shadow-sm'
                          : 'bg-white text-[#111827] border-[#DCE9EA] hover:border-[#159B91]'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon className={`w-6 h-6 ${isActive ? 'text-white' : 'text-[#159B91]'}`} strokeWidth={2.4} />
                        <span>{item.label}</span>
                      </>
                    )}
                  </NavLink>
                );
              })}
            </nav>
            <div className="p-3 border-t border-[#DCE9EA]">
              <button
                onClick={() => { logout(); navigate('/auth'); }}
                className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-sm font-bold text-red-600 bg-white border border-[#DCE9EA] hover:border-red-400"
              >
                <LogOut className="w-5 h-5" /> Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Notification Centre Drawer */}
      {notifOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-[#111827]/30 backdrop-blur-xs" onClick={() => setNotifOpen(false)} />
          <div className="relative w-full max-w-md bg-[#F7FBFB] border-l border-[#DCE9EA] h-full shadow-2xl flex flex-col z-10">
            <div className="p-4 border-b border-[#DCE9EA] flex items-center justify-between bg-white">
              <div>
                <h2 className="font-bold text-[#111827]">Notification Centre</h2>
                <p className="text-xs text-[#52647A]">{unreadCount} unread alerts</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={requestPushPermission}
                  className="text-xs px-2.5 py-1.5 rounded-lg bg-[#159B91]/10 border border-[#159B91]/30 text-[#159B91] hover:bg-[#159B91]/20 font-semibold"
                >
                  Enable Push
                </button>
                <button
                  onClick={markAllRead}
                  className="text-xs px-2.5 py-1.5 rounded-lg bg-[#E7F4F4] border border-[#DCE9EA] text-[#111827] font-semibold"
                >
                  Mark Read
                </button>
                <button onClick={() => setNotifOpen(false)} className="p-1.5 rounded-lg text-[#52647A] hover:bg-[#E7F4F4]">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {notifications.length === 0 ? (
                <div className="text-center py-12 text-[#52647A] text-sm">
                  All clear. No active alerts.
                </div>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`p-3.5 rounded-2xl border text-sm bg-white transition-colors ${
                      n.status === 'resolved'
                        ? 'opacity-55 border-[#DCE9EA]'
                        : n.severity === 'critical'
                          ? 'border-red-300'
                          : n.severity === 'warning'
                            ? 'border-amber-300'
                            : 'border-[#DCE9EA]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-[#111827]">{n.title}</span>
                      <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-[#E7F4F4] text-[#52647A] border border-[#DCE9EA]">
                        {n.status}
                      </span>
                    </div>
                    <p className="text-xs text-[#52647A] mt-1">{n.message}</p>
                    {n.status !== 'resolved' && (
                      <div className="flex items-center gap-2 mt-2.5">
                        <button
                          onClick={() => updateNotifStatus(n.id, 'snoozed')}
                          className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-[#F7FBFB] border border-[#DCE9EA] text-[#52647A] font-semibold"
                        >
                          <Clock className="w-3.5 h-3.5 text-[#159B91]" /> Snooze 24h
                        </button>
                        <button
                          onClick={() => updateNotifStatus(n.id, 'resolved')}
                          className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-[#159B91]/10 border border-[#159B91]/30 text-[#159B91] font-semibold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Resolve
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
