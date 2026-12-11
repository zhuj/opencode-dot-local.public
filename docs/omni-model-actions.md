# Omni-model voice actions — design proposal

Status: implemented, including strict allowlist validation on `/voice/command`,
client execution through existing editor controls, and chunked live recognition.
Decision (Dec 2026): **option B adopted**, configurable and toggleable from
config and the editor command line. Provider capability is declared per
provider (transcribe and/or interpret), so any specified model works —
including text-only models such as OpenRouter's `liquid/lfm-3-1.7b:free`
for the interpretation stage.
Builds on [Voice dictation](agent-voice-control.md): that design made the
composer accept dictated *prompt text*. This proposal goes one step further —
a small omni/multimodal model **connected directly** (its own HTTP service,
never through the ACP agent session) both transcribes speech and understands
short spoken commands for small, deterministic editor actions: export SVG,
apply a layout direction, navigate to a model/view, search the current
view. Free-form work still belongs to the ACP session; the omni model only
handles dictation plus these bounded actions.

## Why not ACP for this?

An ACP round-trip (session prompt → provider LLM → tool calls → back) is the
wrong shape for "export this as SVG" or "go to the estimation tree":

- **Latency:** a local 2B omni model answers in well under a second; an ACP
  coding-agent turn costs seconds to minutes and may spawn work.
- **Determinism:** export/navigate/layout are fixed editor operations with
  exact client implementations (`showSvgExport()`, `openModel(...)`, layout
  direction controls, `#find-query`). A validated intent executed directly
  cannot hallucinate a different operation.
- **Cost/privacy:** the omni model runs on the operator's machine (or their
  chosen API) beside the editor; no agent session is created or billed for
  "search for release".

## Reference models and runtimes (researched Dec 2026)

- **Liquid LFM3 family** (open weights, ~2B, one shared backbone):
  `LFM3-Audio-2B` — speech in/out, ASR (claimed 6.2 English WER), 18
  languages, audio understanding and **tool calls from speech**;
  `LFM3-Omni-2B` — text+images+video+audio in, text/speech out (vision+audio
  reasoning against the current screen is possible later);
  `LFM3-1.7B` — text tool-calling/structured output; `d1` decision models
  for calibrated structured answers. GGUF/MLX/ONNX builds; runtimes include
  llama.cpp, Ollama, MLX, vLLM, SGLang. LFM2.5-VL (450M/1.6B/3B) is the
  previous generation with vision tool calling — also suitable where only
  text+image intent is needed.
- **llama.cpp `llama-server`** — OpenAI-compatible `/v1/chat/completions`
  with `input_audio` content parts via libmtmd (Qwen2.5-Omni, Gemma 4,
  LFM3-Audio/Omni builds), schema-constrained JSON responses, and (v0.8+)
  a realtime voice endpoint with spoken tool calls. Multimodal audio support
  is recent and model-dependent — the projector/build must match the model.
- **Ollama** — same weights with a simpler local API (`/v1/chat/completions`
  compatible), structured-output (`format`) support, model pull management.
- **Cloud omni APIs** (OpenAI audio chat models, Gemini) — same wire shape,
  operator key, audio leaves the machine (route disclosure applies).
- License note: LFM models ship under the LFM Open License; the editor never
  bundles weights — the operator installs a runtime and points config at it,
  exactly like agent profile commands today.

### Local verification (2026-12-07)

Checked against the operator machine's Ollama 0.40.21 (loopback
`127.0.0.1:11434`) with `lfm3-omni:latest` already pulled (2.0 GB,
Q4_K_M; capabilities: completion, vision, audio, speech, tools):

- **Transcription via `input_audio`**: espeak-ng spoken phrase
  "Export this view as SVG please" (ffmpeg-resampled to 16 kHz mono WAV)
  transcribed by the OpenAI-compatible chat endpoint as
  "export this new SVG, please" — audio ingestion works end-to-end;
  the one-word error is synthetic-voice ASR noise, acceptable for dictation
  (user edits before sending).
- **Spoken tool call**: the same audio with an `export_svg` function schema
  returned a well-formed `tool_calls` entry with empty arguments — no text.
- **Spoken navigation with argument extraction**: "Go to the estimation
  tree view" returned `navigate` with `{"viewName":"estimation tree"}`
  in ~0.2 s (warm model).
- **Structured output**: `response_format` JSON-schema request returned
  parseable JSON with the requested fields on the text path.

Conclusion: option B's core loop (audio → validated tool intent, locally,
sub-second warm) works today against the exact runtime class proposed for
phase 1. Remaining spike risk is cold-start latency and accuracy on real
microphone speech, both measurable in the phase-1 smoke.

## Options

### A. Omni as just another STT provider kind

Add `kind: "omni-http"` to the voice chain: chat-completions request with an
`input_audio` part plus a "transcribe only" instruction; extract text.
No action understanding.

- Pros: smallest change; reuses chain, bounds, disclosure, fallback.
- Cons: leaves the actual goal (small actions without ACP) unmet; dictation
  quality from a general omni model is usually worse than a dedicated ASR
  (whisper-class) provider for pure transcription.

### B. Omni intent router → deterministic editor actions (adopted)

The omni provider additionally exposes an **interpret** operation: audio +
small editor context (current model/view names, visible panels) → strict
JSON intent validated server-side against an allowlist → executed by the
client (navigation/layout/export/search are client operations) or, for
server-executable actions, by the server.

Voice UX in the composer (and usable anywhere the voice button exists):

1. Speak. The omni model returns **both** a transcript and, when confident,
   an intent. The client shows the transcript and the recognized action.
2. Allowlisted safe actions (export, navigate, search, layout direction)
   execute immediately and are announced ("Exported SVG · estimation-tree")
   with the existing undo/history semantics where they apply (layout changes
   go through the normal submit pipeline).
3. Anything else (free-form requests, low confidence, no intent) falls back
   to today's dictation: transcript lands in the prompt draft for the ACP
   session — so "voice control in an ACP session" is: short commands never
   reach ACP; real work is dictated into the next ACP prompt as before.

- Pros: fast, deterministic, private (local model), no ACP cost/latency for
  small actions; graceful degradation to dictation/ACP for everything else.
- Cons: intent accuracy of 2B models on free phrasing is imperfect —
  mitigated by the confirmation/announce step, small allowlist, and
  transcript-first fallback (when in doubt, dictate, don't act).

### C. Omni as ACP sidecar copilot

Attach the omni model to the ACP session: it watches screen+audio, answers
spoken questions about the current view, and only escalates to ACP for real
work.

- Pros: richest future (visual questions about the diagram, grounded
  references like "export *that* view").
- Cons: much larger surface (screen capture consent, context plumbing into
  ACP, latency/cost), overlaps the ACP agent's own vision tools. Defer;
  option B's context injection (model/view catalog names) is the stepping
  stone.

### D. Cloud omni API as the only action provider

Same wire protocol as B via a hosted model (baseUrl + key).
Pros: no local model management, strongest intent quality. Cons: audio
leaves the machine (disclosure + explicit opt-in required), per-use cost,
network dependency. — Supported naturally if B's `omni-http` kind is
provider-agnostic; not the recommended default.

## Recommended shape

Adopt **B on top of A**: one new provider kind, two operations.

### Configuration

Extends `voiceToText.providers` (see agent-voice-control.md). New kind:

```json
{
  "label": "Local omni (LFM3)",
  "kind": "omni-http",
  "baseUrl": "http://127.0.0.1:11434/v1",
  "model": "lfm3-audio",
  "apiKeyEnv": "OMNI_API_KEY",
  "language": "en",
  "timeoutMs": 60000,
  "maxAudioBytes": 26214400,
  "actions": true
}
```

- `kind: "omni-http"` — OpenAI-compatible chat endpoint that accepts
  `input_audio` content parts (llama.cpp server, Ollama, or a cloud API).
- `actions: true` opts this provider into intent interpretation; without
  it the provider is transcribe-only (option A behavior).
- Existing `command`/`http` kinds remain transcribe-only in v1.
- Validation mirrors the http kind (HTTPS or loopback HTTP only, no
  credentials in URL, bounded timeout/size) plus `actions` boolean.

Each provider also declares `capabilities`: a subset of `"transcribe"` /
`"interpret"` (defaults by kind: `command`/`http` → transcribe;
`omni-http` → both; an explicit list allows e.g. a text-only HTTP model
with `["interpret"]` only). The chain tries providers in order *per
capability*: dictation uses transcribe-capable entries, command
interpretation uses interpret-capable entries. Capability is
operator-asserted metadata (the server does not probe model cards), so a
mismatched model simply fails its attempts and the chain moves on.

### Enable/disable switches (config + CLI)

| Switch | Config | CLI flag | Default |
| --- | --- | --- | --- |
| Voice dictation | `voiceToText.enabled` | `--voice` / `--no-voice` | Enabled when providers are configured (today's behavior); explicit `false` disables even with providers present. |
| Voice actions | `voiceToText.enabled` with per-provider `actions: true` and interpret capability | `--voice` / `--no-voice` | Follows the dictation switch; requires an available provider that opts in and supports interpretation. |

Precedence: **CLI flag > config > default**, evaluated once at host
startup. `--voice*` flags require an enabled agent workspace
(`--agent auto` or `--agent-config`), mirroring `--tool-catalog`'s
`--mcp` requirement, and `--voice`/`--no-voice` are mutually exclusive.
Effective state is plumbed into
`createEditorAgentHost` as programmatic options so non-CLI hosts get the
same switches; the composer mic button reflects the effective state
(disabled with the existing setup hint when off).

### Server operations

On the transcriber (same injected dependency seam as dictation):

- `transcribe` — unchanged semantics; omni providers answer via chat
  completion with a transcribe instruction and return text.
- `interpret` — new: sends audio + context (current model id/name, view
  list with names, open panels) with the action schema as structured
  output (JSON-schema-constrained response where the server supports it;
  strict JSON parse + allowlist validation either way):
  `{ "transcript": string, "action": { "name": <allowlisted>, "args": {...} } | null, "confidence": number }`.
- Route: `POST /api/agent/voice/command` (authenticated, same bounded raw
  audio body + busy reservation as transcribe). Response:
  `{ transcript, action?, provider, attemptedProviders }`.
  Action execution itself is never done blindly by the server for
  client-owned operations (navigation/layout/export/find are browser
  state); the server returns the validated intent and the **client
  executes** it through the same functions the UI buttons call.

### Action allowlist (v1)

All actions are existing client operations, narrowly parameterized:

| Action | Args | Client execution | Notes |
| --- | --- | --- | --- |
| `export_svg` | `viewName?` | `showSvgExport()` after any named-view navigation | Downloads SVG. |
| `export_mermaid` | `viewName?` | `showMermaidExport()` after any named-view navigation | Opens the export dialog. |
| `navigate` | `modelName?`, `viewName?` | Resolve names client-side before opening the target | At least one name required. |
| `find_view` | `elementName?`, `modelName?`, `viewName?` | Resolve a unique saved view before opening it | At least one filter required. Node and relationship labels match exactly or by prefix; no match or ambiguity leaves navigation unchanged. |
| `search` | `query` | Focus Find, set the query, and dispatch input | Searches the current view. |
| `find_next`, `find_previous`, `find_clear` | None | Click the existing Find controls when enabled | Step through results or clear Find. |
| `zoom_in`, `zoom_out`, `zoom_fit` | None | Call the corresponding canvas zoom or fit operation | Affects the current canvas. |
| `open_panel` | `panel: agent\|inspector\|sidebar` | Open Agent conversation or reveal the named side panel | An already-open panel is handled. |
| `layout_view` | None | Apply hierarchical layout directly | Uses the existing layout task and saves geometry. |
| `set_layout_direction` | `direction: down\|right\|left\|up` | Apply hierarchical layout in the requested direction | Does not open the layout dialog. |
| `select` | `name?`, `type?` | Select and center matching nodes in the current view | At least one filter required. A type-only query selects all matches; a name selects all best-scoring label matches after any type filter. No edges or selection changes on zero matches. |

Explicitly **not** in v1: deleting anything, editing semantic model content,
creating objects, running ACP prompts by voice command (dictation covers
that), or shell/tool execution. Handled actions are announced in the composer
status (for example, "Exported SVG"). Unhandled commands stay in the draft.

### Voice UX (borrowed)

- ChatGPT/OpenAI dictation split is preserved: mic = dictate. Voice
  *commands* reuse the same mic button and recording bar; after Stop, the
  result area shows the transcript and, when an action ran, what happened:
  `… "export this as SVG" → Exported SVG ✓` (text, not a bare icon).
- Low-confidence or non-action speech: transcript is staged into the
  prompt draft exactly as today (no behavior change for ACP users).
- Confirmation: allowlisted actions run immediately, including layout changes
  to view geometry. The announced result confirms that the editor handled the
  action. Destructive actions are not in the allowlist.
- Disclosure: the route label ("via local omni" / "via cloud") appears with
  every result, as with dictation fallback.

## Live recognition UX ("I talk, text appears")

Two pipeline shapes were considered; both reuse the existing recorder and
transcribe endpoint — no streaming protocol is required for v1.

### Stage model

- **2-stage (recommended):** *Recognition* runs live while speaking;
  *Execution* runs once on Stop (intent classification + action, or dictation
  staging). The composer status line names the current stage
  (`Listening…` → `Transcribing…` → `Exported SVG`).
- **3-stage:** *Capture* (level meter, no text yet) → *Recognition*
  (finalizes transcript) → *Execution* with an explicit confirmation chip
  ("Export estimation-tree as SVG? [Run] [Edit as prompt]"). This buys a
  review gate for misheard commands at the cost of an extra click on every
  command and a slower feel; it becomes attractive if/when destructive
  actions enter the allowlist. The stages are presentation labels over the
  same pipeline, so 2-stage ships first and a confirmation step can be
  inserted at the execution boundary later without protocol changes.

### Getting text to appear while talking (options)

**U1. Chunked pseudo-streaming (recommended).** The recorder restarts
`MediaRecorder` every ~2–3 s; each slice is a standalone clip sent to the
transcribe endpoint in order. Confirmed chunk transcripts append into the
draft live (with the usual auto-space); the in-flight chunk shows as an
interim line above the composer in muted/italic style and is replaced by
its confirmed text. Works with *every* existing provider kind unchanged.
Costs: per-chunk requests (local providers trivial; cloud free tiers:
3 s chunks ≈ 20/min — right at Groq's free RPM ceiling, so chunk interval
is fixed at 3 s in v1 — configurability deferred); boundary words can split mid-phrase —
mitigated by transcript stitching (append with space, never rewrite
confirmed text); errors remain visible/editable in the draft before
sending, same as any dictation error.

**U2. True streaming provider.** WebSocket partials from a streaming ASR
endpoint (local realtime omni server or cloud streaming API), proxied by
the editor server. Lowest latency word-by-word text; provider-specific
protocol, connection lifecycle, and partial-stitching complexity. Later
optimization for `omni-http` providers that advertise it.

**U3. Browser Web Speech interim.** Instant interim text from
`SpeechRecognition`, replaced by the server transcript on Stop. Rejected:
Chromium-only, and Chrome sends interim audio to Google — quietly
contradicting the privacy story even though the final text is local.

Chunked live recognition applies to dictation and commands alike: on Stop,
the assembled transcript enters the execution stage the same way.

## Phasing

1. **`omni-http` transcribe kind** — provider kind + runner branch +
   config validation + tests against a fake chat-completions server.
   (Option A; de-risks audio-in-chat-completions against real llama.cpp.)
2. **Intent interpretation** — `interpret` operation, schema/allowlist
   validation, `/voice/command` route, discovery flag `actionsAvailable`.
3. **Client execution** — composer voice flow gains command mode: intent
   execution for the v1 allowlist, transcript fallback to dictation,
   status announcements; smoke with fake-media + fixture omni server.
4. **Context grounding** — pass model/view catalog into interpret requests
   so "export the estimation tree" resolves without the model guessing ids
   (server resolves names→ids pre-return so the client executes verbatim).
5. Later (option C-adjacent): screenshot+audio questions via the omni
   model, custom vocabulary/filler cleanup, Hold/Auto dictation modes.

## Security considerations

- Model output is untrusted input: strict schema validation, allowlisted
  action names and enums, bounded strings, unknown fields rejected —
  a hostile or confused model can at worst pick a wrong *safe* action.
- Audio handling inherits every dictation guarantee: token+origin auth,
  size/time bounds, single-flight reservation, no persistence, stderr/log
  hygiene, redirect refusal, HTTPS-or-loopback endpoints only.
- Server never executes returned "operations" against model storage in v1;
  client execution goes through the same user-facing functions as clicks.
- Local inference endpoints should bind loopback (operator responsibility,
  documented); diagnostics report provider label only.

## Open questions

- llama.cpp vs Ollama as the reference local runtime for docs/smoke —
  llama.cpp matches the project's "operator installs a binary" grain;
  Ollama matches "pull a model" ergonomics. Support both via baseUrl;
  pick llama.cpp for the smoke fixture.
- Does `LFM3-Audio-2B` GGUF audio input work through llama-server's
  OpenAI-compatible `input_audio` path today, or is the CLI/conv path
  required? Needs a hands-on spike before phase 1 estimates firm up.
- Intent confidence threshold: fixed (e.g. execute only ≥0.7, else
  dictate) or always execute allowlisted actions when the model returns
  one? Proposal: execute, but announce; tune after smoke feedback.
- Should `navigate` accept fuzzy spoken names ("go to the sample model")?
  Server-side name matching (exact → prefix → edit-distance) with
  ambiguity → dictate instead of guessing wrong.

## References

- Liquid AI LFM3 family and LFM2.5-VL (tool calling from text, image, and
  speech): <https://huggingface.co/blog/LiquidAI/lfm3>,
  <https://docs.liquid.ai/docs/models/vision-models>
- llama.cpp multimodal (`libmtmd`, OpenAI-compatible chat with audio
  input, schema-constrained JSON):
  <https://github.com/ggml-org/llama.cpp/blob/master/docs/multimodal.md>
- ChatGPT's dictation vs voice-mode distinction and composer dictation UX:
  <https://aiuxplayground.com/gallery/chatgpt-dictation-mode>,
  <https://www.mobileappdesign.io/blog/voice-assistant-ui>
- OpenRouter model capabilities are per-model metadata
  (`architecture.input_modalities`): `liquid/lfm-3-1.7b:free` is
  **text→text only** (fits the interpretation stage, not audio), while
  free audio-input models exist (e.g. `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`);
  audio rides `/chat/completions` `input_audio` parts. Sources:
  <https://openrouter.ai/api/v1/models?input_modalities=audio&max_price=0>,
  <https://openrouter.ai/docs/guides/overview/multimodal/audio>
- Prior art in this repo: [agent-voice-control.md](agent-voice-control.md)
  (provider chain, fallback disclosure, recorder/composer integration).
