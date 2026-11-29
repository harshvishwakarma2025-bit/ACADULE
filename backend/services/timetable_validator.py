from services.conflict_detector import ConflictDetector

class TimetableValidator:
    """
    Validates candidate timetable sessions against all required hard rules.
    If hard constraints fail, rejection is deterministic with explicit diagnostics.
    """
    @staticmethod
    def validate(candidate_entries):
        if not candidate_entries:
            return False, ["No timetable entries produced for evaluation."]

        result = ConflictDetector.detect_all_conflicts(candidate_entries)
        if result["has_conflicts"]:
            reasons = [c["message"] for c in result["conflicts"]]
            return False, reasons

        return True, []