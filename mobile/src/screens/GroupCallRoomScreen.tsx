import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useAuth } from "../context/AuthContext";
import {
  declineGroupCall,
  endGroupCall,
  getGroupCall,
  getGroupCallWsUrl,
  getStoredTokens,
  GroupCallRoom,
  inviteToGroupCall,
  joinGroupCall,
  leaveGroupCall,
  listMatches,
  MatchItem,
} from "../lib/api";
import { RootStackParamList } from "../navigation/types";
import { colors } from "../theme/colors";
import { radius, spacing } from "../theme/spacing";

type Props = NativeStackScreenProps<RootStackParamList, "GroupCallRoom">;

function formatMMSS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function GroupCallRoomScreen({ route, navigation }: Props) {
  const { roomId } = route.params;
  const { user, accessToken } = useAuth();

  const [room, setRoom] = useState<GroupCallRoom | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");

  const [consentChecked, setConsentChecked] = useState(false);
  const [joining, setJoining] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [endedReason, setEndedReason] = useState("");

  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);

  // Host-only Invite Match modal state
  const [inviteOpen, setInviteOpen] = useState(false);
  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [matchesLoading, setMatchesLoading] = useState(false);
  const [invitingUserId, setInvitingUserId] = useState<string | null>(null);
  const [inviteFeedback, setInviteFeedback] = useState("");

  const wsRef = useRef<WebSocket | null>(null);

  const cleanupWs = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setWsConnected(false);
  }, []);

  const refreshRoom = useCallback(async () => {
    try {
      const data = await getGroupCall(roomId);
      setRoom(data);
      setRemainingSeconds(Math.max(0, Math.floor(data.remaining_seconds)));
      setCamEnabled(data.call_type === "video");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load Group Connect room."
      );
    } finally {
      setLoading(false);
    }
  }, [roomId]);

  useEffect(() => {
    refreshRoom();
  }, [refreshRoom]);

  const myParticipant = room?.participants.find((p) => p.user_id === user?.id);
  const isHost = Boolean(user && room && room.host_id === user.id);
  const isRoomActive =
    Boolean(room) &&
    room?.status === "active" &&
    remainingSeconds > 0 &&
    !endedReason;
  const hasJoinedWithConsent = Boolean(
    myParticipant &&
      myParticipant.status === "joined" &&
      myParticipant.consent_given
  );

  // Live 1-second countdown timer
  useEffect(() => {
    if (!room || room.status !== "active" || endedReason) return;
    if (remainingSeconds <= 0) {
      setEndedReason("30-minute session timer expired.");
      cleanupWs();
      return;
    }

    const timer = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setEndedReason("30-minute session timer expired.");
          cleanupWs();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [
    room?.id,
    room?.status,
    endedReason,
    remainingSeconds <= 0,
    cleanupWs,
  ]);

  // WebSocket signaling & timer sync once joined with consent
  useEffect(() => {
    if (!room || !user || !hasJoinedWithConsent || !isRoomActive) return;
    let cancelled = false;

    const connectWs = async () => {
      const token = accessToken || (await getStoredTokens()).access;
      if (!token || cancelled) return;

      const ws = new WebSocket(getGroupCallWsUrl(room.id, token));
      wsRef.current = ws;

      ws.onopen = () => {
        if (!cancelled) setWsConnected(true);
      };

      ws.onclose = () => {
        if (!cancelled) setWsConnected(false);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data));
          if (
            msg.type === "timer_sync" &&
            typeof msg.remaining_seconds === "number"
          ) {
            setRemainingSeconds(
              Math.max(0, Math.floor(msg.remaining_seconds))
            );
          } else if (msg.type === "room_ended") {
            setEndedReason(msg.reason || "This Group Connect room has ended.");
            setRoom((prev) => (prev ? { ...prev, status: "ended" } : prev));
            cleanupWs();
          } else if (msg.type === "peer_joined" || msg.type === "peer_left") {
            refreshRoom();
          }
        } catch {
          // Ignore malformed WS packets
        }
      };
    };

    connectWs();

    return () => {
      cancelled = true;
      cleanupWs();
    };
  }, [
    room?.id,
    user?.id,
    accessToken,
    hasJoinedWithConsent,
    isRoomActive,
    cleanupWs,
    refreshRoom,
  ]);

  const handleJoinWithConsent = async () => {
    if (!room || !consentChecked || joining) return;
    setJoining(true);
    setActionError("");
    try {
      const updated = await joinGroupCall(room.id, true);
      setRoom(updated);
      setRemainingSeconds(Math.max(0, Math.floor(updated.remaining_seconds)));
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Could not join room."
      );
    } finally {
      setJoining(false);
    }
  };

  const handleDeclineInvite = async () => {
    if (!room) return;
    setActionError("");
    try {
      await declineGroupCall(room.id);
      navigation.goBack();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Could not decline invite."
      );
    }
  };

  const handleLeaveRoom = async () => {
    if (!room) return;
    try {
      await leaveGroupCall(room.id);
    } catch {
      // Proceed with cleanup even if already ended
    } finally {
      cleanupWs();
      navigation.goBack();
    }
  };

  const handleEndRoom = async () => {
    if (!room) return;
    try {
      await endGroupCall(room.id);
    } catch {
      // Proceed with cleanup
    } finally {
      cleanupWs();
      navigation.goBack();
    }
  };

  const openInviteModal = async () => {
    setInviteOpen(true);
    setInviteFeedback("");
    setMatchesLoading(true);
    try {
      const data = await listMatches();
      setMatches(data);
    } catch (err) {
      setInviteFeedback(
        err instanceof Error ? err.message : "Could not load mutual matches."
      );
    } finally {
      setMatchesLoading(false);
    }
  };

  const handleInviteMatch = async (matchUserId: string, displayName: string) => {
    if (!room) return;
    setInvitingUserId(matchUserId);
    setInviteFeedback("");
    try {
      const updated = await inviteToGroupCall(room.id, matchUserId);
      setRoom(updated);
      setInviteFeedback(`Invited ${displayName} to this room.`);
    } catch (err) {
      setInviteFeedback(
        err instanceof Error ? err.message : `Could not invite ${displayName}.`
      );
    } finally {
      setInvitingUserId(null);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.mutedText}>Loading Group Connect room...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !room) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centered}>
          <Text style={styles.errorText}>
            {error || "Group Connect room not found."}
          </Text>
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => navigation.goBack()}
          >
            <Text style={styles.secondaryBtnText}>Back to Group Connect</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const activeParticipants = room.participants.filter(
    (p) => p.status === "joined" || p.status === "invited"
  );
  const joinedParticipants = room.participants.filter(
    (p) => p.status === "joined"
  );
  const timerStyle =
    remainingSeconds <= 60
      ? styles.timerDanger
      : remainingSeconds <= 300
        ? styles.timerWarn
        : styles.timerNormal;

  // Room Expired / Ended State
  if (!isRoomActive) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centered}>
          <View style={styles.endedCard}>
            <Text style={styles.endedIcon}>⏱</Text>
            <Text style={styles.endedTitle}>
              {room.title || "Group Connect Room"} Ended
            </Text>
            <Text style={styles.mutedText}>
              {endedReason ||
                (room.status === "expired"
                  ? "This 30-minute Group Connect session has expired."
                  : "This Group Connect room is no longer active.")}
            </Text>
            <Text style={styles.smallMuted}>
              No recordings were made. Zero auto-renewal applies.
            </Text>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => navigation.goBack()}
            >
              <Text style={styles.primaryBtnText}>Back to Group Connect</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  // Explicit Non-Recorded Consent Gate before joining
  if (!hasJoinedWithConsent) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["bottom"]}>
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.card}>
            <View style={styles.topMetaRow}>
              <View style={styles.safetyPill}>
                <Text style={styles.safetyPillText}>
                  🛡 Non-Recorded Consent Gate
                </Text>
              </View>
              <View style={[styles.timerPill, timerStyle]}>
                <Text style={styles.timerPillText}>
                  ⏱ {formatMMSS(remainingSeconds)}
                </Text>
              </View>
            </View>

            <Text style={styles.roomTitle}>
              {room.title || "Group Connect Room"}
            </Text>
            <Text style={styles.mutedText}>
              Hosted by {room.host_name} •{" "}
              {room.call_type === "video" ? "Video Call" : "Audio Call"} •{" "}
              {joinedParticipants.length}/{room.max_participants} currently
              joined
            </Text>

            <View style={styles.rulesBox}>
              <Text style={styles.rulesHeader}>Before entering this room:</Text>
              <Text style={styles.ruleItem}>
                • This call is strictly non-recorded by HeartLoop.
              </Text>
              <Text style={styles.ruleItem}>
                • Only mutually matched 18+ adults (max {room.max_participants})
                can participate.
              </Text>
              <Text style={styles.ruleItem}>
                • The room automatically closes when the 30-minute timer reaches
                00:00.
              </Text>
            </View>

            <TouchableOpacity
              style={styles.checkboxCard}
              onPress={() => setConsentChecked((v) => !v)}
              activeOpacity={0.8}
            >
              <View
                style={[
                  styles.checkbox,
                  consentChecked && styles.checkboxChecked,
                ]}
              >
                {consentChecked && <Text style={styles.checkmark}>✓</Text>}
              </View>
              <Text style={styles.checkboxLabel}>
                I explicitly consent to join this unrecorded Group Connect{" "}
                {room.call_type} call and agree to respect everyone&apos;s
                privacy and safety.
              </Text>
            </TouchableOpacity>

            {actionError !== "" && (
              <Text style={styles.errorText}>{actionError}</Text>
            )}

            <View style={styles.gateActions}>
              {myParticipant?.status === "invited" ? (
                <TouchableOpacity
                  style={styles.declineBtn}
                  onPress={handleDeclineInvite}
                >
                  <Text style={styles.declineBtnText}>Decline Invite</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => navigation.goBack()}
                >
                  <Text style={styles.secondaryBtnText}>Cancel</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  styles.flexBtn,
                  (!consentChecked || joining) && styles.btnDisabled,
                ]}
                disabled={!consentChecked || joining}
                onPress={handleJoinWithConsent}
              >
                <Text style={styles.primaryBtnText}>
                  {joining ? "Joining..." : "Consent & Join Room"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // Active In-Room View
  return (
    <SafeAreaView style={styles.safeArea} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.container}>
        {/* Top Bar with Live 30-Min Countdown */}
        <View style={styles.card}>
          <View style={styles.topMetaRow}>
            <View style={styles.safetyPill}>
              <Text style={styles.safetyPillText}>🛡 No Recording</Text>
            </View>
            <View style={[styles.timerPill, timerStyle]}>
              <Text style={styles.timerPillText}>
                ⏱ {formatMMSS(remainingSeconds)}
              </Text>
            </View>
          </View>

          <Text style={styles.roomTitle}>
            {room.title || "Group Connect Room"}
          </Text>
          <Text style={styles.mutedText}>
            Host: {room.host_name} • {joinedParticipants.length}/
            {room.max_participants} joined •{" "}
            {wsConnected ? "Live Signaling" : "Syncing..."}
          </Text>

          {isHost && activeParticipants.length < room.max_participants && (
            <TouchableOpacity
              style={styles.inviteBtn}
              onPress={openInviteModal}
            >
              <Text style={styles.inviteBtnText}>+ Invite Mutual Match</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Participant Roster (up to 6) */}
        <View style={styles.card}>
          <Text style={styles.rosterTitle}>
            Participants ({joinedParticipants.length}/{room.max_participants})
          </Text>

          <View style={styles.rosterList}>
            {room.participants.map((p) => {
              const isMe = p.user_id === user?.id;
              return (
                <View key={p.id} style={styles.participantRow}>
                  <View style={styles.participantAvatar}>
                    <Text style={styles.participantAvatarText}>
                      {(p.display_name || "?")[0].toUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.participantInfo}>
                    <View style={styles.participantNameRow}>
                      <Text style={styles.participantName}>
                        {p.display_name}
                        {isMe ? " (You)" : ""}
                      </Text>
                      {p.role === "host" && (
                        <Text style={styles.hostBadge}>HOST</Text>
                      )}
                    </View>
                    <Text style={styles.participantSub}>
                      {p.consent_given ? "Consent verified" : "Awaiting consent"}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.statusBadge,
                      p.status === "joined"
                        ? styles.statusJoined
                        : p.status === "invited"
                          ? styles.statusInvited
                          : styles.statusMuted,
                    ]}
                  >
                    {p.status.toUpperCase()}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>

        {/* Controls Bar */}
        <View style={styles.controlsCard}>
          <View style={styles.controlsRow}>
            <TouchableOpacity
              style={[
                styles.controlBtn,
                !micEnabled && styles.controlBtnOff,
              ]}
              onPress={() => setMicEnabled((v) => !v)}
            >
              <Text style={styles.controlBtnText}>
                {micEnabled ? "🎙 Mute" : "🔇 Unmute"}
              </Text>
            </TouchableOpacity>

            {room.call_type === "video" && (
              <TouchableOpacity
                style={[
                  styles.controlBtn,
                  !camEnabled && styles.controlBtnOff,
                ]}
                onPress={() => setCamEnabled((v) => !v)}
              >
                <Text style={styles.controlBtnText}>
                  {camEnabled ? "📹 Cam Off" : "📷 Cam On"}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.controlsRow}>
            <TouchableOpacity
              style={styles.leaveBtn}
              onPress={handleLeaveRoom}
            >
              <Text style={styles.leaveBtnText}>Leave Room</Text>
            </TouchableOpacity>

            {isHost && (
              <TouchableOpacity
                style={styles.endRoomBtn}
                onPress={handleEndRoom}
              >
                <Text style={styles.endRoomBtnText}>✕ End Room for All</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </ScrollView>

      {/* Host-Only Invite Mutual Match Modal */}
      <Modal
        visible={inviteOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setInviteOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Invite Mutual Match</Text>
              <TouchableOpacity onPress={() => setInviteOpen(false)}>
                <Text style={styles.closeText}>✕</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.mutedText}>
              Only your verified mutual matches can be invited (max{" "}
              {room.max_participants} total participants).
            </Text>

            {inviteFeedback !== "" && (
              <Text style={styles.feedbackText}>{inviteFeedback}</Text>
            )}

            {matchesLoading ? (
              <ActivityIndicator
                size="small"
                color={colors.primary}
                style={{ marginVertical: spacing.lg }}
              />
            ) : (
              <FlatList
                data={matches}
                keyExtractor={(item) => item.id}
                style={styles.matchesList}
                ListEmptyComponent={
                  <Text style={styles.mutedText}>
                    No mutual matches available to invite yet.
                  </Text>
                }
                renderItem={({ item }) => {
                  const existing = room.participants.find(
                    (p) => p.user_id === item.partner.user_id
                  );
                  const alreadyIn =
                    existing &&
                    (existing.status === "joined" ||
                      existing.status === "invited");
                  const isBusy = invitingUserId === item.partner.user_id;

                  return (
                    <View style={styles.inviteRow}>
                      <View style={styles.participantInfo}>
                        <Text style={styles.participantName}>
                          {item.partner.display_name}
                        </Text>
                        {item.partner.city ? (
                          <Text style={styles.participantSub}>
                            {item.partner.city}
                          </Text>
                        ) : null}
                      </View>
                      <TouchableOpacity
                        style={[
                          styles.inviteActionBtn,
                          (alreadyIn || isBusy) && styles.btnDisabled,
                        ]}
                        disabled={Boolean(alreadyIn) || isBusy}
                        onPress={() =>
                          handleInviteMatch(
                            item.partner.user_id,
                            item.partner.display_name
                          )
                        }
                      >
                        <Text style={styles.inviteActionBtnText}>
                          {alreadyIn
                            ? existing?.status === "joined"
                              ? "Joined"
                              : "Invited"
                            : isBusy
                              ? "Inviting..."
                              : "Invite"}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  );
                }}
              />
            )}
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
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
    gap: spacing.md,
  },
  container: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  topMetaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
  },
  safetyPill: {
    backgroundColor: "rgba(16, 185, 129, 0.14)",
    borderColor: "rgba(16, 185, 129, 0.4)",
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
  timerPill: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
  },
  timerNormal: {
    backgroundColor: colors.primaryMuted,
    borderColor: colors.primary,
  },
  timerWarn: {
    backgroundColor: "rgba(245, 158, 11, 0.2)",
    borderColor: colors.warning,
  },
  timerDanger: {
    backgroundColor: "rgba(244, 63, 94, 0.24)",
    borderColor: colors.danger,
  },
  timerPillText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "800",
  },
  roomTitle: {
    color: colors.text,
    fontSize: 21,
    fontWeight: "800",
  },
  mutedText: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
  },
  smallMuted: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: "center",
  },
  rulesBox: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: 6,
  },
  rulesHeader: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 2,
  },
  ruleItem: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },
  checkboxCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  checkboxChecked: {
    backgroundColor: colors.primary,
  },
  checkmark: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "800",
  },
  checkboxLabel: {
    flex: 1,
    color: colors.text,
    fontSize: 13,
    lineHeight: 19,
  },
  gateActions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  inviteBtn: {
    alignSelf: "flex-start",
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
  },
  inviteBtnText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  rosterTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "800",
  },
  rosterList: {
    gap: spacing.sm,
  },
  participantRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  participantAvatar: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  participantAvatarText: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "800",
  },
  participantInfo: {
    flex: 1,
    gap: 2,
  },
  participantNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs + 2,
  },
  participantName: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700",
  },
  hostBadge: {
    backgroundColor: colors.primaryMuted,
    color: "#fbcfe8",
    fontSize: 10,
    fontWeight: "800",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.pill,
    overflow: "hidden",
  },
  participantSub: {
    color: colors.textMuted,
    fontSize: 11,
  },
  statusBadge: {
    fontSize: 10,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
    overflow: "hidden",
  },
  statusJoined: {
    backgroundColor: "rgba(16, 185, 129, 0.18)",
    color: "#a7f3d0",
  },
  statusInvited: {
    backgroundColor: "rgba(245, 158, 11, 0.18)",
    color: "#fde68a",
  },
  statusMuted: {
    backgroundColor: colors.surface,
    color: colors.textMuted,
  },
  controlsCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  controlsRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  controlBtn: {
    flex: 1,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: 12,
    alignItems: "center",
  },
  controlBtnOff: {
    borderColor: colors.danger,
    backgroundColor: "rgba(244, 63, 94, 0.18)",
  },
  controlBtnText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  leaveBtn: {
    flex: 1,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: 13,
    alignItems: "center",
  },
  leaveBtnText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  endRoomBtn: {
    flex: 1,
    backgroundColor: colors.danger,
    borderRadius: radius.pill,
    paddingVertical: 13,
    alignItems: "center",
  },
  endRoomBtnText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "800",
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: 13,
    alignItems: "center",
  },
  primaryBtnText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "800",
  },
  secondaryBtn: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: 13,
    alignItems: "center",
  },
  secondaryBtnText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  declineBtn: {
    backgroundColor: "rgba(244, 63, 94, 0.16)",
    borderColor: "rgba(244, 63, 94, 0.4)",
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: 13,
    alignItems: "center",
  },
  declineBtnText: {
    color: "#fecdd3",
    fontSize: 13,
    fontWeight: "700",
  },
  flexBtn: {
    flex: 1,
  },
  btnDisabled: {
    opacity: 0.45,
  },
  endedCard: {
    width: "100%",
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.xl,
    alignItems: "center",
    gap: spacing.md,
  },
  endedIcon: {
    fontSize: 36,
  },
  endedTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
  },
  errorText: {
    color: "#fecdd3",
    fontSize: 13,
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
    maxHeight: "80%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  modalTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
  },
  closeText: {
    color: colors.textMuted,
    fontSize: 20,
    fontWeight: "700",
    paddingHorizontal: 6,
  },
  feedbackText: {
    color: "#a7f3d0",
    fontSize: 12,
  },
  matchesList: {
    maxHeight: 320,
  },
  inviteRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
  },
  inviteActionBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
  },
  inviteActionBtnText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "700",
  },
});

export default GroupCallRoomScreen;
