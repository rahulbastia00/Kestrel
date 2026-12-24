"use client";

import { useCallback, useEffect, useState } from "react";

import { apiErrorMessage } from "@/lib/api/types";
import { loadAllMeetings } from "@/lib/meetings/api";
import type { MeetingRecord } from "@/lib/meetings/types";

type AllMeetingsState = {
  data: MeetingRecord[] | null;
  error: { status: number; message: string } | null;
  loading: boolean;
  reload: () => void;
};

export function useAllMeetings(fallback = "We couldn't load the meetings."): AllMeetingsState {
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<MeetingRecord[] | null>(null);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void loadAllMeetings().then((result) => {
      if (!active) return;
      setLoading(false);
      if (result.ok) {
        setData(result.data);
        setError(null);
      } else {
        setData(null);
        setError({ status: result.status, message: apiErrorMessage(result.body, fallback) });
      }
    });
    return () => {
      active = false;
    };
  }, [fallback, version]);

  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    setVersion((current) => current + 1);
  }, []);

  return { data, error, loading, reload };
}
