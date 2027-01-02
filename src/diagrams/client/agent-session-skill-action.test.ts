import { expect, test } from "bun:test";
import type { AgentActivity } from "../agent/contracts.js";
import { agentSessionSkillAction } from "./agent-session-skill-action.js";
import { createAgentLinkedNavigation } from "./agent-workspace-children.js";

function fixture() {
  let resolve: (value: AgentActivity) => void = () => {};
  let reject: (reason: Error) => void = () => {};
  const reply = new Promise<AgentActivity>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  const reads: string[] = [];
  const navigator = createAgentLinkedNavigation((id) => {
    reads.push(id);
    return reply;
  });
  let selected = "current-session",
    page = "sessions",
    focus = "menu";
  let selection: Promise<void> | undefined;
  const errors: unknown[] = [];
  const action = agentSessionSkillAction({
    sessionId: "uncached-linked-session",
    select(id, confirmed) {
      selection = navigator.open(id, {
        current: () => page === "sessions" && selected === "current-session",
        accept() {
          selected = id;
          page = "conversation";
          confirmed?.();
        },
        reject(error) {
          errors.push(error);
        },
      });
      return selection;
    },
    show() {
      page = "skills";
      focus = "skill-search";
    },
  });
  return {
    action,
    errors,
    reads,
    current: () => ({ selected, page, focus }),
    async succeed() {
      resolve({} as AgentActivity);
      await selection;
    },
    async fail() {
      reject(new Error("Detail failed"));
      await selection;
    },
    move() {
      navigator.invalidate();
      page = "tools";
      focus = "tool-search";
    },
  };
}

test("Attach a skill waits for the exact uncached or linked session before changing page or focus", async () => {
  const f = fixture();
  void f.action.run();
  expect(f.current()).toEqual({ selected: "current-session", page: "sessions", focus: "menu" });
  expect(f.reads).toEqual(["uncached-linked-session"]);
  await f.succeed();
  expect(f.current()).toEqual({
    selected: "uncached-linked-session",
    page: "skills",
    focus: "skill-search",
  });
});

test("failed or superseded Attach a skill never shows Skills for the old conversation", async () => {
  const failed = fixture();
  void failed.action.run();
  await failed.fail();
  expect(failed.errors).toHaveLength(1);
  expect(failed.current()).toEqual({
    selected: "current-session",
    page: "sessions",
    focus: "menu",
  });
  const stale = fixture();
  void stale.action.run();
  stale.move();
  await stale.succeed();
  expect(stale.current()).toEqual({
    selected: "current-session",
    page: "tools",
    focus: "tool-search",
  });
});
