import face_recognition
import cv2
import numpy as np
from fastapi import UploadFile
import io
import base64
async def get_encoding_from_upload(file: UploadFile):
    """
    Reads an uploaded image and extracts the face encoding.
    Assumes only one face is in the image.
    Returns the encoding as a list of floats, or None if no face is found.
    """
    contents = await file.read()
    nparr = np.frombuffer(contents, np.uint8)
    image = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    
    # Convert BGR to RGB (face_recognition expects RGB)
    rgb_image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
    
    encodings = face_recognition.face_encodings(rgb_image)
    if len(encodings) > 0:
        return encodings[0].tolist()
    return None

async def find_faces_in_group_photo(file: UploadFile, known_encodings_dict: dict):
    """
    Reads a group photo, detects all faces, and matches them against known encodings.
    known_encodings_dict should map student_id to their face_encoding list.
    Returns a list of matched student_ids.
    """
    contents = await file.read()
    nparr = np.frombuffer(contents, np.uint8)
    image = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    
    rgb_image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
    
    # Find all face locations and encodings in the group photo
    face_locations = face_recognition.face_locations(rgb_image)
    face_encodings = face_recognition.face_encodings(rgb_image, face_locations)
    
    if not face_encodings:
        return {}, 0
    
    known_student_ids = list(known_encodings_dict.keys())
    known_encodings_list = np.array(list(known_encodings_dict.values()))
    
    present_students = {}
    
    if len(known_encodings_list) == 0:
        return present_students, len(face_encodings)

    # Build a list of all pairwise distances
    matches_info = []
    for d_idx, face_encoding in enumerate(face_encodings):
        face_distances = face_recognition.face_distance(known_encodings_list, face_encoding)
        for k_idx, distance in enumerate(face_distances):
            matches_info.append((distance, d_idx, k_idx))
            
    # Sort by distance
    matches_info.sort(key=lambda x: x[0])
    
    matched_detected = set()
    matched_known = set()
    
    TOLERANCE = 0.45  # Stricter tolerance to improve correctness
    
    for distance, d_idx, k_idx in matches_info:
        if distance > TOLERANCE:
            break  # All remaining distances are too high
            
        if d_idx not in matched_detected and k_idx not in matched_known:
            matched_detected.add(d_idx)
            matched_known.add(k_idx)
            
            matched_id = known_student_ids[k_idx]
            face_location = face_locations[d_idx]
            
            # Crop the face
            top, right, bottom, left = face_location
            h, w, _ = image.shape
            padding = 40
            top_p = max(0, top - padding)
            bottom_p = min(h, bottom + padding)
            left_p = max(0, left - padding)
            right_p = min(w, right + padding)
            
            face_crop = image[top_p:bottom_p, left_p:right_p]
            
            # Convert to base64
            success, buffer = cv2.imencode('.jpg', face_crop)
            if success:
                face_b64 = base64.b64encode(buffer).decode('utf-8')
                present_students[matched_id] = face_b64
            else:
                present_students[matched_id] = ""
            
    unknown_faces_count = 0
    for d_idx in range(len(face_encodings)):
        if d_idx not in matched_detected:
            unknown_faces_count += 1
            
    return present_students, unknown_faces_count
