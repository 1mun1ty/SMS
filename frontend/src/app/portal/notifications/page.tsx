"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { toast } from "sonner";
import Link from "next/link";
import { api } from "@/lib/api";
import type { Paginated, StudentNotification } from "@/lib/types";

export default function NotificationsPage() {
  const qc = useQueryClient();

  useEffect(() => {
    void qc.invalidateQueries({ queryKey: ["notifications-unread"] });
  }, [qc]);

  const { data, isLoading } = useQuery({
    queryKey: ["portal-notifications"],
    queryFn: async () => {
      const { data } = await api.get<Paginated<StudentNotification>>(
        "/scheduling/notifications/",
      );
      return data;
    },
  });

  const markReadMut = useMutation({
    mutationFn: async (id: number) => {
      await api.post(`/scheduling/notifications/${id}/read/`);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["portal-notifications"] });
      await qc.invalidateQueries({ queryKey: ["notifications-unread"] });
    },
    onError: () => toast.error("Could not update notification."),
  });

  const markAllMut = useMutation({
    mutationFn: async () => {
      await api.post("/scheduling/notifications/mark_all_read/");
    },
    onSuccess: async () => {
      toast.success("All marked read.");
      await qc.invalidateQueries({ queryKey: ["portal-notifications"] });
      await qc.invalidateQueries({ queryKey: ["notifications-unread"] });
    },
    onError: () => toast.error("Could not mark all read."),
  });

  const rows = data?.results ?? [];
  const unread = rows.filter((n) => !n.read_at).length;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Notifications</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Updates about new classes and other portal messages.
          </p>
        </div>
        {unread > 0 && (
          <button
            type="button"
            disabled={markAllMut.isPending}
            onClick={() => markAllMut.mutate()}
            className="btn-secondary text-sm"
          >
            Mark all read
          </button>
        )}
      </div>

      <ul className="mt-8 space-y-3">
        {isLoading ? (
          <li className="text-gray-500">Loading…</li>
        ) : rows.length === 0 ? (
          <li className="text-gray-500">You have no notifications yet.</li>
        ) : (
          rows.map((n) => (
            <li
              key={n.id}
              className={`card border-l-4 p-4 ${
                n.read_at
                  ? "border-gray-200 dark:border-gray-700"
                  : "border-brand-500"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-semibold">{n.title}</div>
                  {n.body ? (
                    <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                      {n.body}
                    </p>
                  ) : null}
                  <div className="mt-2 text-xs text-gray-400">
                    {new Date(n.created_at).toLocaleString()}
                  </div>
                  {n.link ? (
                    <Link
                      href={n.link || "#"}
                      className="mt-2 inline-block text-sm text-brand-700 hover:underline dark:text-brand-300"
                    >
                      Open link
                    </Link>
                  ) : null}
                </div>
                {!n.read_at && (
                  <button
                    type="button"
                    disabled={markReadMut.isPending}
                    onClick={() => markReadMut.mutate(n.id)}
                    className="btn-ghost shrink-0 text-sm"
                  >
                    Mark read
                  </button>
                )}
              </div>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
