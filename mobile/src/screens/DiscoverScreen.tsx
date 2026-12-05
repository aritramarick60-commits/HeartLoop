import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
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
  DiscoveryCardItem,
  getDiscoveryFeed,
  MatchItem,
  swipeProfile,
} from "../lib/api";
import {
  MainTabParamList,
  RootStackParamList,
} from "../navigation/types";
import { colors } from "../theme/colors";
import { radius, spacing } from "../theme/spacing";

type DiscoverNavProp = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, "Discover">,
  NativeStackNavigationProp<RootStackParamList>
>;

export function DiscoverScreen() {
  const navigation = useNavigation<DiscoverNavProp>();
  const [cards, setCards] = useState<DiscoveryCardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [swiping, setSwiping] = useState(false);
  const [error, setError] = useState("");
  const [matchPopup, setMatchPopup] = useState<MatchItem | null>(null);

  const loadFeed = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError("");
    try {
      const feed = await getDiscoveryFeed();
      setCards(feed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load discovery feed."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  const handleSwipe = async (action: "like" | "pass") => {
    const current = cards[0];
    if (!current || swiping) return;

    setSwiping(true);
    setError("");
    setCards((prev) => prev.slice(1));

    try {
      const res = await swipeProfile(current.profile.user_id, action);
      if (res.matched && res.match) {
        setMatchPopup(res.match);
      }
    } catch (err) {
      setCards((prev) => [current, ...prev]);
      setError(err instanceof Error ? err.message : "Swipe action failed.");
    } finally {
      setSwiping(false);
    }
  };

  const currentCard = cards[0];
  const sharedSlugs = new Set(currentCard?.shared_interest_slugs || []);
  const primaryPhoto = currentCard?.profile.photos?.[0]?.url;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadFeed(true)}
            tintColor={colors.primary}
          />
        }
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Discover</Text>
            <Text style={styles.subtitle}>
              18+ verified adults ranked by shared interests
            </Text>
          </View>
          <View style={styles.countPill}>
            <Text style={styles.countPillText}>{cards.length} left</Text>
          </View>
        </View>

        {loading && (
          <View style={styles.centerCard}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.mutedText}>Finding interest-aligned matches...</Text>
          </View>
        )}

        {!loading && error !== "" && (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
            <View style={styles.errorActions}>
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => loadFeed()}
              >
                <Text style={styles.secondaryBtnText}>Try Again</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => navigation.navigate("Profile")}
              >
                <Text style={styles.primaryBtnText}>Check Profile</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {!loading && error === "" && !currentCard && (
          <View style={styles.centerCard}>
            <Text style={styles.emptyIcon}>♥</Text>
            <Text style={styles.emptyTitle}>You&apos;re all caught up!</Text>
            <Text style={styles.mutedText}>
              Check your mutual matches or update your preferences in Profile.
            </Text>
            <View style={styles.emptyActions}>
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => loadFeed(true)}
              >
                <Text style={styles.secondaryBtnText}>Refresh</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => navigation.navigate("Matches")}
              >
                <Text style={styles.primaryBtnText}>View Matches</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {!loading && currentCard && (
          <View style={styles.deckCard}>
            <View style={styles.photoBox}>
              {primaryPhoto ? (
                <Image
                  source={{ uri: primaryPhoto }}
                  style={styles.photo}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.avatarFallback}>
                  <Text style={styles.avatarFallbackText}>
                    {(currentCard.profile.display_name || "?")[0].toUpperCase()}
                  </Text>
                </View>
              )}

              <View style={styles.photoOverlay}>
                <View style={styles.nameRow}>
                  <Text style={styles.cardName}>
                    {currentCard.profile.display_name}
                    {currentCard.profile.age ? `, ${currentCard.profile.age}` : ""}
                  </Text>
                  {currentCard.profile.is_adult_verified && (
                    <View style={styles.verifiedBadge}>
                      <Text style={styles.verifiedBadgeText}>18+ ✓</Text>
                    </View>
                  )}
                </View>
                {currentCard.profile.city ? (
                  <Text style={styles.cityText}>📍 {currentCard.profile.city}</Text>
                ) : null}
              </View>
            </View>

            <View style={styles.cardBody}>
              <Text style={styles.bioText}>
                {currentCard.profile.bio || "Ready to connect on HeartLoop."}
              </Text>

              {currentCard.shared_interest_count > 0 && (
                <View style={styles.sharedBanner}>
                  <Text style={styles.sharedBannerText}>
                    ✦ {currentCard.shared_interest_count} shared interest
                    {currentCard.shared_interest_count > 1 ? "s" : ""}
                  </Text>
                </View>
              )}

              <View style={styles.chipsWrap}>
                {currentCard.profile.interests.map((interest) => {
                  const isShared = sharedSlugs.has(interest.slug);
                  return (
                    <View
                      key={interest.slug}
                      style={[
                        styles.chip,
                        isShared ? styles.chipShared : styles.chipDefault,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          isShared && styles.chipTextShared,
                        ]}
                      >
                        {isShared ? `✦ ${interest.name}` : interest.name}
                      </Text>
                    </View>
                  );
                })}
              </View>

              <View style={styles.actionsRow}>
                <TouchableOpacity
                  style={styles.passBtn}
                  onPress={() => handleSwipe("pass")}
                  disabled={swiping}
                  accessibilityLabel="Pass"
                >
                  <Text style={styles.passBtnIcon}>✕</Text>
                  <Text style={styles.passBtnLabel}>Pass</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.likeBtn}
                  onPress={() => handleSwipe("like")}
                  disabled={swiping}
                  accessibilityLabel="Like"
                >
                  <Text style={styles.likeBtnIcon}>♥</Text>
                  <Text style={styles.likeBtnLabel}>Like</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Mutual Match Celebration Modal */}
      <Modal
        visible={Boolean(matchPopup)}
        transparent
        animationType="fade"
        onRequestClose={() => setMatchPopup(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.matchIconCircle}>
              <Text style={styles.matchIconText}>♥</Text>
            </View>
            <Text style={styles.modalTitle}>It&apos;s a Match!</Text>
            <Text style={styles.modalBody}>
              You and{" "}
              <Text style={styles.modalHighlight}>
                {matchPopup?.partner.display_name}
              </Text>{" "}
              liked each other. Start a conversation or jump into a call!
            </Text>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.secondaryBtn, styles.flexBtn]}
                onPress={() => setMatchPopup(null)}
              >
                <Text style={styles.secondaryBtnText}>Keep Swiping</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, styles.flexBtn]}
                onPress={() => {
                  const matched = matchPopup;
                  setMatchPopup(null);
                  if (matched) {
                    navigation.navigate("Chat", {
                      matchId: matched.id,
                      peerName: matched.partner.display_name,
                      peerUserId: matched.partner.user_id,
                    });
                  }
                }}
              >
                <Text style={styles.primaryBtnText}>Send Message</Text>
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
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: {
    fontSize: 26,
    fontWeight: "800",
    color: colors.text,
  },
  subtitle: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  countPill: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
  },
  countPillText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "700",
  },
  centerCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.xl,
    alignItems: "center",
    gap: spacing.md,
  },
  errorCard: {
    backgroundColor: "rgba(244, 63, 94, 0.12)",
    borderColor: "rgba(244, 63, 94, 0.35)",
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  errorText: {
    color: "#fecdd3",
    fontSize: 14,
    textAlign: "center",
  },
  errorActions: {
    flexDirection: "row",
    justifyContent: "center",
    gap: spacing.sm,
  },
  emptyIcon: {
    fontSize: 36,
    color: colors.primary,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
  },
  mutedText: {
    color: colors.textMuted,
    fontSize: 13,
    textAlign: "center",
  },
  emptyActions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  deckCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.xl,
    overflow: "hidden",
  },
  photoBox: {
    height: 320,
    backgroundColor: colors.surfaceAlt,
    position: "relative",
    justifyContent: "center",
    alignItems: "center",
  },
  photo: {
    width: "100%",
    height: "100%",
  },
  avatarFallback: {
    width: 112,
    height: 112,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarFallbackText: {
    fontSize: 44,
    fontWeight: "800",
    color: colors.text,
  },
  photoOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    padding: spacing.lg,
    backgroundColor: "rgba(11, 11, 43, 0.72)",
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    flexWrap: "wrap",
  },
  cardName: {
    fontSize: 22,
    fontWeight: "800",
    color: colors.text,
  },
  verifiedBadge: {
    backgroundColor: "rgba(16, 185, 129, 0.2)",
    borderColor: "rgba(16, 185, 129, 0.45)",
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  verifiedBadgeText: {
    color: "#a7f3d0",
    fontSize: 11,
    fontWeight: "700",
  },
  cityText: {
    color: colors.textMuted,
    fontSize: 13,
    marginTop: 4,
  },
  cardBody: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  bioText: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
  },
  sharedBanner: {
    alignSelf: "flex-start",
    backgroundColor: colors.primaryMuted,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  sharedBannerText: {
    color: "#fbcfe8",
    fontSize: 12,
    fontWeight: "700",
  },
  chipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  chip: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderWidth: 1,
  },
  chipDefault: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
  },
  chipShared: {
    backgroundColor: colors.primaryMuted,
    borderColor: colors.primary,
  },
  chipText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "600",
  },
  chipTextShared: {
    color: colors.text,
  },
  actionsRow: {
    flexDirection: "row",
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  passBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: "rgba(244, 63, 94, 0.14)",
    borderColor: "rgba(244, 63, 94, 0.4)",
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: 14,
  },
  passBtnIcon: {
    color: colors.danger,
    fontSize: 18,
    fontWeight: "800",
  },
  passBtnLabel: {
    color: "#fecdd3",
    fontSize: 15,
    fontWeight: "700",
  },
  likeBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: 14,
  },
  likeBtnIcon: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
  },
  likeBtnLabel: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  secondaryBtn: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "600",
  },
  flexBtn: {
    flex: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(7, 7, 32, 0.85)",
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
  },
  modalCard: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: colors.surface,
    borderColor: colors.primary,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.xl,
    alignItems: "center",
    gap: spacing.md,
  },
  matchIconCircle: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  matchIconText: {
    color: colors.text,
    fontSize: 30,
  },
  modalTitle: {
    fontSize: 24,
    fontWeight: "800",
    color: colors.text,
  },
  modalBody: {
    fontSize: 14,
    color: colors.textMuted,
    textAlign: "center",
    lineHeight: 20,
  },
  modalHighlight: {
    color: colors.primary,
    fontWeight: "700",
  },
  modalActions: {
    flexDirection: "row",
    gap: spacing.sm,
    width: "100%",
    marginTop: spacing.sm,
  },
});

export default DiscoverScreen;
