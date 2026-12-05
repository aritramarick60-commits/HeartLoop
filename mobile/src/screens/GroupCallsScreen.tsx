import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  CompositeNavigationProp,
  useNavigation,
} from "@react-navigation/native";
import { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useAuth } from "../context/AuthContext";
import {
  createGroupCall,
  createPaymentOrder,
  declineGroupCall,
  GroupCallRoom,
  listGroupCalls,
  PaymentOrderResponse,
  verifyPayment,
} from "../lib/api";
import {
  MainTabParamList,
  RootStackParamList,
} from "../navigation/types";
import { colors } from "../theme/colors";
import { radius, spacing } from "../theme/spacing";

type GroupCallsNavProp = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, "GroupCalls">,
  NativeStackNavigationProp<RootStackParamList>
>;

function formatMMSS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function GroupCallsScreen() {
  const navigation = useNavigation<GroupCallsNavProp>();
  const { user } = useAuth();

  const [rooms, setRooms] = useState<GroupCallRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  const [title, setTitle] = useState("");
  const [callType, setCallType] = useState<"video" | "audio">("video");
  const [creating, setCreating] = useState(false);
  const [decliningId, setDecliningId] = useState<string | null>(null);

  // Live Razorpay confirmation modal (used only when backend returns sandbox: false)
  const [pendingOrder, setPendingOrder] = useState<PaymentOrderResponse | null>(
    null
  );
  const [rzpPaymentId, setRzpPaymentId] = useState("");
  const [rzpSignature, setRzpSignature] = useState("");

  const loadRooms = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError("");
    try {
      const data = await listGroupCalls();
      setRooms(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load Group Connect rooms."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  const finishRoomCreation = async (orderId: string) => {
    setStatusMessage("Payment verified! Creating your 30-minute room...");
    const room = await createGroupCall({
      payment_id: orderId,
      title: title.trim() || undefined,
      call_type: callType,
    });
    setTitle("");
    setStatusMessage("");
    setCreating(false);
    await loadRooms(true);
    navigation.navigate("GroupCallRoom", { roomId: room.id });
  };

  const handleStartRoom = async () => {
    if (creating) return;
    setCreating(true);
    setActionError("");
    setStatusMessage("Creating ₹5 one-time order...");

    try {
      const order = await createPaymentOrder();

      if (order.sandbox) {
        setStatusMessage("Sandbox mode: verifying ₹5 test payment...");
        await verifyPayment({
          payment_id: order.id,
          razorpay_order_id: order.razorpay_order_id,
          razorpay_payment_id: `pay_sandbox_${Date.now()}`,
          razorpay_signature: order.sandbox_token || "sandbox_verified_token",
        });
        await finishRoomCreation(order.id);
      } else {
        setPendingOrder(order);
        setRzpPaymentId("");
        setRzpSignature("");
        setStatusMessage("Complete Razorpay checkout to verify ₹5 payment.");
      }
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Could not start Group Connect room."
      );
      setStatusMessage("");
      setCreating(false);
    }
  };

  const handleVerifyLiveOrder = async () => {
    if (!pendingOrder) return;
    if (!rzpPaymentId.trim() || !rzpSignature.trim()) {
      setActionError("Enter both Razorpay payment ID and signature.");
      return;
    }
    setActionError("");
    setStatusMessage("Verifying Razorpay payment...");
    try {
      await verifyPayment({
        payment_id: pendingOrder.id,
        razorpay_order_id: pendingOrder.razorpay_order_id,
        razorpay_payment_id: rzpPaymentId.trim(),
        razorpay_signature: rzpSignature.trim(),
      });
      const orderId = pendingOrder.id;
      setPendingOrder(null);
      await finishRoomCreation(orderId);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Payment verification failed."
      );
      setStatusMessage("");
      setCreating(false);
    }
  };

  const handleDecline = async (roomId: string) => {
    setDecliningId(roomId);
    setActionError("");
    try {
      await declineGroupCall(roomId);
      await loadRooms(true);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to decline invite."
      );
    } finally {
      setDecliningId(null);
    }
  };

  const getMyParticipant = (room: GroupCallRoom) =>
    room.participants.find((p) => p.user_id === user?.id);

  const pendingInvites = rooms.filter((room) => {
    const me = getMyParticipant(room);
    return room.status === "active" && me?.status === "invited";
  });

  const activeRooms = rooms.filter((room) => {
    const me = getMyParticipant(room);
    return (
      room.status === "active" &&
      me?.status !== "invited" &&
      me?.status !== "declined"
    );
  });

  const pastRooms = rooms.filter((room) => {
    const me = getMyParticipant(room);
    return room.status !== "active" || me?.status === "declined";
  });

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadRooms(true)}
            tintColor={colors.primary}
          />
        }
      >
        {/* Hero / Pricing & Safety Banner */}
        <View style={styles.heroCard}>
          <View style={styles.safetyPill}>
            <Text style={styles.safetyPillText}>
              🛡 Non-Recorded • Consent Required • Mutual Matches Only
            </Text>
          </View>

          <Text style={styles.heroTitle}>Group Connect</Text>
          <Text style={styles.heroSubtitle}>
            Host a 30-minute video or audio room with up to 6 mutually matched
            adults. Flat ₹5 one-time per room (host pays) — zero subscriptions
            and zero auto-renewal.
          </Text>

          <View style={styles.badgesWrap}>
            <View style={styles.infoBadge}>
              <Text style={styles.infoBadgeText}>₹5 One-Time</Text>
            </View>
            <View style={styles.infoBadge}>
              <Text style={styles.infoBadgeText}>30 Min</Text>
            </View>
            <View style={styles.infoBadge}>
              <Text style={styles.infoBadgeText}>Max 6 Mutual Matches</Text>
            </View>
            <View style={styles.infoBadge}>
              <Text style={styles.infoBadgeText}>Zero Auto-Renewal</Text>
            </View>
          </View>

          {/* Host a Room Form */}
          <View style={styles.hostCard}>
            <View style={styles.hostHeader}>
              <Text style={styles.hostHeaderTitle}>HOST A ROOM</Text>
              <Text style={styles.priceBadge}>₹5 / 30 min</Text>
            </View>

            <TextInput
              style={styles.titleInput}
              value={title}
              onChangeText={setTitle}
              maxLength={80}
              editable={!creating}
              placeholder="Room title (optional)"
              placeholderTextColor={colors.textMuted}
            />

            <View style={styles.typeToggleRow}>
              <TouchableOpacity
                style={[
                  styles.typeBtn,
                  callType === "video" && styles.typeBtnSelected,
                ]}
                disabled={creating}
                onPress={() => setCallType("video")}
              >
                <Text
                  style={[
                    styles.typeBtnText,
                    callType === "video" && styles.typeBtnTextSelected,
                  ]}
                >
                  📹 Video
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.typeBtn,
                  callType === "audio" && styles.typeBtnSelected,
                ]}
                disabled={creating}
                onPress={() => setCallType("audio")}
              >
                <Text
                  style={[
                    styles.typeBtnText,
                    callType === "audio" && styles.typeBtnTextSelected,
                  ]}
                >
                  🎙 Audio
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={[styles.startBtn, creating && styles.btnDisabled]}
              disabled={creating}
              onPress={handleStartRoom}
            >
              <Text style={styles.startBtnText}>
                {creating
                  ? "Setting up room..."
                  : "✦ Start 30-min Room (₹5)"}
              </Text>
            </TouchableOpacity>

            {statusMessage !== "" && (
              <Text style={styles.statusText}>{statusMessage}</Text>
            )}
          </View>
        </View>

        {actionError !== "" && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{actionError}</Text>
          </View>
        )}

        {/* Rooms List Header */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionMainTitle}>Your Group Connect Rooms</Text>
          <TouchableOpacity
            style={styles.refreshBtn}
            onPress={() => loadRooms(true)}
          >
            <Text style={styles.refreshBtnText}>↻ Refresh</Text>
          </TouchableOpacity>
        </View>

        {loading && (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        )}

        {!loading && error !== "" && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {!loading && error === "" && (
          <>
            {/* Pending Invites */}
            {pendingInvites.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionLabelWarn}>
                  PENDING INVITES ({pendingInvites.length})
                </Text>
                {pendingInvites.map((room) => {
                  const joinedCount = room.participants.filter(
                    (p) => p.status === "joined"
                  ).length;
                  return (
                    <View
                      key={room.id}
                      style={[styles.roomCard, styles.inviteCard]}
                    >
                      <View style={styles.roomTopRow}>
                        <Text style={styles.inviteTag}>
                          Invited by {room.host_name}
                        </Text>
                        <Text style={styles.timerBadge}>
                          ⏱ {formatMMSS(room.remaining_seconds)}
                        </Text>
                      </View>
                      <Text style={styles.roomTitle}>
                        {room.title || "Group Connect Room"}
                      </Text>
                      <Text style={styles.roomMeta}>
                        {room.call_type === "video" ? "Video" : "Audio"} •{" "}
                        {joinedCount}/{room.max_participants} joined •
                        Non-recorded
                      </Text>

                      <View style={styles.inviteActions}>
                        <TouchableOpacity
                          style={styles.acceptBtn}
                          onPress={() =>
                            navigation.navigate("GroupCallRoom", {
                              roomId: room.id,
                            })
                          }
                        >
                          <Text style={styles.acceptBtnText}>
                            ✓ Accept &amp; Join
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.declineBtn}
                          disabled={decliningId === room.id}
                          onPress={() => handleDecline(room.id)}
                        >
                          <Text style={styles.declineBtnText}>✕ Decline</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Active Rooms */}
            <View style={styles.section}>
              <Text style={styles.sectionLabelSuccess}>
                ACTIVE ROOMS ({activeRooms.length})
              </Text>
              {activeRooms.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyTitle}>No active rooms right now</Text>
                  <Text style={styles.emptySubtitle}>
                    Start a ₹5 30-minute room above and invite up to 5 mutual
                    matches.
                  </Text>
                </View>
              ) : (
                activeRooms.map((room) => {
                  const joinedCount = room.participants.filter(
                    (p) => p.status === "joined"
                  ).length;
                  const isHost = room.host_id === user?.id;
                  return (
                    <View key={room.id} style={styles.roomCard}>
                      <View style={styles.roomTopRow}>
                        <Text style={styles.liveTag}>
                          ● Live {isHost ? "• Host" : ""}
                        </Text>
                        <Text style={styles.timerBadge}>
                          ⏱ {formatMMSS(room.remaining_seconds)}
                        </Text>
                      </View>
                      <Text style={styles.roomTitle}>
                        {room.title || "Group Connect Room"}
                      </Text>
                      <Text style={styles.roomMeta}>
                        Host: {room.host_name} •{" "}
                        {room.call_type === "video" ? "Video" : "Audio"} •{" "}
                        {joinedCount}/{room.max_participants} in room
                      </Text>
                      <TouchableOpacity
                        style={styles.enterBtn}
                        onPress={() =>
                          navigation.navigate("GroupCallRoom", {
                            roomId: room.id,
                          })
                        }
                      >
                        <Text style={styles.enterBtnText}>Enter Room →</Text>
                      </TouchableOpacity>
                    </View>
                  );
                })
              )}
            </View>

            {/* Past & Expired Rooms */}
            {pastRooms.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionLabelMuted}>
                  PAST &amp; EXPIRED ROOMS ({pastRooms.length})
                </Text>
                {pastRooms.map((room) => {
                  const me = getMyParticipant(room);
                  const badgeLabel =
                    me?.status === "declined"
                      ? "DECLINED"
                      : (room.status || "ended").toUpperCase();
                  return (
                    <View
                      key={room.id}
                      style={[styles.roomCard, styles.pastCard]}
                    >
                      <View style={styles.roomTopRow}>
                        <Text style={styles.roomTitle}>
                          {room.title || "Group Connect Room"}
                        </Text>
                        <Text style={styles.pastBadge}>{badgeLabel}</Text>
                      </View>
                      <Text style={styles.roomMeta}>
                        Host: {room.host_name} •{" "}
                        {room.call_type === "video" ? "Video" : "Audio"} •{" "}
                        {room.duration_minutes} min session
                      </Text>
                      {room.ended_at && (
                        <Text style={styles.timestamp}>
                          Ended {new Date(room.ended_at).toLocaleString()}
                        </Text>
                      )}
                    </View>
                  );
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Live Razorpay Verification Modal */}
      <Modal
        visible={Boolean(pendingOrder)}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setPendingOrder(null);
          setCreating(false);
          setStatusMessage("");
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Verify ₹5 Razorpay Order</Text>
            <Text style={styles.modalSub}>
              Order ID: {pendingOrder?.razorpay_order_id}
            </Text>
            <TextInput
              style={styles.titleInput}
              value={rzpPaymentId}
              onChangeText={setRzpPaymentId}
              placeholder="Razorpay Payment ID (pay_...)"
              placeholderTextColor={colors.textMuted}
            />
            <TextInput
              style={styles.titleInput}
              value={rzpSignature}
              onChangeText={setRzpSignature}
              placeholder="Razorpay Signature"
              placeholderTextColor={colors.textMuted}
            />
            <View style={styles.inviteActions}>
              <TouchableOpacity
                style={styles.declineBtn}
                onPress={() => {
                  setPendingOrder(null);
                  setCreating(false);
                  setStatusMessage("");
                }}
              >
                <Text style={styles.declineBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.acceptBtn}
                onPress={handleVerifyLiveOrder}
              >
                <Text style={styles.acceptBtnText}>Verify &amp; Open Room</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  container: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  heroCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  safetyPill: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(16, 185, 129, 0.14)",
    borderColor: "rgba(16, 185, 129, 0.38)",
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
  },
  safetyPillText: {
    color: "#a7f3d0",
    fontSize: 11,
    fontWeight: "700",
  },
  heroTitle: {
    fontSize: 26,
    fontWeight: "800",
    color: colors.text,
  },
  heroSubtitle: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 19,
  },
  badgesWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs + 2,
  },
  infoBadge: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
  },
  infoBadgeText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: "600",
  },
  hostCard: {
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
    marginTop: spacing.xs,
  },
  hostHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  hostHeaderTitle: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1,
  },
  priceBadge: {
    backgroundColor: colors.primaryMuted,
    color: "#fbcfe8",
    fontSize: 12,
    fontWeight: "800",
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: radius.pill,
    overflow: "hidden",
  },
  titleInput: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    color: colors.text,
    fontSize: 14,
  },
  typeToggleRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  typeBtn: {
    flex: 1,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: 10,
    alignItems: "center",
  },
  typeBtnSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryMuted,
  },
  typeBtnText: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "700",
  },
  typeBtnTextSelected: {
    color: colors.text,
  },
  startBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: 13,
    alignItems: "center",
  },
  btnDisabled: {
    opacity: 0.55,
  },
  startBtnText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "800",
  },
  statusText: {
    color: colors.success,
    fontSize: 12,
    textAlign: "center",
  },
  errorBanner: {
    backgroundColor: "rgba(244, 63, 94, 0.14)",
    borderColor: "rgba(244, 63, 94, 0.35)",
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  errorText: {
    color: "#fecdd3",
    fontSize: 13,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sectionMainTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
  },
  refreshBtn: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  refreshBtnText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "600",
  },
  centerBox: {
    padding: spacing.xl,
    alignItems: "center",
  },
  section: {
    gap: spacing.sm + 2,
  },
  sectionLabelWarn: {
    color: colors.warning,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
  },
  sectionLabelSuccess: {
    color: colors.success,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
  },
  sectionLabelMuted: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
  },
  roomCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  inviteCard: {
    borderColor: "rgba(245, 158, 11, 0.45)",
  },
  pastCard: {
    opacity: 0.78,
  },
  roomTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
  },
  inviteTag: {
    color: "#fde68a",
    backgroundColor: "rgba(245, 158, 11, 0.16)",
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: radius.pill,
    fontSize: 11,
    fontWeight: "700",
    overflow: "hidden",
  },
  liveTag: {
    color: "#a7f3d0",
    backgroundColor: "rgba(16, 185, 129, 0.16)",
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: radius.pill,
    fontSize: 11,
    fontWeight: "700",
    overflow: "hidden",
  },
  timerBadge: {
    color: "#fbcfe8",
    fontSize: 13,
    fontWeight: "800",
  },
  roomTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
  },
  roomMeta: {
    color: colors.textMuted,
    fontSize: 12,
  },
  inviteActions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  acceptBtn: {
    flex: 1,
    backgroundColor: colors.success,
    borderRadius: radius.pill,
    paddingVertical: 11,
    alignItems: "center",
  },
  acceptBtnText: {
    color: colors.text,
    fontWeight: "700",
    fontSize: 13,
  },
  declineBtn: {
    flex: 1,
    backgroundColor: "rgba(244, 63, 94, 0.15)",
    borderColor: "rgba(244, 63, 94, 0.4)",
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: 11,
    alignItems: "center",
  },
  declineBtnText: {
    color: "#fecdd3",
    fontWeight: "700",
    fontSize: 13,
  },
  enterBtn: {
    alignSelf: "flex-end",
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    marginTop: spacing.xs,
  },
  enterBtnText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  pastBadge: {
    color: colors.textMuted,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 2,
    fontSize: 10,
    fontWeight: "700",
    overflow: "hidden",
  },
  timestamp: {
    color: colors.textMuted,
    fontSize: 11,
  },
  emptyCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.xl,
    alignItems: "center",
    gap: spacing.xs,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
  },
  emptySubtitle: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: "center",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(7, 7, 32, 0.85)",
    justifyContent: "center",
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.xl,
    gap: spacing.md,
  },
  modalTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
  },
  modalSub: {
    color: colors.textMuted,
    fontSize: 12,
  },
});

export default GroupCallsScreen;
