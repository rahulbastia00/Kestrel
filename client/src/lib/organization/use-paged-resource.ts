"use client";

import { useCallback, useEffect, useState } from "react";

import { apiErrorMessage, type ApiResult } from "@/lib/api/types";
import type { Paginated } from "@/lib/organization/types";

type ResourceError = { status: number; message: string };

type ResourceState<T> = {
  key: string;
  data: Paginated<T> | null;
  error: ResourceError | null;
};

export function usePagedResource<T>(
  load: (page: number) => Promise<ApiResult<Paginated<T>>>,
  fallbackError: string,
) {
  const [page, setPageState] = useState(1);
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<ResourceState<T> | null>(null);
  const key = `${page}:${version}`;

  useEffect(() => {
    let active = true;
    void load(page).then((result) => {
      if (!active) return;
      if (result.ok) {
        setState({ key, data: result.data, error: null });
      } else {
        setState({
          key,
          data: null,
          error: { status: result.status, message: apiErrorMessage(result.body, fallbackError) },
        });
      }
    });
    return () => {
      active = false;
    };
  }, [fallbackError, key, load, page]);

  const loading = state?.key !== key;
  const setPage = useCallback((nextPage: number) => {
    setPageState(Math.max(1, Math.floor(nextPage)));
  }, []);
  const reload = useCallback((resetToFirstPage = false) => {
    if (resetToFirstPage) setPageState(1);
    setVersion((current) => current + 1);
  }, []);

  return {
    page,
    setPage,
    loading,
    data: loading ? null : (state?.data ?? null),
    error: loading ? null : (state?.error ?? null),
    reload,
  };
}
