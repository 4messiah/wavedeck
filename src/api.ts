// The only place the interface talks to the Rust side. Outside the app (a plain
// browser tab during development) it answers from made-up preview data instead.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Session, StreamInfo, Waveform } from "./types";

export const inApp = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (inApp) return invoke<T>(cmd, args);
  const { fixture } = await import("./fixtures");
  return fixture(cmd, args) as Promise<T>;
}

export const api = {
  session: () => call<Session>("session_status"),
  openLogin: () => call<void>("open_login"),
  signOut: () => call<void>("sign_out"),
  /** Read-only GET on SoundCloud's api-v2: a path like "/me" or a next_href. */
  get: <T>(path: string, query: Record<string, string | number> = {}) =>
    call<T>("api_get", { path, query: Object.entries(query).map(([k, v]) => [k, String(v)]) }),
  resolveStream: (trackId: number) => call<StreamInfo>("resolve_stream", { trackId }),
  waveform: (url: string) => call<Waveform>("waveform", { url }),
  logs: () => call<string[]>("diagnostics"),
  note: (line: string) => {
    call<void>("note", { line }).catch(() => {});
  },
  probe: (userId: number, trackId: number | null) => call<void>("probe", { userId, trackId }),
};

export async function on(event: string, fn: () => void): Promise<() => void> {
  if (!inApp) return () => {};
  return listen(event, fn);
}
