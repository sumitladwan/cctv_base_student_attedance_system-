import ssl
import os
import time

# ── TLS 1.2 FORCE-PATCH (must run BEFORE importing motor/pymongo) ───────────
# Root cause of TLSV1_ALERT_INTERNAL_ERROR on Windows Python 3.14:
#
#   In Python 3.12+, ssl.SSLContext is a C extension type whose ENTIRE
#   initialization (creating the OpenSSL CTX struct) happens inside __new__.
#   ssl.SSLContext.__init__ is now simply object.__init__ — a no-op that
#   rejects any extra arguments.
#
#   The old patch called _orig_ssl_init(self, protocol, ...) which blew up:
#       TypeError: object.__init__() takes exactly one argument
#
# Fix: patch __init__ to ONLY set TLS 1.2 min/max — do NOT forward args to
#   the original __init__ since it is object.__init__ and accepts nothing.
#   The SSL context is already fully built by the time __init__ runs.

def _tls12_forced_init(self, *args, **kwargs):
    # Do NOT call original __init__ with args — it's object.__init__ in Py3.12+
    # and will raise TypeError if given protocol/extra args.
    try:
        self.minimum_version = ssl.TLSVersion.TLSv1_2
        self.maximum_version = ssl.TLSVersion.TLSv1_2
    except Exception:
        pass

ssl.SSLContext.__init__ = _tls12_forced_init
# ────────────────────────────────────────────────────────────────────────────

# Import AFTER the patch so Motor/PyMongo picks up the patched SSLContext
from motor.motor_asyncio import AsyncIOMotorClient

MONGO_URI = os.getenv(
    "MONGO_URI",
    "mongodb+srv://sumitladwan_db_user:fziYS1qEcZYbuuwN@cluster0.bqymt86.mongodb.net/?appName=Cluster0"
)

client = AsyncIOMotorClient(
    MONGO_URI,
    tls=True,
    tlsAllowInvalidCertificates=True,
    tlsAllowInvalidHostnames=True,
    serverSelectionTimeoutMS=30000,
    connectTimeoutMS=30000,
    socketTimeoutMS=30000,
)

# Database
db = client.face_attendance_db

# Collections
students_collection = db.students
attendance_collection = db.attendance
cctv_collection = db.cctv_cameras
settings_collection = db.settings
batches_collection = db.batches

async def save_student(student_id: str, name: str, face_encoding: list, batch: str = "Default"):
    """Save a student's profile to MongoDB."""
    student_data = {
        "student_id": student_id,
        "name": name,
        "face_encoding": face_encoding,
        "batch": batch
    }
    await students_collection.update_one(
        {"student_id": student_id},
        {"$set": student_data},
        upsert=True
    )

async def get_all_students(batch: str = None):
    """Retrieve all students with their face encodings."""
    query = {"batch": batch} if batch and batch != "All" else {}
    cursor = students_collection.find(query, {"_id": 0})
    students = await cursor.to_list(length=None)
    return students

async def create_batch(batch_name: str):
    """Create a new batch."""
    await batches_collection.update_one(
        {"name": batch_name},
        {"$setOnInsert": {"name": batch_name}},
        upsert=True
    )

async def delete_batch(batch_name: str):
    """Delete a batch."""
    await batches_collection.delete_one({"name": batch_name})

async def get_unique_batches():
    """Get a list of all distinct batches."""
    count = await batches_collection.count_documents({})
    if count == 0:
        student_batches = await students_collection.distinct("batch")
        if not student_batches:
            student_batches = ["Default"]
        for b in student_batches:
            await create_batch(b)

    cursor = batches_collection.find({}, {"_id": 0, "name": 1})
    batches = await cursor.to_list(length=None)
    return sorted([b["name"] for b in batches])

async def update_student_batch(student_id: str, batch: str):
    """Update a student's batch."""
    await students_collection.update_one(
        {"student_id": student_id},
        {"$set": {"batch": batch}}
    )

async def delete_student(student_id: str):
    """Delete a student from the database by student_id."""
    result = await students_collection.delete_one({"student_id": student_id})
    if result.deleted_count == 0:
        raise ValueError(f"Student '{student_id}' not found.")

async def mark_attendance(date_str: str, time_str: str, present_student_ids: list, batch: str = None):
    """Save attendance record for a specific date and time."""
    attendance_record = {
        "date": date_str,
        "time": time_str,
        "present_students": present_student_ids
    }
    if batch:
        attendance_record["batch"] = batch
    await attendance_collection.insert_one(attendance_record)

async def get_attendance_by_date(date_str: str):
    """Get all attendance records for a given date."""
    cursor = attendance_collection.find({"date": date_str}, {"_id": 0})
    records = await cursor.to_list(length=None)
    return records

async def save_cctv_camera(camera_id: str, name: str, rtsp_url: str, batch: str = "Default"):
    """Save a CCTV camera configuration."""
    camera_data = {
        "camera_id": camera_id,
        "name": name,
        "rtsp_url": rtsp_url,
        "batch": batch
    }
    await cctv_collection.update_one(
        {"camera_id": camera_id},
        {"$set": camera_data},
        upsert=True
    )

async def get_all_cctv_cameras():
    """Retrieve all CCTV cameras."""
    cursor = cctv_collection.find({}, {"_id": 0})
    cameras = await cursor.to_list(length=None)
    return cameras

async def delete_cctv_camera(camera_id: str):
    """Delete a CCTV camera."""
    await cctv_collection.delete_one({"camera_id": camera_id})

async def update_system_status(is_active: bool):
    """Update the CCTV attendance system status."""
    update_data = {"is_active": is_active}
    if is_active:
        update_data["last_started"] = time.time()

    await settings_collection.update_one(
        {"setting_id": "cctv_status"},
        {"$set": update_data},
        upsert=True
    )

async def get_system_status_full():
    """Get the CCTV attendance system status and last start time."""
    setting = await settings_collection.find_one({"setting_id": "cctv_status"}, {"_id": 0})
    if setting:
        return setting.get("is_active", False), setting.get("last_started", 0)
    return False, 0

async def get_system_status():
    """Get the CCTV attendance system status."""
    is_active, _ = await get_system_status_full()
    return is_active
