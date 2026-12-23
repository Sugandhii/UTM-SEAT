const API_BASE_URL = 'http://localhost:3000/api';

// ========================================
// PAGE ELEMENTS
// ========================================

const elements = {
    cafeteriaSelect: document.getElementById('cafeteriaSelect'),
    refreshBtn: document.getElementById('refreshBtn'),
    addScheduleBtn: document.getElementById('addScheduleBtn'),
    messageArea: document.getElementById('messageArea'),

    totalSchedules: document.getElementById('totalSchedules'),
    activeSchedules: document.getElementById('activeSchedules'),
    peakHourTableBody: document.getElementById('peakHourTableBody'),

    scheduleModal: document.getElementById('scheduleModal'),
    scheduleForm: document.getElementById('scheduleForm'),
    scheduleModalLabel: document.getElementById('scheduleModalLabel'),
    saveScheduleBtn: document.getElementById('saveScheduleBtn'),

    peakHourId: document.getElementById('peakHourId'),
    dayOfWeek: document.getElementById('dayOfWeek'),
    periodName: document.getElementById('periodName'),
    startTime: document.getElementById('startTime'),
    endTime: document.getElementById('endTime'),
    description: document.getElementById('description'),
    isActive: document.getElementById('isActive')
};


// ========================================
// APPLICATION STATE
// ========================================

let cafeteriaData = [];
let peakHourSchedules = [];

const scheduleModal = new bootstrap.Modal(
    elements.scheduleModal
);


// ========================================
// API REQUEST
// ========================================

async function apiRequest(endpoint, options = {}) {
    let response;

    try {
        response = await fetch(`${API_BASE_URL}${endpoint}`, {
            ...options,
            headers: {
                ...(options.body
                    ? { 'Content-Type': 'application/json' }
                    : {}),
                ...options.headers
            }
        });
    } catch (error) {
        throw new Error(
            'Cannot connect to backend. Please make sure the server is running.'
        );
    }

    let result;

    try {
        result = await response.json();
    } catch (error) {
        throw new Error('The server returned an invalid response.');
    }

    if (!response.ok || result.success !== true) {
        throw new Error(
            result.message || `Request failed: HTTP ${response.status}`
        );
    }

    return result;
}


// ========================================
// MESSAGE
// ========================================

function showMessage(message, type = 'danger') {
    elements.messageArea.replaceChildren();

    const alert = document.createElement('div');

    alert.className =
        `alert alert-${type} alert-dismissible fade show`;

    alert.setAttribute('role', 'alert');
    alert.textContent = message;

    const closeButton = document.createElement('button');

    closeButton.type = 'button';
    closeButton.className = 'btn-close';
    closeButton.setAttribute('data-bs-dismiss', 'alert');
    closeButton.setAttribute('aria-label', 'Close');

    alert.appendChild(closeButton);
    elements.messageArea.appendChild(alert);
}


function clearMessage() {
    elements.messageArea.replaceChildren();
}


// ========================================
// FORMAT HELPERS
// ========================================

function formatTime(time) {
    if (!time) return '--:--';

    return String(time).slice(0, 5);
}


function isScheduleActive(value) {
    return value === true || Number(value) === 1;
}


function getSelectedCafeteriaId() {
    return Number(elements.cafeteriaSelect.value);
}


// ========================================
// 1. LOAD CAFETERIAS
// ========================================

async function loadCafeterias() {
    const response = await apiRequest('/cafeterias');

    cafeteriaData = Array.isArray(response.data)
        ? response.data
        : [];

    elements.cafeteriaSelect.replaceChildren();

    if (cafeteriaData.length === 0) {
        elements.cafeteriaSelect.add(
            new Option('No cafeterias available', '')
        );

        elements.cafeteriaSelect.disabled = true;
        elements.addScheduleBtn.disabled = true;

        throw new Error('No active cafeterias were found.');
    }

    cafeteriaData.forEach(cafeteria => {
        const option = new Option(
            cafeteria.cafeteria_name,
            cafeteria.cafeteria_id
        );

        elements.cafeteriaSelect.add(option);
    });

    elements.cafeteriaSelect.disabled = false;
    elements.addScheduleBtn.disabled = false;
}


// ========================================
// 2. LOAD PEAK-HOUR SCHEDULES
// ========================================

async function loadPeakHourSchedules() {
    const cafeteriaId = getSelectedCafeteriaId();

    if (!cafeteriaId) {
        throw new Error('Please select a cafeteria.');
    }

    const response = await apiRequest(
        `/cafeterias/${cafeteriaId}/peak-hours/manage`
    );

    peakHourSchedules = Array.isArray(response.data)
        ? response.data
        : [];

    renderSchedules();
    updateSummary();
}


// ========================================
// 3. UPDATE SUMMARY
// ========================================

function updateSummary() {
    const total = peakHourSchedules.length;

    const active = peakHourSchedules.filter(
        schedule => isScheduleActive(schedule.is_active)
    ).length;

    elements.totalSchedules.textContent = total;
    elements.activeSchedules.textContent = active;
}


// ========================================
// 4. RENDER SCHEDULE TABLE
// ========================================

function renderSchedules() {
    elements.peakHourTableBody.replaceChildren();

    if (peakHourSchedules.length === 0) {
        const row = document.createElement('tr');
        const cell = document.createElement('td');

        cell.colSpan = 6;
        cell.className =
            'text-center text-secondary py-4';

        cell.textContent =
            'No peak-hour schedules found for this cafeteria.';

        row.appendChild(cell);
        elements.peakHourTableBody.appendChild(row);

        return;
    }

    // Sort schedules by day and start time
    const sortedSchedules = [...peakHourSchedules].sort(
        (a, b) => {
            const dayDifference =
                Number(a.day_of_week) - Number(b.day_of_week);

            if (dayDifference !== 0) {
                return dayDifference;
            }

            return String(a.start_time).localeCompare(
                String(b.start_time)
            );
        }
    );

    sortedSchedules.forEach(schedule => {
        const row = document.createElement('tr');

        // Day
        const dayCell = document.createElement('td');

        dayCell.className = 'fw-semibold';
        dayCell.textContent = schedule.day_name || '-';


        // Period
        const periodCell = document.createElement('td');

        periodCell.textContent = schedule.period_name || '-';


        // Time
        const timeCell = document.createElement('td');

        timeCell.textContent =
            `${formatTime(schedule.start_time)} - ${formatTime(schedule.end_time)}`;


        // Description
        const descriptionCell = document.createElement('td');

        descriptionCell.textContent =
            schedule.description || '-';


        // Status
        const statusCell = document.createElement('td');

        const active = isScheduleActive(schedule.is_active);

        const statusBadge = document.createElement('span');

        statusBadge.className = active
            ? 'badge text-bg-success'
            : 'badge text-bg-secondary';

        statusBadge.textContent = active
            ? 'Active'
            : 'Inactive';

        statusCell.appendChild(statusBadge);


        // Actions
        const actionsCell = document.createElement('td');

        actionsCell.className = 'text-nowrap';

        // Edit button
        const editButton = document.createElement('button');

        editButton.type = 'button';
        editButton.className =
            'btn btn-sm btn-outline-primary me-2';

        editButton.innerHTML =
            '<i class="bi bi-pencil-square"></i> Edit';

        editButton.addEventListener('click', () => {
            openEditModal(schedule);
        });


        // Activate / Deactivate button
        const toggleButton = document.createElement('button');

        toggleButton.type = 'button';

        toggleButton.className = active
            ? 'btn btn-sm btn-outline-danger'
            : 'btn btn-sm btn-outline-success';

        toggleButton.innerHTML = active
            ? '<i class="bi bi-pause-circle"></i> Deactivate'
            : '<i class="bi bi-play-circle"></i> Activate';

        toggleButton.addEventListener('click', () => {
            toggleScheduleStatus(schedule);
        });


        actionsCell.append(
            editButton,
            toggleButton
        );


        row.append(
            dayCell,
            periodCell,
            timeCell,
            descriptionCell,
            statusCell,
            actionsCell
        );

        elements.peakHourTableBody.appendChild(row);
    });
}


// ========================================
// 5. OPEN ADD SCHEDULE MODAL
// ========================================

function openCreateModal() {
    clearMessage();

    elements.scheduleForm.reset();

    elements.peakHourId.value = '';

    elements.scheduleModalLabel.textContent =
        'Add Peak-Hour Schedule';

    elements.saveScheduleBtn.innerHTML =
        '<i class="bi bi-check-lg me-1"></i> Save Schedule';

    elements.isActive.value = 'true';

    scheduleModal.show();
}


// ========================================
// 6. OPEN EDIT SCHEDULE MODAL
// ========================================

function openEditModal(schedule) {
    clearMessage();

    elements.peakHourId.value =
        schedule.peak_hour_id;

    elements.dayOfWeek.value =
        schedule.day_of_week;

    elements.periodName.value =
        schedule.period_name;

    elements.startTime.value =
        formatTime(schedule.start_time);

    elements.endTime.value =
        formatTime(schedule.end_time);

    elements.description.value =
        schedule.description || '';

    elements.isActive.value =
        String(isScheduleActive(schedule.is_active));

    elements.scheduleModalLabel.textContent =
        'Edit Peak-Hour Schedule';

    elements.saveScheduleBtn.innerHTML =
        '<i class="bi bi-check-lg me-1"></i> Update Schedule';

    scheduleModal.show();
}


// ========================================
// 7. VALIDATE SCHEDULE FORM
// ========================================

function validateScheduleForm() {
    const startTime = elements.startTime.value;
    const endTime = elements.endTime.value;

    if (!elements.dayOfWeek.value) {
        throw new Error('Please select a day of the week.');
    }

    if (
        !elements.periodName.value.trim() ||
        !startTime ||
        !endTime
    ) {
        throw new Error('Please complete all required fields.');
    }

    if (startTime >= endTime) {
        throw new Error(
            'End time must be later than start time.'
        );
    }
}


// ========================================
// 8. SAVE SCHEDULE (POST / PUT)
// ========================================

async function saveSchedule(event) {
    event.preventDefault();

    clearMessage();

    const saveButton = elements.saveScheduleBtn;

    saveButton.disabled = true;
    saveButton.innerHTML =
        '<span class="spinner-border spinner-border-sm me-2"></span>Saving...';

    try {
        validateScheduleForm();

        const cafeteriaId = getSelectedCafeteriaId();
        const peakHourId = elements.peakHourId.value;

        const scheduleData = {
            day_of_week: Number(elements.dayOfWeek.value),
            period_name: elements.periodName.value.trim(),
            start_time: elements.startTime.value,
            end_time: elements.endTime.value,
            description: elements.description.value.trim() || null,
            is_active: elements.isActive.value === 'true'
        };

        let response;

        if (peakHourId) {
            // UPDATE existing schedule
            response = await apiRequest(
                `/cafeterias/${cafeteriaId}/peak-hours/${peakHourId}`,
                {
                    method: 'PUT',
                    body: JSON.stringify(scheduleData)
                }
            );

            showMessage(
                response.message || 'Schedule updated successfully.',
                'success'
            );

        } else {
            // CREATE new schedule
            response = await apiRequest(
                `/cafeterias/${cafeteriaId}/peak-hours`,
                {
                    method: 'POST',
                    body: JSON.stringify(scheduleData)
                }
            );

            showMessage(
                response.message || 'Schedule created successfully.',
                'success'
            );
        }

        scheduleModal.hide();

        await loadPeakHourSchedules();

    } catch (error) {
        showMessage(error.message);

    } finally {
        saveButton.disabled = false;

        saveButton.innerHTML = elements.peakHourId.value
            ? '<i class="bi bi-check-lg me-1"></i> Update Schedule'
            : '<i class="bi bi-check-lg me-1"></i> Save Schedule';
    }
}


// ========================================
// 9. ACTIVATE / DEACTIVATE SCHEDULE
// ========================================

async function toggleScheduleStatus(schedule) {
    clearMessage();

    const cafeteriaId = getSelectedCafeteriaId();
    const peakHourId = schedule.peak_hour_id;

    const currentlyActive =
        isScheduleActive(schedule.is_active);

    const newStatus = !currentlyActive;

    const actionName = newStatus
        ? 'activate'
        : 'deactivate';

    try {
        const response = await apiRequest(
            `/cafeterias/${cafeteriaId}/peak-hours/${peakHourId}/status`,
            {
                method: 'PATCH',
                body: JSON.stringify({
                    is_active: newStatus
                })
            }
        );

        showMessage(
            response.message ||
            `Schedule ${actionName}d successfully.`,
            'success'
        );

        await loadPeakHourSchedules();

    } catch (error) {
        showMessage(error.message);
    }
}


// ========================================
// 10. REFRESH SCHEDULES
// ========================================

async function refreshSchedules() {
    const button = elements.refreshBtn;

    button.disabled = true;

    button.innerHTML =
        '<span class="spinner-border spinner-border-sm me-2"></span>Loading...';

    clearMessage();

    try {
        await loadPeakHourSchedules();

        showMessage(
            'Peak-hour schedules refreshed successfully.',
            'success'
        );

    } catch (error) {
        showMessage(error.message);

    } finally {
        button.disabled = false;

        button.innerHTML =
            '<i class="bi bi-arrow-clockwise me-1"></i> Refresh Schedules';
    }
}


// ========================================
// 11. INITIALIZE PAGE
// ========================================

async function initializePage() {

    // Load cafeteria list
    try {
        await loadCafeterias();
        await loadPeakHourSchedules();

    } catch (error) {
        showMessage(error.message);
    }


    // Change cafeteria
    elements.cafeteriaSelect.addEventListener(
        'change',
        async () => {
            clearMessage();

            try {
                await loadPeakHourSchedules();

            } catch (error) {
                showMessage(error.message);
            }
        }
    );


    // Add schedule
    elements.addScheduleBtn.addEventListener(
        'click',
        openCreateModal
    );


    // Refresh
    elements.refreshBtn.addEventListener(
        'click',
        refreshSchedules
    );


    // Submit form
    elements.scheduleForm.addEventListener(
        'submit',
        saveSchedule
    );
}


// Start application
initializePage();