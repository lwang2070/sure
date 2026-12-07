import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const source = (
  await readFile(
    new URL("../../app/javascript/controllers/categorize_controller.js", import.meta.url),
    "utf8",
  )
)
  .replace(/^import .*;\n/m, "")
  .replace(
    "export default class extends Controller",
    "globalThis.CategorizeController = class extends Controller",
  );

const flush = () => new Promise((resolve) => setImmediate(resolve));

function createSelect({ value = "", entryId = "entry-1", disabled = false } = {}) {
  return {
    value,
    disabled,
    dataset: { entryId },
  };
}

function setupController({ selects = [], hiddenEntryIds = ["entry-1"] } = {}) {
  const fetches = [];
  const renderedStreams = [];
  const consoleErrors = [];

  class FakeFormData {
    constructor() {
      this.entries = [];
    }

    append(key, value) {
      this.entries.push([key, String(value)]);
    }
  }

  const documentStub = {
    listeners: new Map(),
    addEventListener(type, fn) {
      this.listeners.set(type, fn);
    },
    removeEventListener(type) {
      this.listeners.delete(type);
    },
    querySelector(selector) {
      if (selector === 'meta[name="csrf-token"]') {
        return { content: "csrf-test-token" };
      }
      return null;
    },
  };

  const fetchStub = (url, options) => {
    let resolvePromise;
    let rejectPromise;
    const promise = new Promise((resolve, reject) => {
      resolvePromise = resolve;
      rejectPromise = reject;
    });
    fetches.push({
      url,
      options,
      resolve: resolvePromise,
      reject: rejectPromise,
    });
    return promise;
  };

  const context = vm.createContext({
    Controller: class {},
    document: documentStub,
    FormData: FakeFormData,
    fetch: fetchStub,
    Turbo: {
      renderStreamMessage(html) {
        renderedStreams.push(html);
      },
    },
    console: {
      error(...args) {
        consoleErrors.push(args);
      },
    },
    clearTimeout() {},
  });
  vm.runInContext(source, context);

  const instance = new context.CategorizeController();
  instance.assignEntryUrlValue = "/categorize/assign_entry";
  instance.positionValue = 3;
  instance.hasCreateRuleCheckboxTarget = false;
  instance.hasRuleDetailsTarget = false;
  instance.element = {
    querySelectorAll(selector) {
      if (selector === 'select[data-action*="categorize#assignEntry"]') {
        return selects;
      }
      if (selector === "input[name='all_entry_ids[]']") {
        return hiddenEntryIds.map((value) => ({ value }));
      }
      return [];
    },
  };

  return { instance, fetches, renderedStreams, consoleErrors };
}

test("connect replays assignEntry once for pre-selected selects and skips empty selects", async () => {
  const preselected = createSelect({ value: "cat-42", entryId: "entry-1" });
  const empty = createSelect({ value: "", entryId: "entry-2" });
  const { instance, fetches, renderedStreams } = setupController({
    selects: [preselected, empty],
    hiddenEntryIds: ["entry-1", "entry-2"],
  });

  instance.connect();

  assert.equal(fetches.length, 1);
  assert.equal(fetches[0].url, "/categorize/assign_entry");
  assert.equal(fetches[0].options.method, "PATCH");
  assert.equal(preselected.disabled, true);
  assert.equal(preselected.dataset.assigning, "true");
  assert.equal(empty.disabled, false);
  assert.equal(empty.dataset.assigning, undefined);

  fetches[0].resolve({ ok: true, text: async () => "<turbo-stream></turbo-stream>" });
  await flush();

  assert.deepEqual(renderedStreams, ["<turbo-stream></turbo-stream>"]);
  assert.equal(preselected.disabled, false);
  assert.equal(preselected.dataset.assigning, undefined);
});

test("assignEntry ignores duplicate calls while a PATCH is in flight", async () => {
  const select = createSelect({ value: "cat-7", entryId: "entry-9" });
  const { instance, fetches } = setupController({ selects: [] });

  instance.assignEntry({ target: select });
  instance.assignEntry({ target: select });

  assert.equal(fetches.length, 1);
  assert.equal(select.disabled, true);
  assert.equal(select.dataset.assigning, "true");

  fetches[0].resolve({ ok: true, text: async () => "" });
  await flush();

  assert.equal(select.disabled, false);
  assert.equal(select.dataset.assigning, undefined);
});

test("assignEntry resets value and re-enables select on rejected or non-ok PATCH", async () => {
  const select = createSelect({ value: "cat-9", entryId: "entry-5" });
  const { instance, fetches, consoleErrors } = setupController({ selects: [] });

  instance.assignEntry({ target: select });
  fetches[0].reject(new Error("network down"));
  await flush();

  assert.equal(select.value, "");
  assert.equal(select.disabled, false);
  assert.equal(select.dataset.assigning, undefined);
  assert.equal(consoleErrors.length, 1);

  select.value = "cat-10";
  instance.assignEntry({ target: select });
  fetches[1].resolve({ ok: false, statusText: "Unprocessable Entity" });
  await flush();

  assert.equal(select.value, "");
  assert.equal(select.disabled, false);
  assert.equal(select.dataset.assigning, undefined);
  assert.equal(consoleErrors.length, 2);
});
