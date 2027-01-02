export function agentSessionSkillAction(options: {
  sessionId: string;
  reason?: string;
  select(id: string, confirmed: () => void): void | Promise<void>;
  show(): void;
}) {
  return {
    id: "skills",
    label: "Attach a skill…",
    group: "Session",
    description: options.reason,
    disabled: !!options.reason,
    run: () => (options.reason ? undefined : options.select(options.sessionId, options.show)),
  };
}
