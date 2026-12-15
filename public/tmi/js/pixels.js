const pad=document.querySelector("[data-pad]");
const grid=pad.querySelector(".pixel-grid");
const rows=["000000000","011101110","111111111","111111111","011111110","001111100","000111000","000010000","000000000"];
for (const [r,row] of rows.entries()) {
  for (const [c,bit] of [...row].entries()) {
    const button=document.createElement("button");
    button.type="button";
    button.setAttribute("aria-label",`${grid.dataset.label} ${r+1}, ${c+1}`);
    button.setAttribute("aria-pressed",String(bit==="1"));
    button.tabIndex=r===4&&c===4 ? 0:-1;
    grid.append(button);
  }
}
function toggle(b) { b.setAttribute("aria-pressed",String(b.getAttribute("aria-pressed")!=="true")); }
grid.addEventListener("click",e=>{if(e.target.matches("button")) toggle(e.target);});
grid.addEventListener("keydown",e=>{
  const offset={ArrowUp:-9,ArrowDown:9,ArrowLeft:-1,ArrowRight:1}[e.key];
  if (!offset) return;
  e.preventDefault();
  const next=grid.children[[...grid.children].indexOf(e.target)+offset];
  next?.focus();
});
grid.addEventListener("focusin",e=>{
  for (const b of grid.children) b.tabIndex=b===e.target?0:-1;
});
pad.querySelector(".btn").addEventListener("click",()=>{
  for(const b of grid.children) b.setAttribute("aria-pressed","false");
});
pad.hidden=false;
