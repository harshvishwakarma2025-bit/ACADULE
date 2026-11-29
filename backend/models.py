from datetime import datetime, timedelta
import secrets
from werkzeug.security import generate_password_hash, check_password_hash
from database import db

COLLEGE_DOMAIN = "glbajajgroup.org"
ALLOWED_ACCOUNT_TYPES = ("student", "faculty")


class User(db.Model):
    """
    Unified user account for Students and Faculty.
    Passwords are always stored as Werkzeug pbkdf2 hashes — never plain text.
    """
    __tablename__ = "users"

    id             = db.Column(db.Integer, primary_key=True)
    full_name      = db.Column(db.String(120), nullable=False)
    email          = db.Column(db.String(120), unique=True, nullable=False, index=True)
    password_hash  = db.Column(db.String(256), nullable=False)
    account_type   = db.Column(db.String(20), nullable=False)          # 'student' | 'faculty'

    # Student-specific (null for faculty)
    roll_number    = db.Column(db.String(50), unique=True, nullable=True, index=True)
    class_id       = db.Column(db.Integer, db.ForeignKey("classes.id"), nullable=True)

    # Faculty-specific (null for students)
    employee_id    = db.Column(db.String(50), unique=True, nullable=True, index=True)

    email_verified = db.Column(db.Boolean, default=False, nullable=False)
    # 'pending' | 'active' | 'suspended' | 'pending_approval'
    account_status = db.Column(db.String(30), default="pending", nullable=False)
    avatar         = db.Column(db.Text, nullable=True)

    # Rate-limiting fields
    login_attempts = db.Column(db.Integer, default=0, nullable=False)
    locked_until   = db.Column(db.DateTime, nullable=True)

    created_at     = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at     = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    assigned_class = db.relationship("ClassModel", foreign_keys=[class_id], backref="enrolled_students")

    # ── helpers ───────────────────────────────────────────────────────────────

    @classmethod
    def create(cls, full_name, email, plain_password, account_type,
               roll_number=None, employee_id=None, account_status=None, class_id=None):
        if account_status is None:
            account_status = "pending_approval" if account_type.lower() == "faculty" else "active"
        return cls(
            full_name=full_name.strip(),
            email=email.strip().lower(),
            password_hash=generate_password_hash(plain_password),
            account_type=account_type.lower(),
            roll_number=roll_number.strip().upper() if roll_number else None,
            class_id=class_id,
            employee_id=employee_id.strip().upper() if employee_id else None,
            email_verified=False,
            account_status=account_status,
            login_attempts=0,
        )

    def verify_password(self, plain_password):
        return check_password_hash(self.password_hash, plain_password)

    def is_locked(self):
        if self.locked_until and datetime.utcnow() < self.locked_until:
            return True
        return False

    def record_failed_login(self):
        self.login_attempts = (self.login_attempts or 0) + 1
        if self.login_attempts >= 5:
            self.locked_until = datetime.utcnow() + timedelta(minutes=15)
        self.updated_at = datetime.utcnow()

    def reset_login_attempts(self):
        self.login_attempts = 0
        self.locked_until   = None
        self.updated_at     = datetime.utcnow()

    def to_safe_dict(self):
        """Never include password_hash in API responses."""
        return {
            "id":             self.id,
            "full_name":      self.full_name,
            "email":          self.email,
            "account_type":   self.account_type,
            "roll_number":    self.roll_number,
            "class_id":       self.class_id,
            "class_name":     f"{self.assigned_class.name} Sem-{self.assigned_class.semester} {self.assigned_class.section}" if self.assigned_class else None,
            "employee_id":    self.employee_id,
            "avatar":         self.avatar,
            "email_verified": self.email_verified,
            "account_status": self.account_status,
            "created_at":     self.created_at.isoformat() if self.created_at else None,
        }


class PasswordResetToken(db.Model):
    """Short-lived token for the forgot-password flow."""
    __tablename__ = "password_reset_tokens"

    id         = db.Column(db.Integer, primary_key=True)
    user_id    = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    token      = db.Column(db.String(128), unique=True, nullable=False, index=True)
    expires_at = db.Column(db.DateTime, nullable=False)
    used       = db.Column(db.Boolean, default=False, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    user = db.relationship("User", backref="reset_tokens")

    @classmethod
    def create_for(cls, user_id, hours=1):
        return cls(
            user_id=user_id,
            token=secrets.token_urlsafe(48),
            expires_at=datetime.utcnow() + timedelta(hours=hours),
        )

    def is_valid(self):
        return not self.used and datetime.utcnow() < self.expires_at



class Department(db.Model):
    __tablename__ = "departments"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), unique=True, nullable=False)
    code = db.Column(db.String(20), unique=True, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    classes = db.relationship("ClassModel", backref="department", cascade="all, delete-orphan")
    teachers = db.relationship("Teacher", backref="department", cascade="all, delete-orphan")
    subjects = db.relationship("Subject", backref="department", cascade="all, delete-orphan")
    rooms = db.relationship("Room", backref="department", cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "code": self.code,
            "created_at": self.created_at.isoformat() if self.created_at else None
        }


class ClassModel(db.Model):
    __tablename__ = "classes"

    id = db.Column(db.Integer, primary_key=True)
    department_id = db.Column(db.Integer, db.ForeignKey("departments.id"), nullable=False)
    name = db.Column(db.String(120), nullable=False)
    semester = db.Column(db.Integer, nullable=False)
    section = db.Column(db.String(10), nullable=False)
    academic_year = db.Column(db.String(20), nullable=False)
    student_count = db.Column(db.Integer, default=60, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    assignments = db.relationship("TeacherAssignment", backref="assigned_class", cascade="all, delete-orphan")
    timetable_entries = db.relationship("TimetableEntry", backref="target_class", cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "department_id": self.department_id,
            "department_name": self.department.name if self.department else None,
            "name": self.name,
            "semester": self.semester,
            "section": self.section,
            "academic_year": self.academic_year,
            "student_count": self.student_count,
            "created_at": self.created_at.isoformat() if self.created_at else None
        }


class Teacher(db.Model):
    __tablename__ = "teachers"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    employee_id = db.Column(db.String(50), unique=True, nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    department_id = db.Column(db.Integer, db.ForeignKey("departments.id"), nullable=False)
    available_days = db.Column(db.JSON, default=list)        # ["Monday", "Tuesday", ...]
    available_periods = db.Column(db.JSON, default=dict)    # {"Monday": [1,2,3], ...}
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    assignments = db.relationship("TeacherAssignment", backref="teacher", cascade="all, delete-orphan")
    timetable_entries = db.relationship("TimetableEntry", backref="teacher", cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "employee_id": self.employee_id,
            "email": self.email,
            "department_id": self.department_id,
            "department_name": self.department.name if self.department else None,
            "available_days": self.available_days,
            "available_periods": self.available_periods,
            "created_at": self.created_at.isoformat() if self.created_at else None
        }


class Subject(db.Model):
    __tablename__ = "subjects"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(150), nullable=False)
    code = db.Column(db.String(30), unique=True, nullable=False)
    subject_type = db.Column(db.String(30), default="Theory", nullable=False)  # Theory, Practical, Tutorial, Lab
    periods_per_week = db.Column(db.Integer, default=4, nullable=False)
    requires_lab = db.Column(db.Boolean, default=False, nullable=False)
    preferred_duration = db.Column(db.Integer, default=1, nullable=False)      # Consecutive slots (e.g., 2 for Lab)
    department_id = db.Column(db.Integer, db.ForeignKey("departments.id"), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    assignments = db.relationship("TeacherAssignment", backref="subject", cascade="all, delete-orphan")
    timetable_entries = db.relationship("TimetableEntry", backref="subject", cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "code": self.code,
            "subject_type": self.subject_type,
            "periods_per_week": self.periods_per_week,
            "requires_lab": self.requires_lab,
            "preferred_duration": self.preferred_duration,
            "department_id": self.department_id,
            "department_name": self.department.name if self.department else None,
            "created_at": self.created_at.isoformat() if self.created_at else None
        }


class TeacherAssignment(db.Model):
    __tablename__ = "teacher_assignments"

    id = db.Column(db.Integer, primary_key=True)
    teacher_id = db.Column(db.Integer, db.ForeignKey("teachers.id"), nullable=False)
    subject_id = db.Column(db.Integer, db.ForeignKey("subjects.id"), nullable=False)
    class_id = db.Column(db.Integer, db.ForeignKey("classes.id"), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    __table_args__ = (
        db.UniqueConstraint("teacher_id", "subject_id", "class_id", name="uq_teacher_subject_class"),
    )

    def to_dict(self):
        return {
            "id": self.id,
            "teacher_id": self.teacher_id,
            "teacher_name": self.teacher.name if self.teacher else None,
            "subject_id": self.subject_id,
            "subject_code": self.subject.code if self.subject else None,
            "subject_name": self.subject.name if self.subject else None,
            "class_id": self.class_id,
            "class_name": f"{self.assigned_class.name} Sem-{self.assigned_class.semester} {self.assigned_class.section}" if self.assigned_class else None,
            "created_at": self.created_at.isoformat() if self.created_at else None
        }


class Room(db.Model):
    __tablename__ = "rooms"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    room_number = db.Column(db.String(50), unique=True, nullable=False)
    room_type = db.Column(db.String(50), default="Classroom", nullable=False)  # Classroom, Lab, Seminar Hall, Workshop
    capacity = db.Column(db.Integer, default=60, nullable=False)
    department_id = db.Column(db.Integer, db.ForeignKey("departments.id"), nullable=True)
    available_days = db.Column(db.JSON, default=list)
    available_periods = db.Column(db.JSON, default=dict)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    timetable_entries = db.relationship("TimetableEntry", backref="room", cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "room_number": self.room_number,
            "room_type": self.room_type,
            "capacity": self.capacity,
            "department_id": self.department_id,
            "department_name": self.department.name if self.department else None,
            "available_days": self.available_days,
            "available_periods": self.available_periods,
            "created_at": self.created_at.isoformat() if self.created_at else None
        }


class WorkingDay(db.Model):
    __tablename__ = "working_days"

    id = db.Column(db.Integer, primary_key=True)
    day = db.Column(db.String(20), unique=True, nullable=False)
    is_active = db.Column(db.Boolean, default=True, nullable=False)
    order_index = db.Column(db.Integer, default=0, nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "day": self.day,
            "is_active": self.is_active,
            "order_index": self.order_index
        }


class Period(db.Model):
    __tablename__ = "periods"

    id = db.Column(db.Integer, primary_key=True)
    period_number = db.Column(db.Integer, unique=True, nullable=False)
    name = db.Column(db.String(50), nullable=False)
    start_time = db.Column(db.String(10), nullable=False)  # "09:00"
    end_time = db.Column(db.String(10), nullable=False)    # "10:00"
    is_break = db.Column(db.Boolean, default=False, nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "period_number": self.period_number,
            "name": self.name,
            "start_time": self.start_time,
            "end_time": self.end_time,
            "is_break": self.is_break
        }


class BreakPeriod(db.Model):
    __tablename__ = "break_periods"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(60), nullable=False)
    start_time = db.Column(db.String(10), nullable=False)
    end_time = db.Column(db.String(10), nullable=False)
    days = db.Column(db.JSON, default=list)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "start_time": self.start_time,
            "end_time": self.end_time,
            "days": self.days
        }


class ConstraintSetting(db.Model):
    __tablename__ = "constraint_settings"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), unique=True, nullable=False)
    constraint_type = db.Column(db.String(20), default="HARD", nullable=False)  # HARD or SOFT
    is_enabled = db.Column(db.Boolean, default=True, nullable=False)
    description = db.Column(db.String(255), nullable=True)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "constraint_type": self.constraint_type,
            "is_enabled": self.is_enabled,
            "description": self.description
        }


class TimetableEntry(db.Model):
    __tablename__ = "timetable_entries"

    id = db.Column(db.Integer, primary_key=True)
    class_id = db.Column(db.Integer, db.ForeignKey("classes.id"), nullable=False)
    subject_id = db.Column(db.Integer, db.ForeignKey("subjects.id"), nullable=False)
    teacher_id = db.Column(db.Integer, db.ForeignKey("teachers.id"), nullable=False)
    room_id = db.Column(db.Integer, db.ForeignKey("rooms.id"), nullable=False)
    day = db.Column(db.String(20), nullable=False)
    period_id = db.Column(db.Integer, db.ForeignKey("periods.id"), nullable=False)
    start_time = db.Column(db.String(10), nullable=False)
    end_time = db.Column(db.String(10), nullable=False)
    session_type = db.Column(db.String(30), default="Theory", nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    period = db.relationship("Period", backref="timetable_entries")

    def to_dict(self):
        return {
            "id": self.id,
            "class_id": self.class_id,
            "class_name": f"{self.target_class.name} Sem-{self.target_class.semester} {self.target_class.section}" if self.target_class else None,
            "subject_id": self.subject_id,
            "subject_code": self.subject.code if self.subject else None,
            "subject_name": self.subject.name if self.subject else None,
            "teacher_id": self.teacher_id,
            "teacher_name": self.teacher.name if self.teacher else None,
            "room_id": self.room_id,
            "room_number": self.room.room_number if self.room else None,
            "room_name": self.room.name if self.room else None,
            "day": self.day,
            "period_id": self.period_id,
            "period_number": self.period.period_number if self.period else None,
            "start_time": self.start_time,
            "end_time": self.end_time,
            "session_type": self.session_type,
            "created_at": self.created_at.isoformat() if self.created_at else None
        }


class TeacherAbsence(db.Model):
    """Tracks faculty absences/leaves for specific dates/days."""
    __tablename__ = "teacher_absences"

    id         = db.Column(db.Integer, primary_key=True)
    teacher_id = db.Column(db.Integer, db.ForeignKey("teachers.id"), nullable=False)
    date       = db.Column(db.String(20), nullable=False)   # "YYYY-MM-DD"
    day        = db.Column(db.String(20), nullable=False)   # "Monday", "Tuesday", etc.
    reason     = db.Column(db.String(255), nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    teacher = db.relationship("Teacher", backref="absences")

    def to_dict(self):
        return {
            "id":                  self.id,
            "teacher_id":          self.teacher_id,
            "teacher_name":        self.teacher.name if self.teacher else None,
            "teacher_employee_id": self.teacher.employee_id if self.teacher else None,
            "teacher_email":       self.teacher.email if self.teacher else None,
            "date":                self.date,
            "day":                 self.day,
            "reason":              self.reason,
            "created_at":          self.created_at.isoformat() if self.created_at else None
        }


class LectureSubstitution(db.Model):
    """
    Tracks dynamic proxy / substitute teacher allocations when faculty are absent.
    Enforces that a substitute teacher takes at most 2 lectures in the same class on a single day.
    """
    __tablename__ = "lecture_substitutions"

    id                    = db.Column(db.Integer, primary_key=True)
    timetable_entry_id    = db.Column(db.Integer, db.ForeignKey("timetable_entries.id"), nullable=True)
    class_id              = db.Column(db.Integer, db.ForeignKey("classes.id"), nullable=False)
    subject_id            = db.Column(db.Integer, db.ForeignKey("subjects.id"), nullable=False)
    original_teacher_id   = db.Column(db.Integer, db.ForeignKey("teachers.id"), nullable=False)
    substitute_teacher_id = db.Column(db.Integer, db.ForeignKey("teachers.id"), nullable=False)
    room_id               = db.Column(db.Integer, db.ForeignKey("rooms.id"), nullable=False)
    period_id             = db.Column(db.Integer, db.ForeignKey("periods.id"), nullable=False)
    day                   = db.Column(db.String(20), nullable=False)
    date                  = db.Column(db.String(20), nullable=False) # "YYYY-MM-DD"
    status                = db.Column(db.String(30), default="active", nullable=False) # active, cancelled, completed
    created_at            = db.Column(db.DateTime, default=datetime.utcnow)

    target_class          = db.relationship("ClassModel", foreign_keys=[class_id])
    subject               = db.relationship("Subject", foreign_keys=[subject_id])
    original_teacher      = db.relationship("Teacher", foreign_keys=[original_teacher_id])
    substitute_teacher    = db.relationship("Teacher", foreign_keys=[substitute_teacher_id])
    room                  = db.relationship("Room", foreign_keys=[room_id])
    period                = db.relationship("Period", foreign_keys=[period_id])
    timetable_entry       = db.relationship("TimetableEntry", foreign_keys=[timetable_entry_id])

    def to_dict(self):
        return {
            "id":                     self.id,
            "timetable_entry_id":     self.timetable_entry_id,
            "class_id":               self.class_id,
            "class_name":             f"{self.target_class.name} Sem-{self.target_class.semester} {self.target_class.section}" if self.target_class else None,
            "subject_id":             self.subject_id,
            "subject_code":           self.subject.code if self.subject else None,
            "subject_name":           self.subject.name if self.subject else None,
            "original_teacher_id":    self.original_teacher_id,
            "original_teacher_name":  self.original_teacher.name if self.original_teacher else None,
            "substitute_teacher_id":  self.substitute_teacher_id,
            "substitute_teacher_name":self.substitute_teacher.name if self.substitute_teacher else None,
            "room_id":                self.room_id,
            "room_number":            self.room.room_number if self.room else None,
            "room_name":              self.room.name if self.room else None,
            "period_id":              self.period_id,
            "period_number":          self.period.period_number if self.period else None,
            "period_name":            self.period.name if self.period else None,
            "start_time":             self.period.start_time if self.period else None,
            "end_time":               self.period.end_time if self.period else None,
            "day":                    self.day,
            "date":                   self.date,
            "status":                 self.status,
            "created_at":             self.created_at.isoformat() if self.created_at else None
        }


class Notification(db.Model):
    """
    Targeted system notification model.
    Ensures substitution notices are delivered ONLY to students and teachers of that specific class.
    """
    __tablename__ = "notifications"

    id              = db.Column(db.Integer, primary_key=True)
    title           = db.Column(db.String(150), nullable=False)
    message         = db.Column(db.Text, nullable=False)
    category        = db.Column(db.String(50), default="substitution", nullable=False) # substitution, alert, system
    target_class_id = db.Column(db.Integer, db.ForeignKey("classes.id"), nullable=True) # None = all/system
    target_role     = db.Column(db.String(30), default="class", nullable=False)        # 'all', 'class', 'faculty', 'student'
    target_user_id  = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)   # for user-specific notification
    date            = db.Column(db.String(20), nullable=True)
    is_read         = db.Column(db.Boolean, default=False, nullable=False)
    created_at      = db.Column(db.DateTime, default=datetime.utcnow)

    target_class    = db.relationship("ClassModel", foreign_keys=[target_class_id])

    def to_dict(self):
        return {
            "id":                self.id,
            "title":             self.title,
            "message":           self.message,
            "category":          self.category,
            "target_class_id":   self.target_class_id,
            "target_class_name": f"{self.target_class.name} Sem-{self.target_class.semester} {self.target_class.section}" if self.target_class else None,
            "target_role":       self.target_role,
            "target_user_id":    self.target_user_id,
            "date":              self.date,
            "is_read":           self.is_read,
            "created_at":        self.created_at.isoformat() if self.created_at else None
        }


class SystemPreference(db.Model):
    """
    Stores global institution name, academic cycle, standard lecture duration,
    and administrator contact details.
    """
    __tablename__ = "system_preferences"

    id               = db.Column(db.Integer, primary_key=True)
    institute_name   = db.Column(db.String(255), default="GL Bajaj Group of Institutions", nullable=False)
    academic_year    = db.Column(db.String(50), default="2026-27", nullable=False)
    period_duration  = db.Column(db.Integer, default=50, nullable=False)
    admin_email      = db.Column(db.String(120), default="admin@glbajajgroup.org", nullable=False)
    updated_at       = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def to_dict(self):
        return {
            "id":              self.id,
            "institute_name":  self.institute_name,
            "academic_year":   self.academic_year,
            "period_duration": self.period_duration,
            "admin_email":     self.admin_email,
            "updated_at":      self.updated_at.isoformat() if self.updated_at else None
        }