document.addEventListener('DOMContentLoaded', () => {
    fetchBatches();
    fetchStudents(); // pre-load student list so it's ready when user navigates
    // Navigation
    const navDashboard = document.getElementById('nav-dashboard');
    const navStudents = document.getElementById('nav-students');
    const navAttendance = document.getElementById('nav-attendance');
    const navRecords = document.getElementById('nav-records');
    const navCctv = document.getElementById('nav-cctv');
    const navBatches = document.getElementById('nav-batches');
    const viewDashboard = document.getElementById('view-dashboard');
    const viewStudents = document.getElementById('view-students');
    const viewAttendance = document.getElementById('view-attendance');
    const viewRecords = document.getElementById('view-records');
    const viewCctv = document.getElementById('view-cctv');
    const viewBatches = document.getElementById('view-batches');

    function showToast(msg, isError = false) {
        const t = document.getElementById('toast');
        if (!t) return;
        document.getElementById('toastMsg').textContent = msg;
        if (isError) {
            t.classList.add('error');
            t.querySelector('.toast-icon').textContent = '❌';
        } else {
            t.classList.remove('error');
            t.querySelector('.toast-icon').textContent = '✅';
        }
        t.classList.add('show');
        setTimeout(() => t.classList.remove('show'), 2800);
    }

    const titleMap = {
        'view-dashboard': 'Dashboard',
        'view-students': 'Manage Students',
        'view-attendance': 'Mark Attendance',
        'view-records': 'Attendance Records',
        'view-cctv': 'CCTV Manager',
        'view-batches': 'Manage Batches'
    };

    function switchView(activeNav, activeView) {
        [navDashboard, navStudents, navAttendance, navRecords, navCctv, navBatches].forEach(n => {
            if(n) n.classList.remove('active');
        });
        [viewDashboard, viewStudents, viewAttendance, viewRecords, viewCctv, viewBatches].forEach(v => {
            if(v) v.classList.remove('active');
        });
        
        if(activeNav) activeNav.classList.add('active');
        if(activeView) {
            activeView.classList.add('active');
            const titleEl = document.getElementById('topbar-title');
            const breadEl = document.getElementById('topbar-breadcrumb');
            if (titleEl && breadEl) {
                const title = titleMap[activeView.id] || 'Dashboard';
                titleEl.textContent = title;
                breadEl.innerHTML = `Main / <span>${title}</span>`;
            }
        }
    }

    if (navDashboard) {
        navDashboard.addEventListener('click', () => {
            switchView(navDashboard, viewDashboard);
            fetchDashboard();
        });
    }

    if (navStudents) {
        navStudents.addEventListener('click', () => {
            switchView(navStudents, viewStudents);
            fetchStudents();
        });
    }
    if (navAttendance) navAttendance.addEventListener('click', () => {
        switchView(navAttendance, viewAttendance);
        populateAttCameras();
        // Set today's date in the CCTV date picker
        const cctvDatePicker = document.getElementById('cctv_att_date');
        if (cctvDatePicker && !cctvDatePicker.value) {
            cctvDatePicker.valueAsDate = new Date();
        }
    });
    if (navRecords) navRecords.addEventListener('click', () => {
        switchView(navRecords, viewRecords);
        // Default to today
        if (!document.getElementById('record-date').value) {
            document.getElementById('record-date').valueAsDate = new Date();
        }
    });
    if (navCctv) {
        navCctv.addEventListener('click', () => {
            switchView(navCctv, viewCctv);
            fetchCctvCameras();
            fetchBatches();  // Refresh batch dropdown every time CCTV Manager is opened
        });
    }
    if (navBatches) navBatches.addEventListener('click', () => {
        switchView(navBatches, viewBatches);
        fetchBatches(); // Refresh batch list when navigating to Manage Batches
    });

    async function fetchDashboard() {
        try {
            const res = await fetch('/api/dashboard');
            if (res.ok) {
                const data = await res.json();
                document.getElementById('dash-total-students').textContent = data.total_students;
                document.getElementById('dash-total-batches').textContent = data.total_batches;
                document.getElementById('dash-today-present').textContent = data.today_present;
                document.getElementById('dash-today-absent').textContent = data.today_absent;
                const dateEl = document.getElementById('dash-date');
                if (dateEl) {
                    const d = new Date(data.date);
                    dateEl.textContent = `Today — ${d.toLocaleDateString('en-IN', {weekday:'long', year:'numeric', month:'long', day:'numeric'})}`;
                }
            }
        } catch (error) {
            console.error("Dashboard fetch error:", error);
        }
    }

    
    // Call fetchDashboard on load
    fetchDashboard();

    // Load CCTV status on page load so toggle reflects real state
    setTimeout(() => fetchCctvStatus(), 300);

    // ── Attendance Mode Switcher ──
    const modeSelfieBtn = document.getElementById('mode-selfie-btn');
    const modeCctvBtn   = document.getElementById('mode-cctv-btn');
    const selfiePanelEl = document.getElementById('mode-selfie-panel');
    const cctvPanelEl   = document.getElementById('mode-cctv-panel');

    if (modeSelfieBtn) {
        modeSelfieBtn.addEventListener('click', () => {
            modeSelfieBtn.classList.add('active');
            modeCctvBtn.classList.remove('active');
            selfiePanelEl.classList.remove('hidden');
            cctvPanelEl.classList.add('hidden');
            // Hide CCTV results when switching to selfie mode
            document.getElementById('cctv-attendance-results').classList.add('hidden');
        });
    }
    if (modeCctvBtn) {
        modeCctvBtn.addEventListener('click', () => {
            modeCctvBtn.classList.add('active');
            modeSelfieBtn.classList.remove('active');
            cctvPanelEl.classList.remove('hidden');
            selfiePanelEl.classList.add('hidden');
            populateAttCameras();
            // Set today's date if not already set
            const cctvDatePicker = document.getElementById('cctv_att_date');
            if (cctvDatePicker && !cctvDatePicker.value) {
                cctvDatePicker.valueAsDate = new Date();
            }
        });
    }

    // ── CCTV Attendance Viewer ──
    const btnViewCctvAtt = document.getElementById('btn-view-cctv-attendance');
    if (btnViewCctvAtt) {
        btnViewCctvAtt.addEventListener('click', async () => {
            const batch = document.getElementById('att_batch').value;
            const date  = document.getElementById('cctv_att_date').value;

            if (!date) {
                showToast('Please select a date first.', true);
                return;
            }

            const resultsDiv  = document.getElementById('cctv-attendance-results');
            const cardsGrid   = document.getElementById('cctv-student-cards');
            const emptyState  = document.getElementById('cctv-empty-state');
            const loading     = document.getElementById('loading');

            cardsGrid.innerHTML = '';
            emptyState.classList.add('hidden');
            resultsDiv.classList.add('hidden');
            loading.classList.remove('hidden');

            try {
                let url = `/api/attendance/report?date=${date}`;
                if (batch) url += `&batch=${encodeURIComponent(batch)}`;

                const res  = await fetch(url);
                const data = await res.json();

                if (!res.ok) {
                    showToast(data.detail || 'Failed to fetch attendance.', true);
                    return;
                }

                const report = data.report || [];
                const presentList = report.filter(s => s.status === 'Present');
                const absentList  = report.filter(s => s.status === 'Absent');

                // Update header meta
                const batchLabel = batch || 'All Batches';
                document.getElementById('cctv-res-meta').textContent =
                    `Date: ${date}  |  Batch: ${batchLabel}  |  Total: ${report.length} students`;
                document.getElementById('cctv-present-count').textContent = `${presentList.length} Present`;
                document.getElementById('cctv-absent-count').textContent  = `${absentList.length} Absent`;

                resultsDiv.classList.remove('hidden');

                if (report.length === 0) {
                    emptyState.classList.remove('hidden');
                    return;
                }

                // Render present students first, then absent
                [...presentList, ...absentList].forEach(student => {
                    const isPresent = student.status === 'Present';
                    const card = document.createElement('div');
                    card.style.cssText = `
                        background: rgba(255,255,255,0.04);
                        border: 1px solid ${isPresent ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.2)'};
                        border-radius: 12px;
                        overflow: hidden;
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        padding: 14px 10px 12px;
                        gap: 8px;
                        transition: transform 0.2s, box-shadow 0.2s;
                        cursor: default;
                    `;
                    card.addEventListener('mouseenter', () => {
                        card.style.transform = 'translateY(-3px)';
                        card.style.boxShadow = '0 8px 24px rgba(0,0,0,0.25)';
                    });
                    card.addEventListener('mouseleave', () => {
                        card.style.transform = '';
                        card.style.boxShadow = '';
                    });

                    // Face image or avatar
                    let imgEl;
                    if (student.face_image) {
                        imgEl = `<img src="data:image/jpeg;base64,${student.face_image}"
                            style="width:90px;height:90px;border-radius:50%;object-fit:cover;
                                   border: 3px solid ${isPresent ? 'var(--green)' : '#ef4444'};
                                   box-shadow: 0 0 12px ${isPresent ? 'rgba(34,197,94,0.35)' : 'rgba(239,68,68,0.25)'};">`;
                    } else {
                        const initials = student.name.split(' ').map(w => w[0]).join('').substring(0,2).toUpperCase();
                        const avatarColors = ['#6366f1','#8b5cf6','#06b6d4','#10b981','#f59e0b'];
                        const bg = avatarColors[student.student_id.charCodeAt(0) % avatarColors.length];
                        imgEl = `<div style="width:90px;height:90px;border-radius:50%;background:${bg};
                            display:flex;align-items:center;justify-content:center;
                            font-size:28px;font-weight:700;color:#fff;
                            border: 3px solid ${isPresent ? 'var(--green)' : '#ef4444'};
                            box-shadow: 0 0 12px ${isPresent ? 'rgba(34,197,94,0.35)' : 'rgba(239,68,68,0.25)'};
                            ">${initials}</div>`;
                    }

                    const statusBadge = isPresent
                        ? `<span style="padding:2px 10px;border-radius:20px;font-size:11px;font-weight:600;
                               background:rgba(34,197,94,0.12);color:var(--green);border:1px solid rgba(34,197,94,0.3);">✓ Present</span>`
                        : `<span style="padding:2px 10px;border-radius:20px;font-size:11px;font-weight:600;
                               background:rgba(239,68,68,0.1);color:#ef4444;border:1px solid rgba(239,68,68,0.25);">✗ Absent</span>`;

                    card.innerHTML = `
                        ${imgEl}
                        <div style="font-weight:600;font-size:13px;text-align:center;line-height:1.3;color:var(--text);">${student.name}</div>
                        <div style="font-size:11px;color:var(--text-secondary);">${student.student_id}</div>
                        ${statusBadge}
                    `;
                    cardsGrid.appendChild(card);
                });

            } catch (err) {
                showToast('Network error while fetching attendance.', true);
            } finally {
                loading.classList.add('hidden');
            }
        });
    }

    async function populateAttCameras() {
        try {
            const res = await fetch('/api/cctv');
            if (!res.ok) return;
            const data = await res.json();
            const cameras = data.cameras || [];
            const sel = document.getElementById('att_camera_select');
            if (!sel) return;
            const currentVal = sel.value;
            sel.innerHTML = '<option value="">-- Select a Camera --</option>';
            cameras.forEach(cam => {
                const opt = document.createElement('option');
                opt.value = cam.camera_id;
                opt.dataset.batch = cam.batch || '';
                opt.textContent = `${cam.name}  (${cam.batch || 'All'} batch)`;
                sel.appendChild(opt);
            });
            if (currentVal) sel.value = currentVal;
        } catch (e) {
            console.error('Failed to load cameras for attendance:', e);
        }
    }

    // Auto-fill batch when a camera is selected in CCTV mode
    const attCameraSelect = document.getElementById('att_camera_select');
    if (attCameraSelect) {
        attCameraSelect.addEventListener('change', () => {
            const selectedOpt = attCameraSelect.options[attCameraSelect.selectedIndex];
            const camBatch = selectedOpt ? selectedOpt.dataset.batch : '';
            const attBatchSel = document.getElementById('att_batch');
            if (attBatchSel && camBatch) {
                attBatchSel.value = camBatch;
            }
        });
    }

    // File Input Name Updates
    document.getElementById('reg_photo').addEventListener('change', function(e) {
        const file = e.target.files[0];
        const fileName = file ? file.name : "No file chosen";
        document.getElementById('reg_photo_name').textContent = fileName;
        const preview = document.getElementById('reg_photo_preview');
        if (file) {
            preview.src = URL.createObjectURL(file);
            preview.classList.add('visible');
        } else {
            preview.src = '#';
            preview.classList.remove('visible');
        }
    });

    document.getElementById('att_photo').addEventListener('change', function(e) {
        const file = e.target.files[0];
        const fileName = file ? file.name : "No file chosen";
        document.getElementById('att_photo_name').textContent = fileName;
        const preview = document.getElementById('att_photo_preview');
        if (file) {
            preview.src = URL.createObjectURL(file);
            preview.classList.add('visible');
        } else {
            preview.src = '#';
            preview.classList.remove('visible');
        }
    });

    // Registration Form Submit
    document.getElementById('form-register').addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.target;
        const formData = new FormData(form);
        const loading = document.getElementById('loading');

        loading.classList.remove('hidden');

        try {
            const response = await fetch('/api/register', {
                method: 'POST',
                body: formData
            });
            const result = await response.json();

            if (response.ok) {
                showToast(result.message);
                form.reset();
                document.getElementById('reg_photo_name').textContent = "No file chosen";
                const previewContainer = document.getElementById('reg_preview_container');
                if (previewContainer) previewContainer.style.display = 'none';
                const previewImg = document.getElementById('reg_photo_preview');
                if (previewImg) { previewImg.src = '#'; previewImg.classList && previewImg.classList.remove('visible'); }
                fetchBatches();
                fetchStudents();   // refresh the left-panel table
                fetchDashboard();
            } else {
                showToast(result.detail || "Registration failed", true);
            }
        } catch (error) {
            showToast("An error occurred connecting to the server.", true);
        } finally {
            loading.classList.add('hidden');
        }
    });

    // Attendance Form Submit
    document.getElementById('form-attendance').addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.target;
        const formData = new FormData(form);
        const resultsDiv = document.getElementById('attendance-results');
        const presentList = document.getElementById('present-list');
        const loading = document.getElementById('loading');

        resultsDiv.classList.add('hidden');
        presentList.innerHTML = '';
        loading.classList.remove('hidden');

        try {
            const response = await fetch('/api/attendance', {
                method: 'POST',
                body: formData
            });
            const result = await response.json();

            if (response.ok) {
                showToast(result.message);
                
                // Populate results
                document.getElementById('res-meta').textContent = `${result.date} | ${result.time}`;
                
                if (result.present.length > 0) {
                    result.present.forEach(student => {
                        const tr = document.createElement('tr');
                        tr.className = 'data-row';
                        tr.innerHTML = `
                            <td><div class="batch-avatar b2" style="width: 32px; height: 32px; font-size: 14px;">${student.name.charAt(0)}</div></td>
                            <td>${student.student_id}</td>
                            <td><span class="batch-name">${student.name}</span></td>
                        `;
                        presentList.appendChild(tr);
                    });
                } else {
                    const tr = document.createElement('tr');
                    tr.innerHTML = `<td colspan="3" style="text-align:center;">No registered students recognized.</td>`;
                    presentList.appendChild(tr);
                }
                
                resultsDiv.classList.remove('hidden');
                form.reset();
                document.getElementById('att_photo_name').textContent = "No file chosen";
                document.getElementById('att_photo_preview').style.display = 'none';
            } else {
                showToast(result.detail || "Attendance processing failed", true);
            }
        } catch (error) {
            showToast("An error occurred connecting to the server.", true);
        } finally {
            loading.classList.add('hidden');
        }
    });

    // Records Logic
    document.getElementById('btn-view-records').addEventListener('click', async () => {
        const date = document.getElementById('record-date').value;
        const contentDiv = document.getElementById('records-results');
        const recordsTbody = document.getElementById('records-tbody');
        const loading = document.getElementById('loading');

        if (!date) {
            showToast("Please select a date", true);
            return;
        }

        const batchFilter = document.getElementById('record-batch');
        const batch = batchFilter ? batchFilter.value : '';

        contentDiv.classList.add('hidden');
        recordsTbody.innerHTML = '';
        loading.classList.remove('hidden');

        try {
            let url = `/api/attendance/report?date=${date}`;
            if (batch) url += `&batch=${encodeURIComponent(batch)}`;
            const response = await fetch(url);
            const result = await response.json();

            if (response.ok) {
                if (result.report.length > 0) {
                    result.report.forEach(student => {
                        const tr = document.createElement('tr');
                        tr.className = 'data-row';
                        
                        const tdStatus = document.createElement('td');
                        if (student.status === 'Present') {
                            tdStatus.innerHTML = `<span style="display: inline-flex; align-items: center; gap: 5px; padding: 3px 10px; border-radius: 20px; font-size: 11.5px; font-weight: 500; background: rgba(34,197,94,0.1); color: var(--green); border: 1px solid rgba(34,197,94,0.2);"><span style="width: 6px; height: 6px; border-radius: 50%; background: currentColor;"></span>Present</span>`;
                        } else {
                            tdStatus.innerHTML = `<span style="display: inline-flex; align-items: center; gap: 5px; padding: 3px 10px; border-radius: 20px; font-size: 11.5px; font-weight: 500; background: rgba(239,68,68,0.1); color: var(--red); border: 1px solid rgba(239,68,68,0.2);"><span style="width: 6px; height: 6px; border-radius: 50%; background: currentColor;"></span>Absent</span>`;
                        }
                        
                        const tdPhoto = document.createElement('td');
                        if (student.face_image) {
                            const img = document.createElement('img');
                            img.src = `data:image/jpeg;base64,${student.face_image}`;
                            img.style.width = '40px';
                            img.style.height = '40px';
                            img.style.objectFit = 'cover';
                            img.style.borderRadius = '8px';
                            tdPhoto.appendChild(img);
                        } else {
                            tdPhoto.innerHTML = `<div class="batch-avatar b1">${student.name.charAt(0)}</div>`;
                        }

                        const tdId = document.createElement('td');
                        tdId.textContent = student.student_id;
                        
                        const tdName = document.createElement('td');
                        tdName.innerHTML = `<span class="batch-name">${student.name}</span>`;
                        
                        tr.appendChild(tdStatus);
                        tr.appendChild(tdPhoto);
                        tr.appendChild(tdId);
                        tr.appendChild(tdName);
                        
                        recordsTbody.appendChild(tr);
                    });
                    contentDiv.classList.remove('hidden');
                } else {
                    showToast("No registered students found.", true);
                }
            } else {
                showToast(result.detail || "Failed to fetch records", true);
            }
        } catch (error) {
            showToast("An error occurred connecting to the server.", true);
        } finally {
            loading.classList.add('hidden');
        }
    });

    document.getElementById('btn-download-csv').addEventListener('click', () => {
        const date = document.getElementById('record-date').value;
        const batchFilter = document.getElementById('record-batch');
        const batch = batchFilter ? batchFilter.value : '';
        if (date) {
            let url = `/api/attendance/export?date=${date}`;
            if (batch) url += `&batch=${encodeURIComponent(batch)}`;
            window.location.href = url;
        }
    });

    document.getElementById('btn-download-excel').addEventListener('click', () => {
        const date = document.getElementById('record-date').value;
        const batchFilter = document.getElementById('record-batch');
        const batch = batchFilter ? batchFilter.value : '';
        if (date) {
            let url = `/api/attendance/export_excel?date=${date}`;
            if (batch) url += `&batch=${encodeURIComponent(batch)}`;
            window.location.href = url;
        }
    });

    // ==========================================
    // Batches Logic
    // ==========================================
    async function fetchBatches() {
        try {
            const res = await fetch('/api/batches');
            if (res.ok) {
                const data = await res.json();
                const batches = data.batches;
                
                const regBatch = document.getElementById('batch');
                if (regBatch) {
                    const currentVal = regBatch.value;
                    regBatch.innerHTML = '';
                    batches.forEach(b => {
                        const opt = document.createElement('option');
                        opt.value = b;
                        opt.textContent = b;
                        regBatch.appendChild(opt);
                    });
                    if (batches.includes(currentVal)) {
                        regBatch.value = currentVal;
                    }
                }

                const attBatch = document.getElementById('att_batch');
                if (attBatch) {
                    const currentVal = attBatch.value;
                    attBatch.innerHTML = '<option value="">All Batches</option>';
                    batches.forEach(b => {
                        const opt = document.createElement('option');
                        opt.value = b;
                        opt.textContent = b;
                        attBatch.appendChild(opt);
                    });
                    if (batches.includes(currentVal)) {
                        attBatch.value = currentVal;
                    }
                }

                // CCTV batch dropdown — always keep at least "Default"
                const cctvBatch = document.getElementById('cctv_batch');
                if (cctvBatch) {
                    const currentVal = cctvBatch.value;
                    const list = batches.length > 0 ? batches : ['Default'];
                    cctvBatch.innerHTML = '';
                    list.forEach(b => {
                        const opt = document.createElement('option');
                        opt.value = b;
                        opt.textContent = b;
                        cctvBatch.appendChild(opt);
                    });
                    // Restore previous selection if still valid
                    if (list.includes(currentVal)) {
                        cctvBatch.value = currentVal;
                    } else {
                        cctvBatch.value = list[0];
                    }
                }
                
                const studentFilter = document.getElementById('filter-students-batch');
                if (studentFilter) {
                    const currentVal = studentFilter.value;
                    studentFilter.innerHTML = '<option value="">All Batches</option>';
                    batches.forEach(b => {
                        const opt = document.createElement('option');
                        opt.value = b;
                        opt.textContent = b;
                        studentFilter.appendChild(opt);
                    });
                    if (batches.includes(currentVal)) {
                        studentFilter.value = currentVal;
                    }
                }
                
                const recordsFilter = document.getElementById('record-batch');
                if (recordsFilter) {
                    const currentVal = recordsFilter.value;
                    recordsFilter.innerHTML = '<option value="">All Batches</option>';
                    batches.forEach(b => {
                        const opt = document.createElement('option');
                        opt.value = b;
                        opt.textContent = b;
                        recordsFilter.appendChild(opt);
                    });
                    if (batches.includes(currentVal)) {
                        recordsFilter.value = currentVal;
                    }
                }
                
                const batchesListBody = document.getElementById('batches-list-body');
                if (batchesListBody) {
                    batchesListBody.innerHTML = '';
                    if (batches.length === 0) {
                        batchesListBody.innerHTML = '<tr><td colspan="2" style="text-align:center;">No batches found</td></tr>';
                    } else {
                        batches.forEach((b, index) => {
                            const colors = ['b1', 'b2', 'b3', 'b4', 'b5'];
                            const colorClass = colors[index % colors.length];
                            const tr = document.createElement('tr');
                            tr.className = 'data-row';
                            tr.innerHTML = `
                                <td>
                                    <div style="display: flex; align-items: center; gap: 10px;">
                                        <div class="batch-avatar ${colorClass}">${b.charAt(0).toUpperCase()}</div>
                                        <span class="batch-name">${b}</span>
                                    </div>
                                </td>
                                <td><button class="btn-sm btn-del delete-batch-btn" data-name="${b}">Delete</button></td>
                            `;
                            batchesListBody.appendChild(tr);
                        });
                        
                        document.querySelectorAll('.delete-batch-btn').forEach(btn => {
                            btn.addEventListener('click', async (e) => {
                                const name = e.target.getAttribute('data-name');
                                if (confirm(`Delete batch '${name}'? This won't delete students, but they may need to be reassigned.`)) {
                                    try {
                                        const res = await fetch(`/api/batches/${encodeURIComponent(name)}`, { method: 'DELETE' });
                                        if (res.ok) {
                                            fetchBatches();
                                        } else {
                                            alert("Failed to delete batch");
                                        }
                                    } catch (error) {
                                        alert("Network error");
                                    }
                                }
                            });
                        });
                    }
                }
            }
        } catch (e) {
            console.error("Failed to fetch batches", e);
            // Fallback: ensure cctv_batch always has at least "Default"
            const cctvBatch = document.getElementById('cctv_batch');
            if (cctvBatch && cctvBatch.options.length === 0) {
                const opt = document.createElement('option');
                opt.value = 'Default';
                opt.textContent = 'Default';
                cctvBatch.appendChild(opt);
            }
        }
    }

    const formBatch = document.getElementById('form-batch');
    if (formBatch) {
        formBatch.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const payload = {
                name: document.getElementById('new_batch_name').value
            };

            try {
                const res = await fetch('/api/batches', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify(payload)
                });
                const data = await res.json();
                
                if (res.ok) {
                    showToast(data.message);
                    formBatch.reset();
                    fetchBatches();
                } else {
                    showToast(data.detail || "Failed to add batch", true);
                }
            } catch (error) {
                showToast("Network error", true);
            }
        });
    }

    const filterStudentsBatch = document.getElementById('filter-students-batch');
    if (filterStudentsBatch) {
        filterStudentsBatch.addEventListener('change', fetchStudents);
    }

    // ==========================================
    // Students Logic
    // ==========================================
    async function fetchStudents() {
        const tbody = document.getElementById('students-list-body');
        const emptyState = document.getElementById('students-empty');
        const countBadge = document.getElementById('students-count-badge');
        const table = document.getElementById('students-table');

        const batchFilter = document.getElementById('filter-students-batch');
        const batch = batchFilter ? batchFilter.value : '';
        const url = batch ? `/api/students?batch=${encodeURIComponent(batch)}` : '/api/students';

        if (!tbody) return;

        try {
            const response = await fetch(url);
            const result = await response.json();

            if (response.ok) {
                tbody.innerHTML = '';

                if (result.students && result.students.length > 0) {
                    // Show table, hide empty state
                    if (emptyState) emptyState.classList.add('hidden');
                    if (table) { table.style.display = ''; table.style.removeProperty('display'); }
                    if (countBadge) {
                        countBadge.textContent = `${result.students.length} Total`;
                        countBadge.classList.remove('hidden');
                    }

                    const avatarColors = ['b1','b2','b3','b4','b5'];

                    result.students.forEach((student, index) => {
                        const colorClass = avatarColors[index % avatarColors.length];
                        const initials = student.name.split(' ').map(w => w[0]).join('').substring(0, 2).toUpperCase();
                        const safeName = student.name.replace(/"/g, '&quot;');

                        const tr = document.createElement('tr');
                        tr.className = 'data-row';
                        tr.innerHTML = `
                            <td>
                                <div style="display: flex; align-items: center; gap: 10px;">
                                    <div class="batch-avatar ${colorClass}" style="flex-shrink:0;">${initials}</div>
                                    <span style="font-weight: 500;">${student.name}</span>
                                </div>
                            </td>
                            <td style="color: var(--muted2); font-size: 13px;">${student.student_id}</td>
                            <td>
                                <span style="background: var(--surface3); border: 1px solid var(--border); padding: 3px 10px; border-radius: 6px; font-size: 12px; font-weight: 500;">
                                    ${student.batch || 'Default'}
                                </span>
                            </td>
                            <td>
                                <div class="action-btns">
                                    <button class="btn-sm btn-edit stu-view-btn" data-id="${student.student_id}" title="View Profile">👤 Profile</button>
                                    <button class="btn-sm btn-edit stu-edit-btn" data-id="${student.student_id}" data-batch="${student.batch || 'Default'}" title="Change Batch">✏️ Batch</button>
                                    <button class="btn-sm btn-del stu-del-btn" data-id="${student.student_id}" data-name="${safeName}" title="Delete Student">🗑️</button>
                                </div>
                            </td>
                        `;
                        tbody.appendChild(tr);
                    });

                    // Scope listeners to tbody only to avoid cross-view conflicts
                    tbody.querySelectorAll('.stu-view-btn').forEach(btn => {
                        btn.addEventListener('click', async () => {
                            await openProfile(btn.getAttribute('data-id'));
                        });
                    });

                    tbody.querySelectorAll('.stu-edit-btn').forEach(btn => {
                        btn.addEventListener('click', async () => {
                            const id = btn.getAttribute('data-id');
                            const currentBatch = btn.getAttribute('data-batch') || 'Default';
                            const newBatch = prompt(`Enter new batch for student ${id}:`, currentBatch);
                            if (newBatch !== null && newBatch.trim() !== '' && newBatch.trim() !== currentBatch) {
                                try {
                                    const res = await fetch(`/api/students/${encodeURIComponent(id)}/batch`, {
                                        method: 'PUT',
                                        headers: {'Content-Type': 'application/json'},
                                        body: JSON.stringify({batch: newBatch.trim()})
                                    });
                                    if (res.ok) {
                                        showToast('Batch updated successfully.');
                                        fetchStudents();
                                        fetchBatches();
                                    } else {
                                        showToast('Failed to update batch.', true);
                                    }
                                } catch (err) {
                                    showToast('Network error.', true);
                                }
                            }
                        });
                    });

                    tbody.querySelectorAll('.stu-del-btn').forEach(btn => {
                        btn.addEventListener('click', async () => {
                            const id = btn.getAttribute('data-id');
                            const name = btn.getAttribute('data-name');
                            if (!confirm(`⚠️ Delete student "${name}" (${id})?\n\nThis will permanently remove them. Attendance history stays but they won't appear in future records.`)) return;
                            try {
                                const res = await fetch(`/api/students/${encodeURIComponent(id)}`, { method: 'DELETE' });
                                const data = await res.json();
                                if (res.ok) {
                                    showToast(`Student "${name}" deleted.`);
                                    fetchStudents();
                                    fetchDashboard();
                                } else {
                                    showToast(data.detail || 'Failed to delete.', true);
                                }
                            } catch (err) {
                                showToast('Network error while deleting.', true);
                            }
                        });
                    });

                } else {
                    // No students — show empty state, hide table
                    if (table) table.style.display = 'none';
                    if (emptyState) emptyState.classList.remove('hidden');
                    if (countBadge) countBadge.classList.add('hidden');
                }
            } else {
                showToast(result.detail || 'Failed to fetch students', true);
            }
        } catch (e) {
            console.error('fetchStudents error:', e);
            showToast('Network error while fetching students.', true);
        }
    }

    async function openProfile(studentId) {
        const modal = document.getElementById('profile-modal');
        const content = document.getElementById('profile-content');
        content.innerHTML = '<div class="spinner" style="margin: 20px auto;"></div>';
        modal.classList.add('active');
        modal.classList.remove('hidden');

        try {
            const res = await fetch(`/api/students/${studentId}`);
            const data = await res.json();
            if (res.ok) {
                const s = data.student;
                let color = "var(--success-color)";
                if (data.attendance_percentage < 75) color = "var(--error-color)";
                else if (data.attendance_percentage < 85) color = "orange";

                content.innerHTML = `
                    <div style="margin-bottom: 15px;">
                        <strong>ID:</strong> ${s.student_id}<br>
                        <strong>Name:</strong> ${s.name}<br>
                        <strong>Batch:</strong> ${s.batch}<br>
                    </div>
                    <div style="background: rgba(15,23,42,0.5); padding: 15px; border-radius: 8px; text-align: center; border: 1px solid var(--border-color);">
                        <h3 style="font-size: 0.9rem; color: var(--text-secondary);">Overall Attendance</h3>
                        <div style="font-size: 2.5rem; font-weight: bold; color: ${color}; margin: 10px 0;">${data.attendance_percentage}%</div>
                        <div style="font-size: 0.85rem; color: var(--text-secondary);">Present: ${data.present_sessions} / Total Sessions: ${data.total_sessions}</div>
                    </div>
                `;
            } else {
                content.innerHTML = `<p class="error">${data.detail}</p>`;
            }
        } catch (e) {
            content.innerHTML = '<p class="error">Network error</p>';
        }
    }

    const closeModal = document.getElementById('close-modal');
    if (closeModal) {
        closeModal.addEventListener('click', () => {
            const modal = document.getElementById('profile-modal');
            modal.classList.remove('active');
            setTimeout(() => modal.classList.add('hidden'), 300);
        });
    }

    const btnRefreshStudents = document.getElementById('btn-refresh-students');
    if (btnRefreshStudents) {
        btnRefreshStudents.addEventListener('click', fetchStudents);
    }

    // ==========================================
    // CCTV Logic
    // ==========================================
    async function fetchCctvStatus() {
        try {
            const res = await fetch('/api/cctv/status');
            const data = await res.json();
            if (res.ok) {
                const toggle = document.getElementById('toggle-cctv');
                const pill = document.getElementById('camPill');
                const label = document.getElementById('camLabel');
                
                if(toggle) toggle.checked = data.is_active;
                
                if (data.is_active) {
                    if(pill) pill.classList.remove('cam-off');
                    if(label) label.textContent = 'CCTV Active';
                } else {
                    if(pill) pill.classList.add('cam-off');
                    if(label) label.textContent = 'CCTV Offline';
                }
            }
        } catch (error) {
            console.error("Error fetching CCTV status", error);
        }
    }

    const toggleCctv = document.getElementById('toggle-cctv');
    if (toggleCctv) {
        toggleCctv.addEventListener('change', async (e) => {
            const isActive = e.target.checked;
            try {
                const res = await fetch('/api/cctv/status', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({is_active: isActive})
                });
                if (res.ok) {
                    fetchCctvStatus();
                    showToast(isActive ? 'CCTV turned ON — attendance recording.' : 'CCTV turned OFF.');
                } else {
                    e.target.checked = !isActive; // revert
                    showToast("Failed to change CCTV status", true);
                }
            } catch (error) {
                console.error("Error updating CCTV status", error);
                e.target.checked = !isActive; // revert
                showToast("Network error", true);
            }
        });
    }

    async function fetchCctvCameras() {
        try {
            const res = await fetch('/api/cctv');
            const data = await res.json();
            if (res.ok) {
                const tbody = document.getElementById('cctv-list-body');
                if(!tbody) return;
                tbody.innerHTML = '';
                if (data.cameras.length === 0) {
                    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;">No cameras registered</td></tr>';
                    return;
                }
                
                data.cameras.forEach(cam => {
                    const tr = document.createElement('tr');
                    tr.className = 'data-row';
                    tr.innerHTML = `
                        <td>${cam.camera_id}</td>
                        <td>${cam.name}</td>
                        <td>${cam.batch || 'Default'}</td>
                        <td><button class="btn-sm btn-del delete-btn" data-id="${cam.camera_id}">Delete</button></td>
                    `;
                    tbody.appendChild(tr);
                });

                document.querySelectorAll('.delete-btn').forEach(btn => {
                    btn.addEventListener('click', async (e) => {
                        const id = e.target.getAttribute('data-id');
                        if (confirm(`Delete camera ${id}?`)) {
                            await fetch(`/api/cctv/${id}`, { method: 'DELETE' });
                            fetchCctvCameras();
                            showToast("Camera deleted");
                        }
                    });
                });
            }
        } catch (error) {
            console.error("Error fetching CCTV cameras", error);
        }
    }

    const formCctv = document.getElementById('form-cctv');
    if (formCctv) {
        formCctv.addEventListener('submit', async (e) => {
            e.preventDefault();
            const loading = document.getElementById('loading');

            // Guard: if cctv_batch is empty, reload batches first
            const cctvBatchSel = document.getElementById('cctv_batch');
            if (cctvBatchSel && cctvBatchSel.options.length === 0) {
                await fetchBatches();
            }

            loading.classList.remove('hidden');
            
            const payload = {
                camera_id: document.getElementById('cctv_id').value,
                name: document.getElementById('cctv_name').value,
                rtsp_url: document.getElementById('cctv_url').value,
                batch: cctvBatchSel ? cctvBatchSel.value : 'Default'
            };

            try {
                const res = await fetch('/api/cctv', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify(payload)
                });
                const data = await res.json();
                
                if (res.ok) {
                    showToast(data.message);
                    // Reset only the text inputs; repopulate batch dropdown
                    document.getElementById('cctv_id').value = '';
                    document.getElementById('cctv_name').value = '';
                    document.getElementById('cctv_url').value = '';
                    fetchBatches();   // repopulate cctv_batch after reset
                    fetchCctvCameras();
                } else {
                    showToast(data.detail || "Failed to add camera", true);
                }
            } catch (error) {
                showToast("Network error", true);
            } finally {
                loading.classList.add('hidden');
            }
        });
    }
});
