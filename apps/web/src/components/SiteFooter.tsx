import { getTranslations } from "next-intl/server";
import type { SiteLinks } from "@/lib/site";
import { GitHubIcon, LinkedInIcon } from "./SocialIcons";

export async function SiteFooter({ site }: { site: SiteLinks }) {
  const tf = await getTranslations("footer");
  const tn = await getTranslations("nav");

  return (
    <footer className="relative z-10 mt-24 border-t border-line pt-10 pb-16">
      <div className="flex flex-col items-center gap-3 text-center font-mono text-xs text-dim">
        <p>{tf("about")}</p>
        <div className="flex flex-wrap items-center justify-center gap-4">
          {site.github && (
            <a href={site.github} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 hover:text-bone">
              <GitHubIcon className="h-3.5 w-3.5" /> GitHub
            </a>
          )}
          {site.linkedin && (
            <a href={site.linkedin} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 hover:text-bone">
              <LinkedInIcon className="h-3.5 w-3.5" /> {site.creator ? tn("by", { name: site.creator }) : "LinkedIn"}
            </a>
          )}
          <a href="/api/v1/chain/export?offset=0&limit=100" className="hover:text-bone">
            {tf("export")}
          </a>
          <a href="/api/v1/verify" className="hover:text-bone">
            {tf("verify")}
          </a>
          <a href="/llms.txt" className="hover:text-bone">
            llms.txt
          </a>
        </div>
      </div>
    </footer>
  );
}
