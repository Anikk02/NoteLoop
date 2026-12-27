const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

export function apiFetch(path: string, init: RequestInit = {}) {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('scholarchat_access_token') : null;
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (init.body !== undefined && init.body !== null && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  return fetch(`${API_URL}${path}`, {
    ...init,
    headers,
  });
}

type ApiResult = { data: any; error: { message: string } | null; count?: number };
type Filters = Record<string, string>;

class Query implements PromiseLike<ApiResult> {
  private method = 'GET';
  private body: any;
  private filters: Filters = {};
  private sort?: string;
  private ascending = true;
  private limitCount?: number;
  private singleMode: 'single' | 'maybe' | null = null;
  private head = false;
  private countRequested = false;
  constructor(private table: string) {}
  select(_columns = '*', options?: { count?: string; head?: boolean }) { this.countRequested = Boolean(options?.count); this.head = Boolean(options?.head); return this; }
  order(column: string, options?: { ascending?: boolean }) { this.sort = column; this.ascending = options?.ascending ?? true; return this; }
  limit(count: number) { this.limitCount = count; return this; }
  eq(column: string, value: unknown) { this.filters[column] = String(value); return this; }
  maybeSingle() { this.singleMode = 'maybe'; return this; }
  single() { this.singleMode = 'single'; return this; }
  insert(body: any) { this.method = 'POST'; this.body = body; return this; }
  update(body: any) { this.method = 'PATCH'; this.body = body; return this; }
  delete() { this.method = 'DELETE'; return this; }
  then<TResult1 = ApiResult, TResult2 = never>(onfulfilled?: ((value: ApiResult) => TResult1 | PromiseLike<TResult1>) | null, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
  private async execute(): Promise<ApiResult> {
    const params = new URLSearchParams(this.filters);
    if (this.sort) params.set('order_by', `${this.sort}:${this.ascending ? 'asc' : 'desc'}`);
    if (this.limitCount !== undefined) params.set('limit', String(this.limitCount));
    if (this.countRequested) params.set('include_count', 'true');
    let response: Response;
    try {
      response = await apiFetch(`/api/${this.table}${params.size ? `?${params}` : ''}`, {
        method: this.method,
        headers: {
          ...(this.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: this.body === undefined ? undefined : JSON.stringify(this.body),
      });
      const payload = response.status === 204 ? null : await response.json();
      if (!response.ok) return { data: null, error: { message: payload?.detail || 'Request failed' } };
      if (this.head) return { data: null, count: payload?.count ?? 0, error: null };
      if (this.singleMode) {
        const row = Array.isArray(payload) ? payload[0] : payload;
        if (!row && this.singleMode === 'single') return { data: null, error: { message: 'Expected one row' } };
        return { data: row ?? null, error: null };
      }
      return { data: Array.isArray(payload) ? payload : payload?.rows ?? [], count: payload?.count, error: null };
    } catch (error) {
      return { data: null, error: { message: error instanceof Error ? error.message : 'API unavailable' } };
    }
  }
}

export const api = { from: (table: string) => new Query(table) };
