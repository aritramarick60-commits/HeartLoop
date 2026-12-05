import AsyncStorage from "@react-native-async-storage/async-storage";

export const API_BASE =
  process.env.EXPO_PUBLIC_API_URL || "http://localhost:8000/api/v1";

export const WS_BASE =
  process.env.EXPO_PUBLIC_WS_URL || "ws://localhost:8000/ws";

const ACCESS_KEY = "heartloop_access_token";
const REFRESH_KEY = "heartloop_refresh_token";

export interface StoredTokens {
  access: string | null;
  refresh: string | null;
}

export async function getStoredTokens(): Promise<StoredTokens> {
  const [access, refresh] = await Promise.all([
    AsyncStorage.getItem(ACCESS_KEY),
    AsyncStorage.getItem(REFRESH_KEY),
  ]);
  return { access, refresh };
}

export async function setStoredTokens(
  access: string,
  refresh: string
): Promise<void> {
  await Promise.all([
    AsyncStorage.setItem(ACCESS_KEY, access),
    AsyncStorage.setItem(REFRESH_KEY, refresh),
  ]);
}

export async function clearStoredTokens(): Promise<void> {
  await Promise.all([
    AsyncStorage.removeItem(ACCESS_KEY),
    AsyncStorage.removeItem(REFRESH_KEY),
  ]);
}

function normalizeWsRoot(base: string): string {
  const trimmed = base.replace(/\/+$/, "");
  return trimmed.endsWith("/ws") ? trimmed : `${trimmed}/ws`;
}

export function buildWsUrl(path: string, accessToken: string | null): string {
  const root = normalizeWsRoot(WS_BASE);
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const tokenQuery = accessToken
    ? `?token=${encodeURIComponent(accessToken)}`
    : "";
  return `${root}${cleanPath}${tokenQuery}`;
}

export function getChatWsUrl(
  conversationId: string,
  accessToken: string | null
): string {
  return buildWsUrl(`/chat/${conversationId}/`, accessToken);
}

export function getCallWsUrl(
  callId: string,
  accessToken: string | null
): string {
  return buildWsUrl(`/calls/${callId}/`, accessToken);
}

export function getGroupCallWsUrl(
  roomId: string,
  accessToken: string | null
): string {
  return buildWsUrl(`/group-calls/${roomId}/`, accessToken);
}

export interface ApiError extends Error {
  status?: number;
  data?: unknown;
}

async function refreshAccessToken(): Promise<string | null> {
  const { refresh } = await getStoredTokens();
  if (!refresh) return null;

  try {
    const res = await fetch(`${API_BASE}/auth/refresh/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh }),
    });
    if (!res.ok) {
      await clearStoredTokens();
      return null;
    }
    const data = (await res.json()) as { access: string; refresh?: string };
    await setStoredTokens(data.access, data.refresh || refresh);
    return data.access;
  } catch {
    return null;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  retryOnAuth = true
): Promise<T> {
  const { access } = await getStoredTokens();
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (access) {
    headers.set("Authorization", `Bearer ${access}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401 && retryOnAuth) {
    const nextAccess = await refreshAccessToken();
    if (nextAccess) {
      return apiFetch<T>(path, options, false);
    }
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { detail: text };
    }
  }

  if (!res.ok) {
    const obj = data as Record<string, unknown> | null;
    const message =
      (obj && typeof obj.detail === "string" && obj.detail) ||
      (obj ? JSON.stringify(obj) : "Request failed");
    const err = new Error(message) as ApiError;
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data as T;
}

// ---------- Shared Domain Types ----------

export interface UserSummary {
  id: string;
  email: string;
  role: string;
  is_adult_verified: boolean;
  age_verification_status: string;
  is_email_verified: boolean;
  mfa_enabled: boolean;
  created_at: string;
}

export interface AuthResponse {
  user: UserSummary;
  tokens: {
    access: string;
    refresh: string;
  };
}

export interface RegisterRequest {
  email: string;
  password: string;
  date_of_birth: string;
  accepted_terms: boolean;
  accepted_privacy: boolean;
}

export interface AgeVerificationSubmitRequest {
  method: "govt_id_ocr" | "digilocker" | "sandbox_mock" | string;
  document_type: "aadhaar" | "pan" | "passport" | "driving_license" | string;
  document_last4: string;
  submitted_dob: string;
  liveness_passed: boolean;
  liveness_confidence: number;
  consent_to_verify: boolean;
}

export interface AgeVerificationResponse {
  is_adult_verified: boolean;
  age_verification_status: string;
  attempt: {
    id?: string;
    status: string;
    rejection_reason?: string;
  };
}

export interface InterestItem {
  id: string;
  slug: string;
  name: string;
  category: string;
}

export interface ProfilePhotoItem {
  id: string;
  object_key: string;
  url: string;
  is_primary: boolean;
  position: number;
  moderation_status: string;
}

export interface ProfileData {
  id: string;
  user_id: string;
  display_name: string;
  bio: string;
  gender: string;
  interested_in: string[];
  city: string;
  age: number | null;
  min_age_pref: number;
  max_age_pref: number;
  max_distance_km: number;
  interests: InterestItem[];
  photos: ProfilePhotoItem[];
  show_online_status: boolean;
  is_online: boolean;
  show_distance: boolean;
  is_discoverable: boolean;
  is_profile_verified: boolean;
  is_adult_verified: boolean;
}

export interface ProfileUpdateRequest {
  display_name: string;
  bio: string;
  gender: string;
  interested_in: string[];
  city: string;
  min_age_pref: number;
  max_age_pref: number;
  interest_slugs: string[];
  show_online_status: boolean;
  is_discoverable: boolean;
}

export interface PublicProfileSummary {
  id: string;
  user_id: string;
  display_name: string;
  bio: string;
  gender: string;
  city: string;
  age: number | null;
  interests: InterestItem[];
  photos: ProfilePhotoItem[];
  online_status: string;
  is_profile_verified: boolean;
  is_adult_verified: boolean;
}

export interface DiscoveryCardItem {
  profile: PublicProfileSummary;
  shared_interest_count: number;
  shared_interest_slugs: string[];
}

export interface MatchItem {
  id: string;
  matched_at: string;
  partner: PublicProfileSummary;
}

export interface SwipeResponse {
  matched: boolean;
  match: MatchItem | null;
}

export interface ChatMessageItem {
  id: string;
  conversation_id: string;
  sender_id: string;
  message_type: "text" | "voice_note" | "image";
  body: string;
  media_key: string;
  media_url: string;
  duration_seconds: number | null;
  moderation_status: string;
  moderation_reason: string;
  read_at: string | null;
  created_at: string;
}

export interface ConversationItem {
  id: string;
  match_id: string;
  partner: PublicProfileSummary;
  last_message: ChatMessageItem | null;
  updated_at: string;
}

export interface NotificationItem {
  id: string;
  kind: string;
  title: string;
  body: string;
  payload: Record<string, unknown>;
  is_read: boolean;
  created_at: string;
}

export interface CallSessionItem {
  id: string;
  match_id: string;
  caller_id: string;
  callee_id: string;
  caller_name: string;
  callee_name: string;
  call_type: "voice" | "video";
  status: "ringing" | "active" | "declined" | "missed" | "ended";
  caller_consent: boolean;
  callee_consent: boolean;
  recording_allowed: boolean;
  started_at: string | null;
  ended_at: string | null;
  end_reason: string;
  created_at?: string;
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface PaymentOrderResponse {
  id: string;
  razorpay_order_id: string;
  amount_paise: number;
  currency: string;
  status: string;
  sandbox: boolean;
  key_id: string;
  sandbox_token?: string | null;
}

export interface PaymentVerifyRequest {
  payment_id: string;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface PaymentVerifyResponse {
  id: string;
  status: string;
  amount_paise: number;
  currency: string;
  verified_at: string | null;
}

export interface PaymentItem {
  id: string;
  razorpay_order_id?: string;
  razorpay_payment_id?: string;
  amount_paise: number;
  currency: string;
  status: string;
  verified_at?: string | null;
  created_at?: string;
}

export interface GroupCallParticipant {
  id: string;
  user_id: string;
  display_name: string;
  role: "host" | "participant" | "guest" | string;
  status: "invited" | "joined" | "declined" | "left" | string;
  consent_given: boolean;
  joined_at: string | null;
}

export interface GroupCallRoom {
  id: string;
  title: string;
  call_type: "video" | "audio";
  host_id: string;
  host_name: string;
  status: "active" | "ended" | "expired" | string;
  recording_allowed: boolean;
  max_participants: number;
  duration_minutes: number;
  started_at: string | null;
  expires_at: string | null;
  remaining_seconds: number;
  ended_at: string | null;
  participants: GroupCallParticipant[];
}

export interface CreateGroupCallRequest {
  payment_id: string;
  title?: string;
  call_type?: "video" | "audio";
}

// ---------- Auth & MFA ----------

export function loginApi(email: string, password: string, totpCode?: string) {
  return apiFetch<AuthResponse>(
    "/auth/login/",
    {
      method: "POST",
      body: JSON.stringify({
        email,
        password,
        ...(totpCode ? { totp_code: totpCode } : {}),
      }),
    },
    false
  );
}

export function registerApi(payload: RegisterRequest) {
  return apiFetch<AuthResponse>(
    "/auth/register/",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    false
  );
}

export function getMe() {
  return apiFetch<UserSummary>("/auth/me/");
}

export function logoutApi() {
  return apiFetch<void>("/auth/logout/", { method: "POST" });
}

export function setupMfa() {
  return apiFetch<{ secret: string; provisioning_uri: string }>(
    "/auth/mfa/setup/",
    { method: "POST" }
  );
}

export function verifyMfaSetup(totpCode: string) {
  return apiFetch<{ detail: string; mfa_enabled: boolean }>(
    "/auth/mfa/verify/",
    {
      method: "POST",
      body: JSON.stringify({ totp_code: totpCode }),
    }
  );
}

// ---------- Verification ----------

export function submitAgeVerification(payload: AgeVerificationSubmitRequest) {
  return apiFetch<AgeVerificationResponse>("/verification/age/submit/", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getAgeVerificationStatus() {
  return apiFetch<{
    is_adult_verified: boolean;
    age_verification_status: string;
  }>("/verification/age/status/");
}

// ---------- Profile & Interests ----------

export function listInterests() {
  return apiFetch<InterestItem[]>("/profiles/interests/");
}

export function getMyProfile() {
  return apiFetch<ProfileData>("/profiles/me/");
}

export function updateMyProfile(payload: ProfileUpdateRequest) {
  return apiFetch<ProfileData>("/profiles/me/", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

// ---------- Discovery & Matches ----------

export function getDiscoveryFeed() {
  return apiFetch<DiscoveryCardItem[]>("/discovery/feed/");
}

export function swipeProfile(targetUserId: string, action: "like" | "pass") {
  return apiFetch<SwipeResponse>("/discovery/swipe/", {
    method: "POST",
    body: JSON.stringify({ target_user_id: targetUserId, action }),
  });
}

export function listMatches() {
  return apiFetch<MatchItem[]>("/discovery/matches/");
}

export function unmatchUser(matchId: string) {
  return apiFetch<void>(`/discovery/matches/${matchId}/unmatch/`, {
    method: "POST",
  });
}

// ---------- Chat ----------

export function listConversations() {
  return apiFetch<ConversationItem[]>("/chat/conversations/");
}

export function listConversationMessages(conversationId: string) {
  return apiFetch<ChatMessageItem[]>(
    `/chat/conversations/${conversationId}/messages/`
  );
}

export function sendConversationMessage(
  conversationId: string,
  payload: {
    message_type?: "text" | "voice_note" | "image";
    body?: string;
    media_key?: string;
    media_url?: string;
    duration_seconds?: number | null;
  }
) {
  return apiFetch<ChatMessageItem>(
    `/chat/conversations/${conversationId}/messages/`,
    {
      method: "POST",
      body: JSON.stringify({ message_type: "text", ...payload }),
    }
  );
}

// ---------- Notifications ----------

export function listNotifications() {
  return apiFetch<NotificationItem[]>("/notifications/");
}

export function markNotificationRead(notificationId: string) {
  return apiFetch<NotificationItem>(`/notifications/${notificationId}/read/`, {
    method: "POST",
  });
}

export function markAllNotificationsRead() {
  return apiFetch<{ detail?: string }>("/notifications/read-all/", {
    method: "POST",
  });
}

// ---------- Moderation & Safety ----------

export function blockUser(targetUserId: string) {
  return apiFetch<unknown>("/safety/blocks/", {
    method: "POST",
    body: JSON.stringify({ target_user_id: targetUserId }),
  });
}

export function unblockUser(userId: string) {
  return apiFetch<void>(`/safety/blocks/${userId}/`, {
    method: "DELETE",
  });
}

export function reportUser(
  reportedUserId: string,
  reason: string,
  details = ""
) {
  return apiFetch<unknown>("/safety/reports/", {
    method: "POST",
    body: JSON.stringify({
      reported_user_id: reportedUserId,
      reason,
      details,
    }),
  });
}

// ---------- 1:1 Calls ----------

export function getIceServers() {
  return apiFetch<{ ice_servers: IceServerConfig[] }>("/calls/ice-servers/");
}

export function listCalls() {
  return apiFetch<CallSessionItem[]>("/calls/");
}

export function initiateCall(
  calleeUserId: string,
  callType: "voice" | "video" = "video",
  callerConsent = true
) {
  return apiFetch<CallSessionItem>("/calls/initiate/", {
    method: "POST",
    body: JSON.stringify({
      callee_user_id: calleeUserId,
      call_type: callType,
      caller_consent: callerConsent,
    }),
  });
}

export function getCall(callId: string) {
  return apiFetch<CallSessionItem>(`/calls/${callId}/`);
}

export function respondToCall(
  callId: string,
  accept: boolean,
  consentGiven = true
) {
  return apiFetch<CallSessionItem>(`/calls/${callId}/respond/`, {
    method: "POST",
    body: JSON.stringify({
      accept,
      consent_given: accept ? consentGiven : false,
    }),
  });
}

export function endCall(callId: string, reason = "hangup") {
  return apiFetch<CallSessionItem>(`/calls/${callId}/end/`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

// ---------- Payments & Group Calls ----------

export function createPaymentOrder() {
  return apiFetch<PaymentOrderResponse>("/payments/orders/", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function verifyPayment(payload: PaymentVerifyRequest) {
  return apiFetch<PaymentVerifyResponse>("/payments/verify/", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listPayments() {
  return apiFetch<PaymentItem[]>("/payments/");
}

export function listGroupCalls() {
  return apiFetch<GroupCallRoom[]>("/group-calls/");
}

export function createGroupCall(payload: CreateGroupCallRequest) {
  return apiFetch<GroupCallRoom>("/group-calls/", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getGroupCall(roomId: string) {
  return apiFetch<GroupCallRoom>(`/group-calls/${roomId}/`);
}

export function inviteToGroupCall(roomId: string, userId: string) {
  return apiFetch<GroupCallRoom>(`/group-calls/${roomId}/invite/`, {
    method: "POST",
    body: JSON.stringify({ user_id: userId }),
  });
}

export function joinGroupCall(roomId: string, consentGiven = true) {
  return apiFetch<GroupCallRoom>(`/group-calls/${roomId}/join/`, {
    method: "POST",
    body: JSON.stringify({ consent_given: consentGiven }),
  });
}

export function declineGroupCall(roomId: string) {
  return apiFetch<GroupCallRoom>(`/group-calls/${roomId}/decline/`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function leaveGroupCall(roomId: string) {
  return apiFetch<GroupCallRoom>(`/group-calls/${roomId}/leave/`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function endGroupCall(roomId: string) {
  return apiFetch<GroupCallRoom>(`/group-calls/${roomId}/end/`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

