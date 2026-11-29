# ACADULE — Automated Academic Timetable Scheduler (Backend)

ACADULE is a Python and Flask backend built to schedule higher education timetables automatically. It uses constraint satisfaction, recursive backtracking, and forward validation checks to assign instructors, student sections, classrooms, and laboratories conflict-free.

---

## Technical Stack

* **Framework:** Python 3, Flask
* **Database:** SQLite with SQLAlchemy ORM
* **Security & Transport:** CORS support via Flask-CORS, strict input validation
* **Deterministic Engine:** Zero scores, zero ratings, and zero points. Schedules succeed or fail based solely on constraint satisfaction.

---

## 📖 Complete Project Walkthrough & Command Guide
For the full guide covering every terminal command, database CLI operations, all API endpoints (PowerShell & cURL), dynamic proxy substitution, and GL Bajaj Final Year Project Synopsis mapping, please see:
👉 **[WALKTHROUGH.md](WALKTHROUGH.md)**

---

## Windows Quickstart Setup

Open Windows PowerShell in the project root:

```powershell
# 1. Activate Virtual Environment
.\.venv\Scripts\Activate.ps1

# 2. Run Automated System Smoke Test (Verifies DB, CSP Scheduler & Proxy Engine)
python test_system.py

# 3. Seed Benchmark Academic Data (Optional, if fresh start)
python backend\seed.py

# 4. Start Unified Backend & Frontend Server
python backend\app.py
```

* Open your browser at **`http://127.0.0.1:5000/`** (or `http://127.0.0.1:5000/login.html`).
* **Admin Login:** `admin@glbajajgroup.org` | `Admin@1234`
* **Student Login:** `student@glbajajgroup.org` | `Student@1234`