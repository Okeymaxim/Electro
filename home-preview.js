"use strict";

const experience = document.getElementById("experience");
const stage = document.getElementById("stage");
const followup = document.getElementById("home-followup");
const canvas = document.getElementById("world-canvas");
const chapterIds = ["start", "visit", "pavilion"];
const chapterStops = [0, .56, 1];
const chapters = chapterIds.map((id) => document.getElementById(id));
const planAnnouncement = document.getElementById("plan-announcement");
const boothsByNumber = new Map(booths.map((booth) => [booth.number, booth]));
const boothInfo = document.getElementById("booth-info");
const boothPanel = document.getElementById("booth-panel");
const closeBooth = document.getElementById("close-booth");
const navigation = document.querySelectorAll("[data-view]");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const boothCounts = {free: 0, reserved: 0, occupied: 0, blocked: closedPositions.size};
for (const {status} of booths) boothCounts[status]++;
for (const count of document.querySelectorAll(".booth-legend [data-status]")) {
  count.querySelector("b").textContent = boothCounts[count.dataset.status];
}
document.getElementById("plan-meta").textContent = `Павильон № 1 · ${booths.length} бутиков по 3 × 3 м`;
const clamp = (value) => Math.min(1, Math.max(0, value));
const smooth = (value, start, end) => {
  const t = clamp((value - start) / (end - start));
  return t * t * (3 - 2 * t);
};

let atlas;
let lastChapter = -1;
let pendingFrame = false;
let onScreen = true;
let drag = null;
let skipCanvasClick = false;
let keyboardBooth = 0;

const visible = () => onScreen && !stage.inert && !document.hidden;
const travel = () => Math.max(1,
  followup.getBoundingClientRect().top - experience.getBoundingClientRect().top - stage.offsetHeight);
function progress() {
  return clamp(-experience.getBoundingClientRect().top / travel());
}

function update() {
  pendingFrame = false;
  const covered = followup.getBoundingClientRect().top <= 0;
  if (stage.inert !== covered) {
    stage.inert = covered;
    setMotion();
  }
  const raw = progress();
  const reading = raw < .28 ? 0 : raw < .79 ? 1 : 2;
  const exterior = Math.min(1, raw / .56);
  const interior = smooth(raw, .61, .96);
  const opacity = [
    1 - smooth(exterior, .06, .48),
    smooth(exterior, .47, .83) * (1 - smooth(raw, .62, .80)),
    smooth(raw, .78, .94),
  ];
  const shift = [-76, 25, 0];
  chapters.forEach((chapter, index) => {
    const value = motion.matches ? Number(index === reading) : opacity[index];
    chapter.style.opacity = value;
    chapter.style.visibility = value > 0 ? "visible" : "hidden";
    chapter.style.transform = `translateY(${motion.matches ? 0 : shift[index] * (1 - value)}px)`;
  });
  atlas?.setProgress(motion.matches ? Number(reading > 0) : exterior,
    motion.matches ? Number(reading === 2) : interior);

  if (lastChapter !== reading) {
    if (lastChapter === 2) showBooth(null);
    lastChapter = reading;
    stage.dataset.view = reading;
    canvas.tabIndex = reading === 2 ? 0 : -1;
    canvas.setAttribute("aria-hidden", String(reading !== 2));
    if (reading === 2) atlas?.clearPointer();
    chapters.forEach((chapter, index) => {
      chapter.inert = index !== reading;
      chapter.setAttribute("aria-hidden", String(index !== reading));
    });
    for (const link of document.querySelectorAll(".screen-nav__links [data-view]")) {
      if (Number(link.dataset.view) === reading) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }
  }
}

function requestUpdate() {
  if (pendingFrame) return;
  pendingFrame = true;
  requestAnimationFrame(update);
}

function setMotion() {
  atlas?.setMotion({visible: visible(), reduced: motion.matches});
  requestUpdate();
}

function jump(chapter, animate = true) {
  const top = chapter === 0 ? 0 : window.scrollY + experience.getBoundingClientRect().top + travel() * chapterStops[chapter];
  window.scrollTo({top, behavior: animate && !motion.matches ? "smooth" : "instant"});
  requestUpdate();
}

for (const link of navigation) {
  link.addEventListener("click", (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const view = Number(link.dataset.view);
    if (link.classList.contains("scroll-link")) {
      document.querySelector(".screen-nav__links [data-view='1']").focus({preventScroll: true});
    }
    history.replaceState(null, "", "#" + chapterIds[view]);
    jump(view);
  });
}
window.addEventListener("scroll", requestUpdate, {passive: true});
window.addEventListener("resize", requestUpdate);
function viewPoint(event) {
  const {left, top, width, height} = stage.getBoundingClientRect();
  return [(event.clientX - left) / width * 2 - 1, 1 - (event.clientY - top) / height * 2];
}

function showBooth(booth, side = "right") {
  if (booth) keyboardBooth = booth.number;
  atlas?.selectBooth(booth?.number);
  boothPanel.hidden = !booth;
  boothPanel.dataset.side = side;
  canvas.classList.toggle("can-pan", Boolean(booth));
  if (!booth) {
    boothInfo.replaceChildren();
    return;
  }
  const heading = document.createElement("h3");
  heading.textContent = "Бутик № " + booth.number;
  const status = document.createElement("p");
  status.className = "booth-status";
  status.dataset.status = booth.status;
  status.textContent = boothStatuses[booth.status].label;
  const row = Math.floor((booth.number - 1) / 15) + 1;
  const column = (booth.number - 1) % 15;
  const zone = ["Электрооборудование", "Светотехника", "Автоматизация зданий"][Math.floor(column / 5)];
  const rowsToEntrance = Math.max(3 - row, 0, row - 5);
  const distance = Math.max(5, Math.round(Math.hypot((column + .5) * 3.6, rowsToEntrance * 3.6) / 5) * 5);
  const facts = document.createElement("dl");
  facts.className = "booth-facts";
  const items = [["Площадь", "9 м²"], ["Ряд", row + " из 10"], ["До входа¹", "≈ " + distance + " м"], ["Цена", "Не указана"], ["Зона¹", zone]];
  for (const [label, value] of items) {
    const item = document.createElement("div");
    const name = document.createElement("dt");
    const data = document.createElement("dd");
    name.textContent = label;
    data.textContent = value;
    item.append(name, data);
    facts.append(item);
  }
  const detail = document.createElement("div");
  detail.className = "booth-company";
  detail.dataset.available = String(!booth.exhibitor);
  const caption = document.createElement("small");
  caption.textContent = booth.exhibitor ? (booth.status === "reserved" ? "Бронь оформлена на" : "Экспонент") : "Бронирование";
  const company = document.createElement("strong");
  company.textContent = booth.exhibitor ?? "Доступен для заявки";
  detail.append(caption, company);
  const footnote = document.createElement("p");
  footnote.className = "booth-footnote";
  footnote.textContent = "¹ По демонстрационной схеме.";
  boothInfo.replaceChildren(status, heading, facts, detail, footnote);
}

canvas.addEventListener("keydown", (event) => {
  if (lastChapter !== 2 || !boothPanel.hidden) return;
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    showBooth(boothsByNumber.get(keyboardBooth) ?? booths[0]);
    closeBooth.focus({preventScroll: true});
    return;
  }
  const delta = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -15, ArrowDown: 15}[event.key];
  if (!delta) return;
  event.preventDefault();
  let candidate = keyboardBooth || 1;
  if (keyboardBooth) {
    do { candidate += delta; } while (closedPositions.has(candidate));
  }
  const booth = boothsByNumber.get(candidate);
  if (!booth) return;
  keyboardBooth = booth.number;
  atlas?.hoverBooth(booth.number);
  planAnnouncement.textContent = "Бутик № " + booth.number + ". " + boothStatuses[booth.status].label;
});
canvas.addEventListener("blur", () => atlas?.hoverBooth(null));
closeBooth.addEventListener("click", () => {
  showBooth(null);
  canvas.focus({preventScroll: true});
});
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && lastChapter === 2 && !boothPanel.hidden) {
    const returnFocus = document.activeElement === closeBooth;
    showBooth(null);
    if (returnFocus) canvas.focus({preventScroll: true});
  }
});
canvas.addEventListener("click", (event) => {
  if (skipCanvasClick) {
    skipCanvasClick = false;
    return;
  }
  if (lastChapter !== 2) return;
  const [x, y] = viewPoint(event);
  const booth = atlas?.pickBooth(x, y);
  if (booth) showBooth(booth, x >= 0 ? "left" : "right");
});
canvas.addEventListener("pointerdown", (event) => {
  skipCanvasClick = false;
  if (lastChapter !== 2 || boothPanel.hidden || event.button !== 0 || !event.isPrimary) return;
  drag = {pointer: event.pointerId, x: event.clientX, y: event.clientY, moved: false};
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", (event) => {
  if (drag?.pointer !== event.pointerId || boothPanel.hidden) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 4) return;
  drag.moved = true;
  drag.x = event.clientX;
  drag.y = event.clientY;
  canvas.classList.add("is-panning");
  atlas?.panBooths(dx, dy);
});
function endDrag(event) {
  if (drag?.pointer !== event.pointerId) return;
  skipCanvasClick = drag.moved;
  drag = null;
  canvas.classList.remove("is-panning");
}
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);
canvas.addEventListener("lostpointercapture", endDrag);
stage.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
  const point = viewPoint(event);
  if (lastChapter === 2) {
    atlas?.clearPointer();
    if (!boothPanel.hidden) {
      canvas.style.cursor = "";
      return;
    }
    const booth = event.target === canvas ? atlas?.pickBooth(...point) : null;
    atlas?.hoverBooth(booth?.number);
    canvas.style.cursor = booth ? "pointer" : "";
  } else {
    atlas?.setPointer(...point);
  }
}, {passive: true});
stage.addEventListener("pointerleave", () => {
  atlas?.clearPointer();
  atlas?.hoverBooth(null);
});
const activeHash = () => chapterIds.indexOf(location.hash.slice(1));
window.addEventListener("hashchange", () => {
  const chapter = activeHash();
  if (chapter >= 0) jump(chapter);
});
document.addEventListener("visibilitychange", setMotion);
motion.addEventListener("change", setMotion);

try {
  atlas = createExpoScene(canvas, {
    venueLabel: document.getElementById("venue-label"),
  });
} catch (error) {
  document.getElementById("scene-fallback").hidden = false;
  console.error(error);
}

const intersection = new IntersectionObserver(([entry]) => {
  onScreen = entry.isIntersecting;
  setMotion();
});
intersection.observe(stage);

canvas.addEventListener("webglcontextlost", () => {
  atlas?.setMotion({visible: false, reduced: true});
  document.getElementById("scene-fallback").hidden = false;
});

window.addEventListener("load", () => requestAnimationFrame(() => {
  const chapter = activeHash();
  if (chapter >= 0) jump(chapter, false);
}), {once: true});
update();
setMotion();
