from flask import Blueprint, request
from models import Subject, Department
from database import db
from utils import success_response, error_response
from validators import validate_payload, validate_positive_integer

subjects_bp = Blueprint("subjects", __name__)

@subjects_bp.route("", methods=["GET"])
def get_subjects():
    dept_id = request.args.get("department_id", type=int)
    query = Subject.query
    if dept_id:
        query = query.filter_by(department_id=dept_id)
    return success_response([s.to_dict() for s in query.order_by(Subject.id.asc()).all()])

@subjects_bp.route("/<int:subject_id>", methods=["GET"])
def get_subject(subject_id):
    subject = Subject.query.get_or_404(subject_id)
    return success_response(subject.to_dict())

@subjects_bp.route("", methods=["POST"])
def create_subject():
    data = request.get_json() or {}
    ok, err = validate_payload(data, ["name", "code", "department_id"])
    if not ok:
        return error_response(err, status_code=400)

    if not Department.query.get(data["department_id"]):
        return error_response("Department does not exist.", status_code=404)

    if Subject.query.filter_by(code=data["code"].strip().upper()).first():
        return error_response("Subject code already registered.", "ConflictError", status_code=409)

    periods_per_week = data.get("periods_per_week", 4)
    is_valid_p, p_val = validate_positive_integer(periods_per_week, "Periods per week")
    if not is_valid_p:
        return error_response(p_val, status_code=400)

    preferred_duration = data.get("preferred_duration", 1)
    requires_lab = bool(data.get("requires_lab", False))
    subject_type = data.get("subject_type", "Theory")

    if subject_type.lower() in ["lab", "practical"]:
        requires_lab = True

    subject = Subject(
        name=data["name"].strip(),
        code=data["code"].strip().upper(),
        subject_type=subject_type,
        periods_per_week=p_val,
        requires_lab=requires_lab,
        preferred_duration=preferred_duration,
        department_id=data["department_id"]
    )
    db.session.add(subject)
    db.session.commit()
    return success_response(subject.to_dict(), "Subject registered successfully.", 201)

@subjects_bp.route("/<int:subject_id>", methods=["PUT"])
def update_subject(subject_id):
    subject = Subject.query.get_or_404(subject_id)
    data = request.get_json() or {}

    if "name" in data:
        subject.name = data["name"].strip()
    if "periods_per_week" in data:
        subject.periods_per_week = int(data["periods_per_week"])
    if "requires_lab" in data:
        subject.requires_lab = bool(data["requires_lab"])
    if "preferred_duration" in data:
        subject.preferred_duration = int(data["preferred_duration"])
    if "subject_type" in data:
        subject.subject_type = data["subject_type"]

    db.session.commit()
    return success_response(subject.to_dict(), "Subject updated successfully.")

@subjects_bp.route("/<int:subject_id>", methods=["DELETE"])
def delete_subject(subject_id):
    subject = Subject.query.get_or_404(subject_id)
    db.session.delete(subject)
    db.session.commit()
    return success_response(message="Subject removed successfully.")