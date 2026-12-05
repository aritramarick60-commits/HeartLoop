import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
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
  CallSessionItem,
  endCall,
  getCall,
  getCallWsUrl,
  getStoredTokens,
  respondToCall,
} from "../lib/api";
import { RootStackParamList } from "../navigation/types";
import { colors } from "../theme/colors";
import { radius, spacing } from "../theme/spacing";

type Props = NativeStackScreenProps<RootStackParamList, "Call">;

export function CallScreen({ route, navigation }: Props) {
  const { callId, callType: paramCallType, peerName: paramPeerName } =
    route.params;
  const { user, accessToken } = useAuth();

  const [call, setCall] = useState<CallSessionItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);

  const [consentChecked, setConsentChecked] = useState(false);
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(paramCallType !== "audio");
  const [wsState, setWsState] = useState<
    "connecting" | "connected" | "disconnected"
  >("connecting");
  const [signalLog, setSignalLog] = useState<string>("Initializing signaling...");

  const wsRef = useRef<WebSocket | null>(null);

  const loadCall = useCallback(async () => {
    setError("");
    try {
      const data = await getCall(callId);
      setCall(data);
      setCamEnabled(data.call_type === "video");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load call session."
      );
    } finally {
      setLoading(false);
    }
  }, [callId]);

  useEffect(() => {
    loadCall();
  }, [loadCall]);

  // Live WebSocket signaling connection
  useEffect(() => {
    if (!call) return;
    let cancelled = false;

    const connectWs = async () => {
      const token = accessToken || (await getStoredTokens()).access;
      if (!token || cancelled) {
        setWsState("disconnected");
        return;
      }

      setWsState("connecting");
      const ws = new WebSocket(getCallWsUrl(call.id, token));
      wsRef.current = ws;

      ws.onopen = () => {
        if (!cancelled) {
          setWsState("connected");
          setSignalLog("Signaling channel connected (encrypted, non-recorded).");
        }
      };

      ws.onclose = () => {
        if (!cancelled) {
          setWsState("disconnected");
        }
      };

      ws.onerror = () => {
        if (!cancelled) {
          setSignalLog("Signaling connection interrupted.");
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data));
          if (msg.type === "call.accepted" && msg.call) {
            setCall(msg.call);
            setSignalLog("Call accepted with mutual non-recorded consent.");
          } else if (msg.type === "call.declined") {
            if (msg.call) setCall(msg.call);
            setSignalLog("Call declined.");
          } else if (msg.type === "call.ended") {
            if (msg.call) setCall(msg.call);
            setSignalLog("Call ended.");
          } else if (msg.type === "webrtc.offer") {
            setSignalLog("Received peer media offer.");
          } else if (msg.type === "webrtc.answer") {
            setSignalLog("Peer media answer synced.");
          } else if (msg.type === "webrtc.ice") {
            setSignalLog("ICE candidate exchanged.");
          }
        } catch {
          // Ignore malformed WS events
        }
      };
    };

    connectWs();

    return () => {
      cancelled = true;
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [call?.id, accessToken]);

  const handleRespond = async (accept: boolean) => {
    if (!call || actionBusy) return;
    if (accept && !consentChecked) {
      setError("Please confirm non-recorded consent before accepting.");
      return;
    }
    setActionBusy(true);
    setError("");
    try {
      const updated = await respondToCall(
        call.id,
        accept,
        accept ? consentChecked : false
      );
      setCall(updated);
      if (!accept) {
        setTimeout(() => navigation.goBack(), 600);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not respond to call."
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleEndCall = async () => {
    if (!call || actionBusy) return;
    setActionBusy(true);
    try {
      const updated = await endCall(call.id, "hangup");
      setCall(updated);
    } catch {
      // Proceed to close screen even if call already ended
    } finally {
      wsRef.current?.close();
      setActionBusy(false);
      navigation.goBack();
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.mutedText}>Connecting to call session...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!call) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centered}>
          <Text style={styles.errorText}>{error || "Call not found."}</Text>
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => navigation.goBack()}
          >
            <Text style={styles.secondaryBtnText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const isCallee = user?.id === call.callee_id;
  const displayPeerName =
    paramPeerName || (isCallee ? call.caller_name : call.callee_name) || "Match";
  const isRinging = call.status === "ringing";
  const isActive = call.status === "active";
  const isEnded = ["ended", "declined", "missed"].includes(call.status);
  const isVideo = call.call_type === "video";

  return (
    <SafeAreaView style={styles.safeArea} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.container}>
        {/* Non-Recorded Safety Banner */}
        <View style={styles.safetyBadge}>
          <Text style={styles.safetyBadgeText}>
            🛡 Free 1:1 {isVideo ? "Video" : "Voice"} Call • Consent Required •
            Non-Recorded
          </Text>
        </View>

        {/* Peer Avatar & Status */}
        <View style={styles.card}>
          <View style={styles.avatarRing}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarLetter}>
                {displayPeerName[0].toUpperCase()}
              </Text>
            </View>
          </View>

          <Text style={styles.peerName}>{displayPeerName}</Text>
          <Text style={styles.statusText}>{call.status.toUpperCase()}</Text>

          <View style={styles.signalPill}>
            <View
              style={[
                styles.signalDot,
                wsState === "connected"
                  ? styles.signalDotOn
                  : wsState === "connecting"
                    ? styles.signalDotWarn
                    : styles.signalDotOff,
              ]}
            />
            <Text style={styles.signalPillText}>
              Signaling:{" "}
              {wsState === "connected"
                ? "Live"
                : wsState === "connecting"
                  ? "Connecting..."
                  : "Disconnected"}
            </Text>
          </View>

          <Text style={styles.signalLog}>{signalLog}</Text>

          {isActive && (
            <View style={styles.mediaPreviewBox}>
              <Text style={styles.mediaPreviewTitle}>
                {isVideo
                  ? camEnabled
                    ? "📹 Video Stream Active"
                    : "📹 Camera Paused"
                  : "🎙 Voice Call Active"}
              </Text>
              <Text style={styles.mediaPreviewSub}>
                Mic: {micEnabled ? "On" : "Muted"}
                {isVideo ? `  •  Camera: ${camEnabled ? "On" : "Off"}` : ""}
              </Text>
            </View>
          )}

          {error !== "" && <Text style={styles.errorText}>{error}</Text>}

          {/* Explicit Non-Recorded Consent Gate for Incoming Callee */}
          {isRinging && isCallee ? (
            <View style={styles.consentBox}>
              <Text style={styles.consentHeader}>
                Non-Recorded Consent Gate
              </Text>
              <TouchableOpacity
                style={styles.checkboxRow}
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
                  I explicitly consent to join this unrecorded 1:1{" "}
                  {call.call_type} call and agree to HeartLoop&apos;s privacy
                  rules.
                </Text>
              </TouchableOpacity>

              <View style={styles.respondRow}>
                <TouchableOpacity
                  style={styles.declineBtn}
                  disabled={actionBusy}
                  onPress={() => handleRespond(false)}
                >
                  <Text style={styles.declineBtnText}>✕ Decline</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.acceptBtn,
                    (!consentChecked || actionBusy) && styles.btnDisabled,
                  ]}
                  disabled={!consentChecked || actionBusy}
                  onPress={() => handleRespond(true)}
                >
                  <Text style={styles.acceptBtnText}>✓ Accept Call</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.controlsRow}>
              {isActive && (
                <>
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

                  {isVideo && (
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
                </>
              )}

              {!isEnded ? (
                <TouchableOpacity
                  style={styles.endBtn}
                  disabled={actionBusy}
                  onPress={handleEndCall}
                >
                  <Text style={styles.endBtnText}>✕ End Call</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => navigation.goBack()}
                >
                  <Text style={styles.secondaryBtnText}>Back to Matches</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      </ScrollView>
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
    padding: spacing.xl,
    gap: spacing.md,
  },
  container: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  safetyBadge: {
    alignSelf: "center",
    backgroundColor: "rgba(16, 185, 129, 0.14)",
    borderColor: "rgba(16, 185, 129, 0.4)",
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
  },
  safetyBadgeText: {
    color: "#a7f3d0",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.xl,
    alignItems: "center",
    gap: spacing.md,
  },
  avatarRing: {
    width: 112,
    height: 112,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primaryMuted,
  },
  avatarCircle: {
    width: 88,
    height: 88,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarLetter: {
    color: colors.text,
    fontSize: 36,
    fontWeight: "800",
  },
  peerName: {
    color: colors.text,
    fontSize: 24,
    fontWeight: "800",
  },
  statusText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1.2,
  },
  signalPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  signalDot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
  },
  signalDotOn: {
    backgroundColor: colors.success,
  },
  signalDotWarn: {
    backgroundColor: colors.warning,
  },
  signalDotOff: {
    backgroundColor: colors.danger,
  },
  signalPillText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "600",
  },
  signalLog: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: "center",
  },
  mediaPreviewBox: {
    width: "100%",
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
    alignItems: "center",
    gap: 6,
  },
  mediaPreviewTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
  },
  mediaPreviewSub: {
    color: colors.textMuted,
    fontSize: 12,
  },
  consentBox: {
    width: "100%",
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
    marginTop: spacing.xs,
  },
  consentHeader: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700",
  },
  checkboxRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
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
  respondRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  declineBtn: {
    flex: 1,
    backgroundColor: "rgba(244, 63, 94, 0.16)",
    borderColor: "rgba(244, 63, 94, 0.45)",
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: 13,
    alignItems: "center",
  },
  declineBtnText: {
    color: "#fecdd3",
    fontWeight: "700",
    fontSize: 14,
  },
  acceptBtn: {
    flex: 1,
    backgroundColor: colors.success,
    borderRadius: radius.pill,
    paddingVertical: 13,
    alignItems: "center",
  },
  acceptBtnText: {
    color: colors.text,
    fontWeight: "700",
    fontSize: 14,
  },
  btnDisabled: {
    opacity: 0.45,
  },
  controlsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  controlBtn: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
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
  endBtn: {
    backgroundColor: colors.danger,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xl,
    paddingVertical: 12,
  },
  endBtnText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "800",
  },
  secondaryBtn: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xl,
    paddingVertical: 12,
  },
  secondaryBtnText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  mutedText: {
    color: colors.textMuted,
    fontSize: 13,
  },
  errorText: {
    color: "#fecdd3",
    fontSize: 13,
    textAlign: "center",
  },
});

export default CallScreen;
