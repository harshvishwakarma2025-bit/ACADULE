from flask import Blueprint, request
from models import TeacherAssignment, Teacher, Subject, ClassModel
from database import db
from utils import success_response, error_response

assignments_bp = Blueprint("assignments", __name__)

@assignments_bp.route("", methods=["GET"])
def get_assignments():
    """List all teacher-subject-class assignments."""
    teacher_id = request.args.get("teacher_id", type=int)
    class_id = request.args.get("class_id", type=int)
    subject_id = request.args.get("subject_id", type=int)

    query = TeacherAssignment.query
    if teacher_id:
        query = query.filter_by(teacher_id=teacher_id)
    if class_id:
        query = query.filter_by(class_id=class_id)
    if subject_id:
        query = query.filter_by(subject_id=subject_id)

    assignments = query.all()
    return success_response([a.to_dict() for a in assignments])

@assignments_bp.route("/<int:assign_id>", methods=["GET"])
def get_assignment(assign_id):
    """Retrieve a single assignment by ID."""
    a = TeacherAssignment.query.get_or_404(assign_id)
    return success_response(a.to_dict())

@assignments_bp.route("", methods=["POST"])
def create_assignment():
    """Create a new teacher-subject-class assignment."""
    data = request.get_json(silent=True) or {}
    t_id = data.get("teacher_id")
    s_id = data.get("subject_id")
    c_id = data.get("class_id")

    if not all([t_id, s_id, c_id]):
        return error_response("teacher_id, subject_id, and class_id are all required.", status_code=400)

    # Verify foreign records exist
    if not Teacher.query.get(t_id):
        return error_response("Referenced teacher does not exist.", status_code=404)
    if not Subject.query.get(s_id):
        return error_response("Referenced subject does not exist.", status_code=404)
    if not ClassModel.query.get(c_id):
        return error_response("Referenced class does not exist.", status_code=404)

    exists = TeacherAssignment.query.filter_by(teacher_id=t_id, subject_id=s_id, class_id=c_id).first()
    if exists:
        return error_response("Assignment already exists.", "ConflictError", status_code=409)

    assignment = TeacherAssignment(teacher_id=t_id, subject_id=s_id, class_id=c_id)
    db.session.add(assignment)
    db.session.commit()
    return success_response(assignment.to_dict(), "Teacher assigned to subject successfully.", 201)

@assignments_bp.route("/<int:assign_id>", methods=["DELETE"])
def delete_assignment(assign_id):
    """Delete an assignment by ID."""
    a = TeacherAssignment.query.get_or_404(assign_id)
    db.session.delete(a)
    db.session.commit()
    return success_response(message="Assignment removed.")
