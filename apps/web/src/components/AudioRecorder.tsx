"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

const MAX_SECONDS = 30;
const SILENCE_LEVEL = 0.03;

type Phase = "idle" | "requesting" | "recording";
type Permission = "unknown" | "prompt" | "granted" | "denied" | "insecure" | "unsupported";
type Problem = "denied" | "noDevice" | "busy" | "insecure" | "unsupported" | "generic" | null;

function pickMime(): string {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  if (typeof MediaRecorder === "undefined") return "";
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
}

function fmt(s: number) {
  const v = Math.max(0, Math.floor(s));
  return `00:${String(v).padStart(2, "0")}`;
}

export function AudioRecorder({
  onRecorded,
  onActiveChange,
}: {
  onRecorded: (blob: Blob, seconds: number, info: { silent: boolean }) => void;
  onActiveChange?: (active: boolean) => void;
}) {
  const t = useTranslations("composer");
  const [phase, setPhase] = useState<Phase>("idle");
  const [permission, setPermission] = useState<Permission>("unknown");
  const [problem, setProblem] = useState<Problem>(null);
  const [device, setDevice] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [hearing, setHearing] = useState(false);

  const recRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedRef = useRef(0);
  const peakRef = useRef(0);
  const historyRef = useRef<number[]>([]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ringRef = useRef<HTMLSpanElement>(null);

  // Microphone permission state, kept live when the browser supports it.
  useEffect(() => {
    if (!window.isSecureContext) return setPermission("insecure");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      return setPermission("unsupported");
    }
    let status: PermissionStatus | null = null;
    const sync = () => status && setPermission(status.state as Permission);
    navigator.permissions
      ?.query({ name: "microphone" as PermissionName })
      .then((s) => {
        status = s;
        sync();
        s.addEventListener("change", sync);
      })
      .catch(() => setPermission("unknown"));
    return () => status?.removeEventListener("change", sync);
  }, []);

  useEffect(() => () => teardown(), []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    onActiveChange?.(phase !== "idle");
  }, [phase, onActiveChange]);

  function teardown() {
    if (timerRef.current) clearInterval(timerRef.current);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    timerRef.current = null;
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
  }

  function draw(level: number) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== w * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const g = canvas.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);

    const bar = 3;
    const gap = 2;
    const n = Math.floor(w / (bar + gap));
    const hist = historyRef.current;
    hist.push(level);
    if (hist.length > n) hist.splice(0, hist.length - n);

    for (let i = 0; i < hist.length; i++) {
      const v = hist[hist.length - 1 - i]!;
      const bh = Math.max(2, v * (h - 4));
      const x = w - (i + 1) * (bar + gap);
      g.fillStyle = i < 3 ? "#ffd27a" : v > SILENCE_LEVEL ? "#ffb020" : "#3a3a44";
      g.globalAlpha = Math.max(0.25, 1 - i / n);
      g.beginPath();
      g.roundRect(x, (h - bh) / 2, bar, bh, 1.5);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  function startMeter(stream: MediaStream) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    ctxRef.current = ctx;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Uint8Array(analyser.fftSize);
    let last = 0;
    let lastHeard = 0;

    const loop = (now: number) => {
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const x = (buf[i]! - 128) / 128;
        sum += x * x;
      }
      const level = Math.min(1, Math.sqrt(sum / buf.length) * 4);
      peakRef.current = Math.max(peakRef.current, level);
      if (ringRef.current) {
        ringRef.current.style.transform = `scale(${1 + level * 0.4})`;
        ringRef.current.style.opacity = String(0.25 + level * 0.75);
      }
      if (level > SILENCE_LEVEL) lastHeard = now;
      if (now - last > 50) {
        last = now;
        draw(level);
        setHearing(now - lastHeard < 600);
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  }

  async function start() {
    setProblem(null);
    if (!window.isSecureContext) return setProblem("insecure");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return setProblem("unsupported");

    setPhase("requesting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (e) {
      const name = (e as DOMException)?.name;
      setProblem(
        name === "NotAllowedError" || name === "SecurityError"
          ? "denied"
          : name === "NotFoundError" || name === "OverconstrainedError"
            ? "noDevice"
            : name === "NotReadableError"
              ? "busy"
              : "generic",
      );
      if (name === "NotAllowedError") setPermission("denied");
      setPhase("idle");
      return;
    }

    setPermission("granted");
    streamRef.current = stream;
    setDevice(stream.getAudioTracks()[0]?.label ?? "");
    peakRef.current = 0;
    historyRef.current = [];

    const mime = pickMime();
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 64_000 } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      const seconds = Math.min((Date.now() - startedRef.current) / 1000, MAX_SECONDS);
      const silent = peakRef.current < SILENCE_LEVEL;
      teardown();
      onRecorded(new Blob(chunks, { type: rec.mimeType || mime || "audio/webm" }), seconds, { silent });
    };
    recRef.current = rec;
    startedRef.current = Date.now();
    rec.start(250);
    startMeter(stream);
    setElapsed(0);
    setPhase("recording");
    timerRef.current = setInterval(() => {
      const s = (Date.now() - startedRef.current) / 1000;
      setElapsed(s);
      if (s >= MAX_SECONDS) stop();
    }, 100);
  }

  function stop() {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    const rec = recRef.current;
    recRef.current = null;
    setPhase("idle");
    if (rec && rec.state !== "inactive") rec.stop();
    else teardown();
  }

  const remaining = MAX_SECONDS - elapsed;

  if (phase === "recording") {
    return (
      <div className="w-full rounded-xl border border-bad/50 bg-bad/5 p-4" role="status" aria-live="polite">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-[0.25em] text-bad">
            <span className="live-dot inline-block h-2.5 w-2.5 rounded-full bg-bad" />
            {t("audioRecording")}
          </span>
          <span className={`flex items-center gap-1.5 font-mono text-[11px] ${hearing ? "text-ok" : "text-dim"}`}>
            <MicIcon className="h-3.5 w-3.5" />
            {hearing ? t("audioHearing") : t("audioMicOn")}
          </span>
        </div>

        <canvas ref={canvasRef} className="h-16 w-full" aria-hidden="true" />

        <div className="mt-3 flex items-center gap-4">
          <button
            type="button"
            onClick={stop}
            className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-bad text-ink transition hover:brightness-110"
            aria-label={t("audioStop")}
          >
            <span ref={ringRef} className="pointer-events-none absolute inset-0 rounded-full bg-bad/40 transition-transform duration-75" />
            <span className="relative h-4.5 w-4.5 rounded-[3px] bg-ink" />
          </button>
          <div className="flex-1">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
              <div
                className={`h-full transition-[width] duration-100 ${remaining <= 5 ? "bg-bad" : "bg-molten"}`}
                style={{ width: `${(elapsed / MAX_SECONDS) * 100}%` }}
              />
            </div>
            <div className="mt-1.5 flex justify-between font-mono text-xs tabular">
              <span className="text-bone">{fmt(elapsed)}</span>
              <span className={remaining <= 5 ? "text-bad" : "text-dim"}>
                {remaining <= 5 ? t("audioEnding", { seconds: Math.ceil(remaining) }) : fmt(MAX_SECONDS)}
              </span>
            </div>
          </div>
        </div>
        {device && <p className="mt-2 truncate font-mono text-[10px] text-dim">🎙 {device}</p>}
      </div>
    );
  }

  const requesting = phase === "requesting";
  const blocked = permission === "denied" || permission === "insecure" || permission === "unsupported";

  return (
    <div className="flex flex-col items-center gap-3">
      <button
        type="button"
        onClick={start}
        disabled={requesting || permission === "insecure" || permission === "unsupported"}
        className="group flex items-center gap-3 rounded-full bg-bone py-2.5 pr-6 pl-2.5 text-sm font-bold text-ink transition hover:bg-molten disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-bad text-ink">
          <MicIcon className={`h-4.5 w-4.5 ${requesting ? "animate-pulse" : ""}`} />
        </span>
        {requesting ? t("audioRequesting") : t("audioRecord")}
      </button>

      <MicStatus permission={requesting ? "prompt-active" : permission} />

      {problem && (
        <p className="max-w-sm rounded-lg bg-bad/10 px-3 py-2 text-center text-xs text-bad">
          {t(`audioProblem.${problem}`)}
        </p>
      )}
      {blocked && !problem && permission === "denied" && (
        <p className="max-w-sm text-center text-xs text-dim">{t("audioUnblockHint")}</p>
      )}
    </div>
  );
}

function MicStatus({ permission }: { permission: Permission | "prompt-active" }) {
  const t = useTranslations("composer");
  const map: Record<string, { cls: string; dot: string; key: string }> = {
    granted: { cls: "text-ok", dot: "bg-ok", key: "audioMicGranted" },
    prompt: { cls: "text-dim", dot: "bg-dim", key: "audioMicPrompt" },
    unknown: { cls: "text-dim", dot: "bg-dim", key: "audioMicPrompt" },
    "prompt-active": { cls: "text-molten", dot: "bg-molten live-dot", key: "audioMicAsking" },
    denied: { cls: "text-bad", dot: "bg-bad", key: "audioMicBlocked" },
    insecure: { cls: "text-bad", dot: "bg-bad", key: "audioProblem.insecure" },
    unsupported: { cls: "text-bad", dot: "bg-bad", key: "audioProblem.unsupported" },
  };
  const s = map[permission]!;
  return (
    <span className={`flex items-center gap-2 font-mono text-[11px] ${s.cls}`}>
      <span className={`inline-block h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {t(s.key)}
    </span>
  );
}

function MicIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" stroke="none" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" />
    </svg>
  );
}
