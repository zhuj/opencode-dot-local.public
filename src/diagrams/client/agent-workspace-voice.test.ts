import { afterEach, expect, test } from "bun:test";
import {
  AgentVoiceRecorder,
  stripFillerWords,
  type VoiceRecorderState,
} from "./agent-workspace-voice.js";

class FakeTrack {
  stopped = false;
  stop(): void {
    this.stopped = true;
  }
}

class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = [];
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  state = "inactive";
  pauseCalls = 0;
  resumeCalls = 0;
  constructor(
    readonly stream: unknown,
    options?: { mimeType?: string },
  ) {
    this.mimeType = options?.mimeType ?? "";
    FakeMediaRecorder.instances.push(this);
  }
  mimeType: string;
  static isTypeSupported(type: string): boolean {
    return type === "audio/webm;codecs=opus";
  }
  start(): void {
    this.state = "recording";
  }
  pause(): void {
    this.pauseCalls += 1;
    this.state = "paused";
  }
  resume(): void {
    this.resumeCalls += 1;
    this.state = "recording";
  }
  static holdStop = false;
  private held = false;
  stop(): void {
    this.state = "inactive";
    if (FakeMediaRecorder.holdStop) {
      this.held = true;
      return;
    }
    this.release();
  }
  releaseStop(): void {
    if (!this.held) return;
    this.held = false;
    this.release();
  }
  private release(): void {
    queueMicrotask(() => {
      this.ondataavailable?.({ data: new Blob(["spoken"], { type: this.mimeType }) });
      this.onstop?.();
    });
  }
}

let levelByte = 180;
let permissionDenied = false;
let audioContextFails = false;
let deferPermission = false;
let permissionResolvers: Array<(stream: unknown) => void> = [];
let tracks: FakeTrack[] = [];
let saved: Record<string, PropertyDescriptor | undefined> = {};

class FakeAudioContext {
  constructor() {
    if (audioContextFails) throw new Error("no audio");
  }
  createMediaStreamSource() {
    return { connect: () => undefined };
  }
  createAnalyser() {
    return {
      fftSize: 0,
      getByteTimeDomainData(data: Uint8Array) {
        data.fill(levelByte);
      },
    };
  }
  close(): Promise<void> {
    return Promise.resolve();
  }
}

function installFakes(): void {
  FakeMediaRecorder.instances = [];
  tracks = [new FakeTrack()];
  saved = {
    navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator"),
    MediaRecorder: Object.getOwnPropertyDescriptor(globalThis, "MediaRecorder"),
    window: Object.getOwnPropertyDescriptor(globalThis, "window"),
  };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      language: "en",
      mediaDevices: {
        getUserMedia: async (): Promise<unknown> => {
          if (permissionDenied) throw new Error("denied");
          if (deferPermission) return await new Promise((done) => permissionResolvers.push(done));
          return { getTracks: () => tracks };
        },
      },
    },
  });
  Object.defineProperty(globalThis, "MediaRecorder", {
    configurable: true,
    value: FakeMediaRecorder,
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { AudioContext: FakeAudioContext },
  });
}

afterEach(() => {
  for (const [key, descriptor] of Object.entries(saved)) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
  permissionDenied = false;
  audioContextFails = false;
  deferPermission = false;
  permissionResolvers = [];
  FakeMediaRecorder.holdStop = false;
});

function rig(options?: { chunkMs?: number; language?: string }) {
  const states: VoiceRecorderState[] = [];
  const transcripts: { text: string; provider: string }[] = [];
  const errors: string[] = [];
  const chunks: string[] = [];
  const blobs: Blob[] = [];
  const languages: Array<string | undefined> = [];
  const recorder = new AgentVoiceRecorder(
    {
      async transcribeAudio(audio: Blob, transcribeOptions?: { language?: string }) {
        blobs.push(audio);
        languages.push(transcribeOptions?.language);
        return { text: "hello voice", provider: "Fake" };
      },
    },
    {
      onState: (state) => states.push(state),
      onLevel: () => undefined,
      onElapsed: () => undefined,
      onTranscript: (text, provider) => transcripts.push({ text, provider }),
      onError: (message) => errors.push(message),
      onChunkText: (text) => chunks.push(text),
    },
    options,
  );
  return { recorder, states, transcripts, errors, blobs, chunks, languages };
}

async function tick(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

test("toggle records, stops, and stages the transcript", async () => {
  installFakes();
  levelByte = 180;
  const { recorder, states, transcripts, blobs } = rig();
  await recorder.toggle();
  expect(states.at(-1)).toBe("recording");
  await recorder.toggle();
  expect(states.at(-1)).toBe("idle");
  expect(transcripts).toEqual([{ text: "hello voice", provider: "Fake" }]);
  expect(blobs[0].type).toBe("audio/webm;codecs=opus");
  expect(states).toContain("transcribing");
  expect(tracks[0].stopped).toBe(true);
});

test("silent capture is reported without calling the transcriber", async () => {
  installFakes();
  levelByte = 128;
  const { recorder, errors, blobs } = rig();
  await recorder.toggle();
  await recorder.toggle();
  expect(blobs).toHaveLength(0);
  expect(errors[0]).toContain("No speech detected");
});

test("cancel discards the recording and stops tracks", async () => {
  installFakes();
  levelByte = 180;
  const { recorder, transcripts, states } = rig();
  await recorder.toggle();
  recorder.cancel();
  await tick();
  expect(states.at(-1)).toBe("idle");
  expect(transcripts).toHaveLength(0);
  expect(tracks[0].stopped).toBe(true);
});

test("pause and resume toggle recorder state", async () => {
  installFakes();
  levelByte = 180;
  const { recorder, states } = rig();
  await recorder.toggle();
  recorder.pause();
  expect(states.at(-1)).toBe("paused");
  expect(FakeMediaRecorder.instances[0].pauseCalls).toBe(1);
  recorder.resume();
  expect(states.at(-1)).toBe("recording");
  expect(FakeMediaRecorder.instances[0].resumeCalls).toBe(1);
  recorder.cancel();
});

test("denied microphone permission surfaces a controlled error and returns to idle", async () => {
  installFakes();
  permissionDenied = true;
  const { recorder, errors, states } = rig();
  await recorder.toggle();
  expect(states.at(-1)).toBe("idle");
  expect(errors[0]).toContain("Microphone access was denied");
});

test("cancel during the stop gap never uploads audio", async () => {
  installFakes();
  levelByte = 180;
  FakeMediaRecorder.holdStop = true;
  const { recorder, transcripts, blobs, states } = rig();
  await recorder.toggle();
  const stopping = recorder.toggle();
  await tick();
  recorder.cancel();
  FakeMediaRecorder.instances[0].releaseStop();
  await stopping;
  await tick();
  expect(blobs).toHaveLength(0);
  expect(transcripts).toHaveLength(0);
  expect(states.at(-1)).toBe("idle");
});

test("unavailable level metering does not discard speech as silence", async () => {
  installFakes();
  audioContextFails = true;
  const { recorder, transcripts, errors } = rig();
  await recorder.toggle();
  await recorder.toggle();
  expect(errors).toHaveLength(0);
  expect(transcripts).toEqual([{ text: "hello voice", provider: "Fake" }]);
});

test("late permission result after cancel and restart does not hijack the new capture", async () => {
  installFakes();
  levelByte = 180;
  deferPermission = true;
  const staleTrack = new FakeTrack();
  const { recorder, states } = rig();
  const first = recorder.toggle();
  await tick();
  recorder.cancel();
  deferPermission = false;
  await recorder.toggle();
  expect(states.at(-1)).toBe("recording");
  permissionResolvers[0]({ getTracks: () => [staleTrack] });
  await first;
  await tick();
  expect(staleTrack.stopped).toBe(true);
  expect(states.at(-1)).toBe("recording");
  recorder.cancel();
});

test("a stale capture stop event cannot settle a newer capture", async () => {
  installFakes();
  levelByte = 180;
  FakeMediaRecorder.holdStop = true;
  const { recorder, transcripts, states } = rig();
  await recorder.toggle();
  const stoppingA = recorder.toggle();
  await tick();
  recorder.cancel();
  await recorder.toggle();
  expect(states.at(-1)).toBe("recording");
  const stoppingB = recorder.toggle();
  await tick();
  // A's late stop event arrives first: it must not settle B's wait.
  FakeMediaRecorder.instances[0].releaseStop();
  await stoppingA;
  await tick();
  expect(transcripts).toHaveLength(0);
  FakeMediaRecorder.instances[1].releaseStop();
  await stoppingB;
  expect(transcripts).toEqual([{ text: "hello voice", provider: "Fake" }]);
});

test("chunked mode streams slice transcripts while recording continues", async () => {
  installFakes();
  levelByte = 180;
  const { recorder, transcripts, chunks, states } = rig({ chunkMs: 30 });
  await recorder.toggle();
  const deadline = Date.now() + 3_000;
  while (chunks.length < 2 && Date.now() < deadline)
    await new Promise((resolve) => setTimeout(resolve, 10));
  expect(states.at(-1)).toBe("recording");
  expect(chunks.length).toBeGreaterThanOrEqual(2);
  await recorder.toggle();
  expect(states.at(-1)).toBe("idle");
  expect(transcripts).toHaveLength(1);
  expect(transcripts[0].text.split("hello voice")).toHaveLength(chunks.length + 1);
});

test("stop during rotation transcribes the rotated segment exactly once", async () => {
  installFakes();
  levelByte = 180;
  FakeMediaRecorder.holdStop = true;
  const { recorder, transcripts, blobs } = rig({ chunkMs: 30 });
  await recorder.toggle();
  // Wait until the first slice rotation has stopped segment A (held).
  const deadline = Date.now() + 3_000;
  while (FakeMediaRecorder.instances.length < 1 && Date.now() < deadline)
    await new Promise((resolve) => setTimeout(resolve, 5));
  await new Promise((resolve) => setTimeout(resolve, 60));
  const stopping = recorder.toggle();
  FakeMediaRecorder.instances[0].releaseStop();
  await stopping;
  expect(blobs).toHaveLength(1);
  expect(transcripts).toEqual([{ text: "hello voice", provider: "Fake" }]);
});

test("stripFillerWords removes standalone fillers only", () => {
  expect(stripFillerWords("um hello world")).toBe("hello world");
  expect(stripFillerWords("hello uh world")).toBe("hello world");
  expect(stripFillerWords("well, um, I think er that erm works uhm")).toBe(
    "well, I think that works",
  );
  expect(stripFillerWords("Um ER Erm Uhm hello")).toBe("hello");
  expect(stripFillerWords("um uh er")).toBe("");
  expect(stripFillerWords("hello um.")).toBe("hello");
});

test("stripFillerWords preserves fillers inside words and meaningful discourse markers", () => {
  expect(stripFillerWords("open the umbrella near her water")).toBe(
    "open the umbrella near her water",
  );
  expect(stripFillerWords("ermintrude humming")).toBe("ermintrude humming");
  expect(stripFillerWords("like, you know, I like it")).toBe("like, you know, I like it");
  const once = stripFillerWords("um hello uh world");
  expect(stripFillerWords(once)).toBe(once);
});

test("setChunkMs applies from the next recording, never to the active one", async () => {
  installFakes();
  levelByte = 180;
  const { recorder, chunks, transcripts } = rig({ chunkMs: 30 });
  await recorder.toggle();
  recorder.setChunkMs(null);
  const deadline = Date.now() + 3_000;
  while (chunks.length < 1 && Date.now() < deadline)
    await new Promise((resolve) => setTimeout(resolve, 10));
  expect(chunks.length).toBeGreaterThanOrEqual(1);
  await recorder.toggle();
  expect(transcripts).toHaveLength(1);
  const chunksAfterFirst = chunks.length;
  await recorder.toggle();
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(chunks).toHaveLength(chunksAfterFirst);
  await recorder.toggle();
  expect(transcripts).toHaveLength(2);
});

test("setChunkMs mid-recording does not start slicing the active whole-clip recording", async () => {
  installFakes();
  levelByte = 180;
  const { recorder, chunks, transcripts } = rig();
  await recorder.toggle();
  recorder.setChunkMs(30);
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(chunks).toHaveLength(0);
  await recorder.toggle();
  expect(transcripts).toHaveLength(1);
  await recorder.toggle();
  const deadline = Date.now() + 3_000;
  while (chunks.length < 1 && Date.now() < deadline)
    await new Promise((resolve) => setTimeout(resolve, 10));
  expect(chunks.length).toBeGreaterThanOrEqual(1);
  recorder.cancel();
});

test("configured language is snapshotted per recording and overrides the browser language", async () => {
  installFakes();
  levelByte = 180;
  const { recorder, languages } = rig({ language: "de" });
  await recorder.toggle();
  recorder.setLanguage("fr");
  await recorder.toggle();
  expect(languages).toEqual(["de"]);
  await recorder.toggle();
  await recorder.toggle();
  expect(languages).toEqual(["de", "fr"]);
});
