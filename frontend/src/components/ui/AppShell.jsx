import React, { useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { Menu, X, Bell, LogOut, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { UserAvatar } from './UserAvatar';
import { ThemeToggle } from './ThemeToggle';
import { ROLE_LABELS } from '../../constants/roles';
import { cn } from '../../utils/format';

export function AppShell({ navItems, roleLabel, notificationsPath, children }) {
  const { user, unreadCount, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const renderLinks = (isCollapsed = false) => (
    <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
      {navItems.map((item) => {
        if (item.section) {
          if (isCollapsed) return <div key={item.section} className="my-3 border-t border-slate-200/60 dark:border-white/10" />;
          return (
            <div key={item.section} className="px-3 pt-4 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
              {item.section}
            </div>
          );
        }
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-all duration-200 border border-transparent',
                isActive
                  ? 'liquid-nav-active'
                  : 'text-slate-600 hover:bg-white/55 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white',
                isCollapsed && 'justify-center px-2'
              )
            }
            title={isCollapsed ? item.label : undefined}
          >
            <Icon className="w-4 h-4 shrink-0" />
            {!isCollapsed && <span className="truncate flex-1">{item.label}</span>}
            {!isCollapsed && item.badge > 0 && (
              <span className="inline-flex items-center justify-center rounded-full bg-gradient-to-r from-indigo-500 to-sky-500 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-sm">
                {item.badge > 99 ? '99+' : item.badge}
              </span>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex text-slate-900 dark:text-slate-100">
      {/* Desktop Floating Liquid Glass Sidebar */}
      <aside
        className={cn(
          'hidden lg:flex flex-col liquid-glass rounded-2xl m-3 mr-0 transition-all duration-300 shrink-0 sticky top-3 h-[calc(100vh-1.5rem)] overflow-hidden',
          collapsed ? 'w-[74px]' : 'w-64'
        )}
      >
        <div className={cn('h-16 flex items-center border-b border-white/40 dark:border-white/10 px-4 gap-2.5 shrink-0', collapsed && 'justify-center px-2')}>
          <div
            className={cn(
              'flex items-center justify-center rounded-xl shadow-sm ring-1 ring-slate-200/60 shrink-0',
              collapsed ? 'p-1 w-11 h-9' : 'px-2.5 py-1.5'
            )}
            style={{ backgroundColor: 'rgba(255, 255, 255, 0.96)' }}
          >
            <img
              src="/logo.webp"
              alt="BER Services"
              className={cn('object-contain', collapsed ? 'h-6 w-auto' : 'h-8 w-auto')}
            />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">CRM</p>
              <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate">{roleLabel || ROLE_LABELS[user?.role]}</p>
            </div>
          )}
        </div>

        {renderLinks(collapsed)}

        <div className="border-t border-white/40 dark:border-white/10 p-3 shrink-0">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className={cn(
              'w-full flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-500 hover:bg-white/55 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white cursor-pointer transition-all',
              collapsed && 'justify-center px-2'
            )}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            {!collapsed && <span>Collapse sidebar</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Liquid Glass Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/45 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-72 max-w-[82vw] liquid-glass-strong h-full flex flex-col">
            <div className="h-16 flex items-center justify-between border-b border-white/40 dark:border-white/10 px-4">
              <div className="flex items-center gap-2.5">
                <div
                  className="px-2.5 py-1.5 rounded-xl shadow-sm ring-1 ring-slate-200/60 flex items-center"
                  style={{ backgroundColor: 'rgba(255, 255, 255, 0.96)' }}
                >
                  <img
                    src="/logo.webp"
                    alt="BER Services"
                    className="h-8 w-auto object-contain"
                  />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">CRM</p>
                  <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{roleLabel || ROLE_LABELS[user?.role]}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-xl text-slate-500 hover:bg-white/50 dark:hover:bg-white/10"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderLinks(false)}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 liquid-glass rounded-2xl mx-3 mt-3 px-4 sm:px-5 flex items-center justify-between gap-4 sticky top-3 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl text-slate-600 hover:bg-white/55 dark:text-slate-300 dark:hover:bg-white/10"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="hidden sm:inline-flex items-center rounded-full liquid-glass-subtle px-3 py-1 text-xs font-medium text-slate-700 dark:text-slate-200">
              {roleLabel || ROLE_LABELS[user?.role]} Workspace
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <ThemeToggle />

            {notificationsPath && (
              <button
                type="button"
                onClick={() => navigate(notificationsPath)}
                className="relative p-2 rounded-xl text-slate-600 hover:bg-white/55 dark:text-slate-300 dark:hover:bg-white/10 cursor-pointer transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow-sm">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
            )}

            <div className="flex items-center gap-2.5 pl-2.5 border-l border-slate-300/50 dark:border-white/15">
              <UserAvatar name={user?.name} size="sm" />
              <div className="hidden md:block text-left leading-tight">
                <p className="text-xs font-semibold text-slate-900 dark:text-white max-w-[140px] truncate">{user?.name}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-[140px] truncate">{user?.email}</p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="p-2 rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-500/20 dark:hover:text-red-300 cursor-pointer transition-colors"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-5 lg:p-6 max-w-[1600px] w-full mx-auto">
          <div key={location.pathname} className="liquid-route-enter">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
