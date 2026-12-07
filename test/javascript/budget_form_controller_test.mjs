import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const source = (
  await readFile(
    new URL("../../app/javascript/controllers/budget_form_controller.js", import.meta.url),
    "utf8",
  )
)
  .replace(/^import .*;\n/m, "")
  .replace(
    "export default class extends Controller",
    "globalThis.BudgetFormController = class extends Controller",
  );

function makeElement(extra = {}) {
  const listeners = new Map();
  return {
    disabled: true,
    ...extra,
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

function setupBudgetForm({
  checked = false,
  defaultChecked = false,
  incomeValue = "",
  incomeDefault = "",
  spendingValue = "",
  spendingDefault = "",
} = {}) {
  const context = vm.createContext({ Controller: class {} });
  vm.runInContext(source, context);

  const incomeInput = {
    id: "budget_expected_income",
    value: incomeValue,
    defaultValue: incomeDefault,
  };
  const spendingInput = {
    id: "budget_budgeted_spending",
    value: spendingValue,
    defaultValue: spendingDefault,
  };
  const autoFill = makeElement({
    checked,
    defaultChecked,
    dataset: {
      budgetFormIncomeParam: JSON.stringify({
        key: "budget_expected_income",
        value: "5000.00",
      }),
      budgetFormSpendingParam: JSON.stringify({
        key: "budget_budgeted_spending",
        value: "3200.00",
      }),
    },
  });
  const submit = makeElement();

  const instance = new context.BudgetFormController();
  instance.hasAutoFillTarget = true;
  instance.autoFillTarget = autoFill;
  instance.element = {
    querySelector(selector) {
      if (selector === 'input[id="budget_expected_income"]') return incomeInput;
      if (selector === 'input[id="budget_budgeted_spending"]') return spendingInput;
      return null;
    },
  };

  return { instance, autoFill, submit, incomeInput, spendingInput };
}

test("target callbacks enable autoFill and submit buttons and guard disabled morphs", () => {
  const { instance, autoFill, submit } = setupBudgetForm();

  instance.autoFillTargetConnected(autoFill);
  instance.submitTargetConnected(submit);

  assert.equal(autoFill.disabled, false);
  assert.equal(submit.disabled, false);
  assert.equal(autoFill.dispatch("turbo:before-morph-attribute", { attributeName: "disabled" }), true);
  assert.equal(submit.dispatch("turbo:before-morph-attribute", { attributeName: "disabled" }), true);
  assert.equal(submit.dispatch("turbo:before-morph-attribute", { attributeName: "class" }), false);

  instance.autoFillTargetDisconnected(autoFill);
  instance.submitTargetDisconnected(submit);

  assert.equal(autoFill.dispatch("turbo:before-morph-attribute", { attributeName: "disabled" }), false);
  assert.equal(submit.dispatch("turbo:before-morph-attribute", { attributeName: "disabled" }), false);
});

test("connect reconciles pre-connect auto-fill check without overwriting user-edited fields", () => {
  const { instance, incomeInput, spendingInput } = setupBudgetForm({
    checked: true,
    defaultChecked: false,
    incomeValue: "6500.00",
    incomeDefault: "",
    spendingValue: "",
    spendingDefault: "",
  });

  instance.connect();

  assert.equal(incomeInput.value, "6500.00");
  assert.equal(spendingInput.value, "3200.00");
});

test("connect reconciles pre-connect uncheck by clearing untouched fields only", () => {
  const { instance, incomeInput, spendingInput } = setupBudgetForm({
    checked: false,
    defaultChecked: true,
    incomeValue: "5000.00",
    incomeDefault: "5000.00",
    spendingValue: "2900.00",
    spendingDefault: "3200.00",
  });

  instance.connect();

  assert.equal(incomeInput.value, "");
  assert.equal(spendingInput.value, "2900.00");
});

test("toggleAutoFill overwrites both fields interactively after connect", () => {
  const { instance, incomeInput, spendingInput } = setupBudgetForm({
    incomeValue: "100.00",
    incomeDefault: "",
    spendingValue: "200.00",
    spendingDefault: "",
  });

  const params = {
    income: { key: "budget_expected_income", value: "5000.00" },
    spending: { key: "budget_budgeted_spending", value: "3200.00" },
  };

  instance.toggleAutoFill({ target: { checked: true }, params });
  assert.equal(incomeInput.value, "5000.00");
  assert.equal(spendingInput.value, "3200.00");

  instance.toggleAutoFill({ target: { checked: false }, params });
  assert.equal(incomeInput.value, "");
  assert.equal(spendingInput.value, "");
});
