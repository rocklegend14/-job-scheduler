export interface PageParams {
  page: number;
  pageSize: number;
  offset: number;
}

const MAX_PAGE_SIZE = 100;

export function parsePagination(query: Record<string, unknown>): PageParams {
  const page = Math.max(1, parseInt(String(query.page ?? '1'), 10) || 1);
  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, parseInt(String(query.pageSize ?? '20'), 10) || 20),
  );
  return { page, pageSize, offset: (page - 1) * pageSize };
}

export function paginated<T>(rows: T[], total: number, params: PageParams) {
  return {
    data: rows,
    pagination: {
      page: params.page,
      pageSize: params.pageSize,
      total,
      totalPages: Math.ceil(total / params.pageSize),
    },
  };
}
