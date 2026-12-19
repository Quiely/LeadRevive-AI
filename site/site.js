(() => {
  "use strict";

  const tabList = document.getElementById("division-tabs");
  if (!tabList) return;

  const tabs = Array.from(tabList.querySelectorAll("button[data-plan]"));
  const panels = tabs.map(tab =>
    document.getElementById(`${tab.dataset.plan}-plans`)
  );

  // Leave every membership visible if the expected markup is incomplete.
  if (tabs.length !== 3 || panels.some(panel => !panel)) return;

  tabList.setAttribute("role", "tablist");
  tabList.setAttribute("aria-label", "Choose a membership division");

  tabs.forEach((tab, index) => {
    const panel = panels[index];

    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panel.id);

    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    panel.tabIndex = 0;
  });

  function selectTab(index, moveFocus = false) {
    if (index < 0 || index >= tabs.length) return;

    tabs.forEach((tab, position) => {
      const selected = position === index;

      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      panels[position].hidden = !selected;
    });

    if (moveFocus) tabs[index].focus();
  }

  function indexFromHash() {
    return panels.findIndex(panel => `#${panel.id}` === window.location.hash);
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => selectTab(index));

    tab.addEventListener("keydown", event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;

      let target;

      switch (event.key) {
        case "ArrowRight":
          target = (index + 1) % tabs.length;
          break;
        case "ArrowLeft":
          target = (index - 1 + tabs.length) % tabs.length;
          break;
        case "Home":
          target = 0;
          break;
        case "End":
          target = tabs.length - 1;
          break;
        default:
          return;
      }

      event.preventDefault();
      selectTab(target, true);
    });
  });

  // Division links remain ordinary in-page links without JavaScript.
  document.querySelectorAll("a[data-division]").forEach(link => {
    link.addEventListener("click", event => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      ) return;

      const index = tabs.findIndex(
        tab => tab.dataset.plan === link.dataset.division
      );

      if (index < 0) return;

      event.preventDefault();
      selectTab(index);

      const hash = `#${panels[index].id}`;

      if (window.location.hash !== hash) {
        window.location.hash = hash;
      }

      tabs[index].focus({ preventScroll: true });
      tabList.scrollIntoView({ block: "start" });
    });
  });

  window.addEventListener("hashchange", () => {
    const index = indexFromHash();
    if (index < 0) return;

    selectTab(index);
    tabList.scrollIntoView({ block: "start" });
  });

  const initialIndex = indexFromHash();
  selectTab(initialIndex < 0 ? 0 : initialIndex);
  tabList.hidden = false;

  if (initialIndex >= 0) {
    tabList.scrollIntoView({ block: "start" });
  }
})();
