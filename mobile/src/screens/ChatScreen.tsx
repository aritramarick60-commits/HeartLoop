import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useAuth } from "../context/AuthContext";
import {
  blockUser,
  ChatMessageItem,
  getChatWsUrl,
  getStoredTokens,
  initiateCall,
  listConversationMessages,
  listConversations,
  reportUser,
  sendConversationMessage,
} from "../lib/api";
import { RootStackParamList } from "../navigation/types";
import { colors } from "../theme/colors";
import { radius, spacing } from "../theme/spacing";

type Props = NativeStackScreenProps<RootStackParamList, "Chat">;

const REPORT_REASONS = [
  { value: "harassment", label: "Harassment or Abuse" },
  { value: "underage_concern", label: "Suspected Underage User" },
  { value: "spam_scam", label: "Spam or Scam" },
  { value: "inappropriate_media", label: "Inappropriate Media" },
  { value: "impersonation", label: "Impersonation" },
] as const;

export function ChatScreen({ route, navigation }: Props) {
  const { matchId, peerName, peerUserId, conversationId: initialConvId } =
    route.params;
  const { user, accessToken } = useAuth();

  const [conversationId, setConversationId] = useState<string | null>(
    initialConvId || null
  );
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [error, setError] = useState("");

  // Report modal state
  const [reportModal, setReportModal] = useState(false);
  const [reportReason, setReportReason] = useState<string>("harassment");
  const [reportDetails, setReportDetails] = useState("");
  const [submittingReport, setSubmittingReport] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const listRef = useRef<FlatList<ChatMessageItem> | null>(null);

  // Resolve conversation ID from matchId if not passed directly
  useEffect(() => {
    let active = true;
    const resolveAndLoad = async () => {
      setLoading(true);
      setError("");
      try {
        let resolvedId = initialConvId || null;
        if (!resolvedId) {
          const conversations = await listConversations();
          const found = conversations.find(
            (c) =>
              c.match_id === matchId ||
              c.id === matchId ||
              c.partner.user_id === peerUserId
          );
          resolvedId = found ? found.id : matchId;
        }
        if (!active) return;
        setConversationId(resolvedId);

        const history = await listConversationMessages(resolvedId);
        if (!active) return;
        setMessages(history);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Could not load conversation."
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    resolveAndLoad();
    return () => {
      active = false;
    };
  }, [initialConvId, matchId, peerUserId]);

  // Connect live WebSocket for real-time messaging & typing indicators
  useEffect(() => {
    if (!conversationId) return;
    let cancelled = false;

    const connectWs = async () => {
      const token = accessToken || (await getStoredTokens()).access;
      if (!token || cancelled) return;

      const ws = new WebSocket(getChatWsUrl(conversationId, token));
      wsRef.current = ws;

      ws.onopen = () => {
        if (!cancelled) setWsConnected(true);
      };

      ws.onclose = () => {
        if (!cancelled) setWsConnected(false);
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data));
          if (data.type === "message" && data.message) {
            setMessages((prev) =>
              prev.some((m) => m.id === data.message.id)
                ? prev
                : [...prev, data.message]
            );
            setPeerTyping(false);
          } else if (data.type === "message.queued" && data.message) {
            setMessages((prev) =>
              prev.some((m) => m.id === data.message.id)
                ? prev
                : [...prev, data.message]
            );
          } else if (data.type === "typing.start") {
            setPeerTyping(true);
          } else if (data.type === "typing.stop") {
            setPeerTyping(false);
          } else if (data.type === "error" && data.detail) {
            setError(String(data.detail));
          }
        } catch {
          // Ignore malformed WS payloads
        }
      };
    };

    connectWs();

    return () => {
      cancelled = true;
      wsRef.current?.close();
      wsRef.current = null;
      setWsConnected(false);
    };
  }, [conversationId, accessToken]);

  const sendTyping = useCallback((isTyping: boolean) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: isTyping ? "typing.start" : "typing.stop" })
      );
    }
  }, []);

  const handleSend = async () => {
    const body = text.trim();
    if (!body || !conversationId || sending) return;

    setText("");
    sendTyping(false);

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: "message",
          message_type: "text",
          body,
        })
      );
      return;
    }

    setSending(true);
    try {
      const msg = await sendConversationMessage(conversationId, {
        message_type: "text",
        body,
      });
      setMessages((prev) =>
        prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Message failed to send.");
      setText(body);
    } finally {
      setSending(false);
    }
  };

  const handleStartCall = async (callType: "voice" | "video") => {
    try {
      const session = await initiateCall(peerUserId, callType, true);
      navigation.navigate("Call", {
        callId: session.id,
        callType: callType === "voice" ? "audio" : "video",
        peerName,
      });
    } catch (err) {
      Alert.alert(
        "Unable to Start Call",
        err instanceof Error ? err.message : "Please try again."
      );
    }
  };

  const handleBlock = () => {
    Alert.alert(
      `Block ${peerName}?`,
      "Messaging and calls with this user will be disabled.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block",
          style: "destructive",
          onPress: async () => {
            try {
              await blockUser(peerUserId);
              Alert.alert("User Blocked", "You have blocked this user.");
              navigation.goBack();
            } catch (err) {
              Alert.alert(
                "Error",
                err instanceof Error ? err.message : "Could not block user."
              );
            }
          },
        },
      ]
    );
  };

  const handleSubmitReport = async () => {
    setSubmittingReport(true);
    try {
      await reportUser(peerUserId, reportReason, reportDetails.trim());
      setReportModal(false);
      setReportDetails("");
      Alert.alert(
        "Report Submitted",
        "Our safety team will review your report."
      );
    } catch (err) {
      Alert.alert(
        "Error",
        err instanceof Error ? err.message : "Could not submit report."
      );
    } finally {
      setSubmittingReport(false);
    }
  };

  const renderMessage = ({ item }: { item: ChatMessageItem }) => {
    const mine = item.sender_id === user?.id;
    return (
      <View
        style={[
          styles.bubbleRow,
          mine ? styles.bubbleRowMine : styles.bubbleRowPeer,
        ]}
      >
        <View
          style={[
            styles.bubble,
            mine ? styles.bubbleMine : styles.bubblePeer,
          ]}
        >
          {item.message_type === "text" && (
            <Text style={styles.bubbleText}>{item.body}</Text>
          )}
          {item.message_type === "voice_note" && (
            <Text style={styles.bubbleText}>
              🎤 Voice note ({item.duration_seconds || 5}s)
            </Text>
          )}
          {item.message_type === "image" && (
            <Text style={styles.bubbleText}>
              🖼 Moderated image ({item.moderation_status})
            </Text>
          )}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["bottom"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
      >
        {/* Top Action Bar */}
        <View style={styles.topBar}>
          <View style={styles.topBarLeft}>
            <Text style={styles.peerName}>{peerName}</Text>
            <View style={styles.statusRow}>
              <View
                style={[
                  styles.statusDot,
                  wsConnected ? styles.statusDotOn : styles.statusDotOff,
                ]}
              />
              <Text style={styles.statusLabel}>
                {wsConnected ? "Live" : "Reconnecting..."}
              </Text>
            </View>
          </View>

          <View style={styles.topActions}>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => handleStartCall("voice")}
              accessibilityLabel="Voice Call"
            >
              <Text style={styles.iconBtnText}>📞</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => handleStartCall("video")}
              accessibilityLabel="Video Call"
            >
              <Text style={styles.iconBtnText}>📹</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => setReportModal(true)}
              accessibilityLabel="Report User"
            >
              <Text style={styles.reportIcon}>⚑</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={handleBlock}
              accessibilityLabel="Block User"
            >
              <Text style={styles.blockIcon}>⊘</Text>
            </TouchableOpacity>
          </View>
        </View>

        {error !== "" && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{error}</Text>
          </View>
        )}

        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            renderItem={renderMessage}
            contentContainerStyle={styles.messagesList}
            onContentSizeChange={() =>
              listRef.current?.scrollToEnd({ animated: true })
            }
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>
                  Say hello to {peerName}! All chats are strictly between
                  verified 18+ mutual matches.
                </Text>
              </View>
            }
          />
        )}

        {peerTyping && (
          <View style={styles.typingBar}>
            <Text style={styles.typingText}>{peerName} is typing...</Text>
          </View>
        )}

        {/* Composer */}
        <View style={styles.composer}>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={(val) => {
              setText(val);
              sendTyping(val.length > 0);
            }}
            placeholder="Write a message..."
            placeholderTextColor={colors.textMuted}
            returnKeyType="send"
            onSubmitEditing={handleSend}
          />
          <TouchableOpacity
            style={[
              styles.sendBtn,
              (!text.trim() || sending) && styles.sendBtnDisabled,
            ]}
            disabled={!text.trim() || sending}
            onPress={handleSend}
          >
            <Text style={styles.sendBtnText}>Send</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      {/* Report Modal */}
      <Modal
        visible={reportModal}
        transparent
        animationType="slide"
        onRequestClose={() => setReportModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Report {peerName}</Text>
            <View style={styles.reasonsList}>
              {REPORT_REASONS.map((r) => {
                const selected = reportReason === r.value;
                return (
                  <TouchableOpacity
                    key={r.value}
                    style={[
                      styles.reasonOption,
                      selected && styles.reasonOptionSelected,
                    ]}
                    onPress={() => setReportReason(r.value)}
                  >
                    <Text
                      style={[
                        styles.reasonText,
                        selected && styles.reasonTextSelected,
                      ]}
                    >
                      {selected ? "● " : "○ "}
                      {r.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TextInput
              style={styles.detailsInput}
              value={reportDetails}
              onChangeText={setReportDetails}
              placeholder="Optional details for moderators..."
              placeholderTextColor={colors.textMuted}
              multiline
              numberOfLines={3}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setReportModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.submitReportBtn}
                disabled={submittingReport}
                onPress={handleSubmitReport}
              >
                <Text style={styles.submitReportBtnText}>
                  {submittingReport ? "Submitting..." : "Submit Report"}
                </Text>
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
  flex: {
    flex: 1,
  },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
  },
  topBarLeft: {
    gap: 2,
  },
  peerName: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
  },
  statusDotOn: {
    backgroundColor: colors.success,
  },
  statusDotOff: {
    backgroundColor: colors.warning,
  },
  statusLabel: {
    color: colors.textMuted,
    fontSize: 11,
  },
  topActions: {
    flexDirection: "row",
    gap: spacing.xs + 2,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBtnText: {
    fontSize: 15,
  },
  reportIcon: {
    fontSize: 15,
    color: colors.warning,
  },
  blockIcon: {
    fontSize: 15,
    color: colors.danger,
  },
  errorBanner: {
    backgroundColor: "rgba(244, 63, 94, 0.16)",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  errorBannerText: {
    color: "#fecdd3",
    fontSize: 12,
  },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  messagesList: {
    padding: spacing.lg,
    gap: spacing.sm,
  },
  emptyBox: {
    padding: spacing.xl,
    alignItems: "center",
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
  },
  bubbleRow: {
    flexDirection: "row",
    marginVertical: 2,
  },
  bubbleRowMine: {
    justifyContent: "flex-end",
  },
  bubbleRowPeer: {
    justifyContent: "flex-start",
  },
  bubble: {
    maxWidth: "78%",
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.sm + 2,
  },
  bubbleMine: {
    backgroundColor: colors.primary,
    borderBottomRightRadius: 4,
  },
  bubblePeer: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderBottomLeftRadius: 4,
  },
  bubbleText: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
  },
  typingBar: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xs,
  },
  typingText: {
    color: colors.primary,
    fontSize: 12,
    fontStyle: "italic",
  },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderTopColor: colors.border,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    color: colors.text,
    fontSize: 14,
  },
  sendBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: 11,
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
  sendBtnText: {
    color: colors.text,
    fontWeight: "700",
    fontSize: 13,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(7, 7, 32, 0.82)",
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
  reasonsList: {
    gap: spacing.xs + 2,
  },
  reasonOption: {
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
  },
  reasonOptionSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryMuted,
  },
  reasonText: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "600",
  },
  reasonTextSelected: {
    color: colors.text,
  },
  detailsInput: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    color: colors.text,
    fontSize: 13,
    minHeight: 74,
    textAlignVertical: "top",
  },
  modalActions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  cancelBtn: {
    flex: 1,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: 12,
    alignItems: "center",
  },
  cancelBtnText: {
    color: colors.text,
    fontWeight: "600",
    fontSize: 13,
  },
  submitReportBtn: {
    flex: 1,
    backgroundColor: colors.danger,
    borderRadius: radius.pill,
    paddingVertical: 12,
    alignItems: "center",
  },
  submitReportBtnText: {
    color: colors.text,
    fontWeight: "700",
    fontSize: 13,
  },
});

export default ChatScreen;
