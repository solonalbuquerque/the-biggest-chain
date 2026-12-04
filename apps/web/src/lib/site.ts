export interface SiteLinks {
  github: string | null;
  linkedin: string | null;
  creator: string | null;
  /** Public base URL, so server-rendered HTML carries absolute API URLs for agents. */
  origin: string;
}
