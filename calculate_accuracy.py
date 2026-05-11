import face_recognition
import os
import time

def evaluate_accuracy(known_dir="test_data/known", test_dir="test_data/test", tolerance=0.5):
    print(f"--- Face Recognition Accuracy Evaluator ---")
    print(f"Tolerance set to: {tolerance}\n")

    if not os.path.exists(known_dir) or not os.path.exists(test_dir):
        print("Creating test directories...")
        os.makedirs(known_dir, exist_ok=True)
        os.makedirs(test_dir, exist_ok=True)
        print(f"Please add images to:")
        print(f"1. '{known_dir}' (Format: name.jpg - e.g., 'john.jpg')")
        print(f"2. '{test_dir}' (Format: name_1.jpg - e.g., 'john_1.jpg')")
        print("\nThen run this script again.")
        return

    known_encodings = {}
    
    # 1. Load known faces
    print("Loading known faces...")
    for filename in os.listdir(known_dir):
        if filename.lower().endswith(('.jpg', '.jpeg', '.png')):
            name = os.path.splitext(filename)[0]
            img_path = os.path.join(known_dir, filename)
            image = face_recognition.load_image_file(img_path)
            encodings = face_recognition.face_encodings(image)
            if encodings:
                known_encodings[name] = encodings[0]
            else:
                print(f"  [Warning] No face found in {filename}")

    if not known_encodings:
        print(f"No valid faces found in '{known_dir}'. Please add some images and try again.")
        return

    print(f"Successfully loaded {len(known_encodings)} known faces.\n")

    # 2. Test accuracy
    print("Testing against test images...")
    total_tests = 0
    correct_predictions = 0

    known_names = list(known_encodings.keys())
    known_encodings_list = list(known_encodings.values())

    for filename in os.listdir(test_dir):
        if filename.lower().endswith(('.jpg', '.jpeg', '.png')):
            total_tests += 1
            expected_name = filename.split('_')[0] # 'john_1.jpg' -> 'john'
            
            img_path = os.path.join(test_dir, filename)
            image = face_recognition.load_image_file(img_path)
            encodings = face_recognition.face_encodings(image)
            
            if not encodings:
                print(f"  [Fail] {filename}: No face detected. Expected: {expected_name}")
                continue

            test_encoding = encodings[0]
            
            # Compare
            matches = face_recognition.compare_faces(known_encodings_list, test_encoding, tolerance=tolerance)
            
            if True in matches:
                # Find the best match
                face_distances = face_recognition.face_distance(known_encodings_list, test_encoding)
                best_match_index = face_distances.argmin()
                predicted_name = known_names[best_match_index]
                
                if predicted_name == expected_name:
                    correct_predictions += 1
                    print(f"  [Pass] {filename}: Correctly identified as {predicted_name}")
                else:
                    print(f"  [Fail] {filename}: Incorrectly identified as {predicted_name}. Expected: {expected_name}")
            else:
                if expected_name.lower() == "unknown":
                    correct_predictions += 1
                    print(f"  [Pass] {filename}: Correctly identified as unknown.")
                else:
                    print(f"  [Fail] {filename}: Face not recognized. Expected: {expected_name}")

    # 3. Calculate final accuracy
    print("\n" + "="*40)
    if total_tests > 0:
        accuracy = (correct_predictions / total_tests) * 100
        print(f"Total Test Images: {total_tests}")
        print(f"Correct Predictions: {correct_predictions}")
        print(f"Model Accuracy: {accuracy:.2f}%")
        
        # Display the theoretical limit
        print("\n* Note: The theoretical maximum accuracy of this dlib model on standard benchmarks is 99.38%.")
        print("* Your result reflects accuracy on your specific camera quality and lighting conditions.")
    else:
        print(f"No test images found in '{test_dir}'.")
    print("="*40)

if __name__ == "__main__":
    evaluate_accuracy(tolerance=0.5)
