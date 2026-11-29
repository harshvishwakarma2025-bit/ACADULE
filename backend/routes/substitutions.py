import logging
from datetime import datetime
from flask import Blueprint, request
from models import (
    TeacherAbsence, LectureSubstitution, Notification,
    Teacher, ClassModel, User
)
from database import db
from utils import success_response, error_response
from services.substitution_manager import SubstitutionManager

substitutions_bp = Blueprint("substitutions", __name__)
logger = logging.getLogger("acadule.substitutions_routes")


# ─────────────────────────────────────────────────────────────────────────────
# 1. TEACHER ABSENCES MANAGEMENT
# ─────────────────────────────────────────────────────────────────────────────

@substitutions_bp.route("/absences", methods=["GET"])
def get_absences():
    """Retrieve recorded teacher absences with optional date/day filtering."""
    date_str = request.args.get("date")
    day_str = request.args.get("day")
    absences = SubstitutionManager.get_absences(date_str, day_str)
    return success_response([a.to_dict() for a in absences])


@substitutions_bp.route("/absences", methods=["POST"])
@substitutions_bp.route("/absence", methods=["POST"])
def record_absences():
    """
    Record teacher absences (e.g. 3 teachers absent on a given date).
    Payload: { "teacher_ids": [1, 2, 3], "date": "2026-10-26", "day": "Monday", "reason": "Sick Leave" }
    """
    data = request.get_json(silent=True) or {}
    teacher_ids = data.get("teacher_ids", [])
    date_str = data.get("date")
    day_str = data.get("day")
    reason = data.get("reason", "On Leave")

    if not teacher_ids:
        return error_response("At least one teacher_id must be provided.", status_code=400)
    if not date_str or not day_str:
        return error_response("Both 'date' (YYYY-MM-DD) and 'day' (e.g. 'Monday') are required.", status_code=400)

    try:
        recorded = SubstitutionManager.record_absences(date_str, day_str, teacher_ids, reason)
        return success_response(
            [r.to_dict() for r in recorded],
            message=f"Successfully recorded absence for {len(recorded)} teacher(s).",
            status_code=201
        )
    except Exception as e:
        logger.error(f"Error recording absences: {e}")
        return error_response(f"Failed to record absences: {str(e)}", status_code=500)


@substitutions_bp.route("/absences/<int:absence_id>", methods=["DELETE"])
def remove_absence(absence_id):
    """Cancel/remove an absence record and clear any associated substitutions."""
    success = SubstitutionManager.clear_absence(absence_id)
    if success:
        return success_response(message="Absence cancelled and linked substitutions removed.")
    return error_response("Absence record not found.", status_code=404)


# ─────────────────────────────────────────────────────────────────────────────
# 2. PROXY / SUBSTITUTION ALLOCATION ENGINE
# ─────────────────────────────────────────────────────────────────────────────

@substitutions_bp.route("/auto-assign", methods=["POST"])
def auto_assign():
    """
    Run intelligent proxy allocation for absent teachers.
    
    Payload:
      {
        "date": "2026-10-26",
        "day": "Monday",
        "teacher_ids": [1, 2, 3],   // optional, defaults to all recorded absent teachers for this date
        "reason": "Personal Leave"
      }
    """
    data = request.get_json(silent=True) or {}
    date_str = data.get("date")
    day_str = data.get("day")
    teacher_ids = data.get("teacher_ids")
    reason = data.get("reason", "Leave")

    if not date_str or not day_str:
        return error_response("Both 'date' and 'day' are required.", status_code=400)

    # If teacher_ids not explicitly provided, pull from recorded absences for this date
    if not teacher_ids:
        absences = TeacherAbsence.query.filter_by(date=date_str).all()
        teacher_ids = [a.teacher_id for a in absences]

    if not teacher_ids:
        return error_response("No absent teachers specified or found for this date.", status_code=400)

    try:
        result = SubstitutionManager.auto_assign_substitutes(
            date_str=date_str,
            day_str=day_str,
            absent_teacher_ids=teacher_ids,
            reason=reason
        )
        return success_response(result, message=result.get("message", "Substitutions processed."))
    except Exception as e:
        logger.error(f"Error in auto_assign: {e}", exc_info=True)
        return error_response(f"Substitution assignment failed: {str(e)}", status_code=500)


@substitutions_bp.route("", methods=["GET"])
@substitutions_bp.route("/proxies", methods=["GET"])
def get_substitutions():
    """List substitutions with optional filtering by date, day, or class_id."""
    date_str = request.args.get("date")
    day_str = request.args.get("day")
    class_id = request.args.get("class_id", type=int)

    subs = SubstitutionManager.get_substitutions_for_view(date_str, day_str, class_id)
    return success_response([s.to_dict() for s in subs])


# ─────────────────────────────────────────────────────────────────────────────
# 3. TARGETED NOTIFICATIONS (CLASS-SCOPED)
# ─────────────────────────────────────────────────────────────────────────────

@substitutions_bp.route("/notifications", methods=["GET"])
def get_notifications():
    """
    Retrieve notifications with strict audience scoping:
    - If student: strictly sees notifications matching their `class_id` or targeted to all/student.
      Crucially, does NOT see notifications for other classes.
    - If faculty: sees notifications targeted to their user_id, or their assigned classes, or faculty.
    - If admin / no filter: returns full notification log.
    """
    class_id = request.args.get("class_id", type=int)
    role = request.args.get("role", "").lower().strip()
    user_id = request.args.get("user_id", type=int)
    date_str = request.args.get("date")

    query = Notification.query

    if date_str:
        query = query.filter((Notification.date == date_str) | (Notification.date == None))

    if role == "student":
        # Students MUST ONLY receive notifications for their own class
        if class_id:
            query = query.filter(
                (Notification.target_class_id == class_id) |
                ((Notification.target_class_id == None) & (Notification.target_role.in_(["all", "student"])))
            )
        else:
            # If no class assigned, only general student alerts
            query = query.filter(
                (Notification.target_class_id == None) & (Notification.target_role.in_(["all", "student"]))
            )
        # Exclude faculty-only direct messages
        query = query.filter(Notification.target_role != "faculty")

    elif role == "faculty":
        filters = [
            Notification.target_role.in_(["all", "faculty"]),
        ]
        if user_id:
            filters.append(Notification.target_user_id == user_id)
        if class_id:
            filters.append(Notification.target_class_id == class_id)
        
        # Combine with OR logic for faculty
        from sqlalchemy import or_
        query = query.filter(or_(*filters))

    elif class_id:
        query = query.filter(Notification.target_class_id == class_id)

    notifications = query.order_by(Notification.created_at.desc()).limit(50).all()
    return success_response([n.to_dict() for n in notifications])


@substitutions_bp.route("/notifications/<int:notif_id>/read", methods=["POST"])
def mark_notification_read(notif_id):
    """Mark a notification as read."""
    notif = Notification.query.get_or_404(notif_id)
    notif.is_read = True
    db.session.commit()
    return success_response({"id": notif.id, "is_read": True}, message="Notification marked as read.")
