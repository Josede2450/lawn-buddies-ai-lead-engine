"use client";

import { useCallback, useEffect, useState } from "react";
import { post } from "@/lib/api";
import type { PublicAppointment } from "@/lib/types";
import type { RecentChat } from "./use-assistant";

export type MyAppointment = PublicAppointment & { session_id: string };

/**
 * Upcoming visits booked from this device's chats. Refreshes after each reply (`busy` goes false),
 * and when the tab regains focus, so a visit cancelled by staff disappears.
 */
export function useMyAppointments(recent: RecentChat[], busy: boolean) {
  const ids = recent.map((r) => r.id).join(",");
  const [items, setItems] = useState<MyAppointment[]>([]);

  const refresh = useCallback(() => {
    if (!ids) return Promise.resolve([] as MyAppointment[]);
    return post<{ items: MyAppointment[] }>("/api/public/appointments", { session_ids: ids.split(",") }).then((r) => r.items);
  }, [ids]);

  useEffect(() => {
    if (busy) return;
    let cancelled = false;
    // A failed refresh keeps what is already shown; the chat reports connection problems itself.
    const load = () => refresh().then((list) => { if (!cancelled) setItems(list); }, () => {});
    load();
    window.addEventListener("focus", load);
    return () => { cancelled = true; window.removeEventListener("focus", load); };
  }, [refresh, busy]);

  return items;
}
