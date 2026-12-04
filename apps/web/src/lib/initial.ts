import "server-only";
import { getHead, listLinks } from "@chain/db";

export async function loadInitial() {
  const [head, links] = await Promise.all([getHead(), listLinks({ limit: 20 })]);
  const last = links.at(-1);
  return {
    initialHead: head,
    initialLinks: links,
    initialNextBefore: last && last.position > 1 ? last.position : null,
  };
}
