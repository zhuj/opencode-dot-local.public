import type { AgentChildSessionEntry, AgentChildSessionPage } from "../agent/contracts.js";
import { type AgentChildRequest, childSessionPath } from "./agent-workspace-children.js";

const pageSize = 20;
export const childDisplayLimit = 200;

export function createAgentChildList(request: AgentChildRequest, changed: () => void) {
  let parentId: string | undefined,
    generation = 0,
    busy = false,
    failed = false;
  let rows: AgentChildSessionEntry[] = [],
    coveredSequence = -1,
    cursor: string | undefined;

  async function fetchPage(id: string, limit: number, before?: string) {
    const query = new URLSearchParams({ limit: String(limit) });
    if (before) query.set("before", before);
    const page = await request<AgentChildSessionPage>(`${childSessionPath(id)}/children?${query}`);
    if (
      page.parentSessionId !== id ||
      !Number.isSafeInteger(page.sequence) ||
      !Array.isArray(page.children) ||
      page.children.length > limit ||
      (page.hasMore && (!page.nextCursor || page.nextCursor === before))
    )
      throw new Error("Could not verify the linked conversations page.");
    return page;
  }
  function apply(page: AgentChildSessionPage, append: boolean) {
    const merged = new Map((append ? rows : []).map((row) => [row.childSessionId, row]));
    for (const entry of page.children) merged.set(entry.childSessionId, entry);
    rows = [...merged.values()];
    cursor = page.hasMore ? page.nextCursor : undefined;
    if (!append) coveredSequence = page.sequence;
  }
  return {
    get rows(): readonly AgentChildSessionEntry[] {
      return rows;
    },
    get sequence() {
      return coveredSequence;
    },
    get cursor() {
      return cursor;
    },
    get busy() {
      return busy;
    },
    get failed() {
      return failed;
    },
    pause() {
      generation++;
      busy = false;
    },
    select(id?: string) {
      if (id === parentId) return;
      parentId = id;
      generation++;
      busy = failed = false;
      rows = [];
      coveredSequence = -1;
      cursor = undefined;
    },
    async load(append = false, currentSequence = () => -1) {
      if (!parentId || busy || (append && (!cursor || rows.length >= childDisplayLimit))) return;
      const id = parentId,
        own = generation,
        before = append ? cursor : undefined;
      const limit = append
        ? Math.min(pageSize, childDisplayLimit - rows.length)
        : Math.max(pageSize, rows.length);
      const observed = currentSequence();
      const current = () => own === generation;
      busy = true;
      changed();
      try {
        const page = await fetchPage(id, limit, before);
        if (!current() || (append && before !== cursor)) return;
        if (page.sequence < Math.max(coveredSequence, currentSequence())) {
          failed = true;
          // Coalesce an event received mid-refresh into at most one more head read.
          if (append || page.sequence < observed || currentSequence() <= observed) return;
        } else {
          apply(page, append);
          failed = false;
          if (!append || page.sequence <= coveredSequence) return;
        }
        // A suffix cannot speak for prior rows. Refresh the entire loaded window once.
        const fresh = await fetchPage(id, Math.max(pageSize, rows.length));
        if (!current()) return;
        if (fresh.sequence < Math.max(coveredSequence, page.sequence, currentSequence())) {
          failed = true;
          return;
        }
        apply(fresh, false);
        failed = false;
      } catch {
        if (current()) failed = true;
      } finally {
        if (current()) {
          busy = false;
          changed();
        }
      }
    },
  };
}
