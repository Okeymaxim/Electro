"use strict";

const storageKey = "electromontage-expo-2027-structure-v1";
const structureFormat = "electromontage-expo-2027-structure-v2";
const byId = (id) => document.getElementById(id);
const branches = byId("branches");
const homeNode = byId("home-node");
const staffPages = byId("staff-pages");
const library = byId("section-library");
const libraryToolbar = byId("library-toolbar");
const libraryPageFilter = byId("library-page-filter");
const treeView = byId("site-tree");
const showStructure = byId("show-structure");
const showLibrary = byId("show-library");
const drawer = byId("drawer");
const title = byId("page-title");
const panelBody = byId("page-body");
const panelActions = byId("page-actions");
const imageTypes = new Map([
  ["png", "image/png"], ["jpg", "image/jpeg"], ["jpeg", "image/jpeg"], ["webp", "image/webp"],
]);
const maxImageBytes = 15 * 1024 * 1024;
const uploadsByDraft = new WeakMap();
const pageDefaults = new Map(pagesIn(initialStructure).map((item) => [item.id, item]));
let structure = structuredClone(initialStructure);
let view = "structure";
let selected = null;
let draft = null;
let database;
let saving = false;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function button(text, className, action) {
  const node = element("button", className, text);
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}

function status(message, error = false) {
  const node = byId("save-status");
  node.textContent = message;
  node.classList.toggle("error", error);
}

function hasText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function validSection(part, legacy) {
  return part && hasText(part.title) && hasText(part.description) &&
    (legacy || (hasText(part.headline) && sectionTypes.has(part.type))) &&
    (part.interfaceNotes === undefined || typeof part.interfaceNotes === "string") &&
    (part.aiComment === undefined || typeof part.aiComment === "string") &&
    (part.screenshots === undefined || (Array.isArray(part.screenshots) &&
      part.screenshots.every((image) => image && hasText(image.name) && typeof image.data === "string" &&
        image.data.length <= Math.ceil(maxImageBytes / 3) * 4 + 32 &&
        /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image.data))));
}

function validPage(item, legacy, depth = 0) {
  return item && typeof item.id === "string" && /^[a-z][a-z0-9-]*$/.test(item.id) &&
    (legacy || (pageTypes.has(item.type) && (item.id === "home") === (item.type === "home") &&
      (item.id !== "home" || depth === 0))) &&
    hasText(item.title) && hasText(item.purpose) && Array.isArray(item.sections) &&
    item.sections.every((part) => validSection(part, legacy)) &&
    Array.isArray(item.children) &&
    (legacy || item.id !== "home" || item.children.length === 0) &&
    (depth === 0 ? item.children.every((child) => validPage(child, legacy, 1)) : item.children.length === 0);
}

function pagesIn(pages) {
  return pages.flatMap((item) => [item, ...item.children]);
}

function copyFingerprint(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
}

function refreshPageCopy(item, prior = priorStructureCopy[item.id]) {
  const defaults = pageDefaults.get(item.id);
  if (!defaults || !prior) return;
  if (copyFingerprint(item.purpose) === prior.purpose ||
      (item.id === "home" && item.purpose === "Точка входа в основные сценарии выставки. Секции главной можно добавить в редакторе страницы.")) {
    item.purpose = defaults.purpose;
  }
  const knownSections = new Map();
  for (const part of defaults.sections) {
    const previous = Object.hasOwn(prior.sections, part.title) ? prior.sections[part.title] : null;
    const existing = item.sections.find((entry) => entry.title === part.title || (previous &&
      (copyFingerprint(entry.description) === previous[0] || copyFingerprint(entry.headline) === previous[1])));
    if (!existing) continue;
    knownSections.set(part.title, existing);
    if (!previous) continue;
    if (copyFingerprint(existing.description) === previous[0]) existing.description = part.description;
    if (copyFingerprint(existing.headline) === previous[1]) existing.headline = part.headline;
    if (existing.type === previous[2]) existing.type = part.type;
    if (previous[3] && copyFingerprint(existing.interfaceNotes ?? "") === previous[3]) {
      existing.interfaceNotes = part.interfaceNotes;
    }
  }
  const currentOrder = item.sections.map((part) => part.title).join("\n");
  const originalVisitorOrder = ["Кому и зачем ехать", "Примеры визита под задачу", "Даты, часы и условия входа",
    "Как провести день на выставке", "Проезд и вход", "Частые вопросы и помощь", "Переход к регистрации"].join("\n");
  if (item.id === "visitors" && currentOrder === originalVisitorOrder) {
    item.sections.unshift(...item.sections.splice(2, 1));
  }
  defaults.sections.forEach((part, index) => {
    if (knownSections.has(part.title)) return;
    const next = defaults.sections.slice(index + 1).find((candidate) => knownSections.has(candidate.title));
    const copy = structuredClone(part);
    item.sections.splice(next ? item.sections.indexOf(knownSections.get(next.title)) : item.sections.length, 0, copy);
  });
}

function refreshHomeSections(home) {
  const sections = home.sections;
  const program = sections.find((part) => part.title === "Программа и экспоненты");
  if (program && !sections.some((part) => part.title === "Программа")) program.title = "Программа";
  const priorOrder = ["Hero", "Для кого", "Схема павильона", "Тематика выставки", "Программа",
    "Посещение и участие", "Место проведения", "Подвал"];
  if (sections.length === priorOrder.length && sections.every((part, index) => part.title === priorOrder[index])) {
    [sections[5], sections[6]] = [sections[6], sections[5]];
  }
  const prior = priorStructureCopy.home;
  refreshPageCopy(home, {
    ...prior,
    sections: {
      ...prior.sections,
      "Программа": ["rd5ys6", "xjgb48", "standard", "sv8hhx"],
      "Место проведения": ["h5mee4", "6nu9ea", "standard", "1as8tvg"],
    },
  });
}

function migratePage(item, nested = false) {
  const defaults = pageDefaults.get(item.id);
  return {
    ...item,
    type: defaults?.type ?? (nested ? "detail" : "section"),
    sections: item.sections.map((part) => {
      const original = defaults?.sections.find((entry) => entry.title === part.title || entry.description === part.description);
      return {...part, headline: original?.headline ?? part.title, type: original?.type ?? "standard"};
    }),
    children: item.children.map((child) => migratePage(child, true)),
  };
}

function addDefaultInterfaceNotes(item) {
  const defaults = pageDefaults.get(item.id)?.sections ?? [];
  return {
    ...item,
    sections: item.sections.map((part) => {
      if (part.interfaceNotes !== undefined) return part;
      const original = defaults.find((entry) => entry.title === part.title) ??
        defaults.find((entry) => entry.headline === part.headline);
      return original ? {...part, interfaceNotes: original.interfaceNotes} : part;
    }),
    children: item.children.map(addDefaultInterfaceNotes),
  };
}

function readStructure(source) {
  const data = typeof source === "string" ? JSON.parse(source) : source;
  let pages = data?.pages;
  if (data?.format === storageKey && Array.isArray(data.groups) &&
      data.groups.every((group) => Array.isArray(group?.pages) && group.pages.every((item) => validPage(item, true)))) {
    pages = data.groups.flatMap((group) => group.pages.map((item) => migratePage(item)));
    if (!pages.some((item) => item.id === "home")) pages.unshift(structuredClone(pageDefaults.get("home")));
    if (!pages.some((item) => item.id === "admin")) pages.push(structuredClone(pageDefaults.get("admin")));
  } else if (data?.format !== structureFormat) {
    throw new Error("Некорректный формат");
  }
  if (!Array.isArray(pages) || !pages.every((item) => validPage(item, false)) ||
      !pages.some((item) => item.id === "home")) {
    throw new Error("Некорректная структура");
  }
  const ids = pagesIn(pages).map((item) => item.id);
  if (new Set(ids).size !== ids.length) throw new Error("Повторяющиеся идентификаторы");
  if (data.structureRevision !== 3) {
    pages = structuredClone(pages);
    const homeIndex = pages.findIndex((item) => item.id === "home");
    refreshHomeSections(pages[homeIndex]);
    if (!ids.includes("about")) pages.splice(homeIndex + 1, 0, structuredClone(pageDefaults.get("about")));
    if (data.structureRevision !== 2) {
      pagesIn(pages).filter((item) => item.id !== "home").forEach((item) => refreshPageCopy(item));
      const admin = pages.find((item) => item.id === "admin");
      if (admin) {
        const existingIds = new Set(ids);
        for (const child of pageDefaults.get("admin").children) {
          if (!existingIds.has(child.id)) admin.children.push(structuredClone(child));
        }
      }
    }
  }
  return pages.map(addDefaultInterfaceNotes);
}

function serialize(spacing = 0) {
  return JSON.stringify(structureSnapshot(), null, spacing);
}

function structureSnapshot() {
  return {format: structureFormat, structureRevision: 3, pages: structure};
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(storageKey, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Хранилище занято"));
  });
}

function accessDraft(mode, operation) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction("drafts", mode);
    const request = operation(transaction.objectStore("drafts"));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = transaction.onerror = () => reject(transaction.error);
  });
}

async function persist(message = "Сохранено в браузере") {
  try {
    if (database) await accessDraft("readwrite", (store) => store.put(structureSnapshot(), "current"));
    else localStorage.setItem(storageKey, serialize());
    status(message);
    return true;
  } catch {
    status("Браузер не сохранил правки. Скачайте JSON перед закрытием вкладки.", true);
    return false;
  }
}

async function initialize() {
  let saved;
  try {
    database = await openDatabase();
    saved = await accessDraft("readonly", (store) => store.get("current"));
  } catch {
    // Some browsers restrict IndexedDB when the app is opened as a local file.
    database?.close();
    database = undefined;
  }
  try {
    if (saved == null) saved = localStorage.getItem(storageKey);
    if (saved) structure = readStructure(saved);
    status(saved ? "Открыт сохранённый черновик" : "Правки сохраняются в браузере");
  } catch {
    status("Черновик браузера недоступен. Открыта исходная структура.", true);
  }
  renderWorkspace();
  renderLegend();
  byId("import").disabled = byId("export").disabled = false;
  showStructure.disabled = showLibrary.disabled = false;
  const linkedPage = location.hash.match(/^#page-([\w-]+)$/);
  if (linkedPage) byId("node-" + linkedPage[1])?.click();
}

function switchView(next) {
  if (view === next) return;
  view = next;
  const showCards = view === "library";
  showStructure.setAttribute("aria-pressed", String(!showCards));
  showLibrary.setAttribute("aria-pressed", String(showCards));
  treeView.hidden = showCards;
  library.hidden = !showCards;
  libraryToolbar.hidden = !showCards;
  byId("view-description").textContent = showCards
    ? "Откройте карточку, чтобы изменить секцию, комментарий для ИИ или скриншоты."
    : "Откройте страницу, чтобы увидеть порядок секций и задачу каждой из них.";
  if (showCards) {
    homeNode.replaceChildren();
    branches.replaceChildren();
    staffPages.replaceChildren();
  } else {
    library.replaceChildren();
  }
  renderWorkspace();
}

function pageButton(item, parent = null) {
  const node = button("", "page-node", () => openPage(item, parent, node.id));
  node.id = "node-" + item.id;
  node.dataset.pageType = item.type;
  node.setAttribute("aria-haspopup", "dialog");
  node.setAttribute("aria-controls", "drawer");
  node.setAttribute("aria-expanded", String(selected?.item === item));
  const count = element("span", "page-count", item.sections.length);
  count.setAttribute("aria-label", "Секций: " + item.sections.length);
  const label = element("span", "page-node-label");
  label.append(element("strong", "", item.title));
  if (item.title !== pageTypes.get(item.type)) {
    label.append(element("span", "page-node-type", pageTypes.get(item.type)));
  }
  node.append(label, count);
  return node;
}

function renderLegend() {
  const entries = Array.from(pageTypes, ([key, name]) => {
    const node = element("li", "legend-item", name);
    node.dataset.pageType = key;
    return node;
  });
  entries.push(element("li", "legend-item legend-warmup", "Прогрев"));
  byId("page-legend").replaceChildren(...entries);
}

function renderWorkspace() {
  const pages = pagesIn(structure);
  const sections = pages.flatMap((item) => item.sections);
  const totals = [
    [pages.length, "страницы"],
    [sections.length, "секции"],
    [sections.filter((part) => part.type === "warmup").length, "для прогрева"],
  ];
  byId("totals").replaceChildren(...totals.map(([number, label]) => {
    const node = element("span");
    node.append(element("strong", "", number), document.createTextNode(label));
    return node;
  }));
  if (view === "library") {
    renderLibraryFilter();
    renderLibrary();
  } else {
    renderTree();
  }
}

function renderTree() {
  const home = structure.find((item) => item.id === "home");
  homeNode.replaceChildren(pageButton(home));
  const list = element("ul", "page-list");
  const staff = element("ul", "staff-list");
  list.setAttribute("role", "list");
  staff.setAttribute("role", "list");
  for (const item of structure) {
    if (item === home) continue;
    const row = element("li", "page-row");
    row.append(pageButton(item));
    if (item.children.length) {
      const children = element("ul", "child-list");
      children.setAttribute("role", "list");
      for (const child of item.children) {
        const childRow = element("li");
        childRow.append(pageButton(child, item));
        children.append(childRow);
      }
      row.append(children);
    }
    if (item.type === "staff") staff.append(row);
    else list.append(row);
  }
  branches.replaceChildren(list);
  staffPages.replaceChildren(staff);
  staffPages.hidden = !staff.childElementCount;
}

function libraryPages() {
  return structure.flatMap((item) => [
    {item, parent: null},
    ...item.children.map((child) => ({item: child, parent: item})),
  ]);
}

function renderLibraryFilter() {
  const selectedId = libraryPageFilter.value;
  const pages = libraryPages();
  const all = element("option", "", "Все страницы");
  all.value = "";
  const options = pages.map(({item, parent}) => {
    const name = parent ? parent.title + " → " + item.title : item.title;
    const option = element("option", "", name + " (" + item.sections.length + ")");
    option.value = item.id;
    return option;
  });
  libraryPageFilter.replaceChildren(all, ...options);
  libraryPageFilter.value = pages.some(({item}) => item.id === selectedId) ? selectedId : "";
}

function renderLibrary() {
  const selectedId = libraryPageFilter.value;
  const pages = libraryPages().filter(({item}) => !selectedId || item.id === selectedId);
  const cards = pages.flatMap(({item, parent}) =>
    item.sections.map((part, index) => libraryCard(item, parent, part, index)));
  library.classList.toggle("is-filtered", Boolean(selectedId));
  library.replaceChildren(...cards);
  if (!cards.length) {
    library.append(element("p", "empty", selectedId ? "На этой странице ещё нет секций." : "Секции ещё не добавлены."));
  }
}

function sectionCardId(item, index) {
  return "section-card-" + item.id + "-" + index;
}

function libraryCard(item, parent, part, index) {
  const images = part.screenshots ?? [];
  const card = element("article", images.length > 1 ? "library-card has-gallery" : "library-card");
  const open = button("", "library-open", () => openPage(item, parent, open.id, index));
  open.id = sectionCardId(item, index);
  open.setAttribute("aria-haspopup", "dialog");
  open.setAttribute("aria-controls", "drawer");
  open.setAttribute("aria-expanded", String(selected?.item === item && selected.sectionIndex === index));
  const preview = element("span", "library-preview");
  const copy = element("span", "library-copy");
  const meta = element("span", "library-page", item.title + " · " + (index + 1));
  meta.dataset.pageType = item.type;
  copy.append(
    meta,
    element("strong", "library-title", part.title),
    element("span", "library-headline", part.headline),
    element("span", "library-description", part.description),
  );
  if (part.type === "warmup") copy.append(warmupBadge());
  open.append(preview, copy);
  card.append(open);

  if (!images.length) {
    preview.append(element("span", "", "Скриншот не добавлен"));
    return card;
  }

  const lead = element("img");
  lead.alt = images[0].name;
  lead.loading = "lazy";
  lead.src = images[0].data;
  preview.append(lead);
  if (images.length > 1) {
    const strip = element("div", "library-thumbs");
    strip.setAttribute("role", "group");
    strip.setAttribute("aria-label", "Скриншоты секции «" + part.title + "»");
    const thumbs = images.map((image, imageIndex) => {
      const control = button("", "library-thumb", () => {
        lead.src = image.data;
        lead.alt = image.name;
        thumbs.forEach((thumb) => thumb.setAttribute("aria-pressed", String(thumb === control)));
      });
      control.title = image.name;
      control.setAttribute("aria-label", "Показать скриншот " + (imageIndex + 1) + ": " + image.name);
      control.setAttribute("aria-pressed", String(imageIndex === 0));
      const small = element("img");
      small.alt = "";
      small.loading = "lazy";
      small.src = image.data;
      control.append(small);
      return control;
    });
    strip.append(...thumbs);
    card.append(strip);
  }
  return card;
}

function activeTrigger() {
  if (!selected) return null;
  const {item, sectionIndex} = selected;
  return byId(sectionIndex == null ? "node-" + item.id : sectionCardId(item, sectionIndex));
}

function openPage(item, parent, openerId, sectionIndex = null) {
  activeTrigger()?.setAttribute("aria-expanded", "false");
  selected = {item, parent, openerId, sectionIndex};
  draft = sectionIndex == null ? null : pageDraft(item);
  activeTrigger()?.setAttribute("aria-expanded", "true");
  renderPanel();
  if (!drawer.open) drawer.showModal();
  title.focus();
}

function renderPanel() {
  const {item, parent, sectionIndex} = selected;
  const context = sectionIndex == null ? [pageTypes.get(item.type), parent?.title] : [item.title, "Секция"];
  byId("page-context").textContent = context.filter(Boolean).join(" / ");
  title.textContent = sectionIndex == null
    ? draft ? "Править страницу" : item.title
    : item.sections[sectionIndex].title;
  panelBody.replaceChildren();
  panelActions.replaceChildren();
  if (draft) renderEditor();
  else renderDetails(item);
  panelBody.scrollTop = 0;
}

function warmupBadge() {
  return element("span", "warmup-badge", sectionTypes.get("warmup"));
}

function renderDetails(item) {
  panelBody.append(element("p", "description", item.purpose));

  if (item.sections.length) {
    const header = element("div", "section-heading");
    const list = element("ol", "section-list");
    list.setAttribute("role", "list");
    const disclosures = item.sections.map((part, index) => {
      const row = element("li");
      const details = element("details", "section-details");
      const summary = element("summary");
      const number = element("span", "section-number", String(index + 1).padStart(2, "0"));
      number.setAttribute("aria-hidden", "true");
      summary.append(number, document.createTextNode(part.title));
      if (part.type === "warmup") summary.append(warmupBadge());
      if (hasText(part.aiComment) || part.screenshots?.length) {
        summary.append(element("span", "materials-tag", "Материалы для ИИ"));
      }
      const heading = element("p", "section-headline");
      heading.append(element("strong", "", "Заголовок на сайте"), document.createTextNode(part.headline));
      details.append(summary, heading, element("p", "", part.description));
      if (hasText(part.interfaceNotes)) {
        const notes = element("p", "section-headline section-interface");
        notes.append(element("strong", "", "Интерфейс"), document.createTextNode(part.interfaceNotes));
        details.append(notes);
      }
      details.append(sectionMaterials(item, part, index));
      row.append(details);
      list.append(row);
      return details;
    });
    const toggle = button("Раскрыть все", "", () => {
      const open = disclosures.some((details) => !details.open);
      for (const details of disclosures) details.open = open;
      syncToggle();
    });
    function syncToggle() {
      toggle.textContent = disclosures.every((details) => details.open) ? "Свернуть все" : "Раскрыть все";
    }
    for (const details of disclosures) details.addEventListener("toggle", syncToggle);
    header.append(element("h3", "", "Секции сверху вниз"), toggle);
    panelBody.append(header, list);
  } else {
    panelBody.append(element("p", "empty", "Секции ещё не добавлены."));
  }

  if (item.children.length) {
    const related = element("div", "section-links");
    for (const child of item.children) {
      related.append(button(child.title, "", () => openPage(child, item, selected.openerId)));
    }
    panelBody.append(element("h3", "section-links-title", "Вложенные страницы"), related);
  }

  panelActions.append(button("Править страницу", "primary", () => openEditor(item, "edit-title")));
}

function sectionMaterials(item, part, index) {
  const materials = element("div", "section-materials");
  if (hasText(part.aiComment)) {
    materials.append(element("h4", "", "Комментарий для ИИ"), element("p", "ai-comment", part.aiComment));
  }
  if (part.screenshots?.length) {
    materials.append(element("h4", "", "Скриншоты"), screenshotGallery(part));
  }
  materials.append(button("Править комментарий и скриншоты", "materials-edit",
    () => openEditor(item, "section-comment-" + index)));
  return materials;
}

function screenshotGallery(part, onRemove) {
  const list = element("ul", "screenshot-list");
  list.setAttribute("role", "list");
  for (const [index, image] of (part.screenshots ?? []).entries()) {
    const item = element("li", "screenshot-card");
    const preview = element("img", "screenshot-preview");
    preview.alt = "Скриншот «" + image.name + "»";
    preview.loading = "lazy";
    preview.src = image.data;
    const link = element("a", "", image.name);
    link.href = image.data;
    link.download = image.name;
    link.setAttribute("aria-label", "Скачать «" + image.name + "»");
    item.append(preview, link);
    if (onRemove) {
      const remove = button("Удалить", "", () => onRemove(index));
      remove.setAttribute("aria-label", "Удалить скриншот «" + image.name + "»");
      item.append(remove);
    }
    list.append(item);
  }
  return list;
}

function openEditor(item, focusId) {
  draft = pageDraft(item);
  renderPanel();
  byId(focusId).focus();
}

function pageDraft({title, purpose, sections}) {
  return structuredClone({title, purpose, sections});
}

function field(label, id, value, update, tag = "input", required = true) {
  const wrapper = element("label", "", label);
  const input = element(tag);
  input.id = id;
  input.required = required;
  input.value = value;
  input.addEventListener("input", () => {
    input.setCustomValidity("");
    update(input.value);
  });
  wrapper.append(input);
  return wrapper;
}

function readScreenshot(file) {
  const extension = file.name.split(".").pop().toLowerCase();
  const type = file.type || imageTypes.get(extension);
  if (!Array.from(imageTypes.values()).includes(type)) throw new Error("выберите PNG, JPEG или WebP");
  if (!file.size) throw new Error("файл пуст");
  if (file.size > maxImageBytes) throw new Error("размер превышает 15 МБ");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({name: file.name, data: reader.result});
    reader.onerror = reader.onabort = () => reject(new Error("не удалось прочитать файл"));
    reader.readAsDataURL(file.type ? file : new Blob([file], {type}));
  });
}

function refreshScreenshots(part, index, focusUpload = false) {
  const gallery = byId("screenshots-" + index);
  gallery.replaceChildren(editableScreenshots(part, index));
  if (focusUpload) byId("upload-" + index).focus();
}

function editableScreenshots(part, index) {
  return screenshotGallery(part, (imageIndex) => {
    part.screenshots.splice(imageIndex, 1);
    if (!part.screenshots.length) delete part.screenshots;
    refreshScreenshots(part, index, true);
  });
}

async function attachScreenshots(part, input) {
  const files = Array.from(input.files);
  input.value = "";
  if (!files.length) return;
  const currentDraft = draft;
  uploadsByDraft.set(currentDraft, (uploadsByDraft.get(currentDraft) ?? 0) + 1);
  byId("save-page").disabled = true;
  const results = await Promise.allSettled(files.map(async (file) => readScreenshot(file)));
  uploadsByDraft.set(currentDraft, uploadsByDraft.get(currentDraft) - 1);
  if (draft !== currentDraft) return;
  byId("save-page").disabled = Boolean(uploadsByDraft.get(draft));
  const index = draft.sections.indexOf(part);
  if (index === -1) return;
  const images = results.filter((result) => result.status === "fulfilled").map((result) => result.value);
  if (images.length) {
    part.screenshots = [...(part.screenshots ?? []), ...images];
    refreshScreenshots(part, index);
  }
  const errors = results.flatMap((result, fileIndex) =>
    result.status === "rejected" ? [files[fileIndex].name + " — " + result.reason.message] : []);
  const feedback = byId("upload-status-" + index);
  feedback.classList.toggle("error", Boolean(errors.length));
  feedback.textContent = errors.length ? errors.join(". ") : "Скриншоты добавлены.";
}

function screenshotEditor(part, index) {
  const block = element("div", "screenshot-editor");
  const label = element("label", "", "Прикрепить скриншоты");
  const input = element("input");
  input.id = "upload-" + index;
  input.type = "file";
  input.accept = Array.from(new Set(imageTypes.values())).join(",");
  input.multiple = true;
  const help = element("div", "upload-help", "PNG, JPEG или WebP, до 15 МБ на файл.");
  help.id = "upload-help-" + index;
  input.setAttribute("aria-describedby", help.id);
  input.addEventListener("change", () => void attachScreenshots(part, input));
  label.append(input);
  const feedback = element("div", "upload-status");
  feedback.id = "upload-status-" + index;
  feedback.setAttribute("role", "status");
  const gallery = element("div");
  gallery.id = "screenshots-" + index;
  gallery.append(editableScreenshots(part, index));
  block.append(label, help, feedback, gallery);
  return block;
}

function rebuildEditor(id) {
  const scroll = panelBody.scrollTop;
  renderPanel();
  panelBody.scrollTop = scroll;
  byId(id)?.focus();
}

function editSection(part, index, single = false) {
  const card = element("fieldset", "scenario");
  const typeField = element("label", "", "Тип секции");
  const typeSelect = element("select");
  for (const [key, label] of sectionTypes) {
    const choice = element("option", "", label);
    choice.value = key;
    typeSelect.append(choice);
  }
  typeSelect.id = "section-type-" + index;
  typeSelect.value = part.type;
  typeSelect.addEventListener("change", () => {part.type = typeSelect.value;});
  typeField.append(typeSelect);
  card.append(
    element("legend", "", "Секция " + (index + 1)),
    field("Название в структуре", "section-title-" + index, part.title, (value) => {part.title = value;}),
    field("Заголовок на сайте", "section-headline-" + index, part.headline, (value) => {part.headline = value;}),
    typeField,
    field("Что показать и какую задачу решаем", "section-description-" + index, part.description,
      (value) => {part.description = value;}, "textarea"),
    field("Интерфейс", "section-interface-" + index, part.interfaceNotes ?? "",
      (value) => {part.interfaceNotes = value.trim();}, "textarea", false),
    field("Комментарий для ИИ", "section-comment-" + index, part.aiComment ?? "", (value) => {
      if (value) part.aiComment = value;
      else delete part.aiComment;
    }, "textarea", false),
    screenshotEditor(part, index),
  );
  if (single) return card;
  const move = (offset) => {
    const next = index + offset;
    const parts = draft.sections;
    [parts[index], parts[next]] = [parts[next], parts[index]];
    rebuildEditor("section-title-" + next);
  };
  const up = button("↑", "", () => move(-1));
  up.setAttribute("aria-label", "Переместить секцию " + (index + 1) + " выше");
  up.disabled = index === 0;
  const down = button("↓", "", () => move(1));
  down.setAttribute("aria-label", "Переместить секцию " + (index + 1) + " ниже");
  down.disabled = index === draft.sections.length - 1;
  const remove = button("Удалить секцию", "", () => {
    draft.sections.splice(index, 1);
    const nearby = Math.min(index, draft.sections.length - 1);
    rebuildEditor(nearby < 0 ? "add-section" : "section-title-" + nearby);
  });
  const controls = element("div", "step-buttons");
  controls.append(up, down, remove);
  card.append(controls);
  return card;
}

function renderEditor() {
  const form = element("form", "edit-form structure-form");
  form.id = "page-editor";
  form.addEventListener("submit", savePage);
  const {sectionIndex} = selected;
  if (sectionIndex != null) {
    form.append(editSection(draft.sections[sectionIndex], sectionIndex, true));
  } else {
    form.append(
      field("Название страницы", "edit-title", draft.title, (value) => {draft.title = value;}),
      field("Задача страницы", "edit-purpose", draft.purpose, (value) => {draft.purpose = value;}, "textarea"),
    );
    for (const [index, part] of draft.sections.entries()) form.append(editSection(part, index));
    const add = button("+ Секция", "inline-button", () => {
      draft.sections.push(section("", "", ""));
      rebuildEditor("section-title-" + (draft.sections.length - 1));
    });
    add.id = "add-section";
    form.append(add);
  }
  panelBody.append(form);

  const submit = element("button", "primary", "Сохранить");
  submit.id = "save-page";
  submit.type = "submit";
  submit.disabled = Boolean(uploadsByDraft.get(draft));
  submit.setAttribute("form", form.id);
  panelActions.append(submit, button("Отмена", "", () => {
    if (sectionIndex != null) {
      closePanel();
      return;
    }
    if (!discardEdits()) return;
    draft = null;
    renderPanel();
    title.focus();
  }));
}

async function savePage(event) {
  event.preventDefault();
  if (saving || uploadsByDraft.get(draft)) return;
  const blank = Array.from(event.currentTarget.querySelectorAll("input[required], textarea[required]"))
    .find((input) => !input.value.trim());
  if (blank) {
    blank.setCustomValidity("Заполните это поле.");
    blank.reportValidity();
    return;
  }
  saving = true;
  event.currentTarget.inert = panelActions.inert = true;
  const {item, sectionIndex} = selected;
  if (sectionIndex == null) Object.assign(item, draft);
  else item.sections[sectionIndex] = draft.sections[sectionIndex];
  draft = null;
  const stored = await persist();
  saving = panelActions.inert = false;
  renderWorkspace();
  if (sectionIndex != null) {
    if (stored) {
      closePanel();
      return;
    }
    draft = pageDraft(item);
  }
  renderPanel();
  if (!stored) {
    const warning = element("div", "upload-status", "Браузер не сохранил правки. Скачайте JSON перед закрытием.");
    warning.setAttribute("role", "alert");
    panelActions.prepend(warning, button("Скачать JSON", "", downloadStructure));
  }
  title.focus();
}

function discardEdits() {
  if (saving) return false;
  if (!draft) return true;
  const {title, purpose, sections} = selected.item;
  const dirty = uploadsByDraft.get(draft) || JSON.stringify(draft) !== JSON.stringify({title, purpose, sections});
  return !dirty || window.confirm("Закрыть редактор без сохранения правок?");
}

function closePanel() {
  if (!discardEdits()) return;
  activeTrigger()?.setAttribute("aria-expanded", "false");
  const opener = byId(selected.openerId);
  selected = null;
  draft = null;
  drawer.close();
  opener?.focus();
}

showStructure.addEventListener("click", () => switchView("structure"));
showLibrary.addEventListener("click", () => switchView("library"));
libraryPageFilter.addEventListener("change", renderLibrary);
byId("close-drawer").addEventListener("click", closePanel);
drawer.addEventListener("cancel", (event) => {
  event.preventDefault();
  closePanel();
});
let backdropPress = false;
drawer.addEventListener("pointerdown", (event) => {backdropPress = event.target === drawer;});
drawer.addEventListener("click", (event) => {
  if (backdropPress && event.target === drawer) closePanel();
  backdropPress = false;
});

function downloadStructure() {
  const url = URL.createObjectURL(new Blob([serialize(2)], {type: "application/json"}));
  const link = element("a");
  link.href = url;
  link.download = "electromontage-expo-structure.json";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

byId("export").addEventListener("click", downloadStructure);

const fileInput = byId("import-file");
byId("import").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async () => {
  const [file] = fileInput.files;
  fileInput.value = "";
  if (!file) return;
  try {
    const replacement = readStructure(await file.text());
    if (drawer.open) {
      status("Закройте редактор и повторите импорт.", true);
      return;
    }
    if (!window.confirm("Заменить текущую структуру данными из файла?")) return;
    structure = replacement;
    renderWorkspace();
    await persist("Структура импортирована и сохранена");
  } catch {
    status("Не удалось загрузить структуру. Выберите JSON, скачанный из вкладки «Структура сайта».", true);
  }
});

void initialize();
