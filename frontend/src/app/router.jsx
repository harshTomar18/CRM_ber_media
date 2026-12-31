import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './providers/AuthProvider';
import { ROLES, ROLE_HOME } from '../constants/roles';
import { PageLoader } from '../components/feedback/LoadingSkeleton';

import { LoginPage } from '../modules/auth/pages/LoginPage';

import { AdminLayout } from '../modules/admin/layouts/AdminLayout';
import { AdminDashboard } from '../modules/admin/pages/AdminDashboard';
import { UserManagement } from '../modules/admin/pages/UserManagement';
import { WebsiteManagement } from '../modules/admin/pages/WebsiteManagement';
import { IntegrationsPage } from '../modules/admin/pages/IntegrationsPage';
import { SettingsPage } from '../modules/admin/pages/SettingsPage';
import { ActivityLogsPage } from '../modules/admin/pages/ActivityLogsPage';
import { ReportsPage } from '../modules/admin/pages/ReportsPage';

import { ManagerLayout } from '../modules/sales-manager/layouts/ManagerLayout';
import { ManagerDashboard } from '../modules/sales-manager/pages/ManagerDashboard';
import { ManagedWebsites } from '../modules/sales-manager/pages/ManagedWebsites';
import { TeamManagement } from '../modules/sales-manager/pages/TeamManagement';

import { SalespersonLayout } from '../modules/salesperson/layouts/SalespersonLayout';
import { SalespersonDashboard } from '../modules/salesperson/pages/SalespersonDashboard';
import { ActivitiesPage } from '../modules/salesperson/pages/ActivitiesPage';

import { LeadsView } from '../modules/shared/pages/LeadsView';
import { LeadDetailView } from '../modules/shared/pages/LeadDetailView';
import { LeadAssignmentsView } from '../modules/shared/pages/LeadAssignmentsView';
import { PipelineView } from '../modules/shared/pages/PipelineView';
import { FollowUpsView } from '../modules/shared/pages/FollowUpsView';
import { NotificationsView } from '../modules/shared/pages/NotificationsView';
import { Phase2PlaceholderPage } from '../modules/shared/pages/Phase2PlaceholderPage';
import { EmailTemplatesPage } from '../modules/shared/communication/EmailTemplatesPage';
import { CommunicationHistoryPage } from '../modules/shared/communication/CommunicationHistoryPage';
import { CommunicationOverviewPage } from '../modules/admin/communication/CommunicationOverviewPage';
import { ProviderSettingsPage } from '../modules/admin/communication/ProviderSettingsPage';
import { CommunicationReportsPage } from '../modules/admin/communication/CommunicationReportsPage';
import { ProposalDashboardPage } from '../modules/proposals/pages/ProposalDashboardPage';
import { ProductsServicesPage } from '../modules/proposals/pages/ProductsServicesPage';
import { ProposalsListPage } from '../modules/proposals/pages/ProposalsListPage';
import { ProposalEditorPage } from '../modules/proposals/pages/ProposalEditorPage';
import { ProposalDetailPage } from '../modules/proposals/pages/ProposalDetailPage';
import { QuotationsPage } from '../modules/proposals/pages/QuotationsPage';
import { ProposalTemplatesPage } from '../modules/proposals/pages/ProposalTemplatesPage';
import { PendingApprovalsPage } from '../modules/proposals/pages/PendingApprovalsPage';
import { PublicProposalPage } from '../modules/proposals/pages/PublicProposalPage';
import { DealDashboardPage } from '../modules/deals/pages/DealDashboardPage';
import { DealPipelinePage } from '../modules/deals/pages/DealPipelinePage';
import { DealDetailPage } from '../modules/deals/pages/DealDetailPage';
import { InvoiceDashboardPage } from '../modules/invoices/pages/InvoiceDashboardPage';
import { InvoicesListPage } from '../modules/invoices/pages/InvoicesListPage';
import { InvoiceEditorPage } from '../modules/invoices/pages/InvoiceEditorPage';
import { InvoiceDetailPage } from '../modules/invoices/pages/InvoiceDetailPage';
import { PaymentDashboardPage } from '../modules/payments/pages/PaymentDashboardPage';
import { PaymentsListPage } from '../modules/payments/pages/PaymentsListPage';
import { RecordPaymentPage } from '../modules/payments/pages/RecordPaymentPage';
import { PaymentDetailPage } from '../modules/payments/pages/PaymentDetailPage';
import { InvoiceSettingsPage } from '../modules/settings/pages/InvoiceSettingsPage';
import { PaymentSettingsPage } from '../modules/settings/pages/PaymentSettingsPage';
import { RolesPermissionsPage } from '../modules/settings/pages/RolesPermissionsPage';
import { CustomersListPage } from '../modules/customers/pages/CustomersListPage';
import { CustomerDetailPage } from '../modules/customers/pages/CustomerDetailPage';
import { MarketingOverviewPage } from '../modules/email-marketing/pages/MarketingOverviewPage';
import { CampaignsListPage } from '../modules/email-marketing/pages/CampaignsListPage';
import { CampaignWizardPage } from '../modules/email-marketing/pages/CampaignWizardPage';
import { CampaignReportPage } from '../modules/email-marketing/pages/CampaignReportPage';
import { MarketingTemplatesPage } from '../modules/email-marketing/pages/MarketingTemplatesPage';
import { ContactListsPage } from '../modules/email-marketing/pages/ContactListsPage';
import { MarketingSettingsPage } from '../modules/email-marketing/pages/MarketingSettingsPage';
import { LeadFinderPage } from '../modules/lead-finder/pages/LeadFinderPage';

function RequireRole({ allowedRoles, children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen p-8 bg-slate-50">
        <PageLoader />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (!allowedRoles.includes(user.role)) {
    return <Navigate to={ROLE_HOME[user.role] || '/login'} replace />;
  }
  return children;
}

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen p-8 bg-slate-50">
        <PageLoader />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={ROLE_HOME[user.role] || '/login'} replace />;
}

export function AppRouter() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/p/:token" element={<PublicProposalPage />} />

      {/* Admin Module */}
      <Route
        path="/admin"
        element={
          <RequireRole allowedRoles={[ROLES.ADMIN]}>
            <AdminLayout />
          </RequireRole>
        }
      >
        <Route index element={<AdminDashboard />} />
        <Route path="users" element={<UserManagement />} />
        <Route path="websites" element={<WebsiteManagement />} />
        <Route path="leads" element={<LeadsView basePath="/admin/leads" title="Lead Management" description="All leads captured across your registered websites." />} />
        <Route path="leads/:id" element={<LeadDetailView backPath="/admin/leads" />} />
        <Route path="lead-finder" element={<LeadFinderPage />} />
        <Route path="customers" element={<CustomersListPage basePath="/admin/customers" title="Customers" />} />
        <Route path="customers/:id" element={<CustomerDetailPage basePath="/admin/customers" leadsBasePath="/admin/leads" proposalsBasePath="/admin/proposals" dealsBasePath="/admin/deals" invoicesBasePath="/admin/invoices" paymentsBasePath="/admin/payments" />} />
        <Route path="assignments" element={<LeadAssignmentsView title="Lead Assignments" />} />
        <Route path="pipeline" element={<PipelineView leadBasePath="/admin/leads" />} />
        <Route path="followups" element={<FollowUpsView leadBasePath="/admin/leads" title="Follow-ups" />} />
        <Route path="notifications" element={<NotificationsView leadBasePath="/admin/leads" />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="integrations" element={<IntegrationsPage />} />
        <Route path="activity-logs" element={<ActivityLogsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="settings/invoices" element={<InvoiceSettingsPage />} />
        <Route path="settings/payments" element={<PaymentSettingsPage />} />
        <Route path="settings/roles-permissions" element={<RolesPermissionsPage />} />
        <Route path="communication" element={<CommunicationOverviewPage />} />
        <Route path="communication/email-templates" element={<EmailTemplatesPage />} />
        <Route path="communication/history" element={<CommunicationHistoryPage leadBasePath="/admin/leads" />} />
        <Route path="communication/providers" element={<ProviderSettingsPage />} />
        <Route path="communication/reports" element={<CommunicationReportsPage />} />
        <Route path="email-marketing" element={<MarketingOverviewPage basePath="/admin/email-marketing" />} />
        <Route path="email-marketing/campaigns" element={<CampaignsListPage basePath="/admin/email-marketing" />} />
        <Route path="email-marketing/campaigns/new" element={<CampaignWizardPage basePath="/admin/email-marketing" />} />
        <Route path="email-marketing/campaigns/:id/edit" element={<CampaignWizardPage basePath="/admin/email-marketing" />} />
        <Route path="email-marketing/campaigns/:id/report" element={<CampaignReportPage basePath="/admin/email-marketing" />} />
        <Route path="email-marketing/templates" element={<MarketingTemplatesPage />} />
        <Route path="email-marketing/lists" element={<ContactListsPage />} />
        <Route path="email-marketing/settings" element={<MarketingSettingsPage />} />
        <Route path="proposals/dashboard" element={<ProposalDashboardPage basePath="/admin/proposals" />} />
        <Route path="proposals" element={<ProposalsListPage basePath="/admin/proposals" />} />
        <Route path="proposals/new" element={<ProposalEditorPage basePath="/admin/proposals" />} />
        <Route path="proposals/:id" element={<ProposalDetailPage basePath="/admin/proposals" dealsBasePath="/admin/deals" invoicesBasePath="/admin/invoices" />} />
        <Route path="proposals/:id/edit" element={<ProposalEditorPage basePath="/admin/proposals" />} />
        <Route path="deals/dashboard" element={<DealDashboardPage basePath="/admin/deals" />} />
        <Route path="deals" element={<DealPipelinePage basePath="/admin/deals" defaultView="kanban" />} />
        <Route path="deals/list" element={<DealPipelinePage basePath="/admin/deals" defaultView="list" />} />
        <Route path="deals/:id" element={<DealDetailPage basePath="/admin/deals" invoicesBasePath="/admin/invoices" />} />
        <Route path="invoices/dashboard" element={<InvoiceDashboardPage basePath="/admin/invoices" />} />
        <Route path="invoices" element={<InvoicesListPage basePath="/admin/invoices" />} />
        <Route path="invoices/new" element={<InvoiceEditorPage basePath="/admin/invoices" />} />
        <Route path="invoices/:id" element={<InvoiceDetailPage basePath="/admin/invoices" paymentsBasePath="/admin/payments" />} />
        <Route path="invoices/:id/edit" element={<InvoiceEditorPage basePath="/admin/invoices" />} />
        <Route path="payments/dashboard" element={<PaymentDashboardPage basePath="/admin/payments" />} />
        <Route path="payments" element={<PaymentsListPage basePath="/admin/payments" />} />
        <Route path="payments/record" element={<RecordPaymentPage basePath="/admin/payments" />} />
        <Route path="payments/:id" element={<PaymentDetailPage basePath="/admin/payments" invoicesBasePath="/admin/invoices" />} />
        <Route path="quotations" element={<QuotationsPage proposalsBasePath="/admin/proposals" />} />
        <Route path="proposal-templates" element={<ProposalTemplatesPage />} />
        <Route path="products-services" element={<ProductsServicesPage />} />
        <Route path="approvals" element={<PendingApprovalsPage proposalsBasePath="/admin/proposals" />} />
      </Route>

      {/* Sales Manager Module */}
      <Route
        path="/manager"
        element={
          <RequireRole allowedRoles={[ROLES.SALES_MANAGER]}>
            <ManagerLayout />
          </RequireRole>
        }
      >
        <Route index element={<ManagerDashboard />} />
        <Route path="websites" element={<ManagedWebsites />} />
        <Route path="team" element={<TeamManagement />} />
        <Route path="leads" element={<LeadsView basePath="/manager/leads" title="Team Leads" description="Leads from your authorized websites and team." />} />
        <Route path="leads/:id" element={<LeadDetailView backPath="/manager/leads" />} />
        <Route path="customers" element={<CustomersListPage basePath="/manager/customers" title="Team Customers" />} />
        <Route path="customers/:id" element={<CustomerDetailPage basePath="/manager/customers" leadsBasePath="/manager/leads" proposalsBasePath="/manager/proposals" dealsBasePath="/manager/deals" invoicesBasePath="/manager/invoices" paymentsBasePath="/manager/payments" />} />
        <Route path="assignments" element={<LeadAssignmentsView title="Team Lead Assignments" />} />
        <Route path="pipeline" element={<PipelineView leadBasePath="/manager/leads" />} />
        <Route path="followups" element={<FollowUpsView leadBasePath="/manager/leads" title="Team Follow-ups" />} />
        <Route path="reports" element={<ReportsPage title="Team Reports" description="Conversion and revenue analytics for your authorized scope." />} />
        <Route path="notifications" element={<NotificationsView leadBasePath="/manager/leads" />} />
        <Route path="communication/email-templates" element={<EmailTemplatesPage title="Team Email Templates" description="Use permitted global templates and manage team templates." />} />
        <Route path="communication/history" element={<CommunicationHistoryPage leadBasePath="/manager/leads" title="Team Email History" description="Emails sent across your authorized websites and team." />} />
        <Route path="email-marketing" element={<MarketingOverviewPage basePath="/manager/email-marketing" />} />
        <Route path="email-marketing/campaigns" element={<CampaignsListPage basePath="/manager/email-marketing" />} />
        <Route path="email-marketing/campaigns/new" element={<CampaignWizardPage basePath="/manager/email-marketing" />} />
        <Route path="email-marketing/campaigns/:id/edit" element={<CampaignWizardPage basePath="/manager/email-marketing" />} />
        <Route path="email-marketing/campaigns/:id/report" element={<CampaignReportPage basePath="/manager/email-marketing" />} />
        <Route path="email-marketing/templates" element={<MarketingTemplatesPage />} />
        <Route path="email-marketing/lists" element={<ContactListsPage />} />
        <Route path="email-marketing/settings" element={<MarketingSettingsPage />} />
        <Route path="proposals/dashboard" element={<ProposalDashboardPage basePath="/manager/proposals" />} />
        <Route path="proposals" element={<ProposalsListPage basePath="/manager/proposals" />} />
        <Route path="proposals/new" element={<ProposalEditorPage basePath="/manager/proposals" />} />
        <Route path="proposals/:id" element={<ProposalDetailPage basePath="/manager/proposals" dealsBasePath="/manager/deals" invoicesBasePath="/manager/invoices" />} />
        <Route path="proposals/:id/edit" element={<ProposalEditorPage basePath="/manager/proposals" />} />
        <Route path="deals/dashboard" element={<DealDashboardPage basePath="/manager/deals" />} />
        <Route path="deals" element={<DealPipelinePage basePath="/manager/deals" defaultView="kanban" />} />
        <Route path="deals/list" element={<DealPipelinePage basePath="/manager/deals" defaultView="list" />} />
        <Route path="deals/:id" element={<DealDetailPage basePath="/manager/deals" invoicesBasePath="/manager/invoices" />} />
        <Route path="invoices/dashboard" element={<InvoiceDashboardPage basePath="/manager/invoices" />} />
        <Route path="invoices" element={<InvoicesListPage basePath="/manager/invoices" />} />
        <Route path="invoices/new" element={<InvoiceEditorPage basePath="/manager/invoices" />} />
        <Route path="invoices/:id" element={<InvoiceDetailPage basePath="/manager/invoices" paymentsBasePath="/manager/payments" />} />
        <Route path="invoices/:id/edit" element={<InvoiceEditorPage basePath="/manager/invoices" />} />
        <Route path="payments/dashboard" element={<PaymentDashboardPage basePath="/manager/payments" />} />
        <Route path="payments" element={<PaymentsListPage basePath="/manager/payments" />} />
        <Route path="payments/record" element={<RecordPaymentPage basePath="/manager/payments" />} />
        <Route path="payments/:id" element={<PaymentDetailPage basePath="/manager/payments" invoicesBasePath="/manager/invoices" />} />
        <Route path="quotations" element={<QuotationsPage proposalsBasePath="/manager/proposals" />} />
        <Route path="proposal-templates" element={<ProposalTemplatesPage />} />
        <Route path="products-services" element={<ProductsServicesPage />} />
        <Route path="approvals" element={<PendingApprovalsPage proposalsBasePath="/manager/proposals" />} />
      </Route>

      {/* Salesperson Module */}
      <Route
        path="/sales"
        element={
          <RequireRole allowedRoles={[ROLES.SALESPERSON]}>
            <SalespersonLayout />
          </RequireRole>
        }
      >
        <Route index element={<SalespersonDashboard />} />
        <Route path="leads" element={<LeadsView basePath="/sales/leads" title="My Leads" description="Leads assigned to you." />} />
        <Route path="leads/:id" element={<LeadDetailView backPath="/sales/leads" />} />
        <Route path="followups" element={<FollowUpsView leadBasePath="/sales/leads" title="My Follow-ups" />} />
        <Route path="pipeline" element={<PipelineView leadBasePath="/sales/leads" />} />
        <Route path="activities" element={<ActivitiesPage />} />
        <Route path="notifications" element={<NotificationsView leadBasePath="/sales/leads" />} />
        <Route path="communication/history" element={<CommunicationHistoryPage leadBasePath="/sales/leads" title="My Emails" description="Emails you have sent to your assigned leads." />} />
        <Route path="communication/email-templates" element={<EmailTemplatesPage title="Available Email Templates" description="Browse and use approved templates or manage your personal templates." />} />
        <Route path="email-marketing" element={<MarketingOverviewPage basePath="/sales/email-marketing" />} />
        <Route path="email-marketing/campaigns" element={<CampaignsListPage basePath="/sales/email-marketing" />} />
        <Route path="email-marketing/campaigns/new" element={<CampaignWizardPage basePath="/sales/email-marketing" />} />
        <Route path="email-marketing/campaigns/:id/edit" element={<CampaignWizardPage basePath="/sales/email-marketing" />} />
        <Route path="email-marketing/campaigns/:id/report" element={<CampaignReportPage basePath="/sales/email-marketing" />} />
        <Route path="email-marketing/templates" element={<MarketingTemplatesPage />} />
        <Route path="email-marketing/lists" element={<ContactListsPage />} />
        <Route path="email-marketing/settings" element={<MarketingSettingsPage />} />
        <Route path="proposals" element={<ProposalsListPage basePath="/sales/proposals" />} />
        <Route path="proposals/new" element={<ProposalEditorPage basePath="/sales/proposals" />} />
        <Route path="proposals/:id" element={<ProposalDetailPage basePath="/sales/proposals" dealsBasePath="/sales/deals" invoicesBasePath="/sales/invoices" />} />
        <Route path="proposals/:id/edit" element={<ProposalEditorPage basePath="/sales/proposals" />} />
        <Route path="quotes" element={<QuotationsPage proposalsBasePath="/sales/proposals" />} />
        <Route path="proposal-templates" element={<ProposalTemplatesPage />} />
        <Route path="deals/dashboard" element={<DealDashboardPage basePath="/sales/deals" />} />
        <Route path="deals" element={<DealPipelinePage basePath="/sales/deals" defaultView="kanban" />} />
        <Route path="deals/list" element={<DealPipelinePage basePath="/sales/deals" defaultView="list" />} />
        <Route path="deals/:id" element={<DealDetailPage basePath="/sales/deals" invoicesBasePath="/sales/invoices" />} />
        <Route path="invoices/dashboard" element={<InvoiceDashboardPage basePath="/sales/invoices" />} />
        <Route path="invoices" element={<InvoicesListPage basePath="/sales/invoices" />} />
        <Route path="invoices/new" element={<InvoiceEditorPage basePath="/sales/invoices" />} />
        <Route path="invoices/:id" element={<InvoiceDetailPage basePath="/sales/invoices" paymentsBasePath="/sales/payments" />} />
        <Route path="invoices/:id/edit" element={<InvoiceEditorPage basePath="/sales/invoices" />} />
        <Route path="payments/dashboard" element={<PaymentDashboardPage basePath="/sales/payments" />} />
        <Route path="payments" element={<PaymentsListPage basePath="/sales/payments" />} />
        <Route path="payments/record" element={<RecordPaymentPage basePath="/sales/payments" />} />
        <Route path="payments/:id" element={<PaymentDetailPage basePath="/sales/payments" invoicesBasePath="/sales/invoices" />} />
        <Route path="clients" element={<CustomersListPage basePath="/sales/clients" title="My Customers" description="Your assigned customers linked to their leads, proposals, sales, invoices, and payments." />} />
        <Route path="clients/:id" element={<CustomerDetailPage basePath="/sales/clients" leadsBasePath="/sales/leads" proposalsBasePath="/sales/proposals" dealsBasePath="/sales/deals" invoicesBasePath="/sales/invoices" paymentsBasePath="/sales/payments" />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
