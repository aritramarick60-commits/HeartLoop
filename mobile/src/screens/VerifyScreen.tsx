import React, { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAuth } from "../context/AuthContext";
import { submitAgeVerification } from "../lib/api";
import { colors } from "../theme/colors";
import { radius, spacing } from "../theme/spacing";

const METHODS = [
  { value: "govt_id_ocr", label: "Govt ID + Liveness" },
  { value: "digilocker", label: "DigiLocker" },
  { value: "sandbox_mock", label: "Sandbox" },
] as const;

const DOC_TYPES = [
  { value: "aadhaar", label: "Aadhaar" },
  { value: "pan", label: "PAN" },
  { value: "passport", label: "Passport" },
  { value: "driving_license", label: "License" },
] as const;

export function VerifyScreen() {
  const { user, refreshUser, logout } = useAuth();
  const [method, setMethod] = useState<string>("govt_id_ocr");
  const [documentType, setDocumentType] = useState<string>("aadhaar");
  const [documentLast4, setDocumentLast4] = useState("");
  const [submittedDob, setSubmittedDob] = useState("");
  const [livenessPassed, setLivenessPassed] = useState(true);
  const [consent, setConsent] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    setError("");
    setMessage("");
    if (documentLast4.trim().length !== 4) {
      setError("Enter the last 4 characters of your government ID.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(submittedDob.trim())) {
      setError("Enter DOB on document in YYYY-MM-DD format.");
      return;
    }
    if (!consent) {
      setError("Consent is required to run one-time 18+ verification.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitAgeVerification({
        method,
        document_type: documentType,
        document_last4: documentLast4.trim(),
        submitted_dob: submittedDob.trim(),
        liveness_passed: livenessPassed,
        liveness_confidence: livenessPassed ? 0.95 : 0.4,
        consent_to_verify: consent,
      });
      await refreshUser();
      if (res.is_adult_verified) {
        setMessage("18+ verification approved! Unlocking HeartLoop...");
      } else {
        setError(
          res.attempt?.rejection_reason ||
            `Verification status: ${res.age_verification_status}`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.card}>
        <Text style={styles.title}>18+ Age Verification</Text>
        <Text style={styles.statusText}>
          Current status:{" "}
          <Text style={styles.statusValue}>
            {user?.age_verification_status || "unverified"}
          </Text>
        </Text>
        <Text style={styles.subtitle}>
          HeartLoop verifies government ID consistency and selfie liveness. Only
          a salted hash of the last 4 characters is stored.
        </Text>

        <Text style={styles.label}>Verification Method</Text>
        <View style={styles.chipRow}>
          {METHODS.map((item) => {
            const active = method === item.value;
            return (
              <Pressable
                key={item.value}
                onPress={() => setMethod(item.value)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>Document Type</Text>
        <View style={styles.chipRow}>
          {DOC_TYPES.map((item) => {
            const active = documentType === item.value;
            return (
              <Pressable
                key={item.value}
                onPress={() => setDocumentType(item.value)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>ID Last 4 Characters</Text>
          <TextInput
            style={styles.input}
            value={documentLast4}
            onChangeText={setDocumentLast4}
            placeholder="4821"
            placeholderTextColor={colors.textMuted}
            maxLength={4}
            autoCapitalize="characters"
            editable={!submitting}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>DOB on Document (YYYY-MM-DD)</Text>
          <TextInput
            style={styles.input}
            value={submittedDob}
            onChangeText={setSubmittedDob}
            placeholder="1998-06-15"
            placeholderTextColor={colors.textMuted}
            editable={!submitting}
          />
        </View>

        <Pressable
          style={styles.checkRow}
          onPress={() => setLivenessPassed((v) => !v)}
        >
          <View
            style={[styles.checkbox, livenessPassed && styles.checkboxChecked]}
          >
            {livenessPassed ? <Text style={styles.checkmark}>✓</Text> : null}
          </View>
          <Text style={styles.checkLabel}>
            Selfie liveness check captured (sandbox verification)
          </Text>
        </Pressable>

        <Pressable
          style={styles.checkRow}
          onPress={() => setConsent((v) => !v)}
        >
          <View style={[styles.checkbox, consent && styles.checkboxChecked]}>
            {consent ? <Text style={styles.checkmark}>✓</Text> : null}
          </View>
          <Text style={styles.checkLabel}>
            I consent to one-time age verification under the DPDP Act
          </Text>
        </Pressable>

        {message ? (
          <View style={styles.successBox}>
            <Text style={styles.successText}>{message}</Text>
          </View>
        ) : null}

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <Pressable
          style={({ pressed }) => [
            styles.button,
            (submitting || pressed) && styles.buttonPressed,
          ]}
          onPress={handleSubmit}
          disabled={submitting}
        >
          {submitting ? (
            <ActivityIndicator color={colors.text} />
          ) : (
            <Text style={styles.buttonText}>Verify My 18+ Status</Text>
          )}
        </Pressable>

        <Pressable style={styles.logoutBtn} onPress={logout}>
          <Text style={styles.logoutText}>Sign out</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

export default VerifyScreen;

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  container: {
    padding: spacing.xl,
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
    fontSize: 22,
    fontWeight: "700",
  },
  statusText: {
    color: colors.textMuted,
    fontSize: 13,
    marginTop: spacing.xs,
  },
  statusValue: {
    color: colors.primary,
    fontWeight: "700",
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: spacing.md,
    marginBottom: spacing.lg,
  },
  label: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "600",
    marginBottom: spacing.xs,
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
  field: {
    marginBottom: spacing.lg,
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
  checkRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  checkboxChecked: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  checkmark: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "700",
  },
  checkLabel: {
    flex: 1,
    color: colors.text,
    fontSize: 13,
    lineHeight: 18,
  },
  successBox: {
    backgroundColor: "rgba(16, 185, 129, 0.16)",
    borderColor: colors.success,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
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
    marginBottom: spacing.md,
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
    marginTop: spacing.xs,
  },
  buttonPressed: {
    opacity: 0.8,
  },
  buttonText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
  },
  logoutBtn: {
    alignSelf: "center",
    marginTop: spacing.lg,
    padding: spacing.sm,
  },
  logoutText: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "600",
  },
});

