(() => {
  "use strict";

  const landing = document.getElementById("landingPortal");
  if (!landing) return;

  const slides = [...landing.querySelectorAll(".cg-slide")];
  const dots = [...landing.querySelectorAll(".cg-dot")];
  const navLinks = [...document.querySelectorAll(".cg-portal-navbar-links a")];
  const backLink = document.getElementById("portalBackLink");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let activeSlide = Math.max(0, slides.findIndex(slide => slide.classList.contains("active")));
  let autoAdvance;

  function showSlide(index) {
    if (!slides.length) return;
    activeSlide = (index + slides.length) % slides.length;
    slides.forEach((slide, slideIndex) => {
      const active = slideIndex === activeSlide;
      slide.classList.toggle("active", active);
      slide.setAttribute("aria-hidden", String(!active));
      if (active) landing.setAttribute("aria-labelledby", slide.querySelector(".cg-slide-title").id);
    });
    dots.forEach((dot, dotIndex) => {
      const active = dotIndex === activeSlide;
      dot.classList.toggle("active", active);
      dot.setAttribute("aria-pressed", String(active));
    });
  }

  function stopAutoAdvance() {
    window.clearInterval(autoAdvance);
  }

  function startAutoAdvance() {
    stopAutoAdvance();
    if (!reducedMotion && slides.length > 1) {
      autoAdvance = window.setInterval(() => showSlide(activeSlide + 1), 7000);
    }
  }

  landing.querySelector("[data-slide-prev]")?.addEventListener("click", () => {
    showSlide(activeSlide - 1);
    startAutoAdvance();
  });
  landing.querySelector("[data-slide-next]")?.addEventListener("click", () => {
    showSlide(activeSlide + 1);
    startAutoAdvance();
  });
  dots.forEach((dot, index) => {
    dot.addEventListener("click", () => {
      showSlide(index);
      startAutoAdvance();
    });
  });
  landing.addEventListener("mouseenter", stopAutoAdvance);
  landing.addEventListener("mouseleave", startAutoAdvance);
  landing.addEventListener("focusin", stopAutoAdvance);
  landing.addEventListener("focusout", event => {
    if (!landing.contains(event.relatedTarget)) startAutoAdvance();
  });

  function syncCurrentPortal() {
    const currentPortal = window.location.hash.slice(1);
    navLinks.forEach(link => {
      if (link.hash.slice(1) === currentPortal) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  }

  backLink?.addEventListener("click", event => {
    event.preventDefault();
    window.dispatchEvent(new CustomEvent("civicguard:portalhome"));
  });
  window.addEventListener("hashchange", syncCurrentPortal);
  window.addEventListener("civicguard:portalhome", syncCurrentPortal);
  showSlide(activeSlide);
  startAutoAdvance();
  syncCurrentPortal();
})();
