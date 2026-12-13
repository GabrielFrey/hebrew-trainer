import { sameData } from "./same";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { AppState, I18nManager, View } from "react-native";
import { clearToken, demoLogin, hydrateToken, peekSession, replayOffline, updateUiLanguage, type User } from "./api";
import { deviceUiLang } from "./device-lang";
import { type UiLang } from "./i18n";
import { forgetMe } from "./me";
import { syncProgressNow } from "./progress-cloud";
import { forgetKnownHandle } from "./social";
import { saveSession } from "./session";
import { uiDirection } from "./ui-language";

type AuthCtx = {
  user: User | null;
  ready: boolean;
  lang: UiLang;
  refresh: () => Promise<void>;
  enter: (body: { ui_language: string; display_name: string; motivation: string; course_id?: string; daily_goal_lessons?: number; level?: string }) => Promise<User>;
  setLanguage: (lang: string) => Promise<User>;
  signOut: () => void;
};

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    // The stored session is the account. A failed network read must not delete it or send the
    // learner through onboarding, which would create a new empty demo session.
    await hydrateToken();
    const session = peekSession();
    if (session?.user) {
      const next = session.user;
      // Same account data: keep the object, so the kept tab screens do not all re-render.
      setUser((prev) => (sameData(prev, next) ? prev : next));
      void replayOffline();
      return;
    }
    setUser(null);
  }, []);

  useEffect(() => {
    refresh().finally(() => setReady(true));
  }, [refresh]);

  useEffect(() => {
    if (ready) void syncProgressNow();
  }, [ready]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void syncProgressNow();
        return;
      }
      if (state !== "background" && state !== "inactive") return;
      const current = peekSession();
      if (current) void saveSession(current);
      void syncProgressNow();
    });
    return () => sub.remove();
  }, []);

  const value = useMemo<AuthCtx>(
    () => ({
      user,
      ready,
      lang: user?.ui_language || deviceUiLang(),
      refresh,
      async enter(body) {
        const next = await demoLogin(body);
        setUser(next);
        return next;
      },
      async setLanguage(lang) {
        const next = await updateUiLanguage(lang);
        setUser(next);
        return next;
      },
      signOut() {
        clearToken();
        forgetKnownHandle();
        forgetMe();
        setUser(null);
      },
    }),
    [user, ready, refresh],
  );

  const lang = value.lang;
  useEffect(() => {
    const rtl = uiDirection(lang) === "rtl";
    if (I18nManager.isRTL !== rtl) I18nManager.forceRTL(rtl);
    const root = globalThis.document?.documentElement;
    if (root) {
      root.dir = rtl ? "rtl" : "ltr";
      root.lang = lang;
    }
  }, [lang]);

  return (
    <Ctx.Provider value={value}>
      <View style={{ flex: 1, direction: uiDirection(lang) }}>{children}</View>
    </Ctx.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("AuthProvider missing");
  return ctx;
}
