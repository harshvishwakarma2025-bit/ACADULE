# ACADULE — Automated Academic Timetable Scheduler
## Comprehensive Project Walkthrough, Command Reference & Synopsis Guide

> **Institution:** GL Bajaj Group of Institutions, Mathura  
> **Affiliation:** Dr. A.P.J. Abdul Kalam Technical University (AKTU, Lucknow)  
> **Department:** Computer Science and Engineering / Information Technology / AI & ML  
> **Academic Year:** 2025–2026 / 2026–2027  
> **Course:** Final Year B.Tech Project Submission (Department Project Committee)

---

## Table of Contents
1. [Project Executive Summary](#1-project-executive-summary)
2. [System Architecture & Core Algorithmic Engine](#2-system-architecture--core-algorithmic-engine)
   - [Constraint Satisfaction Problem (CSP) Formulation](#constraint-satisfaction-problem-csp-formulation)
   - [Heuristic Backtracking & Forward Checking](#heuristic-backtracking--forward-checking)
   - [Dynamic Faculty Proxy Substitution Algorithm](#dynamic-faculty-proxy-substitution-algorithm)
3. [Prerequisites & System Requirements](#3-prerequisites--system-requirements)
4. [Step-by-Step Environment Setup Commands](#4-step-by-step-environment-setup-commands)
   - [PowerShell (Windows Recommended)](#41-powershell-windows-recommended)
   - [Command Prompt (CMD)](#42-command-prompt-cmd)
   - [Linux / macOS (Bash / Zsh)](#43-linux--macos-bash--zsh)
5. [Database Management & Migration Commands](#5-database-management--migration-commands)
   - [Database Status Inspection](#51-database-status-inspection)
   - [Database Verification & Integrity Check](#52-database-verification--integrity-check)
   - [Safe Database Table Initialization](#53-safe-database-table-initialization)
   - [Seeding Benchmark Demonstration Data](#54-seeding-benchmark-demonstration-data)
   - [PostgreSQL / Supabase Cloud Migration](#55-postgresql--supabase-cloud-migration)
6. [Running the Application (Backend & Frontend)](#6-running-the-application-backend--frontend)
   - [Unified Mode (Flask Serves Backend + Frontend)](#61-unified-mode-recommended)
   - [Decoupled Mode (Separate Frontend Server)](#62-decoupled-mode-optional)
7. [Default User Accounts & Role-Based Access](#7-default-user-accounts--role-based-access)
8. [Interactive Web UI Walkthrough](#8-interactive-web-ui-walkthrough)
9. [Complete API Command Catalog (CURL & PowerShell)](#9-complete-api-command-catalog-curl--powershell)
   - [Health & System Analytics](#91-health--system-analytics)
   - [Authentication & Role Management](#92-authentication--role-management)
   - [Master Data CRUD (Departments, Classes, Teachers, Subjects, Rooms)](#93-master-data-crud)
   - [Institutional Time & Constraint Settings](#94-institutional-time--constraint-settings)
   - [Timetable Generation & Querying](#95-timetable-generation--querying)
   - [Conflict Analysis & Validation](#96-conflict-analysis--validation)
   - [Faculty Absence Reporting & Proxy Allocation](#97-faculty-absence-reporting--proxy-allocation)
10. [Automated Verification & Smoke Test Script](#10-automated-verification--smoke-test-script)
11. [Troubleshooting & Common Issues](#11-troubleshooting--common-issues)
12. [Final Year Project Synopsis & Presentation Mapping](#12-final-year-project-synopsis--presentation-mapping)

---

## 1. Project Executive Summary

**ACADULE** is an intelligent, deterministic Academic Timetable Scheduling System developed specifically to address the complex, NP-hard combinatorial problem of scheduling higher educational academic resources conflict-free.

### Key Innovations:
* **Deterministic Constraint Satisfaction Engine:** Eliminates stochastic guesswork, arbitrary scoring, and genetic algorithm randomness. A timetable either satisfies all institutional constraints with 100% mathematical integrity or reports precise conflict bottlenecks.
* **Dual-Layer Constraint Model:**
  * **HARD Constraints:** Teacher double-booking prevention, Room collision prevention, Student class overlap prevention, Mandatory Laboratory room allocation for practical sessions, Room seating capacity verification, Lunch break preservation, and Faculty availability matrix adherence.
  * **SOFT Constraints:** Even distribution of subject lectures across weekdays to prevent student cognitive fatigue.
* **Dynamic Faculty Absence & Smart Proxy Substitution Engine:** When a teacher is absent, the system automatically detects affected slots, analyzes substitute teacher availability, confirms room compatibility, and strictly enforces the institutional cap of **at most 2 proxy lectures per teacher per class per day**.
* **Role-Based Portals:**
  * **Faculty / Admin Portal (`index.html`):** Master data management, interactive schedule generator, visual grid viewer, manual assignment management, conflict detection center, CSV/PDF export, and proxy assignment dashboard.
  * **Student Portal (`student_dashboard.html`):** Clean, real-time timetable viewer filtered by department, semester, and section, showing lecture timings, instructors, and active substitute teachers.

---

## 2. System Architecture & Core Algorithmic Engine

```mermaid
graph TD
    UI[Frontend: HTML5 / Bootstrap 5 / JS ES6] -->|REST API Requests & JSON| Flask[Backend: Python 3 Flask Application]
    Flask --> Auth[Auth & Session Manager]
    Flask --> SubManager[Faculty Proxy & Absence Manager]
    Flask --> ConfDetect[Real-Time Conflict Detector]
    Flask --> Scheduler[Deterministic CSP Scheduler]
    
    Scheduler --> MRV[MRV Heuristics: Labs & Long Durations First]
    MRV --> ForwardCheck[Forward Checking & Domain Pruning]
    ForwardCheck --> Backtrack[Recursive Backtracking Search]
    Backtrack --> Validator[Post-Schedule Validator]
    
    Validator --> DB[(Database: SQLite / Supabase PostgreSQL)]
    Flask --> DB
```

### Constraint Satisfaction Problem (CSP) Formulation
1. **Variables ($X$):** Set of instructional lecture sessions $S = \{s_1, s_2, \dots, s_n\}$ derived from weekly curriculum requirements for every class and subject.
2. **Domains ($D$):** Triplet of $(Day, PeriodSlot, Room)$ where $Day \in \{Mon \dots Sat\}$, $PeriodSlot \in \{P_1 \dots P_7\} \setminus \{LunchBreak\}$, and $Room \in \{R_{lecture}, R_{lab}\}$.
3. **Constraints ($C$):**
   $$\forall s_i, s_j \in S, \quad s_i \neq s_j:$$
   * $\text{Teacher}(s_i) = \text{Teacher}(s_j) \implies \text{Slot}(s_i) \neq \text{Slot}(s_j)$ *(No teacher double-booking)*
   * $\text{Room}(s_i) = \text{Room}(s_j) \implies \text{Slot}(s_i) \neq \text{Slot}(s_j)$ *(No room double-booking)*
   * $\text{Class}(s_i) = \text{Class}(s_j) \implies \text{Slot}(s_i) \neq \text{Slot}(s_j)$ *(No class double-booking)*
   * $\text{IsPractical}(s_i) = \text{True} \implies \text{RoomType}(\text{Room}(s_i)) = \text{"Lab"}$ *(Laboratory enforcement)*
   * $\text{Capacity}(\text{Room}(s_i)) \ge \text{StudentCount}(\text{Class}(s_i))$ *(Capacity compliance)*
   * $\text{PeriodNumber}(\text{Slot}(s_i)) \notin \text{BreakPeriods}$ *(Lunch interval preservation)*

### Heuristic Backtracking & Forward Checking
* **Most Restricted Variable (MRV):** Practicals and multi-hour lab sessions are scheduled first because their domain of available lab rooms and consecutive slots is smallest.
* **Forward Checking:** Before placing an assignment, the search inspects active occupancy sets `teacher_busy`, `room_busy`, and `class_busy` in $\mathcal{O}(1)$ time. If no conflict-free room exists for a slot, that branch is pruned immediately.

### Dynamic Faculty Proxy Substitution Algorithm
```mermaid
flowchart TD
    A[Faculty Reports Absence: Teacher, Date, Reason] --> B[Query all TimetableEntry for Teacher on Absent Day]
    B --> C{Any Scheduled Lectures?}
    C -- No --> D[Mark Absence as Processed - No lectures affected]
    C -- Yes --> E[For each affected Lecture Slot]
    E --> F[Filter Available Teachers in Same Department]
    F --> G[Check: Is Candidate Teacher free at this Day & Period?]
    G -- No --> H[Exclude Candidate]
    G -- Yes --> I[Check Daily Cap: Has Candidate taken >= 2 proxy lectures for this Class today?]
    I -- Yes --> H
    I -- No --> J[Rank Candidates by least workload & Assign Proxy]
    J --> K[Record LectureSubstitution & Broadcast Real-Time Notification]
```

---

## 3. Prerequisites & System Requirements

Before running the system, verify that your machine has the required tools installed:

| Tool | Minimum Version | Recommended Version | Verification Command |
| :--- | :--- | :--- | :--- |
| **Python** | 3.10+ | Python 3.12 or 3.14 | `python --version` |
| **pip** | 22.0+ | Latest | `python -m pip --version` |
| **Git** | 2.30+ | Latest | `git --version` |
| **Web Browser** | Any Modern Browser | Chrome, Edge, Firefox | Native |
| **RAM** | 4 GB | 8 GB+ | System Settings |
| **Storage** | 500 MB | 1 GB Free | Disk |

---

## 4. Step-by-Step Environment Setup Commands

Execute the following commands from the root directory of your project: `c:\Users\harsh\OneDrive\Desktop\acadule 2`.

### 4.1 PowerShell (Windows Recommended)

> **Important Windows PowerShell Tip:** If you encounter `script execution is disabled on this system`, enable script execution for the current terminal session:
> ```powershell
> Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force
> ```

```powershell
# 1. Navigate to project root
cd "c:\Users\harsh\OneDrive\Desktop\acadule 2"

# 2. Create the Python virtual environment (if not already created)
python -m venv .venv

# 3. Activate the virtual environment
.\.venv\Scripts\Activate.ps1

# 4. Upgrade pip and setuptools to latest
python -m pip install --upgrade pip setuptools

# 5. Install all backend dependencies
pip install -r backend\requirements.txt

# 6. Verify installed packages
pip list
```

### 4.2 Command Prompt (CMD)

```cmd
:: 1. Navigate to project root
cd /d "c:\Users\harsh\OneDrive\Desktop\acadule 2"

:: 2. Create virtual environment
python -m venv .venv

:: 3. Activate virtual environment
.venv\Scripts\activate.bat

:: 4. Install backend requirements
pip install -r backend\requirements.txt

:: 5. Verify installation
pip list
```

### 4.3 Linux / macOS (Bash / Zsh)

```bash
# 1. Navigate to repository
cd /path/to/acadule\ 2

# 2. Create virtual environment
python3 -m venv .venv

# 3. Activate virtual environment
source .venv/bin/activate

# 4. Install dependencies
pip install -r backend/requirements.txt
```

---

## 5. Database Management & Migration Commands

ACADULE includes a built-in database administration CLI (`backend/manage_db.py`) and an automatic seeder (`backend/seed.py`).

### 5.1 Database Status Inspection
Check the current database connection URI, list of registered tables, and database engine type:

```powershell
# In PowerShell (with .venv activated)
python backend\manage_db.py status
```
*Live Output (Supabase Cloud PostgreSQL Active):*
```
[ACADULE] Connected successfully to PostgreSQL database.
[ACADULE DB] Database URI:  postgresql://postgres:****@db.dbwcpyftwfenbscuvxvz.supabase.co:5432/postgres
[ACADULE DB] Tables (16): break_periods, classes, constraint_settings, departments, lecture_substitutions, notifications, password_reset_tokens, periods, rooms, subjects, teacher_absences, teacher_assignments, teachers, timetable_entries, users, working_days
```

### 5.2 Database Verification & Integrity Check
Runs server-side schema verification on Supabase PostgreSQL or low-level `PRAGMA integrity_check` on SQLite:

```powershell
python backend\manage_db.py check
```
*Live Output:*
```
[ACADULE] Connected successfully to PostgreSQL database.
[ACADULE DB] PostgreSQL Server Verified: PostgreSQL 17.11 on aarch64-unknown-linux-gnu, com...
[ACADULE DB] Schema Integrity Check: PASSED (16 public tables verified)
```

### 5.3 Safe Database Table Initialization
Creates any missing tables while strictly preserving all existing database records:

```powershell
python backend\manage_db.py init
```

### 5.4 Seeding Benchmark Demonstration Data
Clears and re-populates the database with comprehensive academic test data (3 Departments, 2 Student Classes, 5 Faculty members with availability schedules, 4 Classrooms & Labs, 6 Curriculum Subjects with practical requirements, and 12 Teacher-Class Assignments):

```powershell
python backend\seed.py
```
*Expected Output:*
```
Clearing existing database tables...
Seeding Departments...
Seeding Working Days...
Seeding Periods & Breaks...
Seeding Constraint Definitions...
Seeding Classes...
Seeding Teachers...
Seeding Rooms...
Seeding Subjects...
Seeding Teacher-Subject-Class Assignments...
Seed operation completed successfully. System ready for timetable generation.
```

### 5.5 PostgreSQL / Supabase Cloud Migration
ACADULE supports instant, zero-downtime migration from local SQLite to cloud-hosted PostgreSQL (Supabase):

```powershell
# 1. Check your backend/.env file to configure your cloud DATABASE_URL:
# DATABASE_URL=postgresql://postgres:[PASSWORD]@[HOST]:5432/postgres

# 2. Run the idempotent migration utility:
python backend\migrate_to_postgres.py
```

---

## 6. Running the Application (Backend & Frontend)

### 6.1 Unified Mode (Recommended)
In Unified Mode, Flask's integrated web server serves both the **REST API** and the **Frontend Web App** on the same port (`http://127.0.0.1:5000`), completely bypassing browser CORS restrictions.

```powershell
# Activate virtual environment if not already active
.\.venv\Scripts\Activate.ps1

# Navigate to backend directory and start Flask server
cd backend
python app.py
```

*Server Console Output:*
```
[ACADULE] Connected successfully to SQLite database: acadule.db
Database tables verified.
 * Serving Flask app 'app'
 * Debug mode: on
 * Running on http://127.0.0.1:5000
 * Press CTRL+C to quit
```

Now open your web browser and navigate to:
* **Login Portal:** [`http://127.0.0.1:5000/`](http://127.0.0.1:5000/) or [`http://127.0.0.1:5000/login.html`](http://127.0.0.1:5000/login.html)
* **Student Dashboard:** [`http://127.0.0.1:5000/student_dashboard.html`](http://127.0.0.1:5000/student_dashboard.html)
* **Faculty / Admin Portal:** [`http://127.0.0.1:5000/index.html`](http://127.0.0.1:5000/index.html)

### 6.2 Decoupled Mode (Optional)
If you wish to run the frontend independently using Python's built-in HTTP server or VS Code Live Server:

```powershell
# In a separate terminal, serve the frontend on port 8000:
python -m http.server 8000 --directory fronend
```
Then access the frontend at `http://127.0.0.1:8000/login.html`. Flask has preconfigured CORS to allow origins `http://localhost:*` and `http://127.0.0.1:*`.

---

## 7. Default User Accounts & Role-Based Access

The system automatically initializes default accounts on first run:

| Role | Email Address | Password | Permissions & Dashboard |
| :--- | :--- | :--- | :--- |
| **Faculty / Admin** | `admin@glbajajgroup.org` | `Admin@1234` | Full Administrative Access: Master Data CRUD, Constraint Tuning, Timetable Generator, Conflict Audit, Absence & Proxy Management (`index.html`) |
| **Student** | `student@glbajajgroup.org` | `Student@1234` | Read-only Student View: Class schedule browser, Daily lecture timings, Room & Teacher details, Active proxy notifications (`student_dashboard.html`) |

### Benchmark Faculty Records (Seeded):
* **Dr. Rahul Sharma** (`rahul@college.edu`) — Teacher ID: 1 (DBMS & DBMS Lab)
* **Prof. Amit Verma** (`amit@college.edu`) — Teacher ID: 2 (Data Structures)
* **Dr. Priya Singh** (`priya@college.edu`) — Teacher ID: 3 (Computer Organization)
* **Prof. Neha Gupta** (`neha@college.edu`) — Teacher ID: 4 (Discrete Mathematics)
* **Dr. Sandeep Kumar** (`sandeep@college.edu`) — Teacher ID: 5 (Python Programming Lab)

---

## 8. Interactive Web UI Walkthrough

Follow these steps to experience the complete scheduling lifecycle:

1. **Authentication:**
   - Navigate to [`http://127.0.0.1:5000/login.html`](http://127.0.0.1:5000/login.html).
   - Enter `admin@glbajajgroup.org` and `Admin@1234`. Click **Sign In**.
   - You are redirected to the Faculty/Admin Portal (`index.html`).

2. **Dashboard Overview:**
   - Review live counters for Departments, Classes, Teachers, Subjects, Rooms, and Total Scheduled Slots.
   - The top notification bell displays real-time conflict metrics and proxy announcements.

3. **Master Data Verification:**
   - Click **Departments** on the sidebar: Inspect CSE, IT, ECE.
   - Click **Classes**: Inspect `B.Tech CSE Sem 3 Section A` and `Section B`.
   - Click **Teachers**: View weekly availability grids and time slot permissions.
   - Click **Subjects**: View theory vs. practical subjects, lab flags, and weekly period quotas.
   - Click **Rooms & Labs**: View Lecture Hall 101, 102, Programming Lab 1, Database Lab.

4. **Configuring Time & Constraints:**
   - Click **Time Settings**: View 6 working days (Mon–Sat) and 7 periods (with Period 4 as Lunch Break: 12:00–12:30).
   - Click **Constraints**: Inspect 7 HARD constraints and 1 SOFT constraint. Toggle any rule if needed.

5. **Executing Timetable Generation:**
   - Click **Generate Timetable** on the sidebar.
   - Select Academic Year: `2026-27` and Semester: `3` (or leave empty to schedule all).
   - Click the blue **Generate Conflict-Free Schedule** button.
   - The system executes deterministic CSP backtracking search and renders 36 conflict-free slots across both sections within ~15 milliseconds!

6. **Viewing the Schedule:**
   - Click **Timetable** on the sidebar.
   - Filter by Class (`B.Tech CSE - 3 A`), Teacher (`Dr. Rahul Sharma`), or Room (`Lecture Hall 101`).
   - Observe how Practical Labs (DBMS Lab, Python Lab) are allocated in continuous 2-hour blocks in designated Lab rooms without teacher collisions.

7. **Faculty Absence & Proxy Substitution:**
   - Click **Faculty Absences & Proxy**.
   - Select Teacher: `Dr. Rahul Sharma`, Date: Today's date, Reason: `Academic Conference`.
   - Click **Submit Absence & Auto-Assign Proxies**.
   - The system automatically discovers all lectures scheduled for Dr. Sharma, searches for free department colleagues, verifies the $\le 2$ daily proxy limit, and instantly assigns substitute faculty!

8. **Exporting Timetable:**
   - Click **Export** on the sidebar to download the generated timetable in CSV or print-ready format.

9. **Student Experience:**
   - Logout and sign in as `student@glbajajgroup.org` with `Student@1234`.
   - Notice the streamlined student dashboard displaying only student-relevant schedules, timing, and active proxy notices.

---

## 9. Complete API Command Catalog (CURL & PowerShell)

Every backend endpoint can be tested directly from the command line.

### 9.1 Health & System Analytics

#### Check Server Health
* **CURL:**
  ```bash
  curl -X GET http://127.0.0.1:5000/api/health
  ```
* **PowerShell:**
  ```powershell
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/health" -Method Get | ConvertTo-Json
  ```

#### Fetch Dashboard Metrics
* **CURL:**
  ```bash
  curl -X GET http://127.0.0.1:5000/api/dashboard
  ```
* **PowerShell:**
  ```powershell
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/dashboard" -Method Get | ConvertTo-Json
  ```

---

### 9.2 Authentication & Role Management

#### User Login
* **CURL:**
  ```bash
  curl -X POST http://127.0.0.1:5000/api/auth/login ^
    -H "Content-Type: application/json" ^
    -d "{\"email\": \"admin@glbajajgroup.org\", \"password\": \"Admin@1234\"}"
  ```
* **PowerShell:**
  ```powershell
  $body = @{
      email    = "admin@glbajajgroup.org"
      password = "Admin@1234"
  } | ConvertTo-Json

  $response = Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/auth/login" `
      -Method Post -Body $body -ContentType "application/json"
  $response | ConvertTo-Json
  ```

#### Student Self-Registration
* **PowerShell:**
  ```powershell
  $newStudent = @{
      full_name       = "Pooja Verma"
      email           = "pooja.verma@glbajajgroup.org"
      password        = "Student@1234"
      account_type    = "student"
      roll_number     = "2101920100099"
      department_name = "Computer Science & Engineering"
      semester        = 3
      section         = "A"
  } | ConvertTo-Json

  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/auth/register" `
      -Method Post -Body $newStudent -ContentType "application/json" | ConvertTo-Json
  ```

#### Password Reset Flow
* **Request Reset Token:**
  ```powershell
  $resetReq = @{ email = "student@glbajajgroup.org" } | ConvertTo-Json
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/auth/forgot-password" `
      -Method Post -Body $resetReq -ContentType "application/json" | ConvertTo-Json
  ```

---

### 9.3 Master Data CRUD

#### List All Departments
* **PowerShell:**
  ```powershell
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/departments" -Method Get | ConvertTo-Json
  ```

#### Add a New Department
* **PowerShell:**
  ```powershell
  $dept = @{ name = "Artificial Intelligence & Data Science"; code = "AIDS" } | ConvertTo-Json
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/departments" `
      -Method Post -Body $dept -ContentType "application/json" | ConvertTo-Json
  ```

#### List All Classes
* **PowerShell:**
  ```powershell
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/classes" -Method Get | ConvertTo-Json
  ```

#### List All Teachers
* **PowerShell:**
  ```powershell
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/teachers" -Method Get | ConvertTo-Json
  ```

#### List All Subjects
* **PowerShell:**
  ```powershell
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/subjects" -Method Get | ConvertTo-Json
  ```

#### List All Classrooms & Labs
* **PowerShell:**
  ```powershell
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/rooms" -Method Get | ConvertTo-Json
  ```

#### Create a New Classroom / Lab
* **PowerShell:**
  ```powershell
  $room = @{
      name          = "AI & Robotics Lab"
      room_number   = "LAB-201"
      room_type     = "Lab"
      capacity      = 70
      department_id = 1
  } | ConvertTo-Json
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/rooms" `
      -Method Post -Body $room -ContentType "application/json" | ConvertTo-Json
  ```

---

### 9.4 Institutional Time & Constraint Settings

#### Fetch Institutional Preferences & Branding
* **PowerShell:**
  ```powershell
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/settings/preferences" -Method Get | ConvertTo-Json
  ```

#### Update Institutional Preferences & Branding
* **PowerShell:**
  ```powershell
  $pref = @{
      institute_name  = "GL Bajaj Group of Institutions"
      academic_year   = "2026-27"
      period_duration = 50
      admin_email     = "admin@glbajajgroup.org"
  } | ConvertTo-Json
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/settings/preferences" `
      -Method Put -Body $pref -ContentType "application/json" | ConvertTo-Json
  ```

#### Fetch Working Days
* **PowerShell:**
  ```powershell
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/settings" -Method Get | ConvertTo-Json
  ```

#### Fetch Active Constraints
* **PowerShell:**
  ```powershell
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/constraints" -Method Get | ConvertTo-Json
  ```


---

### 9.5 Timetable Generation & Querying

#### Trigger Automated Timetable Generation
* **CURL:**
  ```bash
  curl -X POST http://127.0.0.1:5000/api/timetable/generate ^
    -H "Content-Type: application/json" ^
    -d "{\"academic_year\": \"2026-27\", \"semester\": 3}"
  ```
* **PowerShell:**
  ```powershell
  $genPayload = @{
      academic_year = "2026-27"
      semester      = 3
  } | ConvertTo-Json

  $genResult = Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/timetable/generate" `
      -Method Post -Body $genPayload -ContentType "application/json"
  $genResult | ConvertTo-Json -Depth 3
  ```

#### Retrieve Complete Timetable Entries
* **PowerShell:**
  ```powershell
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/timetable" -Method Get | ConvertTo-Json -Depth 3
  ```

#### Retrieve Timetable by Class ID
* **PowerShell:**
  ```powershell
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/timetable/class/1" -Method Get | ConvertTo-Json -Depth 3
  ```

#### Retrieve Timetable by Teacher ID
* **PowerShell:**
  ```powershell
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/timetable/teacher/1" -Method Get | ConvertTo-Json -Depth 3
  ```

#### Clear Entire Timetable
* **PowerShell:**
  ```powershell
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/timetable" -Method Delete | ConvertTo-Json
  ```

---

### 9.6 Conflict Analysis & Validation

#### Run Live Conflict Audit
* **PowerShell:**
  ```powershell
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/conflicts" -Method Get | ConvertTo-Json -Depth 3
  ```
*Expected Clean Result:*
```json
{
  "success": true,
  "data": {
    "total_conflicts": 0,
    "teacher_conflicts": [],
    "room_conflicts": [],
    "class_conflicts": [],
    "break_period_conflicts": [],
    "lab_conflicts": []
  },
  "message": "Zero conflicts detected across all scheduled entities."
}
```

---

### 9.7 Faculty Absence Reporting & Proxy Allocation

#### Report Faculty Absence and Auto-Assign Proxies
* **PowerShell:**
  ```powershell
  $absence = @{
      teacher_id = 1
      date       = (Get-Date).ToString("yyyy-MM-dd")
      reason     = "University Evaluation Duty"
  } | ConvertTo-Json

  $subResult = Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/substitutions/absence" `
      -Method Post -Body $absence -ContentType "application/json"
  $subResult | ConvertTo-Json -Depth 3
  ```

#### List Active Proxy Substitutions
* **PowerShell:**
  ```powershell
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/substitutions/proxies" -Method Get | ConvertTo-Json -Depth 3
  ```

#### Fetch Real-Time Notifications
* **PowerShell:**
  ```powershell
  Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/notifications" -Method Get | ConvertTo-Json -Depth 3
  ```

---

## 10. Automated Verification & Smoke Test Script

You can run an automated end-to-end verification script from PowerShell to confirm your entire environment is functioning properly:

```powershell
# Run the verification script directly in PowerShell
& "c:\Users\harsh\OneDrive\Desktop\acadule 2\.venv\Scripts\python.exe" -c "
import sys
sys.path.insert(0, 'backend')
from app import create_app
from database import db
from models import Department, ClassModel, Teacher, Room, Subject, TimetableEntry, User
from scheduler import run_scheduler
from services.conflict_detector import ConflictDetector

app = create_app()
with app.app_context():
    print('=== ACADULE SYSTEM VERIFICATION ===')
    print(f'Database Connection: {app.config[\"SQLALCHEMY_DATABASE_URI\"]}')
    print(f'Departments Count:   {Department.query.count()}')
    print(f'Classes Count:       {ClassModel.query.count()}')
    print(f'Faculty Count:       {Teacher.query.count()}')
    print(f'Rooms & Labs Count:  {Room.query.count()}')
    print(f'Subjects Count:      {Subject.query.count()}')
    print(f'Registered Users:    {User.query.count()}')
    
    print('\n[1/2] Running Timetable Scheduler...')
    success, errors, entries = run_scheduler()
    print(f'      Generation Status: {success}')
    print(f'      Scheduled Slots:   {len(entries)}')
    assert success, f'Scheduler failed: {errors}'
    
    print('\n[2/2] Running Conflict Detection...')
    report = ConflictDetector.detect_all_conflicts()
    print(f'      Total Conflicts Detected: {report[\"total_conflicts\"]}')
    assert report['total_conflicts'] == 0, 'Found unexpected conflicts!'
    
    print('\n>>> ALL SYSTEM SMOKE TESTS PASSED (100% CONFLICT-FREE) <<<')
"
```

---

## 11. Troubleshooting & Common Issues

### 11.1 Port 5000 is Already in Use
If another process is using port 5000, find and terminate it:

* **PowerShell:**
  ```powershell
  # Find process listening on port 5000
  Get-NetTCPConnection -LocalPort 5000 -ErrorAction SilentlyContinue | Select-Object OwningProcess

  # Kill the process by PID (e.g. PID 1234)
  Stop-Process -Id 1234 -Force
  ```
* **Command Prompt:**
  ```cmd
  netstat -ano | findstr :5000
  taskkill /PID <PID_NUMBER> /F
  ```

### 11.2 PowerShell Execution Policy Restriction
If activating the virtual environment throws `cannot be loaded because running scripts is disabled`:
```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force
```

### 11.3 SQLite Database Locked (`sqlite3.OperationalError: database is locked`)
Occurs if multiple processes are writing concurrently or an SQLite browser holds an open write lock:
1. Close DB Browser for SQLite or external database inspection tools.
2. Terminate background Python processes:
   ```powershell
   Get-Process python -ErrorAction SilentlyContinue | Stop-Process -Force
   ```
3. Re-run `python backend\manage_db.py check`.

### 11.4 Missing Dependencies
If an `ImportError` or `ModuleNotFoundError` occurs:
```powershell
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
```

---

## 12. Final Year Project Synopsis & Presentation Mapping

This section maps **ACADULE** directly to the **GL Bajaj Group of Institutions, Mathura** Final Year Project Submission Guidelines.

### Synopsis Section Mapping:

| Guideline Section | ACADULE Project Implementation |
| :--- | :--- |
| **a. Title Page** | **Title:** ACADULE — AUTOMATED ACADEMIC TIMETABLE SCHEDULER USING CONSTRAINT SATISFACTION PROGRAMMING AND DETERMINISTIC HEURISTICS<br>**Department:** Computer Science and Engineering<br>**Academic Year:** 2025–2026 |
| **b. Introduction** | Higher education institutions face tremendous difficulty preparing conflict-free timetables every semester. Manual scheduling across faculty, shared laboratory infrastructure, and overlapping student sections requires days of effort and is prone to human error. ACADULE automates this domain using deterministic CSP algorithms. |
| **c. Problem Statement** | Timetable scheduling is an NP-hard combinatorial problem. Existing university methods rely on manual trial-and-error or non-deterministic genetic algorithms that frequently produce unsolvable deadlocks, teacher double-bookings, lab room misallocations, or unaddressed faculty absences. |
| **d. Objectives** | 1. Implement deterministic CSP backtracking with forward checking for 100% conflict-free academic scheduling.<br>2. Automate practical laboratory allocation with strict consecutive period blocks.<br>3. Provide dynamic substitute teacher allocation with institutional daily limits ($\le 2$ proxy lectures/class/day).<br>4. Implement dual role-based dashboards (Admin & Student) with CSV/PDF export. |
| **e. Scope** | **Included:** Department management, class/section tracking, teacher availability grids, room/lab capacity rules, lunch break protection, CSP generator, conflict auditor, proxy allocator.<br>**Excluded / Limitations:** Cross-campus travel time, automated biometric attendance integration (reserved for Phase II). |
| **f. Literature Review** | Compares Genetic Algorithms (Goldberg et al., non-deterministic, can violate hard constraints), Simulated Annealing (Kirkpatrick et al., slow convergence), vs. **ACADULE's Deterministic CSP with MRV heuristics** (guaranteed hard constraint satisfaction without stochastic randomness). |
| **g. Proposed Methodology** | **Architecture:** 3-Tier Web Architecture (Frontend SPA, Flask RESTful Controller, SQLite/PostgreSQL Engine).<br>**Modules:** Auth Module, Master Data Module, CSP Engine, Validator, Absence/Proxy Engine, Real-time Conflict Detector. |
| **h. Expected Outcome** | Generation of conflict-free timetable grids within seconds; automated mitigation of daily faculty absences; reduction of administrative scheduling overhead by >95%. |
| **i. Tools & Tech Stack** | **Frontend:** HTML5, CSS3, Vanilla JavaScript (ES6+), Bootstrap 5.3, Font Awesome 6.<br>**Backend:** Python 3.12+, Flask 3.1, Flask-SQLAlchemy 3.1, Flask-CORS.<br>**Database:** SQLite 3 (Development), PostgreSQL / Supabase (Cloud Production). |
| **j. References (IEEE)** | 1. E. Burke, et al., "Automated Timetabling: The State of the Art," *The Computer Journal*, 2004.<br>2. S. Russell and P. Norvig, *Artificial Intelligence: A Modern Approach*, 4th ed., Pearson, 2020 (Constraint Satisfaction Problems).<br>3. M. W. Carter and G. Laporte, "Recent developments in practical course timetabling," *INFOR*, 1998. |

---

### Evaluation Criteria Checklist (For Project Defense & Viva):
* [x] **Clarity of Problem Statement (15%):** Well-defined NP-hard University Timetable Scheduling Problem (UTP).
* [x] **Relevance & Novelty (20%):** Practical campus relevance for GL Bajaj / AKTU; novel integration of dynamic proxy caps.
* [x] **Methodology & Design (25%):** Formal CSP formulation, MRV heuristics, and complete ER / flowchart modeling.
* [x] **Feasibility & Tools Used (15%):** High-speed execution (<20ms in benchmark test) using standard open-source web technologies.
* [x] **Presentation & Formatting (10%):** Strict alignment with Times New Roman / A4 / 1.5 line spacing / IEEE reference standards.
* [x] **References & Review (15%):** Academic grounding in classical and modern operational research literature.
