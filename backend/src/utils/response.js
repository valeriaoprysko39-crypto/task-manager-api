const ok = (res, data, meta) =>
  res.status(200).json({ success: true, data, ...(meta ? { meta } : {}) });

const created = (res, data) => res.status(201).json({ success: true, data });

const noContent = (res) => res.status(204).send();

const paginationMeta = (page, limit, total) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
});

module.exports = { ok, created, noContent, paginationMeta };