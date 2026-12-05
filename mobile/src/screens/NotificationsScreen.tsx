import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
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
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  NotificationItem,
} from "../lib/api";
import {
  MainTabParamList,
  RootStackParamList,
} from "../navigation/types";
import { colors } from "../theme/colors";
import { radius, spacing } from "../theme/spacing";

type NotificationsNavProp = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, "Notifications">,
  NativeStackNavigationProp<RootStackParamList>
>;

export function NotificationsScreen() {
  const navigation = useNavigation<NotificationsNavProp>();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState("");

  const loadNotifications = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError("");
    try {
      const data = await listNotifications();
      setItems(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load notifications."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const unreadCount = items.filter((n) => !n.is_read).length;

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await markAllNotificationsRead();
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not mark all as read."
      );
    } finally {
      setMarkingAll(false);
    }
  };

  const handleTapNotification = async (item: NotificationItem) => {
    if (!item.is_read) {
      setItems((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      try {
        await markNotificationRead(item.id);
      } catch {
        // Keep optimistic UI update
      }
    }

    const callId = item.payload?.call_id;
    const roomId = item.payload?.room_id || item.payload?.group_call_id;

    if (typeof callId === "string" && callId.length > 0) {
      navigation.navigate("Call", { callId });
    } else if (typeof roomId === "string" && roomId.length > 0) {
      navigation.navigate("GroupCallRoom", { roomId });
    }
  };

  const renderItem = ({ item }: { item: NotificationItem }) => {
    const callId = item.payload?.call_id;
    const roomId = item.payload?.room_id || item.payload?.group_call_id;

    return (
      <TouchableOpacity
        style={[styles.card, !item.is_read && styles.cardUnread]}
        onPress={() => handleTapNotification(item)}
        activeOpacity={0.8}
      >
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>{item.title}</Text>
          {!item.is_read && (
            <View style={styles.newBadge}>
              <Text style={styles.newBadgeText}>NEW</Text>
            </View>
          )}
        </View>
        <Text style={styles.cardBody}>{item.body}</Text>

        {typeof callId === "string" && callId.length > 0 && (
          <View style={styles.ctaPill}>
            <Text style={styles.ctaPillText}>Open Incoming Call →</Text>
          </View>
        )}
        {typeof roomId === "string" && roomId.length > 0 && (
          <View style={styles.ctaPill}>
            <Text style={styles.ctaPillText}>Open Group Connect Room →</Text>
          </View>
        )}

        <Text style={styles.timestamp}>
          {new Date(item.created_at).toLocaleString()}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>Notifications</Text>
          {unreadCount > 0 && (
            <View style={styles.unreadBadge}>
              <Text style={styles.unreadBadgeText}>{unreadCount}</Text>
            </View>
          )}
        </View>

        <TouchableOpacity
          style={[
            styles.markAllBtn,
            (unreadCount === 0 || markingAll) && styles.markAllBtnDisabled,
          ]}
          disabled={unreadCount === 0 || markingAll}
          onPress={handleMarkAllRead}
        >
          <Text style={styles.markAllBtnText}>
            {markingAll ? "Marking..." : "✓ Mark all read"}
          </Text>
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
            onPress={() => loadNotifications()}
          >
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadNotifications(true)}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>No notifications yet.</Text>
            </View>
          }
        />
      )}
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
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  title: {
    fontSize: 24,
    fontWeight: "800",
    color: colors.text,
  },
  unreadBadge: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    minWidth: 24,
    height: 24,
    paddingHorizontal: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  unreadBadgeText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "800",
  },
  markAllBtn: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  markAllBtnDisabled: {
    opacity: 0.45,
  },
  markAllBtnText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "600",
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
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.xs + 2,
    opacity: 0.78,
  },
  cardUnread: {
    opacity: 1,
    borderColor: "rgba(236, 72, 153, 0.55)",
    backgroundColor: colors.surfaceAlt,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
  },
  cardTitle: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
  },
  newBadge: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  newBadgeText: {
    color: colors.text,
    fontSize: 10,
    fontWeight: "800",
  },
  cardBody: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
  },
  ctaPill: {
    alignSelf: "flex-start",
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    marginTop: spacing.xs,
  },
  ctaPillText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: "700",
  },
  timestamp: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 4,
  },
  emptyCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.xl,
    alignItems: "center",
    marginTop: spacing.lg,
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: 14,
  },
});

export default NotificationsScreen;
