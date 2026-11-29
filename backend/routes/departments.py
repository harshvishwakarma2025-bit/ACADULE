from flask import Blueprint, request
from models import Department
from database import db
from utils import success_response, error_response
from validators import validate_payload

departments_bp = Blueprint("departments", __name__)

@departments_bp.route("", methods=["GET"])
def get_departments():
    depts = Department.query.order_by(Department.id.asc()).all()
    return success_response([d.to_dict() for d in depts])

@departments_bp.route("/<int:dept_id>", methods=["GET"])
def get_department(dept_id):
    dept = Department.query.get_or_404(dept_id)
    return success_response(dept.to_dict())

@departments_bp.route("", methods=["POST"])
def create_department():
    data = request.get_json() or {}
    ok, err = validate_payload(data, ["name", "code"])
    if not ok:
        return error_response(err, status_code=400)

    if Department.query.filter((Department.name == data["name"]) | (Department.code == data["code"])).first():
        return error_response("A department with that name or code already exists.", "ConflictError", status_code=409)

    dept = Department(name=data["name"].strip(), code=data["code"].strip().upper())
    db.session.add(dept)
    db.session.commit()
    return success_response(dept.to_dict(), "Department created successfully.", 201)

@departments_bp.route("/<int:dept_id>", methods=["PUT"])
def update_department(dept_id):
    dept = Department.query.get_or_404(dept_id)
    data = request.get_json() or {}

    if "name" in data and data["name"].strip():
        dept.name = data["name"].strip()
    if "code" in data and data["code"].strip():
        dept.code = data["code"].strip().upper()

    db.session.commit()
    return success_response(dept.to_dict(), "Department updated successfully.")

@departments_bp.route("/<int:dept_id>", methods=["DELETE"])
def delete_department(dept_id):
    dept = Department.query.get_or_404(dept_id)
    db.session.delete(dept)
    db.session.commit()
    return success_response(message="Department removed successfully.")