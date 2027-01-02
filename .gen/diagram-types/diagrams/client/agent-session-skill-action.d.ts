export declare function agentSessionSkillAction(options: {
    sessionId: string;
    reason?: string;
    select(id: string, confirmed: () => void): void | Promise<void>;
    show(): void;
}): {
    id: string;
    label: string;
    group: string;
    description: string | undefined;
    disabled: boolean;
    run: () => void | Promise<void>;
};
