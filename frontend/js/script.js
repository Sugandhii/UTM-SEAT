
// ======================================
// UTM SE&AT - USER MANAGEMENT
// ======================================

// DOM ELEMENTS
const authView = document.getElementById("authView");
const dashboardView = document.getElementById("dashboardView");

const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");
const profileForm = document.getElementById("profileForm");

const alertBox = document.getElementById("alertBox");
const profileAlert = document.getElementById("profileAlert");

// ======================================
// AUTHENTICATION HELPERS
// ======================================

function getToken() {
    return localStorage.getItem("seatToken");
}

function getUser() {
    try {
        return JSON.parse(localStorage.getItem("seatUser") || "null");
    } catch {
        return null;
    }
}

function saveUser(user) {
    localStorage.setItem("seatUser", JSON.stringify(user));
}

function logout() {
    localStorage.removeItem("seatToken");
    localStorage.removeItem("seatUser");
    showAuth();
}

function showAuth() {
    authView.classList.remove("hidden");
    dashboardView.classList.add("hidden");
    setMode("login");
}

function showDashboard() {
    authView.classList.add("hidden");
    dashboardView.classList.remove("hidden");
}

// ======================================
// API REQUEST
// ======================================

async function apiRequest(endpoint, options = {}) {
    const token = getToken();

    const headers = {
        "Content-Type": "application/json",
        ...(options.headers || {})
    };

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`/api${endpoint}`, {
        ...options,
        headers
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.message || "Something went wrong.");
    }

    return data;
}

// ======================================
// ALERT MESSAGE
// ======================================

function showAlert(element, message, type = "error") {
    if (!element) return;

    element.textContent = message;
    element.className = `alert alert-${type}`;
    element.classList.remove("hidden");
}

function clearAlert(element) {
    if (!element) return;

    element.textContent = "";
    element.classList.add("hidden");
}

// ======================================
// LOGIN / REGISTER MODE
// ======================================

function setMode(mode) {
    const loginTab = document.getElementById("loginTab");
    const registerTab = document.getElementById("registerTab");

    const heading = document.getElementById("authHeading");
    const description = document.getElementById("authDescription");

    if (loginForm) {
        loginForm.classList.toggle("hidden", mode !== "login");
    }

    if (registerForm) {
        registerForm.classList.toggle("hidden", mode !== "register");
    }

    if (loginTab) {
        loginTab.classList.toggle("active", mode === "login");
    }

    if (registerTab) {
        registerTab.classList.toggle("active", mode === "register");
    }

    if (heading) {
        heading.textContent =
            mode === "login" ? "Welcome back!" : "Create Account";
    }

    if (description) {
        description.textContent =
            mode === "login"
                ? "Please sign in to access your account."
                : "Register to get started with UTM SE&AT.";
    }

    clearAlert(alertBox);
}

document.getElementById("switchToRegister")?.addEventListener("click", () => {
    setMode("register");
});

document.getElementById("switchToLogin")?.addEventListener("click", () => {
    setMode("login");
});

// ======================================
// LOGIN
// ======================================

loginForm?.addEventListener("submit", async function (event) {
    event.preventDefault();

    clearAlert(alertBox);

    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;

    try {
        const data = await apiRequest("/auth/login", {
            method: "POST",
            body: JSON.stringify({
                email,
                password
            })
        });

        localStorage.setItem("seatToken", data.token);
        saveUser(data.user);

        await loadDashboard();

    } catch (error) {
        showAlert(alertBox, error.message);
    }
});

// ======================================
// REGISTER
// ======================================

registerForm?.addEventListener("submit", async function (event) {
    event.preventDefault();

    clearAlert(alertBox);

    const studentId =
        document.getElementById("registerStudentId").value.trim();

    const fullName =
        document.getElementById("registerName").value.trim();

    const email =
        document.getElementById("registerEmail").value.trim();

    const password =
        document.getElementById("registerPassword").value;

    const confirmPassword =
        document.getElementById("confirmPassword").value;

    if (password !== confirmPassword) {
        showAlert(alertBox, "Passwords do not match.");
        return;
    }

    try {
        await apiRequest("/auth/register", {
            method: "POST",
            body: JSON.stringify({
                studentId,
                fullName,
                email,
                password,
                confirmPassword
            })
        });

        registerForm.reset();
        setMode("login");

        showAlert(
            alertBox,
            "Registration successful! Please login.",
            "success"
        );

    } catch (error) {
        showAlert(alertBox, error.message);
    }
});

// ======================================
// LOAD DASHBOARD
// ======================================

async function loadDashboard() {
    try {
        const data = await apiRequest("/profile/me");
        const user = data.user;

        if (!user) {
            throw new Error("User information could not be loaded.");
        }

        saveUser(user);
        showDashboard();

        const isAdmin = user.role.toLowerCase() === "admin";

        document.getElementById("dashboardName").textContent =
            user.fullName;

        document.getElementById("dashboardRole").textContent =
            user.role.toUpperCase();

        document.getElementById("avatarInitials").textContent =
            user.fullName
                .split(" ")
                .map(word => word[0])
                .join("")
                .substring(0, 2)
                .toUpperCase();

        document.getElementById("profileName").value =
            user.fullName || "";

        document.getElementById("profileEmail").value =
            user.email || "";

        document.getElementById("profileStudentId").value =
            user.studentId || "";

        document.getElementById("profileRole").value =
            user.role || "";

        // Student and Admin dashboard visibility
        document.getElementById("studentProfileSection")
            .classList.toggle("hidden", isAdmin);

        document.getElementById("adminSection")
            .classList.toggle("hidden", !isAdmin);

        document.getElementById("usersSection")
            .classList.add("hidden");

        document.getElementById("dashboardHeading").textContent =
            isAdmin ? "Admin Dashboard" : "My Profile";

        // Load users automatically for admin
        if (isAdmin) {
            await loadUsers();
        }

    } catch (error) {
        logout();
        showAlert(alertBox, error.message);
    }
}

// ======================================
// UPDATE PROFILE
// ======================================

profileForm?.addEventListener("submit", async function (event) {
    event.preventDefault();

    clearAlert(profileAlert);

    const fullName =
        document.getElementById("profileName").value.trim();

    try {
        const data = await apiRequest("/profile/me", {
            method: "PUT",
            body: JSON.stringify({
                fullName
            })
        });

        if (data.user) {
            saveUser(data.user);
        }

        await loadDashboard();

        showAlert(
            profileAlert,
            "Profile updated successfully!",
            "success"
        );

    } catch (error) {
        showAlert(profileAlert, error.message);
    }
});

// ======================================
// ADMIN - VIEW USERS
// ======================================

async function loadUsers() {
    const user = getUser();

    const userList = document.getElementById("userList");

    if (!user || user.role.toLowerCase() !== "admin") {
        return;
    }

    if (!userList) {
        console.error("User list element was not found.");
        return;
    }

    try {
        userList.innerHTML =
            '<tr><td colspan="5">Loading users...</td></tr>';

        const data = await apiRequest("/admin/users");
        const users = data.users || [];

        userList.innerHTML = "";

        if (users.length === 0) {
            userList.innerHTML =
                '<tr><td colspan="5">No users found.</td></tr>';
            return;
        }

        users.forEach(item => {
            const row = document.createElement("tr");

            const values = [
                item.userId,
                item.studentId || "-",
                item.fullName,
                item.email,
                item.role
            ];

            values.forEach(value => {
                const cell = document.createElement("td");
                cell.textContent = value ?? "-";
                row.appendChild(cell);
            });

            userList.appendChild(row);
        });

    } catch (error) {
        userList.innerHTML = "";

        const row = document.createElement("tr");
        const cell = document.createElement("td");

        cell.colSpan = 5;
        cell.textContent = error.message;

        row.appendChild(cell);
        userList.appendChild(row);

        console.error("Could not load users:", error);
    }
}

// ======================================
// ADMIN NAVIGATION
// ======================================

document.getElementById("viewUsersButton")?.addEventListener("click", async () => {
    document.getElementById("adminSection").classList.add("hidden");
    document.getElementById("usersSection").classList.remove("hidden");

    await loadUsers();
});

document.getElementById("backToAdminButton")?.addEventListener("click", () => {
    document.getElementById("usersSection").classList.add("hidden");
    document.getElementById("adminSection").classList.remove("hidden");
});

// ======================================
// LOGOUT
// ======================================

document.getElementById("logoutButton")?.addEventListener("click", logout);

// ======================================
// INITIALIZATION
// ======================================

document.addEventListener("DOMContentLoaded", async function () {
    if (getToken()) {
        await loadDashboard();
    } else {
        showAuth();
    }
});
