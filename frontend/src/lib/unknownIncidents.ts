import { api } from "./api";
import type { Camera } from "./types";
import type { PaginatedResponse } from "./cameras";

export type UnknownIncident = {
  id: number;
  camera: number | null;
  created_by: number | null;
  created_at: string;
  snapshot: string | null;
  annotated_snapshot?: string | null;
  faces_count: number;
  bodies_count: number;
  analysis: unknown;
};

export async function captureUnknownIncident(input: {
  image: Blob;
  camera?: Pick<Camera, "id"> | null;
}): Promise<UnknownIncident | { detail: string }> {
  const fd = new FormData();
  fd.append("image", input.image, "unknown.jpg");
  if (input.camera?.id) fd.append("camera", String(input.camera.id));

  const { data } = await api.post<UnknownIncident | { detail: string }>(
    "/monitoring/unknown-incidents/capture/",
    fd,
    { headers: { "Content-Type": "multipart/form-data" }, timeout: 30_000 },
  );
  return data;
}

export async function listUnknownIncidents(params?: {
  camera?: number;
  limit?: number;
}): Promise<UnknownIncident[]> {
  const { data } = await api.get<PaginatedResponse<UnknownIncident> | UnknownIncident[]>(
    "/monitoring/unknown-incidents/",
    {
      params: {
        ...(params?.camera ? { camera: params.camera } : {}),
        ...(params?.limit ? { page_size: params.limit } : {}),
        ordering: "-created_at",
      },
    },
  );
  return Array.isArray(data) ? data : data.results;
}

