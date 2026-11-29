from flask import Blueprint
from services.conflict_detector import ConflictDetector
from utils import success_response

conflicts_bp = Blueprint("conflicts", __name__)

@conflicts_bp.route("", methods=["GET"])
def inspect_conflicts():
    report = ConflictDetector.detect_all_conflicts()
    return success_response(report, "Conflict scan completed.")

@conflicts_bp.route("/check", methods=["POST"])
def trigger_conflict_check():
    report = ConflictDetector.detect_all_conflicts()
    return success_response(report, "Real-time conflict check evaluated.")