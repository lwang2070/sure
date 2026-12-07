require "application_system_test_case"

class BudgetFormTest < ApplicationSystemTestCase
  include EntriesTestHelper

  setup do
    sign_in users(:family_admin)
  end

  test "unlocks auto-fill and submit on connect and reconciles pre-connect toggle without overwriting edited fields" do
    budget = budgets(:one)
    last_month = budget.start_date - 1.month
    create_transaction(amount: -5000, account: accounts(:depository), date: last_month + 5.days, name: "Salary")
    create_transaction(amount: 1200, account: accounts(:depository), date: last_month + 6.days, name: "Rent")

    visit edit_budget_path(budget)

    assert_selector "input#auto_fill[data-budget-form-target='autoFill']:not([disabled])"
    assert_selector "button[type='submit'][data-budget-form-target='submit']:not([disabled])"

    page.execute_script(<<~JS)
      const form = document.querySelector("form[data-controller='budget-form']");
      form.removeAttribute("data-controller");
    JS
    wait_until do
      page.evaluate_script(<<~JS)
        (() => {
          const form = document.querySelector("form:has(input#auto_fill)");
          return window.Stimulus.getControllerForElementAndIdentifier(form, "budget-form") === null;
        })()
      JS
    end

    page.execute_script(<<~JS)
      const form = document.querySelector("form:has(input#auto_fill)");
      const toggle = document.getElementById("auto_fill");
      const income = document.getElementById("budget_expected_income");
      const spending = document.getElementById("budget_budgeted_spending");

      income.defaultValue = "";
      income.value = "7777.00";
      spending.defaultValue = "";
      spending.value = "";

      toggle.defaultChecked = false;
      toggle.checked = true;
      toggle.disabled = true;
      form.querySelector("button[type='submit']").disabled = true;

      form.setAttribute("data-controller", "budget-form");
    JS

    assert_selector "input#auto_fill:not([disabled])"
    assert_selector "button[type='submit'][data-budget-form-target='submit']:not([disabled])"
    assert_equal "7777.00", find("input#budget_expected_income").value
    assert_equal format("%.2f", budget.estimated_spending), find("input#budget_budgeted_spending").value
  end
end
