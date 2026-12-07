import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const source = (
  await readFile(
    new URL("../../app/javascript/controllers/transfer_match_controller.js", import.meta.url),
    "utf8",
  )
)
  .replace(/^import .*;\n/m, "")
  .replace(
    "export default class extends Controller",
    "globalThis.TransferMatchController = class extends Controller",
  );

function makeClassList(initial = []) {
  const classes = new Set(initial);
  return {
    toggle(name, force) {
      if (force) {
        classes.add(name);
      } else {
        classes.delete(name);
      }
    },
    contains(name) {
      return classes.has(name);
    },
  };
}

function makeButton() {
  const listeners = new Map();
  return {
    disabled: true,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatch(type, detail) {
      let prevented = false;
      const event = {
        detail,
        preventDefault() {
          prevented = true;
        },
      };
      for (const fn of listeners.get(type) ?? []) {
        fn(event);
      }
      return prevented;
    },
  };
}

function setupTransferMatch({ methodValue = "existing" } = {}) {
  const context = vm.createContext({ Controller: class {} });
  vm.runInContext(source, context);

  const instance = new context.TransferMatchController();
  instance.hasMethodTarget = true;
  instance.methodTarget = { value: methodValue };
  instance.newSelectTarget = { classList: makeClassList(["hidden"]) };
  instance.existingSelectTarget = { classList: makeClassList([]) };
  const submit = makeButton();

  return { instance, submit };
}

test("submitTargetConnected unlocks submit button and protects against disabled morphs", () => {
  const { instance, submit } = setupTransferMatch();

  instance.submitTargetConnected(submit);
  assert.equal(submit.disabled, false);
  assert.equal(submit.dispatch("turbo:before-morph-attribute", { attributeName: "disabled" }), true);
  assert.equal(submit.dispatch("turbo:before-morph-attribute", { attributeName: "class" }), false);

  instance.submitTargetDisconnected(submit);
  assert.equal(submit.dispatch("turbo:before-morph-attribute", { attributeName: "disabled" }), false);
});

test("connect reconciles pre-connect method change to new", () => {
  const { instance } = setupTransferMatch({ methodValue: "new" });

  instance.connect();

  assert.equal(instance.newSelectTarget.classList.contains("hidden"), false);
  assert.equal(instance.existingSelectTarget.classList.contains("hidden"), true);
});

test("update toggles visibility between existing and new sub-forms", () => {
  const { instance } = setupTransferMatch({ methodValue: "existing" });
  instance.connect();

  assert.equal(instance.newSelectTarget.classList.contains("hidden"), true);
  assert.equal(instance.existingSelectTarget.classList.contains("hidden"), false);

  instance.update({ target: { value: "new" } });
  assert.equal(instance.newSelectTarget.classList.contains("hidden"), false);
  assert.equal(instance.existingSelectTarget.classList.contains("hidden"), true);

  instance.update({ target: { value: "existing" } });
  assert.equal(instance.newSelectTarget.classList.contains("hidden"), true);
  assert.equal(instance.existingSelectTarget.classList.contains("hidden"), false);
});
