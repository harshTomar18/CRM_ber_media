const { parse } = require('csv-parse/sync');

function parseCsvBuffer(buffer) {
  const content = buffer.toString('utf8').replace(/^\uFEFF/, '');
  return parse(content, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });
}

function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Prevent CSV formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(headers, rows) {
  const headerLine = headers.map((h) => escapeCsvCell(h.label)).join(',');
  const dataLines = rows.map((row) =>
    headers.map((h) => escapeCsvCell(typeof h.value === 'function' ? h.value(row) : row[h.key])).join(',')
  );
  return [headerLine, ...dataLines].join('\r\n');
}

module.exports = { parseCsvBuffer, toCsv };
