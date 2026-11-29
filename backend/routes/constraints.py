from flask import Blueprint, request
from models import ConstraintSetting
from database import db
from utils import success_response, error_response

constraints_bp = Blueprint("constraints", __name__)

@constraints_bp.route("", methods=["GET"])
def get_constraints():
    items = ConstraintSetting.query.all()
    return success_response([c.to_dict() for c in items])

@constraints_bp.route("", methods=["POST"])
def add_constraint():
    data = request.get_json() or {}
    name = data.get("name")
    c_type = data.get("constraint_type", "HARD")
    if not name:
        return error_response("Constraint name required.", status_code=400)

    c = ConstraintSetting(
        name=name.strip(),
        constraint_type=c_type.upper(),
        is_enabled=data.get("is_enabled", True),
        description=data.get("description", "")
    )
    db.session.add(c)
    db.session.commit()
    return success_response(c.to_dict(), "Constraint registered.", 201)

@constraints_bp.route("/<int:c_id>", methods=["PUT"])
def update_constraint(c_id):
    c = ConstraintSetting.query.get_or_404(c_id)
    data = request.get_json() or {}
    if "is_enabled" in data:
        c.is_enabled = bool(data["is_enabled"])
    if "description" in data:
        c.description = data["description"]
    db.session.commit()
    return success_response(c.to_dict(), "Constraint state updated.")