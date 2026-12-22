// Illustrative gross profit in integer pence. Retain fractions until the final monetary rounding.
export function scenario(missed, reach, closing, marginPence, fee) {
  const valid = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
  if (!valid(missed, 10000) || !valid(reach, 100) || !valid(closing, 100)
      || !valid(marginPence, 100000000) || ![0, 299, 599, 999].includes(fee)) return null;

  const buyers = missed * reach / 100;
  const deals = missed * reach * closing / 10000;
  const gross = Number((BigInt(missed * reach * closing) * BigInt(marginPence) + 5000n) / 10000n);
  const breakEven = fee === 0 ? 0 : marginPence ? Math.ceil(fee * 100 / marginPence) : null;
  return { buyers, deals, gross, net: gross - fee * 100, breakEven };
}

function preview() {
  const label = document.getElementById("sample-label");
  const body = document.getElementById("sample-copy");
  const next = document.getElementById("sample-next");
  const bars = document.querySelectorAll(".segments i");
  const steps = [
    [label.textContent, body.textContent, "Preview reply"],
    ["Template · Review needed", "“Thanks for asking. I’ll check the coupé is available. Would you prefer Saturday morning or afternoon?”", "View next step"],
    ["Reminder · Tomorrow at 09:00", "Check the keys and the diary. Confirm a time with the buyer, then log the contact. Nothing has been sent.", "Replay enquiry"],
  ];
  let position = 0;
  next.hidden = false;
  next.addEventListener("click", () => {
    position = (position + 1) % steps.length;
    const [title, copy, prompt] = steps[position];
    label.textContent = title;
    body.textContent = copy;
    next.firstChild.textContent = prompt + " ";
    bars.forEach((bar, i) => bar.classList.toggle("current", i === position));
  });
}

function calculator() {
  const get = id => document.getElementById(id);
  const section = get("scenario");
  const missed = get("missed"), reach = get("reach"), close = get("close-rate");
  const margin = get("margin"), fee = get("fee"), save = get("save-estimate");
  const format = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const money = pence => format.format(pence / 100);
  const show = (key, text) => { get(key).textContent = text; };
  const update = () => {
    show("reach-out", reach.value + "%");
    show("close-out", close.value);
    const value = scenario(missed.valueAsNumber, reach.valueAsNumber, close.valueAsNumber,
      Math.round(margin.valueAsNumber * 100), Number(fee.value));
    const invalid = !value || !margin.validity.valid || !missed.validity.valid;
    save.disabled = invalid;
    get("net").classList.toggle("negative", !invalid && value.net < 0);
    if (invalid) {
      for (const key of ["net", "buyers", "deals", "gross", "break-even"]) show(key, "—");
      show("calculation", "Use 0–10,000 whole enquiries and £0–1,000,000 profit per sale, to the nearest penny.");
      return;
    }
    show("net", money(value.net));
    show("buyers", value.buyers.toLocaleString("en-GB"));
    show("deals", value.deals.toLocaleString("en-GB", { maximumFractionDigits: 4 }));
    show("gross", money(value.gross));
    show("break-even", value.breakEven ?? "No positive margin");
    show("calculation", missed.value + " × " + reach.value + "% × " + close.value + "% × "
      + money(Math.round(margin.valueAsNumber * 100)) + " − " + money(Number(fee.value) * 100));
  };
  for (const link of document.querySelectorAll("[data-plan-fee]")) {
    link.addEventListener("click", event => {
      if (event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
      fee.value = link.dataset.planFee;
      update();
    });
  }
  section.addEventListener("input", update);
  section.addEventListener("change", update);
  get("reset-estimate").addEventListener("click", () => {
    for (const el of [missed, reach, close, margin]) el.value = el.defaultValue;
    fee.selectedIndex = 0;
    update();
  });
  save.addEventListener("click", () => {
    update();
    if (save.disabled) return;
    const text = [
      "LeadRevive Drive | Illustrative monthly scenario", "",
      "Unanswered enquiries   " + missed.value,
      "Share reached   " + reach.value + "%",
      "Additional sales rate   " + close.value + "%",
      "Gross profit per sale   £" + margin.value,
      "Fee   " + fee.selectedOptions[0].textContent,
      "Additional sales   " + get("deals").textContent,
      "Gross profit before fee   " + get("gross").textContent,
      "After fee   " + get("calculation").textContent + " = " + get("net").textContent,
      "Whole sales to cover fee   " + get("break-even").textContent, "",
      "Assumptions only. Before staff time, VAT and other costs. No measured uplift or promised return.",
      "Pilot information   hello@leadrevive.uk"
    ].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    a.download = "LeadRevive-scenario.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  update();
  section.hidden = false;
}

// Both Pages projects publish the same branch alias. Deployment hashes are
// independent, so link only named previews to their matching fictional demo.
export function dealerDemo(hostname) {
  const branch = /^([a-z0-9][a-z0-9-]{0,61}[a-z0-9])\.leadrevive-site\.pages\.dev$/.exec(hostname)?.[1];
  if (!branch || /^[a-f0-9]{8,}$/i.test(branch)) return "https://app.leadrevive.uk/?demo";
  return "https://" + branch + ".leadrevive-app.pages.dev/?demo";
}

if (typeof document !== "undefined") {
  for (const link of document.querySelectorAll('a[href="https://app.leadrevive.uk/?demo"]')) {
    link.href = dealerDemo(window.location.hostname);
  }
  const desk = document.getElementById("desk-options");
  if (desk) {
    const buttons = Array.from(desk.querySelectorAll("button"));
    const views = document.querySelectorAll("#desk-detail article");
    if (buttons.length && buttons.length === views.length) {
      buttons.forEach((button, index) => button.addEventListener("click", () => {
        buttons.forEach((item, i) => {
          item.setAttribute("aria-pressed", String(i === index));
          views[i].hidden = i !== index;
        });
      }));
      desk.hidden = false;
    }
  }
  if (document.getElementById("sample-next")) preview();
  if (document.getElementById("scenario")) calculator();
}

const application = typeof document !== "undefined" && document.getElementById("application");
if (application) {
  const volume = document.getElementById("volume");
  const priority = document.getElementById("priority");
  const link = document.getElementById("apply");
  const draft = document.getElementById("draft-body");
  const copy = document.getElementById("copy-draft");
  const status = document.getElementById("copy-status");
  const fit = document.getElementById("pilot-fit");
  function prepareEmail() {
    const body = [
      "Hello LeadRevive,", "", "I'd like to apply for the Drive pilot.",
      "Dealership name: [add name]",
      "Monthly vehicle enquiries: " + volume.value,
      "Priority: " + priority.value, "", "Please send the next steps."
    ].join("\r\n");
    const notes = [];
    if (volume.value !== "Up to 100" && volume.value !== "Unsure") {
      notes.push("Your estimate exceeds the Essential allowance of 100 enquiries a month. We’ll discuss volume before you decide.");
    }
    if (["Callback reminders", "Test drive bookings"].includes(priority.value)) {
      notes.push("Scheduling is available to explore in the Growth walkthrough. The Essential pilot excludes it.");
    }
    fit.textContent = notes.join(" ");
    draft.value = body;
    status.textContent = "";
    link.href = "mailto:hello@leadrevive.uk?subject=Drive%20pilot%20application&body=" + encodeURIComponent(body);
  }
  copy.addEventListener("click", async () => {
    const text = draft.value;
    copy.disabled = true;
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = text === draft.value
        ? "Copied. Paste into your email and add your dealership name."
        : "Your selections changed. Copy the updated draft again.";
    } catch {
      draft.focus();
      draft.select();
      status.textContent = "The text is selected. Use Copy on your device.";
    } finally {
      copy.disabled = false;
    }
  });
  document.getElementById("draft-preview").hidden = false;
  application.addEventListener("change", prepareEmail);
  window.addEventListener("pageshow", prepareEmail);
  prepareEmail();
  application.hidden = false;
}
