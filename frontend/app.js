// CHANGE THIS AFTER DEPLOY:
// local dev:
let API_BASE = "http://localhost:5000";
// production example:
// let API_BASE = "https://your-backend.onrender.com";

function setMsg(id, text) {
  document.getElementById(id).innerText = text;
}

function getToken() {
  return localStorage.getItem("token");
}

function authHeaders() {
  return {
    "Content-Type": "application/json",
    "Authorization": "Bearer " + getToken()
  };
}

async function register() {
  const name = document.getElementById("r_name").value.trim();
  const email = document.getElementById("r_email").value.trim();
  const password = document.getElementById("r_password").value;

  const res = await fetch(`${API_BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, email, password })
  });

  const data = await res.json().catch(() => ({}));
  setMsg("auth_msg", data.message || "Registered");
}

async function login() {
  const email = document.getElementById("l_email").value.trim();
  const password = document.getElementById("l_password").value;

  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password })
  });

  const data = await res.json().catch(() => ({}));
  if (res.ok) {
    localStorage.setItem("token", data.token);
    setMsg("auth_msg", "Login success ✅");
    loadGroups();
  } else {
    setMsg("auth_msg", data.message || "Login failed");
  }
}

function logout() {
  localStorage.removeItem("token");
  setMsg("auth_msg", "Logged out");
  document.getElementById("groups_list").innerHTML = "";
  document.getElementById("selected_group").innerHTML = "";
}

async function createGroup() {
  const name = document.getElementById("g_name").value.trim();
  const description = document.getElementById("g_desc").value.trim();

  const res = await fetch(`${API_BASE}/api/groups`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ name, description })
  });

  const data = await res.json().catch(() => ({}));
  setMsg("group_msg", data.message || "Done");
  if (res.ok) loadGroups();
}

async function loadGroups() {
  const res = await fetch(`${API_BASE}/api/groups`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    document.getElementById("groups_list").innerHTML = "Please login first.";
    return;
  }

  const list = data.groups || [];
  const el = document.getElementById("groups_list");
  el.innerHTML = "";

  if (list.length === 0) {
    el.innerHTML = "<p class='small'>No groups created yet.</p>";
    return;
  }

  list.forEach(g => {
    const div = document.createElement("div");
    div.className = "group-item";
    div.innerHTML = `
      <div>
        <b>${g.name}</b>
        <div class="small">${g.description || ""}</div>
      </div>
      <div>
        <button class="secondary" onclick="openGroup(${g.id})">Open</button>
        <button onclick="deleteGroup(${g.id})">Delete</button>
      </div>
    `;
    el.appendChild(div);
  });
}

async function openGroup(groupId) {
  const res = await fetch(`${API_BASE}/api/groups/${groupId}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    document.getElementById("selected_group").innerText = data.message || "Error";
    return;
  }

  const g = data.group;
  const members = data.members || [];

  const container = document.getElementById("selected_group");
  container.innerHTML = `
    <h3>${g.name}</h3>
    <p class="small">${g.description || ""}</p>

    <div style="margin:10px 0;">
      <input id="member_email" placeholder="Member email to add" />
      <button onclick="addMember(${g.id})">Add Member</button>
    </div>

    <h4>Members</h4>
    <div id="members_list"></div>
  `;

  const membersList = document.getElementById("members_list");
  membersList.innerHTML = "";
  members.forEach(m => {
    const row = document.createElement("div");
    row.className = "member-row";
    row.innerHTML = `
      <div>
        <b>${m.name}</b> <span class="small">(${m.email})</span>
        <div class="small">Role: ${m.role}</div>
      </div>
      <div>
        ${m.role === "owner" ? "" : `<button class="secondary" onclick="removeMember(${g.id}, ${m.id})">Remove</button>`}
      </div>
    `;
    membersList.appendChild(row);
  });
}

async function addMember(groupId) {
  const email = document.getElementById("member_email").value.trim();
  const res = await fetch(`${API_BASE}/api/groups/${groupId}/members`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ email })
  });
  const data = await res.json().catch(() => ({}));
  alert(data.message || "Done");
  if (res.ok) openGroup(groupId);
}

async function removeMember(groupId, userId) {
  const res = await fetch(`${API_BASE}/api/groups/${groupId}/members/${userId}`, {
    method: "DELETE",
    headers: authHeaders()
  });
  const data = await res.json().catch(() => ({}));
  alert(data.message || "Done");
  if (res.ok) openGroup(groupId);
}

async function deleteGroup(groupId) {
  const res = await fetch(`${API_BASE}/api/groups/${groupId}`, {
    method: "DELETE",
    headers: authHeaders()
  });
  const data = await res.json().catch(() => ({}));
  alert(data.message || "Done");
  if (res.ok) {
    document.getElementById("selected_group").innerHTML = "";
    loadGroups();
  }
}