const shelf=document.querySelector(".shelf");
const chapters=[...document.querySelectorAll("[data-chapter]")];
const links=[...shelf.querySelectorAll("a")];
function reveal(jump) {
  const target=document.getElementById(location.hash.slice(1));
  const index=chapters.findIndex(chapter=>chapter.contains(target));
  chapters.forEach((chapter,i)=>{
    chapter.hidden=i!==Math.max(0,index);
    if(chapter.hidden) links[i].removeAttribute("aria-current");
    else links[i].setAttribute("aria-current","true");
  });
  if(jump && index>=0) target.scrollIntoView({block:"start",behavior:"instant"});
}
addEventListener("hashchange",()=>reveal(true));
reveal(Boolean(location.hash));
