import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

function makeTarget() {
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
    dispatchMorph(attributeName) {
      let prevented = false;
      const event = {
        detail: { attributeName },
        preventDefault() {
          prevented = true;
        },
      };
      for (const fn of listeners.get("turbo:before-morph-attribute") ?? []) {
        fn(event);
      }
      return prevented;
    },
  };
}

async function loadControllerClass(filename) {
  const raw = await readFile(
    new URL(`../../app/javascript/controllers/${filename}`, import.meta.url),
    "utf8",
  );
  const transformed = raw
    .replace(/^import[\s\S]*?from\s+["'][^"']+["'];?\n/gm, "")
    .replace(
      /export default class extends \w+/,
      "globalThis.TargetController = class extends Controller",
    );
  const context = vm.createContext({
    Controller: class { abortConditionalMediation() {} },
    window: {},
    navigator: {},
    AbortController: class {
      abort() {}
    },
  });
  vm.runInContext(transformed, context);
  return context.TargetController;
}

const TARGET_CALLBACK_CONTROLLERS = [
  { file: "admin_sso_form_controller.js", target: "copyButton" },
  { file: "ai_prompt_form_controller.js", target: "submit" },
  { file: "budget_form_controller.js", target: "autoFill" },
  { file: "budget_form_controller.js", target: "submit" },
  { file: "cost_basis_form_controller.js", target: "submit" },
  { file: "enable_banking_country_controller.js", target: "submit" },
  { file: "text_download_controller.js", target: "button" },
  { file: "transfer_match_controller.js", target: "submit" },
  { file: "webauthn_registration_controller.js", target: "submit" },
];

for (const { file, target } of TARGET_CALLBACK_CONTROLLERS) {
  test(`${file} (${target}) preserves enabled state across disabled morphs and cleans up on disconnect`, async () => {
    const ControllerClass = await loadControllerClass(file);
    const instance = new ControllerClass();
    const control = makeTarget();

    instance[`${target}TargetConnected`](control);

    assert.equal(control.disabled, false);
    assert.equal(control.dispatchMorph("disabled"), true);
    assert.equal(control.dispatchMorph("class"), false);

    instance[`${target}TargetDisconnected`](control);

    assert.equal(control.dispatchMorph("disabled"), false);
  });
}

test("webauthn_authentication_controller.js preserves enabled state across disabled morphs and cleans up on disconnect", async () => {
  const ControllerClass = await loadControllerClass("webauthn_authentication_controller.js");
  const instance = new ControllerClass();
  const button = makeTarget();

  instance.hasButtonTarget = true;
  instance.buttonTarget = button;
  instance.conditionalValue = false;

  instance.connect();

  assert.equal(button.disabled, false);
  assert.equal(button.dispatchMorph("disabled"), true);
  assert.equal(button.dispatchMorph("class"), false);

  instance.disconnect();

  assert.equal(button.disabled, true);
  assert.equal(button.dispatchMorph("disabled"), false);
});
