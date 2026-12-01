"use strict";

(() => {
  const api = "/api/prototype-comments";
  const storageKey = "electro-prototype-comments-v1";
  const byId = (id) => document.getElementById(id);
  const targetSelector = "[data-comment-target]";
  const toggle = byId("comment-toggle");
  const bar = byId("comment-bar");
  const show = byId("comment-show");
  const select = byId("comment-targets");
  const panel = byId("comment-panel");
  const list = byId("comment-list");
  const popover = byId("comment-popover");
  const outline = byId("comment-outline");
  const input = byId("comment-text");
  const error = byId("comment-error");
  const submit = byId("comment-submit");
  const source = byId("comment-source");
  const statuses = {new: "Новый", review: "На проверке", rework: "На доработке", approved: "Согласован"};
  const messageLabels = {comment: "Комментарий", review: "Результат", revision: "Правка"};
  const controls = ".project-bar, #comment-bar, #comment-panel, #comment-popover";
  const pickedTargets = [...document.querySelectorAll(targetSelector)];
  const date = new Intl.DateTimeFormat("ru", {dateStyle: "short", timeStyle: "short"});
  let threads = [];
  let revision = 0;
  let shared = false;
  let enabled = false;
  let saving = false;
  let hovered = null;
  let editor = null;

  const node = (tag, text, cls) => {
    const element = document.createElement(tag);
    if (text != null) element.textContent = text;
    if (cls) element.className = cls;
    return element;
  };
  const button = (text, action, cls) => {
    const control = node("button", text, cls);
    control.type = "button";
    control.addEventListener("click", action);
    return control;
  };
  const announce = (text) => { byId("comment-status").textContent = text; };
  const message = (kind, text) => ({kind, text, at: new Date().toISOString()});
  const targetLabel = (target) => target.dataset.commentTarget;
  const parentSection = (target) => target?.closest(".chapter") ?? byId(target?.dataset.commentChapter);

  function readThreads(value) {
    if (!Array.isArray(value) || value.some((thread) => !thread
      || !["id", "target", "label", "createdAt"].every((key) => typeof thread[key] === "string" && thread[key].trim())
      || !Object.hasOwn(statuses, thread.status) || !Array.isArray(thread.messages) || !thread.messages.length
      || thread.messages.some((entry) => !entry || !Object.hasOwn(messageLabels, entry.kind)
        || typeof entry.text !== "string" || !entry.text.trim() || entry.text.length > 4000 || typeof entry.at !== "string"))
      || new Set(value.map((thread) => thread.id)).size !== value.length) throw new Error("Неверный формат комментариев.");
    return value;
  }

  function setData(data) {
    threads = readThreads(data.threads);
    revision = data.revision;
    render();
  }

  async function refresh() {
    if (!shared || saving) return;
    try {
      const response = await fetch(api, {cache: "no-store"});
      if (response.ok && !saving) {
        const data = await response.json();
        if (!saving && data.revision > revision) setData(data);
      }
    } catch {
      // An interrupted read leaves the last saved view available.
    }
  }

  async function initialize() {
    if (location.protocol === "http:") {
      try {
        const response = await fetch(api, {headers: {Accept: "application/json"}, cache: "no-store"});
        if (response.ok) {
          setData(await response.json());
          shared = true;
        }
      } catch {
        // The standalone page can also keep comments in this browser.
      }
    }
    if (!shared) {
      try {
        threads = readThreads(JSON.parse(localStorage.getItem(storageKey) ?? "[]"));
      } catch {
        announce("Локальное хранилище комментариев недоступно.");
      }
    }
    source.textContent = shared ? "Комментарии сохраняются в локальном проекте." :
      "Комментарии хранятся в этом браузере. Для передачи скачайте JSON.";
    render();
    return shared;
  }

  async function save(next) {
    if (saving) throw new Error("Предыдущее изменение ещё сохраняется.");
    saving = true;
    try {
      if (!shared) {
        localStorage.setItem(storageKey, JSON.stringify(next));
        threads = next;
        render();
        return;
      }
      const response = await fetch(api, {
        method: "PUT", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({revision, threads: next}),
      });
      const data = await response.json();
      if (response.status === 409) {
        setData(data);
        throw new Error("Список обновился. Проверьте статус и повторите действие.");
      }
      if (!response.ok) throw new Error(data.error ?? "Не удалось сохранить.");
      setData(data);
    } finally {
      saving = false;
    }
  }

  function render() {
    const reviewCount = threads.filter((thread) => thread.status === "review").length;
    show.textContent = (panel.hidden ? "Все комментарии" : "Скрыть список") + " · " + threads.length;
    if (reviewCount) show.textContent += " · На проверке: " + reviewCount;
    show.setAttribute("aria-expanded", String(!panel.hidden));
    list.replaceChildren();
    if (!threads.length) list.append(node("p", "Пока нет комментариев.", "comment-empty"));
    for (const thread of [...threads].reverse()) {
      const card = node("article", null, "comment-card");
      const header = node("div", null, "comment-card-head");
      const badge = node("span", statuses[thread.status], "comment-badge");
      badge.dataset.status = thread.status;
      header.append(node("strong", thread.label), badge);
      card.append(header);
      for (const entry of thread.messages) {
        const reply = node("div", null, "comment-message");
        const timestamp = new Date(entry.at);
        reply.append(node("small", messageLabels[entry.kind] + (Number.isNaN(+timestamp) ? "" : " · " + date.format(timestamp))),
          node("p", entry.text));
        card.append(reply);
      }
      const actions = node("div", null, "comment-card-actions");
      const target = byId(thread.target);
      if (target?.matches(targetSelector)) {
        actions.append(button("К контейнеру", () => void revealTarget(target)));
      }
      if (thread.status === "review") {
        actions.append(button("Согласовать", () => void approve(thread.id), "comment-primary"),
          button("На доработку", async (event) => {
            const opener = event.currentTarget;
            const anchor = target?.matches(targetSelector) ? await revealTarget(target) : null;
            openEditor(anchor, thread, opener);
          }));
      }
      card.append(actions);
      list.append(card);
    }
  }

  async function approve(id) {
    try {
      await save(threads.map((thread) => thread.id === id && thread.status === "review"
        ? {...thread, status: "approved"} : thread));
      announce("Комментарий согласован.");
      byId("comment-close").focus();
    } catch (err) {
      source.textContent = err.message;
      announce(err.message);
    }
  }

  function setPanel(open) {
    panel.hidden = !open;
    render();
    if (open) {
      void refresh();
      byId("comment-close").focus();
    } else if (enabled) show.focus();
  }

  async function revealTarget(target) {
    const chapter = parentSection(target);
    const index = chapterIds.indexOf(chapter?.id);
    if (index !== -1) jump(index, false);
    else target.scrollIntoView({block: "center", behavior: "instant"});
    await new Promise(requestAnimationFrame);
    const visible = target.getClientRects().length && getComputedStyle(target).visibility === "visible";
    hovered = visible ? target : chapter;
    paintOutline();
    return target;
  }

  function paintOutline() {
    const target = editor?.target ?? hovered;
    const rect = target?.getBoundingClientRect();
    const top = Math.max(0, rect?.top ?? 0);
    const left = Math.max(0, rect?.left ?? 0);
    const right = Math.min(document.documentElement.clientWidth, rect?.right ?? 0);
    const bottom = Math.min(window.innerHeight, rect?.bottom ?? 0);
    outline.hidden = !enabled || right <= left || bottom <= top;
    if (!outline.hidden) {
      Object.assign(outline.style, {top: top + "px", left: left + "px", width: (right - left) + "px", height: (bottom - top) + "px"});
      outline.firstElementChild.textContent = targetLabel(target);
    }
  }

  function positionEditor() {
    if (!editor) return;
    const bounds = editor.target?.getBoundingClientRect();
    const edge = panel.hidden ? document.documentElement.clientWidth : panel.getBoundingClientRect().left;
    const viewport = document.documentElement.clientWidth;
    const limit = edge >= 285 ? edge : viewport;
    popover.style.maxWidth = Math.min(360, limit - 24) + "px";
    const point = editor.point ?? {x: (bounds?.left ?? 10) + 20, y: (bounds?.top ?? 70) + 18};
    const maxX = limit - popover.offsetWidth - 12;
    const maxY = bar.getBoundingClientRect().top - popover.offsetHeight - 10;
    popover.style.left = Math.max(12, Math.min(point.x + 12, maxX)) + "px";
    popover.style.top = Math.max(10, Math.min(point.y + 12, maxY)) + "px";
  }

  function openEditor(target, thread = null, opener = null, point = null) {
    editor = {target, thread, opener, point};
    byId("comment-title").textContent = thread ? "Отправить на доработку" : "Новый комментарий";
    byId("comment-context").textContent = thread ? thread.label : targetLabel(target);
    byId("comment-text-label").textContent = thread ? "Что нужно доработать" : "Комментарий";
    submit.textContent = thread ? "Отправить правку" : "Добавить комментарий";
    input.value = "";
    error.hidden = true;
    popover.hidden = false;
    paintOutline();
    positionEditor();
    input.focus({preventScroll: true});
  }

  function closeEditor(restoreFocus = true) {
    const opener = editor?.opener;
    editor = null;
    popover.hidden = true;
    if (restoreFocus && enabled) (opener?.isConnected ? opener : select).focus({preventScroll: true});
    paintOutline();
  }

  function setMode(active) {
    enabled = active;
    document.body.classList.toggle("comment-mode", active);
    toggle.setAttribute("aria-pressed", String(active));
    bar.hidden = !active;
    if (active) {
      void ready.then(refresh);
      show.focus({preventScroll: true});
      announce("Режим комментариев включён.");
    } else {
      closeEditor(false);
      panel.hidden = true;
      hovered = null;
      paintOutline();
      render();
      toggle.focus({preventScroll: true});
      announce("Режим комментариев выключен.");
    }
  }

  select.append(new Option("Выбрать контейнер", ""));
  for (const target of pickedTargets) select.append(new Option(targetLabel(target), target.id));
  select.addEventListener("change", async () => {
    const target = byId(select.value);
    select.value = "";
    if (target) openEditor(await revealTarget(target), null, select);
  });
  toggle.addEventListener("click", () => setMode(!enabled));
  byId("comment-exit").addEventListener("click", () => setMode(false));
  show.addEventListener("click", () => setPanel(panel.hidden));
  byId("comment-close").addEventListener("click", () => setPanel(false));
  byId("comment-dismiss").addEventListener("click", () => closeEditor());

  window.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const typing = event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]");
    if (!typing && (event.code === "KeyC" || event.key.toLowerCase() === "c")) {
      event.preventDefault();
      setMode(!enabled);
    } else if (enabled && event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (editor) closeEditor();
      else if (!panel.hidden) setPanel(false);
      else setMode(false);
    }
  }, true);

  document.addEventListener("pointermove", (event) => {
    if (!enabled || editor) return;
    hovered = event.target.closest(controls) ? null : event.target.closest(targetSelector);
    paintOutline();
  }, {passive: true});
  document.addEventListener("click", (event) => {
    if (!enabled || event.target.closest(controls)) return;
    const target = event.target.closest(targetSelector);
    if (!target) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!editor) openEditor(target, null, null, {x: event.clientX, y: event.clientY});
    else announce("Закройте или сохраните текущую заметку.");
  }, true);
  window.addEventListener("pointerout", (event) => {
    if (!event.relatedTarget && !editor) {
      hovered = null;
      paintOutline();
    }
  });
  function reposition() {
    if (!enabled) return;
    paintOutline();
    positionEditor();
  }
  window.addEventListener("scroll", reposition, {passive: true});
  window.addEventListener("resize", reposition);

  byId("comment-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || saving) return;
    const active = editor;
    submit.disabled = true;
    error.hidden = true;
    await ready;
    try {
      if (active.thread) {
        if (threads.find((thread) => thread.id === active.thread.id)?.status !== "review") {
          throw new Error("Комментарий уже сменил статус.");
        }
        await save(threads.map((thread) => thread.id === active.thread.id
          ? {...thread, status: "rework", messages: [...thread.messages, message("revision", text)]} : thread));
      } else {
        await save([...threads, {
          id: crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint32Array(4))].map((n) => n.toString(36)).join("-"),
          target: active.target.id, label: targetLabel(active.target),
          status: "new", createdAt: new Date().toISOString(), messages: [message("comment", text)],
        }]);
      }
      if (editor === active) closeEditor();
      announce(active.thread ? "Правка отправлена на доработку." : "Комментарий добавлен.");
    } catch (err) {
      error.textContent = err.message || "Не удалось сохранить комментарий.";
      error.hidden = false;
    } finally {
      submit.disabled = false;
    }
  });

  byId("comment-export").addEventListener("click", async () => {
    await ready;
    const url = URL.createObjectURL(new Blob([JSON.stringify({format: storageKey, threads}, null, 2)], {type: "application/json"}));
    const link = node("a");
    link.href = url;
    link.download = "electro-prototype-comments.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const file = byId("comment-file");
  byId("comment-import").addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const [selected] = file.files;
    file.value = "";
    if (!selected) return;
    try {
      await ready;
      const imported = JSON.parse(await selected.text());
      if (imported.format !== storageKey) throw new Error("Выберите экспорт комментариев «Электро».");
      const existing = new Set(threads.map((thread) => thread.id));
      const added = readThreads(imported.threads).filter((thread) => !existing.has(thread.id));
      if (added.length) await save([...threads, ...added]);
      source.textContent = "Добавлено комментариев: " + added.length;
    } catch (err) {
      source.textContent = err.message || "Не удалось импортировать.";
    }
    announce(source.textContent);
  });

  const ready = initialize();
  window.addEventListener("focus", () => void refresh());
  setInterval(() => { if (!document.hidden && enabled) void refresh(); }, 3500);
})();
