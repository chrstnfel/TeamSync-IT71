// TEAMSYNC web client (C3): screens S1-S9 in a browser, kept in sync with the
// Android app through the same Firestore data and Security Rules.

import * as api from "./api.js";
import { C, TASK_STATUSES, normalizeEmail, projectRole, toAppDate, formatDate } from "./data-contract.js";

const view = document.getElementById("view");
const titleEl = document.getElementById("title");
const whoEl = document.getElementById("who");
const btnBack = document.getElementById("btnBack");
const btnLogout = document.getElementById("btnLogout");
const banner = document.getElementById("banner");

// Listeners of the current screen; removed when the screen changes (4.3.5).
let unsubs = [];
const clearListeners = () => { unsubs.forEach((u) => u && u()); unsubs = []; };

/** Escapes user text before it is put into HTML. */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function showBanner(text, isError = false) {
  banner.textContent = text;
  banner.classList.toggle("error", isError);
  banner.classList.toggle("hidden", !text);
}
const showError = (e) => showBanner(api.friendlyError(e), true);

// Offline notice (NFR-04): real-time features need a connection.
window.addEventListener("offline", () => showBanner("You are offline. Changes will sync when you reconnect.", true));
window.addEventListener("online", () => showBanner(""));

const statusClass = (s) => (s === C.STATUS_DONE ? "done" : s === C.STATUS_IN_PROGRESS ? "progress" : "todo");
const roleLabel = (r) => ({ manager: "Project Manager", member: "Project Member", teacher: "Teacher" }[r] || "");

// ---------- Presentation helpers (icons, avatars); no effect on data ----------
const ICONS = {
  tasks: "M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z",
  chat: "M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 9h12v2H6V9zm8 5H6v-2h8v2zm4-6H6V6h12v2z",
  files: "M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z",
  team: "M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z",
  calendar: "M19 4h-1V2h-2v2H8V2H6v2H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10zm0-12H5V6h14v2z",
  person: "M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z",
  bell: "M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z",
  add: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z",
  send: "M2.01 21L23 12 2.01 3 2 10l15 2-15 2z",
  upload: "M9 16h6v-6h4l-7-7-7 7h4v6zm-4 2h14v2H5v-2z",
  download: "M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z",
  link: "M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z",
  open: "M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z",
  doc: "M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z",
  image: "M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z",
  mail: "M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z",
  feedback: "M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-7 12h-2v-2h2v2zm0-4h-2V6h2v4z",
  chart: "M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM9 17H7v-7h2v7zm4 0h-2V7h2v10zm4 0h-2v-4h2v4z",
  trash: "M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z",
  edit: "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z",
};

/** Date -> "yyyy-mm-dd" (local) for <input type="date">. */
const toISODate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** "M/d/yyyy" (project due date text) -> "yyyy-mm-dd". */
function appDateToISO(s) {
  const m = String(s || "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : "";
}

/** Styled yes/no dialog; resolves true when the user confirms. */
function confirmDialog({ title, message, ok = "Delete" }) {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.className = "modal-backdrop";
    wrap.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="mTitle">
        <span class="tile danger">${icon("trash", "")}</span>
        <h3 id="mTitle">${esc(title)}</h3>
        <p class="muted">${esc(message)}</p>
        <div class="row" style="justify-content:flex-end;margin-top:6px">
          <button type="button" class="secondary" data-a="cancel">Cancel</button>
          <button type="button" class="danger" data-a="ok">${esc(ok)}</button>
        </div>
      </div>`;
    const close = (v) => { wrap.remove(); document.removeEventListener("keydown", onKey); resolve(v); };
    const onKey = (e) => { if (e.key === "Escape") close(false); };
    wrap.onclick = (e) => { if (e.target === wrap) close(false); };
    wrap.querySelector('[data-a="cancel"]').onclick = () => close(false);
    wrap.querySelector('[data-a="ok"]').onclick = () => close(true);
    document.addEventListener("keydown", onKey);
    document.body.appendChild(wrap);
    wrap.querySelector('[data-a="cancel"]').focus();
  });
}
const icon = (name, cls = "i") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
const AVATAR_COLORS = ["#4F6BED", "#0EA5E9", "#14B8A6", "#22C55E", "#F59E0B", "#EF4444", "#EC4899", "#8B5CF6", "#1B1F6B"];
function initials(name) {
  const parts = String(name || "?").replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] || "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
function avatar(name, size = "") {
  let h = 0;
  for (const ch of String(name || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `<span class="avatar ${size}" style="background:${AVATAR_COLORS[h % AVATAR_COLORS.length]}" aria-hidden="true">${esc(initials(name))}</span>`;
}
/** Icon tile for a shared file, by kind and extension. */
function fileTile(f) {
  if (f.kind !== C.KIND_UPLOAD) return `<span class="tile link">${icon("link")}</span>`;
  const ext = (String(f.fileName).split(".").pop() || "").toLowerCase();
  if (ext === "pdf") return `<span class="tile pdf">${icon("doc")}</span>`;
  if (["png", "jpg", "jpeg", "gif", "webp", "svg"].includes(ext)) return `<span class="tile img">${icon("image")}</span>`;
  if (["xls", "xlsx", "csv"].includes(ext)) return `<span class="tile sheet">${icon("chart")}</span>`;
  return `<span class="tile doc">${icon("doc")}</span>`;
}

btnLogout.onclick = () => api.logout();
btnBack.onclick = () => showDashboard();

// ======================= S1 Login / Register =======================

function showAuth() {
  clearListeners();
  titleEl.textContent = "TEAMSYNC";
  whoEl.textContent = "";
  btnBack.classList.add("hidden");
  btnLogout.classList.add("hidden");
  document.body.classList.add("auth-mode");

  view.innerHTML = `
    <div class="auth fade-in">
      <section class="auth-brand">
        <div>
          <span class="logo">${icon("team", "")}</span>
          <h1>TEAMSYNC</h1>
          <p>Plan tasks, chat, share files and follow progress with your group in real time.</p>
        </div>
        <ul class="features">
          <li><span class="tile">${icon("tasks", "")}</span>Assign tasks and track their status</li>
          <li><span class="tile">${icon("chat", "")}</span>Chat with your project team</li>
          <li><span class="tile">${icon("files", "")}</span>Share files and links in one place</li>
          <li><span class="tile">${icon("chart", "")}</span>Teachers follow progress and give feedback</li>
        </ul>
      </section>
      <section class="auth-form">
        <h2 id="authTitle">Welcome back</h2>
        <p class="muted" id="authSub">Log in to see your projects.</p>
        <div class="tabs">
          <button class="tab active" data-t="login">Log In</button>
          <button class="tab" data-t="register">Register</button>
        </div>
        <form id="fLogin" class="panel">
          <label>Email<input name="email" type="email" placeholder="you@example.com" autocomplete="email" required></label>
          <label>Password<input name="password" type="password" placeholder="Your password" autocomplete="current-password" required minlength="6"></label>
          <button class="primary">Log In</button>
        </form>
        <form id="fRegister" class="panel hidden">
          <label>Full name<input name="name" placeholder="Juan Dela Cruz" autocomplete="name" required></label>
          <label>Email<input name="email" type="email" placeholder="you@example.com" autocomplete="email" required></label>
          <label>Password<input name="password" type="password" placeholder="At least 6 characters" autocomplete="new-password" required minlength="6"></label>
          <button class="primary">Create account</button>
        </form>
      </section>
    </div>`;

  const fLogin = view.querySelector("#fLogin");
  const fRegister = view.querySelector("#fRegister");
  view.querySelectorAll(".tab").forEach((t) => (t.onclick = () => {
    view.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
    fLogin.classList.toggle("hidden", t.dataset.t !== "login");
    fRegister.classList.toggle("hidden", t.dataset.t !== "register");
    const reg = t.dataset.t === "register";
    view.querySelector("#authTitle").textContent = reg ? "Create your account" : "Welcome back";
    view.querySelector("#authSub").textContent = reg ? "Join your group's projects in a minute." : "Log in to see your projects.";
  }));

  fLogin.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(fLogin);
    try { await api.login(f.get("email"), f.get("password")); } catch (err) { showError(err); }
  };
  fRegister.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(fRegister);
    try { await api.register(f.get("name").trim(), f.get("email"), f.get("password")); } catch (err) { showError(err); }
  };
}

// ======================= S2 Dashboard =======================

let remindersShown = false;

function showDashboard() {
  clearListeners();
  showBanner("");
  document.body.classList.remove("auth-mode");
  titleEl.textContent = "TEAMSYNC";
  btnBack.classList.add("hidden");
  btnLogout.classList.remove("hidden");
  const first = String(api.myName() || "").split(/[\s@]/)[0];
  const today = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

  view.innerHTML = `
    <div class="page-head fade-in">
      <div>
        <div class="eyebrow">${esc(today)}</div>
        <h2>Welcome back${first ? ", " + esc(first) : ""}</h2>
        <div class="muted">Here are the projects you are part of.</div>
      </div>
      <button id="btnNew" class="primary">${icon("add", "")}New project</button>
    </div>
    <form id="fNew" class="panel hidden fade-in">
      <div class="panel-title"><span class="tile">${icon("add", "")}</span>Create a project</div>
      <div class="fields">
        <label>Project name<input name="name" placeholder="e.g. TEAMSYNC Capstone" required></label>
        <label>Course code<input name="code" placeholder="e.g. IT71A" required></label>
        <label>Due date<input name="due" type="date" required></label>
      </div>
      <div class="row"><button class="primary">Create project</button>
        <button type="button" id="btnCancel" class="secondary">Cancel</button></div>
    </form>
    <div id="reminders"></div>
    <div id="list" class="grid"><p class="empty">Loading…</p></div>`;

  const fNew = view.querySelector("#fNew");
  view.querySelector("#btnNew").onclick = () => fNew.classList.toggle("hidden");
  view.querySelector("#btnCancel").onclick = () => fNew.classList.add("hidden");
  fNew.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(fNew);
    try {
      await api.createProject(f.get("name").trim(), f.get("code").trim(), toAppDate(f.get("due")));
      fNew.reset();
      fNew.classList.add("hidden");
    } catch (err) { showError(err); }
  };

  unsubs.push(api.watchMyProjects((projects) => {
    const list = view.querySelector("#list");
    if (!list) return;
    if (!projects.length) {
      list.innerHTML = `<p class="empty">No projects yet. Create one, or ask your Project Manager to invite you.</p>`;
      return;
    }
    list.innerHTML = projects.map((p) => {
      const role = projectRole(p, api.me());
      const people = (p.memberIds || []).length;
      return `
      <div class="card click project fade-in" data-id="${esc(p.id)}" tabindex="0">
        <div class="project-top">
          <span class="tile">${esc(initials(p.projectName))}</span>
          <span class="badge role ${esc(role)}">${esc(roleLabel(role))}</span>
        </div>
        <div>
          <h3>${esc(p.projectName)}</h3>
          <div class="muted">${esc(p.courseCode)}</div>
        </div>
        <div class="project-foot">
          <span>${icon("calendar", "")}Due ${esc(p.dueDate)}</span>
          <span>${icon("team", "")}${people} ${people === 1 ? "member" : "members"}</span>
        </div>
      </div>`;
    }).join("");
    list.querySelectorAll(".card").forEach((el) => {
      el.onclick = () => showProject(projects.find((p) => p.id === el.dataset.id));
      el.onkeydown = (e) => { if (e.key === "Enter") el.onclick(); };
    });

    if (!remindersShown) {
      remindersShown = true;
      showReminders(projects.filter((p) => projectRole(p, api.me()) !== C.ROLE_TEACHER));
    }
  }, showError));
}

/** M9 / FR-13: unfinished tasks overdue or due within 3 days. */
async function showReminders(projects) {
  const due = await api.dueSoon(projects);
  const box = view.querySelector("#reminders");
  if (!box || !due.length) return;
  const now = Date.now();
  box.innerHTML = `
    <div class="card soft reminder fade-in">
      <span class="tile">${icon("bell", "")}</span>
      <div>
        <h3>Deadline reminders</h3>
        <ul>
        ${due.map((t) => {
          const overdue = t.due.getTime() + 86400000 < now;
          return `<li><b>${esc(t.title)}</b> · ${esc(t.projectName)}
            <span class="muted">— Due ${esc(formatDate(t.due))}${overdue ? ` <span class="overdue">(overdue)</span>` : ""} · ${esc(t.status)}</span></li>`;
        }).join("")}
        </ul>
      </div>
    </div>`;
}

// ======================= Project screens =======================

function showProject(initial) {
  clearListeners();
  showBanner("");
  btnBack.classList.remove("hidden");
  let project = initial;
  let role = projectRole(project, api.me());
  titleEl.textContent = "TEAMSYNC";   // the project name is shown in the project banner

  // Keep membership/roles and the banner up to date while the project is open
  unsubs.push(api.watchProject(project.id, (p) => {
    project = p; role = projectRole(p, api.me());
    refreshProjectHead(() => project, role);
  }, showError));

  document.body.classList.remove("auth-mode");
  if (role === C.ROLE_TEACHER) return showTeacherView(() => project);

  // S4-S8: tab bar Tasks · Chat · Files · Progress (Section 4.10)
  view.innerHTML = `
    ${projectHead(project, role)}
    <div class="tabs">
      <button class="tab active" data-t="tasks">${icon("tasks", "")}Tasks</button>
      <button class="tab" data-t="chat">${icon("chat", "")}Chat</button>
      <button class="tab" data-t="files">${icon("files", "")}Files</button>
      <button class="tab" data-t="progress">${icon("chart", "")}Progress</button>
    </div>
    <div id="tabBody"></div>`;

  let tabUnsubs = [];
  const open = (t) => {
    tabUnsubs.forEach((u) => u && u());
    tabUnsubs = [];
    view.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x.dataset.t === t));
    const body = view.querySelector("#tabBody");
    const ctx = { body, getProject: () => project, isManager: () => role === C.ROLE_MANAGER, add: (u) => tabUnsubs.push(u) };
    ({ tasks: tasksTab, chat: chatTab, files: filesTab, progress: progressTab })[t](ctx);
  };
  view.querySelectorAll(".tab").forEach((x) => (x.onclick = () => open(x.dataset.t)));
  unsubs.push(() => tabUnsubs.forEach((u) => u && u()));
  refreshProjectHead(() => project, role);
  open("tasks");
}

/** Banner at the top of a project: course, due date, name and the user's role. */
function projectHead(project, role) {
  const canEdit = role === C.ROLE_MANAGER;
  return `
    <div class="proj-head fade-in" id="projHead">
      <div>
        <div class="eyebrow"><span>${esc(project.courseCode || "")}</span>${project.dueDate ? `<span>· Due ${esc(project.dueDate)}</span>` : ""}</div>
        <h2>${esc(project.projectName)}</h2>
      </div>
      <div class="head-right">
        <span class="badge role">${esc(roleLabel(role))}</span>
        ${canEdit ? `<button type="button" class="icon-act" id="btnEditProject" title="Edit project" aria-label="Edit project">${icon("edit", "")}</button>` : ""}
      </div>
    </div>`;
}

/** Re-draws the banner (after an edit from this or the other client) and wires its edit button. */
function refreshProjectHead(getProject, role) {
  const old = view.querySelector("#projHead");
  if (!old) return;
  old.outerHTML = projectHead(getProject(), role).replace("proj-head fade-in", "proj-head");
  const btn = view.querySelector("#btnEditProject");
  if (btn) btn.onclick = () => editProjectDialog(getProject());
}

/** Project Manager edits the project name, course code and due date (logged as project_updated). */
function editProjectDialog(project) {
  const wrap = document.createElement("div");
  wrap.className = "modal-backdrop";
  wrap.innerHTML = `
    <form class="modal" role="dialog" aria-modal="true" aria-labelledby="pTitle">
      <span class="tile">${icon("edit", "")}</span>
      <h3 id="pTitle">Edit project</h3>
      <label>Project name<input name="name" required maxlength="120" value="${esc(project.projectName || "")}"></label>
      <label>Course code<input name="code" required maxlength="40" value="${esc(project.courseCode || "")}"></label>
      <label>Due date<input name="due" type="date" required value="${esc(appDateToISO(project.dueDate))}"></label>
      <div class="row" style="justify-content:flex-end;margin-top:6px">
        <button type="button" class="secondary" data-a="cancel">Cancel</button>
        <button class="primary">Save changes</button>
      </div>
    </form>`;
  const form = wrap.querySelector("form");
  const close = () => { wrap.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  wrap.onclick = (e) => { if (e.target === wrap) close(); };
  wrap.querySelector('[data-a="cancel"]').onclick = close;
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button.primary");
    btn.disabled = true;
    try {
      await api.updateProject(project.id, {
        name: form.elements["name"].value.trim(),
        courseCode: form.elements["code"].value.trim(),
        dueDate: toAppDate(form.elements["due"].value),
      });
      close();
      showBanner("Project details were updated.");
    } catch (err) { showError(err); btn.disabled = false; }
  };
  document.addEventListener("keydown", onKey);
  document.body.appendChild(wrap);
  form.elements["name"].focus();
}

// ----- S4 / S5 Tasks (M3) -----
function tasksTab({ body, getProject, isManager, add }) {
  const project = getProject();
  const members = (project.memberIds || []).map(normalizeEmail);
  let filter = "mine";
  let statusFilter = null;       // To Do / In Progress / Done chip, or null for all
  let tasks = [];
  let editingId = null;          // task being edited in the form, if any
  let openEdit = () => {};       // set below for the Project Manager

  body.innerHTML = `
    ${isManager() ? `
    <form id="fTask" class="panel hidden fade-in">
      <div class="panel-title"><span class="tile" id="taskFormIcon">${icon("add", "")}</span><span id="taskFormTitle">New task</span></div>
      <label>Title<input name="title" placeholder="What needs to be done?" required maxlength="200"></label>
      <label>Description<textarea name="description" placeholder="Details (optional)"></textarea></label>
      <div class="fields">
        <label>Assign to<select name="assignedTo" id="selAssignee" required>
          <option value="">Choose a member…</option></select></label>
        <label>Priority<select name="priority">
          <option>Low</option><option selected>Medium</option><option>High</option></select></label>
        <label>Due date<input name="due" type="date" required></label>
      </div>
      <div class="row"><button class="primary" id="btnTaskSave">Save task</button>
        <button type="button" id="btnTaskCancel" class="secondary">Cancel</button></div>
    </form>` : ""}
    <div class="toolbar">
      <div id="summary" class="summary"></div>
      <div class="row">
        <select id="selView" aria-label="Which tasks to show">
          <option value="mine">My tasks</option><option value="all">All tasks</option>
        </select>
        ${isManager() ? `<button id="btnTaskNew" class="primary">${icon("add", "")}New task</button>` : ""}
      </div>
    </div>
    <div id="tasks"><p class="empty">Loading…</p></div>`;

  if (isManager()) {
    const sel = body.querySelector("#selAssignee");
    Promise.all(members.map(async (m) => ({ m, n: await api.nameOf(m) }))).then((rows) => {
      sel.insertAdjacentHTML("beforeend", rows.map(({ m, n }) =>
        `<option value="${esc(m)}">${esc(n)}</option>`).join(""));
    });
    const fTask = body.querySelector("#fTask");
    // The same form creates a task or edits one (editingId set)
    const setMode = (task) => {
      editingId = task ? task.id : null;
      body.querySelector("#taskFormTitle").textContent = task ? "Edit task" : "New task";
      body.querySelector("#taskFormIcon").innerHTML = icon(task ? "edit" : "add", "");
      body.querySelector("#btnTaskSave").textContent = task ? "Save changes" : "Save task";
    };
    openEdit = (task) => {
      setMode(task);
      fTask.reset();
      const el = fTask.elements;
      el["title"].value = task.title || "";
      el["description"].value = task.description || "";
      el["assignedTo"].value = normalizeEmail(task.assignedTo) || "";
      el["priority"].value = task.priority || "Medium";
      el["due"].value = task.due ? toISODate(task.due) : "";
      fTask.classList.remove("hidden");
      fTask.scrollIntoView({ behavior: "smooth", block: "start" });
      el["title"].focus();
    };
    body.querySelector("#btnTaskNew").onclick = () => {
      const wasEditing = editingId !== null;
      setMode(null); fTask.reset();
      if (wasEditing) fTask.classList.remove("hidden"); else fTask.classList.toggle("hidden");
      fTask.elements["title"].focus();
    };
    body.querySelector("#btnTaskCancel").onclick = () => { fTask.classList.add("hidden"); setMode(null); fTask.reset(); };
    fTask.onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(fTask);
      const data = {
        title: f.get("title").trim(),
        description: f.get("description").trim(),
        assignedTo: f.get("assignedTo"),
        priority: f.get("priority"),
        dueISO: f.get("due"),
      };
      try {
        if (editingId) { await api.updateTask(project.id, editingId, data); showBanner(`"${data.title}" was updated.`); }
        else await api.createTask(project.id, data);
        fTask.reset();
        fTask.classList.add("hidden");
        setMode(null);
      } catch (err) { showError(err); }
    };
  }

  const render = async () => {
    const me = api.me();
    const inView = filter === "mine" ? tasks.filter((t) => normalizeEmail(t.assignedTo) === me) : tasks;
    const statusOf = (t) => t.status || C.STATUS_TODO;
    const count = (s) => inView.filter((t) => statusOf(t) === s).length;
    // Status chips are toggle filters; the counts always describe the whole view
    const chip = (s, cls) => `<button type="button" class="stat-chip ${cls} ${statusFilter === s ? "active" : ""}"
      data-status="${s}" aria-pressed="${statusFilter === s}" title="${statusFilter === s ? "Show all tasks" : `Show only ${s} tasks`}">
      <b>${count(s)}</b>${s}</button>`;
    const summary = body.querySelector("#summary");
    const allChip = `<button type="button" class="stat-chip all ${statusFilter ? "" : "active"}" data-status=""
      aria-pressed="${!statusFilter}" title="Show all tasks"><b>${inView.length}</b>All</button>`;
    summary.innerHTML = allChip + chip(C.STATUS_TODO, "todo") + chip(C.STATUS_IN_PROGRESS, "progress") + chip(C.STATUS_DONE, "done");
    summary.querySelectorAll("button[data-status]").forEach((b) => (b.onclick = () => {
      const s = b.dataset.status || null;   // "All" clears the filter
      statusFilter = s && statusFilter !== s ? s : null;
      render();
    }));
    const shown = statusFilter ? inView.filter((t) => statusOf(t) === statusFilter) : inView;

    const box = body.querySelector("#tasks");
    const gen = String(Number(box.dataset.gen || 0) + 1);
    box.dataset.gen = gen;
    if (!shown.length) {
      box.innerHTML = `<p class="empty">${statusFilter ? `No ${esc(statusFilter)} tasks here.` : "No tasks here."}</p>`;
      return;
    }
    const names = await Promise.all(shown.map((t) => api.nameOf(t.assignedTo)));
    if (box.dataset.gen !== gen) return;   // a newer snapshot has been drawn
    box.innerHTML = shown.map((t, i) => {
      const sc = statusClass(t.status);
      const prio = String(t.priority || "").toLowerCase();
      return `
      <div class="card task s-${sc} ${t.status === C.STATUS_DONE ? "isdone" : ""}">
        ${avatar(names[i])}
        <div class="info">
          <div class="name"><b>${esc(t.title)}</b>${prio ? `<span class="prio ${esc(prio)}">${esc(t.priority)}</span>` : ""}</div>
          ${t.description ? `<div class="desc">${esc(t.description)}</div>` : ""}
          <div class="meta">
            <span>${icon("person", "")}${esc(names[i])}</span>
            <span>${icon("calendar", "")}Due ${t.due ? esc(formatDate(t.due)) : "—"}</span>
          </div>
        </div>
        ${isManager()
          ? `<select class="${sc}" data-id="${esc(t.id)}" title="Change status" aria-label="Status of ${esc(t.title)}">${TASK_STATUSES.map((s) =>
              `<option ${s === t.status ? "selected" : ""}>${s}</option>`).join("")}</select>
            <span class="task-actions">
              <button type="button" class="icon-act" data-edit="${esc(t.id)}" title="Edit task" aria-label="Edit ${esc(t.title)}">${icon("edit", "")}</button>
              <button type="button" class="icon-act icon-del" data-del="${esc(t.id)}" title="Delete task" aria-label="Delete ${esc(t.title)}">${icon("trash", "")}</button>
            </span>`
          : `<span class="badge ${sc}">${esc(t.status || C.STATUS_TODO)}</span>`}
      </div>`;
    }).join("");

    // NFR-07: only the Project Manager marks status
    box.querySelectorAll("select[data-id]").forEach((s) => (s.onchange = async () => {
      try { await api.setTaskStatus(project.id, s.dataset.id, s.value); } catch (err) { showError(err); render(); }
    }));

    box.querySelectorAll("button[data-edit]").forEach((b) => (b.onclick = () => {
      const t = tasks.find((x) => x.id === b.dataset.edit);
      if (t) openEdit(t);
    }));

    // Project Manager only (also enforced by the Security Rules); logged as task_deleted
    box.querySelectorAll("button[data-del]").forEach((b) => (b.onclick = async () => {
      const t = tasks.find((x) => x.id === b.dataset.del);
      if (!t) return;
      const yes = await confirmDialog({
        title: `Delete "${t.title}"?`,
        message: "The task is removed for everyone in the project. This cannot be undone.",
      });
      if (!yes) return;
      b.disabled = true;
      try { await api.deleteTask(project.id, t.id); showBanner(`"${t.title}" was deleted.`); }
      catch (err) { showError(err); b.disabled = false; }
    }));
  };

  body.querySelector("#selView").onchange = (e) => { filter = e.target.value; render(); };
  add(api.watchTasks(project.id, (t) => { tasks = t; render(); }, showError));
}

// ----- S6 Chat (M4) -----
function chatTab({ body, getProject, add }) {
  const project = getProject();
  body.innerHTML = `
    <div id="chat" class="chat"><p class="empty">Loading…</p></div>
    <form id="fChat" class="chat-input">
      <input name="text" placeholder="Write a message…" maxlength="${C.MAX_TEXT}" autocomplete="off" required>
      <button class="primary" title="Send">${icon("send", "")}Send</button>
    </form>`;

  const box = body.querySelector("#chat");
  add(api.watchMessages(project.id, (msgs) => {
    const me = api.me();
    box.innerHTML = msgs.length ? msgs.map((m) => {
      const mine = normalizeEmail(m.senderId) === me;
      const time = m.sentAt ? m.sentAt.toDate().toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
      const who = m.senderName || m.senderId;
      return `<div class="msg-row ${mine ? "mine" : ""}">
        ${mine ? "" : avatar(who, "sm")}
        <div class="msg ${mine ? "mine" : ""} ${m.pending ? "pending" : ""}">
          <div class="meta">${mine ? "" : esc(who) + " · "}${esc(time)}${m.pending ? " · sending…" : ""}</div>
          ${esc(m.text)}</div>
      </div>`;
    }).join("") : `<p class="empty">No messages yet. Say hello to your team!</p>`;
    box.scrollTop = box.scrollHeight;
  }, showError));

  const f = body.querySelector("#fChat");
  f.onsubmit = async (e) => {
    e.preventDefault();
    const text = f.text.value.trim();
    if (!text) return;
    f.text.value = "";
    try { await api.sendMessage(project.id, text); }
    catch (err) { f.text.value = text; showError(err); } // nothing saved: give the text back
  };
}

// ----- S7 Files (M5) -----
// Files are shared as links because Cloud Storage for Firebase needs the Blaze plan.
function filesTab({ body, getProject, isManager, add }) {
  const project = getProject();
  body.innerHTML = `
    <div class="two-col">
      <form id="fUpload" class="panel">
        <div class="panel-title"><span class="tile">${icon("upload", "")}</span>Upload a file</div>
        <span class="muted">Up to 5 MB. For bigger files, use "Share a link".</span>
        <input name="file" type="file" required>
        <div><button class="primary">Upload</button></div>
      </form>
      <form id="fFile" class="panel">
        <div class="panel-title"><span class="tile link">${icon("link", "")}</span>Share a link</div>
        <span class="muted">Upload the file to Google Drive (or similar), share it with your group or
          "Anyone with the link", then paste the link here.</span>
        <input name="name" placeholder="File name (e.g. Chapter 1 draft)" required maxlength="${C.FILE_NAME_MAX}">
        <input name="url" type="url" placeholder="Share link (https://…)" required maxlength="${C.FILE_URL_MAX}"
          pattern="https://.+">
        <div><button class="primary">Share</button></div>
      </form>
    </div>
    <h2>Shared files</h2>
    <div id="files"><p class="empty">Loading…</p></div>`;

  const fu = body.querySelector("#fUpload");
  fu.onsubmit = async (e) => {
    e.preventDefault();
    const file = fu.elements["file"].files[0];
    if (!file) return;
    // Section 4.3.4: a file that is too large is rejected before anything is sent
    if (file.size > C.MAX_UPLOAD_BYTES) {
      showBanner("Files can be up to 5 MB. Upload bigger files to Google Drive and share the link.", true);
      return;
    }
    const btn = fu.querySelector("button");
    btn.disabled = true;
    btn.textContent = "Uploading…";
    try { await api.uploadFile(project.id, file); fu.reset(); showBanner(""); }
    catch (err) { showError(err); }
    finally { btn.disabled = false; btn.textContent = "Upload"; }
  };

  const f = body.querySelector("#fFile");
  f.onsubmit = async (e) => {
    e.preventDefault();
    // f.elements[...] because form.name is the form's own name attribute
    const name = f.elements["name"].value.trim();
    const url = f.elements["url"].value.trim();
    if (!name || !url.startsWith("https://")) { showBanner("Enter a file name and an https:// link.", true); return; }
    try { await api.shareFile(project.id, name, url); f.reset(); } catch (err) { showError(err); }
  };

  add(api.watchFiles(project.id, (files) => {
    const box = body.querySelector("#files");
    const size = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
    box.innerHTML = files.length ? files.map((x) => {
      const when = x.uploadedAt ? x.uploadedAt.toDate().toLocaleDateString() : "";
      const who = esc(x.uploaderName || x.uploadedBy);
      const info = x.pending ? "Saving… (waiting for connection)"
        : x.kind === C.KIND_UPLOAD ? `Uploaded by ${who} · ${size(x.sizeBytes)} · ${esc(when)}`
        : `Link shared by ${who} · ${esc(when)}`;
      // Only https links are stored (enforced by the rules), so they are safe to link to
      const open = x.kind === C.KIND_UPLOAD
        ? `<button class="secondary" data-id="${esc(x.id)}">${icon("download", "")}Download</button>`
        : `<a class="secondary" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${icon("open", "i")}Open</a>`;
      // The member who shared it or the Project Manager may delete it (Security Rules)
      const canDelete = !x.pending && (normalizeEmail(x.uploadedBy) === api.me() || isManager());
      return `<div class="card file fade-in">
        ${fileTile(x)}
        <div class="info"><b>${esc(x.fileName)}</b><div class="muted">${info}</div></div>
        ${open}
        ${canDelete ? `<button type="button" class="icon-act icon-del" data-delfile="${esc(x.id)}" title="Delete file" aria-label="Delete ${esc(x.fileName)}">${icon("trash", "")}</button>` : ""}
      </div>`;
    }).join("") : `<p class="empty">No files shared yet. Upload a file or share a link above.</p>`;

    box.querySelectorAll("button[data-delfile]").forEach((b) => (b.onclick = async () => {
      const x = files.find((y) => y.id === b.dataset.delfile);
      if (!x) return;
      const yes = await confirmDialog({
        title: `Delete "${x.fileName}"?`,
        message: x.kind === C.KIND_UPLOAD
          ? "The file is removed for everyone in the project. This cannot be undone."
          : "The link is removed from the project. The file in Google Drive (or similar) is not deleted.",
      });
      if (!yes) return;
      b.disabled = true;
      try { await api.deleteFile(project.id, x); showBanner(`"${x.fileName}" was deleted.`); }
      catch (err) { showError(err); b.disabled = false; }
    }));

    box.querySelectorAll("button[data-id]").forEach((b) => (b.onclick = async () => {
      const x = files.find((y) => y.id === b.dataset.id);
      try {
        b.disabled = true;
        const blob = await api.downloadFile(project.id, x);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = x.fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      } catch (err) { showError(err); }
      finally { b.disabled = false; }
    }));
  }, showError));
}

// ----- S8 Progress (M6) + teacher feedback + invites -----
function progressTab({ body, getProject, isManager, add }) {
  const project = getProject();
  body.innerHTML = `
    ${isManager() ? `
    <form id="fInvite" class="panel">
      <div class="panel-title"><span class="tile">${icon("mail", "")}</span>Invite to project</div>
      <div class="row">
        <input name="email" type="email" placeholder="Email address" required style="flex:2;min-width:200px">
        <select name="as" style="flex:1;min-width:140px"><option value="member">as Member</option>
          <option value="teacher">as Teacher</option></select>
        <button class="primary">Invite</button>
      </div>
    </form>` : ""}
    <div id="feedback"></div>
    <h2>Member progress</h2>
    <div id="members"><p class="empty">Loading…</p></div>`;

  if (isManager()) {
    const f = body.querySelector("#fInvite");
    f.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api.invite(getProject(), f.email.value, f.as.value === "teacher");
        showBanner(`${f.email.value} was invited.`);
        f.reset();
      } catch (err) { showError(err); }
    };
  }

  add(api.watchTasks(project.id, (tasks) => renderMemberProgress(body.querySelector("#members"), getProject(), tasks), showError));
  add(api.watchComments(project.id, (comments) => {
    body.querySelector("#feedback").innerHTML = comments.length
      ? `<h2>Teacher feedback</h2>${renderComments(comments)}` : "";
  }, showError));
}

async function renderMemberProgress(box, project, tasks) {
  // Names are looked up asynchronously, so an older task snapshot could finish
  // after a newer one and overwrite it. Only the latest render may draw.
  const gen = String(Number(box.dataset.gen || 0) + 1);
  box.dataset.gen = gen;
  const members = (project.memberIds || []).map(normalizeEmail);
  const rows = await Promise.all(members.map(async (m) => {
    const mine = tasks.filter((t) => normalizeEmail(t.assignedTo) === m);
    const by = (s) => mine.filter((t) => (t.status || C.STATUS_TODO) === s).length;
    const done = by(C.STATUS_DONE);
    const pct = mine.length ? Math.floor((done * 100) / mine.length) : 0;
    const status = !mine.length ? "On Track" : pct >= 80 ? "Ahead" : pct >= 50 ? "On Track" : "Behind";
    return { name: await api.nameOf(m), email: m, total: mine.length, todo: by(C.STATUS_TODO),
      prog: by(C.STATUS_IN_PROGRESS), done, pct, status };
  }));
  if (box.dataset.gen !== gen) return;   // a newer snapshot has been drawn
  box.innerHTML = rows.map((r) => `
    <div class="card member fade-in">
      <div class="member-top">
        ${avatar(r.name, "lg")}
        <div class="who-txt"><h3>${esc(r.name)}</h3><div class="muted">${esc(r.email)}</div></div>
        <span class="badge ${r.status === "Ahead" ? "done" : r.status === "Behind" ? "behind" : "progress"}">${r.status}</span>
      </div>
      <div class="row" style="gap:14px">
        <div class="bar"><div style="width:${r.pct}%"></div></div><span class="pct">${r.pct}%</span>
      </div>
      <div class="row spread">
        <div class="counts"><span>To Do ${r.todo}</span><span class="c-progress">In Progress ${r.prog}</span><span class="c-done">Done ${r.done}</span></div>
        <span class="muted">${r.done}/${r.total} tasks done</span>
      </div>
    </div>`).join("") || `<p class="empty">No members yet.</p>`;
}

function renderComments(comments) {
  return comments.map((c) => {
    const when = c.createdAt ? c.createdAt.toDate().toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
    const who = c.teacherName || c.teacherId;
    return `<div class="card soft comment fade-in">${avatar(who)}
      <div class="body"><b>${esc(who)}</b> <span class="muted">· Teacher · ${esc(when)}</span>
      <div class="text">${esc(c.text)}</div></div></div>`;
  }).join("");
}

// ======================= S9 Teacher view (M7) =======================

function showTeacherView(getProject) {
  const project = getProject();
  view.innerHTML = `
    ${projectHead(project, C.ROLE_TEACHER)}
    <div class="card overview fade-in">
      <div class="row spread"><h3>Overall project progress</h3><span class="pct" id="pct">0%</span></div>
      <div class="row"><div class="bar"><div id="bar" style="width:0%"></div></div></div>
      <div class="stats">
        <div><b id="total">0</b><span class="muted">Total tasks</span></div>
        <div><b id="done">0</b><span class="muted">Completed</span></div>
        <div><b id="mcount">0</b><span class="muted">Members</span></div>
      </div>
    </div>
    <h2>Member progress</h2>
    <div id="members"><p class="empty">Loading…</p></div>
    <h2>Feedback</h2>
    <form id="fFeedback" class="panel">
      <div class="panel-title"><span class="tile">${icon("feedback", "")}</span>Give feedback to the group</div>
      <textarea name="text" placeholder="What is going well? What should the group improve?" maxlength="${C.MAX_TEXT}" required></textarea>
      <div><button class="primary">Post feedback</button></div>
    </form>
    <div id="comments"></div>`;

  unsubs.push(api.watchTasks(project.id, (tasks) => {
    const p = getProject();
    const done = tasks.filter((t) => t.status === C.STATUS_DONE).length;
    const pct = tasks.length ? Math.floor((done * 100) / tasks.length) : 0;
    view.querySelector("#total").textContent = tasks.length;
    view.querySelector("#done").textContent = done;
    view.querySelector("#mcount").textContent = (p.memberIds || []).length;
    view.querySelector("#pct").textContent = pct + "%";
    view.querySelector("#bar").style.width = pct + "%";
    renderMemberProgress(view.querySelector("#members"), p, tasks);
  }, showError));

  unsubs.push(api.watchComments(project.id, (comments) => {
    view.querySelector("#comments").innerHTML = comments.length
      ? renderComments(comments) : `<p class="empty">No feedback yet.</p>`;
  }, showError));

  const f = view.querySelector("#fFeedback");
  f.onsubmit = async (e) => {
    e.preventDefault();
    const text = f.text.value.trim();
    if (!text) return;
    try { await api.postComment(project.id, text); f.reset(); } catch (err) { showError(err); }
  };
}

// ======================= Start =======================

api.watchAuth((user) => {
  if (user) {
    const name = user.displayName || user.email;
    whoEl.innerHTML = `${avatar(name)}<span class="name">${esc(name)}</span>`;
    remindersShown = false;
    showDashboard();
  } else {
    showAuth();
  }
});
