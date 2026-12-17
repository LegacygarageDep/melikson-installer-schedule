const express = require("express");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "db.json");

const STATUSES = ["Scheduled", "On the Way", "In Progress", "Completed"];
const PARTS = ["Ready", "Partial", "Waiting on Parts"];
const ROLES = ["owner", "manager", "secretary", "installer"];

function seed() {
  const j = (id, date, window, customer, phone, address, installer, door, opener, parts, status, total, deposit, notes) => ({
    id, date, window, customer, phone, address, installer, door, opener, parts, status, total, deposit, notes, example: true
  });
  return {
    installers: ["Italo"],
    jobs: [
      j("INS-101", "2026-12-14", "8-10 AM", "Rivera Residence (Example)", "(408) 555-0101", "1420 Willow Glen Way, San Jose, CA 95125", "Italo", "16x7 Insulated Steel, Charcoal", "LiftMaster 8500W Wall Mount", "Ready", "Completed", 4850, 1500, "Gate code 4412. Dog in backyard."),
      j("INS-102", "2026-12-15", "10 AM-12 PM", "Chen Family (Example)", "(408) 555-0102", "908 Lincoln Ave, Santa Clara, CA 95050", "Italo", "9x7 Carriage House, Walnut", "LiftMaster 8160W", "Ready", "Completed", 6200, 2000, "Customer works from home. Ring doorbell on arrival."),
      j("INS-103", "2026-12-16", "8-10 AM", "Patel Residence (Example)", "(408) 555-0103", "2275 Moorpark Ave, San Jose, CA 95128", "Italo", "16x7 Modern Aluminum and Glass, Black", "Chamberlain B6753T", "Ready", "In Progress", 7400, 2500, "Remove old door and haul away. Side-entry garage, narrow driveway."),
      j("INS-104", "2026-12-17", "10 AM-12 PM", "Okafor Home (Example)", "(408) 555-0104", "514 Sunnyvale Saratoga Rd, Sunnyvale, CA 94087", "Italo", "18x8 Insulated Steel, White", "LiftMaster 8550W", "Partial", "Scheduled", 5300, 1800, "Opener arrives Wednesday. Door panels in warehouse bay 3."),
      j("INS-105", "2026-12-18", "12-2 PM", "Nguyen Duplex (Example)", "(408) 555-0105", "77 Park Ave, Cupertino, CA 95014", "Italo", "8x7 Insulated Steel (x2), Almond", "LiftMaster 8155W (x2)", "Ready", "Scheduled", 5900, 2000, "Two single doors. HOA requires work done by 4 PM."),
      j("INS-106", "2026-12-19", "10 AM-12 PM", "Hartman Residence (Example)", "(408) 555-0106", "3310 Alum Rock Ave, San Jose, CA 95127", "Unassigned", "16x7 Wood Look Steel, Medium Oak", "LiftMaster 8500W Wall Mount", "Waiting on Parts", "Scheduled", 6800, 2200, "Custom door panels backordered. Do not confirm date with customer until parts arrive.")
    ]
  };
}

let db;
function load() {
  try { db = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); }
  catch (e) { db = seed(); save(); }
}
function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DATA_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}
load();

const app = express();
app.use(express.json({ limit: "100kb" }));

function ctx(req, res, next) {
  const role = String(req.get("X-Role") || "owner").toLowerCase();
  req.role = ROLES.includes(role) ? role : "owner";
  req.installer = String(req.get("X-Installer") || "Italo");
  next();
}
app.use("/api", ctx);

const canSeePrice = (role) => role === "owner" || role === "manager";
function view(job, role) {
  if (canSeePrice(role)) return job;
  const { total, deposit, ...rest } = job;
  return rest;
}
function clean(v, max) { return String(v == null ? "" : v).trim().slice(0, max || 200); }
function num(v) { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0; }
function isDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s); }
function validInstaller(n) { return n === "Unassigned" || db.installers.includes(n); }
function nextId() {
  const max = db.jobs.reduce((m, j) => Math.max(m, parseInt(String(j.id).replace(/\D/g, ""), 10) || 0), 100);
  return "INS-" + (max + 1);
}
function deny(res) { return res.status(403).json({ error: "Not allowed for this role" }); }

app.get("/api/health", (req, res) => res.json({ ok: true }));

app.get("/api/installers", (req, res) => res.json(["Unassigned", ...db.installers].filter((n) => n !== "Unassigned" || req.role !== "installer")));

app.post("/api/installers", (req, res) => {
  if (req.role !== "owner") return deny(res);
  const name = clean(req.body.name, 40);
  if (!name || name.toLowerCase() === "unassigned") return res.status(400).json({ error: "Invalid name" });
  if (db.installers.some((n) => n.toLowerCase() === name.toLowerCase())) return res.status(409).json({ error: "Installer already exists" });
  db.installers.push(name);
  save();
  res.status(201).json(db.installers);
});

app.get("/api/jobs", (req, res) => {
  let jobs = db.jobs;
  if (req.role === "installer") jobs = jobs.filter((j) => j.installer === req.installer);
  res.json(jobs.map((j) => view(j, req.role)));
});

function applyFields(job, body, role) {
  if (role === "installer") {
    if (body.status !== undefined && STATUSES.includes(body.status)) job.status = body.status;
    return null;
  }
  if (body.customer !== undefined) job.customer = clean(body.customer, 100) || job.customer;
  if (body.phone !== undefined) job.phone = clean(body.phone, 40);
  if (body.address !== undefined) job.address = clean(body.address, 200);
  if (body.date !== undefined) { if (!isDate(body.date)) return "Invalid date"; job.date = body.date; }
  if (body.window !== undefined) job.window = clean(body.window, 30);
  if (body.installer !== undefined) { if (!validInstaller(body.installer)) return "Unknown installer"; job.installer = body.installer; }
  if (body.door !== undefined) job.door = clean(body.door, 150);
  if (body.opener !== undefined) job.opener = clean(body.opener, 150);
  if (body.parts !== undefined) { if (!PARTS.includes(body.parts)) return "Invalid parts status"; job.parts = body.parts; }
  if (body.status !== undefined) { if (!STATUSES.includes(body.status)) return "Invalid status"; job.status = body.status; }
  if (body.notes !== undefined) job.notes = clean(body.notes, 1000);
  if (canSeePrice(role)) {
    if (body.total !== undefined) job.total = num(body.total);
    if (body.deposit !== undefined) job.deposit = num(body.deposit);
  }
  return null;
}

app.post("/api/jobs", (req, res) => {
  if (req.role === "installer") return deny(res);
  const b = req.body || {};
  if (!isDate(b.date)) return res.status(400).json({ error: "Date is required (YYYY-MM-DD)" });
  const job = { id: nextId(), date: b.date, window: "8-10 AM", customer: "New Customer", phone: "", address: "", installer: "Unassigned", door: "", opener: "", parts: "Ready", status: "Scheduled", total: 0, deposit: 0, notes: "", example: false };
  const err = applyFields(job, b, req.role);
  if (err) return res.status(400).json({ error: err });
  db.jobs.push(job);
  save();
  res.status(201).json(view(job, req.role));
});

app.put("/api/jobs/:id", (req, res) => {
  const job = db.jobs.find((j) => j.id === req.params.id);
  if (!job || (req.role === "installer" && job.installer !== req.installer)) return res.status(404).json({ error: "Job not found" });
  const err = applyFields(job, req.body || {}, req.role);
  if (err) return res.status(400).json({ error: err });
  save();
  res.json(view(job, req.role));
});

app.delete("/api/jobs/:id", (req, res) => {
  if (req.role !== "owner") return deny(res);
  const i = db.jobs.findIndex((j) => j.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: "Job not found" });
  db.jobs.splice(i, 1);
  save();
  res.json({ ok: true });
});

app.post("/api/clear-examples", (req, res) => {
  if (req.role !== "owner") return deny(res);
  const before = db.jobs.length;
  db.jobs = db.jobs.filter((j) => !j.example);
  save();
  res.json({ removed: before - db.jobs.length });
});

app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));
app.use(express.static(path.join(__dirname, "public")));
app.listen(PORT, () => console.log("Melikson installer schedule listening on port " + PORT));
