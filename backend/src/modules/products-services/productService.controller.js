const asyncHandler = require('../../utils/asyncHandler');
const service = require('./productService.service');
const { recordAudit } = require('../../services/audit.service');

const list = asyncHandler(async (req, res) => {
  const data = await service.listItems(req.query);
  res.json({ success: true, data });
});

const getOne = asyncHandler(async (req, res) => {
  const item = await service.getItemById(req.params.id);
  res.json({ success: true, data: { item } });
});

const create = asyncHandler(async (req, res) => {
  const item = await service.createItem(req.body, req.user);
  await recordAudit({ actor: req.user, action: 'CATALOG_ITEM_CREATED', entityType: 'product_service', entityId: item._id, summary: `Created ${item.type} "${item.name}" (${item.sku})` });
  res.status(201).json({ success: true, data: { item } });
});

const update = asyncHandler(async (req, res) => {
  const item = await service.updateItem(req.params.id, req.body, req.user);
  await recordAudit({ actor: req.user, action: 'CATALOG_ITEM_UPDATED', entityType: 'product_service', entityId: item._id, summary: `Updated "${item.name}" (${item.sku})` });
  res.json({ success: true, data: { item } });
});

const archive = asyncHandler(async (req, res) => {
  const item = await service.archiveItem(req.params.id, req.user);
  await recordAudit({ actor: req.user, action: 'CATALOG_ITEM_ARCHIVED', entityType: 'product_service', entityId: item._id, summary: `Archived "${item.name}" (${item.sku})` });
  res.json({ success: true, data: { item } });
});

const exportCsv = asyncHandler(async (req, res) => {
  const csv = await service.exportCsv(req.query);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="products-services.csv"');
  res.send(csv);
});

const importCsv = asyncHandler(async (req, res) => {
  const data = await service.importCsv(req.file?.buffer, req.user);
  res.json({ success: true, data });
});

module.exports = { list, getOne, create, update, archive, exportCsv, importCsv };
