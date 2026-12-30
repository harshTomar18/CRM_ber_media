const ProductService = require('./productService.model');
const { nextSequenceNumber } = require('../../utils/counter');
const { parsePagination, buildPaginationMeta, escapeRegex } = require('../../utils/pagination');
const { parseCsvBuffer, toCsv } = require('../../utils/csv');
const ApiError = require('../../utils/ApiError');

async function generateUniqueSku(type = 'service') {
  const prefix = type === 'product' ? 'PRD' : 'SRV';
  for (let i = 0; i < 10; i += 1) {
    const candidate = await nextSequenceNumber(prefix, { pad: 4 });
    const exists = await ProductService.exists({ sku: candidate });
    if (!exists) return candidate;
  }
  return `${prefix}-${Date.now()}`;
}

async function listItems(query) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};
  if (query.includeArchived !== 'true') filter.isArchived = false;
  if (query.type) filter.type = query.type;
  if (query.category) filter.category = query.category;
  if (query.isActive === 'true') filter.isActive = true;
  if (query.isActive === 'false') filter.isActive = false;
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ name: rx }, { sku: rx }, { category: rx }, { description: rx }];
  }

  const [items, total, categories] = await Promise.all([
    ProductService.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ProductService.countDocuments(filter),
    ProductService.distinct('category', { isArchived: false }),
  ]);

  return {
    items,
    categories: categories.filter(Boolean).sort(),
    pagination: buildPaginationMeta(total, page, limit),
  };
}

async function getItemById(id) {
  const item = await ProductService.findById(id).lean();
  if (!item) throw new ApiError(404, 'Product/service not found');
  return item;
}

async function createItem(payload, actor) {
  let sku = String(payload.sku || '').trim().toUpperCase();
  if (!sku) {
    sku = await generateUniqueSku(payload.type);
  } else {
    const exists = await ProductService.findOne({ sku });
    if (exists) throw new ApiError(409, `SKU "${sku}" already exists`, null, 'SKU_EXISTS');
  }

  const doc = await ProductService.create({
    ...payload,
    sku,
    currency: String(payload.currency || 'USD').toUpperCase(),
    createdBy: actor._id,
    updatedBy: actor._id,
  });
  return doc.toJSON();
}

async function updateItem(id, payload, actor) {
  const doc = await ProductService.findById(id);
  if (!doc) throw new ApiError(404, 'Product/service not found');

  if (payload.sku !== undefined) {
    const sku = String(payload.sku).trim().toUpperCase();
    const conflict = await ProductService.findOne({ sku, _id: { $ne: doc._id } });
    if (conflict) throw new ApiError(409, `SKU "${sku}" already exists`);
    doc.sku = sku;
  }

  const fields = ['name', 'type', 'description', 'category', 'imageUrl', 'unit', 'defaultPrice', 'currency', 'taxRate', 'discountEligible', 'isActive'];
  for (const f of fields) {
    if (payload[f] !== undefined) doc[f] = f === 'currency' ? String(payload[f]).toUpperCase() : payload[f];
  }
  doc.updatedBy = actor._id;
  await doc.save();
  return doc.toJSON();
}

async function archiveItem(id, actor) {
  const doc = await ProductService.findById(id);
  if (!doc) throw new ApiError(404, 'Product/service not found');
  doc.isArchived = true;
  doc.isActive = false;
  doc.archivedAt = new Date();
  doc.updatedBy = actor._id;
  await doc.save();
  return doc.toJSON();
}

async function exportCsv(query) {
  const filter = query.includeArchived === 'true' ? {} : { isArchived: false };
  const rows = await ProductService.find(filter).sort({ name: 1 }).lean();
  const headers = [
    { label: 'SKU', key: 'sku' },
    { label: 'Name', key: 'name' },
    { label: 'Type', key: 'type' },
    { label: 'Category', key: 'category' },
    { label: 'Unit', key: 'unit' },
    { label: 'Price', key: 'defaultPrice' },
    { label: 'Currency', key: 'currency' },
    { label: 'Tax Rate', key: 'taxRate' },
    { label: 'Discount Eligible', key: 'discountEligible' },
    { label: 'Active', key: 'isActive' },
    { label: 'Description', key: 'description' },
  ];
  return toCsv(headers, rows);
}

async function importCsv(buffer, actor) {
  if (!buffer) throw new ApiError(400, 'CSV file is required');
  let rows;
  try {
    rows = parseCsvBuffer(buffer);
  } catch {
    throw new ApiError(400, 'Unable to parse CSV file');
  }

  let created = 0;
  let skipped = 0;
  for (const row of rows) {
    const name = String(row.name || row.Name || '').trim();
    const itemType = String(row.type || row.Type || 'service').toLowerCase() === 'product' ? 'product' : 'service';
    let sku = String(row.sku || row.SKU || '').trim().toUpperCase();
    const price = Number(row.defaultPrice || row.price || row.Price || 0);
    if (!name || !Number.isFinite(price) || price < 0) {
      skipped += 1;
      continue;
    }
    if (!sku) {
      sku = await generateUniqueSku(itemType);
    } else {
      const exists = await ProductService.exists({ sku });
      if (exists) {
        skipped += 1;
        continue;
      }
    }
    await ProductService.create({
      name,
      sku,
      type: itemType,
      category: String(row.category || row.Category || '').trim(),
      unit: String(row.unit || row.Unit || 'unit').trim(),
      defaultPrice: price,
      currency: String(row.currency || row.Currency || 'USD').trim().toUpperCase(),
      taxRate: Math.min(100, Math.max(0, Number(row.taxRate || row.tax_rate || 0) || 0)),
      description: String(row.description || row.Description || '').trim(),
      createdBy: actor._id,
      updatedBy: actor._id,
    });
    created += 1;
  }
  return { totalRows: rows.length, created, skipped };
}

module.exports = { listItems, getItemById, createItem, updateItem, archiveItem, exportCsv, importCsv };
