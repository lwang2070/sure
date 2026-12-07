require "application_system_test_case"

class TransferMatchTest < ApplicationSystemTestCase
  include EntriesTestHelper

  setup do
    sign_in users(:family_admin)
  end

  test "unlocks submit on connect and reconciles pre-connect method change to new" do
    outflow = create_transaction(amount: 100, account: accounts(:depository))
    create_transaction(amount: -100, account: accounts(:investment), name: "Matching inflow")

    visit new_transaction_transfer_match_path(outflow)

    assert_selector "form[data-controller='transfer-match'] button[type='submit'][data-transfer-match-target='submit']:not([disabled])"
    assert_selector "[data-transfer-match-target='existingSelect']:not(.hidden)"
    assert_selector "[data-transfer-match-target='newSelect'].hidden", visible: :all

    page.execute_script(<<~JS)
      const form = document.querySelector("form[data-controller='transfer-match']");
      form.removeAttribute("data-controller");
    JS
    wait_until do
      page.evaluate_script(<<~JS)
        (() => {
          const form = document.querySelector("form:has([data-transfer-match-target='method'])");
          return window.Stimulus.getControllerForElementAndIdentifier(form, "transfer-match") === null;
        })()
      JS
    end

    page.execute_script(<<~JS)
      const form = document.querySelector("form:has([data-transfer-match-target='method'])");
      const methodSelect = form.querySelector("[data-transfer-match-target='method']");
      const submit = form.querySelector("button[type='submit'][data-transfer-match-target='submit']");
      submit.disabled = true;
      methodSelect.value = "new";
      form.setAttribute("data-controller", "transfer-match");
    JS

    assert_selector "form[data-controller='transfer-match'] button[type='submit'][data-transfer-match-target='submit']:not([disabled])"
    assert_selector "[data-transfer-match-target='existingSelect'].hidden", visible: :all
    assert_selector "[data-transfer-match-target='newSelect']:not(.hidden)"
  end
end
