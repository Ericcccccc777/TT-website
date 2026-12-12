// 账号页:三步登录的小样,翻到哪一步才把要点的按钮圈出来(同下载页,只一次)。减少动态效果时直接画好。
const steps = document.querySelector("[data-acct-steps]");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
if (steps && !reduce && "IntersectionObserver" in window) {
  steps.classList.add("anim");
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }), { threshold: 0.45 });
  steps.querySelectorAll(".stp").forEach((li) => io.observe(li));
}
