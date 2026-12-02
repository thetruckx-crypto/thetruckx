import { Request, Response } from 'express';

export interface PaginationParams {
  limit?: number;
  offset: number;
  page?: number;
  paginatedEnvelope: boolean;
}

const MAX_PAGE_LIMIT = 500;

/**
 * Parses optional ?limit=, ?offset=, ?page=, and ?paginated=true query parameters.
 * Preserves full-array backwards compatibility when no limit/page is specified.
 */
export function parsePaginationParams(query: Request['query']): PaginationParams {
  const rawLimit = query.limit !== undefined ? Number(query.limit) : undefined;
  const rawPage = query.page !== undefined ? Number(query.page) : undefined;
  const rawOffset = query.offset !== undefined ? Number(query.offset) : undefined;

  const hasLimit = rawLimit !== undefined && Number.isFinite(rawLimit) && rawLimit > 0;
  const hasPage = rawPage !== undefined && Number.isFinite(rawPage) && rawPage > 0;

  const limit = hasLimit
    ? Math.min(Math.floor(rawLimit!), MAX_PAGE_LIMIT)
    : hasPage
      ? 50
      : undefined;

  const offset =
    rawOffset !== undefined && Number.isFinite(rawOffset) && rawOffset >= 0
      ? Math.floor(rawOffset)
      : hasPage && limit
        ? (Math.floor(rawPage!) - 1) * limit
        : 0;

  return {
    limit,
    offset,
    page: hasPage ? Math.floor(rawPage!) : limit ? Math.floor(offset / limit) + 1 : undefined,
    paginatedEnvelope: query.paginated === 'true',
  };
}

/**
 * Applies optional slicing & X-Total-Count header while keeping default array response
 * unless ?paginated=true is explicitly requested.
 */
export function sendPaginatedResponse<T>(
  res: Response,
  rows: T[],
  params: PaginationParams
) {
  const total = rows.length;
  res.setHeader('X-Total-Count', String(total));

  const sliced =
    params.limit !== undefined
      ? rows.slice(params.offset, params.offset + params.limit)
      : rows;

  if (params.paginatedEnvelope) {
    return res.json({
      data: sliced,
      total,
      limit: params.limit ?? total,
      offset: params.offset,
      page: params.page ?? 1,
    });
  }

  return res.json(sliced);
}
