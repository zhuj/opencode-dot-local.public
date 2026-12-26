import assert from "node:assert/strict";
import { test } from "node:test";
import { InspectorAutosave } from "../client/inspector-autosave.js";
import { rebaseDraftValue } from "../client/live-draft.js";
import { bindPropertyDialogDate } from "../client/property-constraints-ui.js";

const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

test("a typing burst saves its latest valid draft once and navigation flushes immediately", async () => {
  let draft = "",
    saved = "";
  const writes: string[] = [];
  const autosave = new InspectorAutosave(
    {
      changed() {},
      async save() {
        writes.push(draft);
        saved = draft;
      },
    },
    10_000,
  );
  for (const value of ["A", "Au", "Autosaved"]) {
    draft = value;
    autosave.changed("node-a", true);
  }
  assert.deepEqual(writes, []);
  assert.equal(autosave.status("node-a").state, "pending");
  assert.equal(await autosave.flush("node-a"), true);
  assert.equal(saved, "Autosaved");
  assert.deepEqual(writes, ["Autosaved"]);
  assert.equal(autosave.status("node-a").state, "saved");
  assert.equal(autosave.hasUnsettled(), false);
});

test("a later edit stays pending while the previous receipt saves and commits in order", async () => {
  const first = deferred(),
    writes: string[] = [];
  let draft = "first";
  const autosave = new InspectorAutosave(
    {
      changed() {},
      async save() {
        writes.push(draft);
        if (writes.length === 1) await first.promise;
      },
    },
    10_000,
  );
  autosave.changed("edge", true);
  const saving = autosave.flush("edge");
  await turn();
  draft = "second";
  autosave.changed("edge", true, true);
  const leaving = autosave.flush("edge");
  assert.equal(autosave.status("edge").state, "saving");
  assert.deepEqual(writes, ["first"]);
  first.resolve();
  await Promise.all([saving, leaving]);
  assert.deepEqual(writes, ["first", "second"]);
  assert.equal(autosave.status("edge").state, "saved");
});

test("invalid mixed drafts and IME composition do not write partial values", async () => {
  let writes = 0;
  const autosave = new InspectorAutosave(
    {
      changed() {},
      async save() {
        writes++;
      },
    },
    10_000,
  );
  autosave.changed("node", false, true);
  assert.equal(await autosave.flush("node"), false);
  assert.equal(writes, 0);
  assert.equal(autosave.status("node").state, "invalid");
  autosave.changed("node", true, true, true);
  assert.equal(await autosave.flush("node"), false);
  assert.equal(writes, 0);
  autosave.changed("node", true);
  await autosave.flush("node");
  assert.equal(writes, 1);
});

test("an invalid edit made during a save remains unsaved when leaving the field", async () => {
  const receipt = deferred();
  const autosave = new InspectorAutosave(
    {
      changed() {},
      async save() {
        await receipt.promise;
      },
    },
    10_000,
  );
  autosave.changed("node", true);
  const saving = autosave.flush("node");
  await turn();
  autosave.changed("node", false);
  const leaving = autosave.flush("node");
  receipt.resolve();
  await saving;
  assert.equal(await leaving, false);
  assert.equal(autosave.status("node").state, "invalid");
  assert.equal(autosave.hasUnsettled(), true);
  autosave.forget("node");
});

test("known failures retain a retryable draft without looping or affecting another selection", async () => {
  let fail = true;
  const writes: string[] = [];
  const autosave = new InspectorAutosave(
    {
      changed() {},
      async save(key) {
        writes.push(key);
        if (key === "old" && fail) throw new Error("Rejected value");
      },
    },
    10_000,
  );
  autosave.changed("old", true);
  assert.equal(await autosave.flush("old"), false);
  assert.deepEqual(autosave.status("old"), { state: "error", message: "Rejected value" });
  autosave.changed("new", true);
  assert.equal(await autosave.flush("new"), true);
  assert.deepEqual(writes, ["old", "new"]);
  fail = false;
  assert.equal(await autosave.flush("old"), true);
  assert.deepEqual(writes, ["old", "new", "old"]);
});

class DateInput extends EventTarget {
  value = "";
  error = "";
  setCustomValidity(message: string): void {
    this.error = message;
  }
}

for (const [key, kind, original, validInput, validValue] of [
  ["node:a", "date", "2026-04-09", "10.04.2026", "2026-04-10"],
  [
    "edge:a",
    "date-time",
    "2026-04-09T00:20:00+05:30",
    "10.04.2026T00:20:00+05:30",
    "2026-04-10T00:20:00+05:30",
  ],
] as const) {
  test(`an invalid ${key} date survives reselection and blocks an unrelated autosave until repaired`, async () => {
    let control = new DateInput();
    let read = bindPropertyDialogDate(control, { kind, value: original });
    const writes: ReturnType<typeof read>["value"][] = [];
    const autosave = new InspectorAutosave(
      {
        changed() {},
        async save() {
          writes.push(read().value);
        },
      },
      10_000,
    );
    control.value = "31.04.2026";
    control.dispatchEvent(new Event("input"));
    assert(control.error);
    const invalid = read();
    assert.deepEqual(invalid, { value: original, invalidInput: "31.04.2026" });
    autosave.changed(key, !control.error);
    assert.equal(await autosave.flush(key), false);

    control = new DateInput();
    read = bindPropertyDialogDate(control, { kind, ...invalid });
    assert.equal(control.value, "31.04.2026");
    assert(control.error);
    autosave.changed(key, !control.error, true);
    assert.equal(await autosave.flush(key), false);
    assert.deepEqual(writes, []);

    control.value = validInput;
    assert.deepEqual(read(), { value: validValue });
    autosave.changed(key, !control.error);
    assert.equal(await autosave.flush(key), true);
    assert.deepEqual(writes, [validValue]);

    control.value = "";
    assert.deepEqual(read(), { value: undefined });
    autosave.changed(key, !control.error);
    assert.equal(await autosave.flush(key), true);
    assert.deepEqual(writes, [validValue, undefined]);
  });
}

test("unresolved raw date text is not a change to the underlying date during rebase", () => {
  const control = new DateInput();
  const original = "2026-04-09";
  const remote = "2026-06-10";
  const read = bindPropertyDialogDate(control, { kind: "date", value: original });
  control.value = "31.04.2026";
  const invalid = read();
  const value = rebaseDraftValue(original, invalid.value, remote);
  const remounted = new DateInput();
  const reread = bindPropertyDialogDate(remounted, {
    kind: "date",
    ...invalid,
    value,
  });
  assert.equal(remounted.value, "31.04.2026");
  assert(reread().invalidInput);
  assert.equal(reread().value, remote);
});

test("an invalid edit retains a valid draft date that has not been saved yet", () => {
  const control = new DateInput();
  const read = bindPropertyDialogDate(control, { kind: "date", value: "2026-04-09" });
  control.value = "10.04.2026";
  control.dispatchEvent(new Event("input"));
  control.value = "31.04.2026";
  assert.deepEqual(read(), { value: "2026-04-10", invalidInput: "31.04.2026" });
});
