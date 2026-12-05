export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api/v1";

export const WS_BASE =
  process.env.NEXT_PUBLIC_WS_URL || "ws://127.0.0.1:8000";

const ACCESS_KEY = "heartloop_access_token";
const REFRESH_KEY = "heartloop_refresh_token";

export function getStoredTokens() {
  if (typeof window === "undefined") return { access: null, refresh: null };
  return {
    access: localStorage.getItem(ACCESS_KEY),
    refresh: localStorage.getItem(REFRESH_KEY),
  };
}

export function setStoredTokens(access: string, refresh: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(ACCESS_KEY, access);
  localStorage.setItem(REFRESH_KEY, refresh);
}

export function clearStoredTokens() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

export interface ApiError extends Error {
  status?: number;
  data?: unknown;
}

async function refreshAccessToken(): Promise<string | null> {
  const { refresh } = getStoredTokens();
  if (!refresh) return null;

  try {
    const res = await fetch(`${API_BASE}/auth/refresh/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh }),
    });
    if (!res.ok) {
      clearStoredTokens();
      return null;
    }
    const data = await res.json();
    setStoredTokens(data.access, data.refresh);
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
  const { access } = getStoredTokens();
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
  const data = text ? JSON.parse(text) : null;

  if (!res.ok) {
    const err = new Error(
      (data && (data.detail || JSON.stringify(data))) || "Request failed"
    ) as ApiError;
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data as T;
}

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

export interface DiscoveryCardItem {
  profile: {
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
  };
  shared_interest_count: number;
  shared_interest_slugs: string[];
}

export interface MatchItem {
  id: string;
  matched_at: string;
  partner: DiscoveryCardItem["profile"];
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
  partner: DiscoveryCardItem["profile"];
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

export interface GroupCallsAdminMetrics {
  total_rooms: number;
  active_rooms: number;
  total_verified_payments: number;
  total_revenue_paise: number;
}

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
