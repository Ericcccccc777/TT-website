// Each illustration doubles as a readable, three-part guide when JavaScript is unavailable.
for (const guide of document.querySelectorAll("[data-sp-guide]")) {
  const controls = guide.querySelector("[data-sp-controls]");
  const buttons = [...controls.querySelectorAll("[data-sp-step]")];
  const panels = [...guide.querySelectorAll("[data-sp-panel]")];
  const pick = guide.querySelector("[data-sp-pick]");

  function select(index) {
    guide.dataset.stage = String(index);
    panels.forEach((panel, i) => { panel.hidden = i !== index; });
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
    if (pick) pick.hidden = index !== 0;
  }

  buttons.forEach((button, i) => button.addEventListener("click", () => select(i)));
  if (pick) {
    const canvas = pick.querySelector("canvas");
    const ink = canvas.getContext("2d");
    pick.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0 || !ink) return;
      const scale = window.devicePixelRatio || 1;
      canvas.width = Math.round(pick.clientWidth * scale);
      canvas.height = Math.round(pick.clientHeight * scale);
      ink.setTransform(scale, 0, 0, scale, 0, 0);
      ink.strokeStyle = "#a73724"; ink.lineWidth = 2.5; ink.lineCap = "round";
      ink.beginPath(); ink.moveTo(event.offsetX, event.offsetY);
      pick.setPointerCapture(event.pointerId);
    });
    pick.addEventListener("pointermove", event => {
      if (!pick.hasPointerCapture(event.pointerId) || !ink) return;
      ink.lineTo(event.offsetX, event.offsetY); ink.stroke();
      ink.beginPath(); ink.moveTo(event.offsetX, event.offsetY);
    });
    pick.addEventListener("lostpointercapture", () => ink?.clearRect(0, 0, canvas.width, canvas.height));
    pick.addEventListener("click", () => {
      select(1);
      buttons[1].focus({preventScroll: true});
    });
  }
  panels.forEach((panel, i) => {
    const next = panel.querySelector("[data-sp-next]");
    if (!next) return;
    next.hidden = false;
    next.addEventListener("click", () => {
      const target = (i + 1) % panels.length;
      select(target);
      buttons[target].focus({preventScroll: true});
    });
  });
  controls.hidden = false;
  select(0);
}
