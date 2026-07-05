import { describe, expect, it } from 'vitest';
import { parsePagination, paginated } from '../src/utils/pagination';

describe('parsePagination', () => {
  it('defaults to page 1, pageSize 20', () => {
    expect(parsePagination({})).toEqual({ page: 1, pageSize: 20, offset: 0 });
  });

  it('computes offset from page and pageSize', () => {
    expect(parsePagination({ page: '3', pageSize: '10' })).toEqual({ page: 3, pageSize: 10, offset: 20 });
  });

  it('clamps pageSize to a maximum of 100', () => {
    expect(parsePagination({ pageSize: '5000' }).pageSize).toBe(100);
  });

  it('ignores invalid input and falls back to defaults', () => {
    expect(parsePagination({ page: 'abc', pageSize: 'xyz' })).toEqual({ page: 1, pageSize: 20, offset: 0 });
  });
});

describe('paginated', () => {
  it('shapes rows with pagination metadata', () => {
    const result = paginated([1, 2, 3], 45, { page: 2, pageSize: 3, offset: 3 });
    expect(result.data).toEqual([1, 2, 3]);
    expect(result.pagination).toEqual({ page: 2, pageSize: 3, total: 45, totalPages: 15 });
  });
});
