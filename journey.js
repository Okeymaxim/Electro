"use strict";

const format = "electromontage-expo-2027-journey-v1";
const storageKey = format;
const audiences = new Map([["visitor", "Посетитель"], ["exhibitor", "Экспонент"]]);
const entries = new Map([["home", "Главная"], ["nav", "Меню"], ["direct", "После заявки"]]);
const byId = (id) => document.getElementById(id);
const board = byId("board");
const drawer = byId("drawer");
const title = byId("panel-title");
const body = byId("panel-body");
const actions = byId("panel-actions");
let segments = structuredClone(initialJourney);
let filter = "all";
let panel = null;

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content != null) node.textContent = content;
  return node;
}

function button(label, className, action) {
  const node = element("button", className, label);
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}

function status(message, error = false) {
  const node = byId("save-status");
  node.textContent = message;
  node.classList.toggle("error", error);
}

function count(number, forms) {
  const last = number % 10;
  const lastTwo = number % 100;
  const word = lastTwo >= 11 && lastTwo <= 14 ? forms[2] : last === 1 ? forms[0] : last >= 2 && last <= 4 ? forms[1] : forms[2];
  return number + " " + word;
}

function requiredText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function validScenario(item) {
  return item && [item.name, item.situation, item.outcome].every(requiredText) &&
    Array.isArray(item.steps) && item.steps.length >= 1 && item.steps.every(requiredText);
}

function validGoal(item) {
  return item && [item.title, item.description, item.trigger].every(requiredText) &&
    entries.has(item.entry) && typeof item.key === "boolean" && (!item.key || item.entry !== "direct") &&
    Array.isArray(item.scenarios) && item.scenarios.length >= 1 && item.scenarios.length <= 2 &&
    item.scenarios.every(validScenario);
}

function validSegment(item) {
  return item && [item.name, item.description].every(requiredText) && audiences.has(item.audience) &&
    Array.isArray(item.goals) && item.goals.every(validGoal);
}

function read(source) {
  const data = JSON.parse(source);
  if (data?.format !== format || !Array.isArray(data.segments) || !data.segments.every(validSegment)) {
    throw new Error("Файл должен содержать сегменты, цели и заполненные сценарии карты.");
  }
  return data.segments;
}

function persist(message = "Сохранено в браузере") {
  try {
    localStorage.setItem(storageKey, JSON.stringify({format, segments}));
    status(message);
  } catch {
    status("Браузер не сохранил правки. Скачайте JSON перед закрытием карты.", true);
  }
}

try {
  const stored = localStorage.getItem(storageKey);
  if (stored) {
    segments = read(stored);
    status("Открыт сохранённый черновик");
  } else {
    status("Правки сохраняются в браузере");
  }
} catch {
  status("Черновик браузера недоступен. Открыта исходная карта.", true);
}

function renderBoard() {
  const goals = segments.flatMap((item) => item.goals);
  const stats = [
    [segments.length, "сегменты"], [goals.length, "цели"],
    [goals.filter((item) => item.key).length, "ключевые цели"],
    [goals.reduce((sum, item) => sum + item.scenarios.length, 0), "сценарии"],
  ];
  byId("totals").replaceChildren(...stats.map(([number, label]) => {
    const metric = element("span");
    metric.append(element("strong", "", number), document.createTextNode(label));
    return metric;
  }));

  board.replaceChildren();
  for (const [segmentIndex, item] of segments.entries()) {
    if (filter !== "all" && item.audience !== filter) continue;
    const section = element("section", "segment " + item.audience);
    const summary = element("div", "segment-card");
    const heading = element("h2", "", item.name);
    heading.id = "segment-" + segmentIndex;
    section.setAttribute("aria-labelledby", heading.id);
    const edit = button("Править сегмент", "", () => openSegment(segmentIndex, edit));
    edit.id = "edit-segment-" + segmentIndex;
    edit.setAttribute("aria-label", "Править сегмент «" + item.name + "»");
    summary.append(element("span", "role-label", audiences.get(item.audience)), heading, element("p", "", item.description), edit);

    const area = element("div", "goal-area");
    const grid = element("div", "goal-grid");
    for (const [goalIndex, itemGoal] of item.goals.entries()) {
      const card = button("", "goal", () => openGoal(segmentIndex, goalIndex, card));
      card.id = "goal-" + segmentIndex + "-" + goalIndex;
      card.setAttribute("aria-haspopup", "dialog");
      const top = element("span", "goal-top");
      top.append(element("strong", "", itemGoal.title));
      if (itemGoal.key) top.append(element("span", "badge", "Ключевая"));
      const footer = element("span", "goal-end");
      footer.append(
        element("span", "", entries.get(itemGoal.entry)),
        element("span", "", count(itemGoal.scenarios.length, ["сценарий", "сценария", "сценариев"]) + " →"),
      );
      card.append(top, element("span", "goal-desc", itemGoal.description), footer);
      grid.append(card);
    }
    const add = button("+ Цель", "add-goal", () => openGoal(segmentIndex, null, add));
    add.setAttribute("aria-label", "Добавить цель для сегмента «" + item.name + "»");
    add.id = "add-goal-" + segmentIndex;
    if (item.goals.length) area.append(grid);
    else area.append(element("p", "empty", "У сегмента пока нет целей."));
    area.append(add);
    section.append(summary, area);
    board.append(section);
  }
  if (!board.childElementCount) board.append(element("p", "empty", "В этой группе пока нет сегментов."));
}

function setFilter(value) {
  filter = value;
  for (const control of document.querySelectorAll("[data-filter]")) {
    control.setAttribute("aria-pressed", String(control.dataset.filter === value));
  }
  renderBoard();
}

function blankScenario() {
  return {name: "", situation: "", outcome: "", steps: [""]};
}

function openSegment(index, opener) {
  const original = index == null ? {name: "", audience: filter === "exhibitor" ? "exhibitor" : "visitor", description: "", goals: []} : segments[index];
  openPanel({kind: "segment", segmentIndex: index, original, opener});
}

function openGoal(segmentIndex, goalIndex, opener) {
  const original = goalIndex == null
    ? {title: "", description: "", key: true, entry: "home", trigger: "", scenarios: [blankScenario()]}
    : segments[segmentIndex].goals[goalIndex];
  openPanel({kind: "goal", segmentIndex, goalIndex, original, opener});
}

function openPanel(options) {
  panel = {...options, openerId: options.opener.id};
  if (panel.kind === "segment" || panel.goalIndex == null) {
    panel.draft = structuredClone(panel.original);
  }
  renderPanel();
  drawer.showModal();
  title.focus();
}

function discardEdits() {
  const dirty = panel.draft && JSON.stringify(panel.draft) !== JSON.stringify(panel.original);
  return !dirty || window.confirm("Закрыть редактор без сохранения правок?");
}

function closePanel(focusId) {
  const prior = panel;
  panel = null;
  drawer.close();
  const target = byId(focusId || prior.openerId) || byId("add-segment");
  target.focus();
}

function requestClose() {
  if (discardEdits()) closePanel();
}

function renderPanel() {
  const item = panel.draft || panel.original;
  byId("panel-context").textContent = panel.kind === "goal" ? segments[panel.segmentIndex].name : "Сегмент аудитории";
  title.textContent = panel.kind === "goal"
    ? panel.draft ? panel.goalIndex == null ? "Новая цель" : "Править цель" : item.title
    : panel.segmentIndex == null ? "Новый сегмент" : "Править сегмент";
  body.replaceChildren();
  actions.replaceChildren();
  if (panel.draft) renderEditor();
  else renderGoalDetail(item);
  body.scrollTop = 0;
}

function renderGoalDetail(item) {
  const entry = element("div", "entry");
  if (item.key) entry.append(element("span", "badge", "Ключевая цель"));
  entry.append(element("span", "", entries.get(item.entry) + " · " + item.trigger));
  body.append(entry, element("p", "description", item.description), element("h3", "scenarios-title", "Сценарии"));
  for (const itemScenario of item.scenarios) {
    const card = element("section", "scenario");
    const steps = element("ol", "steps");
    for (const step of itemScenario.steps) steps.append(element("li", "", step));
    card.append(
      element("h4", "", itemScenario.name),
      labeledParagraph("Ситуация", itemScenario.situation),
      steps,
      labeledParagraph("Результат", itemScenario.outcome, "outcome"),
    );
    body.append(card);
  }
  actions.append(button("Править цель", "primary", () => {
    panel.draft = structuredClone(panel.original);
    renderPanel();
    title.focus();
  }));
}

function labeledParagraph(label, value, className = "") {
  const node = element("p", className);
  node.append(element("strong", "", label + ". "), document.createTextNode(value));
  return node;
}

function field(label, value, id, update, options = {}) {
  const wrapper = element("label", options.type === "checkbox" ? "checkbox" : "");
  const control = element(options.tag || "input", options.className);
  control.id = id;
  if (options.type === "checkbox") {
    control.type = "checkbox";
    control.checked = value;
    wrapper.append(control, document.createTextNode(label));
    control.addEventListener("change", () => update(control.checked));
    return wrapper;
  }
  if (options.choices) {
    for (const [key, name] of options.choices) {
      const option = element("option", "", name);
      option.value = key;
      control.append(option);
    }
  }
  control.required = true;
  control.value = value;
  control.addEventListener(options.choices ? "change" : "input", () => {
    control.setCustomValidity("");
    update(control.value);
  });
  wrapper.append(element("span", "", label), control);
  return wrapper;
}

function rebuildEditor(focusId) {
  const scroll = body.scrollTop;
  renderPanel();
  body.scrollTop = scroll;
  byId(focusId)?.focus();
}

function renderEditor() {
  const draft = panel.draft;
  const form = element("form", "edit-form");
  form.id = "editor";
  form.addEventListener("submit", saveEditor);
  if (panel.kind === "segment") {
    form.append(
      field("Название сегмента", draft.name, "segment-name", (value) => {draft.name = value;}),
      field("Роль на выставке", draft.audience, "segment-audience", (value) => {draft.audience = value;}, {tag: "select", choices: audiences}),
      field("Мотивация сегмента", draft.description, "segment-description", (value) => {draft.description = value;}, {tag: "textarea"}),
    );
  } else {
    form.append(
      field("Название цели", draft.title, "goal-title", (value) => {draft.title = value;}),
      field("Что хочет получить пользователь", draft.description, "goal-description", (value) => {draft.description = value;}, {tag: "textarea"}),
      field("Ключевая цель", draft.key, "goal-key", (value) => {
        draft.key = value;
        if (value && draft.entry === "direct") draft.entry = "home";
        rebuildEditor("goal-key");
      }, {type: "checkbox"}),
      field("Точка входа", draft.entry, "goal-entry", (value) => {draft.entry = value;},
        {tag: "select", choices: draft.key ? Array.from(entries).filter(([key]) => key !== "direct") : entries}),
      field("Триггер или подсказка для перехода", draft.trigger, "goal-trigger", (value) => {draft.trigger = value;}),
    );
    for (const [index, itemScenario] of draft.scenarios.entries()) {
      form.append(scenarioEditor(draft, itemScenario, index));
    }
    if (draft.scenarios.length < 2) {
      const addScenario = button("+ Сценарий", "inline-button", () => {
        draft.scenarios.push(blankScenario());
        rebuildEditor("scenario-name-" + (draft.scenarios.length - 1));
      });
      form.append(addScenario);
    }
  }
  body.append(form);

  const save = element("button", "primary", "Сохранить");
  save.type = "submit";
  save.setAttribute("form", form.id);
  actions.append(save, button("Отмена", "", cancelEditor));
  const existing = panel.kind === "segment" ? panel.segmentIndex != null : panel.goalIndex != null;
  if (existing) actions.append(button(panel.kind === "segment" ? "Удалить сегмент" : "Удалить цель", "danger", removeItem));
}

function scenarioEditor(draft, item, index) {
  const card = element("fieldset", "scenario");
  card.append(
    element("legend", "", "Сценарий " + (index + 1)),
    field("Название сценария", item.name, "scenario-name-" + index, (value) => {item.name = value;}),
    field("Ситуация пользователя", item.situation, "scenario-situation-" + index, (value) => {item.situation = value;}, {tag: "textarea"}),
  );
  for (const [stepIndex, step] of item.steps.entries()) {
    const row = element("div", "step-editor");
    const controls = element("div", "step-buttons");
    const stepId = "step-" + index + "-" + stepIndex;
    row.append(field("Этап " + (stepIndex + 1), step, stepId, (value) => {item.steps[stepIndex] = value;}, {tag: "textarea", className: "step-text"}));
    const move = (offset) => {
      const target = stepIndex + offset;
      [item.steps[stepIndex], item.steps[target]] = [item.steps[target], item.steps[stepIndex]];
      rebuildEditor("step-" + index + "-" + target);
    };
    const up = button("↑", "", () => move(-1));
    up.setAttribute("aria-label", "Переместить этап " + (stepIndex + 1) + " выше");
    up.disabled = stepIndex === 0;
    const down = button("↓", "", () => move(1));
    down.setAttribute("aria-label", "Переместить этап " + (stepIndex + 1) + " ниже");
    down.disabled = stepIndex === item.steps.length - 1;
    const remove = button("Удалить этап", "", () => {
      item.steps.splice(stepIndex, 1);
      rebuildEditor("step-" + index + "-" + Math.min(stepIndex, item.steps.length - 1));
    });
    remove.disabled = item.steps.length === 1;
    controls.append(up, down, remove);
    row.append(controls);
    card.append(row);
  }
  card.append(
    button("+ Этап", "inline-button", () => {
      item.steps.push("");
      rebuildEditor("step-" + index + "-" + (item.steps.length - 1));
    }),
    field("Когда цель достигнута", item.outcome, "scenario-result-" + index, (value) => {item.outcome = value;}, {tag: "textarea"}),
  );
  if (draft.scenarios.length > 1) {
    card.append(button("Удалить сценарий", "inline-button", () => {
      draft.scenarios.splice(index, 1);
      rebuildEditor("scenario-name-0");
    }));
  }
  return card;
}

function cancelEditor() {
  if (!discardEdits()) return;
  if (panel.kind === "goal" && panel.goalIndex != null) {
    delete panel.draft;
    renderPanel();
    title.focus();
  } else {
    closePanel();
  }
}

function saveEditor(event) {
  event.preventDefault();
  const blank = Array.from(event.currentTarget.querySelectorAll("input[type=text], input:not([type]), textarea"))
    .find((control) => !control.value.trim());
  if (blank) {
    blank.setCustomValidity("Заполните это поле.");
    blank.reportValidity();
    return;
  }
  const {kind, segmentIndex, goalIndex, draft} = panel;
  if (kind === "segment") {
    const index = segmentIndex ?? segments.length;
    segments[index] = draft;
    if (filter !== "all" && filter !== draft.audience) setFilter(draft.audience);
    else renderBoard();
    persist();
    closePanel("edit-segment-" + index);
    return;
  }

  const goals = segments[segmentIndex].goals;
  const index = goalIndex ?? goals.length;
  goals[index] = draft;
  panel.goalIndex = index;
  panel.openerId = "goal-" + segmentIndex + "-" + index;
  panel.original = draft;
  delete panel.draft;
  renderBoard();
  persist();
  renderPanel();
  title.focus();
}

function removeItem() {
  const {kind, original, segmentIndex, goalIndex} = panel;
  const segmentRemoval = kind === "segment";
  const subject = segmentRemoval ? "сегмент «" + original.name + "» со всеми целями" : "цель «" + original.title + "»";
  if (!window.confirm("Удалить " + subject + "?")) return;
  if (segmentRemoval) segments.splice(segmentIndex, 1);
  else segments[segmentIndex].goals.splice(goalIndex, 1);
  renderBoard();
  persist();
  closePanel(segmentRemoval ? "add-segment" : "add-goal-" + segmentIndex);
}

for (const control of document.querySelectorAll("[data-filter]")) {
  control.addEventListener("click", () => setFilter(control.dataset.filter));
}
byId("add-segment").addEventListener("click", (event) => openSegment(null, event.currentTarget));
byId("close-drawer").addEventListener("click", requestClose);
drawer.addEventListener("cancel", (event) => {
  event.preventDefault();
  requestClose();
});
let backdropPress = false;
drawer.addEventListener("pointerdown", (event) => {backdropPress = event.target === drawer;});
drawer.addEventListener("click", (event) => {
  if (backdropPress && event.target === drawer) requestClose();
  backdropPress = false;
});

byId("export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({format, segments}, null, 2)], {type: "application/json"});
  const url = URL.createObjectURL(blob);
  const link = element("a");
  link.href = url;
  link.download = "electromontage-expo-journey.json";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

const fileInput = byId("import-file");
byId("import").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async () => {
  const [file] = fileInput.files;
  fileInput.value = "";
  if (!file) return;
  try {
    const imported = read(await file.text());
    if (drawer.open) {
      status("Закройте редактор и повторите импорт карты.", true);
      return;
    }
    if (!window.confirm("Заменить текущую карту данными из файла?")) return;
    segments = imported;
    setFilter("all");
    persist("Карта импортирована и сохранена");
  } catch {
    status("Не удалось загрузить карту. Выберите JSON, скачанный из карты целей.", true);
  }
});

renderBoard();
