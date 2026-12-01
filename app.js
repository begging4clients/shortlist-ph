/**
 * app.js - the browser side of Shortlist PH.
 * The page NEVER calls the University API directly: it calls OUR PHP API (api/...),
 * and only PHP talks to the third-party API. The part after # in the address
 * (#/search, #/shortlist, #/school/3 ...) decides which screen is drawn.
 */
const app = document.getElementById("app");
const STATUSES = ["Interested", "Applied", "Accepted"];
let flash = null; // a message to show on the next screen (e.g. after saving)

/* ---------- Small helpers ---------- */

// Escape text before putting it in HTML (stops XSS).
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

// Calls our PHP API and returns the JSON. Throws an Error with .status and .fields when it fails.
async function api(method, url, body) {
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(
      new Error(
        "Cannot reach the Shortlist PH server. Is Apache running in XAMPP?",
      ),
      { status: 0 },
    );
  }
  const data = await res
    .json()
    .catch(() => ({ error: "The server sent an unexpected reply." }));
  if (!res.ok)
    throw Object.assign(new Error(data.error || "Something went wrong."), {
      status: res.status,
      fields: data.fields || null,
    });
  return data;
}

// "Xavier University" -> "XU", "University of the Philippines" -> "UP"
function initials(name) {
  const skip = ["of", "the", "and", "de", "la", "del", "ng", "sa"];
  const words = name
    .replace(/[^A-Za-zÀ-ſ\s-]/g, " ")
    .split(/[\s-]+/)
    .filter((w) => w && !skip.includes(w.toLowerCase()));
  return ((words[0]?.[0] || "") + (words[1]?.[0] || "")).toUpperCase() || "?";
}

// Round initials badge; the colour is picked from the name so it stays the same every time.
function badge(name) {
  const colors = ["#dcecfb", "#dff3c4", "#fff0b3", "#d5f0ec", "#efe3fb"];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return `<span class="badge" style="background:${colors[h % colors.length]}" aria-hidden="true">${esc(initials(name))}</span>`;
}

const pill = (s) =>
  `<span class="pill pill-${s.toLowerCase()}">${esc(s)}</span>`;
const loading = (text) =>
  `<div class="card loading" role="status"><span class="spinner"></span>${esc(text)}</div>`;
const msg = (type, text, extraHtml = "") =>
  `<div class="msg msg-${type}" role="${type === "error" ? "alert" : "status"}">${esc(text)}${extraHtml}</div>`;

// Turns an API error into the right coloured message (409 = amber, others = red, 502/504 can retry).
function errorBox(err, withRetry = false) {
  const retry =
    withRetry && (err.status === 502 || err.status === 504)
      ? '<button class="btn btn-danger" data-retry type="button">Try again</button>'
      : "";
  return msg(err.status === 409 ? "warn" : "error", err.message, retry);
}

// Go to another screen, optionally showing a message there.
function go(hash, message) {
  flash = message || null;
  location.hash = hash;
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/* ---------- Router: picks the screen from the address ---------- */

const routes = { home, search, add, shortlist, school, edit };

async function router() {
  const [path, query] = location.hash.slice(2).split("?");
  const [name, id] = (path || "home").split("/");
  const params = new URLSearchParams(query || "");
  const section =
    { add: "search", school: "shortlist", edit: "shortlist" }[name] || name;
  document.querySelectorAll(".nav a").forEach((a) => {
    const on = a.dataset.nav === section;
    a.classList.toggle("active", on);
    on
      ? a.setAttribute("aria-current", "page")
      : a.removeAttribute("aria-current");
  });
  window.scrollTo(0, 0);
  await (routes[name] || home)(id, params);
  if (flash) {
    document
      .getElementById("flash")
      ?.insertAdjacentHTML(
        "afterbegin",
        msg(flash.type, flash.text, flash.extra || ""),
      );
    flash = null;
  }
}
window.addEventListener("hashchange", router);

/* ---------- Screen 1: Home ---------- */

async function home() {
  app.innerHTML = loading("Loading your progress...");
  let d;
  try {
    d = await api("GET", "api/schools.php");
  } catch (e) {
    app.innerHTML = `<div id="flash">${errorBox(e)}</div>`;
    return;
  }

  const c = d.counts,
    total = c.All;
  const ring = (n, color, label) =>
    `<div><div class="ring" style="--p:${total ? Math.round((n / total) * 100) : 0};--c:${color}"><span>${n} of ${total}</span></div><p class="muted">${label}</p></div>`;
  const next = d.schools
    .filter((s) => s.deadline && s.deadline >= todayISO())
    .sort((a, b) => a.deadline.localeCompare(b.deadline))[0];
  const desc = {
    Interested: "Schools you like and are still looking into.",
    Applied: "Schools where your application is in.",
    Accepted: "Schools that said yes to you.",
  };

  app.innerHTML = `<div id="flash"></div>
    <section class="card hero">
      <div>
        <span class="tag">Philippine schools only</span>
        <h1>Plan your <span class="script">college</span> path</h1>
        <p>Search colleges and universities in the Philippines, save the ones you are considering, and track where you stand with each one.</p>
        <div class="actions"><a class="btn" href="#/search">Search schools</a><a class="btn btn-outline" href="#/shortlist">View my shortlist</a></div>
      </div>
      <div class="card progress">
        <h2>Your progress</h2><p class="muted">Out of ${total} saved school${total === 1 ? "" : "s"}</p>
        <div class="rings">${ring(c.Applied, "var(--accent)", "Applied")}${ring(c.Accepted, "var(--green)", "Accepted")}</div>
      </div>
    </section>
    <h2 class="section-title">Where each school stands</h2>
    <div class="status-cards">${STATUSES.map(
      (s) => `
      <div class="status-card sc-${s.toLowerCase()}">
        <span class="count">${c[s]}</span><h3>${s}</h3><p>${desc[s]}</p>
        <a class="btn btn-outline" href="#/shortlist?status=${s}">View schools</a>
      </div>`,
    ).join("")}</div>
    <h2 class="section-title">Coming up</h2>
    ${
      next
        ? `<a class="card row coming" href="#/school/${next.id}">${badge(next.name)}
        <div class="grow"><strong>${esc(next.name)}</strong><p class="muted">${esc(next.course || "Course not set")} · Priority ${next.priority} of 5</p></div>
        <div class="right"><p class="muted">Application deadline</p><strong>${esc(next.deadline)}</strong></div></a>`
        : '<div class="card"><p class="muted">No upcoming deadlines yet. Add one when you edit a school.</p></div>'
    }`;
}

/* ---------- Screen 2: Search ---------- */

function search(_, params) {
  const q = params.get("q") || "";
  const page = Number(params.get("page")) || 1;
  app.innerHTML = `<h1>Search schools</h1>
    <form id="sf" class="search-bar" novalidate>
      <label class="sr" for="q">School name</label>
      <input id="q" value="${esc(q)}" maxlength="100" placeholder="e.g. Xavier, state university, college">
      <button class="btn">Search</button>
    </form>
    <p class="field-error" id="q-error"></p>
    <p class="muted">Showing schools in the Philippines only.</p>
    <div id="flash"></div><div id="results"></div>`;

  document.getElementById("sf").onsubmit = (e) => {
    e.preventDefault();
    const input = document.getElementById("q");
    const v = input.value.trim();
    if (v.length < 2) {
      // client-side check before calling the server
      input.classList.add("invalid");
      document.getElementById("q-error").textContent =
        "Please type at least 2 letters.";
      return;
    }
    location.hash = `#/search?q=${encodeURIComponent(v)}`;
  };
  if (q) runSearch(q, page);
}

async function runSearch(q, page) {
  const box = document.getElementById("results");
  box.innerHTML = loading("Searching schools...");
  try {
    const d = await api(
      "GET",
      `api/search.php?q=${encodeURIComponent(q)}&page=${page}`,
    );
    sessionStorage.setItem("lastSearch", location.hash); // for "Back to search results"
    if (!d.total) {
      box.innerHTML = `<div class="card"><p>No schools in the Philippines found for “${esc(q)}”. Try another name.</p></div>`;
      return;
    }
    box.innerHTML =
      `<p class="muted">${d.total} result${d.total === 1 ? "" : "s"} for “${esc(q)}”${d.pages > 1 ? ` · page ${d.page} of ${d.pages}` : ""}</p>` +
      d.results
        .map(
          (s, i) => `<div class="card row">${badge(s.name)}
          <div class="grow">
            <p class="name">${esc(s.name)}</p>
            <p class="muted">${s.display_domain ? esc(s.display_domain) + " · " : ""}${s.region ? esc(s.region) : "Region not listed"}</p>
            <p class="muted">Website: ${s.website ? esc(s.display_domain || s.website) : "not available"}</p>
          </div>
          ${s.saved_id ? '<button class="btn btn-muted" disabled>Already in shortlist</button>' : `<button class="btn" data-add="${i}" type="button">Add to shortlist</button>`}
        </div>`,
        )
        .join("") +
      (d.pages > 1
        ? `<div class="pager">
          <button class="btn btn-outline" data-page="${d.page - 1}" ${d.page <= 1 ? "disabled" : ""}>Previous</button>
          <button class="btn btn-outline" data-page="${d.page + 1}" ${d.page >= d.pages ? "disabled" : ""}>Next</button></div>`
        : "");

    box.onclick = (e) => {
      const addBtn = e.target.closest("[data-add]");
      if (addBtn) {
        sessionStorage.setItem(
          "picked",
          JSON.stringify(d.results[addBtn.dataset.add]),
        );
        location.hash = "#/add";
      }
      const pageBtn = e.target.closest("[data-page]");
      if (pageBtn)
        location.hash = `#/search?q=${encodeURIComponent(q)}&page=${pageBtn.dataset.page}`;
    };
  } catch (err) {
    box.innerHTML = errorBox(err, true);
    box
      .querySelector("[data-retry]")
      ?.addEventListener("click", () => runSearch(q, page));
  }
}

/* ---------- Shared pieces for the Add and Edit forms ---------- */

const apiCard = (s, note, extra = "") => `<div class="card">
  <div class="row">${badge(s.name)}<div>
    <p class="name">${esc(s.name)}</p>
    <p class="muted">${esc(s.country)}${s.display_domain ? " · " + esc(s.display_domain) : ""}</p>
    <p class="muted">${s.region ? "Region: " + esc(s.region) : "Region not listed"}</p>
  </div></div>
  <p class="muted small" style="margin-top:16px">${note}</p>${extra}</div>`;

const personalFields = (v) => `
  <label for="status">Status</label>
  <select id="status" name="status">${STATUSES.map((s) => `<option ${v.status === s ? "selected" : ""}>${s}</option>`).join("")}</select>
  <p class="field-error" id="status-error"></p>
  <label for="course">Course or program</label>
  <input id="course" name="course" maxlength="100" placeholder="e.g. BS Information Technology" value="${esc(v.course)}">
  <p class="field-error" id="course-error"></p>
  <label for="deadline">Application deadline</label>
  <input id="deadline" name="deadline" type="date" value="${esc(v.deadline)}">
  <p class="field-error" id="deadline-error"></p>
  <label for="priority">Priority (1 lowest, 5 highest)</label>
  <input id="priority" name="priority" type="number" min="1" max="5" step="1" value="${esc(v.priority)}">
  <p class="field-error" id="priority-error"></p>
  <label for="notes">Notes</label>
  <textarea id="notes" name="notes" rows="4" maxlength="500">${esc(v.notes)}</textarea>
  <p class="field-error" id="notes-error"></p>`;

// Client-side validation (the PHP server checks again).
function checkForm(v) {
  const e = {};
  if (!STATUSES.includes(v.status)) e.status = "Choose a status.";
  if (v.course.length > 100)
    e.course = "Course must be 100 characters or less.";
  if (v.deadline && !/^\d{4}-\d{2}-\d{2}$/.test(v.deadline))
    e.deadline = "Enter a real date.";
  if (!Number.isInteger(v.priority) || v.priority < 1 || v.priority > 5)
    e.priority = "Priority must be from 1 to 5.";
  if (v.notes.length > 500) e.notes = "Notes must be 500 characters or less.";
  return e;
}

function showErrors(errors) {
  for (const [field, text] of Object.entries(errors)) {
    document.getElementById(field)?.classList.add("invalid");
    const p = document.getElementById(`${field}-error`);
    if (p) p.textContent = text;
  }
  document.getElementById("flash").innerHTML = msg(
    "error",
    "Please fix the highlighted fields. " + Object.values(errors).join(" "),
  );
}

// Wires up the form: clears errors while typing, validates, calls save(values), shows errors.
function bindForm(save) {
  const form = document.getElementById("pf");
  form.addEventListener("input", (e) => {
    e.target.classList.remove("invalid");
    const p = document.getElementById(`${e.target.id}-error`);
    if (p) p.textContent = "";
  });
  form.onsubmit = async (e) => {
    e.preventDefault();
    form
      .querySelectorAll(".invalid")
      .forEach((el) => el.classList.remove("invalid"));
    form.querySelectorAll(".field-error").forEach((p) => (p.textContent = ""));
    document.getElementById("flash").innerHTML = "";
    const f = form.elements;
    const values = {
      status: f.status.value,
      course: f.course.value.trim(),
      deadline: f.deadline.value,
      priority: f.priority.value.trim() === "" ? NaN : Number(f.priority.value),
      notes: f.notes.value.trim(),
    };
    const errors = checkForm(values);
    if (Object.keys(errors).length) return showErrors(errors);

    const btn = form.querySelector("[type=submit]");
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Saving...";
    try {
      await save(values);
    } catch (err) {
      if (err.fields) showErrors(err.fields);
      else document.getElementById("flash").innerHTML = errorBox(err);
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  };
}

/* ---------- Screen 3: Add school form (CREATE) ---------- */

function add() {
  const s = JSON.parse(sessionStorage.getItem("picked") || "null");
  if (!s) {
    location.hash = "#/search";
    return;
  }
  const back = sessionStorage.getItem("lastSearch") || "#/search";
  app.innerHTML = `<a class="back" href="${esc(back)}">← Back to search results</a>
    <h1>Add to shortlist: ${esc(s.name)}</h1><div id="flash"></div>
    <div class="two-col">
      ${apiCard(s, "These details come from the university API and are saved as they are.")}
      <form class="card" id="pf" novalidate>${personalFields({ status: "Interested", priority: 3 })}
        <div class="actions"><button class="btn" type="submit">Add to shortlist</button><a class="btn btn-outline" href="${esc(back)}">Cancel</a></div>
      </form>
    </div>`;
  bindForm(async (values) => {
    // POST -> PHP checks the school again with the University API, then saves it in MySQL.
    const d = await api("POST", "api/schools.php", {
      name: s.name,
      domain: s.domain,
      ...values,
    });
    sessionStorage.removeItem("picked");
    go(back, {
      type: "success",
      text: d.message + " ",
      extra: '<a href="#/shortlist">View my shortlist</a>',
    });
  });
}

/* ---------- Screen 4: My Shortlist (READ + DELETE) ---------- */

async function shortlist(_, params) {
  const status = params.get("status") || "";
  app.innerHTML = `<div class="page-head"><h1>My Shortlist</h1><a class="btn" href="#/search">Search schools</a></div>
    <div id="flash"></div><div id="list">${loading("Loading your shortlist...")}</div>`;
  const list = document.getElementById("list");
  let d;
  try {
    d = await api(
      "GET",
      "api/schools.php" +
        (status ? `?status=${encodeURIComponent(status)}` : ""),
    );
  } catch (e) {
    list.innerHTML = errorBox(e);
    return;
  }

  if (d.counts.All === 0) {
    list.innerHTML =
      '<div class="card"><p class="name">Your shortlist is empty</p><div class="actions"><a class="btn" href="#/search">Search schools</a></div></div>';
    return;
  }
  const tabs = [["All", ""], ...STATUSES.map((s) => [s, s])]
    .map(
      ([label, value]) =>
        `<a class="tab ${status === value ? "active" : ""}" href="#/shortlist${value ? "?status=" + value : ""}">${label} (${d.counts[label]})</a>`,
    )
    .join("");

  const rows = d.schools
    .map(
      (s) => `<tr>
      <td><div class="row">${badge(s.name)}<div><a href="#/school/${s.id}">${esc(s.name)}</a>
        <p class="muted small">${s.display_domain ? esc(s.display_domain) : "No website listed"}</p></div></div></td>
      <td>${s.course ? esc(s.course) : '<span class="muted">Not set</span>'}</td>
      <td>${pill(s.status)}</td>
      <td class="nowrap">${s.deadline ? esc(s.deadline) : '<span class="muted">Not set</span>'}</td>
      <td class="nowrap">${s.priority} / 5</td>
      <td class="nowrap"><a href="#/school/${s.id}">View</a><a href="#/edit/${s.id}">Edit</a><button class="link danger" data-remove="${s.id}" type="button">Remove</button></td>
    </tr>`,
    )
    .join("");

  list.innerHTML =
    `<nav class="tabs" aria-label="Filter by status">${tabs}</nav>` +
    (d.schools.length
      ? `<div class="card table-card"><div class="table-scroll"><table>
        <thead><tr><th>School</th><th>Course</th><th>Status</th><th>Deadline</th><th>Priority</th><th>Actions</th></tr></thead>
        <tbody>${rows}</tbody></table></div></div>`
      : `<div class="card"><p>No schools marked ${esc(status)} yet.</p></div>`);

  list.onclick = (e) => {
    const btn = e.target.closest("[data-remove]");
    if (btn)
      confirmRemove(
        d.schools.find((s) => s.id === Number(btn.dataset.remove)),
        (m) => {
          flash = m;
          router();
        },
      );
  };
}

/* ---------- Screen 7: Delete confirmation (DELETE) ---------- */

function confirmRemove(s, afterRemove) {
  const dialog = document.getElementById("confirm");
  const yes = document.getElementById("confirm-yes");
  document.getElementById("confirm-title").textContent = `Remove “${s.name}”?`;
  document.getElementById("confirm-no").onclick = () => dialog.close();
  yes.onclick = async () => {
    yes.disabled = true;
    try {
      const d = await api("DELETE", `api/schools.php?id=${s.id}`);
      dialog.close();
      afterRemove({ type: "success", text: d.message });
    } catch (err) {
      dialog.close();
      document.getElementById("flash").innerHTML = errorBox(err);
    } finally {
      yes.disabled = false;
    }
  };
  dialog.showModal();
}

/* ---------- Screen 6: School details (READ one) ---------- */

const field = (label, value, isHtml = false) =>
  `<p class="label">${label}</p><p class="value">${isHtml ? value : esc(value)}</p>`;

async function loadOne(id) {
  app.innerHTML = loading("Loading school...");
  try {
    return await api("GET", `api/schools.php?id=${encodeURIComponent(id)}`);
  } catch (e) {
    app.innerHTML = `<a class="back" href="#/shortlist">← Back to My Shortlist</a><div id="flash">${errorBox(e)}</div>`;
    return null;
  }
}

async function school(id) {
  const s = await loadOne(id);
  if (!s) return;
  const website = s.website
    ? `<a href="${esc(s.website)}" target="_blank" rel="noopener">${esc(s.display_domain || s.website)}</a>`
    : "Not available";
  app.innerHTML = `<a class="back" href="#/shortlist">← Back to My Shortlist</a>
    <div class="title-row">${badge(s.name)}<h1>${esc(s.name)}</h1></div><div id="flash"></div>
    <div class="two-col">
      <div class="card"><h2 class="card-title">School details (from the API)</h2>
        ${field("Country", s.country)}${field("Website", website, true)}${field("Region", s.region || "Not listed")}${field("Last refreshed", s.last_synced_at || "Never")}</div>
      <div class="card"><h2 class="card-title">My shortlist</h2>
        ${field("Status", pill(s.status), true)}${field("Course", s.course || "Not set")}
        ${field("Deadline · Priority", `${s.deadline || "No deadline"} · ${s.priority} / 5`)}${field("Notes", s.notes || "No notes yet")}</div>
    </div>
    <div class="actions"><a class="btn" href="#/edit/${s.id}">Edit</a>
      <button class="btn btn-outline" id="refresh" type="button">Refresh from API</button>
      <button class="btn btn-outline-danger" id="remove" type="button">Remove</button></div>`;
  document.getElementById("refresh").onclick = (e) => refresh(s.id, e.target);
  document.getElementById("remove").onclick = () =>
    confirmRemove(s, (m) => go("#/shortlist", m));
}

// UPDATE from the API: POST api/refresh.php?id=
async function refresh(id, btn) {
  btn.disabled = true;
  btn.textContent = "Refreshing...";
  try {
    const d = await api("POST", `api/refresh.php?id=${id}`);
    flash = { type: "success", text: d.message };
    router();
  } catch (err) {
    document.getElementById("flash").innerHTML = errorBox(err);
    btn.disabled = false;
    btn.textContent = "Refresh from API";
  }
}

/* ---------- Screen 5: Edit form (UPDATE with PUT) ---------- */

async function edit(id) {
  const s = await loadOne(id);
  if (!s) return;
  app.innerHTML = `<h1>Edit: ${esc(s.name)}</h1><div id="flash"></div>
    <div class="two-col">
      ${apiCard(
        s,
        "These details come from the university API and can’t be edited. Use Refresh to update them.",
        '<div class="actions"><button class="btn btn-outline" id="refresh" type="button">Refresh from API</button></div>',
      )}
      <form class="card" id="pf" novalidate>${personalFields(s)}
        <div class="actions"><button class="btn" type="submit">Save changes</button><a class="btn btn-outline" href="#/school/${s.id}">Cancel</a></div>
      </form>
    </div>`;
  document.getElementById("refresh").onclick = (e) => refresh(s.id, e.target);
  bindForm(async (values) => {
    const d = await api("PUT", `api/schools.php?id=${s.id}`, values);
    go(`#/school/${s.id}`, { type: "success", text: d.message });
  });
}

router(); // draw the first screen
