import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import {
  type FileHandle,
  link,
  lstat,
  mkdir,
  open,
  readdir,
  rename,
  rm,
  rmdir,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { DomainError } from "../contracts.js";
import { parseDocument } from "../domain.js";
import { artifactChecksum, canonical } from "./canonical.js";
import { validateCapturedProfile } from "./captured-profile.js";
import type { EvolutionScenario, EvolutionSnapshot, ModelEvolutionOptions } from "./contracts.js";

type Artifact = EvolutionSnapshot | EvolutionScenario;
const hasCode = (error: unknown, code: string): boolean =>
  !!error && typeof error === "object" && Reflect.get(error, "code") === code;
export class EvolutionArtifactStore {
  readonly directory: string;
  private readonly ready: Promise<void>;
  private readonly maxBytes: number;
  private readonly maxArtifacts: number;
  constructor(options: ModelEvolutionOptions) {
    this.directory = resolve(options.artifactDirectory);
    this.maxBytes = options.maxArtifactBytes ?? 16 * 1024 * 1024;
    this.maxArtifacts = options.maxArtifacts ?? 200;
    if (
      !Number.isSafeInteger(this.maxBytes) ||
      this.maxBytes < 1024 ||
      !Number.isSafeInteger(this.maxArtifacts) ||
      this.maxArtifacts < 1
    )
      throw new DomainError(
        "EVOLUTION_CONFIG_INVALID",
        "Artifact limits must be positive safe integers.",
      );
    this.ready = this.initialize();
  }
  private async initialize() {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const stat = await lstat(this.directory);
    if (!stat.isDirectory() || stat.isSymbolicLink())
      throw new DomainError(
        "EVOLUTION_STORAGE_INVALID",
        "Evolution artifact directory must be a real directory.",
        [],
        409,
      );
  }
  private id(id: string) {
    if (typeof id !== "string" || !/^(snapshot|scenario)-[a-zA-Z0-9_-]{1,100}$/.test(id))
      throw new DomainError("EVOLUTION_ID_INVALID", "Supply an evolution artifact ID.", [], 400);
    return id;
  }
  private file(id: string) {
    return join(this.directory, `${this.id(id)}.json`);
  }
  async lock<T>(key: string, work: () => Promise<T>): Promise<T> {
    await this.ready;
    const name = key === "store" ? "store" : this.id(key),
      path = join(this.directory, `.${name}.lock`),
      deadline = Date.now() + 3000;
    for (;;) {
      try {
        await mkdir(path, { mode: 0o700 });
        break;
      } catch (error) {
        if (!hasCode(error, "EEXIST")) throw error;
        if (Date.now() >= deadline)
          throw new DomainError(
            "EVOLUTION_BUSY",
            "Another evolution writer holds the artifact lock. Retry; do not remove an active lock.",
            [],
            409,
          );
        await delay(20);
      }
    }
    try {
      return await work();
    } finally {
      await rmdir(path);
    }
  }
  async read<T extends Artifact = Artifact>(id: string): Promise<T> {
    await this.ready;
    let handle: FileHandle | undefined;
    try {
      handle = await open(
        this.file(id),
        constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
      );
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > this.maxBytes)
        throw new DomainError(
          "EVOLUTION_ARTIFACT_INVALID",
          "Artifact is not a bounded regular file.",
          [],
          422,
        );
      // The file can grow after stat. Read at most the limit plus one byte, never an unbounded readFile allocation.
      const chunks: Buffer[] = [];
      let length = 0;
      while (length <= this.maxBytes) {
        const chunk = Buffer.allocUnsafe(Math.min(64 * 1024, this.maxBytes + 1 - length));
        const { bytesRead } = await handle.read(chunk, 0, chunk.length, length);
        if (!bytesRead) break;
        length += bytesRead;
        if (length > this.maxBytes)
          throw new DomainError(
            "EVOLUTION_ARTIFACT_LIMIT",
            "Artifact exceeds the byte limit.",
            [],
            413,
          );
        chunks.push(chunk.subarray(0, bytesRead));
      }
      const bytes = Buffer.concat(chunks, length);
      const value = JSON.parse(bytes.toString("utf8")) as Artifact;
      if (
        value.schemaVersion !== 1 ||
        !["snapshot", "scenario"].includes(value.kind) ||
        value.id !== id ||
        !id.startsWith(`${value.kind}-`) ||
        artifactChecksum(value) !== value.checksum
      )
        throw new DomainError(
          "EVOLUTION_ARTIFACT_INVALID",
          "Evolution artifact identity, schema, or checksum is invalid.",
          [],
          422,
        );
      parseDocument(value.document);
      validateCapturedProfile(value.profile);
      if (
        value.kind === "scenario" &&
        (!Number.isSafeInteger(value.revision) || value.revision < 0)
      )
        throw new DomainError("EVOLUTION_ARTIFACT_INVALID", "Scenario revision is invalid.");
      return value as T;
    } catch (error) {
      if (hasCode(error, "ENOENT"))
        throw new DomainError("EVOLUTION_NOT_FOUND", "Evolution artifact does not exist.", [], 404);
      if (hasCode(error, "ELOOP"))
        throw new DomainError(
          "EVOLUTION_STORAGE_INVALID",
          "Evolution artifacts cannot be symbolic links.",
          [],
          409,
        );
      if (error instanceof SyntaxError)
        throw new DomainError(
          "EVOLUTION_ARTIFACT_INVALID",
          "Evolution artifact JSON is invalid.",
          [],
          422,
        );
      throw error;
    } finally {
      await handle?.close();
    }
  }
  async list(kind: "snapshot" | "scenario", modelId?: string): Promise<Artifact[]> {
    await this.ready;
    const files = (await readdir(this.directory))
      .filter((name) => name.startsWith(`${kind}-`) && name.endsWith(".json"))
      .sort();
    if (files.length > this.maxArtifacts)
      throw new DomainError(
        "EVOLUTION_ARTIFACT_LIMIT",
        "Artifact inventory exceeds its configured limit.",
        [],
        413,
      );
    const artifacts: Artifact[] = [];
    for (const file of files) {
      const value = await this.read(file.slice(0, -5));
      if (modelId === undefined || value.modelId === modelId) artifacts.push(value);
    }
    return artifacts;
  }
  async *iterate(kind: "snapshot" | "scenario", modelId?: string): AsyncGenerator<Artifact> {
    await this.ready;
    const files = (await readdir(this.directory))
      .filter((name) => name.startsWith(`${kind}-`) && name.endsWith(".json"))
      .sort();
    if (files.length > this.maxArtifacts)
      throw new DomainError(
        "EVOLUTION_ARTIFACT_LIMIT",
        "Artifact inventory exceeds its configured limit.",
        [],
        413,
      );
    for (const file of files) {
      const value = await this.read(file.slice(0, -5));
      if (modelId === undefined || value.modelId === modelId) yield value;
    }
  }
  private async write(value: Artifact, replace: boolean) {
    await this.ready;
    const payload = `${canonical(value)}\n`;
    if (Buffer.byteLength(payload) > this.maxBytes)
      throw new DomainError(
        "EVOLUTION_ARTIFACT_LIMIT",
        "Artifact exceeds the byte limit. Choose a narrower snapshot scope.",
        [],
        413,
      );
    const path = this.file(value.id),
      temporary = join(this.directory, `.${value.id}-${randomUUID()}.tmp`);
    let handle: FileHandle | undefined;
    try {
      handle = await open(temporary, "wx", 0o600);
      await handle.writeFile(payload);
      await handle.sync();
      await handle.close();
      handle = undefined;
      if (replace) {
        const stat = await lstat(path);
        if (!stat.isFile() || stat.isSymbolicLink())
          throw new DomainError(
            "EVOLUTION_STORAGE_INVALID",
            "Scenario must be a regular file.",
            [],
            409,
          );
        await rename(temporary, path);
      } else await link(temporary, path);
      const directory = await open(this.directory, constants.O_RDONLY);
      try {
        await directory.sync();
      } finally {
        await directory.close();
      }
    } catch (error) {
      if (hasCode(error, "EEXIST"))
        throw new DomainError(
          "EVOLUTION_ALREADY_EXISTS",
          "Evolution artifact already exists and cannot be overwritten.",
          [],
          409,
        );
      throw error;
    } finally {
      await handle?.close();
      await rm(temporary, { force: true });
    }
  }
  async create<T extends Artifact>(value: T): Promise<T> {
    return this.lock("store", async () => {
      const count = (await readdir(this.directory)).filter((name) =>
        /^(snapshot|scenario)-.*\.json$/.test(name),
      ).length;
      if (count >= this.maxArtifacts)
        throw new DomainError(
          "EVOLUTION_ARTIFACT_LIMIT",
          "The artifact count limit has been reached. Export or archive old artifacts explicitly before creating more.",
          [],
          413,
        );
      await this.write(value, false);
      return structuredClone(value);
    });
  }
  /** Caller holds the scenario lock and supplied a successfully guarded current artifact. */
  async replaceScenario(value: EvolutionScenario): Promise<EvolutionScenario> {
    await this.write(value, true);
    return structuredClone(value);
  }
}
