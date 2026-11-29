from flask import Blueprint, request
from models import WorkingDay, Period, BreakPeriod, TeacherAssignment, SystemPreference
from database import db
from utils import success_response, error_response

settings_bp = Blueprint("settings", __name__)

@settings_bp.route("/preferences", methods=["GET"])
def get_preferences():
    pref = SystemPreference.query.first()
    if not pref:
        pref = SystemPreference()
        db.session.add(pref)
        db.session.commit()
    return success_response(pref.to_dict())

@settings_bp.route("/preferences", methods=["PUT"])
def update_preferences():
    data = request.get_json() or {}
    pref = SystemPreference.query.first()
    if not pref:
        pref = SystemPreference()
        db.session.add(pref)

    if "institute_name" in data and str(data["institute_name"]).strip():
        pref.institute_name = str(data["institute_name"]).strip()
    if "academic_year" in data and str(data["academic_year"]).strip():
        pref.academic_year = str(data["academic_year"]).strip()
    if "period_duration" in data:
        try:
            pref.period_duration = max(15, min(180, int(data["period_duration"])))
        except (ValueError, TypeError):
            pass
    if "admin_email" in data and str(data["admin_email"]).strip():
        pref.admin_email = str(data["admin_email"]).strip()

    db.session.commit()
    return success_response(pref.to_dict(), message="Institutional preferences updated successfully.")

@settings_bp.route("", methods=["GET"])
def get_settings():
    days = WorkingDay.query.order_by(WorkingDay.order_index).all()
    periods = Period.query.order_by(Period.period_number).all()
    breaks = BreakPeriod.query.all()
    pref = SystemPreference.query.first()
    if not pref:
        pref = SystemPreference()
        db.session.add(pref)
        db.session.commit()

    return success_response({
        "working_days": [d.to_dict() for d in days],
        "periods": [p.to_dict() for p in periods],
        "breaks": [b.to_dict() for b in breaks],
        "academic_year": pref.academic_year,
        "institute_name": pref.institute_name,
        "preferences": pref.to_dict()
    })


@settings_bp.route("", methods=["PUT"])
def update_settings():
    data = request.get_json() or {}
    if "working_days" in data:
        for item in data["working_days"]:
            day_obj = WorkingDay.query.filter_by(day=item.get("day")).first()
            if day_obj and "is_active" in item:
                day_obj.is_active = bool(item["is_active"])

    if "periods" in data:
        for item in data["periods"]:
            # Support both period_number and id as lookup key
            period_id = item.get("period_number") or item.get("id")
            if period_id is None:
                continue
            period_obj = Period.query.filter_by(period_number=period_id).first()
            if period_obj:
                if "name" in item:
                    period_obj.name = item["name"]
                if "start_time" in item:
                    period_obj.start_time = item["start_time"]
                if "end_time" in item:
                    period_obj.end_time = item["end_time"]
                if "is_break" in item:
                    period_obj.is_break = bool(item["is_break"])

    db.session.commit()
    return success_response(message="Configuration settings updated.")

# Teacher-Subject Assignments Endpoints
@settings_bp.route("/assignments", methods=["GET"])
def get_assignments():
    assignments = TeacherAssignment.query.all()
    return success_response([a.to_dict() for a in assignments])

@settings_bp.route("/assignments", methods=["POST"])
def create_assignment():
    data = request.get_json() or {}
    t_id = data.get("teacher_id")
    s_id = data.get("subject_id")
    c_id = data.get("class_id")

    if not all([t_id, s_id, c_id]):
        return error_response("teacher_id, subject_id, and class_id are all required.", status_code=400)

    exists = TeacherAssignment.query.filter_by(teacher_id=t_id, subject_id=s_id, class_id=c_id).first()
    if exists:
        return error_response("Assignment already exists.", "ConflictError", status_code=409)

    assignment = TeacherAssignment(teacher_id=t_id, subject_id=s_id, class_id=c_id)
    db.session.add(assignment)
    db.session.commit()
    return success_response(assignment.to_dict(), "Teacher assigned to subject successfully.", 201)

@settings_bp.route("/assignments/<int:assign_id>", methods=["DELETE"])
def delete_assignment(assign_id):
    a = TeacherAssignment.query.get_or_404(assign_id)
    db.session.delete(a)
    db.session.commit()
    return success_response(message="Assignment removed.")