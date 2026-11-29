/**
 * ACADULE - User Profile Management Module (profile.js)
 * Enables Students, Faculty, and Administrators to:
 *   1. View profile details (Name, College Email, Roll/Employee ID, Role).
 *   2. Change profile image / avatar (client-side compression & persistent storage).
 *   3. Change full name.
 *   4. Change account password with secure verification.
 */

(function () {
  'use strict';

  // ── Inject Profile Modal into DOM ──────────────────────────────────────────
  function ensureProfileModal() {
    if (document.getElementById('acaduleProfileModal')) return;

    const modalHtml = `
    <div class="modal fade" id="acaduleProfileModal" tabindex="-1" aria-labelledby="profileModalTitle" aria-hidden="true">
      <div class="modal-dialog modal-dialog-centered modal-md">
        <div class="modal-content border-0 shadow-lg rounded-4 overflow-hidden">
          
          <!-- Modal Header -->
          <div class="modal-header bg-primary text-white p-4 border-0 position-relative" style="background: linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%) !important;">
            <div class="d-flex align-items-center gap-3">
              <div class="position-relative">
                <div id="modalAvatarPreview" class="avatar rounded-circle border border-2 border-white d-flex align-items-center justify-content-center fw-bold bg-white text-primary shadow-sm overflow-hidden" style="width: 64px; height: 64px; font-size: 24px;">
                  U
                </div>
                <label for="profileImageInput" class="position-absolute bottom-0 end-0 bg-white text-primary rounded-circle shadow p-1 d-flex align-items-center justify-content-center" style="width: 24px; height: 24px; cursor: pointer;" title="Change photo">
                  <i class="fa-solid fa-camera" style="font-size: 11px;"></i>
                </label>
                <input type="file" id="profileImageInput" accept="image/*" class="d-none">
              </div>
              <div>
                <h5 class="modal-title fw-bold mb-0 text-white" id="modalUserName">User Name</h5>
                <div class="text-white-50 small" id="modalUserEmail">user@glbajajgroup.org</div>
                <span class="badge bg-white text-primary mt-1 fw-semibold" id="modalUserRoleBadge" style="font-size: 10px;">Portal User</span>
              </div>
            </div>
            <button type="button" class="btn-close btn-close-white position-absolute top-0 end-0 m-3" data-bs-dismiss="modal" aria-label="Close"></button>
          </div>

          <!-- Navigation Tabs -->
          <div class="border-bottom bg-light px-3 pt-2">
            <ul class="nav nav-tabs border-0" id="profileTabs" role="tablist">
              <li class="nav-item">
                <button class="nav-link active fw-semibold text-secondary py-2 border-0 border-bottom border-primary border-2" id="tab-info-btn" data-bs-toggle="tab" data-bs-target="#tab-profile-info" type="button" role="tab">
                  <i class="fa-solid fa-user me-1 text-primary"></i> Profile Info
                </button>
              </li>
              <li class="nav-item">
                <button class="nav-link fw-semibold text-secondary py-2 border-0" id="tab-security-btn" data-bs-toggle="tab" data-bs-target="#tab-profile-security" type="button" role="tab">
                  <i class="fa-solid fa-lock me-1 text-primary"></i> Change Password
                </button>
              </li>
            </ul>
          </div>

          <!-- Modal Body -->
          <div class="modal-body p-4 tab-content">
            
            <!-- Alert Box inside Modal -->
            <div id="profileAlert" class="alert d-none py-2 px-3 small rounded-3 mb-3" role="alert"></div>

            <!-- Tab 1: Profile Info -->
            <div class="tab-pane fade show active" id="tab-profile-info" role="tabpanel">
              <form id="profileInfoForm">
                
                <div class="d-flex align-items-center justify-content-between p-2 mb-3 bg-light rounded-3 border">
                  <div class="small text-muted">
                    <i class="fa-solid fa-image me-1"></i> Profile Photo
                  </div>
                  <div class="d-flex gap-2">
                    <button type="button" class="btn btn-sm btn-outline-primary" onclick="document.getElementById('profileImageInput').click()">
                      <i class="fa-solid fa-upload me-1"></i> Upload
                    </button>
                    <button type="button" class="btn btn-sm btn-outline-danger" id="btnRemoveAvatar">
                      <i class="fa-solid fa-trash me-1"></i> Remove
                    </button>
                  </div>
                </div>

                <div class="mb-3">
                  <label class="form-label small fw-semibold text-secondary">Full Name</label>
                  <div class="input-group">
                    <span class="input-group-text bg-light text-muted"><i class="fa-solid fa-user"></i></span>
                    <input type="text" class="form-control" id="profileFullNameInput" placeholder="Enter your full name" required>
                  </div>
                </div>

                <div class="mb-3">
                  <label class="form-label small fw-semibold text-secondary">College Email Address</label>
                  <div class="input-group">
                    <span class="input-group-text bg-light text-muted"><i class="fa-solid fa-envelope"></i></span>
                    <input type="email" class="form-control bg-light text-muted" id="profileEmailInput" readonly>
                    <span class="input-group-text bg-success-subtle text-success small fw-semibold"><i class="fa-solid fa-check-circle me-1"></i> Verified</span>
                  </div>
                  <div class="form-text" style="font-size: 11px;">College domain accounts are locked for verification integrity.</div>
                </div>

                <div class="row g-2 mb-3" id="profileMetaFields">
                  <div class="col-6">
                    <label class="form-label small fw-semibold text-secondary" id="profileIdLabel">Identifier</label>
                    <input type="text" class="form-control form-control-sm bg-light text-muted" id="profileIdInput" readonly>
                  </div>
                  <div class="col-6">
                    <label class="form-label small fw-semibold text-secondary">Account Status</label>
                    <input type="text" class="form-control form-control-sm bg-success-subtle text-success fw-bold" id="profileStatusInput" readonly value="Active">
                  </div>
                </div>

                <div class="text-end mt-4 pt-2 border-top">
                  <button type="button" class="btn btn-light me-2" data-bs-dismiss="modal">Close</button>
                  <button type="submit" class="btn btn-primary px-4 fw-semibold" id="btnSaveProfileInfo">
                    <span id="saveProfileBtnText"><i class="fa-solid fa-floppy-disk me-1"></i> Save Changes</span>
                    <span id="saveProfileBtnSpinner" class="spinner-border spinner-border-sm d-none" role="status"></span>
                  </button>
                </div>
              </form>
            </div>

            <!-- Tab 2: Change Password -->
            <div class="tab-pane fade" id="tab-profile-security" role="tabpanel">
              <form id="profilePasswordForm">
                
                <div class="mb-3">
                  <label class="form-label small fw-semibold text-secondary">Current Password</label>
                  <div class="input-group">
                    <span class="input-group-text bg-light text-muted"><i class="fa-solid fa-key"></i></span>
                    <input type="password" class="form-control" id="profileCurrentPassword" placeholder="Enter current password" required>
                    <button class="btn btn-outline-secondary" type="button" onclick="window.acaduleToggleInputPw('profileCurrentPassword', this)">
                      <i class="fa-regular fa-eye"></i>
                    </button>
                  </div>
                </div>

                <div class="mb-3">
                  <label class="form-label small fw-semibold text-secondary">New Password</label>
                  <div class="input-group">
                    <span class="input-group-text bg-light text-muted"><i class="fa-solid fa-lock"></i></span>
                    <input type="password" class="form-control" id="profileNewPassword" placeholder="Minimum 8 characters" minlength="8" required>
                    <button class="btn btn-outline-secondary" type="button" onclick="window.acaduleToggleInputPw('profileNewPassword', this)">
                      <i class="fa-regular fa-eye"></i>
                    </button>
                  </div>
                </div>

                <div class="mb-3">
                  <label class="form-label small fw-semibold text-secondary">Confirm New Password</label>
                  <div class="input-group">
                    <span class="input-group-text bg-light text-muted"><i class="fa-solid fa-shield-halved"></i></span>
                    <input type="password" class="form-control" id="profileConfirmPassword" placeholder="Re-type new password" minlength="8" required>
                    <button class="btn btn-outline-secondary" type="button" onclick="window.acaduleToggleInputPw('profileConfirmPassword', this)">
                      <i class="fa-regular fa-eye"></i>
                    </button>
                  </div>
                  <div id="pwMatchHelp" class="form-text d-none text-danger small">Passwords do not match.</div>
                </div>

                <div class="text-end mt-4 pt-2 border-top">
                  <button type="button" class="btn btn-light me-2" data-bs-dismiss="modal">Close</button>
                  <button type="submit" class="btn btn-primary px-4 fw-semibold" id="btnSavePassword">
                    <span id="savePwBtnText"><i class="fa-solid fa-check me-1"></i> Update Password</span>
                    <span id="savePwBtnSpinner" class="spinner-border spinner-border-sm d-none" role="status"></span>
                  </button>
                </div>
              </form>
            </div>

          </div>
        </div>
      </div>
    </div>`;

    const wrapper = document.createElement('div');
    wrapper.innerHTML = modalHtml;
    document.body.appendChild(wrapper.firstElementChild);

    initProfileEvents();
  }

  // ── Password Visibility Helper ─────────────────────────────────────────────
  window.acaduleToggleInputPw = function (inputId, btn) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const isPw = input.type === 'password';
    input.type = isPw ? 'text' : 'password';
    const icon = btn.querySelector('i');
    if (icon) {
      icon.className = isPw ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye';
    }
  };

  // ── State Variables ────────────────────────────────────────────────────────
  let _currentProfile = null;
  let _stagedAvatar = null; // base64 string or null

  // ── Show Modal Alert ───────────────────────────────────────────────────────
  function showProfileAlert(msg, type = 'success') {
    const alertBox = document.getElementById('profileAlert');
    if (!alertBox) return;
    alertBox.className = `alert alert-${type} py-2 px-3 small rounded-3 mb-3`;
    alertBox.textContent = msg;
    alertBox.classList.remove('d-none');
    setTimeout(() => {
      alertBox.classList.add('d-none');
    }, 4500);
  }

  // ── Client-side Image Compression (max 200x200 canvas) ─────────────────────
  function compressImage(file, maxWidth = 200, maxHeight = 200, quality = 0.85) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > maxWidth) {
              height = Math.round((height * maxWidth) / width);
              width = maxWidth;
            }
          } else {
            if (height > maxHeight) {
              width = Math.round((width * maxHeight) / height);
              height = maxHeight;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = reject;
        img.src = e.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  // ── Load & Display Profile in Modal ────────────────────────────────────────
  async function openProfileModal() {
    ensureProfileModal();

    // Fetch latest user data from server or session
    let u = null;
    try {
      if (typeof Api !== 'undefined' && Api.getProfile) {
        const res = await Api.getProfile();
        u = res.user || res;
      }
    } catch (e) {
      console.warn('[ACADULE] Could not fetch profile from server, using session:', e);
    }

    if (!u) {
      try {
        const raw = sessionStorage.getItem('acadule_user');
        if (raw) u = JSON.parse(raw);
      } catch (e) {}
    }

    if (!u) {
      u = {
        full_name: 'Coordinator',
        email: 'admin@glbajajgroup.org',
        account_type: 'faculty',
        employee_id: 'FAC001',
        account_status: 'active'
      };
    }

    _currentProfile = u;
    _stagedAvatar = u.avatar || null;

    // Populate header info
    document.getElementById('modalUserName').textContent = u.full_name || 'User';
    document.getElementById('modalUserEmail').textContent = u.email || '';
    document.getElementById('modalUserRoleBadge').textContent =
      u.account_type === 'faculty' ? 'Faculty Portal' : 'Student Portal';

    renderAvatarPreview(_stagedAvatar, u.full_name);

    // Populate Tab 1 fields
    document.getElementById('profileFullNameInput').value = u.full_name || '';
    document.getElementById('profileEmailInput').value = u.email || '';
    document.getElementById('profileStatusInput').value = (u.account_status || 'Active').toUpperCase();

    const idLabel = document.getElementById('profileIdLabel');
    const idInput = document.getElementById('profileIdInput');
    if (u.account_type === 'student') {
      idLabel.textContent = 'Student Roll Number';
      idInput.value = u.roll_number || 'Not Assigned';
    } else {
      idLabel.textContent = 'Faculty Employee ID';
      idInput.value = u.employee_id || 'Not Assigned';
    }

    // Reset password form
    document.getElementById('profilePasswordForm').reset();
    document.getElementById('profileAlert').classList.add('d-none');

    // Show modal
    const modalEl = document.getElementById('acaduleProfileModal');
    const bsModal = bootstrap.Modal.getOrCreateInstance(modalEl);
    bsModal.show();
  }

  // ── Render Avatar Preview in Modal & Navbar ────────────────────────────────
  function renderAvatarPreview(avatarData, fullName) {
    const preview = document.getElementById('modalAvatarPreview');
    if (!preview) return;

    if (avatarData) {
      preview.innerHTML = `<img src="${avatarData}" alt="Avatar" style="width:100%;height:100%;object-fit:cover;">`;
    } else {
      const initial = (fullName || 'U')[0].toUpperCase();
      preview.innerHTML = initial;
    }
  }

  // ── Sync Avatar & Name with Page Navbars ────────────────────────────────────
  function syncNavbars(u) {
    if (!u) return;

    const initial = (u.full_name || 'U')[0].toUpperCase();

    // 1. Admin / Coordinator Portal header (index.html)
    const headerName = document.getElementById('headerUserName');
    const headerRole = document.getElementById('headerUserRole');
    const headerAvatar = document.getElementById('headerUserAvatar');

    if (headerName) headerName.textContent = u.full_name;
    if (headerRole) headerRole.textContent = u.account_type === 'faculty' ? 'Faculty Portal' : 'Student Portal';
    if (headerAvatar) {
      if (u.avatar) {
        headerAvatar.innerHTML = `<img src="${u.avatar}" alt="Avatar" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
      } else {
        headerAvatar.textContent = initial;
      }
    }

    // 2. Student Portal header (student_dashboard.html)
    const stuName = document.getElementById('studentName');
    const stuAvatar = document.getElementById('studentAvatar');
    const stuGreeting = document.getElementById('bannerGreeting');

    if (stuName) stuName.textContent = u.full_name;
    if (stuGreeting) stuGreeting.textContent = `Welcome back, ${u.full_name.split(' ')[0]}!`;
    if (stuAvatar) {
      if (u.avatar) {
        stuAvatar.innerHTML = `<img src="${u.avatar}" alt="Avatar" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
      } else {
        stuAvatar.textContent = initial;
      }
    }
  }

  // ── Attach Event Handlers ──────────────────────────────────────────────────
  function initProfileEvents() {
    // Tab toggles styling
    const tabInfoBtn = document.getElementById('tab-info-btn');
    const tabSecBtn = document.getElementById('tab-security-btn');
    if (tabInfoBtn && tabSecBtn) {
      tabInfoBtn.addEventListener('shown.bs.tab', () => {
        tabInfoBtn.classList.add('border-bottom', 'border-primary', 'border-2');
        tabSecBtn.classList.remove('border-bottom', 'border-primary', 'border-2');
      });
      tabSecBtn.addEventListener('shown.bs.tab', () => {
        tabSecBtn.classList.add('border-bottom', 'border-primary', 'border-2');
        tabInfoBtn.classList.remove('border-bottom', 'border-primary', 'border-2');
      });
    }

    // Image Input Change (Upload)
    const imgInput = document.getElementById('profileImageInput');
    if (imgInput) {
      imgInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        if (!file.type.startsWith('image/')) {
          showProfileAlert('Please select a valid image file (PNG, JPG, WEBP).', 'danger');
          return;
        }

        try {
          const compressed = await compressImage(file, 200, 200, 0.85);
          _stagedAvatar = compressed;
          renderAvatarPreview(_stagedAvatar, _currentProfile?.full_name);
          showProfileAlert('Photo selected! Click "Save Changes" to save it permanently.', 'info');
        } catch (err) {
          console.error(err);
          showProfileAlert('Failed to process image file.', 'danger');
        }
      });
    }

    // Remove Avatar Button
    const btnRemove = document.getElementById('btnRemoveAvatar');
    if (btnRemove) {
      btnRemove.addEventListener('click', () => {
        _stagedAvatar = null;
        renderAvatarPreview(null, _currentProfile?.full_name);
        showProfileAlert('Photo removed. Click "Save Changes" to apply.', 'info');
      });
    }

    // Profile Info Form Submit
    const infoForm = document.getElementById('profileInfoForm');
    if (infoForm) {
      infoForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const newName = document.getElementById('profileFullNameInput').value.trim();
        if (!newName || newName.length < 2) {
          showProfileAlert('Please enter a valid full name (at least 2 characters).', 'danger');
          return;
        }

        const btn = document.getElementById('btnSaveProfileInfo');
        const txt = document.getElementById('saveProfileBtnText');
        const spn = document.getElementById('saveProfileBtnSpinner');

        btn.disabled = true;
        txt.classList.add('d-none');
        spn.classList.remove('d-none');

        try {
          const res = await Api.updateProfile({
            full_name: newName,
            avatar: _stagedAvatar
          });

          const updatedUser = res.user || {
            ..._currentProfile,
            full_name: newName,
            avatar: _stagedAvatar
          };

          _currentProfile = updatedUser;
          sessionStorage.setItem('acadule_user', JSON.stringify(updatedUser));

          document.getElementById('modalUserName').textContent = newName;
          syncNavbars(updatedUser);

          showProfileAlert('Profile updated successfully!', 'success');
        } catch (err) {
          console.error(err);
          showProfileAlert(err.message || 'Failed to update profile.', 'danger');
        } finally {
          btn.disabled = false;
          txt.classList.remove('d-none');
          spn.classList.add('d-none');
        }
      });
    }

    // Change Password Form Submit
    const pwForm = document.getElementById('profilePasswordForm');
    if (pwForm) {
      pwForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        const currentPassword = document.getElementById('profileCurrentPassword').value;
        const newPassword = document.getElementById('profileNewPassword').value;
        const confirmPassword = document.getElementById('profileConfirmPassword').value;
        const matchHelp = document.getElementById('pwMatchHelp');

        if (newPassword !== confirmPassword) {
          matchHelp.classList.remove('d-none');
          return;
        } else {
          matchHelp.classList.add('d-none');
        }

        const btn = document.getElementById('btnSavePassword');
        const txt = document.getElementById('savePwBtnText');
        const spn = document.getElementById('savePwBtnSpinner');

        btn.disabled = true;
        txt.classList.add('d-none');
        spn.classList.remove('d-none');

        try {
          await Api.changePassword({
            current_password: currentPassword,
            new_password: newPassword,
            confirm_password: confirmPassword
          });

          pwForm.reset();
          showProfileAlert('Password changed successfully! Keep your new credentials secure.', 'success');
        } catch (err) {
          console.error(err);
          showProfileAlert(err.message || 'Incorrect current password or update failed.', 'danger');
        } finally {
          btn.disabled = false;
          txt.classList.remove('d-none');
          spn.classList.add('d-none');
        }
      });
    }
  }

  // ── Auto-Attach Profile Trigger Listeners on Page Load ──────────────────────
  document.addEventListener('DOMContentLoaded', () => {
    // 1. Check for trigger element on index.html
    const triggers = [
      document.getElementById('headerProfileTrigger'),
      document.getElementById('headerUserAvatar'),
      document.getElementById('headerUserName'),
      document.getElementById('studentProfileTrigger'),
      document.getElementById('studentAvatar'),
      document.getElementById('studentName')
    ];

    triggers.forEach((el) => {
      if (el) {
        el.style.cursor = 'pointer';
        el.title = 'Click to manage profile, photo & password';
        el.addEventListener('click', (e) => {
          e.preventDefault();
          openProfileModal();
        });
      }
    });

    // Also sync header avatar and name on load if user is in sessionStorage
    try {
      const raw = sessionStorage.getItem('acadule_user');
      if (raw) {
        const u = JSON.parse(raw);
        syncNavbars(u);
      }
    } catch (e) {}
  });

  // Export globally
  window.openAcaduleProfileModal = openProfileModal;

})();
