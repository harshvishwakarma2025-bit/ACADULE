import logging
from collections import defaultdict
from datetime import datetime
from database import db
from models import (
    Teacher, TimetableEntry, TeacherAssignment, ClassModel,
    Subject, Room, Period, TeacherAbsence, LectureSubstitution, Notification, User
)

logger = logging.getLogger("acadule.substitutions")

class SubstitutionManager:
    """
    Automated Teacher Absence & Proxy Allocation Engine.
    
    Constraints Enforced:
      1. Substitute teacher must be currently free during that day & period.
      2. Substitute teacher must NOT be marked absent on that date.
      3. Strict Workload Limit: 1 teacher can take AT MOST 2 lectures in the same
         class/section on the same day (including their own regular scheduled lecture).
      4. Targeted Notifications: Substitution notices are dispatched strictly to
         students and faculty of that specific class section (never broadcast to all).
    """

    @staticmethod
    def get_absences(date_str=None, day_str=None):
        query = TeacherAbsence.query
        if date_str:
            query = query.filter_by(date=date_str)
        if day_str:
            query = query.filter_by(day=day_str)
        return query.order_by(TeacherAbsence.created_at.desc()).all()

    @staticmethod
    def record_absences(date_str, day_str, teacher_ids, reason="On Leave"):
        """Record absent teachers for a specific date and day."""
        recorded = []
        for t_id in teacher_ids:
            teacher = Teacher.query.get(t_id)
            if not teacher:
                continue
            existing = TeacherAbsence.query.filter_by(teacher_id=t_id, date=date_str).first()
            if not existing:
                abs_record = TeacherAbsence(
                    teacher_id=t_id,
                    date=date_str,
                    day=day_str,
                    reason=reason
                )
                db.session.add(abs_record)
                recorded.append(abs_record)
            else:
                recorded.append(existing)
        db.session.commit()
        return recorded

    @staticmethod
    def clear_absence(absence_id):
        ab = TeacherAbsence.query.get(absence_id)
        if ab:
            # Also cancel substitutions linked to this absent teacher on that date
            LectureSubstitution.query.filter_by(
                original_teacher_id=ab.teacher_id,
                date=ab.date
            ).delete(synchronize_session=False)
            db.session.delete(ab)
            db.session.commit()
            return True
        return False

    @staticmethod
    def auto_assign_substitutes(date_str, day_str, absent_teacher_ids, reason="Leave"):
        """
        Executes the intelligent proxy allocation algorithm for all absent teachers.
        
        Rule 1: Teacher must be free in the target period.
        Rule 2: Teacher can teach at most 2 lectures total in that same class on that day.
        Rule 3: Notifications delivered only to class students and class teachers.
        """
        if not absent_teacher_ids:
            return {"success": False, "message": "No absent teachers specified.", "assignments": []}

        # 1. Ensure absences are recorded
        SubstitutionManager.record_absences(date_str, day_str, absent_teacher_ids, reason)

        # 2. Fetch all scheduled lecture slots for absent teachers on this day
        affected_entries = TimetableEntry.query.filter(
            TimetableEntry.day == day_str,
            TimetableEntry.teacher_id.in_(absent_teacher_ids)
        ).order_by(TimetableEntry.period_id.asc()).all()

        if not affected_entries:
            return {
                "success": True,
                "message": f"None of the {len(absent_teacher_ids)} absent teacher(s) have scheduled classes on {day_str}.",
                "assignments": []
            }

        # 3. Clear existing active substitutions for these specific slots on this date (idempotency)
        affected_entry_ids = [e.id for e in affected_entries]
        LectureSubstitution.query.filter(
            LectureSubstitution.timetable_entry_id.in_(affected_entry_ids),
            LectureSubstitution.date == date_str
        ).delete(synchronize_session=False)

        all_teachers = Teacher.query.all()
        absent_set = set(absent_teacher_ids)
        available_teachers = [t for t in all_teachers if t.id not in absent_set]

        # Tracking state during allocation:
        # substitute_busy_slots: set of (period_id, teacher_id)
        substitute_busy_slots = set()

        # teacher_daily_class_lectures: (teacher_id, class_id) -> int count
        teacher_daily_class_lectures = defaultdict(int)

        # Prepopulate with regular scheduled lectures on this day
        regular_entries_today = TimetableEntry.query.filter_by(day=day_str).all()
        for rentry in regular_entries_today:
            # If teacher is not absent, they take their regular class
            if rentry.teacher_id not in absent_set:
                teacher_daily_class_lectures[(rentry.teacher_id, rentry.class_id)] += 1

        results = []
        notifications_created = []

        for slot in affected_entries:
            target_class = slot.target_class
            subject = slot.subject
            orig_teacher = slot.teacher
            room = slot.room
            period = slot.period

            candidate_scores = []

            for cand in available_teachers:
                # Check 1: Is candidate free in this period on this day?
                # A. Regular schedule conflict check
                cand_has_regular_class = TimetableEntry.query.filter_by(
                    day=day_str,
                    period_id=slot.period_id,
                    teacher_id=cand.id
                ).first()
                if cand_has_regular_class:
                    continue  # Teacher is already lecturing another class

                # B. Dynamic substitution conflict check (already assigned in another section this period)
                if (slot.period_id, cand.id) in substitute_busy_slots:
                    continue  # Already assigned as proxy elsewhere in this period

                # C. Check teacher availability periods
                if cand.available_periods:
                    avail_periods = cand.available_periods.get(day_str, [])
                    if period and period.period_number not in avail_periods:
                        continue  # Marked unavailable during this period

                # Check 2: CRITICAL 2-LECTURE CONSTRAINT
                # "make sure 1 teacher can take only 2 lecture in the same class means teacher also teach first"
                current_lectures_in_this_class = teacher_daily_class_lectures[(cand.id, slot.class_id)]
                if current_lectures_in_this_class >= 2:
                    # REJECT: Teacher cannot exceed 2 lectures in the same class on the same day!
                    continue

                # Ranking heuristic:
                # - Highest priority: Teacher who already teaches this class (knows syllabus/students)
                #   and already has 1 regular lecture today ("teacher also teach first")
                score = 0
                is_assigned_to_class = TeacherAssignment.query.filter_by(
                    teacher_id=cand.id,
                    class_id=slot.class_id
                ).first() is not None

                if is_assigned_to_class:
                    score += 100
                    if current_lectures_in_this_class == 1:
                        score += 30  # Perfect fit: takes exactly their 2nd lecture in this class

                # Department affinity
                if cand.department_id == slot.target_class.department_id:
                    score += 40

                # Workload balance penalty: prioritize teachers with fewer total classes today
                total_classes_today = sum(
                    teacher_daily_class_lectures[(cand.id, cid)]
                    for cid in [c.id for c in ClassModel.query.all()]
                )
                score -= total_classes_today * 5

                candidate_scores.append((score, cand))

            if candidate_scores:
                # Pick candidate with highest score
                candidate_scores.sort(key=lambda x: x[0], reverse=True)
                best_substitute = candidate_scores[0][1]

                # Update tracking state
                substitute_busy_slots.add((slot.period_id, best_substitute.id))
                teacher_daily_class_lectures[(best_substitute.id, slot.class_id)] += 1

                sub_record = LectureSubstitution(
                    timetable_entry_id=slot.id,
                    class_id=slot.class_id,
                    subject_id=slot.subject_id,
                    original_teacher_id=slot.teacher_id,
                    substitute_teacher_id=best_substitute.id,
                    room_id=slot.room_id,
                    period_id=slot.period_id,
                    day=day_str,
                    date=date_str,
                    status="active"
                )
                db.session.add(sub_record)

                # ── RULE: TARGETED NOTIFICATION (ONLY CLASS STUDENTS & CLASS TEACHERS) ──
                # 1. Class-scoped notification for enrolled students of this specific section
                class_label = f"{target_class.name} Sem-{target_class.semester} {target_class.section}" if target_class else "Class"
                class_notif = Notification(
                    title=f"Faculty Substitution: {subject.code} - {subject.name}",
                    message=(
                        f"{orig_teacher.name} is on leave today. "
                        f"{best_substitute.name} will conduct your {period.name} "
                        f"({period.start_time} - {period.end_time}) lecture in Room {room.room_number}."
                    ),
                    category="substitution",
                    target_class_id=slot.class_id,
                    target_role="class",  # Strictly filtered to only this class's students & faculty
                    date=date_str
                )
                db.session.add(class_notif)
                notifications_created.append(class_notif)

                # 2. Direct notification to the substitute teacher
                sub_user = User.query.filter_by(email=best_substitute.email).first()
                teacher_notif = Notification(
                    title=f"Proxy Duty Assigned: {class_label} ({period.name})",
                    message=(
                        f"You have been assigned as proxy teacher for {class_label} during {period.name} "
                        f"({period.start_time} - {period.end_time}) in Room {room.room_number} for {subject.name} "
                        f"in place of {orig_teacher.name}."
                    ),
                    category="substitution",
                    target_class_id=slot.class_id,
                    target_role="faculty",
                    target_user_id=sub_user.id if sub_user else None,
                    date=date_str
                )
                db.session.add(teacher_notif)
                notifications_created.append(teacher_notif)

                results.append({
                    "status": "assigned",
                    "slot_id": slot.id,
                    "class_name": class_label,
                    "class_id": slot.class_id,
                    "subject": f"{subject.name} ({subject.code})",
                    "period": period.name,
                    "time": f"{period.start_time} - {period.end_time}",
                    "room": room.room_number,
                    "absent_teacher": orig_teacher.name,
                    "substitute_teacher": best_substitute.name,
                    "lectures_in_class_today": teacher_daily_class_lectures[(best_substitute.id, slot.class_id)]
                })
            else:
                # No eligible teacher could satisfy the constraints
                results.append({
                    "status": "unassigned",
                    "slot_id": slot.id,
                    "class_name": f"{target_class.name} Sem-{target_class.semester} {target_class.section}" if target_class else "Class",
                    "class_id": slot.class_id,
                    "subject": f"{subject.name} ({subject.code})",
                    "period": period.name,
                    "time": f"{period.start_time} - {period.end_time}",
                    "room": room.room_number,
                    "absent_teacher": orig_teacher.name,
                    "substitute_teacher": None,
                    "reason": "All free faculty have reached the 2-lecture daily limit for this class or are busy."
                })

        db.session.commit()

        assigned_count = sum(1 for r in results if r["status"] == "assigned")
        return {
            "success": True,
            "message": f"Assigned {assigned_count} substitute(s) across {len(affected_entries)} affected lecture(s).",
            "assignments": results,
            "notifications_dispatched": len(notifications_created)
        }

    @staticmethod
    def get_substitutions_for_view(date_str=None, day_str=None, class_id=None):
        query = LectureSubstitution.query
        if date_str:
            query = query.filter_by(date=date_str)
        if day_str:
            query = query.filter_by(day=day_str)
        if class_id:
            query = query.filter_by(class_id=class_id)
        return query.order_by(LectureSubstitution.period_id.asc()).all()
