export interface IdentityChoice {
  /** The value written by the caller: canonical object ID, or an explicit occurrence ID. */
  id: string;
  label: string;
  type?: string;
  owner?: string;
  identity?: string;
  detail?: string;
}
export interface IdentityPage {
  items: IdentityChoice[];
  total: number;
  offset: number;
  limit: number;
}
export interface IdentityQuery {
  query: string;
  offset: number;
  limit: number;
  signal: AbortSignal;
}
export type IdentityProvider = (query: IdentityQuery) => Promise<IdentityPage>;

export function identityDescription(choice: IdentityChoice): string {
  return [
    ...new Set(
      [choice.type, choice.owner, choice.identity ?? choice.id, choice.detail].filter(Boolean),
    ),
  ].join(" · ");
}

/** Local and remote pickers use the same bounded result contract. IDs are searchable. */
export function identityPage(
  choices: readonly IdentityChoice[],
  query: string,
  offset = 0,
  limit = 30,
): IdentityPage {
  const words = query.trim().normalize("NFC").toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const matches = choices.filter((choice) => {
    const haystack = `${choice.label} ${identityDescription(choice)} ${choice.id}`
      .normalize("NFC")
      .toLocaleLowerCase();
    return words.every((word) => haystack.includes(word));
  });
  const size = Math.max(1, Math.min(100, Math.trunc(limit)));
  const start = Math.min(
    Math.max(0, Math.trunc(offset)),
    Math.max(0, Math.ceil(matches.length / size) - 1) * size,
  );
  return {
    items: matches.slice(start, start + size),
    total: matches.length,
    offset: start,
    limit: size,
  };
}

export function localIdentityProvider(choices: readonly IdentityChoice[]): IdentityProvider {
  return async (request) => identityPage(choices, request.query, request.offset, request.limit);
}
