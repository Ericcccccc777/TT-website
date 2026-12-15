const root = document.querySelector("[data-invite]");
const steps = [...root.querySelectorAll("[data-delivery]")];
const stamps = [...root.querySelectorAll(".postmarks .ava")];
const faces = [...root.querySelectorAll("[data-face]")];
const reset = root.querySelector("[data-reset]");
const note = root.querySelector(".letter-body");
const caption = root.querySelector("[data-caption]");
const letters = [...root.querySelector("#letters").content.children];
let letter = 0;
function choose(index) {
  faces.forEach((face,i) => {
    face.setAttribute("aria-pressed",String(index === i));
    stamps[i].hidden = index !== i;
  });
}
function display(index, focus=true) {
  steps.forEach((step,i) => step.hidden = i !== index);
  caption.textContent = steps[index].dataset.title;
  note.hidden = index !== 3;
  reset.hidden = !index;
  if (!note.hidden) {
    note.querySelector("q").textContent = letters[letter].textContent;
    note.querySelector(".souvenir").style.setProperty("--gift", ["0% 100%","66.666% 100%","0% 0%"][letter]);
    letter = (letter+1) % letters.length;
  }
  if (focus) {
    steps[index].querySelector("[data-advance]").focus({preventScroll:true});
    if (!matchMedia("(prefers-reduced-motion:reduce)").matches) {
      root.querySelector(".airmail").animate([{transform:"translateY(12px) rotate(3deg)"},{transform:"translateY(-8px) rotate(-6deg)"},{transform:"rotate(-3deg)"}],{duration:440});
    }
  }
}
root.querySelector(".faces").hidden=false;
root.querySelector(".airmail").setAttribute("aria-live","polite");
faces.forEach((b,i)=>b.addEventListener("click",()=>choose(i)));
steps.forEach((step,i)=>{
  const b=step.querySelector("[data-advance]");
  b.hidden=false;
  b.addEventListener("click",()=>display(Math.min(i+1,steps.length-1)));
});
reset.addEventListener("click",()=>{letter=0; display(0);});
choose(0);
display(0,false);
