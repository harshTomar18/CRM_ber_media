import React from 'react';
import { Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  Globe,
  Users,
  UserPlus,
  GitPullRequestDraft,
  Kanban,
  CalendarClock,
  BarChart3,
  Bell,
  Mail,
  History,
  FileText,
  FileSpreadsheet,
  Package,
  ClipboardCheck,
  Briefcase,
  Receipt,
  CreditCard,
  ListChecks,
  Building2,
  Megaphone,
  LayoutTemplate,
  Send,
  PlugZap,
} from 'lucide-react';
import { AppShell } from '../../../components/ui/AppShell';
import { useAuth } from '../../../app/providers/AuthProvider';

export function ManagerLayout() {
  const { unreadCount, hasPermission } = useAuth();

  const navItems = [
    { section: 'Dashboard' },
    { to: '/manager', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { section: 'Leads & Customers' },
    { to: '/manager/leads', label: 'Team Leads', icon: UserPlus },
    { to: '/manager/customers', label: 'Customers', icon: Building2 },
    { to: '/manager/assignments', label: 'Lead Assignments', icon: GitPullRequestDraft },
    { to: '/manager/pipeline', label: 'Lead Stages', icon: Kanban },
    { to: '/manager/followups', label: 'Follow-ups', icon: CalendarClock },
    { to: '/manager/websites', label: 'Managed Websites', icon: Globe },
    { to: '/manager/team', label: 'Team Members', icon: Users },
    { section: 'Communication' },
    { to: '/manager/communication/email-templates', label: 'Email Templates', icon: Mail },
    { to: '/manager/communication/history', label: 'Team Emails', icon: History },
    { to: '/manager/notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
    ...(hasPermission('email_marketing.view')
      ? [
          { section: 'Email Marketing' },
          { to: '/manager/email-marketing', label: 'Campaign Overview', icon: BarChart3, end: true },
          { to: '/manager/email-marketing/campaigns', label: 'All Campaigns', icon: Megaphone, end: true },
          ...(hasPermission('email_marketing.create') ? [{ to: '/manager/email-marketing/campaigns/new', label: 'Create Campaign', icon: Send }] : []),
          { to: '/manager/email-marketing/templates', label: 'Email Templates', icon: LayoutTemplate },
          { to: '/manager/email-marketing/lists', label: 'Contact Lists', icon: Users },
          ...(hasPermission('email_marketing.manage_settings') ? [{ to: '/manager/email-marketing/settings', label: 'Sending Settings', icon: PlugZap }] : []),
        ]
      : []),
    { section: 'Proposals & Quotations' },
    { to: '/manager/proposals/dashboard', label: 'Proposal Overview', icon: BarChart3 },
    { to: '/manager/proposals', label: 'Team Proposals', icon: FileText, end: true },
    { to: '/manager/quotations', label: 'Quotations', icon: FileSpreadsheet },
    { to: '/manager/proposal-templates', label: 'Templates', icon: FileText },
    { to: '/manager/products-services', label: 'Products & Services', icon: Package },
    { to: '/manager/approvals', label: 'Pending Approvals', icon: ClipboardCheck },
    ...(hasPermission('deals.view')
      ? [
          { section: 'Sales' },
          ...(hasPermission('deals.view_reports') ? [{ to: '/manager/deals/dashboard', label: 'Sales Overview', icon: BarChart3 }] : []),
          { to: '/manager/deals/list', label: 'All Sales', icon: FileSpreadsheet },
          { to: '/manager/deals', label: 'Sales Stages', icon: Briefcase, end: true },
        ]
      : []),
    ...(hasPermission('invoices.view')
      ? [
          { section: 'Billing & Invoices' },
          ...(hasPermission('invoices.view_reports') ? [{ to: '/manager/invoices/dashboard', label: 'Billing Overview', icon: BarChart3 }] : []),
          { to: '/manager/invoices', label: 'All Invoices', icon: Receipt, end: true },
          ...(hasPermission('invoices.create') ? [{ to: '/manager/invoices/new', label: 'Create Invoice', icon: FileText }] : []),
        ]
      : []),
    ...(hasPermission('payments.view')
      ? [
          { section: 'Payments' },
          ...(hasPermission('payments.view_reports') ? [{ to: '/manager/payments/dashboard', label: 'Payment Overview', icon: BarChart3 }] : []),
          { to: '/manager/payments', label: 'All Payments', icon: CreditCard, end: true },
          ...(hasPermission('payments.record') ? [{ to: '/manager/payments/record', label: 'Add Payment', icon: ListChecks }] : []),
        ]
      : []),
    { section: 'Reports' },
    { to: '/manager/reports', label: 'Team Reports', icon: BarChart3 },
  ];

  return (
    <AppShell navItems={navItems} roleLabel="Sales Manager" notificationsPath="/manager/notifications">
      <Outlet />
    </AppShell>
  );
}
