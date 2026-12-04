"use client";

import type { LinkKind } from "@chain/db/hash";
import type { PublicLink } from "@chain/db/types";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import {
  formatNumber,
  prepareAudio,
  prepareImage,
  uploadMedia,
  UploadError,
  type PreparedMedia,
} from "@/lib/client";
import { AudioRecorder } from "./AudioRecorder";
import { LinkCard } from "./LinkCard";

export interface ForgedResult {
  link: PublicLink;
  baton: { code: string; url: string };
  baton_outcome: "none" | "consumed" | "already_used" | "invalid";
}

type Phase = "idle" | "hashing" | "uploading" | "forging";

const TABS: LinkKind[] = ["text", "image", "code", "audio"];
const LIMITS = { text: 500, textLines: 12, caption: 280, captionLines: 4, code: 4000, codeLines: 80 };

/** Cuts to max characters and max lines (same rules the server enforces). */
function clamp(v: string, maxChars: number, maxLines: number): string {
  return v.replace(/\r\n/g, "\n").split("\n").slice(0, maxLines).join("\n").slice(0, maxChars);
}
const lineCount = (v: string) => (v ? v.split("\n").length : 0);

export function Composer({
  nextPosition,
  headLink,
  batonCode,
  onForged,
}: {
  nextPosition: number;
  headLink: PublicLink | null;
  batonCode: string | null;
  onForged: (r: ForgedResult) => void;
}) {
  const t = useTranslations("composer");
  const locale = useLocale();
  const [kind, setKind] = useState<LinkKind>("text");
  const [text, setText] = useState("");
  const [code, setCode] = useState("");
  const [codeLang, setCodeLang] = useState("");
  const [media, setMedia] = useState<PreparedMedia | null>(null);
  const [authorName, setAuthorName] = useState("");
  const [authorEmail, setAuthorEmail] = useState("");
  const [authorKind, setAuthorKind] = useState<"human" | "agent">("human");
  const [agentModel, setAgentModel] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const restored = useRef(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("tbc:author") ?? "{}");
      if (saved.name) setAuthorName(saved.name);
      if (saved.email) setAuthorEmail(saved.email);
    } catch {
      /* ignore */
    }
    restored.current = true;
  }, []);

  // Remember name and e-mail in this browser only (never sent anywhere but the POST).
  useEffect(() => {
    if (!restored.current) return;
    localStorage.setItem("tbc:author", JSON.stringify({ name: authorName, email: authorEmail }));
  }, [authorName, authorEmail]);

  function switchKind(k: LinkKind) {
    setKind(k);
    if (k !== "text") setText((v) => clamp(v, LIMITS.caption, LIMITS.captionLines));
    setMedia(null);
    setErr(null);
    setNotice(null);
  }

  function explain(e: unknown) {
    if (e instanceof UploadError) {
      setErr(e.code === "generic" ? (e.message !== "generic" ? e.message : t("errors.generic")) : t(`errors.${e.code}`));
    } else setErr(t("errors.generic"));
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setErr(null);
    setPhase("hashing");
    try {
      setMedia(kind === "image" ? await prepareImage(file) : await prepareAudio(file));
    } catch (e) {
      explain(e);
    } finally {
      setPhase("idle");
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function onRecorded(blob: Blob, seconds: number, info: { silent: boolean }) {
    setNotice(info.silent ? t("audioSilent") : null);
    setPhase("hashing");
    try {
      setMedia(await prepareAudio(blob, seconds));
    } catch (e) {
      explain(e);
    } finally {
      setPhase("idle");
    }
  }

  const hasContent =
    (kind === "text" && text.trim()) || (kind === "code" && code.trim()) || ((kind === "image" || kind === "audio") && media);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!hasContent) {
      setErr(t("errors.empty"));
      return;
    }
    setErr(null);
    try {
      let mediaId: { media_sha256: string; media_mime: string } | null = null;
      if ((kind === "image" || kind === "audio") && media) {
        setPhase("uploading");
        mediaId = await uploadMedia(media);
      }
      setPhase("forging");
            const res = await fetch("/api/v1/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          text: text.trim() || null,
          code: kind === "code" ? code : null,
          code_lang: kind === "code" ? codeLang.trim() || null : null,
          media_sha256: mediaId?.media_sha256 ?? null,
          media_mime: mediaId?.media_mime ?? null,
          media_meta: media?.meta ?? null,
          author_name: authorName.trim() || null,
          author_email: authorEmail.trim() || null,
          author_kind: authorKind,
          agent_model: authorKind === "agent" ? agentModel.trim() || null : null,
          baton: batonCode,
          locale,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new UploadError("generic", body?.error?.message);
      setText("");
      setCode("");
      setMedia(null);
      onForged(body as ForgedResult);
    } catch (e) {
      explain(e);
    } finally {
      setPhase("idle");
    }
  }

  const busy = phase !== "idle";
  // IFTA fields: the outlined box is the <Field>, the control inside is borderless.
  const input = "block w-full bg-transparent p-0 pt-0.5 text-bone placeholder:text-dim/60 outline-none";

  return (
    <section id="forge" className="relative z-10 scroll-mt-6">
      {headLink ? (
        <div className="mb-4">
          <p className="mb-2 font-mono text-xs uppercase tracking-[0.2em] text-dim">↓ {t("transform")}</p>
          <LinkCard link={headLink} compact />
        </div>
      ) : (
        <p className="mb-4 text-center text-dim">{t("genesisPrompt")}</p>
      )}

      <form onSubmit={submit} className="rounded-2xl border border-molten/40 bg-ink-2 p-5 shadow-[0_0_80px_-30px_rgba(255,176,32,0.5)] sm:p-6">
        <div className="mb-5 flex items-baseline justify-between gap-3">
          <h2 className="text-2xl font-black tracking-tight">
            {t("title", { position: formatNumber(nextPosition, locale) })}
          </h2>
          {batonCode && <span className="font-mono text-xs text-molten">⛓ {t("withBaton", { code: batonCode })}</span>}
        </div>

        <div className="mb-4 flex gap-1 rounded-xl bg-ink p-1" role="tablist">
          {TABS.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={kind === k}
              onClick={() => switchKind(k)}
              className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${
                kind === k ? "bg-bone text-ink" : "text-dim hover:text-bone"
              }`}
            >
              {t(`tabs.${k}`)}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          {kind === "text" && (
            <div>
              <Field label={t("fields.text")}>
                <textarea
                  value={text}
                  onChange={(e) => setText(clamp(e.target.value, LIMITS.text, LIMITS.textLines))}
                  placeholder={t("textPlaceholder")}
                  rows={4}
                  className={`${input} resize-y text-lg`}
                />
              </Field>
              <Counter value={text.length} max={LIMITS.text} lines={lineCount(text)} maxLines={LIMITS.textLines} />
            </div>
          )}

          {kind === "code" && (
            <>
              <Field label={t("fields.codeLang")} className="max-w-56">
                <input
                  value={codeLang}
                  onChange={(e) => setCodeLang(e.target.value.slice(0, 30))}
                  placeholder={t("codeLang")}
                  className={`${input} font-mono text-sm`}
                />
              </Field>
              <div>
                <Field label={t("fields.code")}>
                  <textarea
                    value={code}
                    onChange={(e) => setCode(clamp(e.target.value, LIMITS.code, LIMITS.codeLines))}
                    placeholder={t("codePlaceholder")}
                    rows={8}
                    spellCheck={false}
                    className={`${input} resize-y font-mono text-[13px]`}
                  />
                </Field>
                <Counter value={code.length} max={LIMITS.code} lines={lineCount(code)} maxLines={LIMITS.codeLines} />
              </div>
            </>
          )}

          {(kind === "image" || kind === "audio") && (
            <div className="rounded-xl border border-dashed border-line p-4">
              {media ? (
                <div className="space-y-3">
                  {kind === "image" ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={media.previewUrl} alt="" className="mx-auto max-h-72 rounded-lg" />
                  ) : (
                    <audio controls src={media.previewUrl} className="w-full" />
                  )}
                  <div className="flex items-center justify-between font-mono text-[11px] text-dim">
                    <span>
                      sha256 {media.sha256.slice(0, 12)}… · {(media.blob.size / 1024).toFixed(0)} KB
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setMedia(null);
                        setNotice(null);
                      }}
                      className="hover:text-bad"
                    >
                      {t("remove")}
                    </button>
                  </div>
                </div>
              ) : kind === "image" ? (
                <label className="flex cursor-pointer flex-col items-center gap-2 py-6 text-center">
                  <span className="rounded-full bg-bone px-5 py-2.5 text-sm font-semibold text-ink transition hover:bg-molten">
                    {t("imagePick")}
                  </span>
                  <span className="text-xs text-dim">{t("imageHint")}</span>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="sr-only"
                    onChange={(e) => onFile(e.target.files?.[0])}
                  />
                </label>
              ) : (
                <div className="flex flex-col items-center gap-3 py-4">
                  <AudioRecorder onRecorded={onRecorded} onActiveChange={setRecording} />
                  {!recording && (
                  <label className="cursor-pointer text-xs text-dim underline-offset-4 hover:text-bone hover:underline">
                    {t("audioPick")}
                    <input
                      ref={fileRef}
                      type="file"
                      accept="audio/webm,audio/mpeg,audio/mp4,audio/ogg,.mp3,.m4a,.ogg,.webm"
                      className="sr-only"
                      onChange={(e) => onFile(e.target.files?.[0])}
                    />
                  </label>
                  )}
                  {!recording && <span className="text-xs text-dim">{t("audioHint")}</span>}
                </div>
              )}
            </div>
          )}

          {kind !== "text" && (
            <Field label={t("fields.caption")}>
              <input
                value={text}
                onChange={(e) => setText(clamp(e.target.value, LIMITS.caption, LIMITS.captionLines))}
                placeholder={t("captionPlaceholder")}
                className={input}
              />
            </Field>
          )}

          <div className="grid items-start gap-3 sm:grid-cols-2">
            <Field label={t("fields.name")}>
              <input
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value.slice(0, 60))}
                placeholder={t("authorName")}
                className={input}
                autoComplete="name"
              />
            </Field>
            <div>
              <Field label={t("fields.email")}>
                <input
                  type="email"
                  value={authorEmail}
                  onChange={(e) => setAuthorEmail(e.target.value.slice(0, 254))}
                  placeholder={t("authorEmail")}
                  className={input}
                  autoComplete="email"
                />
              </Field>
              <p className="mt-1 pl-1 text-[11px] text-dim">🔒 {t("emailPrivate")}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-dim">{t("iAm")}</span>
            {(["human", "agent"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setAuthorKind(k)}
                className={`rounded-full border px-3 py-1 transition ${
                  authorKind === k ? "border-molten text-molten" : "border-line text-dim hover:text-bone"
                }`}
              >
                {t(k)}
              </button>
            ))}
            {authorKind === "agent" && (
              <Field label={t("fields.model")} className="w-full max-w-64">
                <input
                  value={agentModel}
                  onChange={(e) => setAgentModel(e.target.value.slice(0, 60))}
                  placeholder={t("agentModel")}
                  className={`${input} font-mono text-xs`}
                />
              </Field>
            )}
          </div>
        </div>

        {notice && !err && (
          <p className="mt-4 rounded-lg bg-molten/10 px-4 py-2 text-sm text-molten">⚠ {notice}</p>
        )}
        {err && <p className="mt-4 rounded-lg bg-bad/10 px-4 py-2 text-sm text-bad">{err}</p>}

        <button
          type="submit"
          disabled={busy || !hasContent}
          className="mt-5 w-full rounded-xl bg-molten px-6 py-4 text-lg font-black tracking-tight text-ink transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {phase === "hashing"
            ? t("hashing")
            : phase === "uploading"
              ? t("uploading")
              : phase === "forging"
                ? t("forging")
                : t("submit", { position: formatNumber(nextPosition, locale) })}
        </button>
        <p className="mt-3 text-center text-xs text-dim">🔒 {t("permanent")}</p>
      </form>
    </section>
  );
}

function Counter({ value, max, lines, maxLines }: { value: number; max: number; lines: number; maxLines: number }) {
  const t = useTranslations("composer");
  return (
    <div className="mt-1 flex justify-end gap-3 font-mono text-[11px] text-dim">
      <span className={lines >= maxLines ? "text-molten" : ""}>{t("lines", { count: lines, max: maxLines })}</span>
      <span className={value >= max ? "text-molten" : ""}>
        {value}/{max}
      </span>
    </div>
  );
}

/** IFTA label: the field name sits inside the outlined box, above the control. */
function Field({ label, className = "", children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label
      className={`group block cursor-text rounded-xl border border-line bg-ink px-4 pt-2 pb-2.5 transition focus-within:border-molten ${className}`}
    >
      <span className="block text-[11px] font-semibold tracking-wide text-dim transition group-focus-within:text-molten">
        {label}
      </span>
      {children}
    </label>
  );
}
