import { useEffect, useState, useSyncExternalStore } from "react";
import { createParticipantSession } from "./participant-session";

export function useParticipantSession() {
  const [session] = useState(createParticipantSession);
  const state = useSyncExternalStore(session.subscribe, session.getState);
  useEffect(() => {
    void session.refresh();
    const refresh = () => { if (document.visibilityState === "visible") void session.refresh(); };
    const onPageHide = () => session.suspend();
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);
    const interval = window.setInterval(() => { if (document.visibilityState === "visible") void session.refresh(false); }, 60000);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.clearInterval(interval);
      session.stop();
    };
  }, [session]);
  return { state, logout: session.logout };
}
