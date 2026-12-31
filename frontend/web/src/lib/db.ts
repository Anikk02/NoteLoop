import { useEffect, useState, useCallback } from 'react';
import { api } from './api';

export function useApiQuery<T>(
  table: string,
  select = '*',
  order?: { column: string; ascending?: boolean }
) {
  const [data, setData] = useState<T[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    let query = api.from(table).select(select);
    if (order) query = query.order(order.column, { ascending: order.ascending ?? false });
    const { data: rows, error: err } = await query;
    if (err) {
      setError(err.message);
      setData(null);
    } else {
      setError(null);
      setData((rows ?? []) as T[]);
    }
    setLoading(false);
  }, [table, select, order?.column, order?.ascending]);

  useEffect(() => {
    setLoading(true);
    void refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
}

export async function insertRow<T extends Record<string, unknown>>(
  table: string,
  row: T
): Promise<{ data: Record<string, unknown>[] | null; error: string | null }> {
  const { data: rows, error } = await api.from(table).insert(row).select();
  return { data: rows, error: error ? error.message : null };
}

export async function insertRows<T extends Record<string, unknown>>(
  table: string,
  rows: T[]
): Promise<{ data: Record<string, unknown>[] | null; error: string | null }> {
  const { data, error } = await api.from(table).insert(rows).select();
  return { data, error: error ? error.message : null };
}

export async function updateRow(
  table: string,
  id: string,
  patch: Record<string, unknown>
): Promise<string | null> {
  const { error } = await api.from(table).update(patch).eq('id', id);
  return error ? error.message : null;
}

export async function deleteRow(table: string, id: string): Promise<string | null> {
  const { error } = await api.from(table).delete().eq('id', id);
  return error ? error.message : null;
}
