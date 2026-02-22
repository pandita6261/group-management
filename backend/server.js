require("dotenv").config();
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("./db");
const auth = require("./auth");

const app = express();
app.use(cors());
app.use(express.json());

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}
function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
  });
}
function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
  });
}

app.get("/", (req, res) => res.json({ ok: true, module: "Group Management API" }));

// Register
app.post("/api/auth/register", async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    if (!name || !email || !password) return res.status(400).json({ message: "All fields required" });

    const exists = await get(`SELECT id FROM users WHERE email=?`, [email]);
    if (exists) return res.status(409).json({ message: "Email already registered" });

    const hash = await bcrypt.hash(password, 10);
    const r = await run(`INSERT INTO users(name,email,password_hash) VALUES(?,?,?)`, [name, email, hash]);
    return res.status(201).json({ message: "Registered", userId: r.lastID });
  } catch (e) {
    return res.status(500).json({ message: "Server error", error: String(e.message || e) });
  }
});

// Login
app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ message: "Email & password required" });

    const user = await get(`SELECT id,email,password_hash FROM users WHERE email=?`, [email]);
    if (!user) return res.status(401).json({ message: "Invalid credentials" });

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ message: "Invalid credentials" });

    const token = jwt.sign({ id: user.id, email: user.email }, process.env.JWT_SECRET, { expiresIn: "2h" });
    return res.json({ token });
  } catch (e) {
    return res.status(500).json({ message: "Server error", error: String(e.message || e) });
  }
});

// Create group
app.post("/api/groups", auth, async (req, res) => {
  try {
    const { name, description } = req.body || {};
    if (!name) return res.status(400).json({ message: "Group name required" });

    const r = await run(`INSERT INTO groups(owner_user_id,name,description) VALUES(?,?,?)`, [
      req.user.id,
      name,
      description || ""
    ]);

    await run(`INSERT INTO group_members(group_id,user_id,role) VALUES(?,?,?)`, [r.lastID, req.user.id, "owner"]);
    return res.status(201).json({ message: "Group created", groupId: r.lastID });
  } catch (e) {
    return res.status(500).json({ message: "Server error", error: String(e.message || e) });
  }
});

// List groups
app.get("/api/groups", auth, async (req, res) => {
  try {
    const groups = await all(
      `SELECT id,name,description,created_at FROM groups WHERE owner_user_id=? ORDER BY id DESC`,
      [req.user.id]
    );
    return res.json({ groups });
  } catch (e) {
    return res.status(500).json({ message: "Server error", error: String(e.message || e) });
  }
});

// Group detail
app.get("/api/groups/:id", auth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const group = await get(`SELECT * FROM groups WHERE id=? AND owner_user_id=?`, [id, req.user.id]);
    if (!group) return res.status(404).json({ message: "Group not found" });

    const members = await all(
      `SELECT u.id,u.name,u.email,gm.role,gm.added_at
       FROM group_members gm
       JOIN users u ON u.id=gm.user_id
       WHERE gm.group_id=?
       ORDER BY gm.role DESC, u.name ASC`,
      [id]
    );

    return res.json({ group, members });
  } catch (e) {
    return res.status(500).json({ message: "Server error", error: String(e.message || e) });
  }
});

// Add member by email
app.post("/api/groups/:id/members", auth, async (req, res) => {
  try {
    const groupId = Number(req.params.id);
    const { email } = req.body || {};
    if (!email) return res.status(400).json({ message: "Member email required" });

    const group = await get(`SELECT id FROM groups WHERE id=? AND owner_user_id=?`, [groupId, req.user.id]);
    if (!group) return res.status(404).json({ message: "Group not found" });

    const user = await get(`SELECT id FROM users WHERE email=?`, [email]);
    if (!user) return res.status(404).json({ message: "User not found (ask them to register first)" });

    const exists = await get(`SELECT 1 FROM group_members WHERE group_id=? AND user_id=?`, [groupId, user.id]);
    if (exists) return res.status(409).json({ message: "Member already exists" });

    await run(`INSERT INTO group_members(group_id,user_id,role) VALUES(?,?,?)`, [groupId, user.id, "member"]);
    return res.status(201).json({ message: "Member added" });
  } catch (e) {
    return res.status(500).json({ message: "Server error", error: String(e.message || e) });
  }
});

// Remove member
app.delete("/api/groups/:id/members/:userId", auth, async (req, res) => {
  try {
    const groupId = Number(req.params.id);
    const userId = Number(req.params.userId);

    const group = await get(`SELECT id FROM groups WHERE id=? AND owner_user_id=?`, [groupId, req.user.id]);
    if (!group) return res.status(404).json({ message: "Group not found" });

    const member = await get(`SELECT role FROM group_members WHERE group_id=? AND user_id=?`, [groupId, userId]);
    if (!member) return res.status(404).json({ message: "Member not found" });
    if (member.role === "owner") return res.status(400).json({ message: "Cannot remove owner" });

    await run(`DELETE FROM group_members WHERE group_id=? AND user_id=?`, [groupId, userId]);
    return res.json({ message: "Member removed" });
  } catch (e) {
    return res.status(500).json({ message: "Server error", error: String(e.message || e) });
  }
});

// Delete group
app.delete("/api/groups/:id", auth, async (req, res) => {
  try {
    const groupId = Number(req.params.id);
    const group = await get(`SELECT id FROM groups WHERE id=? AND owner_user_id=?`, [groupId, req.user.id]);
    if (!group) return res.status(404).json({ message: "Group not found" });

    await run(`DELETE FROM groups WHERE id=?`, [groupId]);
    return res.json({ message: "Group deleted" });
  } catch (e) {
    return res.status(500).json({ message: "Server error", error: String(e.message || e) });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log("Backend running on port " + PORT));