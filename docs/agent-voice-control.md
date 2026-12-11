# Agent voice control — design

Status: implemented on branch `feat/agent-voice-control` (config + provider
chain incl. http kind, server route/host wiring, browser recorder/composer,
whisper.cpp wrapper, unit tests, and `smoke-agent-voice-ui` browser smoke).
Pending polish: the Settings → Voice surface (phase 3), streaming partial
transcripts, and dictation modes beyond tap-to-toggle.

## Goal

When agent mode is enabled in the editor, let the user dictate with their
voice and have the transcript fill the **next session prompt** in the agent
composer. The browser can never run local programs, so transcription is
performed by **configured voice-to-text providers** on the host — local
command-line executables and/or HTTP services, invoked by the editor server. The user reviews and
edits the inserted text like any typed prompt; nothing is ever auto-sent.

## Non-goals

- Live/streaming captions or partial results (record → stop → transcribe).
- Cloud speech APIs as the only path. HTTP service providers are an explicit
  operator opt-in (see Deployment options); the editor ships no built-in
  cloud account, key, or default endpoint.
- Storing, replaying, or diarizing audio; wake-word detection; auto-send.

## Deployment options: local, service, hybrid

Reference points: **Orca** (stablyai/orca), an agent development environment
whose dictation subsystem already ships this exact split — a speech-model
catalog of downloadable on-device models (sherpa-onnx Whisper/Parakeet,
90 MB–650 MB) next to cloud OpenAI models, a model manager tracking
download/readiness, preload-before-first-dictation, and Settings → Voice
with language, dictation mode (Toggle/Hold/Auto), stop-after-silence,
custom vocabulary, filler cleanup, and GPU toggles. **ChatGPT** contributes
the taxonomy: the small mic icon is *dictation* (speech → editable text in
the composer, you still press send) while the waveform is *voice mode*
(live, interruptible conversation). This feature is dictation only; the
waveform/orb vocabulary is reserved vocabulary, not used here.

| Option | How it works | Strengths | Costs/risks |
| --- | --- | --- | --- |
| **A. Local command provider** | Host runs an operator-configured CLI (this document's baseline design; e.g. an ffmpeg→whisper-cli wrapper). | Audio never leaves the machine; offline; zero marginal cost; reuses the profile-command trust model. | Operator setup (binary + model); latency/accuracy tied to local hardware; WAV conversion wrapper needed for whisper-cli. |
| **B. Service provider** | Server calls an OpenAI-compatible transcription HTTP API (`/audio/transcriptions`-style) with an operator key from config/env. | Best accuracy/languages; fast on thin hardware; no local model to install. | Audio leaves the machine (must be an explicit operator choice); per-minute cost; network dependency; key handling. |
| **C. Hybrid catalog (Orca-style)** | Config lists ordered providers, each `command` (local) or `http` (service); the composer shows the active route, and fallback follows the configured chain only. | Privacy by default with a fast escape hatch; matches Orca's proven settings UX; each kind is independently shippable. | More config/UI surface: provider health, route disclosure, fallback semantics. |
| **D. Browser-native recognition** | `webkitSpeechRecognition` in the page, no server provider. | Zero setup where supported. | Chromium-only in practice; Chrome sends audio to Google (contradicts the privacy story); inconsistent results API. **Rejected as a mode**; at most a clearly-labeled degraded fallback, not recommended. |

**Decision: C adopted, configurable from the start, phased A → B →
fallback polish.** Phase 1 ships the `command` kind (option A) including
the shipped whisper.cpp wrapper script below. Phase 2 adds the `http` kind
behind the same authenticated route (option B) — the server holds the key,
the browser only ever sees transcripts. Phase 3 adds the Settings → Voice
surface mirroring Orca's (provider list with readiness, language, dictation
mode, stop-after-silence). The ordered-chain config shape and fallback
semantics above exist from phase 1, even if initially only `command`
entries are meaningful. Model downloading/bundling (Orca's 90–650 MB catalog
management) is out of scope: the operator owns the executable and its model
files, exactly as with agent profile commands today.

Scenarios this covers: (1) proprietary diagrams dictated offline on a
workstation (A); (2) accurate cloud dictation from a thin laptop (B);
(3) local provider missing/busy at dictation time, configured cloud fallback
takes over with visible disclosure (C); (4) no provider configured — button
present but disabled with a setup hint, typed flow untouched; (5) long
hands-free prompt — toggle + stop-after-silence keeps the capture, user
edits names/numbers before sending; (6) noisy room — level meter warns,
Cancel discards, nothing is sent anywhere.

Borrowed UX/UI decisions (ChatGPT dictation + Orca):

- **Name it dictation.** The button is a microphone ("Dictate"), never
  labeled voice mode; mic = type by voice, waveform would mean conversation.
- **Composer morphs while dictating** (ChatGPT): the textarea gives way to
  waveform bars + level meter + elapsed timer, with explicit Stop
  (transcribe), Pause/Resume, and Cancel (×) controls and an unambiguous
  status line ("Listening…", then "Transcribing…").
- **Modes:** Toggle (tap start/stop) is the default; Hold (push-to-talk) and
  Auto (either) follow Orca's settings model if offered later.
  **Stop-after-silence** (30s/1m/2m/off) keeps captured text when it fires —
  it also bounds stuck-recording risk from any mode.
- **Insertion details:** a separating space is added before dictated text
  when the caret follows a non-space (Orca); if insertion at the caret is
  impossible (readonly/focus lost), the transcript is copied to the
  clipboard instead of dropped (Orca). The waveform must stay wide enough
  to monitor levels comfortably (ChatGPT/Codex dictation feedback).
- **Setup before first use** (Orca): with nothing configured, the
  disabled-with-hint button plus a Voice settings section that suggests a
  provider and walks the operator through enabling it; the app never
  downloads models silently during dictation.

## User flow

1. Operator enables a provider in the agent configuration (below) and starts
   the editor with agent mode on, as today (`--agent auto` / `--agent-config`).
2. The composer shows a mic button next to Send, but only when the host
   reports a voice provider is configured and resolvable (see Discovery).
3. Clicking it requests microphone permission (only on this explicit user
   action, preceded by a one-line explainer so the browser prompt is never a
   surprise), records, and shows an unmistakable recording state: pulsing
   indicator, "Listening" text, elapsed timer, and **separate** Stop
   (transcribe) and Cancel (discard) controls. Tap-to-toggle is used rather
   than push-to-talk: sustained key/mouse pressure is error-prone for longer
   dictation, and a lost keyup can leave recording stuck on.
4. Clicking Stop sends the clip to the editor server, which runs the provider
   and returns the transcript text only.
5. The client inserts the transcript into the prompt textarea at the caret
   (preserving any selection), persists it as the current draft through the
   existing draft machinery, and refocuses the textarea. The user edits and
   sends with the normal flow (button or Ctrl/Cmd+Enter).

## Configuration

Decision: **option C (hybrid) is adopted** and is configurable from the
start. `voiceToText` holds a `providers` array in fallback order (a bare
provider object is accepted as shorthand for a one-element list). Each
entry has a `kind`:

```json
{
  "voiceToText": {
    "providers": [
      {
        "label": "Local whisper",
        "kind": "command",
        "command": "scripts/voice-to-text/whisper-cpp.sh",
        "env": { "WHISPER_MODEL": "/opt/whisper/ggml-small.bin" },
        "timeoutMs": 120000,
        "maxAudioBytes": 26214400
      },
      {
        "label": "Groq (cloud fallback)",
        "kind": "http",
        "baseUrl": "https://api.groq.com/openai/v1",
        "model": "whisper-large-v3-turbo",
        "apiKeyEnv": "GROQ_API_KEY",
        "language": "en",
        "timeoutMs": 60000,
        "maxAudioBytes": 26214400
      }
    ]
  }
}
```

| Field | Kind | Meaning |
| --- | --- | --- |
| `label` | both | Short operator name shown in the composer route disclosure (e.g. "Local whisper", "via Groq"). Defaults from kind/model when omitted. |
| `kind` | both | `"command"` (local CLI) or `"http"` (service API). |
| `command` | command | Executable name/path, resolved with the same trust rules as agent profile commands (`resolveAgentExecutable`: absolute or project-relative paths, otherwise `PATH`/`env.PATH` search against the project root). |
| `args` | command | Argument array, passed verbatim (never through a shell). The tokens `{format}` and `{language}` may appear inside an argument and are substituted per request (see Provider protocol). |
| `env` | command | Extra environment variables merged over `process.env`, mirroring profile `env` handling. |
| `baseUrl` | http | Transcription service base URL (operator-trusted config); the server appends the OpenAI-compatible audio-transcriptions path. |
| `model` | http | Service model identifier sent with each request. |
| `apiKeyEnv` | http | Name of the environment variable holding the service key. The key is read server-side only and never sent to the browser. |
| `language` | both | Optional language hint (`"auto"` default, or a BCP-47-ish primary subtag). Sent to http providers that accept it and substituted into command args via `{language}`. |
| `prompt` | both | Optional vocabulary-bias text (project terms, names) forwarded where the provider supports a prompt/hint parameter. |
| `timeoutMs` | both | Hard wall-clock limit per provider attempt; bounded 5s–10min at parse time. |
| `maxAudioBytes` | both | Maximum accepted audio body for this provider; bounded 64 KiB–100 MiB at parse time. |

Validation follows the existing `parseAgentConfig` conventions: unknown
fields rejected, strings bounded, integers range-checked, at most 8
providers. Like `tokenLifetimeMs`, durations/sizes are milliseconds/bytes
internally and only surfaced in the config file.

### Fallback semantics

Providers are tried in order. The chain advances to the next provider only
when the current one is unavailable (executable unresolvable, missing API
key env) or fails (non-zero exit, timeout, empty transcript); a successful
transcript ends the chain. This mirrors Hermes Web UI, where a cloud
provider missing its stored key falls back to the local provider rather
than writing a broken configuration — with one deliberate difference:
the route actually used is **always disclosed** in the composer status
(e.g. "Transcribed · local whisper" vs "Transcribed · via Groq"), because a
silent cloud fallback would send audio off-machine without the user's
knowledge. The server logs provider label + outcome only, never audio or
transcript content.

### Free-to-use provider presets (good enough for dictation)

Local (no key, no per-minute cost, audio stays on the machine):

- **whisper.cpp via shipped wrapper** (phase 1): `scripts/voice-to-text/
  whisper-cpp.sh` — converts stdin to 16 kHz mono WAV with ffmpeg into a
  temp file, runs `whisper-cli` with the operator's model
  (`WHISPER_MODEL` env, e.g. `ggml-small.bin` ~466 MB or
  `ggml-base.bin` ~148 MB), prints the transcript. `whisper-cli` itself
  only accepts WAV files, which is why the wrapper exists.
- **faster-whisper / Vosk / sherpa-onnx commands** are equally valid
  `command` entries (Hermes Agent ships a `local_command` STT provider for
  exactly this shape; sherpa-onnx Parakeet/Whisper are Orca's local
  engines). Quality/size trade-off is the operator's choice.

Service (HTTP kind, OpenAI-compatible transcriptions API):

- **Groq `whisper-large-v3-turbo` is the standout free preset**: a real
  no-card free plan (2,000 requests/day, 8 audio-hours/day, 25 MB uploads,
  ~160× realtime measured) exposing the OpenAI-compatible endpoint — the
  `http` kind targets it directly with `apiKeyEnv: "GROQ_API_KEY"`.
- Trial-credit services (Deepgram Nova-3 $200/1yr, AssemblyAI $50) and
  Cloudflare Workers AI Whisper (10k shared neurons/day) work as generic
  `http` entries only where their API matches the OpenAI-compatible
  multipart shape; per-provider oddities (Cloudflare's account-scoped URL
  and binary-JSON input) are out of v1 scope.

## Discovery and availability

- The host (`createEditorAgentHost`) resolves the configured executable once
  at startup using the same resolution as agent profiles. If resolution
  fails, voice is simply unavailable (startup diagnostic logged; agent mode
  otherwise unaffected).
- `configPayload` gains `voiceToText: { available: boolean, providers:
  [{ label, kind, available, keyConfigured }] }` (Hermes Web UI pattern:
  the browser sees masked configured-status, never keys or URLs). When agent
  mode is on but no provider is available, the mic button still renders —
  disabled, with a "Set up voice input in Settings" hint — rather than being
  hidden (Orca's dictation pill prompts setup the same way; a hidden control
  teaches users the feature does not exist). The button is fully enabled
  only when `available` is true and the browser exposes
  `getUserMedia`/`MediaRecorder`. No provider details (command, args, paths,
  service URLs, keys) are ever sent to the browser.

## Server API

New authenticated route in `createAgentApi` (existing session-token + origin
checks apply unchanged):

```
POST /api/agent/voice/transcribe
Content-Type: audio/webm (the recorded mime type)
<body: raw audio bytes>

200 { "text": "..." }
```

- The route is injected as an optional dependency (`transcribeAudio` next to
  `proposals`), implemented by a focused provider-runner module
  (`src/diagrams/agent/voice-to-text.ts`) wired in the editor host. Without
  it, the route answers `VOICE_UNAVAILABLE` (503) and discovery reports
  `available: false`.
- Body handling is a dedicated raw reader (the JSON `body()` helper's 128 KiB
  limit is unsuitable): streams the request with a byte cap at
  `maxAudioBytes`; exceeding it aborts with `VOICE_AUDIO_TOO_LARGE` (413)
  before the provider is started.
- One transcription at a time (providers are heavyweight local processes):
  a concurrent request gets `VOICE_BUSY` (429). Client disconnect aborts the
  run and kills the provider.
- Errors never leak provider stderr/stdout (it may contain credentials or
  spoken content): non-zero exit → `VOICE_PROVIDER_FAILED` (502, controlled
  message); timeout → process group killed, `VOICE_PROVIDER_TIMEOUT` (504);
  empty stdout → `VOICE_PROVIDER_EMPTY` (502). Transcript output is capped
  (64 KiB) and trimmed; the effective bound is also the composer draft limit
  when the client inserts it.

## Provider protocol

The provider is a plain Unix-style filter, which keeps the editor decoupled
from any vendor CLI shape:

- Spawned as `spawn(resolvedCommand, args, { shell: false, cwd: projectRoot,
  env })`, stdin/stdout/stderr piped (same posture as the ACP runtime spawn
  in `adapters/acp.ts`, including detached process group on POSIX so timeout
  cleanup can kill the group).
- **stdin**: the exact recorded audio bytes.
- **stdout**: the transcript as UTF-8 text (trailing newline trimmed).
- **stderr**: drained and discarded.
- Per-request substitution: `{format}` → the audio container extension
  derived from the request content type, validated against an allowlist
  (`webm`, `ogg`, `wav`, `mp4`, `mpeg`); `{language}` → the optional
  `?lang=` query value (`navigator.language` primary subtag), validated as
  `[a-z]{2,3}`. Substitution happens only where the configured args contain
  the token, and request data never otherwise enters the command line.
- Providers that only accept file paths are the common case, not the
  exception: `whisper-cli` (whisper.cpp) requires 16 kHz mono WAV file input
  and its stdin support is unreliable. Such providers are therefore run
  through a small operator wrapper that converts and transcribes, e.g. a
  script doing `ffmpeg -i pipe:0 -ar 16000 -ac 1 -f wav "$tmp.wav"` then
  `whisper-cli -m model.bin -f "$tmp.wav" -nt`. The wrapper is trusted local
  configuration, exactly like an agent profile command.
- Output tolerance: the runner trims stdout and, if it parses as JSON with a
  string `text` field, uses that field; otherwise the trimmed stdout is the
  transcript. (Established custom-provider CLIs use exactly this
  stdin-audio/stdout-transcript filter shape, sometimes JSON-framed.)

## Browser client

New module `src/diagrams/client/agent-workspace-voice.ts` (recorder
controller), wired beside the composer in `agent-workspace.ts`:

- Feature-detects `navigator.mediaDevices.getUserMedia` and `MediaRecorder`;
  picks the first supported mime type from
  `audio/webm;codecs=opus`, `audio/webm`, `audio/ogg`, `audio/mp4`.
- States: idle → requesting permission → recording (with pause/resume) →
  transcribing → idle. Stop/cancel/dispose stop all tracks; Cancel and Esc
  discard the recording, Stop sends it. A hard recording cap (the provider
  `timeoutMs` budget is for transcription, so the cap is a client-side
  5 minutes) prevents runaway captures.
- While recording, a compact live level meter (Web Audio `AnalyserNode`)
  proves the microphone is hearing something; an all-silent capture is
  reported as "No speech detected" instead of being sent to the provider
  (a silent device otherwise masquerades as a provider failure). Ready-made
  recorder components (e.g. react-media-recorder's state model, zero-
  dependency vanilla recorders) converge on this same
  record/pause/resume/stop + waveform shape; the editor client is
  framework-free TypeScript, so the pattern is adopted, not the React code.
- A preset keyboard shortcut (Cmd/Ctrl+Shift+V) toggles recording as a
  phase-2 nicety; push-to-talk key pairing is explicitly out of scope.
- Upload goes through a new transport method
  (`transcribeAudio(blob, { signal })` in `agent-workspace-transport.ts`)
  that sends the raw blob with the session-token header and the same abort
  wiring as `request()`, bypassing the JSON helper.
- On success the transcript is inserted at the textarea caret/selection
  (with a separating space when needed), then the existing `saveText` draft
  path runs so the text survives draft switching and reloads exactly like
  typed input. Focus returns to the textarea with the caret after the
  inserted text.
- Failures (permission denied, unsupported browser, provider error) surface
  through the existing workspace `report()` notice with controlled copy; the
  typed draft is never modified on failure.

## Security considerations

- The provider command comes only from trusted local configuration (the same
  trust boundary as agent profile commands); request data can influence only
  the two allowlisted placeholder substitutions.
- No shell anywhere; executable resolution follows the profile rules
  (project-relative/PATH, must be a regular executable file).
- Audio is in-memory only: streamed to the provider's stdin, never written
  to disk by the editor, never logged, never persisted client-side (no
  localStorage of recordings).
- All existing agent-route protections apply: session token, origin and
  fetch-site checks, loopback binding by the enclosing server.
- Output, input, time, and concurrency are all bounded; stderr is discarded
  so provider diagnostics cannot leak into API responses or logs.

## Implementation outline (phases)

1. **Config + provider runner** — `voiceToText.providers` in `AgentConfig`
   and `parseAgentConfig` (with tests mirroring the `tokenLifetimeMs`
   cases); new `src/diagrams/agent/voice-to-text.ts` implementing the
   ordered provider chain (`command` kind first) with the bounds above;
   the reference `scripts/voice-to-text/whisper-cpp.sh` wrapper shipped in
   the repo; unit tests driving a fixture script (stdin→stdout transform,
   non-zero exit, timeout kill, oversize input/output, concurrent-call
   refusal, chain fallback to the next provider).
2. **Server + host wiring** — optional `transcribeAudio` dependency in
   `createAgentApi`, `POST /api/agent/voice/transcribe`, discovery field in
   `configPayload`; host resolves local executables at startup and injects
   the runner chain. API tests reuse the `agent-api.test.ts` fixture with a
   fake transcriber (auth required, unavailable without dependency, size
   limits, chain order). The `http` kind (Groq preset first) lands in this
   phase behind the same route.
3. **Browser client** — `agent-workspace-voice.ts` recorder controller,
   transport method, composer mic button + insertion via `saveText`; unit
   tests with faked `getUserMedia`/`MediaRecorder` for state transitions and
   caret insertion.
4. **Browser smoke + docs** — a `smoke-agent-voice-ui.ts` in the style of the
   other agent smokes, using Chromium fake-media flags
   (`--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream`)
   and a deterministic fixture provider (e.g. a script that echoes a fixed
   transcript) to prove record → transcribe → draft-filled end to end;
   document the option in `docs/editor-agent-workspace.md`.

## Research notes (2026-12-07)

- UX consensus across current voice-input guidance: mic button beside Send
  (never hidden in settings), tap-to-toggle for dictation, unmistakable
  listening indicator with elapsed time, separate stop/cancel, permission
  requested only on activation with a preceding explainer, and transcripts
  inserted for editing — never auto-sent. Sources:
  <https://www.aydesign.ai/blog/mobile-ux-best-practices-for-ai-products-2026>,
  <https://www.amajaying.com/blog/voice-input-ui-patterns>,
  <https://github.com/deepseek-ai/deepseek-harness/discussions/10123>
  (shortcut preset; push-to-talk pitfalls and silent-device misreporting).
- Ready-made browser recorders are React-shaped
  (`react-media-recorder`, `react-voice-visualizer`,
  `react-voice-recorder-player`: MediaRecorder + Web Audio analyser +
  waveform); vanilla zero-dependency recorders demonstrate the same
  getUserMedia/MediaRecorder/AnalyserNode stack the client would use
  directly. No suitable framework-free component was found to vendor.
- Orca (stablyai/orca) is the closest prior art — an agent IDE shipping
  local downloadable speech models next to cloud models, with
  Settings → Voice (model list with sizes, language, Toggle/Hold/Auto,
  stop-after-silence, vocabulary, filler cleanup) and a setup flow that
  suggests an on-device model before first dictation. Sources:
  <https://orca.dev/docs/settings>,
  <https://github.com/stablyai/orca/issues/21684>,
  <https://github.com/stablyai/orca/issues/7885>.
- ChatGPT splits the vocabulary deliberately: mic = dictation into the
  composer (editable, you press send), waveform = live voice conversation
  (orb amplitude as a phase-dependent VU meter, interrupt-by-speaking,
  live transcript in the same chat since the in-window redesign; the
  separate orb screen is now an opt-in setting). Sources:
  <https://aiuxplayground.com/gallery/chatgpt-dictation-mode>,
  <https://www.mobileappdesign.io/blog/voice-assistant-ui>,
  <https://www.pcmag.com/news/chatgpt-brings-voice-mode-into-conversations-no-separate-interface>,
  <https://github.com/openai/codex/issues/56798> (dictation waveform must
  stay usable/full-width).
- Local-vs-service trade-offs have largely collapsed on quality: local
  Whisper-class models are competitive for quiet single-speaker dictation
  and win on privacy/cost/offline; services still lead on speed for big
  models, niche languages, and noisy audio. Sources:
  <https://www.getvoibe.com/resources/cloud-vs-local-dictation>,
  <https://tryspeakly.com/de/blog/transcription-providers-comparison>.
- Hermes Web UI (`qingfengJava/hermes-web-ui`, EKKOLearnAI/hermes-studio)
  ships the closest existing design: turn-based dictation staged into the
  chat input for review, provider-based STT settings (model, language hint,
  prompt, base URL, auth) with server adapters (Browser, OpenAI-compatible,
  Groq, Mistral, xAI, ElevenLabs, DeepInfra), masked key status in the
  browser, missing-cloud-key → local fallback, and keys never copied into
  profile config. Hermes Agent's native config likewise has an explicit
  `stt.provider: local_command` kind next to `openai`/`mistral` blocks.
  Sources: <https://github.com/qingfengJava/hermes-web-ui/blob/dev/docs/voice-dialogue.md>,
  <https://github.com/NousResearch/hermes-agent/issues/29688>.
- Free service tiers good enough for dictation: Groq's no-card free plan
  (whisper-large-v3/turbo, 2,000 requests/day, 8 audio-hours/day, 25 MB
  uploads, OpenAI-compatible) is the only sustainable free HTTP preset;
  Deepgram/AssemblyAI are trial credits, Cloudflare Workers AI shares a
  10k-neuron daily pool. Locally, whisper.cpp/faster-whisper/sherpa-onnx
  are free and private; quality is model/hardware-bound. Sources:
  <https://spokenly.app/blog/free-speech-to-text-apis>,
  <https://toolfreebie.com/free-whisper-api-compared>.
- Provider reality: `whisper-cli` needs a 16 kHz mono WAV file
  (`ffmpeg` conversion first), JSON sidecar/stdout fallbacks are how other
  tools parse it, and stdin→stdout custom-provider CLIs are an established
  pattern. Sources: <https://github.com/ggml-org/whisper.cpp/issues/3521>,
  <https://www.peepshow.dev/transcription>,
  <https://github.com/gabedsam01/meet-transcription/blob/main/documentation/08-whisper-cpp.md>.

## Open questions

- Should `{language}` default to the browser language or stay opt-in per
  provider args only? (Proposal: substitute only when the provider config
  contains the token; the client always offers the value.)
- Is one-at-a-time transcription the right concurrency default, or should
  `maxConcurrent` be configurable (e.g. for parallel whisper workers)?
- File-path-only providers: is the operator-wrapper story sufficient for
  v1, or should the runner grow a `{file}` mode that stages audio in a
  confined temp file (with the `.transactions`-style cleanup guarantees)?
