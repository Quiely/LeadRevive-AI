// The showroom: choosing a stop moves the view round the car and shows that part of the app.
// Without this script every stop is listed in order.
(() => {
  const tour = document.querySelector(".tour");
  const group = tour.querySelector(".tour-stops");
  const buttons = [...group.querySelectorAll("button")];
  const stops = [...tour.querySelectorAll("article")];
  const show = index => {
    tour.dataset.stop = index;
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
    stops.forEach((stop, i) => { stop.hidden = i !== index; });
  };
  buttons.forEach((button, index) => button.addEventListener("click", () => show(index)));
  group.hidden = false;
  tour.classList.add("ready");
  show(0);
})();
