
const search=document.querySelector(".find-faq");
const matches=[...document.querySelectorAll(".faq details")];
const input=search.querySelector("input");
search.hidden=false;
input.addEventListener("input",()=>{
  const term=input.value.trim().toLocaleLowerCase();
  let count=0;
  for (const item of matches) {
    item.hidden=!item.textContent.toLocaleLowerCase().includes(term);
    if(!item.hidden) count++;
  }
  document.querySelector("[data-no-match]").hidden=count>0;
});
