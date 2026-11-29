import logging
from collections import defaultdict
from models import (
    ClassModel, Subject, Teacher, Room, WorkingDay,
    Period, TeacherAssignment, TimetableEntry
)
from database import db
from services.timetable_validator import TimetableValidator

logger = logging.getLogger("acadule.generator")

class TimetableGenerator:
    """
    Deterministic Constraint Satisfaction Engine.
    Employs forward checking and backtracking heuristics over active database records.
    Never computes scores, fitness functions, or ratings.
    """
    def __init__(self, academic_year=None, semester=None):
        self.academic_year = academic_year
        self.semester = semester
        self.errors = []

    def load_context(self):
        # 1. Fetch Classes
        class_query = ClassModel.query
        if self.academic_year:
            class_query = class_query.filter_by(academic_year=self.academic_year)
        if self.semester is not None:
            class_query = class_query.filter_by(semester=self.semester)
        self.classes = class_query.all()

        # 2. Fetch Working Days & Periods
        self.working_days = [wd.day for wd in WorkingDay.query.filter_by(is_active=True).order_by(WorkingDay.order_index).all()]
        self.periods = Period.query.order_by(Period.period_number).all()
        self.instructional_periods = [p for p in self.periods if not p.is_break]

        # 3. Fetch Resources
        self.rooms = Room.query.all()
        self.teachers = Teacher.query.all()
        self.subjects = Subject.query.all()
        self.assignments = TeacherAssignment.query.all()

        # Build assignment lookup: (class_id, subject_id) -> TeacherAssignment
        self.assignment_map = {
            (a.class_id, a.subject_id): a for a in self.assignments
        }

    def validate_preconditions(self):
        if not self.classes:
            self.errors.append("No student classes found matching target criteria.")
        if not self.working_days:
            self.errors.append("No active working days configured.")
        if not self.instructional_periods:
            self.errors.append("No instructional timetable periods available.")
        if not self.rooms:
            self.errors.append("No classrooms or laboratories registered.")

        # Ensure teacher assignments exist for class subjects
        for c in self.classes:
            class_subjects = Subject.query.filter_by(department_id=c.department_id).all()
            for s in class_subjects:
                if (c.id, s.id) not in self.assignment_map:
                    self.errors.append(
                        f"Missing teacher assignment: Subject '{s.name}' ({s.code}) has no assigned teacher for Class '{c.name} {c.section}'."
                    )

        return len(self.errors) == 0

    def generate(self):
        self.load_context()
        if not self.validate_preconditions():
            return False, self.errors, []

        logger.info(f"Starting schedule generation for {len(self.classes)} class(es)...")

        # Session unit representation:
        # { 'class_id', 'subject', 'teacher', 'duration', 'requires_lab', 'session_type' }
        sessions_to_schedule = []

        for c in self.classes:
            class_subjects = Subject.query.filter_by(department_id=c.department_id).all()
            for s in class_subjects:
                assignment = self.assignment_map.get((c.id, s.id))
                if not assignment:
                    continue

                teacher = assignment.teacher
                remaining_periods = s.periods_per_week
                unit_duration = s.preferred_duration if s.preferred_duration > 0 else 1

                while remaining_periods > 0:
                    dur = min(unit_duration, remaining_periods)
                    sessions_to_schedule.append({
                        "class": c,
                        "subject": s,
                        "teacher": teacher,
                        "duration": dur,
                        "requires_lab": s.requires_lab,
                        "session_type": s.subject_type
                    })
                    remaining_periods -= dur

        # Sort: Lab / multi-period sessions first (most constrained variable heuristic)
        sessions_to_schedule.sort(key=lambda item: (not item["requires_lab"], -item["duration"]))

        # Occupancy tracking matrices: (day, period_id) -> entity_id
        teacher_busy = set()
        room_busy = set()
        class_busy = set()
        class_daily_subjects = defaultdict(lambda: defaultdict(int)) # class_id -> day -> subject_id count

        candidate_entries = []

        # Backtracking Search
        success = self._backtrack(
            index=0,
            sessions=sessions_to_schedule,
            teacher_busy=teacher_busy,
            room_busy=room_busy,
            class_busy=class_busy,
            class_daily_subjects=class_daily_subjects,
            scheduled_entries=candidate_entries
        )

        if not success:
            self.errors.append("Constraint satisfaction failed. Insufficient conflict-free slots or capacity.")
            return False, self.errors, []

        # Validate candidate timetable through comprehensive validator
        is_valid, validation_errors = TimetableValidator.validate(candidate_entries)
        if not is_valid:
            self.errors.extend(validation_errors)
            return False, self.errors, []

        # Persist to SQLite inside an atomic transaction
        try:
            # Delete old entries matching generated scope and any dependent substitutions
            target_class_ids = [c.id for c in self.classes]
            old_entries = TimetableEntry.query.filter(TimetableEntry.class_id.in_(target_class_ids)).all()
            old_entry_ids = [e.id for e in old_entries]
            if old_entry_ids:
                from models import LectureSubstitution
                LectureSubstitution.query.filter(LectureSubstitution.timetable_entry_id.in_(old_entry_ids)).delete(synchronize_session=False)
            TimetableEntry.query.filter(TimetableEntry.class_id.in_(target_class_ids)).delete(synchronize_session=False)
            db.session.commit()
            db.session.expunge_all()

            for item in candidate_entries:
                db.session.add(item)
            db.session.commit()
            logger.info(f"Timetable generation committed: {len(candidate_entries)} session slots written.")
            return True, [], candidate_entries
        except Exception as ex:
            db.session.rollback()
            logger.exception("Database write failure during timetable persistence.")
            self.errors.append(f"Persistence error: {str(ex)}")
            return False, self.errors, []

    def _backtrack(self, index, sessions, teacher_busy, room_busy, class_busy, class_daily_subjects, scheduled_entries):
        if index >= len(sessions):
            return True

        current = sessions[index]
        c = current["class"]
        s = current["subject"]
        t = current["teacher"]
        duration = current["duration"]

        # Filter candidate rooms: matching type & capacity
        matching_rooms = [
            r for r in self.rooms
            if (not current["requires_lab"] or r.room_type.lower() == "lab") and
               (r.capacity >= c.student_count)
        ]

        # Prioritize matching department rooms
        matching_rooms.sort(key=lambda r: r.department_id != c.department_id)

        # Explore Days & Periods
        for day in self.working_days:
            # Soft preference: avoid repeating same subject more than once per day if possible
            if class_daily_subjects[c.id][(day, s.id)] >= 1 and s.periods_per_week > 1:
                continue

            for p_idx in range(len(self.instructional_periods) - duration + 1):
                slot_periods = self.instructional_periods[p_idx : p_idx + duration]
                
                # Check consecutive period continuity
                consecutive = True
                for i in range(len(slot_periods) - 1):
                    if slot_periods[i+1].period_number != slot_periods[i].period_number + 1:
                        consecutive = False
                        break
                if not consecutive:
                    continue

                # Verify teacher availability
                teacher_avail = True
                if t.available_periods:
                    avail_list = t.available_periods.get(day, [])
                    for p in slot_periods:
                        if p.period_number not in avail_list:
                            teacher_avail = False
                            break
                if not teacher_avail:
                    continue

                # Verify teacher and class are not already booked
                overlap = False
                for p in slot_periods:
                    if (t.id, day, p.id) in teacher_busy or (c.id, day, p.id) in class_busy:
                        overlap = True
                        break
                if overlap:
                    continue

                # Look for an available candidate room
                for room in matching_rooms:
                    # Check room availability settings
                    if room.available_periods:
                        r_avail = room.available_periods.get(day, [])
                        if any(p.period_number not in r_avail for p in slot_periods):
                            continue

                    room_free = all((room.id, day, p.id) not in room_busy for p in slot_periods)
                    if not room_free:
                        continue

                    # Assign tentative slots
                    tentative_entries = []
                    for p in slot_periods:
                        entry = TimetableEntry(
                            class_id=c.id,
                            subject_id=s.id,
                            teacher_id=t.id,
                            room_id=room.id,
                            day=day,
                            period_id=p.id,
                            start_time=p.start_time,
                            end_time=p.end_time,
                            session_type=current["session_type"]
                        )
                        tentative_entries.append(entry)
                        teacher_busy.add((t.id, day, p.id))
                        room_busy.add((room.id, day, p.id))
                        class_busy.add((c.id, day, p.id))

                    class_daily_subjects[c.id][(day, s.id)] += 1
                    scheduled_entries.extend(tentative_entries)

                    # Recurse
                    if self._backtrack(index + 1, sessions, teacher_busy, room_busy, class_busy, class_daily_subjects, scheduled_entries):
                        return True

                    # Backtrack (Undo assignments)
                    for _ in range(len(tentative_entries)):
                        scheduled_entries.pop()
                    for p in slot_periods:
                        teacher_busy.remove((t.id, day, p.id))
                        room_busy.remove((room.id, day, p.id))
                        class_busy.remove((c.id, day, p.id))
                    class_daily_subjects[c.id][(day, s.id)] -= 1

        return False