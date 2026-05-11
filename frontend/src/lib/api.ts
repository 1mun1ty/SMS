import axios, {
  AxiosError,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from "axios";

/**
 * Django origin for server-side requests (SSR) and tooling.
 * In the browser, prefer same-origin `/api/backend` (see next.config.ts rewrites)
 * so phones on Wi‑Fi load the API via the Next host instead of `localhost`
 * (which on a mobile device points at the phone itself).
 */
export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000";

const BACKEND_ORIGIN = API_BASE_URL.replace(/\/$/, "");

/** Proxied path: `/api/backend/*` → `{NEXT_PUBLIC_API_URL}/api/v1/*` */
const BROWSER_API_PREFIX = "/api/backend";

function axiosApiBaseURL(): string {
  if (typeof window === "undefined") {
    return `${BACKEND_ORIGIN}/api/v1`;
  }
  return BROWSER_API_PREFIX;
}

/**
 * Do not set a default Content-Type: application/json — axios would treat every
 * FormData upload as JSON (see defaults.transformRequest) and break multipart
 * endpoints (preview-analyze, analyze-image, face-login, etc.).
 */
export const api = axios.create({
  baseURL: axiosApiBaseURL(),
});

const ACCESS_TOKEN_KEY = "sms_access_token";
const REFRESH_TOKEN_KEY = "sms_refresh_token";

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function setTokens(access: string, refresh?: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(ACCESS_TOKEN_KEY, access);
  if (refresh) localStorage.setItem(REFRESH_TOKEN_KEY, refresh);
}

export function clearTokens() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

function combinedRequestPath(cfg: InternalAxiosRequestConfig): string {
  let url = cfg.url ?? "";
  const base = cfg.baseURL ?? "";
  if (/^https?:\/\//i.test(url)) {
    try {
      const u = new URL(url);
      return `${u.pathname}${u.search}`.toLowerCase();
    } catch {
      return url.toLowerCase();
    }
  }
  const pathPart = url.startsWith("/") || url === "" ? url : `/${url}`;
  const baseNorm = base.replace(/\/+$/, "");
  return `${baseNorm}${pathPart}`.toLowerCase();
}

function stripAuthorizationHeaders(
  headers: InternalAxiosRequestConfig["headers"],
) {
  if (!headers) return;
  try {
    const h = headers as { delete?: (key: string) => void };
    if (typeof h.delete === "function") {
      h.delete("Authorization");
      h.delete("authorization");
      return;
    }
  } catch {
    /* ignore */
  }
  const plain = headers as Record<string, unknown>;
  delete plain.Authorization;
  delete plain.authorization;
}

function isPublicAuthRequest(cfg: InternalAxiosRequestConfig): boolean {
  const path = combinedRequestPath(cfg);
  const markers = [
    "/auth/login",
    "/auth/register",
    "/auth/refresh",
    "/auth/face-login",
    "/auth/verify-identity",
    "/auth/register-face",
    "/monitoring/preview-analyze",
  ];
  return markers.some((m) => path.includes(m));
}

function isPublicAuthUrlLoose(url?: string): boolean {
  if (!url) return false;
  const u = url.toLowerCase();
  return (
    u.includes("auth/login") ||
    u.includes("auth/register") ||
    u.includes("auth/refresh") ||
    u.includes("auth/face-login") ||
    u.includes("auth/verify-identity") ||
    u.includes("auth/register-face") ||
    u.includes("monitoring/preview-analyze")
  );
}

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  // Next dev server issues a 308 redirect for `/api/backend/.../` → `/api/backend/...`
  // on POST. Browsers don't reliably follow 308 for XHR/axios, so normalize to
  // no-trailing-slash in the browser and rely on the rewrite destination to
  // append the slash for Django/DRF.
  if (typeof window !== "undefined" && typeof config.url === "string") {
    const [path, qs] = config.url.split("?", 2);
    // Only strip trailing slashes when there is **no** query string. GETs like
    // `/scheduling/rooms/?page=2` must keep the slash before `?` or Django's
    // trailing-slash routes 404 and paginated lists stay empty.
    if (!qs) {
      const normalizedPath =
        path.length > 1 ? path.replace(/\/+$/, "") : path;
      config.url = normalizedPath;
    } else {
      config.url = `${path}?${qs}`;
    }
  }

  if (isPublicAuthRequest(config)) {
    stripAuthorizationHeaders(config.headers);
  } else {
    const token = getAccessToken();
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

let refreshPromise: Promise<string> | null = null;

async function refreshAccessToken(): Promise<string> {
  const refresh = getRefreshToken();
  if (!refresh) throw new Error("No refresh token");
  const refreshUrl =
    typeof window !== "undefined"
      ? `${BROWSER_API_PREFIX}/auth/refresh/`
      : `${BACKEND_ORIGIN}/api/v1/auth/refresh/`;
  const { data } = await axios.post<{ access: string; refresh?: string }>(
    refreshUrl,
    { refresh },
  );
  setTokens(data.access, data.refresh);
  return data.access;
}

function isAuthEndpoint(url?: string): boolean {
  return isPublicAuthUrlLoose(url);
}

function signInLandingHref(): string {
  if (typeof window === "undefined") return "/face-login";
  const p = window.location.pathname;
  if (p.startsWith("/admin")) return "/admin-login";
  if (p.startsWith("/portal")) return "/portal-login";
  return "/face-login";
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as AxiosRequestConfig & {
      _retried?: boolean;
    };
    const status = error.response?.status;

    if (
      status === 401 &&
      !original._retried &&
      getRefreshToken() &&
      !isAuthEndpoint(original.url)
    ) {
      original._retried = true;
      try {
        refreshPromise ??= refreshAccessToken().finally(() => {
          refreshPromise = null;
        });
        const newAccess = await refreshPromise;
        original.headers = {
          ...(original.headers ?? {}),
          Authorization: `Bearer ${newAccess}`,
        };
        return api.request(original);
      } catch {
        clearTokens();
        if (typeof window !== "undefined") {
          window.location.href = signInLandingHref();
        }
      }
    }
    return Promise.reject(error);
  },
);
