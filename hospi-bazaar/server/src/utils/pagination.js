'use strict';

const { z } = require('./validation');

function parsePagination(query, { defaultLimit = 20, maxLimit = 100 } = {}) {
  const clean = (v) => (v === '' || v == null ? undefined : v);
  const schema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(maxLimit).default(defaultLimit),
  });
  const { page, limit } = schema.parse({ page: clean(query?.page), limit: clean(query?.limit) });
  return { page, limit, offset: (page - 1) * limit };
}

function pageMeta(total, page, limit) {
  const count = Number(total) || 0;
  return {
    total: count,
    page,
    limit,
    pages: Math.max(1, Math.ceil(count / limit)),
  };
}

module.exports = { parsePagination, pageMeta };
