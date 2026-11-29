from collections import defaultdict
from models import TimetableEntry, Teacher, Room, Subject, ClassModel, Period

class ConflictDetector:
    """
    Examines existing or candidate timetable configurations and detects
    rigid hard constraint breaches and capacity violations.
    """
    @staticmethod
    def detect_all_conflicts(timetable_entries=None):
        if timetable_entries is None:
            timetable_entries = TimetableEntry.query.all()

        if not timetable_entries:
            return {
                "has_conflicts": False,
                "total_conflicts": 0,
                "conflicts": []
            }

        conflicts = []

        # Maps for slot overlap checking: (day, period_id) -> list of entries
        teacher_slots = defaultdict(list)
        room_slots = defaultdict(list)
        class_slots = defaultdict(list)

        # Subject weekly tally checking: (class_id, subject_id) -> count
        subject_period_counts = defaultdict(int)

        teachers_map = {t.id: t for t in Teacher.query.all()}
        rooms_map = {r.id: r for r in Room.query.all()}
        subjects_map = {s.id: s for s in Subject.query.all()}
        classes_map = {c.id: c for c in ClassModel.query.all()}
        periods_map = {p.id: p for p in Period.query.all()}

        for entry in timetable_entries:
            key = (entry.day, entry.period_id)
            teacher_slots[(entry.teacher_id, key)].append(entry)
            room_slots[(entry.room_id, key)].append(entry)
            class_slots[(entry.class_id, key)].append(entry)
            subject_period_counts[(entry.class_id, entry.subject_id)] += 1

            teacher = teachers_map.get(entry.teacher_id)
            room = rooms_map.get(entry.room_id)
            subject = subjects_map.get(entry.subject_id)
            target_class = classes_map.get(entry.class_id)
            period = periods_map.get(entry.period_id)

            period_desc = f"{entry.day} {period.name if period else f'Period {entry.period_id}'}"

            # 1. Break Period Check
            if period and period.is_break:
                conflicts.append({
                    "type": "Break Conflict",
                    "severity": "CRITICAL",
                    "message": f"Class {target_class.name if target_class else entry.class_id} has session scheduled during designated break {period.name} on {entry.day}."
                })

            # 2. Teacher Availability Check
            if teacher and teacher.available_periods:
                avail_periods = teacher.available_periods.get(entry.day, [])
                period_num = period.period_number if period else entry.period_id
                if period_num not in avail_periods:
                    conflicts.append({
                        "type": "Availability Conflict",
                        "severity": "HIGH",
                        "message": f"{teacher.name} is unavailable during {period_desc}."
                    })

            # 3. Room Availability Check
            if room and room.available_periods:
                avail_periods = room.available_periods.get(entry.day, [])
                period_num = period.period_number if period else entry.period_id
                if period_num not in avail_periods:
                    conflicts.append({
                        "type": "Room Availability Conflict",
                        "severity": "HIGH",
                        "message": f"Room {room.room_number} is flagged unavailable during {period_desc}."
                    })

            # 4. Room Type / Laboratory Check
            if subject and subject.requires_lab:
                if room and room.room_type.lower() != "lab":
                    conflicts.append({
                        "type": "Lab Conflict",
                        "severity": "HIGH",
                        "message": f"Practical subject {subject.name} ({subject.code}) assigned to non-lab facility {room.room_number} ({room.room_type})."
                    })

            # 5. Room Capacity Check
            if target_class and room:
                if target_class.student_count > room.capacity:
                    conflicts.append({
                        "type": "Capacity Conflict",
                        "severity": "MEDIUM",
                        "message": f"Class {target_class.name} ({target_class.student_count} students) exceeds Room {room.room_number} capacity ({room.capacity} seats)."
                    })

        # 6. Teacher Double-Booking
        for (teacher_id, (day, p_id)), entries in teacher_slots.items():
            if len(entries) > 1:
                t_name = teachers_map[teacher_id].name if teacher_id in teachers_map else f"Teacher ID {teacher_id}"
                p_name = periods_map[p_id].name if p_id in periods_map else f"Period {p_id}"
                conflicts.append({
                    "type": "Teacher Conflict",
                    "severity": "CRITICAL",
                    "message": f"{t_name} is assigned to {len(entries)} classes concurrently on {day} during {p_name}."
                })

        # 7. Room Double-Booking
        for (room_id, (day, p_id)), entries in room_slots.items():
            if len(entries) > 1:
                r_num = rooms_map[room_id].room_number if room_id in rooms_map else f"Room ID {room_id}"
                p_name = periods_map[p_id].name if p_id in periods_map else f"Period {p_id}"
                conflicts.append({
                    "type": "Room Conflict",
                    "severity": "CRITICAL",
                    "message": f"Room {r_num} is assigned to {len(entries)} distinct cohorts concurrently on {day} during {p_name}."
                })

        # 8. Class Section Overlap
        for (class_id, (day, p_id)), entries in class_slots.items():
            if len(entries) > 1:
                c_name = classes_map[class_id].name if class_id in classes_map else f"Class ID {class_id}"
                p_name = periods_map[p_id].name if p_id in periods_map else f"Period {p_id}"
                conflicts.append({
                    "type": "Class Conflict",
                    "severity": "CRITICAL",
                    "message": f"Class {c_name} has {len(entries)} overlapping sessions scheduled on {day} during {p_name}."
                })

        return {
            "has_conflicts": len(conflicts) > 0,
            "total_conflicts": len(conflicts),
            "conflicts": conflicts
        }