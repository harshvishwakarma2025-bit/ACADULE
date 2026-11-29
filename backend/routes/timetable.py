from flask import Blueprint, request
from models import TimetableEntry
from database import db
from utils import success_response, error_response
from scheduler import run_scheduler

timetable_bp = Blueprint("timetable", __name__)

@timetable_bp.route("", methods=["GET"])
def get_timetable():
    class_id = request.args.get("class_id", type=int)
    teacher_id = request.args.get("teacher_id", type=int)
    room_id = request.args.get("room_id", type=int)
    day = request.args.get("day")

    query = TimetableEntry.query
    if class_id:
        query = query.filter_by(class_id=class_id)
    if teacher_id:
        query = query.filter_by(teacher_id=teacher_id)
    if room_id:
        query = query.filter_by(room_id=room_id)
    if day:
        query = query.filter_by(day=day)

    entries = query.order_by(TimetableEntry.day, TimetableEntry.period_id).all()
    return success_response([e.to_dict() for e in entries])

@timetable_bp.route("/generate", methods=["POST"])
def generate_timetable_api():
    payload = request.get_json() or {}
    academic_year = payload.get("academic_year")
    semester = payload.get("semester")

    success, errors, entries = run_scheduler(academic_year=academic_year, semester=semester)

    if not success:
        return error_response(
            message="Timetable could not be generated because required constraints cannot be satisfied.",
            error_type="ConstraintSatisfactionError",
            errors=errors,
            status_code=400
        )

    return success_response(
        data=[e.to_dict() for e in entries],
        message="Timetable generated successfully.",
        status_code=200
    )

@timetable_bp.route("/class/<int:class_id>", methods=["GET"])
def get_class_timetable(class_id):
    entries = TimetableEntry.query.filter_by(class_id=class_id).order_by(TimetableEntry.period_id).all()
    return success_response([e.to_dict() for e in entries])

@timetable_bp.route("/teacher/<int:teacher_id>", methods=["GET"])
def get_teacher_timetable(teacher_id):
    entries = TimetableEntry.query.filter_by(teacher_id=teacher_id).order_by(TimetableEntry.period_id).all()
    return success_response([e.to_dict() for e in entries])

@timetable_bp.route("/room/<int:room_id>", methods=["GET"])
def get_room_timetable(room_id):
    entries = TimetableEntry.query.filter_by(room_id=room_id).order_by(TimetableEntry.period_id).all()
    return success_response([e.to_dict() for e in entries])

@timetable_bp.route("", methods=["DELETE"])
def clear_timetable():
    from models import LectureSubstitution
    LectureSubstitution.query.delete()
    TimetableEntry.query.delete()
    db.session.commit()
    db.session.expunge_all()
    return success_response(message="All scheduled timetable records have been cleared.")