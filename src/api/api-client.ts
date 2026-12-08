import { captureTabSnapshotWrite, invalidateTabSnapshots } from "@/lib/tab-first-screen-snapshot";
import { serverSessionContext, isUserSession, type ApiResult, type AuthSessionResponse } from "./contracts";
import { ApiError, asApiError, parseRetryAfterMs } from "./errors";
import type { RefreshCredentialMode, SessionSnapshot, SessionVault } from "./session-vault";
import { withSessionCookieLock } from "./session-cookie-lock";
import { acquireRotationNonce, clearRotationNonce, discardRotationNonce } from "./session-rotation-nonce";
import { reportNativeSessionStage } from "./native-session-storage";
import { invalidatePassiveTabReads } from "@/lib/passive-read-window";
import { remoteAccountScope } from "@/lib/remote-account-epoch";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface HttpRequest {
  url: string;
  method: HttpMethod;
  headers: Record<string, string>;
  body?: unknown;
  timeoutMs: number;
  signal?: AbortSignal;
  withCredentials?: boolean;
  keepalive?: boolean;
}

export interface HttpResponse {
  status: number;
  data: unknown;
  headers: Record<string, string>;
}

function responseHeader(response: HttpResponse, header: string): string | undefined {
  return Object.entries(response.headers ?? {}).find(([name]) => name.toLowerCase() === header)?.[1];
}

function responseRetryAfterMs(response: HttpResponse): number | undefined {
  return parseRetryAfterMs(responseHeader(response, "retry-after"));
}

function responseDateMs(response: HttpResponse): number | undefined {
  const date = responseHeader(response, "date");
  if (typeof date !== "string") return undefined;
  const time = Date.parse(date);
  return Number.isFinite(time) && new Date(time).toUTCString() === date.trim() ? time : undefined;
}

export interface HttpTransport {
  request(request: HttpRequest): Promise<HttpResponse>;
  upload?(request: HttpUploadRequest): Promise<HttpResponse>;
  download?(request: HttpDownloadRequest): Promise<{ status: number; filePath?: string; blob?: Blob; retryAfterMs?: number }>;
}

export interface HttpUploadRequest {
  url: string;
  filePath: string;
  name: string;
  headers: Record<string, string>;
  timeoutMs: number;
  signal?: AbortSignal;
  formData?: Record<string, string>;
}

export interface HttpDownloadRequest {
  url: string;
  headers: Record<string, string>;
  timeoutMs: number;
  signal?: AbortSignal;
}

export interface ApiRequest {
  path: string;
  method?: HttpMethod;
  body?: unknown;
  authenticated?: boolean;
  idempotencyKey?: string;
  timeoutMs?: number;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** H5 reports that must survive navigation. */
  keepalive?: boolean;
  acceptedResponses?: ReadonlyArray<{
    status: number;
    code: number;
    message: string;
  }>;
  parseResponseData?: (data: unknown, status: number, envelope: { code: number; message: string }, serverDateMs?: number) => unknown;
  /** false protects a rejected secret-bearing command. "refresh-only" renews the session without replaying the request. */
  retryAfterAuth?: boolean | "refresh-only";
  beforeAuthRetry?: () => void;
}

export interface ApiClient {
  /** Holds the current authentication identity across a multi-request operation. */
  captureSessionGuard?(): () => void;
  /** Absolute Retry-After deadline for the current account and GET path. */
  readCooldownUntil?(path: string): number | undefined;
  request<T>(request: ApiRequest): Promise<T>;
  upload<T>(request: ApiUploadRequest): Promise<T>;
  download?(request: { path: string; signal?: AbortSignal }): Promise<string>;
  refreshSession(expectedRevision?: number): Promise<SessionSnapshot>;
}

export interface ApiUploadRequest {
  path: string;
  filePath: string;
  name?: string;
  authenticated?: boolean;
  idempotencyKey?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  formData?: Record<string, string>;
}

interface ApiClientOptions {
  baseUrl: string;
  transport: HttpTransport;
  vault: SessionVault;
  onUnauthorized?: (reason?: string) => void | Promise<void>;
  onSessionRefreshed?: () => void;
  allowInsecureHttp?: boolean;
  refreshCredentialMode?: RefreshCredentialMode;
  nativeRefreshRecovery?: boolean;
}

function normalizeBaseUrl(value: string, allowInsecureHttp: boolean): string {
  const baseUrl = value.trim().replace(/\/+$/, "");
  let protocol = "";
  if (typeof URL === "function") {
    try {
      protocol = new URL(baseUrl).protocol;
    } catch {
      // Keep the same configuration error in browser runtimes.
    }
  } else {
    // App Plus service JS does not provide the browser URL constructor.
    const match = /^(https?):\/\/(?:\[[\da-f:.]+\]|[a-z\d.-]+)(?::(\d{1,5}))?(?:\/[^\s?#]*)?$/i.exec(baseUrl);
    if (match && (!match[2] || Number(match[2]) <= 65535)) protocol = `${match[1].toLowerCase()}:`;
  }
  if (protocol !== "https:" && protocol !== "http:") {
    throw new ApiError({ kind: "configuration", message: "API_BASE_URL_INVALID" });
  }
  if (protocol === "http:" && !allowInsecureHttp) {
    throw new ApiError({ kind: "configuration", message: "API_HTTPS_REQUIRED" });
  }
  return baseUrl;
}

function isEnvelope(value: unknown): value is ApiResult<unknown> {
  if (!value || typeof value !== "object") return false;
  const envelope = value as Partial<ApiResult<unknown>>;
  return typeof envelope.code === "number" && typeof envelope.message === "string" && "data" in envelope;
}

function decodeTransportData(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

function authFailure(status: number, code?: number, message = ""): boolean {
  if (terminalAuthFailure(status, code, message)) return true;
  if (status !== 401 && code !== 401) return false;
  return /^(AUTH_REQUIRED|USER_AUTH_REQUIRED|TOKEN_|USER_REFRESH_TOKEN_|REFRESH_)/.test(message);
}

/** A blocklisted account is a terminal server decision, never a refreshable token expiry. */
function terminalAuthFailure(status: number, code?: number, message = ""): boolean {
  return (status === 403 || code === 403)
    && (message === "ACCOUNT_BLOCKLISTED" || message === "USER_REFRESH_NOT_ALLOWED");
}

function authenticatedSession(value: unknown, credentialMode: RefreshCredentialMode): value is AuthSessionResponse & {
  accessToken: string;
} {
  if (!value || typeof value !== "object") return false;
  const session = value as Partial<AuthSessionResponse>;
  return (
    typeof session.accessToken === "string"
    && session.accessToken.length > 0
    && (credentialMode === "cookie"
      ? session.refreshToken === null
      : typeof session.refreshToken === "string" && session.refreshToken.length > 0)
    && typeof session.tokenType === "string"
    && session.tokenType.toLowerCase() === "bearer"
    && isUserSession(session.user)
  );
}

export function createApiClient(options: ApiClientOptions): ApiClient {
  const baseUrl = normalizeBaseUrl(options.baseUrl, options.allowInsecureHttp ?? true);
  const refreshCredentialMode = options.refreshCredentialMode ?? "token";
  let refreshInFlight: Promise<SessionSnapshot> | null = null;
  const readCooldowns = new Map<string, { until: number; error: ApiError }>();
  const requestUrl = (path: string) => `${baseUrl}/${path.replace(/^\/+/, "")}`;
  const cooldownKey = (url: string) => JSON.stringify([url,
    remoteAccountScope.snapshot(), options.vault.read()?.user.userId ?? null]);
  const readCooldownUntil = (path: string) => readCooldowns.get(cooldownKey(requestUrl(path)))?.until;

  function businessWrite(request: HttpRequest): boolean {
    if (request.method === "GET") return false;
    const path = request.url.slice(baseUrl.length).split("?")[0];
    // These live POST reads/socket tickets do not change displayed business facts.
    if (request.method === "POST" && ["/api/app/trade-in/eligibility", "/api/app/trade-in/quote",
      "/api/app/trade-in/capacity-quote", "/api/orders/quote", "/api/withdrawals/eligibility",
      "/api/app/support/realtime-ticket"].includes(path)) return false;
    // Background reports do not change business snapshots.
    if (path === "/api/app/presence/heartbeat" || path === "/api/app/download-clicks") return false;
    // Browsing observations and phone runtime reporting keep their own cadence.
    return !/^\/api\/(?:app\/analytics\/events|tasks\/phone\/runtime|growth\/day-one\/page-observations|store\/products\/[^/]+\/detail-observation|genesis\/secondary-market\/observation|share\/event)(?:$|\/)/.test(path)
      && !path.startsWith("/auth/");
  }

  async function execute<T>(
    request: HttpRequest,
    { acceptedResponses = [], parseResponseData }: Pick<ApiRequest, "acceptedResponses" | "parseResponseData"> = {},
  ): Promise<T> {
    const snapshotWrite = captureTabSnapshotWrite();
    const key = request.method === "GET" ? cooldownKey(request.url) : null;
    const cooldown = key ? readCooldowns.get(key) : undefined;
    if (cooldown && Date.now() < cooldown.until) throw new ApiError({ ...cooldown.error,
      message: cooldown.error.message, retryAfterMs: Math.max(0, cooldown.until - Date.now()) });
    if (key) readCooldowns.delete(key);
    let response: HttpResponse;
    try {
      const send = () => options.transport.request(request);
      response = refreshCredentialMode === "cookie" && request.method === "POST"
        && request.url.startsWith(`${baseUrl}/auth/users/`)
        && request.url !== `${baseUrl}/auth/users/refresh`
        // Logout revokes the whole refresh chain even if another tab rotates
        // concurrently. It must remain available if Web Locks is disabled.
        && request.url !== `${baseUrl}/auth/users/logout`
        // Snapshot discard uses only its captured Bearer and never changes cookies.
        && request.url !== `${baseUrl}/auth/users/session/discard`
        ? await withSessionCookieLock(send)
        : await send();
    } catch (error) {
      throw asApiError(error);
    }

    const retryAfterMs = responseRetryAfterMs(response);
    const responseData = decodeTransportData(response.data);
    const envelope = isEnvelope(responseData) ? responseData : null;
    const explicitlyAccepted = !!envelope && acceptedResponses.some(
      (accepted) => accepted.status === response.status
        && accepted.code === envelope.code
        && accepted.message === envelope.message,
    );
    const endedReason = envelope?.data && typeof envelope.data === "object"
      ? (envelope.data as { sessionEndedReason?: string }).sessionEndedReason : undefined;
    if (authFailure(response.status, envelope?.code, envelope?.message) || ((response.status === 401 || response.status === 403) && endedReason)) {
      throw new ApiError({
        kind: "auth",
        message: envelope?.message || "AUTH_REQUIRED",
        status: response.status,
        code: envelope?.code,
        sessionEndedReason: endedReason,
        retryAfterMs,
      });
    }
    if ((response.status < 200 || response.status >= 300) && !explicitlyAccepted) {
      const purchaseConflict = request.method === "POST" && response.status === 409 && envelope?.code === 409
        && envelope.message === "PURCHASE_PAYMENT_EXISTING_INTENT_REQUIRED"
        && [`${baseUrl}/api/app/purchase-payment-quotes`, `${baseUrl}/api/app/purchase-payment-intents`].includes(request.url)
        && envelope.data && typeof envelope.data === "object"
        ? envelope.data as { intentNo?: unknown } : undefined;
      const providerDenial = request.method === "POST" && request.url === `${baseUrl}/api/app/deposits/vietqr/intents`
        && response.status === 422 && envelope?.code === 422 && envelope.message === "HDPAY_ORDER_CREATE_REJECTED"
        && envelope.data && typeof envelope.data === "object" && !Array.isArray(envelope.data)
        ? envelope.data as { providerReason?: unknown } : null;
      const failure = new ApiError({
        kind: "http",
        message: envelope?.message || `HTTP_${response.status}`,
        status: response.status,
        code: envelope?.code,
        retryable: response.status >= 500,
        retryAfterMs,
        responseDateMs: responseDateMs(response),
        providerReason: typeof providerDenial?.providerReason === "string" ? providerDenial.providerReason : undefined,
        purchaseIntentNo: typeof purchaseConflict?.intentNo === "string" && purchaseConflict.intentNo.trim() ? purchaseConflict.intentNo : undefined,
      });
      if (key && response.status === 429) readCooldowns.set(key, { until: Date.now() + (retryAfterMs ?? 30_000), error: failure });
      throw failure;
    }
    if (!envelope) {
      throw new ApiError({ kind: "protocol", message: "API_ENVELOPE_INVALID", status: response.status, retryAfterMs });
    }
    if (envelope.code !== 0 && !explicitlyAccepted) {
      throw new ApiError({
        kind: "business",
        message: envelope.message || "BUSINESS_ERROR",
        status: response.status,
        code: envelope.code,
        retryAfterMs,
      });
    }
    if (businessWrite(request)) { invalidatePassiveTabReads(); invalidateTabSnapshots(undefined, snapshotWrite); }
    return (parseResponseData ? parseResponseData(envelope.data, response.status, envelope, responseDateMs(response)) : envelope.data) as T;
  }

  async function terminateSession(
    expectedRevision: number,
    message = "SESSION_EXPIRED",
    status = 401,
    code = 401,
  ): Promise<never> {
    if (!options.vault.clearIfUnchanged(expectedRevision)) {
      throw new ApiError({ kind: "auth", message: "SESSION_CHANGED_DURING_REFRESH" });
    }
    if (refreshCredentialMode === "cookie") discardRotationNonce();
    await options.onUnauthorized?.(message);
    throw new ApiError({ kind: "auth", message, status, code });
  }

  async function expireSession(expectedRevision: number): Promise<never> {
    return terminateSession(expectedRevision);
  }

  function endedSessionReason(error: ApiError, session: SessionSnapshot | null): string | undefined {
    // A suspended H5 tab can miss the successor sent over BroadcastChannel.
    if (error.sessionEndedReason === "SESSION_ROTATED" && refreshCredentialMode === "cookie"
        && session?.sessionChainId && session.sessionSyncKey) return undefined;
    return error.sessionEndedReason;
  }

  async function refreshNow(rotationNonce?: string): Promise<SessionSnapshot> {
    const revision = options.vault.revision();
    const current = options.vault.read();
    if (refreshCredentialMode === "token" && !current?.refreshToken) return expireSession(revision);
    try {
      reportNativeSessionStage("REFRESH_BEGIN");
      const data = await execute<AuthSessionResponse>({
        url: `${baseUrl}/auth/users/refresh`,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(refreshCredentialMode === "cookie" ? { "X-Nexion-Refresh-Mode": "cookie" } : {}),
          ...(rotationNonce ? { "X-NexGrid-Rotation-Key": rotationNonce } : {}),
        },
        ...(refreshCredentialMode === "token" ? { body: { refreshToken: current!.refreshToken } } : {}),
        timeoutMs: 12_000,
        withCredentials: refreshCredentialMode === "cookie",
      });
      if (!authenticatedSession(data, refreshCredentialMode)) {
        reportNativeSessionStage("REFRESH_RESPONSE_INVALID");
        throw new ApiError({ kind: "protocol", message: "AUTH_RESPONSE_INVALID" });
      }
      if (current && (data.user.userId !== current.user.userId
          || (refreshCredentialMode === "cookie" && current.sessionChainId
            && (data.sessionChainId !== current.sessionChainId
              || (current.sessionSyncKey && data.sessionSyncKey !== current.sessionSyncKey))))) {
        reportNativeSessionStage("REFRESH_DENIED");
        return expireSession(revision);
      }
      reportNativeSessionStage("REFRESH_SERVER_ACCEPTED");
      const next: SessionSnapshot = {
        ...serverSessionContext(data),
        accessToken: data.accessToken,
        refreshToken: refreshCredentialMode === "cookie" ? "" : data.refreshToken as string,
        tokenType: data.tokenType,
        user: data.user,
        refreshCredentialMode,
        sessionSyncKey: typeof data.sessionSyncKey === "string" ? data.sessionSyncKey : undefined,
      };
      const commitRevision = options.vault.revision();
      if (commitRevision !== revision && !options.vault.isRefreshContinuation(revision)) {
        throw new ApiError({ kind: "auth", message: "SESSION_CHANGED_DURING_REFRESH" });
      }
      const previousAccessToken = options.vault.read()?.accessToken;
      if (!options.vault.refreshIfUnchanged(next, commitRevision)) {
        throw new ApiError({ kind: "auth", message: "SESSION_CHANGED_DURING_REFRESH" });
      }
      reportNativeSessionStage("REFRESH_COMMITTED");
      if (current && next.accessToken !== previousAccessToken) {
        try { options.onSessionRefreshed?.(); } catch { /* The accepted session remains committed. */ }
      }
      return next;
    } catch (error) {
      if (
        error instanceof ApiError
        && (error.message === "SESSION_EXPIRED" || error.message === "SESSION_CHANGED_DURING_REFRESH")
      ) {
        reportNativeSessionStage(error.message === "SESSION_EXPIRED" ? "REFRESH_DENIED" : "REFRESH_SUPERSEDED");
        throw error;
      }
      const apiError = asApiError(error);
      if (options.nativeRefreshRecovery && apiError.message === "USER_REFRESH_ROTATION_SUPERSEDED") {
        return terminateSession(revision, apiError.sessionEndedReason ?? "SESSION_EXPIRED");
      }
      // A denial from the refresh endpoint is terminal, unlike a resource's
      // ordinary permission 403. Never evict a newer revision or an empty boot.
      if (current && (apiError.kind === "auth" || apiError.status === 401 || apiError.status === 403
          || apiError.code === 401 || apiError.code === 403)) {
        reportNativeSessionStage("REFRESH_DENIED");
        return terminateSession(revision, apiError.sessionEndedReason ?? "SESSION_EXPIRED");
      }
      reportNativeSessionStage("REFRESH_FAILED");
      throw apiError;
    }
  }

  function refreshSession(expectedRevision?: number): Promise<SessionSnapshot> {
    if (!refreshInFlight) {
      const revision = options.vault.revision();
      const requireCurrentRevision = () => {
        if (expectedRevision !== undefined && expectedRevision !== options.vault.revision()) {
          throw new ApiError({ kind: "auth", message: "SESSION_CHANGED_DURING_REFRESH" });
        }
      };
      const refresh = refreshCredentialMode === "cookie"
        ? withSessionCookieLock(async () => {
          // Another H5 tab may rotate the shared cookie while this one waits.
          requireCurrentRevision();
          const nonce = acquireRotationNonce();
          let session: SessionSnapshot;
          try {
            session = await refreshNow(nonce);
          } catch (error) {
            if (asApiError(error).message !== "USER_REFRESH_ROTATION_SUPERSEDED") throw error;
            // Another tab may still be installing the newer shared cookie.
            await new Promise(resolve => setTimeout(resolve, 100));
            requireCurrentRevision();
            try {
              session = await refreshNow(nonce);
            } catch (retryError) {
              if (asApiError(retryError).message === "USER_REFRESH_ROTATION_SUPERSEDED") {
                return terminateSession(revision);
              }
              throw retryError;
            }
          }
          clearRotationNonce(nonce);
          return session;
        }) : (async () => {
          requireCurrentRevision();
          return refreshNow(options.nativeRefreshRecovery ? options.vault.prepareRefreshRotation() : undefined);
        })();
      refreshInFlight = refresh.catch(async (error: unknown) => {
        const apiError = asApiError(error);
        if ((apiError.message === "COOKIE_LOCK_UNAVAILABLE"
            || apiError.message === "COOKIE_ROTATION_STORAGE_UNAVAILABLE") && options.vault.read()
            && options.vault.clearIfUnchanged(revision)) await options.onUnauthorized?.();
        throw apiError;
      }).finally(() => {
        refreshInFlight = null;
      });
    }
    return refreshInFlight;
  }

  async function request<T>(apiRequest: ApiRequest): Promise<T> {
    const authenticated = apiRequest.authenticated !== false;
    let session = options.vault.read();
    const sessionRevision = options.vault.revision();
    const responseGuard = authenticated ? captureSessionGuard() : () => {};
    if (authenticated && !session?.accessToken) {
      // A protected prefetch started from Login has no authority to mutate the
      // global auth lifecycle. Treat the missing vault as a local caller-state
      // error; onUnauthorized is reserved for a session that existed and was
      // rejected/expired by the server. This also prevents a stale pre-login
      // promise from clearing a newer successful login.
      throw new ApiError({ kind: "auth", message: "AUTH_SESSION_REQUIRED" });
    }

    const headers: Record<string, string> = {
      ...(apiRequest.headers ?? {}),
      "Content-Type": "application/json",
    };
    if (authenticated && session?.accessToken) {
      headers.Authorization = `${session.tokenType || "Bearer"} ${session.accessToken}`;
    }
    if (apiRequest.idempotencyKey) headers["Idempotency-Key"] = apiRequest.idempotencyKey;

    const httpRequest: HttpRequest = {
      url: requestUrl(apiRequest.path),
      method: apiRequest.method ?? "GET",
      headers,
      timeoutMs: apiRequest.timeoutMs ?? 12_000,
      signal: apiRequest.signal,
      withCredentials: refreshCredentialMode === "cookie",
      ...(apiRequest.keepalive ? { keepalive: true } : {}),
    };
    if (apiRequest.body !== undefined) httpRequest.body = apiRequest.body;

    try {
      const result = await execute<T>(httpRequest, apiRequest);
      responseGuard();
      return result;
    } catch (error) {
      const apiError = asApiError(error);
      const refreshOnly = apiRequest.retryAfterAuth === "refresh-only";
      const unauthorized = apiError.kind === "auth" || (refreshOnly && (apiError.status === 401 || apiError.code === 401));
      if (!authenticated || !unauthorized) throw apiError;
      const endedReason = endedSessionReason(apiError, session);
      if (endedReason) return terminateSession(sessionRevision, endedReason);
      if (terminalAuthFailure(apiError.status ?? 0, apiError.code, apiError.message)) {
        return terminateSession(sessionRevision, apiError.message, apiError.status ?? 403, apiError.code ?? 403);
      }
      if (apiRequest.retryAfterAuth === false) throw apiError;
      const latest = options.vault.read();
      if (!session || !latest || latest.user.userId !== session.user.userId
          || (options.vault.revision() !== sessionRevision && !options.vault.isRefreshContinuation(sessionRevision))) {
        throw new ApiError({ kind: "auth", message: "SESSION_CHANGED_DURING_REQUEST" });
      }
      const refreshed = latest?.accessToken && latest.accessToken !== session?.accessToken
        ? latest
        : await refreshSession();
      if (options.vault.revision() !== sessionRevision && !options.vault.isRefreshContinuation(sessionRevision)) {
        throw new ApiError({ kind: "auth", message: "SESSION_CHANGED_DURING_REQUEST" });
      }
      if (refreshOnly) throw apiError;
      apiRequest.beforeAuthRetry?.();
      const retryRevision = options.vault.revision();
      try {
        const result = await execute<T>(
          {
            ...httpRequest,
            headers: {
              ...httpRequest.headers,
              Authorization: `${refreshed.tokenType || "Bearer"} ${refreshed.accessToken}`,
            },
          },
          apiRequest,
        );
        responseGuard();
        return result;
      } catch (retryError) {
        const rejected = asApiError(retryError);
        if (rejected.kind === "auth" && options.vault.revision() === retryRevision) {
          return terminateSession(retryRevision, rejected.sessionEndedReason ?? rejected.message, rejected.status ?? 401, rejected.code ?? 401);
        }
        throw rejected;
      }
    }
  }

  async function upload<T>(apiRequest: ApiUploadRequest): Promise<T> {
    if (!options.transport.upload) {
      throw new ApiError({ kind: "configuration", message: "FILE_UPLOAD_TRANSPORT_UNAVAILABLE" });
    }
    const authenticated = apiRequest.authenticated !== false;
    let session = options.vault.read();
    const sessionRevision = options.vault.revision();
    if (authenticated && !session?.accessToken) {
      throw new ApiError({ kind: "auth", message: "AUTH_SESSION_REQUIRED" });
    }
    const headers: Record<string, string> = {};
    if (authenticated && session?.accessToken) {
      headers.Authorization = `${session.tokenType || "Bearer"} ${session.accessToken}`;
    }
    if (apiRequest.idempotencyKey) headers["Idempotency-Key"] = apiRequest.idempotencyKey;
    const uploadRequest: HttpUploadRequest = {
      url: `${baseUrl}/${apiRequest.path.replace(/^\/+/, "")}`,
      filePath: apiRequest.filePath,
      name: apiRequest.name ?? "file",
      headers,
      timeoutMs: apiRequest.timeoutMs ?? 30_000,
      signal: apiRequest.signal,
      formData: apiRequest.formData,
    };
    const uploadGuard = authenticated ? captureSessionGuard() : () => {};
    const executeUpload = async () => {
      const result = await executeResponse<T>(await options.transport.upload!(uploadRequest));
      uploadGuard(); return result;
    };
    try {
      return await executeUpload();
    } catch (error) {
      const apiError = asApiError(error);
      if (!authenticated || apiError.kind !== "auth") throw apiError;
      const endedReason = endedSessionReason(apiError, session);
      if (endedReason) return terminateSession(sessionRevision, endedReason);
      if (terminalAuthFailure(apiError.status ?? 0, apiError.code, apiError.message)) {
        return terminateSession(sessionRevision, apiError.message, apiError.status ?? 403, apiError.code ?? 403);
      }
      const latest = options.vault.read();
      if (!session || !latest || latest.user.userId !== session.user.userId
          || (options.vault.revision() !== sessionRevision && !options.vault.isRefreshContinuation(sessionRevision))) {
        throw new ApiError({ kind: "auth", message: "SESSION_CHANGED_DURING_REQUEST" });
      }
      const refreshed = latest.accessToken && latest.accessToken !== session.accessToken
        ? latest : await refreshSession();
      if (options.vault.revision() !== sessionRevision && !options.vault.isRefreshContinuation(sessionRevision)) {
        throw new ApiError({ kind: "auth", message: "SESSION_CHANGED_DURING_REQUEST" });
      }
      const retryRevision = options.vault.revision();
      uploadRequest.headers.Authorization = `${refreshed.tokenType || "Bearer"} ${refreshed.accessToken}`;
      try {
        return await executeUpload();
      } catch (retryError) {
        const rejected = asApiError(retryError);
        if (rejected.kind === "auth" && options.vault.revision() === retryRevision) {
          return terminateSession(retryRevision, rejected.sessionEndedReason ?? rejected.message, rejected.status ?? 401, rejected.code ?? 401);
        }
        throw rejected;
      }
    }
  }

  async function download(apiRequest: { path: string; signal?: AbortSignal }): Promise<string> {
    if (!options.transport.download) throw new ApiError({ kind: "configuration", message: "FILE_DOWNLOAD_TRANSPORT_UNAVAILABLE" });
    const session = options.vault.read();
    if (!session?.accessToken) throw new ApiError({ kind: "auth", message: "AUTH_SESSION_REQUIRED" });
    const sessionRevision = options.vault.revision();
    const run = (token: string) => options.transport.download!({
      url: `${baseUrl}/${apiRequest.path.replace(/^\/+/, "")}`,
      headers: { Authorization: `${session.tokenType || "Bearer"} ${token}`, "Cache-Control": "no-store" },
      timeoutMs: 30_000,
      signal: apiRequest.signal,
    });
    let expectedRevision = sessionRevision;
    let result = await run(session.accessToken);
    if (result.status === 401 && options.vault.revision() === sessionRevision) {
      const renewed = await refreshSession();
      if (!renewed?.accessToken || renewed.user.userId !== session.user.userId) throw new ApiError({ kind: "auth", message: "SESSION_CHANGED_DURING_REQUEST" });
      expectedRevision = options.vault.revision();
      result = await run(renewed.accessToken);
    }
    if (apiRequest.signal?.aborted) throw new ApiError({ kind: "network", message: "REQUEST_ABORTED", retryable: false });
    captureSessionGuardForDownload(session.user.userId, expectedRevision);
    if (result.status < 200 || result.status >= 300) throw new ApiError({ kind: result.status === 401 ? "auth" : "http",
      message: `HTTP_${result.status}`, status: result.status, retryAfterMs: result.retryAfterMs });
    if (result.blob) return URL.createObjectURL(result.blob);
    if (result.filePath) return result.filePath;
    throw new ApiError({ kind: "protocol", message: "FILE_DOWNLOAD_INVALID" });
  }

  function captureSessionGuardForDownload(userId: number, revision: number): void {
    if (options.vault.revision() !== revision || options.vault.read()?.user.userId !== userId) throw new ApiError({ kind: "auth", message: "SESSION_CHANGED_DURING_REQUEST" });
  }

  async function executeResponse<T>(response: HttpResponse): Promise<T> {
    const retryAfterMs = responseRetryAfterMs(response);
    const responseData = decodeTransportData(response.data);
    const envelope = isEnvelope(responseData) ? responseData : null;
    const sessionEndedReason = envelope?.data && typeof envelope.data === "object"
      ? (envelope.data as { sessionEndedReason?: string }).sessionEndedReason : undefined;
    if (authFailure(response.status, envelope?.code, envelope?.message) || ((response.status === 401 || response.status === 403) && sessionEndedReason)) {
      throw new ApiError({ kind: "auth", message: envelope?.message || "AUTH_REQUIRED", status: response.status, code: envelope?.code, sessionEndedReason, retryAfterMs });
    }
    if (response.status < 200 || response.status >= 300) {
      throw new ApiError({
        kind: "http",
        message: envelope?.message || `HTTP_${response.status}`,
        status: response.status,
        code: envelope?.code,
        retryable: response.status >= 500,
        retryAfterMs,
      });
    }
    if (!envelope) throw new ApiError({ kind: "protocol", message: "API_ENVELOPE_INVALID", status: response.status, retryAfterMs });
    if (envelope.code !== 0) {
      throw new ApiError({ kind: "business", message: envelope.message || "BUSINESS_ERROR", status: response.status, code: envelope.code, retryAfterMs });
    }
    return envelope.data as T;
  }

  function captureSessionGuard(): () => void {
    const original = options.vault.read();
    const revision = options.vault.revision();
    return () => {
      const current = options.vault.read();
      if (!original || !current || current.user.userId !== original.user.userId
          || (options.vault.revision() !== revision && !options.vault.isRefreshContinuation(revision))) {
        throw new ApiError({ kind: "auth", message: "SESSION_CHANGED_DURING_REQUEST" });
      }
    };
  }
  return { request, upload, download, refreshSession, captureSessionGuard, readCooldownUntil };
}

export function createUniHttpTransport(): HttpTransport {
  return {
    request(request) {
      // #ifdef H5
      if (request.keepalive) {
        return fetch(request.url, {
          method: request.method,
          headers: request.headers,
          body: JSON.stringify(request.body),
          credentials: "omit",
          keepalive: true,
          signal: request.signal,
        }).then(async response => {
          const headers: Record<string, string> = {};
          response.headers.forEach((value, name) => { headers[name] = value; });
          return { status: response.status, data: await response.text(), headers };
        });
      }
      // #endif
      return new Promise((resolve, reject) => {
        let settled = false;
        let task: { abort?: () => void } | undefined;
        const cleanup = () => request.signal?.removeEventListener("abort", onAbort);
        const resolveOnce = (response: HttpResponse) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(response);
        };
        const rejectOnce = (error: ApiError) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(error);
        };
        const onAbort = () => {
          task?.abort?.();
          rejectOnce(new ApiError({
            kind: "network",
            message: "REQUEST_ABORTED",
            retryable: false,
          }));
        };
        if (request.signal?.aborted) {
          onAbort();
          return;
        }
        request.signal?.addEventListener("abort", onAbort, { once: true });
        task = uni.request({
          url: request.url,
          method: request.method as UniNamespace.RequestOptions["method"],
          header: request.headers,
          data: request.body as UniNamespace.RequestOptions["data"],
          timeout: request.timeoutMs,
          withCredentials: request.withCredentials,
          success: (response) => resolveOnce({
            status: response.statusCode,
            data: response.data,
            headers: response.header as Record<string, string>,
          }),
          fail: (error) => {
            const detail = error.errMsg ?? "";
            const aborted = request.signal?.aborted;
            const message = aborted ? "REQUEST_ABORTED"
              : /\b(?:ERR_INTERNET_DISCONNECTED|NSURLErrorNotConnectedToInternet)\b/.test(detail) ? "NETWORK_DISCONNECTED"
              : /timeout/i.test(detail) ? "REQUEST_TIMEOUT" : "NETWORK_UNAVAILABLE";
            rejectOnce(new ApiError({ kind: "network", message, retryable: !aborted }));
          },
        });
      });
    },
    upload(request) {
      return new Promise((resolve, reject) => {
        let settled = false;
        let task: { abort?: () => void } | undefined;
        const cleanup = () => request.signal?.removeEventListener("abort", onAbort);
        const finish = (action: () => void) => {
          if (settled) return;
          settled = true;
          cleanup();
          action();
        };
        const onAbort = () => {
          task?.abort?.();
          finish(() => reject(new ApiError({ kind: "network", message: "REQUEST_ABORTED", retryable: false })));
        };
        if (request.signal?.aborted) {
          onAbort();
          return;
        }
        request.signal?.addEventListener("abort", onAbort, { once: true });
        task = uni.uploadFile({
          url: request.url,
          filePath: request.filePath,
          name: request.name,
          formData: request.formData,
          header: request.headers,
          timeout: request.timeoutMs,
          success: (response) => finish(() => resolve({
            status: response.statusCode,
            data: response.data,
            headers: {},
          })),
          fail: () => finish(() => reject(request.signal?.aborted
            ? new ApiError({ kind: "network", message: "REQUEST_ABORTED", retryable: false })
            : new ApiError({ kind: "network", message: "NETWORK_UNAVAILABLE", retryable: true }))),
        });
      });
    },
    download(request) {
      // #ifdef H5
      return (async () => {
        if (request.signal?.aborted) throw new ApiError({ kind: "network", message: "REQUEST_ABORTED", retryable: false });
        const controller = new AbortController();
        let timedOut = false;
        const onAbort = () => controller.abort();
        request.signal?.addEventListener("abort", onAbort, { once: true });
        const timer = setTimeout(() => { timedOut = true; controller.abort(); }, request.timeoutMs);
        try {
          const response = await fetch(request.url, {
            method: "GET", headers: request.headers, cache: "no-store", signal: controller.signal,
          });
          if (!response.ok) return { status: response.status, retryAfterMs: parseRetryAfterMs(response.headers.get("retry-after") ?? undefined) };
          const blob = await response.blob();
          if (request.signal?.aborted || timedOut) throw new ApiError({ kind: "network", message: request.signal?.aborted ? "REQUEST_ABORTED" : "REQUEST_TIMEOUT", retryable: !request.signal?.aborted });
          return { status: response.status, blob };
        } catch (cause) {
          if (cause instanceof ApiError) throw cause;
          throw new ApiError({ kind: "network", message: request.signal?.aborted ? "REQUEST_ABORTED" : timedOut ? "REQUEST_TIMEOUT" : "NETWORK_UNAVAILABLE", retryable: !request.signal?.aborted });
        } finally {
          clearTimeout(timer);
          request.signal?.removeEventListener("abort", onAbort);
        }
      })();
      // #endif
      // #ifndef H5
      return new Promise((resolve, reject) => {
        let settled = false;
        let task: { abort?: () => void } | undefined;
        const cleanup = () => request.signal?.removeEventListener("abort", onAbort);
        const finish = (action: () => void) => { if (!settled) { settled = true; cleanup(); action(); } };
        const onAbort = () => { task?.abort?.(); finish(() => reject(new ApiError({ kind: "network", message: "REQUEST_ABORTED", retryable: false }))); };
        if (request.signal?.aborted) { onAbort(); return; }
        request.signal?.addEventListener("abort", onAbort, { once: true });
        task = uni.downloadFile({
          url: request.url, header: request.headers, timeout: request.timeoutMs,
          success: response => finish(() => {
            const headers = (response as typeof response & { header?: Record<string, string> }).header ?? {};
            resolve({ status: response.statusCode, filePath: response.tempFilePath,
              retryAfterMs: responseRetryAfterMs({ status: response.statusCode, data: null, headers }) });
          }),
          fail: () => finish(() => reject(new ApiError({ kind: "network", message: "NETWORK_UNAVAILABLE", retryable: true }))),
        });
      });
      // #endif
    },
  };
}
