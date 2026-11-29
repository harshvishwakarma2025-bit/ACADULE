from flask import Blueprint, request
from models import Teacher, Department
from database import db
from utils import success_response, error_response
from validators import validate_payload, validate_email

teachers_bp = Blueprint("teachers", __name__)

@teachers_bp.route("", methods=["GET"])
def get_teachers():
    dept_id = request.args.get("department_id", type=int)
    query = Teacher.query
    if dept_id:
        query = query.filter_by(department_id=dept_id)
    return success_response([t.to_dict() for t in query.order_by(Teacher.id.asc()).all()])

@teachers_bp.route("/<int:teacher_id>", methods=["GET"])
def get_teacher(teacher_id):
    teacher = Teacher.query.get_or_404(teacher_id)
    return success_response(teacher.to_dict())

@teachers_bp.route("", methods=["POST"])
def create_teacher():
    data = request.get_json() or {}
    ok, err = validate_payload(data, ["name", "employee_id", "email", "department_id"])
    if not ok:
        return error_response(err, status_code=400)

    if not validate_email(data["email"]):
        return error_response("Invalid email address format.", status_code=400)

    if not Department.query.get(data["department_id"]):
        return error_response("Associated department not found.", status_code=404)

    if Teacher.query.filter((Teacher.employee_id == data["employee_id"]) | (Teacher.email == data["email"])).first():
        return error_response("A teacher with that employee ID or email already exists.", "ConflictError", status_code=409)

    teacher = Teacher(
        name=data["name"].strip(),
        employee_id=data["employee_id"].strip(),
        email=data["email"].strip().lower(),
        department_id=data["department_id"],
        available_days=data.get("available_days", ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]),
        available_periods=data.get("available_periods", {})
    )
    db.session.add(teacher)
    db.session.commit()
    return success_response(teacher.to_dict(), "Teacher profile created.", 201)

@teachers_bp.route("/<int:teacher_id>", methods=["PUT"])
def update_teacher(teacher_id):
    teacher = Teacher.query.get_or_404(teacher_id)
    data = request.get_json() or {}

    if "name" in data:
        teacher.name = data["name"].strip()
    if "email" in data and validate_email(data["email"]):
        teacher.email = data["email"].strip().lower()
    if "available_days" in data:
        teacher.available_days = data["available_days"]
    if "available_periods" in data:
        teacher.available_periods = data["available_periods"]

    db.session.commit()
    return success_response(teacher.to_dict(), "Teacher updated successfully.")

@teachers_bp.route("/<int:teacher_id>", methods=["DELETE"])
def delete_teacher(teacher_id):
    teacher = Teacher.query.get_or_404(teacher_id)
    db.session.delete(teacher)
    db.session.commit()
    return success_response(message="Teacher profile deleted successfully.")