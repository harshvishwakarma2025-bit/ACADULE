from flask import Blueprint, request
from models import ClassModel, Department
from database import db
from utils import success_response, error_response
from validators import validate_payload, validate_positive_integer

classes_bp = Blueprint("classes", __name__)

@classes_bp.route("", methods=["GET"])
def get_classes():
    dept_id = request.args.get("department_id", type=int)
    semester = request.args.get("semester", type=int)
    section = request.args.get("section")

    query = ClassModel.query
    if dept_id:
        query = query.filter_by(department_id=dept_id)
    if semester:
        query = query.filter_by(semester=semester)
    if section:
        query = query.filter_by(section=section)

    return success_response([c.to_dict() for c in query.order_by(ClassModel.id.asc()).all()])

@classes_bp.route("/<int:class_id>", methods=["GET"])
def get_class(class_id):
    cls = ClassModel.query.get_or_404(class_id)
    return success_response(cls.to_dict())

@classes_bp.route("", methods=["POST"])
def create_class():
    data = request.get_json() or {}
    ok, err = validate_payload(data, ["department_id", "name", "semester", "section", "academic_year"])
    if not ok:
        return error_response(err, status_code=400)

    if not Department.query.get(data["department_id"]):
        return error_response("Referenced department does not exist.", status_code=404)

    is_valid_sem, sem_val = validate_positive_integer(data["semester"], "Semester")
    if not is_valid_sem or sem_val > 12:
        return error_response("Invalid semester specified.", status_code=400)

    student_count = data.get("student_count", 60)
    is_valid_cnt, count_val = validate_positive_integer(student_count, "Student count")
    if not is_valid_cnt:
        return error_response(count_val, status_code=400)

    cls = ClassModel(
        department_id=data["department_id"],
        name=data["name"].strip(),
        semester=sem_val,
        section=data["section"].strip().upper(),
        academic_year=data["academic_year"].strip(),
        student_count=count_val
    )
    db.session.add(cls)
    db.session.commit()
    return success_response(cls.to_dict(), "Class created successfully.", 201)

@classes_bp.route("/<int:class_id>", methods=["PUT"])
def update_class(class_id):
    cls = ClassModel.query.get_or_404(class_id)
    data = request.get_json() or {}

    if "name" in data:
        cls.name = data["name"].strip()
    if "semester" in data:
        cls.semester = int(data["semester"])
    if "section" in data:
        cls.section = data["section"].strip().upper()
    if "academic_year" in data:
        cls.academic_year = data["academic_year"].strip()
    if "student_count" in data:
        cls.student_count = int(data["student_count"])

    db.session.commit()
    return success_response(cls.to_dict(), "Class updated successfully.")

@classes_bp.route("/<int:class_id>", methods=["DELETE"])
def delete_class(class_id):
    cls = ClassModel.query.get_or_404(class_id)
    db.session.delete(cls)
    db.session.commit()
    return success_response(message="Class deleted successfully.")