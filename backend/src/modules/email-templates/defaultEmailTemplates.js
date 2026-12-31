const { extractVariables, htmlToPlainText } = require('../../utils/templateEngine');
const EmailTemplate = require('./emailTemplate.model');

/**
 * Reusable, zero-hardcoded-business-data starter email templates covering every CRM stage.
 * Uses only dynamic CRM & document variables — safe for any website, team, or industry.
 */
const DEFAULT_EMAIL_TEMPLATES = [
  {
    name: 'First Inquiry Reply',
    category: 'Initial Response',
    subject: 'Thank you for contacting {{website.name}}',
    bodyHtml:
      '<p>Hi {{lead.name}},</p>' +
      '<p>Thank you for reaching out to <b>{{website.name}}</b>. We have received your inquiry and our team is reviewing your requirements.</p>' +
      '<p>Please reply with a convenient date and time for a quick call so we can discuss your goals in detail and share the best solution for you.</p>' +
      '<p>Best regards,<br/><b>{{salesperson.name}}</b><br/>{{salesperson.phone}} | {{salesperson.email}}</p>',
  },
  {
    name: 'Friendly Follow-up',
    category: 'Lead Follow-up',
    subject: 'Following up on your inquiry with {{website.name}}',
    bodyHtml:
      '<p>Hi {{lead.name}},</p>' +
      '<p>I wanted to quickly follow up on your recent inquiry with <b>{{website.name}}</b>.</p>' +
      '<p>Do you have any questions or would you like us to share more details or pricing? I would be happy to help you move forward at your convenience.</p>' +
      '<p>Looking forward to hearing from you.</p>' +
      '<p>Best regards,<br/><b>{{salesperson.name}}</b><br/>{{salesperson.phone}} | {{salesperson.email}}</p>',
  },
  {
    name: 'Final Follow-up Check-in',
    category: 'Lead Follow-up',
    subject: 'Still interested? Quick check-in from {{website.name}}',
    bodyHtml:
      '<p>Hi {{lead.name}},</p>' +
      '<p>I tried reaching out a couple of times regarding your inquiry with <b>{{website.name}}</b> and just wanted to check if this is still a priority for you.</p>' +
      '<p>No worries if your plans have changed — just reply with a quick note and we can either pick this up when you are ready or close the request for now.</p>' +
      '<p>Warm regards,<br/><b>{{salesperson.name}}</b><br/>{{salesperson.phone}} | {{salesperson.email}}</p>',
  },
  {
    name: 'Meeting Scheduled Confirmation',
    category: 'Meeting Confirmation',
    subject: 'Meeting confirmed — {{website.name}}',
    bodyHtml:
      '<p>Hi {{lead.name}},</p>' +
      '<p>Your meeting with <b>{{website.name}}</b> is confirmed.</p>' +
      '<ul>' +
      '<li><b>Date:</b> {{other.appointmentDate}}</li>' +
      '<li><b>Contact:</b> {{salesperson.name}}</li>' +
      '<li><b>Phone / Email:</b> {{salesperson.phone}} | {{salesperson.email}}</li>' +
      '</ul>' +
      '<p>If you need to reschedule, simply reply to this email and we will gladly update the slot.</p>' +
      '<p>Looking forward to speaking with you!</p>' +
      '<p>Best regards,<br/><b>{{salesperson.name}}</b></p>',
  },
  {
    name: 'Upcoming Meeting Reminder',
    category: 'Meeting Reminder',
    subject: 'Reminder: Our upcoming meeting — {{website.name}}',
    bodyHtml:
      '<p>Hi {{lead.name}},</p>' +
      '<p>This is a friendly reminder about our upcoming discussion scheduled for <b>{{other.appointmentDate}}</b>.</p>' +
      '<p>Feel free to share any questions or documents ahead of the call so we can make the most of our time together.</p>' +
      '<p>Best regards,<br/><b>{{salesperson.name}}</b><br/>{{salesperson.phone}} | {{salesperson.email}}</p>',
  },
  {
    name: 'Quotation with PDF',
    category: 'Quotation',
    subject: 'Quotation {{quotation_number}} from {{website.name}}',
    bodyHtml:
      '<p>Dear {{lead.name}},</p>' +
      '<p>Thank you for your interest in our products and services. Please find attached your commercial quotation PDF from <b>{{website.name}}</b>.</p>' +
      '<p><b>Quotation Details:</b></p>' +
      '<ul>' +
      '<li><b>Quotation Number:</b> {{quotation_number}}</li>' +
      '<li><b>Quotation Date:</b> {{quotation_date}}</li>' +
      '<li><b>Valid Until:</b> {{quotation_valid_until}}</li>' +
      '<li><b>Total Amount:</b> {{quotation_total}}</li>' +
      '</ul>' +
      '<p>Please review the attached quotation and let us know if you have any questions or would like any adjustments.</p>' +
      '<p>Best regards,<br/><b>{{salesperson.name}}</b><br/>{{salesperson.phone}} | {{salesperson.email}}</p>',
  },
  {
    name: 'Proposal with PDF & Online Link',
    category: 'Proposal',
    subject: 'Proposal {{proposal_number}} from {{website.name}}',
    bodyHtml:
      '<p>Dear {{lead.name}},</p>' +
      '<p>Please find attached our detailed proposal PDF prepared for you by <b>{{website.name}}</b>.</p>' +
      '<p><b>Proposal Summary:</b></p>' +
      '<ul>' +
      '<li><b>Proposal Number:</b> {{proposal_number}}</li>' +
      '<li><b>Issue Date:</b> {{proposal_date}}</li>' +
      '<li><b>Valid Until:</b> {{expiry_date}}</li>' +
      '<li><b>Total Value:</b> {{grand_total}}</li>' +
      '</ul>' +
      '<p>You can review the complete scope, deliverables, and accept the proposal directly using the secure online link included below.</p>' +
      '<p>Please reach out if you would like to walk through any section together.</p>' +
      '<p>Best regards,<br/><b>{{salesperson.name}}</b><br/>{{salesperson.phone}} | {{salesperson.email}}</p>',
  },
  {
    name: 'Post-Proposal Follow-up',
    category: 'Lead Follow-up',
    subject: 'Any questions on Proposal {{proposal_number}}?',
    bodyHtml:
      '<p>Hi {{lead.name}},</p>' +
      '<p>I wanted to check in and make sure you received our proposal <b>{{proposal_number}}</b> from <b>{{website.name}}</b>.</p>' +
      '<p>If you have any feedback, questions about the scope or pricing, or would like to hop on a quick call to discuss next steps, please let me know.</p>' +
      '<p>Best regards,<br/><b>{{salesperson.name}}</b><br/>{{salesperson.phone}} | {{salesperson.email}}</p>',
  },
  {
    name: 'Invoice Issued',
    category: 'Invoice',
    subject: 'Invoice from {{company.name}} — Payment Details',
    bodyHtml:
      '<p>Dear {{lead.name}},</p>' +
      '<p>Please find your invoice attached from <b>{{company.name}}</b> with the complete itemized breakdown and payment instructions.</p>' +
      '<p>Once payment is completed, please share the transaction reference number so we can confirm it promptly and send your official receipt.</p>' +
      '<p>Thank you for your business!</p>' +
      '<p>Best regards,<br/><b>{{salesperson.name}}</b><br/>{{salesperson.phone}} | {{salesperson.email}}</p>',
  },
  {
    name: 'Friendly Payment Reminder',
    category: 'Payment Reminder',
    subject: 'Friendly reminder: Pending invoice payment — {{company.name}}',
    bodyHtml:
      '<p>Dear {{lead.name}},</p>' +
      '<p>This is a polite reminder regarding your pending invoice payment with <b>{{company.name}}</b>.</p>' +
      '<p>If you have already made the payment, please disregard this message or share the reference number so we can update our records right away.</p>' +
      '<p>Please let us know if you need the invoice re-sent or have any questions.</p>' +
      '<p>Best regards,<br/><b>{{salesperson.name}}</b><br/>{{salesperson.phone}} | {{salesperson.email}}</p>',
  },
  {
    name: 'Payment Received Thank You',
    category: 'Payment Confirmation',
    subject: 'Payment received — Thank you! ({{company.name}})',
    bodyHtml:
      '<p>Dear {{lead.name}},</p>' +
      '<p>We have received and confirmed your payment. Thank you for your prompt transaction with <b>{{company.name}}</b>!</p>' +
      '<p>If you need any additional documentation or your official receipt, feel free to reply to this email anytime.</p>' +
      '<p>We truly appreciate your trust and look forward to working with you.</p>' +
      '<p>Warm regards,<br/><b>{{salesperson.name}}</b><br/>{{salesperson.phone}} | {{salesperson.email}}</p>',
  },
  {
    name: 'Welcome New Client',
    category: 'Welcome',
    subject: 'Welcome aboard! — {{company.name}}',
    bodyHtml:
      '<p>Dear {{lead.name}},</p>' +
      '<p>Welcome to <b>{{company.name}}</b>! We are excited to partner with you and appreciate your confidence in our team.</p>' +
      '<p>I will be your primary point of contact moving forward. We will shortly share the kickoff schedule and next steps.</p>' +
      '<p>Feel free to reach out anytime if you have any questions.</p>' +
      '<p>Warm regards,<br/><b>{{salesperson.name}}</b><br/>{{salesperson.phone}} | {{salesperson.email}}</p>',
  },
  {
    name: 'Project Kickoff & Next Steps',
    category: 'Onboarding',
    subject: 'Next steps to get started — {{website.name}}',
    bodyHtml:
      '<p>Hi {{lead.name}},</p>' +
      '<p>To help us kick off smoothly with <b>{{website.name}}</b>, please share any required details, assets, or access credentials by replying to this email.</p>' +
      '<p>Our team will review everything as soon as it arrives and confirm your start timeline right away.</p>' +
      '<p>Let us know if you prefer a short kickoff call to go through everything together.</p>' +
      '<p>Best regards,<br/><b>{{salesperson.name}}</b><br/>{{salesperson.phone}} | {{salesperson.email}}</p>',
  },
  {
    name: 'Re-engagement Check-in',
    category: 'Custom',
    subject: 'Checking in from {{website.name}}',
    bodyHtml:
      '<p>Hi {{lead.name}},</p>' +
      '<p>It has been a little while since we last spoke regarding your inquiry with <b>{{website.name}}</b>. I wanted to check in and see how things are going on your end.</p>' +
      '<p>If you are planning anything new or would like an updated quote, we would be glad to help.</p>' +
      '<p>Best regards,<br/><b>{{salesperson.name}}</b><br/>{{salesperson.phone}} | {{salesperson.email}}</p>',
  },
];

async function loadDefaultTemplates(actor) {
  let created = 0;
  let skipped = 0;

  for (const tpl of DEFAULT_EMAIL_TEMPLATES) {
    const exists = await EmailTemplate.findOne({
      name: tpl.name,
      scope: 'global',
      isDeleted: false,
    })
      .select('_id')
      .lean();

    if (exists) {
      skipped += 1;
      continue;
    }

    const bodyText = htmlToPlainText(tpl.bodyHtml);
    const variables = extractVariables(`${tpl.subject} ${tpl.bodyHtml}`);
    await EmailTemplate.create({
      name: tpl.name,
      category: tpl.category,
      scope: 'global',
      websiteIds: [],
      availableRoles: ['ADMIN', 'SALES_MANAGER', 'SALESPERSON'],
      subject: tpl.subject,
      bodyHtml: tpl.bodyHtml,
      bodyText,
      variables,
      isActive: true,
      version: 1,
      versions: [
        {
          version: 1,
          subject: tpl.subject,
          bodyHtml: tpl.bodyHtml,
          bodyText,
          updatedBy: actor._id,
        },
      ],
      createdBy: actor._id,
      updatedBy: actor._id,
    });
    created += 1;
  }

  return { created, skipped, total: DEFAULT_EMAIL_TEMPLATES.length };
}

module.exports = { DEFAULT_EMAIL_TEMPLATES, loadDefaultTemplates };
