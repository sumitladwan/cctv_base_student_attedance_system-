import cv2
import threading
import time
import requests
import asyncio
import database as db

API_URL = "http://127.0.0.1:8000/api/attendance"
PROCESS_INTERVAL = 10

class CameraThread(threading.Thread):
    def __init__(self, camera_id, name, rtsp_url, batch="Default"):
        super().__init__()
        self.camera_id = camera_id
        self.name = name
        self.rtsp_url = rtsp_url
        self.batch = batch
        self.running = True
        self.cap = None

    def run(self):
        print(f"[CCTV] Starting stream for {self.name} ({self.camera_id})")
        self.cap = cv2.VideoCapture(self.rtsp_url)
        last_processed_time = time.time()
        
        while self.running:
            if not self.cap.isOpened():
                print(f"[CCTV] {self.name} disconnected. Reconnecting...")
                time.sleep(5)
                self.cap = cv2.VideoCapture(self.rtsp_url)
                continue
                
            ret, frame = self.cap.read()
            if not ret:
                time.sleep(1)
                continue
                
            current_time = time.time()
            if current_time - last_processed_time >= PROCESS_INTERVAL:
                last_processed_time = current_time
                success, buffer = cv2.imencode('.jpg', frame)
                if success:
                    files = {'file': (f'{self.camera_id}.jpg', buffer.tobytes(), 'image/jpeg')}
                    form_data = {'batch': self.batch}
                    try:
                        res = requests.post(API_URL, files=files, data=form_data, timeout=5)
                        if res.status_code == 200:
                            result = res.json()
                            present = result.get("present", [])
                            if present:
                                names = [p.get("name") for p in present]
                                print(f"[CCTV] {self.name} - Marked Present: {', '.join(names)}")
                    except Exception as e:
                        print(f"[CCTV] API Error for {self.name}: {e}")
            time.sleep(0.01)
            
        if self.cap:
            self.cap.release()
        print(f"[CCTV] Stopped stream for {self.name}")

    def stop(self):
        self.running = False

class CCTVManager:
    def __init__(self):
        self.active_cameras = {}
        self.is_active = False

    async def update_status(self):
        is_active, last_started = await db.get_system_status_full()
        
        # Auto-stop after 4 hours
        SESSION_TIMEOUT_HOURS = 4
        if is_active and (time.time() - last_started > SESSION_TIMEOUT_HOURS * 3600):
            print("[CCTV] Session timeout reached. Auto-stopping cameras.")
            await db.update_system_status(False)
            is_active = False

        self.is_active = is_active
        
        if not self.is_active:
            for cam_id, thread in list(self.active_cameras.items()):
                thread.stop()
                del self.active_cameras[cam_id]
            return
            
        db_cameras = await db.get_all_cctv_cameras()
        db_cam_dict = {cam["camera_id"]: cam for cam in db_cameras}
        
        for cam_id in list(self.active_cameras.keys()):
            if cam_id not in db_cam_dict:
                self.active_cameras[cam_id].stop()
                del self.active_cameras[cam_id]
                
        for cam_id, cam in db_cam_dict.items():
            if cam_id not in self.active_cameras:
                thread = CameraThread(cam_id, cam.get("name", "Unknown"), cam["rtsp_url"], cam.get("batch", "Default"))
                thread.daemon = True
                thread.start()
                self.active_cameras[cam_id] = thread

cctv_manager = CCTVManager()

async def start_cctv_loop():
    while True:
        try:
            await cctv_manager.update_status()
        except Exception as e:
            print(f"CCTV Manager Error: {e}")
        await asyncio.sleep(5)
