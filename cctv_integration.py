import cv2
import requests
import time
import os

# Suppress noisy FFmpeg/H.264 decode warning logs (bytestream errors, MB errors, etc.)
os.environ["OPENCV_FFMPEG_LOGLEVEL"] = "quiet"
os.environ["OPENCV_LOG_LEVEL"] = "ERROR"

# ==========================================
# CONFIGURATION
# ==========================================
# Replace with your CP Plus Camera credentials and IP
# Using ?tcp forces RTSP over TCP — prevents H.264 bytestream errors caused by UDP packet loss
RTSP_URL = "rtsp://admin:your_password@192.168.1.100:554/cam/realmonitor?channel=1&subtype=0"

# URL of your running Face Attendance API
API_URL = "http://127.0.0.1:8000/api/attendance"

# How often to process a frame (in seconds)
PROCESS_INTERVAL = 10
BATCH = "Default"

# Max consecutive decode failures before forcing a full reconnect
MAX_FAILURES = 10
# ==========================================


def open_capture(url: str) -> cv2.VideoCapture:
    """Open RTSP stream with TCP transport and minimal buffering to avoid decode errors."""
    # OPENCV_FFMPEG_CAPTURE_OPTIONS forces TCP instead of UDP — key fix for H.264 errors
    os.environ["OPENCV_FFMPEG_CAPTURE_OPTIONS"] = "rtsp_transport;tcp|buffer_size;1048576"
    cap = cv2.VideoCapture(url, cv2.CAP_FFMPEG)

    # Keep only the latest frame in the buffer (avoids decoding stale/corrupted frames)
    cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
    return cap


def start_cctv_attendance():
    print(f"Connecting to CCTV Camera at {RTSP_URL}...")
    cap = open_capture(RTSP_URL)

    if not cap.isOpened():
        print("Error: Could not connect to the CCTV stream. Check your IP, username, and password.")
        return

    print("✅ Successfully connected to CCTV stream!")
    print(f"Sending frames to server every {PROCESS_INTERVAL} seconds. Press Ctrl+C to stop.\n")

    last_processed_time = time.time()
    consecutive_failures = 0

    try:
        while True:
            ret, frame = cap.read()

            if not ret:
                consecutive_failures += 1
                print(f"⚠️  Frame grab failed ({consecutive_failures}/{MAX_FAILURES}). Retrying...")

                if consecutive_failures >= MAX_FAILURES:
                    print("🔄 Too many failures. Reconnecting to CCTV stream...")
                    cap.release()
                    time.sleep(3)
                    cap = open_capture(RTSP_URL)
                    consecutive_failures = 0
                else:
                    # Small delay before retry — avoids busy-looping on a broken stream
                    time.sleep(0.5)
                continue

            # Reset failure count on successful frame
            consecutive_failures = 0

            current_time = time.time()

            # Live preview (comment out to run headless)
            cv2.imshow("CCTV Attendance Live View", cv2.resize(frame, (640, 360)))
            if cv2.waitKey(1) & 0xFF == ord('q'):
                break

            # Send a frame to the API every PROCESS_INTERVAL seconds
            if current_time - last_processed_time >= PROCESS_INTERVAL:
                last_processed_time = current_time

                success, buffer = cv2.imencode('.jpg', frame, [cv2.IMWRITE_JPEG_QUALITY, 90])
                if not success:
                    print("⚠️  Failed to encode frame as JPEG, skipping.")
                    continue

                files = {'file': ('cctv_frame.jpg', buffer.tobytes(), 'image/jpeg')}
                post_data = {'batch': BATCH}

                try:
                    print(f"[{time.strftime('%H:%M:%S')}] Sending frame for attendance...")
                    response = requests.post(API_URL, files=files, data=post_data, timeout=15)

                    if response.status_code == 200:
                        result = response.json()
                        present = result.get("present", [])
                        if present:
                            names = [p.get("name") for p in present]
                            print(f"✅ Marked Present: {', '.join(names)}")
                        else:
                            print("❌ No registered students detected in this frame.")
                    else:
                        detail = response.json().get('detail', 'Unknown error')
                        print(f"API Response [{response.status_code}]: {detail}")

                except requests.exceptions.Timeout:
                    print("⚠️  API request timed out. Server may be busy.")
                except requests.exceptions.ConnectionError:
                    print("⚠️  Could not connect to the API. Is your FastAPI server running?")
                except Exception as e:
                    print(f"⚠️  Unexpected error: {e}")

    except KeyboardInterrupt:
        print("\n🛑 Stopping CCTV Integration...")
    finally:
        cap.release()
        cv2.destroyAllWindows()


if __name__ == "__main__":
    start_cctv_attendance()
