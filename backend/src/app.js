const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');
const { env } = require('./config/env');
const { sanitizeRequest } = require('./middleware/sanitize.middleware');
const { apiLimiter } = require('./middleware/rateLimit.middleware');
const { notFoundHandler, errorHandler } = require('./middleware/error.middleware');

const authRoutes = require('./modules/auth/auth.routes');
const userRoutes = require('./modules/users/user.routes');
const websiteRoutes = require('./modules/websites/website.routes');
const stageRoutes = require('./modules/stages/stage.routes');
const leadRoutes = require('./modules/leads/lead.routes');
const followUpRoutes = require('./modules/followups/followup.routes');
const notificationRoutes = require('./modules/notifications/notification.routes');
const integrationRoutes = require('./modules/integrations/integration.routes');
const reportRoutes = require('./modules/reports/report.routes');
const settingRoutes = require('./modules/settings/setting.routes');
const auditRoutes = require('./modules/audit/audit.routes');
const commProviderRoutes = require('./modules/communication-providers/communicationProvider.routes');
const emailTemplateRoutes = require('./modules/email-templates/emailTemplate.routes');
const communicationRoutes = require('./modules/communications/communication.routes');
const productServiceRoutes = require('./modules/products-services/productService.routes');
const proposalTemplateRoutes = require('./modules/proposal-templates/proposalTemplate.routes');
const proposalRoutes = require('./modules/proposals/proposal.routes');
const publicProposalRoutes = require('./modules/proposals/publicProposal.routes');
const quotationRoutes = require('./modules/quotations/quotation.routes');
const clientRoutes = require('./modules/clients/client.routes');
const rolePermissionRoutes = require('./modules/roles-permissions/rolePermission.routes');
const dealRoutes = require('./modules/deals/deal.routes');
const invoiceRoutes = require('./modules/invoices/invoice.routes');
const paymentRoutes = require('./modules/payments/payment.routes');
const emailMarketingRoutes = require('./modules/email-marketing/emailMarketing.routes');
const leadFinderRoutes = require('./modules/lead-finder/leadFinder.routes');

function createApp() {
  const app = express();

  app.set('trust proxy', env.trustProxy);
  app.use((req, res, next) => {
    const reqId = req.headers['x-request-id'] || crypto.randomUUID();
    req.requestId = String(reqId);
    res.setHeader('X-Request-Id', req.requestId);
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
    next();
  });
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (env.clientOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));
  app.use(sanitizeRequest);

  app.get('/api/health', (_req, res) => {
    const states = {
      0: 'disconnected',
      1: 'connected',
      2: 'connecting',
      3: 'disconnecting',
    };
    res.json({
      status: 'ok',
      db: states[mongoose.connection.readyState] || 'unknown',
      dbName: mongoose.connection.name || null,
    });
  });

  app.get('/api/ready', (_req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({
      status: connected ? 'ready' : 'unavailable',
      db: connected ? 'connected' : 'disconnected',
    });
  });

  // Rate limit general API traffic (integration POST /leads has its own dedicated limiter)
  app.use('/api/integrations', integrationRoutes);
  app.use('/api', apiLimiter);

  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/websites', websiteRoutes);
  app.use('/api/stages', stageRoutes);
  app.use('/api/leads', leadRoutes);
  app.use('/api/followups', followUpRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/settings', settingRoutes);
  app.use('/api/audit-logs', auditRoutes);
  app.use('/api/communication-providers', commProviderRoutes);
  app.use('/api/email-templates', emailTemplateRoutes);
  app.use('/api/communications', communicationRoutes);
  app.use('/api/products-services', productServiceRoutes);
  app.use('/api/proposal-templates', proposalTemplateRoutes);
  app.use('/api/proposals', proposalRoutes);
  app.use('/api/public/proposals', publicProposalRoutes);
  app.use('/api/quotations', quotationRoutes);
  app.use('/api/clients', clientRoutes);
  app.use('/api/roles-permissions', rolePermissionRoutes);
  app.use('/api/deals', dealRoutes);
  app.use('/api/invoices', invoiceRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/email-marketing', emailMarketingRoutes);
  app.use('/api/v1/email-marketing', emailMarketingRoutes);
  app.use('/api/lead-finder', leadFinderRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
