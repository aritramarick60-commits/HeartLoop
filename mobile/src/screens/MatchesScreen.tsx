import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  RefreshControl,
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
import {
  blockUser,
  initiateCall,
  listMatches,
  MatchItem,
  reportUser,
  unmatchUser,
} from "../lib/api";
import {
  MainTabParamList,
  RootStackParamList,
} from "../navigation/types";
import { colors } from "../theme/colors";
import { radius, spacing } from "../theme/spacing";

type MatchesNavProp = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, "Matches">,
  NativeStackNavigationProp<RootStackParamList>
>;

const REPORT_REASONS = [
  { value: "harassment", label: "Harassment or Abuse" },
  { value: "underage_concern", label: "Suspected Underage User" },
  { value: "spam_scam", label: "Spam or Scam" },
  { value: "inappropriate_media", label: "Inappropriate Media" },
  { value: "impersonation", label: "Impersonation" },
] as const;

export function MatchesScreen() {
  const navigation = useNavigation<MatchesNavProp>();
  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [callingMatchId, setCallingMatchId] = useState<string | null>(null);

  // Report Modal state
  const [reportTarget, setReportTarget] = useState<MatchItem | null>(null);
  const [reportReason, setReportReason] = useState<string>("harassment");
  const [reportDetails, setReportDetails] = useState("");
  const [submittingReport, setSubmittingReport] = useState(false);

  const loadMatches = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError("");
    try {
      const data = await listMatches();
      setMatches(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load matches.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadMatches();
  }, [loadMatches]);

  const handleOpenChat = (match: MatchItem) => {
    navigation.navigate("Chat", {
      matchId: match.id,
      peerName: match.partner.display_name,
      peerUserId: match.partner.user_id,
    });
  };

  const handleStartCall = async (
    match: MatchItem,
    callType: "voice" | "video"
  ) => {
    if (callingMatchId) return;
    setCallingMatchId(match.id);
    try {
      const session = await initiateCall(match.partner.user_id, callType, true);
      navigation.navigate("Call", {
        callId: session.id,
        callType: callType === "voice" ? "audio" : "video",
        peerName: match.partner.display_name,
      });
    } catch (err) {
      Alert.alert(
        "Unable to Start Call",
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      setCallingMatchId(null);
    }
  };

  const handleBlock = (match: MatchItem) => {
    Alert.alert(
      `Block ${match.partner.display_name}?`,
      "They will no longer be able to message or call you.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block",
          style: "destructive",
          onPress: async () => {
            try {
              await blockUser(match.partner.user_id);
              setMatches((prev) => prev.filter((m) => m.id !== match.id));
              Alert.alert("User Blocked", "Messaging and calls are disabled.");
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

  const handleUnmatch = (match: MatchItem) => {
    Alert.alert(
      `Unmatch ${match.partner.display_name}?`,
      "This removes the match from your list.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Unmatch",
          style: "destructive",
          onPress: async () => {
            try {
              await unmatchUser(match.id);
              setMatches((prev) => prev.filter((m) => m.id !== match.id));
            } catch (err) {
              Alert.alert(
                "Error",
                err instanceof Error ? err.message : "Could not unmatch."
              );
            }
          },
        },
      ]
    );
  };

  const handleSubmitReport = async () => {
    if (!reportTarget) return;
    setSubmittingReport(true);
    try {
      await reportUser(
        reportTarget.partner.user_id,
        reportReason,
        reportDetails.trim()
      );
      setReportTarget(null);
      setReportDetails("");
      Alert.alert(
        "Report Submitted",
        "Thank you. Our safety team will review this report."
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

  const renderMatch = ({ item }: { item: MatchItem }) => {
    const photo = item.partner.photos?.[0]?.url;
    const isOnline = item.partner.online_status === "online";
    const isCalling = callingMatchId === item.id;

    return (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <View style={styles.avatarWrap}>
            {photo ? (
              <Image source={{ uri: photo }} style={styles.avatar} />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarFallbackText}>
                  {(item.partner.display_name || "?")[0].toUpperCase()}
                </Text>
              </View>
            )}
            {isOnline && <View style={styles.onlineDot} />}
          </View>

          <View style={styles.infoCol}>
            <View style={styles.nameRow}>
              <Text style={styles.name}>
                {item.partner.display_name}
                {item.partner.age ? `, ${item.partner.age}` : ""}
              </Text>
              {item.partner.is_adult_verified && (
                <Text style={styles.verifiedTag}>18+ ✓</Text>
              )}
            </View>
            {item.partner.city ? (
              <Text style={styles.metaText}>📍 {item.partner.city}</Text>
            ) : null}
            {item.partner.bio ? (
              <Text style={styles.bioText} numberOfLines={2}>
                {item.partner.bio}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={styles.primaryActions}>
          <TouchableOpacity
            style={styles.chatBtn}
            onPress={() => handleOpenChat(item)}
          >
            <Text style={styles.chatBtnText}>💬 Chat</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.callBtn}
            disabled={isCalling}
            onPress={() => handleStartCall(item, "voice")}
          >
            <Text style={styles.callBtnText}>📞 Audio</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.callBtn}
            disabled={isCalling}
            onPress={() => handleStartCall(item, "video")}
          >
            <Text style={styles.callBtnText}>📹 Video</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.safetyActions}>
          <TouchableOpacity
            style={styles.safetyBtn}
            onPress={() => handleUnmatch(item)}
          >
            <Text style={styles.safetyBtnText}>Unmatch</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.safetyBtn}
            onPress={() => {
              setReportReason("harassment");
              setReportDetails("");
              setReportTarget(item);
            }}
          >
            <Text style={styles.reportBtnText}>⚑ Report</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.safetyBtn}
            onPress={() => handleBlock(item)}
          >
            <Text style={styles.blockBtnText}>⊘ Block</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Mutual Matches</Text>
          <Text style={styles.subtitle}>
            Only people who liked each other appear here
          </Text>
        </View>
        <TouchableOpacity
          style={styles.discoverPill}
          onPress={() => navigation.navigate("Discover")}
        >
          <Text style={styles.discoverPillText}>Discover</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => loadMatches()}
          >
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={matches}
          keyExtractor={(item) => item.id}
          renderItem={renderMatch}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadMatches(true)}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <Text style={styles.emptyIcon}>♥</Text>
              <Text style={styles.emptyTitle}>No mutual matches yet</Text>
              <Text style={styles.emptySubtitle}>
                Start exploring in Discover to spark your first match.
              </Text>
              <TouchableOpacity
                style={styles.chatBtn}
                onPress={() => navigation.navigate("Discover")}
              >
                <Text style={styles.chatBtnText}>Explore Discover</Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}

      {/* Report User Modal */}
      <Modal
        visible={Boolean(reportTarget)}
        transparent
        animationType="slide"
        onRequestClose={() => setReportTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              Report {reportTarget?.partner.display_name}
            </Text>
            <Text style={styles.modalSubtitle}>
              Select a reason for our moderation team:
            </Text>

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
                onPress={() => setReportTarget(null)}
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
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  title: {
    fontSize: 24,
    fontWeight: "800",
    color: colors.text,
  },
  subtitle: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  discoverPill: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.sm,
  },
  discoverPillText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "700",
  },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  errorBox: {
    margin: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.xl,
    backgroundColor: "rgba(244, 63, 94, 0.14)",
    borderColor: "rgba(244, 63, 94, 0.35)",
    borderWidth: 1,
    alignItems: "center",
    gap: spacing.md,
  },
  errorText: {
    color: "#fecdd3",
    fontSize: 13,
    textAlign: "center",
  },
  retryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  retryBtnText: {
    color: colors.text,
    fontWeight: "700",
    fontSize: 13,
  },
  listContent: {
    padding: spacing.lg,
    paddingTop: spacing.xs,
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardTop: {
    flexDirection: "row",
    gap: spacing.md,
  },
  avatarWrap: {
    position: "relative",
    width: 60,
    height: 60,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: radius.lg,
  },
  avatarFallback: {
    width: 60,
    height: 60,
    borderRadius: radius.lg,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarFallbackText: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "800",
  },
  onlineDot: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 14,
    height: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.success,
    borderWidth: 2,
    borderColor: colors.surface,
  },
  infoCol: {
    flex: 1,
    gap: 3,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  name: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
  },
  verifiedTag: {
    color: "#a7f3d0",
    fontSize: 11,
    fontWeight: "700",
    backgroundColor: "rgba(16, 185, 129, 0.16)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  metaText: {
    color: colors.textMuted,
    fontSize: 12,
  },
  bioText: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  primaryActions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  chatBtn: {
    flex: 1.2,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: 10,
    alignItems: "center",
  },
  chatBtnText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  callBtn: {
    flex: 1,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: 10,
    alignItems: "center",
  },
  callBtnText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "600",
  },
  safetyActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: spacing.md,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    paddingTop: spacing.sm,
  },
  safetyBtn: {
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  safetyBtnText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "600",
  },
  reportBtnText: {
    color: colors.warning,
    fontSize: 12,
    fontWeight: "600",
  },
  blockBtnText: {
    color: colors.danger,
    fontSize: 12,
    fontWeight: "600",
  },
  emptyCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.xl,
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  emptyIcon: {
    fontSize: 32,
    color: colors.primary,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: colors.text,
  },
  emptySubtitle: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: "center",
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
  modalSubtitle: {
    color: colors.textMuted,
    fontSize: 13,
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
    marginTop: spacing.xs,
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

export default MatchesScreen;
