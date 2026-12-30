import React from 'react';
import { Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  UserPlus,
  CalendarClock,
  Kanban,
  Activity,
  Bell,
  FileText,
  FileSpreadsheet,
  Receipt,
  Building2,
  Mail,
  History,
  Briefcase,
  CreditCard,
  BarChart3,
  ListChecks,
} from 'lucide-react';
import { AppShell } from '../../../components/ui/AppShell';
import { useAuth } from '../../../app/providers/AuthProvider';

export function SalespersonLayout() {
  const { unreadCount, hasPermission } = useAuth();

  const navItems = [
    { section: 'Dashboard' },
    { to: '/sales', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { section: 'Leads & Customers' },
    { to: '/sales/leads', label: 'My Leads', icon: UserPlus },
    { to: '/sales/clients', label: 'My Customers', icon: Building2 },
    { to: '/sales/followups', label: 'My Follow-ups', icon: CalendarClock },
    { to: '/sales/pipeline', label: 'Lead Stages', icon: Kanban },
    { to: '/sales/activities', label: 'Activity History', icon: Activity },
    { section: 'Communication' },
    { to: '/sales/communication/history', label: 'My Emails', icon: History },
    { to: '/sales/communication/email-templates', label: 'Email Templates', icon: Mail },
    { to: '/sales/notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
    { section: 'Proposals & Quotations' },
    { to: '/sales/proposals', label: 'My Proposals', icon: FileText, end: true },
    { to: '/sales/quotes', label: 'Quotations', icon: FileSpreadsheet },
    { to: '/sales/proposal-templates', label: 'Templates', icon: FileText },
    ...(hasPermission('deals.view')
      ? [
          { section: 'Sales' },
          ...(hasPermission('deals.view_reports') ? [{ to: '/sales/deals/dashboard', label: 'Sales Overview', icon: BarChart3 }] : []),
          { to: '/sales/deals/list', label: 'My Sales', icon: FileSpreadsheet },
          { to: '/sales/deals', label: 'Sales Stages', icon: Briefcase, end: true },
        ]
      : []),
    ...(hasPermission('invoices.view')
      ? [
          { section: 'Billing & Invoices' },
          ...(hasPermission('invoices.view_reports') ? [{ to: '/sales/invoices/dashboard', label: 'Billing Overview', icon: BarChart3 }] : []),
          { to: '/sales/invoices', label: 'My Invoices', icon: Receipt, end: true },
          ...(hasPermission('invoices.create') ? [{ to: '/sales/invoices/new', label: 'Create Invoice', icon: FileText }] : []),
        ]
      : []),
    ...(hasPermission('payments.view')
      ? [
          { section: 'Payments' },
          ...(hasPermission('payments.view_reports') ? [{ to: '/sales/payments/dashboard', label: 'Payment Overview', icon: BarChart3 }] : []),
          { to: '/sales/payments', label: 'My Payments', icon: CreditCard, end: true },
          ...(hasPermission('payments.record') ? [{ to: '/sales/payments/record', label: 'Add Payment', icon: ListChecks }] : []),
        ]
      : []),
  ];

  return (
    <AppShell navItems={navItems} roleLabel="Salesperson" notificationsPath="/sales/notifications">
      <Outlet />
    </AppShell>
  );
}
