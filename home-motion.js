"use strict";

(() => {
  const followup = document.querySelector("#home-followup");
  if (!followup) return;

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
  const groups = [...followup.querySelectorAll(".home-band .band-inner")];
  const pending = new Set();
  const running = new Map();
  const delays = new Map();
  const curve = "cubic-bezier(.21,.72,.23,1)";
  let observer;

  function reveal(element, animated) {
    observer?.unobserve(element);
    pending.delete(element);
    if (!animated) return;
    const animation = element.animate(
      [{opacity: .66, transform: "translateY(20px)"}, {opacity: 1, transform: "translateY(0)"}],
      {duration: 580, delay: delays.get(element) ?? 0, easing: curve, fill: "backwards"},
    );
    running.set(element, animation);
    animation.onfinish = animation.oncancel = () => running.delete(element);
  }

  function startReveals() {
    if (reduced.matches || observer || !("IntersectionObserver" in window)) return;
    observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && pending.has(entry.target)) {
          reveal(entry.target, !document.body.classList.contains("comment-mode"));
        }
      }
    }, {rootMargin: "0px 0px -8% 0px"});
    for (const group of groups) {
      const units = [...group.children].flatMap((element) => {
        if (element.matches(".topic-grid, .exhibitor-strip, .reason-list, .news-cards, .participation-grid")) {
          return [...element.children].filter((child) => !child.matches(".topic-extra"));
        }
        return [element];
      });
      units.forEach((unit, index) => {
        delays.set(unit, Math.min(index * 55, 165));
        pending.add(unit);
        observer.observe(unit);
      });
    }
  }

  followup.addEventListener("focusin", (event) => {
    for (const item of pending) {
      if (item.contains(event.target)) reveal(item, false);
    }
    for (const [item, animation] of running) {
      if (item.contains(event.target)) animation.finish();
    }
  });

  let pointerFrame = 0;
  let active = null;
  let pointer = null;

  function resetPointer() {
    cancelAnimationFrame(pointerFrame);
    pointerFrame = 0;
    active?.removeAttribute("data-reacting");
    active = null;
    pointer = null;
  }

  function drawPointer() {
    pointerFrame = 0;
    if (!active || !pointer || document.body.classList.contains("comment-mode")) {
      resetPointer();
      return;
    }
    const box = active.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (pointer.x - box.left) / box.width));
    const y = Math.max(0, Math.min(1, (pointer.y - box.top) / box.height));
    active.style.setProperty("--react-point-x", x * 100 + "%");
    active.style.setProperty("--react-point-y", y * 100 + "%");
    active.style.setProperty("--react-x", (x - .5) * 15 + "px");
    active.style.setProperty("--react-y", (y - .5) * 11 + "px");
    active.style.setProperty("--react-angle", (x - .5) * 9 + "deg");
    active.setAttribute("data-reacting", "");
  }

  followup.addEventListener("pointermove", (event) => {
    if (reduced.matches || !finePointer.matches || event.pointerType !== "mouse") return;
    const target = event.target.closest("[data-react]");
    if (target !== active) resetPointer();
    if (!target) return;
    active = target;
    pointer = {x: event.clientX, y: event.clientY};
    if (!pointerFrame) pointerFrame = requestAnimationFrame(drawPointer);
  }, {passive: true});
  followup.addEventListener("pointerleave", resetPointer);
  window.addEventListener("blur", resetPointer);
  window.addEventListener("scroll", resetPointer, {passive: true});
  document.addEventListener("visibilitychange", resetPointer);
  finePointer.addEventListener("change", resetPointer);
  reduced.addEventListener("change", () => {
    if (!reduced.matches) {
      startReveals();
      return;
    }
    resetPointer();
    observer?.disconnect();
    for (const animation of running.values()) animation.cancel();
    pending.clear();
    delays.clear();
    observer = null;
  });

  const topics = followup.querySelector("#topic-grid");
  const showTopics = topics?.querySelector(".topic-more");
  if (showTopics) {
    const extra = [...topics.querySelectorAll(".topic-extra")];
    for (const card of extra) card.hidden = true;
    showTopics.hidden = false;
    showTopics.addEventListener("click", () => {
      showTopics.hidden = true;
      topics.classList.add("is-expanded");
      for (const card of extra) card.hidden = false;
      extra[0].tabIndex = -1;
      extra[0].focus({preventScroll: true});
    });
  }

  const schedule = followup.querySelector("#program-days");
  const days = schedule?.querySelector(".schedule-switch");
  if (days) {
    const panels = [...schedule.querySelectorAll(".schedule-day")];
    const controls = schedule.querySelector(".schedule-controls");
    const steps = [...controls.querySelectorAll("[data-schedule-step]")];
    let visibleTrack;

    function updateControls() {
      const remaining = visibleTrack.scrollWidth - visibleTrack.clientWidth - visibleTrack.scrollLeft;
      steps[0].disabled = visibleTrack.scrollLeft <= 2;
      steps[1].disabled = remaining <= 2;
    }

    function showDay() {
      const selection = days.querySelector("input:checked").value;
      for (const panel of panels) {
        panel.hidden = panel.id !== selection;
        if (!panel.hidden) visibleTrack = panel.querySelector(".schedule-scroll");
      }
      updateControls();
    }

    for (const track of schedule.querySelectorAll("[data-drag-scroll]")) {
      let drag;
      let suppressClick = false;
      track.addEventListener("scroll", updateControls, {passive: true});
      track.addEventListener("pointerdown", (event) => {
        suppressClick = false;
        if (event.pointerType !== "mouse" || event.button !== 0 ||
            document.body.classList.contains("comment-mode") || track.scrollWidth <= track.clientWidth ||
            event.clientY >= track.getBoundingClientRect().top + track.clientTop + track.clientHeight) return;
        drag = {id: event.pointerId, x: event.clientX, start: track.scrollLeft};
      });
      track.addEventListener("pointermove", (event) => {
        if (drag?.id !== event.pointerId || !event.buttons) return;
        const delta = event.clientX - drag.x;
        if (!suppressClick && Math.abs(delta) < 6) return;
        if (!suppressClick) {
          suppressClick = true;
          track.setPointerCapture(event.pointerId);
          track.classList.add("is-dragging");
        }
        track.scrollLeft = drag.start - delta;
      });
      function stopDrag(event) {
        if (drag?.id !== event.pointerId) return;
        track.classList.remove("is-dragging");
        drag = undefined;
      }
      track.addEventListener("pointerup", stopDrag);
      track.addEventListener("pointercancel", stopDrag);
      track.addEventListener("lostpointercapture", stopDrag);
      track.addEventListener("pointerleave", (event) => {
        if (!suppressClick) stopDrag(event);
      });
      track.addEventListener("click", (event) => {
        if (!suppressClick || event.detail === 0) return;
        event.preventDefault();
        event.stopPropagation();
        suppressClick = false;
      }, {capture: true});
    }

    for (const button of steps) {
      button.addEventListener("click", () => {
        visibleTrack.scrollBy({
          left: Number(button.dataset.scheduleStep) * visibleTrack.clientWidth * .75,
          behavior: reduced.matches ? "instant" : "smooth",
        });
      });
    }
    days.addEventListener("change", showDay);
    window.addEventListener("resize", updateControls);
    finePointer.addEventListener("change", () => { schedule.querySelector(".drag-hint").hidden = !finePointer.matches; });
    schedule.querySelector(".drag-hint").hidden = !finePointer.matches;
    days.hidden = false;
    controls.hidden = false;
    showDay();
  }

  startReveals();
})();
