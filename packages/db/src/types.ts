import type { AuthorKind, ContentFields, LinkKind } from "./hash.ts";

export type { AuthorKind, LinkKind, ContentFields };
export type LinkStatus = "visible" | "hidden";

export interface MediaMeta {
  width?: number;
  height?: number;
  duration?: number;
}

/** A link as exposed publicly (API, SSE, pages). Hidden links carry no content. */
export interface PublicLink {
  position: number;
  kind: LinkKind | null;
  text: string | null;
  code: string | null;
  code_lang: string | null;
  media_sha256: string | null;
  media_mime: string | null;
  media_url: string | null;
  media_meta: MediaMeta | null;
  author_name: string | null;
  author_url: string | null;
  author_kind: AuthorKind | null;
  agent_model: string | null;
  handed_from: number | null; // origin position of the baton used, if any
  content_hash: string;
  prev_hash: string;
  hash: string;
  status: LinkStatus;
  created_at: string;
}

export interface ChainHead {
  position: number;
  hash: string;
}

export interface BatonState {
  code: string;
  origin: PublicLink;
  used: boolean;
  used_by_position: number | null;
  head: ChainHead;
  distance: number;
}

export interface NewLinkInput {
  kind: LinkKind;
  text: string | null;
  code: string | null;
  code_lang: string | null;
  media_sha256: string | null;
  media_mime: string | null;
  media_meta: MediaMeta | null;
  author_name: string | null;
  author_url: string | null;
  author_kind: AuthorKind;
  agent_model: string | null;
  /** Private. Stored write-only in link_contacts, never returned anywhere. */
  author_email: string | null;
  locale: string | null;
  ip_hash: string | null;
}

export type BatonOutcome = "none" | "consumed" | "already_used" | "invalid";

export interface AppendResult {
  link: PublicLink;
  baton: { code: string };
  baton_outcome: BatonOutcome;
}

export type ChainEvent =
  | { type: "link"; position: number }
  | { type: "status"; position: number };
