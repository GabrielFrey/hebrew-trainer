import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";
import { BitiMascot } from "@/components/BitiMascot";
import { PushCard } from "@/components/PushCard";
import { ScreenTitle } from "@/components/ScreenTitle";
import { SignUpPanel } from "@/components/SignUpPanel";
import { TermsLine } from "@/components/TermsLine";
import { Card, Chip, PrimaryButton } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { t, type UiLang } from "@/lib/i18n";
import { nameBlocked } from "@/lib/name-filter";
import { isOutfitId } from "@/lib/outfits";
import { deleteAccount, deleteCloudCopy, isHandleFree, loadAccount, resumeCloud, saveProfile, type AccountState } from "@/lib/social";
import { AVATARS, handleProblem, NAME_MAX, type AvatarId, type SocialProfile } from "@/lib/social-api";
import { usePalette } from "@/lib/theme";
import { UI_LANGUAGE_OPTIONS } from "@/lib/ui-language";
import { COURSE_FOR_LANG } from "@/lib/device-lang";
import { goTab } from "@/lib/tab-switch";
import { useSideInsets } from "@/lib/from-left";

/** Explanation languages a course exists for. Hebrew speakers are not the audience. */
const COURSES = UI_LANGUAGE_OPTIONS.filter((o) => o.code !== "he").map((o) => ({ id: COURSE_FOR_LANG[o.code], label: o.label }));

type Note = { key: string; vars?: Record<string, string>; bad?: boolean } | null;

export default function Account() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  const topInset = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0, Platform.OS === "ios" ? 54 : 0);
  const bottomInset = Math.max(insets.bottom, initialWindowMetrics?.insets.bottom ?? 0);
  const { lang, user, refresh, signOut } = useAuth();
  const [state, setState] = useState<AccountState | null>(null);
  const [note, setNote] = useState<Note>(null);

  const load = useCallback(async () => {
    setState(null);
    setState(await loadAccount());
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function askDelete() {
    Alert.alert(t(lang, "social.delete.title"), t(lang, "social.delete.body"), [
      { text: t(lang, "social.delete.cancel"), style: "cancel" },
      {
        text: t(lang, "social.delete.confirm"),
        style: "destructive",
        onPress: () => {
          void (async () => {
            const result = await deleteAccount();
            if (result !== "deleted") {
              setNote({ key: result === "apple_cancelled" ? "social.delete.appleNeeded" : "social.delete.failed", bad: true });
              return;
            }
            // Local progress goes too: the account it belonged to no longer exists.
            signOut();
            router.replace("/");
          })();
        },
      },
    ]);
  }

  function askDeleteCloud() {
    Alert.alert(t(lang, "social.cloudDelete.title"), t(lang, "social.cloudDelete.body"), [
      { text: t(lang, "social.delete.cancel"), style: "cancel" },
      {
        text: t(lang, "social.cloudDelete.confirm"),
        style: "destructive",
        onPress: () => {
          void (async () => {
            if (!(await deleteCloudCopy())) return setNote({ key: "social.cloudDelete.failed", bad: true });
            setNote({ key: "social.cloudDelete.done" });
            void load();
          })();
        },
      },
    ]);
  }

  const body = { color: palette.inkSoft, fontSize: 15, lineHeight: 22 };

  return (
    <ScrollView
      testID="account"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      style={{ backgroundColor: palette.sand }}
      contentContainerStyle={{ paddingTop: topInset + 20, paddingBottom: bottomInset + 32, paddingLeft: 16 + side.left, paddingRight: 16 + side.right, gap: 16 }}
    >
      <ScreenTitle>{t(lang, "social.account.title")}</ScreenTitle>
      {note ? (
        <Text testID="account-note" accessibilityLiveRegion="polite" style={{ color: note.bad ? palette.pomegranate : palette.olive, fontSize: 15, lineHeight: 22 }}>
          {t(lang, note.key, note.vars)}
        </Text>
      ) : null}
      {state === null ? (
        <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
          <ActivityIndicator color={palette.indigo} />
          <Text style={body}>{t(lang, "social.account.loading")}</Text>
        </View>
      ) : state.kind === "off" ? (
        <Card>
          <Text style={body}>{t(lang, "social.account.off")}</Text>
        </Card>
      ) : state.kind === "paused" ? (
        <Card gap={12}>
          <Text testID="account-paused" style={body}>{t(lang, "social.cloudDelete.paused")}</Text>
          <PrimaryButton
            testID="account-resume"
            label={t(lang, "social.cloudDelete.resume")}
            onPress={() => {
              setNote(null);
              void resumeCloud().then(load);
            }}
          />
        </Card>
      ) : state.kind === "offline" ? (
        <Card gap={12}>
          <Text style={body}>{t(lang, "social.account.offline")}</Text>
          <PrimaryButton testID="account-retry" label={t(lang, "social.account.retry")} onPress={() => void load()} />
        </Card>
      ) : state.kind === "guest" ? (
        <SignUpPanel
          lang={lang}
          onDone={() => {
            setNote({ key: "social.apple.linked" });
            void load();
          }}
        />
      ) : (
        <>
          <Text testID="account-signed-in" style={body}>
            {state.email ? t(lang, "social.signedIn.email", { email: state.email }) : t(lang, "social.signedIn.apple")}
          </Text>
          <ProfileForm lang={lang} initial={state.profile} fallbackCourse={user?.course_id || COURSE_FOR_LANG[lang]} onSaved={(profile) => setState({ ...state, profile })} />
          {state.profile ? (
            <>
              <PrimaryButton testID="account-league" label={t(lang, "social.leagueScreen.title")} onPress={() => goTab("/leagues")} />
              <PrimaryButton testID="account-friends" label={t(lang, "social.friends.open")} onPress={() => router.push("/friends")} />
              <PushCard lang={lang} />
            </>
          ) : null}
        </>
      )}
      {state && state.kind === "guest" ? (
        <Pressable testID="account-delete-cloud" accessibilityRole="button" onPress={askDeleteCloud} style={{ minHeight: 48, justifyContent: "center" }}>
          <Text style={{ color: palette.pomegranate, fontSize: 16, fontWeight: "600" }}>{t(lang, "social.cloudDelete.button")}</Text>
        </Pressable>
      ) : null}
      {state && state.kind === "member" ? (
        <Pressable testID="account-delete" accessibilityRole="button" onPress={askDelete} style={{ minHeight: 48, justifyContent: "center" }}>
          <Text style={{ color: palette.pomegranate, fontSize: 16, fontWeight: "600" }}>{t(lang, "social.delete.button")}</Text>
        </Pressable>
      ) : null}
      <Pressable testID="account-back" accessibilityRole="button" onPress={() => router.back()} style={{ minHeight: 48, justifyContent: "center" }}>
        <Text style={{ color: palette.indigo, fontSize: 16, fontWeight: "600" }}>{t(lang, "social.account.back")}</Text>
      </Pressable>
    </ScrollView>
  );
}

function ProfileForm({ lang, initial, fallbackCourse, onSaved }: { lang: UiLang; initial: SocialProfile | null; fallbackCourse: string; onSaved: (p: SocialProfile) => void }) {
  const palette = usePalette();
  const [handle, setHandle] = useState(initial?.handle ?? "");
  const [name, setName] = useState(initial?.display_name ?? "");
  const [avatar, setAvatar] = useState<AvatarId>((initial?.avatar as AvatarId) ?? "biti");
  // A new profile starts from the course the learner already studies on this phone.
  const [course, setCourse] = useState(initial?.course_id ?? fallbackCourse);
  const [free, setFree] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const problem = handle ? handleProblem(handle) : null;
  // A name saved before the filter existed does not stop the other fields from being saved.
  const badHandle = handle.trim() !== (initial?.handle ?? "") && nameBlocked(handle);
  const badName = name.trim() !== (initial?.display_name ?? "") && nameBlocked(name);
  const changedHandle = handle.trim().toLowerCase() !== (initial?.handle ?? "").toLowerCase();

  async function checkHandle() {
    if (!handle || problem || badHandle || !changedHandle) return setFree(null);
    setFree(await isHandleFree(handle));
  }

  async function save() {
    if (handleProblem(handle)) return setNote({ key: "social.profile.invalid", bad: true });
    if (badHandle || badName) return setNote({ key: "social.profile.offensive", bad: true });
    setBusy(true);
    setNote(null);
    const result = await saveProfile({ handle, display_name: name, avatar, ui_lang: lang, course_id: course }, Boolean(initial));
    setBusy(false);
    if ("profile" in result) {
      onSaved(result.profile);
      setFree(null);
      setNote({ key: "social.profile.saved" });
      return;
    }
    const map = { taken: "social.profile.handleTaken", reserved: "social.profile.handleReserved", offensive: "social.profile.offensive", invalid: "social.profile.invalid", anonymous: "social.profile.needAccount", failed: "social.profile.failed" } as const;
    setNote({ key: map[result.problem], bad: true });
  }

  const field = { minHeight: 48, borderWidth: 1, borderColor: palette.line, borderRadius: 12, paddingHorizontal: 12, color: palette.ink, fontSize: 16, backgroundColor: palette.paper };
  const label = { color: palette.ink, fontSize: 15, fontWeight: "600" as const };
  const hint = problem
    ? { key: problem === "short" ? "social.profile.handleShort" : problem === "long" ? "social.profile.handleLong" : "social.profile.handleChars", bad: true }
    : badHandle
      ? { key: "social.profile.offensive", bad: true }
    : free === false
      ? { key: "social.profile.handleTaken", bad: true }
      : free === true
        ? { key: "social.profile.handleFree", bad: false }
        : { key: "social.profile.handleHint", bad: false };

  return (
    <Card gap={14} testID="profile-form">
      <Text style={{ color: palette.ink, fontSize: 20, fontWeight: "700" }}>{t(lang, "social.profile.title")}</Text>
      <View style={{ gap: 6 }}>
        <Text style={label}>{t(lang, "social.profile.handle")}</Text>
        <TextInput
          testID="profile-handle"
          value={handle}
          onChangeText={(v) => {
            setHandle(v.replace(/\s/g, ""));
            setFree(null);
          }}
          onBlur={() => void checkHandle()}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={20}
          accessibilityLabel={t(lang, "social.profile.handle")}
          // Nicknames are Latin: keep them left-to-right inside a Hebrew layout.
          style={[field, { writingDirection: "ltr", textAlign: "left" }]}
        />
        <Text style={{ color: hint.bad ? palette.pomegranate : palette.inkSoft, fontSize: 13, lineHeight: 18 }}>{t(lang, hint.key)}</Text>
      </View>
      <View style={{ gap: 6 }}>
        <Text style={label}>{t(lang, "social.profile.name")}</Text>
        <TextInput
          testID="profile-name"
          value={name}
          onChangeText={setName}
          maxLength={NAME_MAX}
          placeholder={t(lang, "social.profile.namePlaceholder")}
          placeholderTextColor={palette.inkSoft}
          accessibilityLabel={t(lang, "social.profile.name")}
          style={field}
        />
        {badName ? (
          <Text testID="profile-name-bad" accessibilityLiveRegion="polite" style={{ color: palette.pomegranate, fontSize: 13, lineHeight: 18 }}>
            {t(lang, "social.profile.offensive")}
          </Text>
        ) : null}
      </View>
      <View style={{ gap: 8 }}>
        <Text style={label}>{t(lang, "social.profile.avatar")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {AVATARS.map((id, i) => (
            <Pressable
              key={id}
              testID={`avatar-${id}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: avatar === id }}
              accessibilityLabel={t(lang, "social.profile.avatarOption", { number: String(i + 1), total: String(AVATARS.length) })}
              onPress={() => setAvatar(id)}
              style={{ width: 60, height: 60, borderRadius: 30, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: avatar === id ? palette.indigo : "transparent", backgroundColor: palette.sandDeep }}
            >
              <BitiMascot size={44} lang={lang} outfit={isOutfitId(id) ? id : null} />
            </Pressable>
          ))}
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <Text style={label}>{t(lang, "social.profile.course")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {COURSES.map((c) => (
            <Chip key={c.id} testID={`course-${c.id}`} label={c.label} on={course === c.id} onPress={() => setCourse(c.id)} accessibilityRole="radio" />
          ))}
        </View>
      </View>
      {note ? <Text style={{ color: note.bad ? palette.pomegranate : palette.olive, fontSize: 15 }}>{t(lang, note.key)}</Text> : null}
      <TermsLine lang={lang} />
      <PrimaryButton testID="profile-save" label={t(lang, "social.profile.save")} disabled={busy || Boolean(problem) || !handle} onPress={() => void save()} />
    </Card>
  );
}
