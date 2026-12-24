"use client";

import { useCallback, useEffect, useState } from "react";

import { apiErrorMessage } from "@/lib/api/types";
import { loadAllGroups, loadAllMemberships } from "@/lib/organization/api";
import type { GroupRecord, MembershipRecord } from "@/lib/organization/types";

export type TeamDirectoryError = {
  status: number;
  message: string;
};

type DirectoryState = {
  key: number;
  memberships: MembershipRecord[];
  groups: GroupRecord[];
  error: TeamDirectoryError | null;
};

export function useTeamDirectory() {
  const [state, setState] = useState<DirectoryState | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.all([loadAllMemberships(), loadAllGroups()]).then(
      ([memberResult, groupResult]) => {
        if (!active) return;
        if (!memberResult.ok) {
          setState({
            key: reloadKey,
            memberships: [],
            groups: [],
            error: {
              status: memberResult.status,
              message: apiErrorMessage(
                memberResult.body,
                "We couldn't load the organization members.",
              ),
            },
          });
          return;
        }
        if (!groupResult.ok) {
          setState({
            key: reloadKey,
            memberships: [],
            groups: [],
            error: {
              status: groupResult.status,
              message: apiErrorMessage(
                groupResult.body,
                "We couldn't load the organization groups.",
              ),
            },
          });
          return;
        }
        setState({
          key: reloadKey,
          memberships: memberResult.data,
          groups: groupResult.data,
          error: null,
        });
      },
    );

    return () => {
      active = false;
    };
  }, [reloadKey]);

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  const current = state?.key === reloadKey ? state : null;
  return {
    memberships: current?.memberships ?? null,
    groups: current?.groups ?? null,
    loading: current === null,
    error: current?.error ?? null,
    reload,
  };
}
