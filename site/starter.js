(() => {
  const boxes = Array.from(document.querySelectorAll(".checklist input"));
  const progress = document.querySelector(".checklist progress");
  const again = document.getElementById("again");
  function render() {
    const done = boxes.filter(box => box.checked).length;
    document.getElementById("ticked").textContent = done + " of " + boxes.length + " complete";
    progress.max = boxes.length;
    progress.value = done;
    progress.hidden = again.hidden = false;
  }
  boxes.forEach(box => box.addEventListener("change", render));
  again.addEventListener("click", () => {
    boxes.forEach(box => { box.checked = false; });
    render();
    boxes[0].focus();
  });
  render();
})();
