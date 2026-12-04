import { z } from "zod";

const optStr = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

const sha = z.string().regex(/^[a-f0-9]{64}$/, "must be a lowercase hex sha256");

export const LIMITS = {
  text: 500,
  caption: 280,
  code: 4000,
  codeLang: 30,
  authorName: 60,
  authorUrl: 200,
  agentModel: 60,
};

export const newLinkSchema = z
  .object({
    kind: z.enum(["text", "image", "code", "audio"]),
    text: optStr(LIMITS.text),
    code: z
      .string()
      .max(LIMITS.code)
      .optional()
      .nullable()
      .transform((v) => (v && v.trim() ? v.replace(/\r\n/g, "\n") : null)),
    code_lang: optStr(LIMITS.codeLang),
    media_sha256: sha.optional().nullable(),
    media_mime: z.string().max(40).optional().nullable(),
    media_meta: z
      .object({
        width: z.number().int().positive().max(20000).optional(),
        height: z.number().int().positive().max(20000).optional(),
        duration: z.number().positive().max(120).optional(),
      })
      .optional()
      .nullable(),
    author_name: optStr(LIMITS.authorName),
    author_url: optStr(LIMITS.authorUrl).refine((v) => !v || /^https?:\/\/[^\s]+$/i.test(v), {
      message: "author_url must start with http:// or https://",
    }),
    author_kind: z.enum(["human", "agent"]).default("human"),
    agent_model: optStr(LIMITS.agentModel),
    baton: z
      .string()
      .trim()
      .max(32)
      .optional()
      .nullable()
      .transform((v) => (v ? v.toUpperCase() : null)),
    locale: z.enum(["en", "pt"]).optional().nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.kind === "text" && !v.text) ctx.addIssue({ code: "custom", path: ["text"], message: "text is required" });
    if (v.kind === "code" && !v.code) ctx.addIssue({ code: "custom", path: ["code"], message: "code is required" });
    if ((v.kind === "image" || v.kind === "audio") && (!v.media_sha256 || !v.media_mime)) {
      ctx.addIssue({ code: "custom", path: ["media_sha256"], message: "media_sha256 and media_mime are required" });
    }
    if (v.kind !== "text" && v.text && v.text.length > LIMITS.caption) {
      ctx.addIssue({ code: "custom", path: ["text"], message: `caption max ${LIMITS.caption} chars` });
    }
    if (v.author_kind === "human" && v.agent_model) {
      ctx.addIssue({ code: "custom", path: ["agent_model"], message: "agent_model is only for agents" });
    }
  });

export const presignSchema = z.object({
  sha256: sha,
  mime: z.string().max(40),
  size: z.number().int().positive(),
});

export const completeSchema = z.object({
  key: z.string().max(64),
  sha256: sha,
  mime: z.string().max(40),
});

export const reportSchema = z.object({
  reason: optStr(200),
});

export function zodMessage(err: z.ZodError): string {
  return err.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
}
