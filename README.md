# Group Selfie Face Attendance System

Welcome to the **Group Selfie Face Attendance System**! This project automates the process of taking student attendance using artificial intelligence and computer vision. Instead of calling out names one by one, a teacher simply takes a single group selfie of the class, and the system automatically identifies every registered student present in the photo.

---

## 🛠️ Technology Stack

This project is built end-to-end using a modern and robust stack:

- **Backend Logic**: Python (FastAPI)
- **Database**: MongoDB Atlas (Cloud) via `motor` & `pymongo`
- **Computer Vision**: `face_recognition` (built on top of `dlib`) and `OpenCV`
- **Frontend UI**: Vanilla HTML, CSS (Glassmorphism design), and JavaScript
- **Data Export**: `openpyxl` for Excel generation, standard `csv` for CSV generation

---

## 🧠 How Does the Face Recognition Work?

At the core of this project is the **`face_recognition`** library, which relies on a state-of-the-art C++ library called **dlib**. 

Here is the step-by-step breakdown of how the AI identifies a person:

### 1. Face Detection (Finding the Face)
Before we can recognize *who* someone is, we must find *where* they are in the photo. The system uses a method called **HOG (Histogram of Oriented Gradients)**. It looks at the dark and light patterns of pixels in the image to locate a human face structure (eyes, nose, mouth) regardless of the background.

### 2. Facial Landmarks (Mapping the Face)
Once a face is found, the system identifies 68 specific "landmark" points on the face—like the outside of the eyes, the tip of the nose, and the edges of the lips. This helps the AI understand if the face is turned slightly sideways or looking up, allowing it to mathematically "straighten" the face.

### 3. Face Encoding (The 128-D Vector)
This is the most crucial step! The straightened face is passed through a Deep Convolutional Neural Network (CNN). The neural network outputs a list of exactly **128 numbers**. This list of numbers is known as a **Face Encoding**. 

* Think of these 128 numbers as a highly unique "fingerprint" for a person's face. 
* Even if the person changes their hair, wears glasses, or stands in different lighting, these 128 numbers remain largely the same.

### 4. Matching (Who is this?)
When you upload a Group Selfie, the system:
1. Detects all the faces in the group.
2. Generates the 128-number encoding for *every single face* it finds.
3. It then compares these new encodings against the stored encodings in the MongoDB database using a **Support Vector Machine (SVM)** or simple distance measurement (Euclidean distance).
4. If the mathematical distance between two encodings is small enough (meaning they are highly similar), the system declares a match and marks that student as **Present**!

---

## 🚀 How the System Operates (The Basic Flow)

### Phase 1: Registration
1. A student provides their **Student ID**, **Name**, and a **clear, single portrait photo**.
2. The FastAPI backend receives the image.
3. The AI extracts the 128-D face encoding.
4. The backend saves the `student_id`, `name`, and the `face_encoding` array directly into **MongoDB**.

### Phase 2: Marking Attendance
1. The teacher uploads a **Group Photo**.
2. The AI detects all faces and generates their encodings.
3. The backend pulls all registered student encodings from MongoDB.
4. It compares the group faces to the database.
5. Anyone who matches is marked as **Present**. Anyone who doesn't match a face in the database is ignored.
6. The attendance record is saved to the database.

### Phase 3: Reporting & Exports
1. In the **"View Records"** tab, users can select a specific date.
2. The system queries MongoDB and displays two separate lists: **Present Students** and **Absent Students**.
3. Users can click **Download CSV** or **Download Excel** to instantly export a formatted `.csv` or `.xlsx` file of that day's attendance.

---

## ⚙️ Running the Project Locally

If you need to run this on your own machine:

1. **Activate the Virtual Environment**:
   ```cmd
   .\venv\Scripts\activate
   ```
2. **Start the FastAPI Server**:
   ```cmd
   uvicorn app:app --host 0.0.0.0 --port 8000
   ```
3. Open your browser and navigate to `http://localhost:8000`.
