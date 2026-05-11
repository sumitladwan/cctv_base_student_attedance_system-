from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, StreamingResponse
from datetime import datetime
import database as db
import face_utils as fu
import os
import csv
import io
import openpyxl
import asyncio
from pydantic import BaseModel
import cctv_manager as cm

app = FastAPI(title="Face Attendance System")

class CameraConfig(BaseModel):
    camera_id: str
    name: str
    rtsp_url: str
    batch: str = "Default"

class BatchModel(BaseModel):
    name: str

class SystemStatus(BaseModel):
    is_active: bool

@app.on_event("startup")
async def startup_event():
    asyncio.create_task(cm.start_cctv_loop())

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Ensure static directory exists
os.makedirs("static", exist_ok=True)
app.mount("/static", StaticFiles(directory="static"), name="static")

@app.get("/")
async def read_index():
    return FileResponse('static/index.html')

@app.post("/api/register")
async def register_student(
    student_id: str = Form(...),
    name: str = Form(...),
    batch: str = Form("Default"),
    file: UploadFile = File(...)
):
    try:
        # Get face encoding
        encoding = await fu.get_encoding_from_upload(file)
        if not encoding:
            raise HTTPException(status_code=400, detail="No face detected in the uploaded image. Please provide a clear photo.")
            
        # Save to DB
        await db.save_student(student_id, name, encoding, batch)
        return {"status": "success", "message": f"Student {name} registered successfully in batch {batch}!"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/batches")
async def get_batches():
    try:
        batches = await db.get_unique_batches()
        if not batches:
            batches = ["Default"]
        return {"status": "success", "batches": batches}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/batches")
async def add_batch(batch: BatchModel):
    try:
        if not batch.name or not batch.name.strip():
            raise HTTPException(status_code=400, detail="Batch name cannot be empty")
        await db.create_batch(batch.name.strip())
        return {"status": "success", "message": f"Batch '{batch.name.strip()}' created successfully!"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/api/batches/{batch_name}")
async def delete_batch(batch_name: str):
    try:
        await db.delete_batch(batch_name)
        return {"status": "success", "message": f"Batch '{batch_name}' deleted successfully!"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/students")
async def get_all_students(batch: str = None):
    try:
        students = await db.get_all_students(batch)
        # Strip face_encoding to keep response lightweight
        result = [{"student_id": s["student_id"], "name": s.get("name", "Unknown"), "batch": s.get("batch", "Default")} for s in students]
        return {"status": "success", "students": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

class BatchUpdate(BaseModel):
    batch: str

@app.put("/api/students/{student_id}/batch")
async def update_batch(student_id: str, batch_update: BatchUpdate):
    try:
        await db.update_student_batch(student_id, batch_update.batch)
        return {"status": "success", "message": "Batch updated successfully"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/api/students/{student_id}")
async def delete_student(student_id: str):
    try:
        await db.delete_student(student_id)
        return {"status": "success", "message": f"Student '{student_id}' deleted successfully!"}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/attendance")
async def mark_group_attendance(
    file: UploadFile = File(...),
    batch: str = Form(None)
):
    try:
        # Get all students from DB
        all_students = await db.get_all_students()
        if not all_students:
            raise HTTPException(status_code=400, detail="No registered students found in the database. Please register students first.")
            
        if batch:
            students = [s for s in all_students if s.get("batch", "Default") == batch]
            if not students:
                raise HTTPException(status_code=400, detail=f"No students found in batch {batch}.")
        else:
            students = all_students
            
        known_encodings_dict = {
            s["student_id"]: s["face_encoding"] for s in students if "face_encoding" in s
        }
        
        # Match faces — returns (dict of id→face_b64, unknown_count)
        present_dict, unknown_faces_count = await fu.find_faces_in_group_photo(file, known_encodings_dict)
        present_student_ids = list(present_dict.keys())   # list for DB storage
        
        # Save attendance record to DB
        now = datetime.now()
        date_str = now.strftime("%Y-%m-%d")
        time_str = now.strftime("%H:%M:%S")
        
        await db.mark_attendance(date_str, time_str, present_student_ids, batch)
        
        # Save to local CSV file
        os.makedirs("reports", exist_ok=True)
        filename = f"reports/attendance_{date_str}_{time_str.replace(':', '-')}.csv"
        
        with open(filename, 'w', newline='') as csvfile:
            writer = csv.writer(csvfile)
            writer.writerow(["Student ID", "Name", "Status", "Date", "Time"])
            for s in students:
                sid = s["student_id"]
                status = "Present" if sid in present_student_ids else "Absent"
                writer.writerow([sid, s.get("name", "Unknown"), status, date_str, time_str])
        
        # Format response with student names
        id_to_name = {s["student_id"]: s.get("name", "Unknown") for s in students}
        present_details = [{"student_id": sid, "name": id_to_name.get(sid, "Unknown")} for sid in present_student_ids]
        
        msg = f"Attendance marked for {len(present_details)} students."
        if unknown_faces_count > 0:
            msg += f" (Warning: {unknown_faces_count} unknown faces detected)"
            print(f"[LOG] Failed recognition attempt: {unknown_faces_count} unknown faces detected in photo.")
            
        return {
            "status": "success",
            "message": msg,
            "date": date_str,
            "time": time_str,
            "present": present_details
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/dashboard")
async def get_dashboard_stats():
    try:
        students = await db.get_all_students()
        batches = await db.get_unique_batches()
        date_str = datetime.now().strftime("%Y-%m-%d")
        today_records = await db.get_attendance_by_date(date_str)
        
        total_students = len(students)
        total_batches = len(batches)
        
        present_today = set()
        for record in today_records:
            ps = record.get("present_students", [])
            if isinstance(ps, dict):
                present_today.update(ps.keys())
            else:
                for sid in ps:
                    present_today.add(sid)
                    
        present_count = len(present_today)
        absent_count = max(0, total_students - present_count)
        
        return {
            "status": "success",
            "total_students": total_students,
            "total_batches": total_batches,
            "today_present": present_count,
            "today_absent": absent_count,
            "date": date_str
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/students/{student_id}")
async def get_student_profile(student_id: str):
    try:
        student = await db.students_collection.find_one({"student_id": student_id}, {"_id": 0})
        if not student:
            raise HTTPException(status_code=404, detail="Student not found")
            
        all_records = await db.attendance_collection.find({}).to_list(length=None)
        student_batch = student.get("batch")
        
        # Total sessions for this student's batch or generic sessions
        batch_records = [r for r in all_records if r.get("batch") in [student_batch, None, ""]]
        total_sessions = len(batch_records)
        
        present_sessions = 0
        for r in batch_records:
            ps = r.get("present_students", [])
            if isinstance(ps, dict):
                if student_id in ps:
                    present_sessions += 1
            else:
                if student_id in ps:
                    present_sessions += 1
                    
        attendance_percentage = (present_sessions / total_sessions * 100) if total_sessions > 0 else 0
        
        # Don't send face encoding back to client
        if "face_encoding" in student:
            del student["face_encoding"]
            
        return {
            "status": "success",
            "student": student,
            "attendance_percentage": round(attendance_percentage, 1),
            "total_sessions": total_sessions,
            "present_sessions": present_sessions
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/attendance/today")
async def get_today_attendance():
    date_str = datetime.now().strftime("%Y-%m-%d")
    records = await db.get_attendance_by_date(date_str)
    return {"status": "success", "date": date_str, "records": records}

@app.get("/api/attendance/report")
async def get_attendance_report(date: str, batch: str = None):
    try:
        students = await db.get_all_students(batch)
        records = await db.get_attendance_by_date(date)
        
        present_data = {}
        for record in records:
            ps = record.get("present_students", [])
            if isinstance(ps, dict):
                for sid, face_b64 in ps.items():
                    present_data[str(sid)] = face_b64
            else:
                for sid in ps:
                    present_data[str(sid)] = ""
                
        report = []
        for s in students:
            sid = s["student_id"]
            status = "Present" if sid in present_data else "Absent"
            report.append({
                "student_id": sid,
                "name": s.get("name", "Unknown"),
                "status": status,
                "face_image": present_data.get(sid, "")
            })
            
        return {"status": "success", "date": date, "report": report}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/attendance/export")
async def export_attendance_csv(date: str, batch: str = None):
    try:
        students = await db.get_all_students(batch)
        records = await db.get_attendance_by_date(date)
        
        present_ids = set()
        for record in records:
            ps = record.get("present_students", [])
            if isinstance(ps, dict):
                present_ids.update(ps.keys())
            else:
                for sid in ps:
                    present_ids.add(sid)
                
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(["Student ID", "Name", "Status", "Date"])
        
        for s in students:
            status = "Present" if s["student_id"] in present_ids else "Absent"
            writer.writerow([s["student_id"], s.get("name", "Unknown"), status, date])
            
        output.seek(0)
        return StreamingResponse(
            iter([output.getvalue()]), 
            media_type="text/csv", 
            headers={"Content-Disposition": f"attachment; filename=attendance_{date}.csv"}
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/attendance/export_excel")
async def export_attendance_excel(date: str, batch: str = None):
    try:
        students = await db.get_all_students(batch)
        records = await db.get_attendance_by_date(date)
        
        present_ids = set()
        for record in records:
            ps = record.get("present_students", [])
            if isinstance(ps, dict):
                present_ids.update(ps.keys())
            else:
                for sid in ps:
                    present_ids.add(sid)
                
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = f"Attendance {date}"
        
        # Headers
        ws.append(["Student ID", "Name", "Status", "Date"])
        
        # Data
        for s in students:
            status = "Present" if s["student_id"] in present_ids else "Absent"
            ws.append([s["student_id"], s.get("name", "Unknown"), status, date])
            
        output = io.BytesIO()
        wb.save(output)
        output.seek(0)
        
        return StreamingResponse(
            iter([output.getvalue()]),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f"attachment; filename=attendance_{date}.xlsx"}
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ==========================================
# CCTV API ENDPOINTS
# ==========================================

@app.post("/api/cctv")
async def add_cctv_camera(config: CameraConfig):
    try:
        await db.save_cctv_camera(config.camera_id, config.name, config.rtsp_url, config.batch)
        return {"status": "success", "message": f"Camera {config.name} added successfully for batch {config.batch}!"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/cctv")
async def get_cctv_cameras():
    try:
        cameras = await db.get_all_cctv_cameras()
        return {"status": "success", "cameras": cameras}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/api/cctv/{camera_id}")
async def delete_cctv_camera(camera_id: str):
    try:
        await db.delete_cctv_camera(camera_id)
        return {"status": "success", "message": "Camera deleted successfully!"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/cctv/status")
async def set_system_status(status: SystemStatus):
    try:
        await db.update_system_status(status.is_active)
        state_str = "ON" if status.is_active else "OFF"
        return {"status": "success", "message": f"CCTV Attendance System is now {state_str}"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/cctv/status")
async def get_system_status():
    try:
        is_active = await db.get_system_status()
        return {"status": "success", "is_active": is_active}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

