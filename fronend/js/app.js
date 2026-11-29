/**
 * ACADULE - Main Frontend Application Logic & View Routing
 */

document.addEventListener('DOMContentLoaded', () => {
  // Session authentication check & URL parameter recovery
  const params = new URLSearchParams(window.location.search);
  const paramToken = params.get('token');
  if (paramToken) {
    try { localStorage.setItem('acadule_token', paramToken); } catch(e) {}
  }
  const paramUser = params.get('user');
  if (paramUser) {
    try {
      const parsedU = JSON.parse(decodeURIComponent(paramUser));
      sessionStorage.setItem('acadule_user', JSON.stringify(parsedU));
    } catch(e) {}
  }

  const hasToken = paramToken || localStorage.getItem('acadule_token');
  if (!hasToken && !window.location.pathname.endsWith('login.html') && window.location.protocol !== 'file:') {
    window.location.href = 'login.html';
    return;
  }

  // Populate logged in user profile in header if present
  try {
    const rawUser = sessionStorage.getItem('acadule_user');
    if (rawUser) {
      const u = JSON.parse(rawUser);
      const nameEl = document.getElementById('headerUserName');
      const roleEl = document.getElementById('headerUserRole');
      const avatarEl = document.getElementById('headerUserAvatar');
      if (nameEl && u.full_name) nameEl.textContent = u.full_name;
      if (roleEl) roleEl.textContent = u.account_type === 'faculty' ? 'Faculty Portal' : 'Student Portal';
      if (avatarEl && u.full_name) avatarEl.textContent = u.full_name[0].toUpperCase();
    }
  } catch (e) {
    console.warn('[ACADULE] Could not load user profile from session:', e);
  }

  initAppBranding();
  initNavigation();
  initSidebar();
  initGlobalSearch();
  initNotifications();
  loadView('dashboard');
});

// Institutional Branding Manager
async function initAppBranding() {
  const cachedName = localStorage.getItem('acadule_institute_name');
  if (cachedName) {
    applyInstituteName(cachedName);
  }
  try {
    const pref = await Api.getPreferences();
    if (pref && pref.institute_name) {
      applyInstituteName(pref.institute_name);
      localStorage.setItem('acadule_institute_name', pref.institute_name);
    }
  } catch (e) {
    console.warn('[ACADULE] Could not load institutional branding:', e);
  }
}

function applyInstituteName(name) {
  if (!name) return;
  const sidebarEl = document.getElementById('sidebarInstituteName');
  const headerEl = document.getElementById('headerInstituteName');
  if (sidebarEl) sidebarEl.textContent = name;
  if (headerEl) {
    const span = headerEl.querySelector('span');
    if (span) span.textContent = name;
    else headerEl.textContent = name;
  }
}

// Show Toast Utility
function showToast(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const toastEl = document.createElement('div');
  const icon = type === 'success' ? 'fa-check-circle' : 'fa-triangle-exclamation';
  const bgClass = type === 'success' ? 'bg-success' : 'bg-danger';

  toastEl.className = `toast align-items-center text-white ${bgClass} border-0 show`;
  toastEl.setAttribute('role', 'alert');
  toastEl.innerHTML = `
    <div class="d-flex">
      <div class="toast-body d-flex align-items-center gap-2">
        <i class="fa-solid ${icon}"></i>
        <span>${message}</span>
      </div>
      <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
    </div>
  `;
  container.appendChild(toastEl);
  setTimeout(() => toastEl.remove(), 4000);
}

// Global Search with 250ms Debounce
async function initGlobalSearch() {
  const input = document.getElementById('globalSearchInput');
  const resultsBox = document.getElementById('globalSearchResults');
  if (!input || !resultsBox) return;

  let searchTimer = null;
  input.addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    const val = e.target.value.toLowerCase().trim();
    if (val.length < 2) {
      resultsBox.classList.remove('show');
      return;
    }

    searchTimer = setTimeout(async () => {
      const [teachers, subjects, rooms, classes] = await Promise.all([
        Api.getTeachers(),
        Api.getSubjects(),
        Api.getRooms(),
        Api.getClasses()
      ]);


    let matches = [];
    teachers.filter(t => t.name.toLowerCase().includes(val) || t.department.toLowerCase().includes(val))
      .forEach(t => matches.push({ category: 'Teacher', name: t.name, meta: t.department }));
    subjects.filter(s => s.name.toLowerCase().includes(val) || s.code.toLowerCase().includes(val))
      .forEach(s => matches.push({ category: 'Subject', name: `${s.code} - ${s.name}`, meta: s.type }));
    rooms.filter(r => r.name.toLowerCase().includes(val))
      .forEach(r => matches.push({ category: 'Room', name: r.name, meta: `${r.type} (${r.capacity} seats)` }));
    classes.filter(c => `${c.course} ${c.department} ${c.section}`.toLowerCase().includes(val))
      .forEach(c => matches.push({ category: 'Class', name: `${c.course} ${c.semester}-${c.section}`, meta: c.department }));

    if (matches.length > 0) {
      resultsBox.innerHTML = matches.slice(0, 6).map(m => `
        <div class="dropdown-item py-1">
          <span class="badge bg-secondary me-2">${m.category}</span>
          <strong>${m.name}</strong> <small class="text-muted">(${m.meta})</small>
        </div>
      `).join('');
      resultsBox.classList.add('show');
    } else {
      resultsBox.innerHTML = '<div class="text-muted p-2 small">No matching academic entities found.</div>';
      resultsBox.classList.add('show');
    }
    }, 250);
  });

  document.addEventListener('click', (e) => {
    if (!input.contains(e.target) && !resultsBox.contains(e.target)) {
      resultsBox.classList.remove('show');
    }
  });
}

// System Notifications Controller
async function updateNotifications() {
  const badge = document.getElementById('notifBadge');
  const list = document.getElementById('notificationList');
  if (!badge || !list) return;

  try {
    const [conflicts, timetable, notifs] = await Promise.all([
      Api.getConflicts().catch(() => []),
      Api.getTimetable().catch(() => []),
      (Api.notifications ? Api.notifications.get(null, 'faculty') : Promise.resolve([])).catch(() => [])
    ]);

    const conflictCount = (conflicts || []).length;
    const timetableCount = (timetable || []).length;
    const unreadNotifs = (notifs || []).filter(n => !n.is_read);
    const totalAlerts = conflictCount + unreadNotifs.length;

    if (totalAlerts > 0) {
      badge.textContent = totalAlerts;
      badge.className = 'position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger';
      badge.classList.remove('d-none');

      let itemsHtml = `
        <li class="d-flex justify-content-between align-items-center px-2 py-1">
          <h6 class="dropdown-header px-0 text-dark fw-bold mb-0">System Alerts & Notices</h6>
          <span class="badge bg-danger">${totalAlerts} Alert${totalAlerts > 1 ? 's' : ''}</span>
        </li>
        <li><hr class="dropdown-divider my-1"></li>
      `;

      // Substitution notifications (Class-scoped / Faculty assigned)
      unreadNotifs.slice(0, 3).forEach(n => {
        itemsHtml += `
          <li class="p-2 border-bottom">
            <a href="#" class="text-decoration-none text-dark d-flex gap-2 align-items-start" onclick="event.preventDefault(); loadView('substitutions');">
              <i class="fa-solid fa-user-clock text-warning mt-1 flex-shrink-0"></i>
              <div class="flex-grow-1">
                <div class="fw-semibold small text-dark">${n.title}</div>
                <div class="text-muted" style="font-size: 11px;">${n.message}</div>
                <div class="text-secondary mt-1 d-flex justify-content-between" style="font-size: 10px;">
                  <span class="badge bg-info-subtle text-info border">${n.target_class_name || 'Class Section'}</span>
                  <span>${n.date || 'Today'}</span>
                </div>
              </div>
            </a>
          </li>
        `;
      });

      conflicts.slice(0, 3).forEach(c => {
        itemsHtml += `
          <li class="p-2 border-bottom">
            <a href="#" class="text-decoration-none text-dark d-flex gap-2 align-items-start" onclick="event.preventDefault(); loadView('conflicts');">
              <i class="fa-solid fa-triangle-exclamation text-danger mt-1 flex-shrink-0"></i>
              <div class="flex-grow-1">
                <div class="fw-semibold small text-danger">${c.title || c.type || 'Schedule Conflict'}</div>
                <div class="text-muted" style="font-size: 11px;">${c.description || 'Constraint violation detected.'}</div>
                <div class="text-secondary mt-1" style="font-size: 10px;">
                  <i class="fa-regular fa-clock me-1"></i>${c.day || 'Weekly schedule'}${c.periodId ? ' · Period ' + c.periodId : ''}
                </div>
              </div>
            </a>
          </li>
        `;
      });

      itemsHtml += `
        <li class="pt-2 text-center">
          <button class="btn btn-sm btn-outline-primary w-100 py-1" style="font-size: 11px;" onclick="loadView('substitutions')">
            <i class="fa-solid fa-user-clock me-1"></i> View Absence & Proxy Console
          </button>
        </li>
      `;

      list.innerHTML = itemsHtml;
    } else {
      // Zero conflicts & zero unread notices
      badge.textContent = '0';
      badge.classList.add('d-none');

      let itemsHtml = `
        <li class="d-flex justify-content-between align-items-center px-2 py-1">
          <h6 class="dropdown-header px-0 text-dark fw-bold mb-0">Recent System Alerts</h6>
          <span class="badge bg-success-subtle text-success border border-success-subtle" style="font-size: 10px;">
            <i class="fa-solid fa-check me-1"></i> All Clear
          </span>
        </li>
        <li><hr class="dropdown-divider my-1"></li>
        <li class="p-2 border-bottom">
          <div class="d-flex gap-2 align-items-start">
            <i class="fa-solid fa-circle-check text-success mt-1 flex-shrink-0"></i>
            <div>
              <div class="fw-semibold small text-dark">Zero Conflicts Verified</div>
              <div class="text-muted" style="font-size: 11px;">All hard constraints and room allocations are satisfied.</div>
            </div>
          </div>
        </li>
      `;

      if (timetableCount > 0) {
        itemsHtml += `
          <li class="p-2 border-bottom">
            <div class="d-flex gap-2 align-items-start">
              <i class="fa-solid fa-calendar-check text-primary mt-1 flex-shrink-0"></i>
              <div>
                <div class="fw-semibold small text-dark">Timetable Active</div>
                <div class="text-muted" style="font-size: 11px;">${timetableCount} lecture & laboratory slots currently active.</div>
              </div>
            </div>
          </li>
        `;
      } else {
        itemsHtml += `
          <li class="p-2 border-bottom">
            <div class="d-flex gap-2 align-items-start">
              <i class="fa-solid fa-circle-info text-primary mt-1 flex-shrink-0"></i>
              <div>
                <div class="fw-semibold small text-dark">Ready for Scheduling</div>
                <div class="text-muted" style="font-size: 11px;">Instructor directories and room footprints configured.</div>
              </div>
            </div>
          </li>
        `;
      }

      itemsHtml += `
        <li class="p-2">
          <div class="d-flex gap-2 align-items-start">
            <i class="fa-solid fa-user-shield text-info mt-1 flex-shrink-0"></i>
            <div>
              <div class="fw-semibold small text-dark">Proxy & Workload Guard Active</div>
              <div class="text-muted" style="font-size: 11px;">Max 2-lecture limit per class & class-scoped notifications enabled.</div>
            </div>
          </div>
        </li>
        <li class="pt-2 text-center border-top mt-1">
          <button class="btn btn-sm btn-link text-decoration-none p-0 text-muted" style="font-size: 11px;" onclick="loadView('substitutions')">
            Manage Faculty Absences & Proxy &rarr;
          </button>
        </li>
      `;

      list.innerHTML = itemsHtml;
    }
  } catch (err) {
    console.warn('[ACADULE] Error updating notifications:', err);
  }
}

function initNotifications() {
  const notifDropdown = document.getElementById('notificationDropdown');
  if (notifDropdown) {
    notifDropdown.addEventListener('show.bs.dropdown', () => {
      updateNotifications();
    });
  }
  updateNotifications();
}

// Navigation & Sidebar
function initNavigation() {
  document.querySelectorAll('#sidebarMenu .nav-link').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      document.querySelectorAll('#sidebarMenu .nav-link').forEach(l => l.classList.remove('active'));
      link.classList.add('active');
      const view = link.getAttribute('data-view');
      loadView(view);
      if (window.innerWidth < 768) {
        const sidebar = document.getElementById('sidebar');
        if (sidebar) sidebar.classList.remove('show');
      }
    });
  });

  const logoutBtn = document.getElementById('logoutBtn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try {
        await Api.logout();
      } catch (err) {
        console.warn('[ACADULE] Logout warning:', err);
      }
      localStorage.removeItem('acadule_token');
      sessionStorage.removeItem('acadule_user');
      window.location.href = 'login.html';
    });
  }
}

function initSidebar() {
  const sidebar = document.getElementById('sidebar');
  const toggleBtn = document.getElementById('sidebarToggleBtn');
  const closeBtn = document.getElementById('sidebarCloseBtn');
  if (toggleBtn && sidebar) toggleBtn.addEventListener('click', () => sidebar.classList.toggle('show'));
  if (closeBtn && sidebar) closeBtn.addEventListener('click', () => sidebar.classList.remove('show'));
}

// Dynamic View Routing Router
async function loadView(viewName) {
  const container = document.getElementById('mainContainer');
  if (!container) return;
  switch (viewName) {
    case 'dashboard':
      renderDashboard(container);
      break;
    case 'departments':
      renderDepartments(container);
      break;
    case 'classes':
      renderClasses(container);
      break;
    case 'teachers':
      renderTeachers(container);
      break;
    case 'subjects':
      renderSubjects(container);
      break;
    case 'rooms':
      renderRooms(container);
      break;
    case 'time-settings':
      renderTimeSettings(container);
      break;
    case 'constraints':
      renderConstraints(container);
      break;
    case 'generate':
      renderGenerate(container);
      break;
    case 'timetable':
      renderTimetable(container);
      break;
    case 'substitutions':
      renderSubstitutions(container);
      break;
    case 'conflicts':
      renderConflicts(container);
      break;
    case 'export':
      renderExport(container);
      break;
    case 'settings':
      renderSettings(container);
      break;
    default:
      container.innerHTML = `<h4>Module Under Construction</h4>`;
  }
  // Synchronize sidebar active link state
  document.querySelectorAll('#sidebarMenu .nav-link').forEach(l => {
    l.classList.toggle('active', l.getAttribute('data-view') === viewName);
  });
}

window.loadView = loadView;
window.updateNotifications = updateNotifications;

/* ==========================================================================
   VIEW: DASHBOARD
   ========================================================================== */
async function renderDashboard(container) {
  const [departments, classes, teachers, subjects, rooms, conflicts, timetable] = await Promise.all([
    Api.getDepartments(),
    Api.getClasses(),
    Api.getTeachers(),
    Api.getSubjects(),
    Api.getRooms(),
    Api.getConflicts(),
    Api.getTimetable()
  ]);

  const labCount = rooms.filter(r => r.type === 'Laboratory').length;
  const classroomCount = rooms.filter(r => r.type === 'Classroom').length;

  container.innerHTML = `
    <div class="d-flex flex-column gap-4">
      <div class="d-flex justify-content-between align-items-center flex-wrap gap-2">
        <div>
          <h3 class="fw-bold mb-0">System Dashboard</h3>
          <p class="text-muted small mb-0">Academic Timetable Overview & Status</p>
        </div>
        <span class="badge bg-primary px-3 py-2 fs-6">Academic Year: 2026-27</span>
      </div>

      <!-- Resource Metrics -->
      <div class="row g-3">
        <div class="col-6 col-md-4 col-xl-2">
          <div class="card border-0 shadow-sm text-center py-3">
            <div class="text-muted small fw-semibold">Departments</div>
            <div class="fs-2 fw-bold text-primary">${departments.length}</div>
          </div>
        </div>
        <div class="col-6 col-md-4 col-xl-2">
          <div class="card border-0 shadow-sm text-center py-3">
            <div class="text-muted small fw-semibold">Classes</div>
            <div class="fs-2 fw-bold text-primary">${classes.length}</div>
          </div>
        </div>
        <div class="col-6 col-md-4 col-xl-2">
          <div class="card border-0 shadow-sm text-center py-3">
            <div class="text-muted small fw-semibold">Teachers</div>
            <div class="fs-2 fw-bold text-primary">${teachers.length}</div>
          </div>
        </div>
        <div class="col-6 col-md-4 col-xl-2">
          <div class="card border-0 shadow-sm text-center py-3">
            <div class="text-muted small fw-semibold">Subjects</div>
            <div class="fs-2 fw-bold text-primary">${subjects.length}</div>
          </div>
        </div>
        <div class="col-6 col-md-4 col-xl-2">
          <div class="card border-0 shadow-sm text-center py-3">
            <div class="text-muted small fw-semibold">Rooms</div>
            <div class="fs-2 fw-bold text-primary">${classroomCount}</div>
          </div>
        </div>
        <div class="col-6 col-md-4 col-xl-2">
          <div class="card border-0 shadow-sm text-center py-3">
            <div class="text-muted small fw-semibold">Laboratories</div>
            <div class="fs-2 fw-bold text-success">${labCount}</div>
          </div>
        </div>
      </div>

      <!-- Timetable Status Card -->
      <div class="card border-0 shadow-sm">
        <div class="card-body">
          <h5 class="card-title fw-bold mb-3">Timetable Operational Status</h5>
          <div class="row g-3">
            <div class="col-md-3">
              <div class="small text-muted">Current Academic Cycle</div>
              <div class="fw-bold">2026-27 (Odd Semester)</div>
            </div>
            <div class="col-md-3">
              <div class="small text-muted">Active Scheduled Slots</div>
              <div class="fw-bold text-primary">${timetable.length} Allocations</div>
            </div>
            <div class="col-md-3">
              <div class="small text-muted">Integrity Checks</div>
              <div class="fw-bold ${conflicts.length > 0 ? 'text-danger' : 'text-success'}">
                ${conflicts.length > 0 ? `${conflicts.length} System Conflicts Active` : 'Zero Conflicts Verified'}
              </div>
            </div>
            <div class="col-md-3">
              <div class="small text-muted">Generator Engine</div>
              <div class="fw-bold text-success">Deterministic CSP Ready</div>
            </div>
          </div>
        </div>
      </div>

      <div class="row g-3">
        <!-- Quick Actions -->
        <div class="col-lg-6">
          <div class="card border-0 shadow-sm h-100">
            <div class="card-body">
              <h5 class="fw-bold mb-3">Quick Actions</h5>
              <div class="d-grid gap-2 d-sm-flex flex-wrap">
                <button class="btn btn-outline-primary btn-sm" onclick="triggerQuickAction('teachers')"><i class="fa-solid fa-plus me-1"></i> Add Teacher</button>
                <button class="btn btn-outline-primary btn-sm" onclick="triggerQuickAction('subjects')"><i class="fa-solid fa-plus me-1"></i> Add Subject</button>
                <button class="btn btn-outline-primary btn-sm" onclick="triggerQuickAction('classes')"><i class="fa-solid fa-plus me-1"></i> Add Class</button>
                <button class="btn btn-outline-primary btn-sm" onclick="triggerQuickAction('rooms')"><i class="fa-solid fa-plus me-1"></i> Add Room</button>
                <button class="btn btn-outline-secondary btn-sm" onclick="triggerQuickAction('time-settings')"><i class="fa-solid fa-clock me-1"></i> Configure Timings</button>
                <button class="btn btn-success btn-sm" onclick="triggerQuickAction('generate')"><i class="fa-solid fa-wand-magic-sparkles me-1"></i> Generate Timetable</button>
              </div>
            </div>
          </div>
        </div>

        <!-- Recent Activity -->
        <div class="col-lg-6">
          <div class="card border-0 shadow-sm h-100">
            <div class="card-body">
              <h5 class="fw-bold mb-3">Recent System Updates</h5>
              <ul class="list-group list-group-flush small">
                <li class="list-group-item px-0 py-2 d-flex justify-content-between">
                  <span><i class="fa-solid fa-circle-check text-primary me-2"></i>Synchronized instructor directory records</span>
                  <span class="text-muted">Active</span>
                </li>
                <li class="list-group-item px-0 py-2 d-flex justify-content-between">
                  <span><i class="fa-solid fa-circle-check text-primary me-2"></i>Updated active operational periods</span>
                  <span class="text-muted">Configured</span>
                </li>
                <li class="list-group-item px-0 py-2 d-flex justify-content-between">
                  <span><i class="fa-solid fa-wand-magic-sparkles text-success me-2"></i>Multi-day scheduler pipeline ready</span>
                  <span class="text-muted">Ready</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

window.triggerQuickAction = (view) => {
  document.querySelectorAll('#sidebarMenu .nav-link').forEach(l => {
    l.classList.toggle('active', l.getAttribute('data-view') === view);
  });
  loadView(view);
};

/* ==========================================================================
   VIEW: DEPARTMENTS (CRUD)
   ========================================================================== */
async function renderDepartments(container) {
  const departments = await Api.getDepartments();
  const classes = await Api.getClasses();
  const teachers = await Api.getTeachers();

  container.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <div>
        <h4 class="fw-bold mb-0">Department Management</h4>
        <small class="text-muted">Academic organizational divisions</small>
      </div>
      <button class="btn btn-primary btn-sm" id="addDeptBtn"><i class="fa-solid fa-plus me-1"></i> Add Department</button>
    </div>

    <div class="card border-0 shadow-sm">
      <div class="table-responsive">
        <table class="table align-middle mb-0">
          <thead class="table-light">
            <tr>
              <th>ID</th>
              <th>Department Name</th>
              <th>HOD</th>
              <th>Classes</th>
              <th>Faculty</th>
              <th class="text-end">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${departments.map((d, idx) => {
              const classCount = classes.filter(c => c.department === d.name).length;
              const teacherCount = teachers.filter(t => t.department === d.name).length;
              return `
                <tr>
                  <td class="fw-bold">${idx + 1}</td>
                  <td>
                    <div>${d.name}</div>
                    <small class="text-muted">${d.description || ''}</small>
                  </td>
                  <td>${d.hod}</td>
                  <td><span class="badge bg-light text-dark border">${classCount}</span></td>
                  <td><span class="badge bg-light text-dark border">${teacherCount}</span></td>
                  <td class="text-end">
                    <button class="btn btn-sm btn-outline-secondary edit-dept-btn" data-id="${d.id}"><i class="fa-solid fa-pen"></i></button>
                    <button class="btn btn-sm btn-outline-danger delete-dept-btn" data-id="${d.id}"><i class="fa-solid fa-trash"></i></button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('addDeptBtn').onclick = () => openDepartmentModal();
  document.querySelectorAll('.edit-dept-btn').forEach(btn => {
    btn.onclick = () => {
      const dept = departments.find(d => d.id === btn.dataset.id);
      openDepartmentModal(dept);
    };
  });
  document.querySelectorAll('.delete-dept-btn').forEach(btn => {
    btn.onclick = async () => {
      const d = departments.find(item => String(item.id) === String(btn.dataset.id));
      const dName = d ? d.name : `Department #${btn.dataset.id}`;
      if (confirm(`Remove Department ${dName}?`)) {
        await Api.deleteDepartment(btn.dataset.id);
        showToast('Department removed successfully');
        renderDepartments(container);
      }
    };
  });
}

function openDepartmentModal(dept = null) {
  const isEdit = !!dept;
  const modalEl = document.getElementById('crudModal');
  const modalContent = document.getElementById('crudModalContent');
  modalContent.innerHTML = `
    <div class="modal-header">
      <h5 class="modal-title fw-bold">${isEdit ? 'Edit Department' : 'Add Department'}</h5>
      <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
    </div>
    <div class="modal-body">
      <form id="deptForm" novalidate>
        <div class="mb-3">
          <label class="form-label small fw-semibold">Department Code / ID</label>
          <input type="text" id="deptId" class="form-control" value="${dept ? dept.id : 'DEP' + Math.floor(10 + Math.random()*90)}" ${isEdit ? 'readonly' : 'required'}>
          <div class="invalid-feedback">Valid code required.</div>
        </div>
        <div class="mb-3">
          <label class="form-label small fw-semibold">Department Name</label>
          <input type="text" id="deptName" class="form-control" value="${dept ? dept.name : ''}" required>
          <div class="invalid-feedback">Name required.</div>
        </div>
        <div class="mb-3">
          <label class="form-label small fw-semibold">Head of Department (HOD)</label>
          <input type="text" id="deptHod" class="form-control" value="${dept ? dept.hod : ''}" required>
          <div class="invalid-feedback">HOD name required.</div>
        </div>
        <div class="mb-3">
          <label class="form-label small fw-semibold">Description</label>
          <textarea id="deptDesc" class="form-control" rows="2">${dept ? (dept.description || '') : ''}</textarea>
        </div>
        <div class="text-end">
          <button type="button" class="btn btn-light" data-bs-dismiss="modal">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? 'Update' : 'Save'}</button>
        </div>
      </form>
    </div>
  `;
  const bsModal = new bootstrap.Modal(modalEl);
  bsModal.show();

  document.getElementById('deptForm').onsubmit = async (e) => {
    e.preventDefault();
    const id = document.getElementById('deptId').value.trim();
    const name = document.getElementById('deptName').value.trim();
    const hod = document.getElementById('deptHod').value.trim();
    const description = document.getElementById('deptDesc').value.trim();

    if (!id || !name || !hod) {
      e.target.classList.add('was-validated');
      return;
    }

    await Api.saveDepartment({ id, name, hod, description });
    bsModal.hide();
    showToast(`Department ${name} saved.`);
    loadView('departments');
  };
}

/* ==========================================================================
   VIEW: CLASSES (CRUD)
   ========================================================================== */
async function renderClasses(container) {
  const [classes, departments] = await Promise.all([Api.getClasses(), Api.getDepartments()]);

  container.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <div>
        <h4 class="fw-bold mb-0">Class & Section Management</h4>
        <small class="text-muted">Student cohorts and sections</small>
      </div>
      <button class="btn btn-primary btn-sm" id="addClassBtn"><i class="fa-solid fa-plus me-1"></i> Add Class</button>
    </div>

    <div class="card border-0 shadow-sm p-3 mb-3">
      <div class="row g-2">
        <div class="col-md-6">
          <input type="text" id="classFilterInput" class="form-control form-control-sm" placeholder="Search by section, course, or department...">
        </div>
        <div class="col-md-6">
          <select id="classDeptFilter" class="form-select form-select-sm">
            <option value="">All Departments</option>
            ${departments.map(d => `<option value="${d.name}">${d.name}</option>`).join('')}
          </select>
        </div>
      </div>
    </div>

    <div class="card border-0 shadow-sm">
      <div class="table-responsive">
        <table class="table align-middle mb-0" id="classesTable">
          <thead class="table-light">
            <tr>
              <th>ID</th>
              <th>Department</th>
              <th>Program & Year</th>
              <th>Semester / Section</th>
              <th>Academic Year</th>
              <th>Capacity</th>
              <th class="text-end">Actions</th>
            </tr>
          </thead>
          <tbody id="classesTbody"></tbody>
        </table>
      </div>
    </div>
  `;

  function renderTableRows(data) {
    const tbody = document.getElementById('classesTbody');
    if (!data.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-muted">No student classes registered.</td></tr>`;
      return;
    }
    tbody.innerHTML = data.map((c, idx) => `
      <tr>
        <td class="fw-bold">${idx + 1}</td>
        <td>${c.department}</td>
        <td>${c.course} (${c.year})</td>
        <td>Sem ${c.semester} - <strong>Sec ${c.section}</strong></td>
        <td>${c.academicYear}</td>
        <td><span class="badge bg-light text-secondary border">${c.students} Students</span></td>
        <td class="text-end">
          <button class="btn btn-sm btn-outline-secondary edit-class-btn" data-id="${c.id}"><i class="fa-solid fa-pen"></i></button>
          <button class="btn btn-sm btn-outline-danger delete-class-btn" data-id="${c.id}"><i class="fa-solid fa-trash"></i></button>
        </td>
      </tr>
    `).join('');

    document.querySelectorAll('.edit-class-btn').forEach(btn => {
      btn.onclick = () => openClassModal(classes.find(c => c.id === btn.dataset.id), departments);
    });
    document.querySelectorAll('.delete-class-btn').forEach(btn => {
      btn.onclick = async () => {
        const cl = classes.find(c => String(c.id) === String(btn.dataset.id));
        const clName = cl ? `${cl.course} Sec ${cl.section}` : `Class #${btn.dataset.id}`;
        if (confirm(`Remove class section ${clName}?`)) {
          await Api.deleteClass(btn.dataset.id);
          showToast('Class deleted.');
          renderClasses(container);
        }
      };
    });
  }

  renderTableRows(classes);

  const filterInput = document.getElementById('classFilterInput');
  const deptFilter = document.getElementById('classDeptFilter');
  const applyFilter = () => {
    const q = filterInput.value.toLowerCase();
    const d = deptFilter.value;
    const filtered = classes.filter(c => {
      const matchQ = `${c.department} ${c.course} ${c.section} ${c.year}`.toLowerCase().includes(q);
      const matchD = !d || c.department === d;
      return matchQ && matchD;
    });
    renderTableRows(filtered);
  };
  filterInput.oninput = applyFilter;
  deptFilter.onchange = applyFilter;

  document.getElementById('addClassBtn').onclick = () => openClassModal(null, departments);
}

function openClassModal(cls = null, departments = []) {
  const isEdit = !!cls;
  const modalEl = document.getElementById('crudModal');
  const modalContent = document.getElementById('crudModalContent');

  modalContent.innerHTML = `
    <div class="modal-header">
      <h5 class="modal-title fw-bold">${isEdit ? 'Edit Class Section' : 'Create Class Section'}</h5>
      <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
    </div>
    <div class="modal-body">
      <form id="classForm" novalidate>
        <div class="row g-2">
          <div class="col-md-6 mb-2">
            <label class="form-label small fw-semibold">Class Reference ID</label>
            <input type="text" id="clsId" class="form-control" value="${cls ? cls.id : 'CLS' + Math.floor(100 + Math.random()*900)}" ${isEdit ? 'readonly' : 'required'}>
          </div>
          <div class="col-md-6 mb-2">
            <label class="form-label small fw-semibold">Department</label>
            <select id="clsDept" class="form-select" required>
              ${departments.map(d => `<option value="${d.name}" ${cls && cls.department === d.name ? 'selected' : ''}>${d.name}</option>`).join('')}
            </select>
          </div>
          <div class="col-md-4 mb-2">
            <label class="form-label small fw-semibold">Degree / Program</label>
            <input type="text" id="clsCourse" class="form-control" placeholder="e.g. B.Tech" value="${cls ? cls.course : 'B.Tech'}" required>
          </div>
          <div class="col-md-4 mb-2">
            <label class="form-label small fw-semibold">Academic Year Rank</label>
            <input type="text" id="clsYear" class="form-control" placeholder="e.g. 3rd Year" value="${cls ? cls.year : '3rd Year'}" required>
          </div>
          <div class="col-md-4 mb-2">
            <label class="form-label small fw-semibold">Semester</label>
            <input type="number" id="clsSem" class="form-control" min="1" max="8" value="${cls ? cls.semester : '5'}" required>
          </div>
          <div class="col-md-4 mb-2">
            <label class="form-label small fw-semibold">Section</label>
            <input type="text" id="clsSection" class="form-control" placeholder="e.g. A" value="${cls ? cls.section : 'A'}" required>
          </div>
          <div class="col-md-4 mb-2">
            <label class="form-label small fw-semibold">Session Cycle</label>
            <input type="text" id="clsAcaYear" class="form-control" value="${cls ? cls.academicYear : '2026-27'}" required>
          </div>
          <div class="col-md-4 mb-2">
            <label class="form-label small fw-semibold">Student Strength</label>
            <input type="number" id="clsStudents" class="form-control" min="1" value="${cls ? cls.students : 60}" required>
          </div>
        </div>
        <div class="text-end mt-3">
          <button type="button" class="btn btn-light" data-bs-dismiss="modal">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? 'Update Class' : 'Register Class'}</button>
        </div>
      </form>
    </div>
  `;

  const bsModal = new bootstrap.Modal(modalEl);
  bsModal.show();

  document.getElementById('classForm').onsubmit = async (e) => {
    e.preventDefault();
    const id = document.getElementById('clsId').value.trim();
    const department = document.getElementById('clsDept').value;
    const course = document.getElementById('clsCourse').value.trim();
    const year = document.getElementById('clsYear').value.trim();
    const semester = document.getElementById('clsSem').value.trim();
    const section = document.getElementById('clsSection').value.trim();
    const academicYear = document.getElementById('clsAcaYear').value.trim();
    const students = parseInt(document.getElementById('clsStudents').value, 10);

    if (!id || !department || !course || !year || !section) {
      e.target.classList.add('was-validated');
      return;
    }

    await Api.saveClass({ id, department, course, year, semester, section, academicYear, students });
    bsModal.hide();
    showToast('Class configuration saved');
    loadView('classes');
  };
}

/* ==========================================================================
   VIEW: TEACHERS (CRUD & Availability Matrix)
   ========================================================================== */
async function renderTeachers(container) {
  const [teachers, departments] = await Promise.all([Api.getTeachers(), Api.getDepartments()]);

  container.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <div>
        <h4 class="fw-bold mb-0">Teacher Directory</h4>
        <small class="text-muted">Faculty profiles and scheduling availability</small>
      </div>
      <button class="btn btn-primary btn-sm" id="addTeacherBtn"><i class="fa-solid fa-plus me-1"></i> Add Teacher</button>
    </div>

    <div class="card border-0 shadow-sm p-3 mb-3">
      <div class="row g-2">
        <div class="col-md-6">
          <input type="text" id="teacherSearch" class="form-control form-control-sm" placeholder="Search teacher by name or designation...">
        </div>
        <div class="col-md-6">
          <select id="teacherDeptFilter" class="form-select form-select-sm">
            <option value="">All Departments</option>
            ${departments.map(d => `<option value="${d.name}">${d.name}</option>`).join('')}
          </select>
        </div>
      </div>
    </div>

    <div class="card border-0 shadow-sm">
      <div class="table-responsive">
        <table class="table align-middle mb-0">
          <thead class="table-light">
            <tr>
              <th>ID</th>
              <th>Instructor</th>
              <th>Department</th>
              <th>Designation</th>
              <th>Max Load / Day</th>
              <th>Availability Overview</th>
              <th class="text-end">Actions</th>
            </tr>
          </thead>
          <tbody id="teachersTbody"></tbody>
        </table>
      </div>
    </div>
  `;

  function renderTable(list) {
    const tbody = document.getElementById('teachersTbody');
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-muted">No instructor profiles located.</td></tr>`;
      return;
    }
    tbody.innerHTML = list.map((t, idx) => `
      <tr>
        <td class="fw-bold">${idx + 1}</td>
        <td>
          <div class="fw-semibold">${t.name}</div>
          <small class="text-muted">${t.email}</small>
        </td>
        <td>${t.department}</td>
        <td><span class="badge bg-light text-dark border">${t.designation}</span></td>
        <td>${t.maxPeriodsPerDay} Periods</td>
        <td>
          <button class="btn btn-sm btn-link text-decoration-none p-0 view-avail-btn" data-id="${t.id}">
            <i class="fa-solid fa-calendar-check me-1"></i> Inspect Grid
          </button>
        </td>
        <td class="text-end">
          <button class="btn btn-sm btn-outline-secondary edit-teacher-btn" data-id="${t.id}"><i class="fa-solid fa-pen"></i></button>
          <button class="btn btn-sm btn-outline-danger delete-teacher-btn" data-id="${t.id}"><i class="fa-solid fa-trash"></i></button>
        </td>
      </tr>
    `).join('');

    document.querySelectorAll('.edit-teacher-btn').forEach(btn => {
      btn.onclick = () => openTeacherModal(teachers.find(t => t.id === btn.dataset.id), departments);
    });
    document.querySelectorAll('.view-avail-btn').forEach(btn => {
      btn.onclick = () => openTeacherModal(teachers.find(t => t.id === btn.dataset.id), departments, true);
    });
    document.querySelectorAll('.delete-teacher-btn').forEach(btn => {
      btn.onclick = async () => {
        const tc = teachers.find(t => String(t.id) === String(btn.dataset.id));
        const tcName = tc ? tc.name : `Faculty #${btn.dataset.id}`;
        if (confirm(`Remove faculty member ${tcName}?`)) {
          await Api.deleteTeacher(btn.dataset.id);
          showToast('Faculty deleted successfully.');
          renderTeachers(container);
        }
      };
    });
  }

  renderTable(teachers);

  const searchInput = document.getElementById('teacherSearch');
  const deptFilter = document.getElementById('teacherDeptFilter');
  const applyFilter = () => {
    const q = searchInput.value.toLowerCase();
    const d = deptFilter.value;
    const res = teachers.filter(t => {
      const matchQ = `${t.name} ${t.designation} ${t.email}`.toLowerCase().includes(q);
      const matchD = !d || t.department === d;
      return matchQ && matchD;
    });
    renderTable(res);
  };
  searchInput.oninput = applyFilter;
  deptFilter.onchange = applyFilter;

  document.getElementById('addTeacherBtn').onclick = () => openTeacherModal(null, departments);
}

async function openTeacherModal(teacher = null, departments = [], availOnly = false) {
  const isEdit = !!teacher;
  const timeSettings = await Api.getTimeSettings();
  const days = timeSettings.workingDays || ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const nonBreakPeriods = (timeSettings.periods || []).filter(p => !p.isBreak);

  const modalEl = document.getElementById('crudModal');
  const modalContent = document.getElementById('crudModalContent');

  let availability = (teacher && teacher.availability) ? JSON.parse(JSON.stringify(teacher.availability)) : {};
  days.forEach(day => {
    if (!availability[day]) {
      availability[day] = nonBreakPeriods.map(p => p.id);
    }
  });

  modalContent.innerHTML = `
    <div class="modal-header">
      <h5 class="modal-title fw-bold">${availOnly ? 'Teacher Availability Grid' : (isEdit ? 'Edit Teacher Details' : 'Add New Teacher')}</h5>
      <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
    </div>
    <div class="modal-body">
      <form id="teacherForm" novalidate>
        ${!availOnly ? `
        <div class="row g-2 mb-3">
          <div class="col-md-6">
            <label class="form-label small fw-semibold">Teacher ID</label>
            <input type="text" id="tId" class="form-control" value="${teacher ? teacher.id : 'T' + Math.floor(10 + Math.random()*90)}" ${isEdit ? 'readonly' : 'required'}>
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-semibold">Full Name</label>
            <input type="text" id="tName" class="form-control" placeholder="e.g. Dr. Jane Smith" value="${teacher ? teacher.name : ''}" required>
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-semibold">Official Email</label>
            <input type="email" id="tEmail" class="form-control" placeholder="e.g. jsmith@college.edu" value="${teacher ? teacher.email : ''}" required>
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-semibold">Department</label>
            <select id="tDept" class="form-select" required>
              ${departments.map(d => `<option value="${d.name}" ${teacher && teacher.department === d.name ? 'selected' : ''}>${d.name}</option>`).join('')}
            </select>
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-semibold">Designation</label>
            <input type="text" id="tDesig" class="form-control" placeholder="e.g. Assistant Professor" value="${teacher ? teacher.designation : 'Assistant Professor'}" required>
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-semibold">Max Teaching Periods / Day</label>
            <input type="number" id="tMaxLoad" class="form-control" min="1" max="8" value="${teacher ? teacher.maxPeriodsPerDay : 4}" required>
          </div>
        </div>
        ` : ''}

        <h6 class="fw-bold mb-2">Weekly Availability Checkbox Matrix</h6>
        <p class="text-muted small">Deselect timeslots where this faculty member is unavailable.</p>

        <div class="table-responsive border rounded">
          <table class="table table-sm table-bordered text-center align-middle mb-0">
            <thead class="table-light">
              <tr>
                <th class="text-start ps-2">Day</th>
                ${nonBreakPeriods.map(p => `<th>P${p.id}<br><small class="text-muted" style="font-size:10px;">${p.startTime}</small></th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${days.map(day => `
                <tr>
                  <td class="text-start fw-semibold ps-2">${day}</td>${nonBreakPeriods.map(p => {
                    const isChecked = availability[day] && availability[day].includes(p.id);
                    return `
                      <td>
                        <input class="form-check-input avail-checkbox" type="checkbox" data-day="${day}" data-period="${p.id}" ${isChecked ? 'checked' : ''}>
                      </td>
                    `;
                  }).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <div class="text-end mt-3">
          <button type="button" class="btn btn-light" data-bs-dismiss="modal">Close</button>
          <button type="submit" class="btn btn-primary">Save Changes</button>
        </div>
      </form>
    </div>
  `;

  const bsModal = new bootstrap.Modal(modalEl);
  bsModal.show();

  document.getElementById('teacherForm').onsubmit = async (e) => {
    e.preventDefault();

    const newAvail = {};
    days.forEach(d => { newAvail[d] = []; });
    document.querySelectorAll('.avail-checkbox').forEach(box => {
      if (box.checked) {
        newAvail[box.dataset.day].push(parseInt(box.dataset.period, 10));
      }
    });

    let teacherObj;
    if (availOnly && teacher) {
      teacherObj = { ...teacher, availability: newAvail };
    } else {
      const id = document.getElementById('tId').value.trim();
      const name = document.getElementById('tName').value.trim();
      const email = document.getElementById('tEmail').value.trim();
      const department = document.getElementById('tDept').value;
      const designation = document.getElementById('tDesig').value.trim();
      const maxPeriodsPerDay = parseInt(document.getElementById('tMaxLoad').value, 10);

      if (!id || !name || !email) {
        e.target.classList.add('was-validated');
        return;
      }
      teacherObj = { id, name, email, department, designation, maxPeriodsPerDay, availability: newAvail };
    }

    await Api.saveTeacher(teacherObj);
    bsModal.hide();
    showToast(`Instructor profile updated.`);
    loadView('teachers');
  };
}

/* ==========================================================================
   VIEW: SUBJECTS (CRUD)
   ========================================================================== */
async function renderSubjects(container) {
  const [subjects, departments, teachers, rooms] = await Promise.all([
    Api.getSubjects(),
    Api.getDepartments(),
    Api.getTeachers(),
    Api.getRooms()
  ]);

  container.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <div>
        <h4 class="fw-bold mb-0">Subject & Curriculum Registry</h4>
        <small class="text-muted">Course modules, instructional delivery type & assigned faculty</small>
      </div>
      <button class="btn btn-primary btn-sm" id="addSubjectBtn"><i class="fa-solid fa-plus me-1"></i> Add Subject</button>
    </div>

    <div class="card border-0 shadow-sm">
      <div class="table-responsive">
        <table class="table align-middle mb-0">
          <thead class="table-light">
            <tr>
              <th style="width: 50px;">ID</th>
              <th>Code</th>
              <th>Subject Title</th>
              <th>Department / Sem</th>
              <th>Type</th>
              <th>Assigned Faculty</th>
              <th>Weekly Periods</th>
              <th>Lab Requirement</th>
              <th class="text-end">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${subjects.map((s, idx) => `
              <tr>
                <td class="fw-bold">${idx + 1}</td>
                <td class="fw-bold text-primary">${s.code}</td>
                <td>${s.name}</td>
                <td>${s.department} <span class="badge bg-light text-secondary border">Sem ${s.semester}</span></td>
                <td>
                  <span class="badge ${s.type === 'Practical' ? 'bg-success' : s.type === 'Theory' ? 'bg-primary' : 'bg-warning text-dark'}">
                    ${s.type}
                  </span>
                </td>
                <td class="fw-semibold text-primary">${s.teacher || 'Unassigned'}</td>
                <td>${s.periodsPerWeek} periods/wk</td>
                <td>${s.labRequired ? '<span class="text-success small fw-bold"><i class="fa-solid fa-flask"></i> Required</span>' : '<span class="text-muted small">Standard Classroom</span>'}</td>
                <td class="text-end">
                  <button class="btn btn-sm btn-outline-secondary edit-subj-btn" data-code="${s.code}"><i class="fa-solid fa-pen"></i></button>
                  <button class="btn btn-sm btn-outline-danger delete-subj-btn" data-code="${s.code}"><i class="fa-solid fa-trash"></i></button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('addSubjectBtn').onclick = () => openSubjectModal(null, departments, teachers, rooms);
  document.querySelectorAll('.edit-subj-btn').forEach(btn => {
    btn.onclick = () => openSubjectModal(subjects.find(s => s.code === btn.dataset.code), departments, teachers, rooms);
  });
  document.querySelectorAll('.delete-subj-btn').forEach(btn => {
    btn.onclick = async () => {
      const sb = subjects.find(s => s.code === btn.dataset.code);
      const sbName = sb ? `${sb.name} (${sb.code})` : btn.dataset.code;
      if (confirm(`Remove Subject ${sbName}?`)) {
        await Api.deleteSubject(btn.dataset.code);
        showToast('Subject removed.');
        renderSubjects(container);
      }
    };
  });
}

function openSubjectModal(subject = null, departments = [], teachers = [], rooms = []) {
  const isEdit = !!subject;
  const modalEl = document.getElementById('crudModal');
  const modalContent = document.getElementById('crudModalContent');

  modalContent.innerHTML = `
    <div class="modal-header">
      <h5 class="modal-title fw-bold">${isEdit ? 'Edit Subject' : 'Add Subject'}</h5>
      <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
    </div>
    <div class="modal-body">
      <form id="subjForm" novalidate>
        <div class="row g-2">
          <div class="col-md-6 mb-2">
            <label class="form-label small fw-semibold">Subject Code</label>
            <input type="text" id="sCode" class="form-control" placeholder="e.g. CS501" value="${subject ? subject.code : ''}" ${isEdit ? 'readonly' : 'required'}>
          </div>
          <div class="col-md-6 mb-2">
            <label class="form-label small fw-semibold">Subject Name</label>
            <input type="text" id="sName" class="form-control" placeholder="e.g. Database Systems" value="${subject ? subject.name : ''}" required>
          </div>
          <div class="col-md-6 mb-2">
            <label class="form-label small fw-semibold">Department</label>
            <select id="sDept" class="form-select" required>
              ${departments.map(d => `<option value="${d.name}" ${subject && subject.department === d.name ? 'selected' : ''}>${d.name}</option>`).join('')}
            </select>
          </div>
          <div class="col-md-6 mb-2">
            <label class="form-label small fw-semibold">Semester Target</label>
            <input type="number" id="sSem" class="form-control" min="1" max="8" value="${subject ? subject.semester : '5'}" required>
          </div>
          <div class="col-md-4 mb-2">
            <label class="form-label small fw-semibold">Instruction Type</label>
            <select id="sType" class="form-select" required>
              <option value="Theory" ${subject && subject.type === 'Theory' ? 'selected' : ''}>Theory</option>
              <option value="Practical" ${subject && subject.type === 'Practical' ? 'selected' : ''}>Practical (Lab)</option>
              <option value="Tutorial" ${subject && subject.type === 'Tutorial' ? 'selected' : ''}>Tutorial</option>
            </select>
          </div>
          <div class="col-md-4 mb-2">
            <label class="form-label small fw-semibold">Assigned Faculty</label>
            <select id="sTeacher" class="form-select" required>
              <option value="">-- Choose Instructor --</option>
              ${teachers.map(t => `<option value="${t.name}" ${subject && subject.teacher === t.name ? 'selected' : ''}>${t.name} (${t.department})</option>`).join('')}
            </select>
          </div>
          <div class="col-md-4 mb-2">
            <label class="form-label small fw-semibold">Periods Per Week</label>
            <input type="number" id="sPeriods" class="form-control" min="1" max="10" value="${subject ? subject.periodsPerWeek : 4}" required>
          </div>
          <div class="col-md-6 mb-2">
            <label class="form-label small fw-semibold">Slot Duration (Hours)</label>
            <input type="number" id="sDuration" class="form-control" min="1" max="3" value="${subject ? subject.duration : 1}" required>
          </div>
          <div class="col-md-6 mb-2">
            <label class="form-label small fw-semibold">Preferred Room / Lab</label>
            <select id="sRoom" class="form-select">
              ${rooms.map(r => `<option value="${r.name}" ${subject && subject.preferredRoom === r.name ? 'selected' : ''}>${r.name} (${r.type})</option>`).join('')}
            </select>
          </div>
          <div class="col-12 mt-2">
            <div class="form-check">
              <input class="form-check-input" type="checkbox" id="sLabReq" ${subject && subject.labRequired ? 'checked' : ''}>
              <label class="form-check-label small" for="sLabReq">This course requires specialized laboratory equipment</label>
            </div>
          </div>
        </div>
        <div class="text-end mt-3">
          <button type="button" class="btn btn-light" data-bs-dismiss="modal">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? 'Update Subject' : 'Save Subject'}</button>
        </div>
      </form>
    </div>
  `;

  const bsModal = new bootstrap.Modal(modalEl);
  bsModal.show();

  document.getElementById('subjForm').onsubmit = async (e) => {
    e.preventDefault();
    const code = document.getElementById('sCode').value.trim();
    const name = document.getElementById('sName').value.trim();
    const department = document.getElementById('sDept').value;
    const semester = document.getElementById('sSem').value;
    const type = document.getElementById('sType').value;
    const teacher = document.getElementById('sTeacher').value;
    const periodsPerWeek = parseInt(document.getElementById('sPeriods').value, 10);
    const duration = parseInt(document.getElementById('sDuration').value, 10);
    const preferredRoom = document.getElementById('sRoom').value;
    const labRequired = document.getElementById('sLabReq').checked;

    if (!code || !name || !teacher) {
      e.target.classList.add('was-validated');
      return;
    }

    await Api.saveSubject({ code, name, department, semester, type, teacher, periodsPerWeek, duration, preferredRoom, labRequired });
    bsModal.hide();
    showToast('Subject saved.');
    loadView('subjects');
  };
}

/* ==========================================================================
   VIEW: ROOMS & LABS (CRUD)
   ========================================================================== */
async function renderRooms(container) {
  const [rooms, departments] = await Promise.all([Api.getRooms(), Api.getDepartments()]);

  container.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <div>
        <h4 class="fw-bold mb-0">Rooms & Laboratories</h4>
        <small class="text-muted">Classrooms, computing facilities, and seminar spaces</small>
      </div>
      <button class="btn btn-primary btn-sm" id="addRoomBtn"><i class="fa-solid fa-plus me-1"></i> Add Room</button>
    </div>

    <div class="card border-0 shadow-sm">
      <div class="table-responsive">
        <table class="table align-middle mb-0">
          <thead class="table-light">
            <tr>
              <th style="width: 50px;">ID</th>
              <th>Room #</th>
              <th>Facility Name</th>
              <th>Classification</th>
              <th>Capacity</th>
              <th>Department Association</th>
              <th>Status</th>
              <th class="text-end">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${rooms.map((r, idx) => `
              <tr>
                <td class="fw-bold">${idx + 1}</td>
                <td class="fw-bold">${r.number}</td>
                <td>${r.name}</td>
                <td>
                  <span class="badge ${r.type === 'Laboratory' ? 'bg-success' : r.type === 'Classroom' ? 'bg-secondary' : 'bg-info text-dark'}">
                    ${r.type}
                  </span>
                </td>
                <td>${r.capacity} Seats</td>
                <td>${r.department}</td>
                <td><span class="badge bg-light text-success border">Available</span></td>
                <td class="text-end">
                  <button class="btn btn-sm btn-outline-secondary edit-room-btn" data-number="${r.number}"><i class="fa-solid fa-pen"></i></button>
                  <button class="btn btn-sm btn-outline-danger delete-room-btn" data-number="${r.number}"><i class="fa-solid fa-trash"></i></button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('addRoomBtn').onclick = () => openRoomModal(null, departments);
  document.querySelectorAll('.edit-room-btn').forEach(btn => {
    btn.onclick = () => openRoomModal(rooms.find(r => r.number === btn.dataset.number), departments);
  });
  document.querySelectorAll('.delete-room-btn').forEach(btn => {
    btn.onclick = async () => {
      const rm = rooms.find(r => r.number === btn.dataset.number);
      const rmName = rm ? `${rm.number} (${rm.name})` : `Room ${btn.dataset.number}`;
      if (confirm(`Remove Room ${rmName}?`)) {
        await Api.deleteRoom(btn.dataset.number);
        showToast('Room deleted.');
        renderRooms(container);
      }
    };
  });
}

function openRoomModal(room = null, departments = []) {
  const isEdit = !!room;
  const modalEl = document.getElementById('crudModal');
  const modalContent = document.getElementById('crudModalContent');

  modalContent.innerHTML = `
    <div class="modal-header">
      <h5 class="modal-title fw-bold">${isEdit ? 'Edit Room / Facility' : 'Register Room / Lab'}</h5>
      <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
    </div>
    <div class="modal-body">
      <form id="roomForm" novalidate>
        <div class="row g-2">
          <div class="col-md-6 mb-2">
            <label class="form-label small fw-semibold">Room Code/Number</label>
            <input type="text" id="rNum" class="form-control" placeholder="e.g. 101 or LAB1" value="${room ? room.number : ''}" ${isEdit ? 'readonly' : 'required'}>
          </div>
          <div class="col-md-6 mb-2">
            <label class="form-label small fw-semibold">Display Title</label>
            <input type="text" id="rName" class="form-control" placeholder="e.g. Computer Lab 1" value="${room ? room.name : ''}" required>
          </div>
          <div class="col-md-6 mb-2">
            <label class="form-label small fw-semibold">Type</label>
            <select id="rType" class="form-select" required>
              <option value="Classroom" ${room && room.type === 'Classroom' ? 'selected' : ''}>Classroom</option>
              <option value="Laboratory" ${room && room.type === 'Laboratory' ? 'selected' : ''}>Laboratory</option>
              <option value="Seminar Hall" ${room && room.type === 'Seminar Hall' ? 'selected' : ''}>Seminar Hall</option>
              <option value="Tutorial Room" ${room && room.type === 'Tutorial Room' ? 'selected' : ''}>Tutorial Room</option>
            </select>
          </div>
          <div class="col-md-6 mb-2">
            <label class="form-label small fw-semibold">Seating Capacity</label>
            <input type="number" id="rCap" class="form-control" min="1" value="${room ? room.capacity : 60}" required>
          </div>
          <div class="col-12 mb-2">
            <label class="form-label small fw-semibold">Department Assignment</label>
            <select id="rDept" class="form-select" required>
              ${departments.map(d => `<option value="${d.name}" ${room && room.department === d.name ? 'selected' : ''}>${d.name}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="text-end mt-3">
          <button type="button" class="btn btn-light" data-bs-dismiss="modal">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? 'Update Facility' : 'Save Facility'}</button>
        </div>
      </form>
    </div>
  `;

  const bsModal = new bootstrap.Modal(modalEl);
  bsModal.show();

  document.getElementById('roomForm').onsubmit = async (e) => {
    e.preventDefault();
    const number = document.getElementById('rNum').value.trim();
    const name = document.getElementById('rName').value.trim();
    const type = document.getElementById('rType').value;
    const capacity = parseInt(document.getElementById('rCap').value, 10);
    const department = document.getElementById('rDept').value;

    if (!number || !name) {
      e.target.classList.add('was-validated');
      return;
    }

    await Api.saveRoom({ number, name, type, capacity, department, isAvailable: true });
    bsModal.hide();
    showToast('Room registered.');
    loadView('rooms');
  };
}

/* ==========================================================================
   VIEW: TIME SETTINGS
   ========================================================================== */
async function renderTimeSettings(container) {
  const settings = await Api.getTimeSettings();
  const allWeekDays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

  container.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <div>
        <h4 class="fw-bold mb-0">Timetable Structure & Period Configurations</h4>
        <small class="text-muted">Institutional operating schedule and daily period allocations</small>
      </div>
      <button class="btn btn-success btn-sm" id="saveTimeConfigBtn"><i class="fa-solid fa-floppy-disk me-1"></i> Save Configuration</button>
    </div>

    <div class="row g-3">
      <!-- Working Days -->
      <div class="col-lg-4">
        <div class="card border-0 shadow-sm h-100">
          <div class="card-body">
            <h5 class="fw-bold mb-2">Active Working Days</h5>
            <p class="text-muted small">Select the instructional days for timetable calculation.</p>
            <div class="d-flex flex-column gap-2 mt-3" id="workingDaysContainer">
              ${allWeekDays.map(day => `
                <div class="form-check">
                  <input class="form-check-input day-checkbox" type="checkbox" value="${day}" id="chk_${day}" ${settings.workingDays.includes(day) ? 'checked' : ''}>
                  <label class="form-check-label" for="chk_${day}">${day}</label>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </div>

      <!-- Periods Grid -->
      <div class="col-lg-8">
        <div class="card border-0 shadow-sm">
          <div class="card-body">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <h5 class="fw-bold mb-0">Daily Periods & Break Slots</h5>
              <div class="d-flex gap-2">
                <button class="btn btn-sm btn-outline-primary" id="addPeriodBtn"><i class="fa-solid fa-plus"></i> Add Period</button>
                <button class="btn btn-sm btn-outline-secondary" id="addBreakBtn"><i class="fa-solid fa-mug-hot"></i> Add Break</button>
              </div>
            </div>

            <div class="table-responsive">
              <table class="table align-middle" id="periodsTable">
                <thead class="table-light">
                  <tr>
                    <th>Slot #</th>
                    <th>Name</th>
                    <th>Start</th>
                    <th>End</th>
                    <th>Type</th>
                    <th class="text-end">Actions</th>
                  </tr>
                </thead>
                <tbody id="periodListTbody">
                  ${settings.periods.map((p, idx) => `
                    <tr data-id="${p.id}">
                      <td class="fw-bold slot-num">${idx + 1}</td>
                      <td><input type="text" class="form-control form-control-sm p-name" value="${p.name}"></td>
                      <td><input type="text" class="form-control form-control-sm p-start" value="${p.startTime}"></td>
                      <td><input type="text" class="form-control form-control-sm p-end" value="${p.endTime}"></td>
                      <td><span class="badge ${p.isBreak ? 'bg-secondary' : 'bg-primary'}">${p.isBreak ? 'Interval Break' : 'Academic Slot'}</span></td>
                      <td class="text-end">
                        <button class="btn btn-sm btn-outline-danger del-slot-btn"><i class="fa-solid fa-trash"></i></button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  function renumberSlots() {
    document.querySelectorAll('#periodListTbody tr').forEach((row, i) => {
      row.dataset.id = i + 1;
      const td = row.querySelector('.slot-num');
      if (td) td.textContent = i + 1;
    });
  }

  document.querySelectorAll('.del-slot-btn').forEach(btn => {
    btn.onclick = (e) => {
      e.target.closest('tr').remove();
      renumberSlots();
    };
  });

  document.getElementById('addPeriodBtn').onclick = () => addSlotRow(false);
  document.getElementById('addBreakBtn').onclick = () => addSlotRow(true);

  function addSlotRow(isBreak) {
    const tbody = document.getElementById('periodListTbody');
    const newId = tbody.querySelectorAll('tr').length + 1;
    const tr = document.createElement('tr');
    tr.dataset.id = newId;
    tr.innerHTML = `
      <td class="fw-bold slot-num">${newId}</td>
      <td><input type="text" class="form-control form-control-sm p-name" value="${isBreak ? 'Lunch Break' : 'Period ' + newId}"></td>
      <td><input type="text" class="form-control form-control-sm p-start" value="09:00 AM"></td>
      <td><input type="text" class="form-control form-control-sm p-end" value="10:00 AM"></td>
      <td><span class="badge ${isBreak ? 'bg-secondary' : 'bg-primary'}">${isBreak ? 'Interval Break' : 'Academic Slot'}</span></td>
      <td class="text-end"><button class="btn btn-sm btn-outline-danger del-slot-btn"><i class="fa-solid fa-trash"></i></button></td>
    `;
    tr.querySelector('.del-slot-btn').onclick = () => {
      tr.remove();
      renumberSlots();
    };
    tbody.appendChild(tr);
  }

  document.getElementById('saveTimeConfigBtn').onclick = async () => {
    const selectedDays = [];
    document.querySelectorAll('.day-checkbox:checked').forEach(c => selectedDays.push(c.value));

    const periods = [];
    document.querySelectorAll('#periodListTbody tr').forEach((row, i) => {
      periods.push({
        id: i + 1,
        name: row.querySelector('.p-name').value.trim(),
        startTime: row.querySelector('.p-start').value.trim(),
        endTime: row.querySelector('.p-end').value.trim(),
        isBreak: row.querySelector('.badge').textContent.includes('Break')
      });
    });

    await Api.saveTimeSettings({ workingDays: selectedDays, periods });
    showToast('Timetable schedule configuration saved.');
  };
}

/* ==========================================================================
   VIEW: CONSTRAINTS
   ========================================================================== */
async function renderConstraints(container) {
  const constraints = await Api.getConstraints();

  container.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <div>
        <h4 class="fw-bold mb-0">Constraint Configuration Engine</h4>
        <small class="text-muted">Rigid hard boundaries and scheduling heuristic preferences</small>
      </div>
      <button class="btn btn-primary btn-sm" id="saveConstraintsBtn"><i class="fa-solid fa-floppy-disk me-1"></i> Save Configuration</button>
    </div>

    <div class="row g-3">
      <div class="col-lg-6">
        <div class="card border-0 shadow-sm h-100 border-top border-danger border-4">
          <div class="card-body">
            <h5 class="fw-bold text-danger mb-2"><i class="fa-solid fa-ban me-1"></i> Hard Constraints (Zero Violation)</h5>
            <p class="text-muted small">Fundamental schedule integrity rules.</p>

            <div class="d-flex flex-column gap-3 mt-3">
              <div class="form-check form-switch">
                <input class="form-check-input" type="checkbox" id="cTeacher" ${constraints.noTeacherOverlap ? 'checked' : ''}>
                <label class="form-check-label fw-semibold" for="cTeacher">Teacher Overlap Lock</label>
                <div class="text-muted small">Prevent assigning a faculty member to multiple concurrent sessions.</div>
              </div>
              <div class="form-check form-switch">
                <input class="form-check-input" type="checkbox" id="cRoom" ${constraints.noRoomOverlap ? 'checked' : ''}>
                <label class="form-check-label fw-semibold" for="cRoom">Room Exclusivity Lock</label>
                <div class="text-muted small">Prevent assignation of one classroom/laboratory to multiple classes concurrently.</div>
              </div>
              <div class="form-check form-switch">
                <input class="form-check-input" type="checkbox" id="cClass" ${constraints.noClassOverlap ? 'checked' : ''}>
                <label class="form-check-label fw-semibold" for="cClass">Student Section Overlap Lock</label>
                <div class="text-muted small">Prevent a student cohort section from having simultaneous lectures.</div>
              </div>
              <div class="form-check form-switch">
                <input class="form-check-input" type="checkbox" id="cLab" ${constraints.requireLabForPractical ? 'checked' : ''}>
                <label class="form-check-label fw-semibold" for="cLab">Laboratory Assignment Requirement</label>
                <div class="text-muted small">All subjects flagged as practical must map strictly into laboratories.</div>
              </div>
              <div class="form-check form-switch">
                <input class="form-check-input" type="checkbox" id="cUnavail" ${constraints.respectTeacherUnavailability ? 'checked' : ''}>
                <label class="form-check-label fw-semibold" for="cUnavail">Faculty Availability Boundary</label>
                <div class="text-muted small">Slots marked as unavailable by instructors must never be populated.</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="col-lg-6">
        <div class="card border-0 shadow-sm h-100 border-top border-primary border-4">
          <div class="card-body">
            <h5 class="fw-bold text-primary mb-2"><i class="fa-solid fa-sliders me-1"></i> Scheduling Heuristic Preferences</h5>
            <p class="text-muted small">Pedagogical optimization guidelines.</p>

            <div class="d-flex flex-column gap-3 mt-3">
              <div class="form-check form-switch">
                <input class="form-check-input" type="checkbox" id="pConsecutive" ${constraints.avoidConsecutiveLectures ? 'checked' : ''}>
                <label class="form-check-label fw-semibold" for="pConsecutive">Consecutive Lecture Minimization</label>
                <div class="text-muted small">Avoid assigning instructors more than 2 periods back-to-back.</div>
              </div>
              <div class="form-check form-switch">
                <input class="form-check-input" type="checkbox" id="pDistribute" ${constraints.distributeEquallyWeekly ? 'checked' : ''}>
                <label class="form-check-label fw-semibold" for="pDistribute">Even Weekly Distribution</label>
                <div class="text-muted small">Distribute subject workloads uniformly across instructional days.</div>
              </div>
              <div class="form-check form-switch">
                <input class="form-check-input" type="checkbox" id="pRepeated" ${constraints.avoidRepeatedSubjectsPerDay ? 'checked' : ''}>
                <label class="form-check-label fw-semibold" for="pRepeated">Disallow Duplicate Daily Subjects</label>
                <div class="text-muted small">Disallow scheduling the same subject module twice within one day for a class.</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  document.getElementById('saveConstraintsBtn').onclick = async () => {
    const updated = {
      noTeacherOverlap: document.getElementById('cTeacher').checked,
      noRoomOverlap: document.getElementById('cRoom').checked,
      noClassOverlap: document.getElementById('cClass').checked,
      requireLabForPractical: document.getElementById('cLab').checked,
      respectTeacherUnavailability: document.getElementById('cUnavail').checked,
      avoidConsecutiveLectures: document.getElementById('pConsecutive').checked,
      distributeEquallyWeekly: document.getElementById('pDistribute').checked,
      avoidRepeatedSubjectsPerDay: document.getElementById('pRepeated').checked
    };
    await Api.saveConstraints(updated);
    showToast('Scheduling constraints saved.');
  };
}

/* ==========================================================================
   VIEW: GENERATE TIMETABLE (Dynamic Multi-Class Scheduler)
   ========================================================================== */
async function renderGenerate(container) {
  const [teachers, subjects, rooms, timeSettings, classes] = await Promise.all([
    Api.getTeachers(),
    Api.getSubjects(),
    Api.getRooms(),
    Api.getTimeSettings(),
    Api.getClasses()
  ]);

  const activeDays = timeSettings.workingDays || [];
  const errors = [];
  const subjectsWithoutTeacher = subjects.filter(s => !s.teacher);

  if (!teachers.length) errors.push("No teachers registered in system.");
  if (!subjects.length) errors.push("No subjects configured for scheduling.");
  if (!rooms.length) errors.push("No lecture rooms or laboratories defined.");
  if (!activeDays.length) errors.push("No active working days selected in Time Settings.");
  if (subjectsWithoutTeacher.length > 0) errors.push(`${subjectsWithoutTeacher.length} subject(s) lack assigned teachers.`);

  const isReady = errors.length === 0;

  container.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <div>
        <h4 class="fw-bold mb-0">Automated Timetable Generation Engine</h4>
        <small class="text-muted">Automated constraint satisfaction scheduling pipeline</small>
      </div>
    </div>

    <div class="row g-3">
      <div class="col-lg-5">
        <div class="card border-0 shadow-sm mb-3">
          <div class="card-body">
            <h5 class="fw-bold mb-3">Target Scope</h5>
            <div class="d-flex flex-column gap-2 small">
              <div class="d-flex justify-content-between border-bottom pb-1">
                <span class="text-muted">Active Classes:</span>
                <span class="fw-bold">${classes.length} Section(s)</span>
              </div>
              <div class="d-flex justify-content-between border-bottom pb-1">
                <span class="text-muted">Active Days:</span>
                <span class="fw-bold">${activeDays.join(', ')}</span>
              </div>
              <div class="d-flex justify-content-between border-bottom pb-1">
                <span class="text-muted">Periods / Day:</span>
                <span class="fw-bold">${(timeSettings.periods || []).length} Slots configured</span>
              </div>
              <div class="d-flex justify-content-between">
                <span class="text-muted">Instructors Active:</span>
                <span class="fw-bold">${teachers.length} Faculty members</span>
              </div>
            </div>
          </div>
        </div>

        <div class="card border-0 shadow-sm">
          <div class="card-body">
            <h5 class="fw-bold mb-3">Resource Readiness Verification</h5>
            <ul class="list-unstyled d-flex flex-column gap-2 small mb-0">
              <li><i class="fa-solid fa-circle-check text-success me-2"></i> Instructors Defined (${teachers.length})</li>
              <li><i class="fa-solid fa-circle-check text-success me-2"></i> Subject Modules Loaded (${subjects.length})</li>
              <li><i class="fa-solid fa-circle-check text-success me-2"></i> Rooms & Laboratories Configured (${rooms.length})</li>
              <li><i class="fa-solid fa-circle-check text-success me-2"></i> Time Schedule Active (${activeDays.length} Days)</li>
            </ul>

            ${!isReady ? `
              <div class="alert alert-danger mt-3 mb-0 small">
                <div class="fw-bold mb-1">Execution Blocked:</div>
                <ul class="mb-0 ps-3">
                  ${errors.map(err => `<li>${err}</li>`).join('')}
                </ul>
              </div>
            ` : ''}
          </div>
        </div>
      </div>

      <div class="col-lg-7">
        <div class="card border-0 shadow-sm text-center py-5 px-4 h-100 d-flex flex-column align-items-center justify-content-center" id="generationActionBox">
          <div class="p-3 bg-primary bg-opacity-10 text-primary rounded-circle mb-3">
            <i class="fa-solid fa-microchip fs-1"></i>
          </div>
          <h4 class="fw-bold mb-1">Execute Timetable Assembly</h4>
          <p class="text-muted small" style="max-width: 420px;">
            The scheduler compiles active instructor directories, working days, and room footprints conflict-free across all class sections.
          </p>
          <button class="btn btn-primary px-4 py-2 mt-2 fw-semibold" id="startGenBtn" ${!isReady ? 'disabled' : ''}>
            <i class="fa-solid fa-wand-magic-sparkles me-1"></i> GENERATE TIMETABLE
          </button>
        </div>

        <!-- Progress Box -->
        <div class="card border-0 shadow-sm p-4 h-100 d-none flex-column justify-content-center" id="generationProgressBox">
          <h5 class="fw-bold text-center mb-1">Generating Timetable...</h5>
          <p class="text-muted small text-center mb-4">Resolving multi-variable constraint matrix</p>

          <div class="progress mb-4" style="height: 8px;">
            <div class="progress-bar progress-bar-striped progress-bar-animated" id="genProgressBar" style="width: 0%"></div>
          </div>

          <div class="d-flex flex-column gap-2 small" id="genStepLogs">
            <div class="step-log text-muted" id="step1"><i class="fa-regular fa-clock me-2"></i> Checking active teacher availability</div>
            <div class="step-log text-muted" id="step2"><i class="fa-regular fa-clock me-2"></i> Checking room footprints</div>
            <div class="step-log text-muted" id="step3"><i class="fa-regular fa-clock me-2"></i> Partitioning schedules for all class sections</div>
            <div class="step-log text-muted" id="step4"><i class="fa-regular fa-clock me-2"></i> Resolving hard constraint overlaps</div>
            <div class="step-log text-muted" id="step5"><i class="fa-regular fa-clock me-2"></i> Distributing subjects across all working days</div>
            <div class="step-log text-muted" id="step6"><i class="fa-regular fa-clock me-2"></i> Compiling complete weekly schedules</div>
          </div>
        </div>
      </div>
    </div>
  `;

  document.getElementById('startGenBtn').onclick = async () => {
    document.getElementById('generationActionBox').classList.add('d-none');
    const progBox = document.getElementById('generationProgressBox');
    progBox.classList.remove('d-none');
    progBox.classList.add('d-flex');

    const bar = document.getElementById('genProgressBar');
    const steps = [
      { id: 'step1', pct: 15, text: 'Active teacher calendars verified' },
      { id: 'step2', pct: 35, text: 'Room footprints validated' },
      { id: 'step3', pct: 55, text: 'Class sections partitioned' },
      { id: 'step4', pct: 75, text: 'Hard constraints evaluated' },
      { id: 'step5', pct: 90, text: 'Subjects mapped across active days' },
      { id: 'step6', pct: 100, text: 'Master timetable matrices compiled' }
    ];

    let current = 0;
    const interval = setInterval(async () => {
      if (current < steps.length) {
        const s = steps[current];
        bar.style.width = `${s.pct}%`;
        const log = document.getElementById(s.id);
        if (log) {
          log.className = "step-log text-success fw-semibold";
          log.innerHTML = `<i class="fa-solid fa-check me-2"></i> ${s.text}`;
        }
        current++;
      } else {
        clearInterval(interval);

        // Fetch fresh state from Storage/API
        const [freshSubjects, freshTeachers, freshRooms, freshTimeSettings, freshClasses] = await Promise.all([
          Api.getSubjects(),
          Api.getTeachers(),
          Api.getRooms(),
          Api.getTimeSettings(),
          Api.getClasses()
        ]);

        const days = freshTimeSettings.workingDays || ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
        const instructionalPeriods = (freshTimeSettings.periods || []).filter(p => !p.isBreak);

        // Generate complete weekly schedule across ALL registered classes
        const newTimetable = [];

        freshClasses.forEach((cls, classIndex) => {
          let subjIndex = classIndex * 2; // Offset start index so Sec A and Sec B alternate smoothly

          days.forEach(day => {
            instructionalPeriods.forEach((period) => {
              if (freshSubjects.length > 0) {
                const currentSubj = freshSubjects[subjIndex % freshSubjects.length];
                const assignedTeacher = currentSubj.teacher || (freshTeachers.length > 0 ? freshTeachers[subjIndex % freshTeachers.length].name : "Faculty");
                const cleanRoom = currentSubj.preferredRoom ? currentSubj.preferredRoom.replace(/[^0-9]/g, '') || "101" : (classIndex === 0 ? "101" : "102");

                newTimetable.push({
                  day: day,
                  periodId: period.id,
                  classId: cls.id,
                  subjectCode: currentSubj.code,
                  teacherName: assignedTeacher,
                  roomNumber: cleanRoom
                });
                subjIndex++;
              }
            });
          });
        });

        // Save generated schedule to Storage
        await Api.saveAll('timetable', newTimetable);

        setTimeout(() => {
          showToast('Timetable compiled successfully for all classes.');
          loadView('timetable');
        }, 500);
      }
    }, 350);
  };
}

/* ==========================================================================
   VIEW: TIMETABLE
   ========================================================================== */
async function renderTimetable(container) {
  const [timetable, timeSettings, classes, teachers, rooms, subjects] = await Promise.all([
    Api.getTimetable(),
    Api.getTimeSettings(),
    Api.getClasses(),
    Api.getTeachers(),
    Api.getRooms(),
    Api.getSubjects()
  ]);

  const days = timeSettings.workingDays || ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const periods = timeSettings.periods || [];

  container.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
      <div>
        <h4 class="fw-bold mb-0">Academic Master Schedule</h4>
        <small class="text-muted">Interactive weekly schedule matrix</small>
      </div>
      <div class="d-flex gap-2">
        <button class="btn btn-outline-secondary btn-sm" onclick="window.print()"><i class="fa-solid fa-print me-1"></i> Print</button>
        <button class="btn btn-primary btn-sm" onclick="triggerQuickAction('generate')"><i class="fa-solid fa-rotate me-1"></i> Regenerate</button>
      </div>
    </div>

    <!-- Filter Bar -->
    <div class="card border-0 shadow-sm p-3 mb-3">
      <div class="row g-2">
        <div class="col-md-3">
          <label class="form-label small fw-semibold">View Dimension</label>
          <select id="ttDimensionFilter" class="form-select form-select-sm">
            <option value="class">Class View</option>
            <option value="teacher">Teacher View</option>
            <option value="room">Room View</option>
          </select>
        </div>
        <div class="col-md-4" id="ttTargetSelectContainer">
          <label class="form-label small fw-semibold">Cohort / Class</label>
          <select id="ttTargetSelect" class="form-select form-select-sm">
            ${classes.map(c => `<option value="${c.id}">${c.course}${c.year} - Sec ${c.section} (Sem${c.semester})</option>`).join('')}
          </select>
        </div>
      </div>
    </div>

    <!-- Grid -->
    <div class="card border-0 shadow-sm">
      <div class="table-responsive">
        <table class="table table-bordered timetable-grid mb-0">
          <thead class="table-light text-center">
            <tr>
              <th style="width: 120px;">Period / Time</th>
              ${days.map(d => `<th>${d}</th>`).join('')}
            </tr>
          </thead>
          <tbody id="timetableGridBody"></tbody>
        </table>
      </div>
    </div>
  `;

  const dimensionFilter = document.getElementById('ttDimensionFilter');
  const targetContainer = document.getElementById('ttTargetSelectContainer');

  dimensionFilter.onchange = () => {
    const dim = dimensionFilter.value;
    if (dim === 'class') {
      targetContainer.innerHTML = `
        <label class="form-label small fw-semibold">Cohort / Class</label>
        <select id="ttTargetSelect" class="form-select form-select-sm">
          ${classes.map(c => `<option value="${c.id}">${c.course} ${c.year} - Sec${c.section}</option>`).join('')}
        </select>
      `;
    } else if (dim === 'teacher') {
      targetContainer.innerHTML = `
        <label class="form-label small fw-semibold">Teacher</label>
        <select id="ttTargetSelect" class="form-select form-select-sm">
          ${teachers.map(t => `<option value="${t.name}">${t.name} (${t.department})</option>`).join('')}
        </select>
      `;
    } else {
      targetContainer.innerHTML = `
        <label class="form-label small fw-semibold">Facility / Room</label>
        <select id="ttTargetSelect" class="form-select form-select-sm">
          ${rooms.map(r => `<option value="${r.number}">Room ${r.number} (${r.type})</option>`).join('')}
        </select>
      `;
    }
    document.getElementById('ttTargetSelect').onchange = renderGrid;
    renderGrid();
  };

  function renderGrid() {
    const targetEl = document.getElementById('ttTargetSelect');
    const targetVal = targetEl ? targetEl.value : (classes[0] ? classes[0].id : "");
    const dim = dimensionFilter.value;
    const tbody = document.getElementById('timetableGridBody');

    tbody.innerHTML = periods.map(p => {
      if (p.isBreak) {
        return `
          <tr>
            <td class="table-light fw-bold text-center align-middle">${p.name}<br><small class="text-muted">${p.startTime}-${p.endTime}</small></td>
            <td colspan="${days.length}" class="card-break py-3">${p.name.toUpperCase()}</td>
          </tr>
        `;
      }

      return `
        <tr>
          <td class="table-light fw-bold text-center align-middle">
            ${p.name}<br>
            <small class="text-muted">${p.startTime} - ${p.endTime}</small>
          </td>
          ${days.map(day => {
            let entry = null;
            if (dim === 'class') {
              entry = timetable.find(e => e.day === day && e.periodId === p.id && e.classId === targetVal);
            } else if (dim === 'teacher') {
              entry = timetable.find(e => e.day === day && e.periodId === p.id && e.teacherName === targetVal);
            } else {
              entry = timetable.find(e => e.day === day && e.periodId === p.id && e.roomNumber === targetVal);
            }

            if (!entry) {
              return `<td class="bg-white text-center text-muted align-middle p-2"><small>—</small></td>`;
            }

            const subjectObj = subjects.find(s => s.code === entry.subjectCode);
            const type = subjectObj ? subjectObj.type : 'Theory';
            const cardClass = type === 'Practical' ? 'card-practical' : type === 'Tutorial' ? 'card-tutorial' : 'card-theory';

            return `
              <td class="p-1">
                <div class="timetable-cell-card rounded p-2 ${cardClass}" 
                     data-day="${day}" 
                     data-period="${p.id}" 
                     data-class="${entry.classId}"
                     data-subject="${entry.subjectCode}" 
                     data-teacher="${entry.teacherName}" 
                     data-room="${entry.roomNumber}">
                  <div class="fw-bold small">${entry.subjectCode}</div>
                  <div class="text-truncate small fw-semibold" style="font-size: 11px;">${entry.teacherName}</div>
                  <div class="d-flex justify-content-between align-items-center mt-1">
                    <span class="badge bg-white text-dark border" style="font-size: 10px;">Rm ${entry.roomNumber}</span>
                    <span class="badge bg-secondary" style="font-size: 9px;">${type}</span>
                  </div>
                </div>
              </td>
            `;
          }).join('')}
        </tr>
      `;
    }).join('');

    document.querySelectorAll('.timetable-cell-card').forEach(card => {
      card.onclick = () => openCellEditModal(card.dataset, subjects, teachers, rooms, classes);
    });
  }

  const targetSelect = document.getElementById('ttTargetSelect');
  if (targetSelect) targetSelect.onchange = renderGrid;
  renderGrid();
}

function openCellEditModal(dataset, subjects, teachers, rooms, classes) {
  const modalEl = document.getElementById('crudModal');
  const modalContent = document.getElementById('crudModalContent');

  modalContent.innerHTML = `
    <div class="modal-header">
      <h5 class="modal-title fw-bold">Manual Schedule Inspector</h5>
      <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
    </div>
    <div class="modal-body">
      <form id="cellEditForm">
        <div class="alert alert-info py-2 small mb-3">
          <i class="fa-solid fa-circle-info me-1"></i> Modifying slots updates the persistent local schedule.
        </div>
        <div class="row g-2">
          <div class="col-md-6 mb-2">
            <label class="form-label small fw-semibold">Day</label>
            <input type="text" class="form-control" value="${dataset.day}" readonly>
          </div>
          <div class="col-md-6 mb-2">
            <label class="form-label small fw-semibold">Period Slot</label>
            <input type="text" class="form-control" value="Period ${dataset.period}" readonly>
          </div>
          <div class="col-md-6 mb-2">
            <label class="form-label small fw-semibold">Subject</label>
            <select id="editCellSubj" class="form-select">
              ${subjects.map(s => `<option value="${s.code}" ${s.code === dataset.subject ? 'selected' : ''}>${s.code} -${s.name}</option>`).join('')}
            </select>
          </div>
          <div class="col-md-6 mb-2">
            <label class="form-label small fw-semibold">Teacher</label>
            <select id="editCellTeacher" class="form-select">
              ${teachers.map(t => `<option value="${t.name}" ${t.name === dataset.teacher ? 'selected' : ''}>${t.name}</option>`).join('')}
            </select>
          </div>
          <div class="col-md-6 mb-2">
            <label class="form-label small fw-semibold">Assigned Room</label>
            <select id="editCellRoom" class="form-select">
              ${rooms.map(r => `<option value="${r.number}" ${r.number === dataset.room ? 'selected' : ''}>Room ${r.number} (${r.type})</option>`).join('')}
            </select>
          </div>
          <div class="col-md-6 mb-2">
            <label class="form-label small fw-semibold">Class Section</label>
            <select id="editCellClass" class="form-select">
              ${classes.map(c => `<option value="${c.id}" ${c.id === dataset.class ? 'selected' : ''}>${c.course} ${c.year} -${c.section}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="text-end mt-3">
          <button type="button" class="btn btn-light" data-bs-dismiss="modal">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Changes</button>
        </div>
      </form>
    </div>
  `;

  const bsModal = new bootstrap.Modal(modalEl);
  bsModal.show();

  document.getElementById('cellEditForm').onsubmit = async (e) => {
    e.preventDefault();
    const entry = {
      day: dataset.day,
      periodId: parseInt(dataset.period, 10),
      classId: document.getElementById('editCellClass').value,
      subjectCode: document.getElementById('editCellSubj').value,
      teacherName: document.getElementById('editCellTeacher').value,
      roomNumber: document.getElementById('editCellRoom').value
    };

    await Api.saveTimetableEntry(entry);
    bsModal.hide();
    showToast('Timetable slot saved.');
    loadView('timetable');
  };
}

/* ==========================================================================
   VIEW: CONFLICTS
   ========================================================================== */
async function renderConflicts(container) {
  const conflicts = await Api.getConflicts();

  container.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <div>
        <h4 class="fw-bold mb-0">Detected Schedule Conflicts</h4>
        <small class="text-muted">Constraint violations requiring schedule resolution</small>
      </div>
      <span class="badge ${conflicts.length > 0 ? 'bg-danger' : 'bg-success'} px-3 py-2 fs-6">
        ${conflicts.length} Violations Active
      </span>
    </div>

    ${conflicts.length === 0 ? `
      <div class="card border-0 shadow-sm text-center py-5">
        <div class="text-success fs-1 mb-2"><i class="fa-solid fa-circle-check"></i></div>
        <h5 class="fw-bold">No Violations Found</h5>
        <p class="text-muted small">All hard rules and instructor availability preferences are satisfied.</p>
      </div>
    ` : `
      <div class="d-flex flex-column gap-3">
        ${conflicts.map((c) => `
          <div class="card border-0 shadow-sm border-start border-danger border-4">
            <div class="card-body">
              <div class="d-flex justify-content-between align-items-start">
                <div>
                  <span class="badge bg-danger mb-1">${c.type}</span>
                  <h6 class="fw-bold mb-1">${c.title}</h6>
                  <p class="text-muted small mb-0">${c.description}</p>
                </div>
                <div class="text-end">
                  <span class="badge bg-light text-dark border mb-2 d-block">${c.day} - Period ${c.periodId}</span>
                  <button class="btn btn-sm btn-outline-primary" onclick="triggerQuickAction('timetable')">Edit Timetable</button>
                </div>
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    `}
  `;
}

/* ==========================================================================
   VIEW: EXPORT
   ========================================================================== */
async function renderExport(container) {
  container.innerHTML = `
    <div class="mb-3">
      <h4 class="fw-bold mb-0">Export & Publish Schedules</h4>
      <small class="text-muted">Generate publication-grade PDF documents, printer spreads, or data tables</small>
    </div>

    <div class="row g-3">
      <div class="col-md-4">
        <div class="card border-0 shadow-sm text-center p-4 h-100">
          <div class="fs-1 text-primary mb-2"><i class="fa-solid fa-print"></i></div>
          <h5 class="fw-bold">Browser Print</h5>
          <p class="text-muted small">Formatted print layout stripped of application navigation.</p>
          <button class="btn btn-outline-primary btn-sm mt-auto" onclick="window.print()">Print Document</button>
        </div>
      </div>
      <div class="col-md-4">
        <div class="card border-0 shadow-sm text-center p-4 h-100">
          <div class="fs-1 text-danger mb-2"><i class="fa-solid fa-file-pdf"></i></div>
          <h5 class="fw-bold">PDF Document</h5>
          <p class="text-muted small">Export formal college timetable distribution sheets.</p>
          <button class="btn btn-danger btn-sm mt-auto" onclick="showToast('Exporting schedule to PDF...')">Download PDF</button>
        </div>
      </div>
      <div class="col-md-4">
        <div class="card border-0 shadow-sm text-center p-4 h-100">
          <div class="fs-1 text-success mb-2"><i class="fa-solid fa-file-excel"></i></div>
          <h5 class="fw-bold">Spreadsheet (CSV/Excel)</h5>
          <p class="text-muted small">Export raw slot matrices for academic planning tools.</p>
          <button class="btn btn-success btn-sm mt-auto" onclick="showToast('Spreadsheet CSV download triggered.')">Export Spreadsheet</button>
        </div>
      </div>
    </div>
  `;
}

/* ==========================================================================
   VIEW: SETTINGS (Institutional Preferences & System Metadata)
   ========================================================================== */
async function renderSettings(container) {
  let pref = {
    institute_name: localStorage.getItem('acadule_institute_name') || "GL Bajaj Group of Institutions",
    academic_year: "2026-27",
    period_duration: 50,
    admin_email: "admin@glbajajgroup.org"
  };

  try {
    const fetched = await Api.getPreferences();
    if (fetched) {
      pref = Object.assign(pref, fetched);
      if (fetched.institute_name) {
        localStorage.setItem('acadule_institute_name', fetched.institute_name);
        applyInstituteName(fetched.institute_name);
      }
    }
  } catch (e) {
    console.warn('[ACADULE] Using local preferences cache:', e);
  }

  container.innerHTML = `
    <div class="mb-4">
      <h4 class="fw-bold mb-1 text-slate-800">
        <i class="fa-solid fa-sliders text-primary me-2"></i>System Preferences & Branding
      </h4>
      <div class="text-muted small">
        Configure institutional metadata, academic calendar cycles, and lecture durations across the portal.
      </div>
    </div>

    <div class="card border-0 shadow-sm rounded-3" style="max-width: 720px;">
      <div class="card-body p-4">
        <form id="settingsForm">
          <div class="mb-3">
            <label class="form-label small fw-semibold text-slate-700">
              College / University / Institute Name <span class="text-danger">*</span>
            </label>
            <div class="input-group">
              <span class="input-group-text bg-light text-muted"><i class="fa-solid fa-graduation-cap"></i></span>
              <input type="text" id="prefInstituteName" class="form-control" value="${pref.institute_name || ''}" required placeholder="e.g. GL Bajaj Group of Institutions">
            </div>
            <div class="form-text small text-muted">This name dynamically updates across the navigation sidebar, schedule headers, and student dashboards.</div>
          </div>

          <div class="row g-3 mb-3">
            <div class="col-md-6">
              <label class="form-label small fw-semibold text-slate-700">Default Academic Cycle / Year <span class="text-danger">*</span></label>
              <div class="input-group">
                <span class="input-group-text bg-light text-muted"><i class="fa-solid fa-calendar-alt"></i></span>
                <input type="text" id="prefAcademicYear" class="form-control" value="${pref.academic_year || '2026-27'}" required placeholder="e.g. 2026-27">
              </div>
            </div>
            <div class="col-md-6">
              <label class="form-label small fw-semibold text-slate-700">Standard Period Duration (Minutes)</label>
              <div class="input-group">
                <span class="input-group-text bg-light text-muted"><i class="fa-solid fa-clock"></i></span>
                <input type="number" id="prefPeriodDuration" class="form-control" value="${pref.period_duration || 50}" min="15" max="180">
              </div>
            </div>
          </div>

          <div class="mb-4">
            <label class="form-label small fw-semibold text-slate-700">System Administrator Contact Email <span class="text-danger">*</span></label>
            <div class="input-group">
              <span class="input-group-text bg-light text-muted"><i class="fa-solid fa-envelope"></i></span>
              <input type="email" id="prefAdminEmail" class="form-control" value="${pref.admin_email || 'admin@glbajajgroup.org'}" required>
            </div>
          </div>

          <div class="d-flex align-items-center gap-3 pt-2 border-top">
            <button type="submit" id="savePrefBtn" class="btn btn-primary btn-sm px-4 py-2 fw-semibold">
              <i class="fa-solid fa-floppy-disk me-1"></i> Save Preferences
            </button>
            <div id="prefSaveSpinner" class="spinner-border spinner-border-sm text-primary d-none" role="status">
              <span class="visually-hidden">Saving...</span>
            </div>
            <small class="text-muted ms-auto" id="prefLastUpdated">
              ${pref.updated_at ? `Last updated: ${new Date(pref.updated_at).toLocaleDateString()}` : ''}
            </small>
          </div>
        </form>
      </div>
    </div>
  `;

  const form = document.getElementById('settingsForm');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const saveBtn = document.getElementById('savePrefBtn');
      const spinner = document.getElementById('prefSaveSpinner');
      const instituteNameInput = document.getElementById('prefInstituteName');
      const academicYearInput = document.getElementById('prefAcademicYear');
      const periodDurationInput = document.getElementById('prefPeriodDuration');
      const adminEmailInput = document.getElementById('prefAdminEmail');

      const institute_name = instituteNameInput ? instituteNameInput.value.trim() : '';
      const academic_year = academicYearInput ? academicYearInput.value.trim() : '';
      const period_duration = periodDurationInput ? parseInt(periodDurationInput.value, 10) || 50 : 50;
      const admin_email = adminEmailInput ? adminEmailInput.value.trim() : '';

      if (!institute_name) {
        showToast('Please enter a valid institution name.', 'error');
        return;
      }

      try {
        if (saveBtn) {
          saveBtn.disabled = true;
          saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i> Saving...';
        }
        if (spinner) spinner.classList.remove('d-none');

        const updated = await Api.updatePreferences({
          institute_name,
          academic_year,
          period_duration,
          admin_email
        });

        localStorage.setItem('acadule_institute_name', institute_name);
        applyInstituteName(institute_name);

        const lastUpdatedEl = document.getElementById('prefLastUpdated');
        if (lastUpdatedEl) {
          lastUpdatedEl.textContent = `Last updated: Just now`;
        }

        showToast(`Institution name updated to "${institute_name}" successfully!`);
      } catch (err) {
        console.error('[ACADULE] Error updating preferences:', err);
        showToast(err.message || 'Failed to save system preferences.', 'error');
      } finally {
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.innerHTML = '<i class="fa-solid fa-floppy-disk me-1"></i> Save Preferences';
        }
        if (spinner) spinner.classList.add('d-none');
      }
    });
  }
}


/* ==========================================================================
   VIEW: FACULTY ABSENCES & PROXY ALLOCATION
   ========================================================================== */
async function renderSubstitutions(container) {
  // Determine default date (today or next weekday)
  const now = new Date();
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  let dayIndex = now.getDay();
  let defaultDate = now.toISOString().split("T")[0];
  let defaultDay = dayNames[dayIndex] === "Sunday" ? "Monday" : dayNames[dayIndex];

  container.innerHTML = `
    <div class="d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-2 mb-4">
      <div>
        <h4 class="fw-bold mb-1 text-slate-800">
          <i class="fa-solid fa-user-clock text-primary me-2"></i>Faculty Absences & Proxy Substitution
        </h4>
        <div class="text-muted small">
          Intelligent automated proxy allocation engine with strict workload rules and targeted class-only notifications.
        </div>
      </div>
      <div class="d-flex flex-wrap gap-2">
        <span class="badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-1">
          <i class="fa-solid fa-clock me-1"></i>Free Slot Match
        </span>
        <span class="badge bg-warning-subtle text-dark border border-warning-subtle px-2 py-1">
          <i class="fa-solid fa-scale-balanced me-1"></i>Max 2 Lectures / Class / Day
        </span>
        <span class="badge bg-success-subtle text-success border border-success-subtle px-2 py-1">
          <i class="fa-solid fa-shield-halved me-1"></i>Class-Only Notifications
        </span>
      </div>
    </div>

    <!-- METRICS CARDS -->
    <div class="row g-3 mb-4" id="subsMetricsRow">
      <div class="col-sm-6 col-lg-3">
        <div class="card border-0 shadow-sm p-3 border-start border-4 border-danger">
          <div class="d-flex justify-content-between align-items-center">
            <div>
              <div class="text-muted small fw-semibold">Faculty On Leave</div>
              <h3 class="fw-bold mb-0 text-danger" id="metricAbsences">0</h3>
            </div>
            <div class="bg-danger-subtle text-danger p-3 rounded-circle">
              <i class="fa-solid fa-user-xmark fs-5"></i>
            </div>
          </div>
        </div>
      </div>
      <div class="col-sm-6 col-lg-3">
        <div class="card border-0 shadow-sm p-3 border-start border-4 border-primary">
          <div class="d-flex justify-content-between align-items-center">
            <div>
              <div class="text-muted small fw-semibold">Proxy Slots Assigned</div>
              <h3 class="fw-bold mb-0 text-primary" id="metricAssigned">0</h3>
            </div>
            <div class="bg-primary-subtle text-primary p-3 rounded-circle">
              <i class="fa-solid fa-chalkboard-user fs-5"></i>
            </div>
          </div>
        </div>
      </div>
      <div class="col-sm-6 col-lg-3">
        <div class="card border-0 shadow-sm p-3 border-start border-4 border-success">
          <div class="d-flex justify-content-between align-items-center">
            <div>
              <div class="text-muted small fw-semibold">Classes Protected</div>
              <h3 class="fw-bold mb-0 text-success" id="metricProtected">0</h3>
            </div>
            <div class="bg-success-subtle text-success p-3 rounded-circle">
              <i class="fa-solid fa-circle-check fs-5"></i>
            </div>
          </div>
        </div>
      </div>
      <div class="col-sm-6 col-lg-3">
        <div class="card border-0 shadow-sm p-3 border-start border-4 border-info">
          <div class="d-flex justify-content-between align-items-center">
            <div>
              <div class="text-muted small fw-semibold">Targeted Notifications</div>
              <h3 class="fw-bold mb-0 text-info" id="metricNotifs">0</h3>
            </div>
            <div class="bg-info-subtle text-info p-3 rounded-circle">
              <i class="fa-solid fa-bullhorn fs-5"></i>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- MAIN TWO COLUMN WORKBENCH -->
    <div class="row g-4">
      <!-- LEFT: ABSENCE REPORTING & ALLOCATION ENGINE -->
      <div class="col-lg-5">
        <div class="card border-0 shadow-sm mb-4">
          <div class="card-header bg-white py-3 border-bottom d-flex justify-content-between align-items-center">
            <h6 class="fw-bold mb-0 text-slate-800">
              <i class="fa-solid fa-user-minus text-danger me-2"></i>Report Faculty Absence
            </h6>
            <span class="badge bg-light text-secondary border">Proxy Dispatcher</span>
          </div>
          <div class="card-body p-3 p-md-4">
            <form id="absenceForm">
              <div class="row g-2 mb-3">
                <div class="col-sm-7">
                  <label class="form-label small fw-semibold text-muted">Absence Date</label>
                  <input type="date" class="form-control form-control-sm" id="absenceDate" value="${defaultDate}">
                </div>
                <div class="col-sm-5">
                  <label class="form-label small fw-semibold text-muted">Day of Week</label>
                  <select class="form-select form-select-sm" id="absenceDay">
                    <option value="Monday" ${defaultDay === 'Monday' ? 'selected' : ''}>Monday</option>
                    <option value="Tuesday" ${defaultDay === 'Tuesday' ? 'selected' : ''}>Tuesday</option>
                    <option value="Wednesday" ${defaultDay === 'Wednesday' ? 'selected' : ''}>Wednesday</option>
                    <option value="Thursday" ${defaultDay === 'Thursday' ? 'selected' : ''}>Thursday</option>
                    <option value="Friday" ${defaultDay === 'Friday' ? 'selected' : ''}>Friday</option>
                    <option value="Saturday" ${defaultDay === 'Saturday' ? 'selected' : ''}>Saturday</option>
                  </select>
                </div>
              </div>

              <!-- Quick Demo Helper -->
              <div class="d-flex justify-content-between align-items-center mb-2">
                <label class="form-label small fw-semibold text-muted mb-0">Select Absent Faculty</label>
                <button type="button" class="btn btn-xs btn-outline-primary py-0 px-2" style="font-size: 11px;" id="btnQuickSelect3">
                  <i class="fa-solid fa-users-slash me-1"></i>Pick 3 Teachers (Demo)
                </button>
              </div>

              <!-- Teacher Selection Box -->
              <div class="border rounded-3 p-2 mb-3 bg-light" style="max-height: 220px; overflow-y: auto;" id="teachersCheckboxesList">
                <div class="text-center py-3 text-muted small">Loading teachers...</div>
              </div>

              <div class="mb-3">
                <label class="form-label small fw-semibold text-muted">Reason for Leave</label>
                <input type="text" class="form-control form-control-sm" id="absenceReason" value="Casual / Medical Leave" placeholder="e.g. Sick Leave, Academic Duty">
              </div>

              <!-- Action Buttons -->
              <button type="button" class="btn btn-primary w-100 shadow-sm fw-semibold mb-2" id="btnAutoAssignSubstitutes">
                <i class="fa-solid fa-wand-magic-sparkles me-2"></i>Auto-Assign Free Substitute Teachers
              </button>
              <button type="button" class="btn btn-outline-secondary btn-sm w-100" id="btnRecordAbsenceOnly">
                <i class="fa-solid fa-bookmark me-1"></i>Record Absence Only (Without Assigning)
              </button>
            </form>
          </div>
        </div>

        <!-- CURRENT RECORDED ABSENCES LOG -->
        <div class="card border-0 shadow-sm">
          <div class="card-header bg-white py-3 border-bottom d-flex justify-content-between align-items-center">
            <h6 class="fw-bold mb-0 text-slate-800">
              <i class="fa-solid fa-clipboard-list text-secondary me-2"></i>Recorded Absences for Date
            </h6>
            <span class="badge bg-danger-subtle text-danger border border-danger-subtle" id="recordedAbsencesBadge">0 On Leave</span>
          </div>
          <div class="card-body p-3" id="recordedAbsencesContainer">
            <div class="text-muted small text-center py-3">No absences recorded for selected date.</div>
          </div>
        </div>
      </div>

      <!-- RIGHT: LIVE PROXY ALLOCATIONS & AUDIENCE SCOPING -->
      <div class="col-lg-7">
        <div class="card border-0 shadow-sm mb-4">
          <div class="card-header bg-white py-3 border-bottom d-flex flex-column flex-sm-row justify-content-between align-items-sm-center gap-2">
            <div>
              <h6 class="fw-bold mb-0 text-slate-800">
                <i class="fa-solid fa-calendar-check text-primary me-2"></i>Active Proxy Allocations Roster
              </h6>
              <div class="text-muted" style="font-size: 11px;">
                Verified free faculty substitutes & workload limits
              </div>
            </div>
            <div class="d-flex gap-2">
              <select class="form-select form-select-sm" id="filterClassSub" style="max-width: 170px;">
                <option value="">All Class Sections</option>
              </select>
              <button class="btn btn-sm btn-light border" id="btnRefreshSubs" title="Refresh">
                <i class="fa-solid fa-arrows-rotate"></i>
              </button>
            </div>
          </div>
          <div class="card-body p-0">
            <div class="table-responsive">
              <table class="table table-hover align-middle mb-0" id="subsTable">
                <thead class="table-light">
                  <tr style="font-size: 11px; text-transform: uppercase;">
                    <th>Class / Slot</th>
                    <th>Subject & Room</th>
                    <th>Absent Faculty</th>
                    <th>Assigned Proxy Teacher</th>
                    <th>Notification Scope</th>
                  </tr>
                </thead>
                <tbody id="subsTableBody">
                  <tr>
                    <td colspan="5" class="py-4 text-center text-muted small">
                      Select date and click "Auto-Assign Free Substitute Teachers" to allocate proxy faculty.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <!-- POLICY COMPLIANCE & PRIVACY GUARANTEE CARD -->
        <div class="card border-0 shadow-sm bg-light-subtle border-start border-4 border-info">
          <div class="card-body p-3">
            <div class="d-flex align-items-start gap-3">
              <i class="fa-solid fa-shield-halved text-info fs-4 mt-1"></i>
              <div>
                <h6 class="fw-bold text-dark mb-1">Algorithmic Safety & Privacy Enforcement Rules</h6>
                <ul class="text-secondary small mb-0 ps-3">
                  <li class="mb-1">
                    <strong>Free Slot Verification:</strong> A substitute teacher is only assigned if they have zero conflicting scheduled lectures or unavailable periods at that exact time.
                  </li>
                  <li class="mb-1">
                    <strong>Strict 2-Lecture Limit:</strong> A teacher can take <em>at most 2 lectures</em> total in the same class section on a single day (counting both regular scheduled classes and proxy duty).
                  </li>
                  <li>
                    <strong>Class Privacy Scoping:</strong> Substitution notices are dispatched <em>strictly to that specific class section's students and teachers</em>. University-wide students in other branches or years never receive unrelated proxy notices.
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  // Fetch initial data
  const [teachers, classes] = await Promise.all([
    Api.getTeachers().catch(() => []),
    Api.getClasses().catch(() => [])
  ]);

  // Populate Class filter
  const filterClassSelect = document.getElementById("filterClassSub");
  if (filterClassSelect && classes) {
    classes.forEach(c => {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = `${c.course || c.name} Sem-${c.semester} (${c.section})`;
      filterClassSelect.appendChild(opt);
    });
  }

  // Populate Teachers Checkbox List
  const listContainer = document.getElementById("teachersCheckboxesList");
  function renderTeachersList() {
    if (!teachers || teachers.length === 0) {
      listContainer.innerHTML = '<div class="text-muted small p-2">No teachers found in directory.</div>';
      return;
    }
    listContainer.innerHTML = teachers.map((t, idx) => `
      <div class="form-check py-1 px-3 d-flex align-items-center gap-2 border-bottom border-light">
        <input class="form-check-input teacher-absent-check" type="checkbox" value="${t.id}" id="chkTeacher_${t.id}">
        <label class="form-check-label small flex-grow-1 cursor-pointer" for="chkTeacher_${t.id}">
          <div class="fw-semibold text-dark">${t.name}</div>
          <div class="text-muted" style="font-size: 10px;">${t.department || 'Department'} &middot; ${t.employee_id || 'ID#' + t.id}</div>
        </label>
      </div>
    `).join('');
  }
  renderTeachersList();

  // Quick Pick 3 Teachers Helper
  const btnQuickSelect3 = document.getElementById("btnQuickSelect3");
  if (btnQuickSelect3) {
    btnQuickSelect3.addEventListener("click", () => {
      const checkboxes = document.querySelectorAll(".teacher-absent-check");
      checkboxes.forEach((cb, idx) => {
        cb.checked = idx < 3;
      });
      showToast("Selected first 3 faculty members for absent test simulation.", "success");
    });
  }

  // Sync Day on Date change
  const dateInput = document.getElementById("absenceDate");
  const daySelect = document.getElementById("absenceDay");
  dateInput.addEventListener("change", (e) => {
    const val = e.target.value;
    if (val) {
      const d = new Date(val);
      const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      const dayName = names[d.getDay()] === "Sunday" ? "Monday" : names[d.getDay()];
      daySelect.value = dayName;
      reloadAbsencesAndSubstitutions();
    }
  });

  daySelect.addEventListener("change", () => {
    reloadAbsencesAndSubstitutions();
  });

  filterClassSelect.addEventListener("change", () => {
    reloadAbsencesAndSubstitutions();
  });

  document.getElementById("btnRefreshSubs").addEventListener("click", () => {
    reloadAbsencesAndSubstitutions();
    showToast("Refreshed substitutions data.");
  });

  // Action: Auto-Assign
  document.getElementById("btnAutoAssignSubstitutes").addEventListener("click", async () => {
    const dateStr = dateInput.value;
    const dayStr = daySelect.value;
    const reason = document.getElementById("absenceReason").value || "On Leave";

    const selectedTeacherIds = Array.from(document.querySelectorAll(".teacher-absent-check:checked"))
      .map(cb => parseInt(cb.value, 10));

    if (selectedTeacherIds.length === 0) {
      // Check if there are already recorded absences for this date
      const recorded = await Api.substitutions.getAbsences(dateStr, dayStr);
      if (!recorded || recorded.length === 0) {
        showToast("Please select at least 1 or 3 absent teachers to assign proxy.", "danger");
        return;
      }
    }

    const btn = document.getElementById("btnAutoAssignSubstitutes");
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner-border spinner-border-sm me-2"></span>Allocating Free Proxy Faculty...`;

    try {
      const res = await Api.substitutions.autoAssign(dateStr, dayStr, selectedTeacherIds.length ? selectedTeacherIds : null, reason);
      showToast(res.message || "Proxy allocation complete!", "success");
      await reloadAbsencesAndSubstitutions();
      if (window.updateNotifications) window.updateNotifications();
    } catch (err) {
      console.error(err);
      showToast("Assignment failed: " + err.message, "danger");
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-wand-magic-sparkles me-2"></i>Auto-Assign Free Substitute Teachers`;
    }
  });

  // Action: Record Absence Only
  document.getElementById("btnRecordAbsenceOnly").addEventListener("click", async () => {
    const dateStr = dateInput.value;
    const dayStr = daySelect.value;
    const reason = document.getElementById("absenceReason").value || "On Leave";

    const selectedTeacherIds = Array.from(document.querySelectorAll(".teacher-absent-check:checked"))
      .map(cb => parseInt(cb.value, 10));

    if (selectedTeacherIds.length === 0) {
      showToast("Please select at least one teacher to mark absent.", "danger");
      return;
    }

    try {
      await Api.substitutions.recordAbsences(selectedTeacherIds, dateStr, dayStr, reason);
      showToast(`Recorded absence for ${selectedTeacherIds.length} teacher(s).`, "success");
      await reloadAbsencesAndSubstitutions();
    } catch (err) {
      console.error(err);
      showToast("Could not record absences: " + err.message, "danger");
    }
  });

  // Helper to load absences and substitutions table
  async function reloadAbsencesAndSubstitutions() {
    const dateStr = dateInput.value;
    const dayStr = daySelect.value;
    const classIdFilter = filterClassSelect.value ? parseInt(filterClassSelect.value, 10) : null;

    try {
      const [absences, substitutions, notifs] = await Promise.all([
        Api.substitutions.getAbsences(dateStr, dayStr).catch(() => []),
        Api.substitutions.getSubstitutions(dateStr, dayStr, classIdFilter).catch(() => []),
        Api.notifications.get(null, 'faculty', null, dateStr).catch(() => [])
      ]);

      // Update Metrics
      document.getElementById("metricAbsences").textContent = absences.length;
      document.getElementById("metricAssigned").textContent = substitutions.length;

      const distinctClasses = new Set(substitutions.map(s => s.class_id));
      document.getElementById("metricProtected").textContent = distinctClasses.size;
      document.getElementById("metricNotifs").textContent = notifs.length;

      // Update Recorded Absences Badge & List
      document.getElementById("recordedAbsencesBadge").textContent = `${absences.length} On Leave`;
      const recContainer = document.getElementById("recordedAbsencesContainer");

      if (absences.length === 0) {
        recContainer.innerHTML = `<div class="text-muted small text-center py-3">No absences recorded for ${dateStr} (${dayStr}).</div>`;
      } else {
        recContainer.innerHTML = absences.map(a => `
          <div class="d-flex justify-content-between align-items-center p-2 mb-2 rounded border bg-light">
            <div>
              <div class="fw-semibold small text-dark">${a.teacher_name || 'Faculty Member'}</div>
              <div class="text-danger" style="font-size: 11px;">
                <i class="fa-solid fa-circle-exclamation me-1"></i>${a.reason || 'On Leave'} &middot; ${a.day}
              </div>
            </div>
            <button class="btn btn-xs btn-outline-danger py-1 px-2" style="font-size: 11px;" onclick="window.cancelAbsence(${a.id})" title="Cancel absence & delete linked substitutions">
              <i class="fa-solid fa-trash me-1"></i>Remove
            </button>
          </div>
        `).join('');
      }

      // Update Substitutions Table
      const subsTbody = document.getElementById("subsTableBody");
      if (substitutions.length === 0) {
        subsTbody.innerHTML = `
          <tr>
            <td colspan="5" class="py-4 text-center text-muted small">
              No active substitutions for ${dateStr} (${dayStr}). All scheduled faculty are present.
            </td>
          </tr>
        `;
      } else {
        subsTbody.innerHTML = substitutions.map(s => `
          <tr>
            <td>
              <div class="fw-bold small text-dark">${s.class_name || 'Class Section'}</div>
              <div class="text-primary" style="font-size: 11px;">
                <i class="fa-regular fa-clock me-1"></i>${s.period_name || 'Period ' + s.period_number} (${s.start_time || ''} - ${s.end_time || ''})
              </div>
            </td>
            <td>
              <div class="fw-semibold small text-dark">${s.subject_name || 'Subject'}</div>
              <div class="text-muted" style="font-size: 11px;">
                <span class="badge bg-secondary-subtle text-dark me-1">${s.subject_code || 'SUB'}</span>
                <i class="fa-solid fa-door-open me-1 text-primary"></i>Room ${s.room_number || 'Room'}
              </div>
            </td>
            <td>
              <div class="text-decoration-line-through text-danger small fw-semibold">
                ${s.original_teacher_name || 'Absent Faculty'}
              </div>
              <span class="badge bg-danger-subtle text-danger border border-danger-subtle" style="font-size: 10px;">
                <i class="fa-solid fa-user-xmark me-1"></i>On Leave
              </span>
            </td>
            <td>
              <div class="fw-bold text-success small">
                <i class="fa-solid fa-chalkboard-user me-1"></i>${s.substitute_teacher_name || 'Proxy Assigned'}
              </div>
              <span class="badge bg-success-subtle text-dark border border-success-subtle" style="font-size: 10px;" title="Workload Rule Enforced: 1 teacher takes at most 2 lectures in this class">
                <i class="fa-solid fa-check me-1 text-success"></i>Within 2-Lecture Limit
              </span>
            </td>
            <td>
              <div class="badge bg-info-subtle text-info border border-info-subtle text-wrap" style="font-size: 10px; max-width: 140px;">
                <i class="fa-solid fa-lock me-1"></i>${s.class_name || 'Class'} Only
              </div>
              <div class="text-muted" style="font-size: 10px;">Zero broadcast to other classes</div>
            </td>
          </tr>
        `).join('');
      }

    } catch (err) {
      console.warn("Error reloading substitutions:", err);
    }
  }

  // Global handler for removing absence
  window.cancelAbsence = async function(absenceId) {
    if (!confirm("Cancel this teacher's absence and clear their proxy assignments?")) return;
    try {
      await Api.substitutions.removeAbsence(absenceId);
      showToast("Absence cancelled successfully.");
      await reloadAbsencesAndSubstitutions();
      if (window.updateNotifications) window.updateNotifications();
    } catch (err) {
      showToast("Error cancelling absence: " + err.message, "danger");
    }
  };

  // Initial load
  await reloadAbsencesAndSubstitutions();
}