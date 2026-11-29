/**
 * ACADULE - API Service Layer
 * Makes real fetch() calls to the Flask backend at http://localhost:5000/api.
 *
 * The backend uses snake_case field names (e.g. department_name, academic_year).
 * app.js was originally written against a localStorage schema with different names.
 * This file contains normalizers that translate backend responses → frontend shape,
 * and denormalizers that translate form data → backend payload, so app.js needs
 * zero changes.
 */

const API_BASE_URL = (window.location.port === "5000" || window.location.port === "80" || window.location.port === "443" || (!window.location.port && window.location.protocol.startsWith("http")))
  ? `${window.location.origin}/api`
  : "http://127.0.0.1:5000/api";

// ─── In-Memory Request Cache (High-Performance Fast Tab Navigation) ────────────
const _apiCache = new Map();
const CACHE_TTL_MS = 25000; // 25 seconds TTL for instant tab switching

function _invalidateCache(pattern = null) {
  if (!pattern) {
    _apiCache.clear();
    return;
  }
  for (const key of _apiCache.keys()) {
    if (key.includes(pattern)) {
      _apiCache.delete(key);
    }
  }
}

// ─── Core HTTP helper ────────────────────────────────────────────────────────

async function _request(method, path, body = null) {
  const isFile = window.location.protocol === "file:";
  const headers = { "Content-Type": "application/json" };
  const token = localStorage.getItem("acadule_token");
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  try {
    const rawUser = sessionStorage.getItem("acadule_user");
    if (rawUser) {
      const u = JSON.parse(rawUser);
      if (u && u.email) headers["X-User-Email"] = u.email;
    }
  } catch (e) {}
  const opts = {
    method,
    headers,
  };
  if (!isFile) {
    opts.credentials = "include";   // send/receive session cookies cross-origin
  }
  if (body !== null) opts.body = JSON.stringify(body);

  try {
    const res = await fetch(`${API_BASE_URL}${path}`, opts);
    const json = await res.json();
    if (!res.ok || !json.success) {
      const msg = json.message || `HTTP ${res.status}`;
      console.error(`[API] ${method} ${path} failed:`, msg, json.errors || json);
      throw new Error(msg);
    }
    return json.data !== undefined ? json.data : json;
  } catch (err) {
    if (!(err instanceof TypeError)) throw err; // re-throw API errors
    // Network failure
    console.error(`[API] Network error on ${method} ${path}:`, err);
    throw new Error("Unable to connect to the server. Please check that the backend is running and try again.");
  }
}

async function _get(path, bypassCache = false) {
  if (!bypassCache && _apiCache.has(path)) {
    const entry = _apiCache.get(path);
    if (Date.now() - entry.time < CACHE_TTL_MS) {
      return JSON.parse(JSON.stringify(entry.data));
    }
    _apiCache.delete(path);
  }
  const data = await _request("GET", path);
  _apiCache.set(path, { time: Date.now(), data });
  return JSON.parse(JSON.stringify(data));
}

const _post   = async (path, body) => {
  _invalidateCache();
  return _request("POST", path, body);
};

const _put    = async (path, body) => {
  _invalidateCache();
  return _request("PUT", path, body);
};

const _delete = async (path) => {
  _invalidateCache();
  return _request("DELETE", path);
};


// ─── Response normalizers (backend → frontend shape) ────────────────────────

/** Department: adds `hod` and `description` shims app.js expects */
function _normDept(d) {
  return {
    id:          d.id,
    name:        d.name,
    code:        d.code,
    hod:         d.hod         || d.code || "",   // backend has no hod field
    description: d.description || "",             // backend has no description field
    created_at:  d.created_at,
  };
}

/** Class: maps backend field names → frontend field names */
function _normClass(c) {
  return {
    id:           c.id,
    department:   c.department_name || "",
    department_id:c.department_id,
    course:       c.name  || "",            // backend uses `name` for program/course
    year:         `Semester ${c.semester}`, // derive a readable label
    semester:     c.semester,
    section:      c.section,
    academicYear: c.academic_year,
    students:     c.student_count,
    name:         c.name,
    created_at:   c.created_at,
  };
}

/** Teacher: maps backend fields → frontend shape */
function _normTeacher(t) {
  return {
    id:               t.id,
    name:             t.name,
    email:            t.email,
    employee_id:      t.employee_id,
    department:       t.department_name || "",
    department_id:    t.department_id,
    designation:      t.designation      || "Faculty",   // not stored in backend
    maxPeriodsPerDay: t.maxPeriodsPerDay || 5,           // not stored in backend
    // Backend stores available_periods as { "Monday": [1,2,3], ... }
    // app.js expects `availability` with same shape
    availability:     t.available_periods || {},
    available_days:   t.available_days    || [],
    created_at:       t.created_at,
  };
}

/** Subject: maps backend fields → frontend shape */
function _normSubject(s) {
  return {
    id:             s.id,
    code:           s.code,
    name:           s.name,
    department:     s.department_name || "",
    department_id:  s.department_id,
    semester:       s.semester        || "",   // not stored at subject level in backend
    type:           s.subject_type    || "Theory",
    subject_type:   s.subject_type    || "Theory",
    teacher:        s.teacher         || "Unassigned", // not stored at subject level
    periodsPerWeek: s.periods_per_week,
    periods_per_week: s.periods_per_week,
    labRequired:    s.requires_lab,
    requires_lab:   s.requires_lab,
    duration:       s.preferred_duration,
    preferred_duration: s.preferred_duration,
    preferredRoom:  s.preferredRoom   || "",
    created_at:     s.created_at,
  };
}

/** Room: maps backend fields → frontend shape */
function _normRoom(r) {
  return {
    id:              r.id,
    number:          r.room_number,
    room_number:     r.room_number,
    name:            r.name,
    type:            r.room_type,
    room_type:       r.room_type,
    capacity:        r.capacity,
    department:      r.department_name || "",
    department_id:   r.department_id,
    isAvailable:     true,
    available_days:  r.available_days  || [],
    available_periods: r.available_periods || {},
    created_at:      r.created_at,
  };
}

/** Time settings: maps backend shape → what app.js openTeacherModal expects */
function _normSettings(s) {
  // Backend: { working_days: [{id,day,is_active}], periods: [{id,period_number,name,start_time,end_time,is_break}] }
  // app.js expects: { workingDays: ["Monday",...], periods: [{id,name,startTime,endTime,isBreak}] }
  const workingDays = (s.working_days || [])
    .filter(d => d.is_active)
    .map(d => d.day);

  const periods = (s.periods || []).map(p => ({
    id:        p.period_number, // app.js uses period_number as id for availability checks
    _dbId:     p.id,
    name:      p.name,
    startTime: p.start_time,
    endTime:   p.end_time,
    isBreak:   p.is_break,
  }));

  return { workingDays, periods, working_days: s.working_days, breaks: s.breaks };
}

/** Timetable entry → frontend shape */
function _normEntry(e) {
  return {
    id:          e.id,
    day:         e.day,
    period:      e.period_number || e.period_id,
    periodId:    e.period_number || e.period_id,
    period_id:   e.period_id,
    classId:     e.class_id,
    class_id:    e.class_id,
    className:   e.class_name,
    subjectCode: e.subject_code,
    subjectName: e.subject_name,
    teacherName: e.teacher_name,
    roomNumber:  e.room_number,
    roomName:    e.room_number || e.room_name,
    startTime:   e.start_time,
    endTime:     e.end_time,
    sessionType: e.session_type,
  };
}

/** Conflict entry → frontend shape */
function _normConflict(c) {
  return {
    type:        c.type,
    title:       c.type,
    description: c.message,
    severity:    c.severity,
    day:         c.day  || "",
    periodId:    c.period_id || "",
  };
}

// ─── Lookup helpers (find dept/teacher id by name) ──────────────────────────

let _deptCache = null;
async function _getDeptByName(name) {
  if (!_deptCache) _deptCache = await _get("/departments");
  return (_deptCache || []).find(d => d.name === name);
}

// ─── Public API object (same interface app.js calls) ────────────────────────

const Api = {

  // ── Departments ─────────────────────────────────────────────────────────────

  getDepartments: async () => {
    _deptCache = null; // bust cache
    const list = await _get("/departments");
    _deptCache = list;
    return list.map(_normDept);
  },

  saveDepartment: async (dept) => {
    _deptCache = null;
    // dept may have a numeric id (from backend) or string id (from form like "DEP01")
    if (dept.id && typeof dept.id === "number") {
      return _put(`/departments/${dept.id}`, { name: dept.name, code: dept.code || _autoCode(dept.name) });
    }
    // Create — treat string ids as the `code` field
    return _post("/departments", {
      name: dept.name,
      code: dept.code || dept.id || _autoCode(dept.name),
    });
  },

  deleteDepartment: (id) => {
    _deptCache = null;
    return _delete(`/departments/${id}`);
  },

  // ── Classes ──────────────────────────────────────────────────────────────────

  getClasses: async () => {
    const list = await _get("/classes");
    return list.map(_normClass);
  },

  saveClass: async (cls) => {
    // Resolve department_id from name if needed
    let dept_id = cls.department_id;
    if (!dept_id && cls.department) {
      const found = await _getDeptByName(cls.department);
      dept_id = found ? found.id : null;
    }

    if (cls.id && typeof cls.id === "number") {
      return _put(`/classes/${cls.id}`, {
        name:          cls.name || cls.course,
        semester:      parseInt(cls.semester, 10),
        section:       cls.section,
        academic_year: cls.academicYear || cls.academic_year,
        student_count: cls.students     || cls.student_count || 60,
      });
    }
    return _post("/classes", {
      department_id: dept_id,
      name:          cls.name || cls.course,
      semester:      parseInt(cls.semester, 10),
      section:       cls.section,
      academic_year: cls.academicYear || cls.academic_year || "2026-27",
      student_count: cls.students     || cls.student_count || 60,
    });
  },

  deleteClass: (id) => _delete(`/classes/${id}`),

  // ── Teachers ─────────────────────────────────────────────────────────────────

  getTeachers: async () => {
    const list = await _get("/teachers");
    return list.map(_normTeacher);
  },

  saveTeacher: async (teacher) => {
    let dept_id = teacher.department_id;
    if (!dept_id && teacher.department) {
      const found = await _getDeptByName(teacher.department);
      dept_id = found ? found.id : null;
    }

    // Normalize availability: app.js stores availability, backend stores available_periods
    const available_periods = teacher.availability || teacher.available_periods || {};
    const available_days    = Object.keys(available_periods).filter(d => (available_periods[d] || []).length > 0);

    if (teacher.id && typeof teacher.id === "number") {
      return _put(`/teachers/${teacher.id}`, {
        name:              teacher.name,
        email:             teacher.email,
        available_days,
        available_periods,
      });
    }
    return _post("/teachers", {
      name:              teacher.name,
      employee_id:       teacher.employee_id || teacher.id || `EMP${Date.now()}`,
      email:             teacher.email,
      department_id:     dept_id,
      available_days,
      available_periods,
    });
  },

  deleteTeacher: (id) => _delete(`/teachers/${id}`),

  // ── Subjects ─────────────────────────────────────────────────────────────────

  getSubjects: async () => {
    const list = await _get("/subjects");
    return list.map(_normSubject);
  },

  saveSubject: async (subject) => {
    let dept_id = subject.department_id;
    if (!dept_id && subject.department) {
      const found = await _getDeptByName(subject.department);
      dept_id = found ? found.id : null;
    }

    const subject_type       = subject.type        || subject.subject_type       || "Theory";
    const periods_per_week   = subject.periodsPerWeek || subject.periods_per_week || 4;
    const requires_lab       = subject.labRequired  || subject.requires_lab      || false;
    const preferred_duration = subject.duration     || subject.preferred_duration || 1;

    if (subject.id && typeof subject.id === "number") {
      return _put(`/subjects/${subject.id}`, {
        name: subject.name,
        subject_type,
        periods_per_week:   parseInt(periods_per_week, 10),
        requires_lab:       Boolean(requires_lab),
        preferred_duration: parseInt(preferred_duration, 10),
      });
    }
    return _post("/subjects", {
      name:               subject.name,
      code:               subject.code,
      department_id:      dept_id,
      subject_type,
      periods_per_week:   parseInt(periods_per_week, 10),
      requires_lab:       Boolean(requires_lab),
      preferred_duration: parseInt(preferred_duration, 10),
    });
  },

  deleteSubject: (id) => _delete(`/subjects/${id}`),

  // ── Rooms ────────────────────────────────────────────────────────────────────

  getRooms: async () => {
    const list = await _get("/rooms");
    return list.map(_normRoom);
  },

  saveRoom: async (room) => {
    let dept_id = room.department_id;
    if (!dept_id && room.department) {
      const found = await _getDeptByName(room.department);
      dept_id = found ? found.id : null;
    }

    if (room.id && typeof room.id === "number") {
      return _put(`/rooms/${room.id}`, {
        name:              room.name,
        capacity:          parseInt(room.capacity, 10),
        room_type:         room.type || room.room_type || "Classroom",
        available_periods: room.available_periods || {},
      });
    }
    return _post("/rooms", {
      name:          room.name,
      room_number:   room.number || room.room_number,
      room_type:     room.type   || room.room_type   || "Classroom",
      capacity:      parseInt(room.capacity, 10),
      department_id: dept_id || null,
    });
  },

  deleteRoom: (id) => _delete(`/rooms/${id}`),

  // ── Time Settings ─────────────────────────────────────────────────────────────

  getTimeSettings: async () => {
    const raw = await _get("/settings");
    return _normSettings(raw);
  },

  saveTimeSettings: (settings) => _put("/settings", settings),

  // ── Institutional Preferences ──────────────────────────────────────────────────

  getPreferences: () => _get("/settings/preferences"),

  updatePreferences: (data) => _put("/settings/preferences", data),

  getSettings: () => _get("/settings"),

  updateSettings: (data) => _put("/settings", data),

  invalidateCache: () => _invalidateCache(),


  // ── Constraints ───────────────────────────────────────────────────────────────

  getConstraints: () => _get("/constraints"),

  saveConstraint:  (id, payload) => _put(`/constraints/${id}`, payload),

  addConstraint:   (payload)     => _post("/constraints", payload),

  // ── Teacher-Subject-Class Assignments ─────────────────────────────────────────

  getAssignments:  ()       => _get("/assignments"),

  saveAssignment:  (payload) => _post("/assignments", payload),

  deleteAssignment:(id)      => _delete(`/assignments/${id}`),

  // ── Timetable ─────────────────────────────────────────────────────────────────

  getTimetable: async (filters = {}) => {
    const qs = new URLSearchParams(filters).toString();
    const list = await _get(`/timetable${qs ? "?" + qs : ""}`);
    return list.map(_normEntry);
  },

  getClassTimetable: async (classId) => {
    const list = await _get(`/timetable/class/${classId}`);
    return list.map(_normEntry);
  },

  getTeacherTimetable: async (teacherId) => {
    const list = await _get(`/timetable/teacher/${teacherId}`);
    return list.map(_normEntry);
  },

  getRoomTimetable: async (roomId) => {
    const list = await _get(`/timetable/room/${roomId}`);
    return list.map(_normEntry);
  },

  generateTimetable: (payload = {}) => _post("/timetable/generate", payload),

  clearTimetable: () => _delete("/timetable"),

  // ── Conflicts ─────────────────────────────────────────────────────────────────

  getConflicts: async () => {
    const report = await _get("/conflicts");
    // Backend returns { has_conflicts, total_conflicts, conflicts: [...] }
    // app.js expects an array
    const raw = Array.isArray(report) ? report
              : Array.isArray(report?.conflicts) ? report.conflicts
              : [];
    return raw.map(_normConflict);
  },

  checkConflicts: () => _post("/conflicts/check", {}),

  // ── Dashboard ─────────────────────────────────────────────────────────────────

  getDashboard: () => _get("/dashboard"),

  // ── Auth ──────────────────────────────────────────────────────────────────────

  /** Fetch a fresh CAPTCHA token from the server. */
  getCaptcha: () => _get("/auth/captcha"),

  /**
   * Login with credentials + CAPTCHA.
   * @param {string} email
   * @param {string} password
   * @param {string} captchaId     - opaque id returned by getCaptcha
   * @param {string} captchaAnswer - user-typed answer (case-insensitive)
   * @param {string} accountType   - 'student' | 'faculty'
   */
  login: (email, password, captchaId, captchaAnswer, accountType = "faculty") =>
    _post("/auth/login", {
      email,
      password,
      captcha_id:     captchaId,
      captcha_answer: captchaAnswer,
      account_type:   accountType,
    }),

  /**
   * Register a new Student or Faculty account.
   * @param {object} payload - { full_name, email, password, confirm_password, account_type, roll_number, employee_id }
   */
  register: (payload) => _post("/auth/register", payload),

  /**
   * Request password reset token.
   * @param {string} email
   */
  forgotPassword: (email) => _post("/auth/forgot-password", { email }),

  /**
   * Reset password with valid token.
   * @param {string} token
   * @param {string} password
   * @param {string} confirmPassword
   */
  resetPassword: (token, password, confirmPassword) =>
    _post("/auth/reset-password", {
      token,
      password,
      confirm_password: confirmPassword,
    }),

  logout: () => _post("/auth/logout", {}),

  getMe: () => _get("/auth/me"),

  getProfile: () => _get("/auth/me"),

  updateProfile: (data) => _put("/auth/profile", data),

  changePassword: (data) => _post("/auth/change-password", data),

  // ── Substitutions & Absences ─────────────────────────────────────────────────
  substitutions: {
    getAbsences: (date, day) => {
      let q = [];
      if (date) q.push(`date=${encodeURIComponent(date)}`);
      if (day) q.push(`day=${encodeURIComponent(day)}`);
      return _get(`/substitutions/absences${q.length ? '?' + q.join('&') : ''}`);
    },
    recordAbsences: (teacherIds, date, day, reason = "On Leave") =>
      _post("/substitutions/absences", { teacher_ids: teacherIds, date, day, reason }),
    removeAbsence: (absenceId) => _delete(`/substitutions/absences/${absenceId}`),
    autoAssign: (date, day, teacherIds = null, reason = "Leave") =>
      _post("/substitutions/auto-assign", { date, day, teacher_ids: teacherIds, reason }),
    getSubstitutions: (date, day, classId) => {
      let q = [];
      if (date) q.push(`date=${encodeURIComponent(date)}`);
      if (day) q.push(`day=${encodeURIComponent(day)}`);
      if (classId) q.push(`class_id=${encodeURIComponent(classId)}`);
      return _get(`/substitutions${q.length ? '?' + q.join('&') : ''}`);
    },
    getNotifications: (classId, role, userId, date) => {
      let q = [];
      if (classId) q.push(`class_id=${encodeURIComponent(classId)}`);
      if (role) q.push(`role=${encodeURIComponent(role)}`);
      if (userId) q.push(`user_id=${encodeURIComponent(userId)}`);
      if (date) q.push(`date=${encodeURIComponent(date)}`);
      return _get(`/substitutions/notifications${q.length ? '?' + q.join('&') : ''}`);
    },
    markNotificationRead: (notifId) => _post(`/substitutions/notifications/${notifId}/read`, {}),
  },

  notifications: {
    get: (classId, role, userId, date) => {
      let q = [];
      if (classId) q.push(`class_id=${encodeURIComponent(classId)}`);
      if (role) q.push(`role=${encodeURIComponent(role)}`);
      if (userId) q.push(`user_id=${encodeURIComponent(userId)}`);
      if (date) q.push(`date=${encodeURIComponent(date)}`);
      return _get(`/notifications${q.length ? '?' + q.join('&') : ''}`);
    },
    markRead: (notifId) => _post(`/substitutions/notifications/${notifId}/read`, {}),
  },

  // ── Health ────────────────────────────────────────────────────────────────────

  health: () => _get("/health"),
};

// ─── Internal helpers ────────────────────────────────────────────────────────

/** Auto-generate a short code from a department name */
function _autoCode(name) {
  if (!name) return "UNK";
  return name.split(/\s+/).map(w => w[0] || "").join("").substring(0, 4).toUpperCase();
}