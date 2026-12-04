"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

const MAX_SECONDS = 30;

function pickMime(): string {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  if (typeof MediaRecorder === "undefined") return "";
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
}

export function AudioRecorder({ onRecorded }: { onRecorded: (blob: Blob, seconds: number) => void }) {
  const t = useTranslations("composer");
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [denied, setDenied] = useState(false);
  const recRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedRef = useRef(0);

  useEffect(() => () => stop(), []); // eslint-disable-line react-hooks/exhaustive-deps

  async function start() {
    setDenied(false);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setDenied(true);
      return;
    }
    const mime = pickMime();
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 64_000 } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach((tr) => tr.stop());
      const seconds = (Date.now() - startedRef.current) / 1000;
      onRecorded(new Blob(chunks, { type: rec.mimeType || mime || "audio/webm" }), Math.min(seconds, MAX_SECONDS));
    };
    recRef.current = rec;
    startedRef.current = Date.now();
    rec.start(250);
    setRecording(true);
    setElapsed(0);
    timerRef.current = setInterval(() => {
      const s = (Date.now() - startedRef.current) / 1000;
      setElapsed(s);
      if (s >= MAX_SECONDS) stop();
    }, 200);
  }

  function stop() {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    if (recRef.current && recRef.current.state !== "inactive") recRef.current.stop();
    recRef.current = null;
    setRecording(false);
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={recording ? stop : start}
        className={`flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition ${
          recording ? "bg-bad text-ink" : "bg-bone text-ink hover:bg-molten"
        }`}
      >
        <span className={`inline-block h-2.5 w-2.5 rounded-full ${recording ? "live-dot bg-ink" : "bg-bad"}`} />
        {recording ? t("audioStop") : t("audioRecord")}
      </button>
      {recording && (
        <div className="flex items-center gap-3 font-mono text-sm tabular text-bone">
          <div className="h-1.5 w-40 overflow-hidden rounded-full bg-line">
            <div className="h-full bg-molten transition-[width]" style={{ width: `${(elapsed / MAX_SECONDS) * 100}%` }} />
          </div>
          {Math.floor(elapsed)}s / {MAX_SECONDS}s
        </div>
      )}
      {denied && <span className="text-sm text-bad">{t("audioDenied")}</span>}
    </div>
  );
}
