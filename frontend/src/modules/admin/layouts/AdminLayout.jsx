import React from 'react';
import { Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Globe,
  UserPlus,
  GitPullRequestDraft,
  Kanban,
  CalendarClock,
  Bell,
  BarChart3,
  Webhook,
  Settings,
  ScrollText,
  Mail,
  History,
  PlugZap,
  FileText,
  FileSpreadsheet,
  Package,
  ClipboardCheck,
  Briefcase,
  Receipt,
  CreditCard,
  ShieldCheck,
  ListChecks,
  Building2,
  Megaphone,
  LayoutTemplate,
  Send,
} from 'lucide-react';
import { AppShell } from '../../../components/ui/AppShell';
import { useAuth } from '../../../app/providers/AuthProvider';

export function AdminLayout() {
  const { unreadCount } = useAuth();

  const navItems = [
    { section: 'Dashboard' },
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { section: 'Leads & Customers' },
    { to: '/admin/leads', label: 'Leads', icon: UserPlus },
    { to: '/admin/customers', label: 'Customers', icon: Building2 },
    { to: '/admin/assignments', label: 'Lead Assignments', icon: GitPullRequestDraft },
    { to: '/admin/pipeline', label: 'Lead Stages', icon: Kanban },
    { to: '/admin/followups', label: 'Follow-ups', icon: CalendarClock },
    { section: 'Communication' },
    { to: '/admin/communication', label: 'Overview', icon: Mail, end: true },
    { to: '/admin/communication/email-templates', label: 'Email Templates', icon: Mail },
    { to: '/admin/communication/history', label: 'Email History', icon: History },
    { to: '/admin/communication/providers', label: 'Email Settings', icon: PlugZap },
    { to: '/admin/communication/reports', label: 'Communication Reports', icon: BarChart3 },
    { section: 'Email Marketing' },
    { to: '/admin/email-marketing', label: 'Campaign Overview', icon: BarChart3, end: true },
    { to: '/admin/email-marketing/campaigns', label: 'All Campaigns', icon: Megaphone, end: true },
    { to: '/admin/email-marketing/campaigns/new', label: 'Create Campaign', icon: Send },
    { to: '/admin/email-marketing/templates', label: 'Email Templates', icon: LayoutTemplate },
    { to: '/admin/email-marketing/lists', label: 'Contact Lists', icon: Users },
    { to: '/admin/email-marketing/settings', label: 'Sending Settings', icon: PlugZap },
    { section: 'Proposals & Quotations' },
    { to: '/admin/proposals/dashboard', label: 'Proposal Overview', icon: BarChart3 },
    { to: '/admin/proposals', label: 'All Proposals', icon: FileText, end: true },
    { to: '/admin/quotations', label: 'Quotations', icon: FileSpreadsheet },
    { to: '/admin/proposal-templates', label: 'Templates', icon: FileText },
    { to: '/admin/products-services', label: 'Products & Services', icon: Package },
    { to: '/admin/approvals', label: 'Pending Approvals', icon: ClipboardCheck },
    { section: 'Sales' },
    { to: '/admin/deals/dashboard', label: 'Sales Overview', icon: BarChart3 },
    { to: '/admin/deals/list', label: 'All Sales', icon: FileSpreadsheet },
    { to: '/admin/deals', label: 'Sales Stages', icon: Briefcase, end: true },
    { section: 'Billing & Invoices' },
    { to: '/admin/invoices/dashboard', label: 'Billing Overview', icon: BarChart3 },
    { to: '/admin/invoices', label: 'All Invoices', icon: Receipt, end: true },
    { to: '/admin/invoices/new', label: 'Create Invoice', icon: FileText },
    { section: 'Payments' },
    { to: '/admin/payments/dashboard', label: 'Payment Overview', icon: BarChart3 },
    { to: '/admin/payments', label: 'All Payments', icon: CreditCard, end: true },
    { to: '/admin/payments/record', label: 'Add Payment', icon: ListChecks },
    { section: 'Reports' },
    { to: '/admin/reports', label: 'Reports', icon: BarChart3 },
    { section: 'Settings' },
    { to: '/admin/websites', label: 'Websites', icon: Globe },
    { to: '/admin/users', label: 'Team & Users', icon: Users },
    { to: '/admin/integrations', label: 'Website Connections', icon: Webhook },
    { to: '/admin/notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
    { to: '/admin/activity-logs', label: 'Activity History', icon: ScrollText },
    { to: '/admin/settings', label: 'General Settings', icon: Settings },
    { to: '/admin/settings/invoices', label: 'Invoice Settings', icon: Receipt },
    { to: '/admin/settings/payments', label: 'Payment Settings', icon: CreditCard },
    { to: '/admin/settings/roles-permissions', label: 'Access Control', icon: ShieldCheck },
  ];

  return (
    <AppShell navItems={navItems} roleLabel="Admin" notificationsPath="/admin/notifications">
      <Outlet />
    </AppShell>
  );
}
