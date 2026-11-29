import sys
from app import create_app
from database import db
from models import (
    User, Department, ClassModel, Teacher, Subject,
    Room, WorkingDay, Period, BreakPeriod,
    ConstraintSetting, TeacherAssignment
)

def seed_database():
    app = create_app()
    with app.app_context():
        print("Clearing existing database tables...")
        db.drop_all()
        db.create_all()

        print("Seeding Departments...")
        cse = Department(name="Computer Science & Engineering", code="CSE")
        it = Department(name="Information Technology", code="IT")
        ece = Department(name="Electronics & Communication", code="ECE")
        db.session.add_all([cse, it, ece])
        db.session.commit()

        print("Seeding Working Days...")
        days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
        for idx, day in enumerate(days):
            db.session.add(WorkingDay(day=day, is_active=True, order_index=idx))

        print("Seeding Periods & Breaks...")
        periods = [
            Period(period_number=1, name="Period 1", start_time="09:00", end_time="10:00", is_break=False),
            Period(period_number=2, name="Period 2", start_time="10:00", end_time="11:00", is_break=False),
            Period(period_number=3, name="Period 3", start_time="11:00", end_time="12:00", is_break=False),
            Period(period_number=4, name="Lunch Break", start_time="12:00", end_time="12:30", is_break=True),
            Period(period_number=5, name="Period 4", start_time="12:30", end_time="01:30", is_break=False),
            Period(period_number=6, name="Period 5", start_time="01:30", end_time="02:30", is_break=False),
            Period(period_number=7, name="Period 6", start_time="02:30", end_time="03:30", is_break=False),
        ]
        db.session.add_all(periods)

        db.session.add(BreakPeriod(
            name="Afternoon Lunch Interval",
            start_time="12:00",
            end_time="12:30",
            days=days
        ))

        print("Seeding Constraint Definitions...")
        constraints = [
            ConstraintSetting(name="Teacher Conflict", constraint_type="HARD", is_enabled=True, description="No teacher double bookings"),
            ConstraintSetting(name="Room Conflict", constraint_type="HARD", is_enabled=True, description="No room double bookings"),
            ConstraintSetting(name="Class Conflict", constraint_type="HARD", is_enabled=True, description="No class overlap"),
            ConstraintSetting(name="Laboratory Requirement", constraint_type="HARD", is_enabled=True, description="Practicals require lab rooms"),
            ConstraintSetting(name="Faculty Unavailability", constraint_type="HARD", is_enabled=True, description="Honor unavailable periods"),
            ConstraintSetting(name="Break Period Integrity", constraint_type="HARD", is_enabled=True, description="No classes during lunch break"),
            ConstraintSetting(name="Room Capacity", constraint_type="HARD", is_enabled=True, description="Room capacity must fit students"),
            ConstraintSetting(name="Even Subject Distribution", constraint_type="SOFT", is_enabled=True, description="Distribute subjects across days")
        ]
        db.session.add_all(constraints)
        db.session.commit()

        print("Seeding Classes...")
        cse_3a = ClassModel(department_id=cse.id, name="B.Tech CSE", semester=3, section="A", academic_year="2026-27", student_count=60)
        cse_3b = ClassModel(department_id=cse.id, name="B.Tech CSE", semester=3, section="B", academic_year="2026-27", student_count=55)
        db.session.add_all([cse_3a, cse_3b])
        db.session.commit()

        print("Seeding Teachers...")
        all_active_periods = [1, 2, 3, 5, 6, 7] # 4 is lunch break
        full_avail = {day: all_active_periods for day in days}

        t1 = Teacher(name="Dr. Rahul Sharma", employee_id="T001", email="rahul@college.edu", department_id=cse.id, available_days=days, available_periods=full_avail)
        t2 = Teacher(name="Prof. Amit Verma", employee_id="T002", email="amit@college.edu", department_id=cse.id, available_days=days, available_periods=full_avail)
        t3 = Teacher(name="Dr. Priya Singh", employee_id="T003", email="priya@college.edu", department_id=cse.id, available_days=days, available_periods=full_avail)
        t4 = Teacher(name="Prof. Neha Gupta", employee_id="T004", email="neha@college.edu", department_id=cse.id, available_days=days, available_periods=full_avail)
        t5 = Teacher(name="Dr. Sandeep Kumar", employee_id="T005", email="sandeep@college.edu", department_id=cse.id, available_days=days, available_periods=full_avail)
        db.session.add_all([t1, t2, t3, t4, t5])
        db.session.commit()

        print("Seeding Rooms...")
        r101 = Room(name="Lecture Hall 101", room_number="R-101", room_type="Classroom", capacity=70, department_id=cse.id, available_days=days, available_periods=full_avail)
        r102 = Room(name="Lecture Hall 102", room_number="R-102", room_type="Classroom", capacity=70, department_id=cse.id, available_days=days, available_periods=full_avail)
        lab1 = Room(name="Programming Lab 1", room_number="LAB-101", room_type="Lab", capacity=65, department_id=cse.id, available_days=days, available_periods=full_avail)
        lab2 = Room(name="Database Lab", room_number="LAB-102", room_type="Lab", capacity=65, department_id=cse.id, available_days=days, available_periods=full_avail)
        db.session.add_all([r101, r102, lab1, lab2])
        db.session.commit()

        print("Seeding Subjects...")
        s1 = Subject(name="Data Structures", code="CS301", subject_type="Theory", periods_per_week=4, requires_lab=False, preferred_duration=1, department_id=cse.id)
        s2 = Subject(name="Database Management System", code="CS302", subject_type="Theory", periods_per_week=4, requires_lab=False, preferred_duration=1, department_id=cse.id)
        s3 = Subject(name="Computer Organization", code="CS303", subject_type="Theory", periods_per_week=3, requires_lab=False, preferred_duration=1, department_id=cse.id)
        s4 = Subject(name="Discrete Mathematics", code="CS304", subject_type="Theory", periods_per_week=3, requires_lab=False, preferred_duration=1, department_id=cse.id)
        s5 = Subject(name="DBMS Lab", code="CS305", subject_type="Practical", periods_per_week=2, requires_lab=True, preferred_duration=2, department_id=cse.id)
        s6 = Subject(name="Python Programming Lab", code="CS306", subject_type="Practical", periods_per_week=2, requires_lab=True, preferred_duration=2, department_id=cse.id)
        db.session.add_all([s1, s2, s3, s4, s5, s6])
        db.session.commit()

        print("Seeding Teacher-Subject-Class Assignments...")
        assignments = [
            # CSE 3A
            TeacherAssignment(teacher_id=t1.id, subject_id=s2.id, class_id=cse_3a.id), # Dr. Sharma -> DBMS
            TeacherAssignment(teacher_id=t2.id, subject_id=s1.id, class_id=cse_3a.id), # Prof. Verma -> DS
            TeacherAssignment(teacher_id=t3.id, subject_id=s3.id, class_id=cse_3a.id), # Dr. Priya -> COA
            TeacherAssignment(teacher_id=t4.id, subject_id=s4.id, class_id=cse_3a.id), # Prof. Neha -> Discrete Maths
            TeacherAssignment(teacher_id=t1.id, subject_id=s5.id, class_id=cse_3a.id), # Dr. Sharma -> DBMS Lab
            TeacherAssignment(teacher_id=t5.id, subject_id=s6.id, class_id=cse_3a.id), # Dr. Sandeep -> Python Lab

            # CSE 3B
            TeacherAssignment(teacher_id=t1.id, subject_id=s2.id, class_id=cse_3b.id), # Dr. Sharma -> DBMS
            TeacherAssignment(teacher_id=t2.id, subject_id=s1.id, class_id=cse_3b.id), # Prof. Verma -> DS
            TeacherAssignment(teacher_id=t3.id, subject_id=s3.id, class_id=cse_3b.id), # Dr. Priya -> COA
            TeacherAssignment(teacher_id=t4.id, subject_id=s4.id, class_id=cse_3b.id), # Prof. Neha -> Discrete Maths
            TeacherAssignment(teacher_id=t1.id, subject_id=s5.id, class_id=cse_3b.id), # Dr. Sharma -> DBMS Lab
            TeacherAssignment(teacher_id=t5.id, subject_id=s6.id, class_id=cse_3b.id), # Dr. Sandeep -> Python Lab
        ]
        db.session.add_all(assignments)
        db.session.commit()

        print("Seeding Default Users...")
        default_admin = User.create(
            full_name="Admin Coordinator",
            email="admin@glbajajgroup.org",
            plain_password="Admin@1234",
            account_type="faculty",
            employee_id="FAC001",
            account_status="active",
        )
        default_student = User.create(
            full_name="Aarav Sharma",
            email="student@glbajajgroup.org",
            plain_password="Student@1234",
            account_type="student",
            roll_number="2101920100001",
            account_status="active",
            class_id=cse_3a.id,
        )
        db.session.add_all([default_admin, default_student])
        db.session.commit()

        print("Seed operation completed successfully. System ready for timetable generation.")

if __name__ == "__main__":
    seed_database()