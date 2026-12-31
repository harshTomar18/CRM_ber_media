const { escapeHtml, htmlToPlainText } = require('../../utils/templateEngine');

/**
 * Compiles drag-and-drop visual email template blocks into safe, responsive,
 * email-client-compatible HTML with zero script injection risk.
 */

function safeUrl(raw = '', fallback = '#') {
  const s = String(raw || '').trim();
  if (!s) return fallback;
  if (s === '{{unsubscribeUrl}}') return s;
  if (/^(https?:\/\/|mailto:|\/|#)/i.test(s)) return escapeHtml(s);
  return fallback;
}

function safeColor(raw = '', fallback = '#1e293b') {
  const s = String(raw || '').trim();
  return /^(#[0-9a-fA-F]{3,8}|rgb\([0-9,\s]+\)|transparent)$/.test(s) ? s : fallback;
}

function safeNum(raw, fallback, min = 0, max = 200) {
  const n = Number(raw);
  if (Number.isNaN(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function renderRichLines(text = '') {
  return escapeHtml(String(text || '')).replace(/\r?\n/g, '<br/>');
}

function compileBlock(block, theme) {
  const type = block?.type || 'text';
  const pad = `${safeNum(block.paddingTop, 12, 0, 100)}px ${safeNum(block.paddingX, 24, 0, 80)}px ${safeNum(block.paddingBottom, 12, 0, 100)}px`;
  const align = ['left', 'center', 'right'].includes(block.align) ? block.align : 'left';
  const color = safeColor(block.color, theme.textColor || '#1e293b');
  const bg = safeColor(block.backgroundColor, 'transparent');

  switch (type) {
    case 'heading': {
      const size = safeNum(block.fontSize, 26, 14, 52);
      return `<tr><td style="padding:${pad};background:${bg};text-align:${align};font-family:${escapeHtml(theme.fontFamily)};font-size:${size}px;line-height:1.25;font-weight:700;color:${color};">${renderRichLines(block.content || 'Your Headline')}</td></tr>`;
    }
    case 'text': {
      const size = safeNum(block.fontSize, 15, 11, 28);
      return `<tr><td style="padding:${pad};background:${bg};text-align:${align};font-family:${escapeHtml(theme.fontFamily)};font-size:${size}px;line-height:1.6;color:${color};">${renderRichLines(block.content || '')}</td></tr>`;
    }
    case 'logo':
    case 'image': {
      const src = safeUrl(block.src, '');
      if (!src) return '';
      const width = safeNum(block.width, type === 'logo' ? 160 : 552, 40, 600);
      const radius = safeNum(block.borderRadius, type === 'logo' ? 0 : 8, 0, 40);
      const imgTag = `<img src="${src}" alt="${escapeHtml(block.alt || '')}" width="${width}" style="display:inline-block;max-width:100%;height:auto;border:0;border-radius:${radius}px;" />`;
      const wrapped = block.href ? `<a href="${safeUrl(block.href)}" target="_blank" style="text-decoration:none;">${imgTag}</a>` : imgTag;
      return `<tr><td style="padding:${pad};background:${bg};text-align:${type === 'logo' && !block.align ? 'center' : align};">${wrapped}</td></tr>`;
    }
    case 'button': {
      const btnBg = safeColor(block.buttonColor, theme.accentColor || '#4f46e5');
      const btnText = safeColor(block.textColor, '#ffffff');
      const radius = safeNum(block.borderRadius, 8, 0, 40);
      const href = safeUrl(block.href, '#');
      return `<tr><td style="padding:${pad};background:${bg};text-align:${block.align || 'center'};"><a href="${href}" target="_blank" style="display:inline-block;background:${btnBg};color:${btnText};font-family:${escapeHtml(theme.fontFamily)};font-size:${safeNum(block.fontSize, 15, 12, 24)}px;font-weight:600;text-decoration:none;padding:12px 28px;border-radius:${radius}px;">${escapeHtml(block.label || 'Learn More')}</a></td></tr>`;
    }
    case 'divider': {
      const lineColor = safeColor(block.lineColor, '#e2e8f0');
      return `<tr><td style="padding:${pad};background:${bg};"><hr style="border:0;border-top:${safeNum(block.thickness, 1, 1, 8)}px solid ${lineColor};margin:0;" /></td></tr>`;
    }
    case 'spacer': {
      const h = safeNum(block.height, 24, 4, 160);
      return `<tr><td style="height:${h}px;line-height:${h}px;font-size:0;background:${bg};">&nbsp;</td></tr>`;
    }
    case 'two_column': {
      const left = block.left || {};
      const right = block.right || {};
      const colStyle = `vertical-align:top;width:50%;padding:8px 12px;font-family:${escapeHtml(theme.fontFamily)};font-size:14px;line-height:1.55;color:${color};`;
      const renderCol = (c) => `
        ${c.heading ? `<div style="font-size:16px;font-weight:700;margin-bottom:6px;color:${safeColor(c.color, color)};">${renderRichLines(c.heading)}</div>` : ''}
        ${c.image ? `<img src="${safeUrl(c.image, '')}" alt="${escapeHtml(c.heading || '')}" style="max-width:100%;height:auto;border-radius:6px;margin-bottom:8px;display:block;" />` : ''}
        <div>${renderRichLines(c.text || '')}</div>
      `;
      return `<tr><td style="padding:${pad};background:${bg};"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td style="${colStyle}">${renderCol(left)}</td><td style="${colStyle}">${renderCol(right)}</td></tr></table></td></tr>`;
    }
    case 'social': {
      const links = Array.isArray(block.links) ? block.links : [];
      if (!links.length) return '';
      const anchors = links
        .filter((l) => l && l.url)
        .map(
          (l) =>
            `<a href="${safeUrl(l.url)}" target="_blank" style="display:inline-block;margin:0 6px;padding:6px 12px;border-radius:999px;background:#f1f5f9;color:#334155;text-decoration:none;font-family:${escapeHtml(theme.fontFamily)};font-size:12px;font-weight:600;">${escapeHtml(l.label || 'Link')}</a>`
        )
        .join('');
      return `<tr><td style="padding:${pad};background:${bg};text-align:${block.align || 'center'};">${anchors}</td></tr>`;
    }
    case 'footer': {
      return `<tr><td style="padding:${pad};background:${safeColor(block.backgroundColor, '#f8fafc')};text-align:${block.align || 'center'};font-family:${escapeHtml(theme.fontFamily)};font-size:12px;line-height:1.6;color:${safeColor(block.color, '#64748b')};">${renderRichLines(block.content || '')}</td></tr>`;
    }
    case 'unsubscribe': {
      const label = escapeHtml(block.label || 'Unsubscribe');
      const prefix = escapeHtml(block.content || 'Do not want to receive these emails?');
      return `<tr><td style="padding:${pad};background:${safeColor(block.backgroundColor, '#f8fafc')};text-align:center;font-family:${escapeHtml(theme.fontFamily)};font-size:12px;line-height:1.5;color:${safeColor(block.color, '#64748b')};">${prefix} <a href="{{unsubscribeUrl}}" style="color:${safeColor(theme.accentColor, '#4f46e5')};text-decoration:underline;">${label}</a></td></tr>`;
    }
    default:
      return '';
  }
}

function compileEmailTemplate({ blocks = [], theme = {}, previewText = '', companyFooterAddress = '' }) {
  const safeTheme = {
    backgroundColor: safeColor(theme?.backgroundColor, '#f1f5f9'),
    contentBgColor: safeColor(theme?.contentBgColor, '#ffffff'),
    accentColor: safeColor(theme?.accentColor, '#4f46e5'),
    textColor: safeColor(theme?.textColor, '#1e293b'),
    fontFamily: String(theme?.fontFamily || 'Arial, Helvetica, sans-serif').replace(/[;"<>]/g, ''),
    maxWidth: safeNum(theme?.maxWidth, 600, 360, 780),
  };

  const blockRows = (Array.isArray(blocks) ? blocks : []).map((b) => compileBlock(b, safeTheme)).join('\n');
  const hasUnsubscribe = (Array.isArray(blocks) ? blocks : []).some((b) => b?.type === 'unsubscribe');

  const fallbackUnsub = hasUnsubscribe
    ? ''
    : `<tr><td style="padding:18px 24px;background:#f8fafc;text-align:center;font-family:${escapeHtml(safeTheme.fontFamily)};font-size:12px;color:#64748b;">${companyFooterAddress ? `${escapeHtml(companyFooterAddress)}<br/>` : ''}You received this email because you subscribed to updates. <a href="{{unsubscribeUrl}}" style="color:${safeTheme.accentColor};text-decoration:underline;">Unsubscribe</a></td></tr>`;

  const preheader = previewText
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(previewText)}</div>`
    : '';

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>
  @media only screen and (max-width:620px){
    .em-container{width:100%!important;border-radius:0!important;}
    .em-pad{padding:0!important;}
  }
</style>
</head>
<body style="margin:0;padding:0;background:${safeTheme.backgroundColor};">
${preheader}
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${safeTheme.backgroundColor};">
  <tr>
    <td class="em-pad" align="center" style="padding:24px 12px;">
      <table class="em-container" role="presentation" width="${safeTheme.maxWidth}" cellspacing="0" cellpadding="0" border="0" style="max-width:${safeTheme.maxWidth}px;width:100%;background:${safeTheme.contentBgColor};border-radius:12px;overflow:hidden;">
        ${blockRows}
        ${fallbackUnsub}
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  const text = htmlToPlainText(html);
  return { html, text };
}

function personalizeContent(str = '', recipient = {}, { unsubscribeUrl = '', escapeValues = false } = {}) {
  const firstName = recipient.firstName || (recipient.fullName || '').split(/\s+/)[0] || '';
  const lastName = recipient.lastName || (recipient.fullName || '').split(/\s+/).slice(1).join(' ') || '';
  const fullName = recipient.fullName || `${firstName} ${lastName}`.trim() || '';

  const map = {
    firstName: firstName || 'there',
    lastName: lastName || '',
    fullName: fullName || 'Valued Customer',
    email: recipient.email || '',
    company: recipient.company || '',
    city: recipient.city || '',
    unsubscribeUrl: unsubscribeUrl || '#',
  };

  return String(str || '').replace(/\{\{\s*([a-zA-Z0-9_]+)(?:\s*\|\s*([^}]+))?\s*\}\}/g, (match, key, fallback) => {
    if (!Object.prototype.hasOwnProperty.call(map, key)) return match;
    const rawVal = map[key];
    const finalVal = rawVal !== '' && rawVal !== undefined && rawVal !== null
      ? String(rawVal)
      : fallback !== undefined
        ? String(fallback).trim()
        : '';
    return escapeValues && key !== 'unsubscribeUrl' ? escapeHtml(finalVal) : finalVal;
  });
}

function appendUtmToUrl(url = '', utmParams = null) {
  if (!utmParams || !utmParams.utm_campaign) return url;
  if (/email-marketing\/(unsubscribe|track)/i.test(url)) return url;
  try {
    const parsed = new URL(url);
    if (!parsed.searchParams.has('utm_source')) parsed.searchParams.set('utm_source', utmParams.utm_source || 'email_campaign');
    if (!parsed.searchParams.has('utm_medium')) parsed.searchParams.set('utm_medium', utmParams.utm_medium || 'email');
    if (!parsed.searchParams.has('utm_campaign')) parsed.searchParams.set('utm_campaign', utmParams.utm_campaign);
    return parsed.toString();
  } catch {
    return url;
  }
}

function injectTracking(html = '', { trackOpens = true, trackClicks = true, openPixelUrl = '', clickBaseUrl = '', utmParams = null }) {
  let out = String(html || '');

  if ((trackClicks && clickBaseUrl) || utmParams) {
    out = out.replace(/href="(https?:\/\/[^"]+)"/gi, (full, url) => {
      // Never wrap unsubscribe or tracking links
      if (/email-marketing\/(unsubscribe|track)/i.test(url)) return full;
      const targetUrl = utmParams ? appendUtmToUrl(url, utmParams) : url;
      if (trackClicks && clickBaseUrl) {
        const wrapped = `${clickBaseUrl}?url=${encodeURIComponent(targetUrl)}`;
        return `href="${escapeHtml(wrapped)}"`;
      }
      return `href="${escapeHtml(targetUrl)}"`;
    });
  }

  if (trackOpens && openPixelUrl) {
    const pixel = `<img src="${escapeHtml(openPixelUrl)}" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px;opacity:0;" />`;
    if (/<\/body>/i.test(out)) {
      out = out.replace(/<\/body>/i, `${pixel}</body>`);
    } else {
      out += pixel;
    }
  }

  return out;
}

function ensureUnsubscribeLink(html = '', unsubscribeUrl = '#') {
  if (!unsubscribeUrl) return html;
  if (html.includes(unsubscribeUrl) || /unsubscribe/i.test(html)) return html;
  const block = `<div style="padding:14px 20px;text-align:center;font-family:Arial,sans-serif;font-size:12px;color:#64748b;">Do not want to receive marketing emails? <a href="${escapeHtml(unsubscribeUrl)}" style="color:#4f46e5;text-decoration:underline;">Unsubscribe</a></div>`;
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${block}</body>`) : `${html}${block}`;
}

module.exports = {
  compileEmailTemplate,
  personalizeContent,
  injectTracking,
  ensureUnsubscribeLink,
};
