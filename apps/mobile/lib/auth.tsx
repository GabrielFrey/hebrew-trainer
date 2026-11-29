import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { I18nManager, View } from "react-native";
import { api, clearToken, demoLogin, hydrateToken, peekSession, replayOffline, updateUiLanguage, type User } from "./api";
import { deviceUiLang } from "./device-lang";
import { type UiLang } from "./i18n";
import { uiDirection } from "./ui-language";

type AuthCtx = {
  user: User | null;
  ready: boolean;
  lang: UiLang;
  refresh: () => Promise<void>;
  enter: (body: { ui_language: string; display_name: string; motivation: string; course_id?: string; daily_goal_lessons?: number }) => Promise<User>;
  setLanguage: (lang: string) => Promise<User>;
  signOut: () => void;
};

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    const token = await hydrateToken();
    if (!token) {
      setUser(null);
      return;
    }
    try {
      const me = await api<User>("/auth/me");
      setUser(me);
      await replayOffline();
    } catch {
      const local = peekSession()?.user;
      if (local) setUser(local);
      else {
        clearToken();
        setUser(null);
      }
    }
  }, []);

  useEffect(() => {
    refresh().finally(() => setReady(true));
  }, [refresh]);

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
