"""
Public Scheduler interface.
Wraps core services/timetable_generator execution pipeline.
"""
from services.timetable_generator import TimetableGenerator

def run_scheduler(academic_year=None, semester=None):
    generator = TimetableGenerator(academic_year=academic_year, semester=semester)
    success, errors, entries = generator.generate()
    return success, errors, entries