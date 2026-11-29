from flask import Blueprint, request
from models import Room, Department
from database import db
from utils import success_response, error_response
from validators import validate_payload, validate_positive_integer

rooms_bp = Blueprint("rooms", __name__)

@rooms_bp.route("", methods=["GET"])
def get_rooms():
    room_type = request.args.get("room_type")
    query = Room.query
    if room_type:
        query = query.filter_by(room_type=room_type)
    return success_response([r.to_dict() for r in query.order_by(Room.id.asc()).all()])

@rooms_bp.route("/<int:room_id>", methods=["GET"])
def get_room(room_id):
    room = Room.query.get_or_404(room_id)
    return success_response(room.to_dict())

@rooms_bp.route("", methods=["POST"])
def create_room():
    data = request.get_json() or {}
    ok, err = validate_payload(data, ["name", "room_number", "capacity"])
    if not ok:
        return error_response(err, status_code=400)

    if Room.query.filter_by(room_number=data["room_number"].strip().upper()).first():
        return error_response("Room number is already registered.", "ConflictError", status_code=409)

    is_valid_cap, cap_val = validate_positive_integer(data["capacity"], "Capacity")
    if not is_valid_cap:
        return error_response(cap_val, status_code=400)

    dept_id = data.get("department_id")
    if dept_id and not Department.query.get(dept_id):
        return error_response("Referenced department not found.", status_code=404)

    room = Room(
        name=data["name"].strip(),
        room_number=data["room_number"].strip().upper(),
        room_type=data.get("room_type", "Classroom"),
        capacity=cap_val,
        department_id=dept_id,
        available_days=data.get("available_days", ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]),
        available_periods=data.get("available_periods", {})
    )
    db.session.add(room)
    db.session.commit()
    return success_response(room.to_dict(), "Room registered successfully.", 201)

@rooms_bp.route("/<int:room_id>", methods=["PUT"])
def update_room(room_id):
    room = Room.query.get_or_404(room_id)
    data = request.get_json() or {}

    if "name" in data:
        room.name = data["name"].strip()
    if "capacity" in data:
        room.capacity = int(data["capacity"])
    if "room_type" in data:
        room.room_type = data["room_type"]
    if "available_periods" in data:
        room.available_periods = data["available_periods"]

    db.session.commit()
    return success_response(room.to_dict(), "Room updated successfully.")

@rooms_bp.route("/<int:room_id>", methods=["DELETE"])
def delete_room(room_id):
    room = Room.query.get_or_404(room_id)
    db.session.delete(room)
    db.session.commit()
    return success_response(message="Room deleted successfully.")