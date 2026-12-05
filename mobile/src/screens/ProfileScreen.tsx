import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAuth } from "../context/AuthContext";
import {
  getMyProfile,
  InterestItem,
  listInterests,
  updateMyProfile,
} from "../lib/api";
import { colors } from "../theme/colors";
import { radius, spacing } from "../theme/spacing";

const GENDERS = [
  { value: "woman", label: "Woman" },
  { value: "man", label: "Man" },
  { value: "non_binary", label: "Non-binary" },
  { value: "other", label: "Other" },
] as const;

export function ProfileScreen() {
  const { user, logout } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [interests, setInterests] = useState<InterestItem[]>([]);
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [gender, setGender] = useState("woman");
  const [interestedIn, setInterestedIn] = useState<string[]>(["everyone"]);
  const [city, setCity] = useState("");
  const [minAge, setMinAge] = useState("20");
  const [maxAge, setMaxAge] = useState("38");
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([]);
  const [showOnline, setShowOnline] = useState(true);
  const [isDiscoverable, setIsDiscoverable] = useState(true);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const allInterests = await listInterests();
        if (mounted) setInterests(allInterests);
        try {
          const prof = await getMyProfile();
          if (!mounted) return;
          setDisplayName(prof.display_name || "");
          setBio(prof.bio || "");
          setGender(prof.gender || "woman");
          setInterestedIn(
            prof.interested_in?.length ? prof.interested_in : ["everyone"]
          );
          setCity(prof.city || "");
          setMinAge(String(prof.min_age_pref ?? 20));
          setMaxAge(String(prof.max_age_pref ?? 38));
          setSelectedSlugs((prof.interests || []).map((i) => i.slug));
          setShowOnline(prof.show_online_status);
          setIsDiscoverable(prof.is_discoverable);
        } catch {
          // Profile may not exist yet for newly verified users
        }
      } catch (err) {
        if (mounted) {
          setErrorMsg(
            err instanceof Error ? err.message : "Could not load profile"
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }
    load();
    return () => {
      mounted = false;
    };
  }, []);

  const toggleSlug = (slug: string) => {
    setSelectedSlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
    );
  };

  const handleSave = async () => {
    setStatusMsg("");
    setErrorMsg("");
    if (!displayName.trim()) {
      setErrorMsg("Display name is required.");
      return;
    }

    setSaving(true);
    try {
      await updateMyProfile({
        display_name: displayName.trim(),
        bio: bio.trim(),
        gender,
        interested_in: interestedIn,
        city: city.trim(),
        min_age_pref: Math.max(18, Number(minAge) || 18),
        max_age_pref: Math.min(99, Number(maxAge) || 40),
        interest_slugs: selectedSlugs,
        show_online_status: showOnline,
        is_discoverable: isDiscoverable,
      });
      setStatusMsg("Profile saved! Ready for discovery.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not save profile"
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.headerCard}>
        <Text style={styles.email}>{user?.email}</Text>
        <View style={styles.verifiedBadge}>
          <Text style={styles.verifiedText}>
            {user?.is_adult_verified ? "18+ Verified" : "Pending Verification"}
          </Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Profile & Preferences</Text>
        <Text style={styles.subtitle}>
          Interests power discovery recommendations; privacy controls apply
          immediately.
        </Text>

        <View style={styles.field}>
          <Text style={styles.label}>Display Name</Text>
          <TextInput
            style={styles.input}
            value={displayName}
            onChangeText={setDisplayName}
            placeholder="Your name"
            placeholderTextColor={colors.textMuted}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>City</Text>
          <TextInput
            style={styles.input}
            value={city}
            onChangeText={setCity}
            placeholder="Bengaluru"
            placeholderTextColor={colors.textMuted}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Bio</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            value={bio}
            onChangeText={setBio}
            placeholder="Tell verified matches what sparks a great conversation..."
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={500}
          />
        </View>

        <Text style={styles.label}>Gender</Text>
        <View style={styles.chipRow}>
          {GENDERS.map((g) => {
            const active = gender === g.value;
            return (
              <Pressable
                key={g.value}
                onPress={() => setGender(g.value)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {g.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.row}>
          <View style={[styles.field, styles.half]}>
            <Text style={styles.label}>Min Age (18+)</Text>
            <TextInput
              style={styles.input}
              value={minAge}
              onChangeText={setMinAge}
              keyboardType="number-pad"
            />
          </View>
          <View style={[styles.field, styles.half]}>
            <Text style={styles.label}>Max Age</Text>
            <TextInput
              style={styles.input}
              value={maxAge}
              onChangeText={setMaxAge}
              keyboardType="number-pad"
            />
          </View>
        </View>

        <Text style={styles.label}>Interests</Text>
        <View style={styles.chipRow}>
          {interests.map((item) => {
            const active = selectedSlugs.includes(item.slug);
            return (
              <Pressable
                key={item.slug}
                onPress={() => toggleSlug(item.slug)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {item.name}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Show my online status</Text>
          <Switch
            value={showOnline}
            onValueChange={setShowOnline}
            trackColor={{ false: colors.surfaceAlt, true: colors.primary }}
            thumbColor={colors.text}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Show me in Discovery</Text>
          <Switch
            value={isDiscoverable}
            onValueChange={setIsDiscoverable}
            trackColor={{ false: colors.surfaceAlt, true: colors.primary }}
            thumbColor={colors.text}
          />
        </View>

        {statusMsg ? (
          <View style={styles.successBox}>
            <Text style={styles.successText}>{statusMsg}</Text>
          </View>
        ) : null}

        {errorMsg ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorMsg}</Text>
          </View>
        ) : null}

        <Pressable
          style={({ pressed }) => [
            styles.button,
            (saving || pressed) && styles.buttonPressed,
          ]}
          onPress={handleSave}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color={colors.text} />
          ) : (
            <Text style={styles.buttonText}>Save Profile</Text>
          )}
        </Pressable>

        <Pressable style={styles.logoutButton} onPress={logout}>
          <Text style={styles.logoutText}>Log Out</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

export default ProfileScreen;

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  loader: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  container: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  headerCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  email: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "600",
    flex: 1,
  },
  verifiedBadge: {
    backgroundColor: colors.primaryMuted,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  verifiedText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: "700",
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.xl,
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "700",
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
  },
  field: {
    marginBottom: spacing.lg,
  },
  label: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "600",
    marginBottom: spacing.xs,
  },
  input: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    color: colors.text,
    fontSize: 15,
  },
  textArea: {
    minHeight: 84,
    textAlignVertical: "top",
  },
  row: {
    flexDirection: "row",
    gap: spacing.md,
  },
  half: {
    flex: 1,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  chip: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "600",
  },
  chipTextActive: {
    color: colors.text,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.sm,
    marginBottom: spacing.sm,
  },
  switchLabel: {
    color: colors.text,
    fontSize: 14,
  },
  successBox: {
    backgroundColor: "rgba(16, 185, 129, 0.16)",
    borderColor: colors.success,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    marginVertical: spacing.sm,
  },
  successText: {
    color: "#a7f3d0",
    fontSize: 13,
  },
  errorBox: {
    backgroundColor: "rgba(244, 63, 94, 0.16)",
    borderColor: colors.danger,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    marginVertical: spacing.sm,
  },
  errorText: {
    color: "#fecdd3",
    fontSize: 13,
  },
  button: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: spacing.md,
  },
  buttonPressed: {
    opacity: 0.8,
  },
  buttonText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
  },
  logoutButton: {
    borderColor: colors.danger,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: spacing.md,
  },
  logoutText: {
    color: colors.danger,
    fontSize: 14,
    fontWeight: "700",
  },
});

