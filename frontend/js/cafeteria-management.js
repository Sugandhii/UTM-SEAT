// Dummy data for Sprint 1 (interface only). Backend will replace this later.
function generateSeats(total, occupied) {
  const seats = [];
  for (let i = 0; i < total; i++) {
    const row = String.fromCharCode(65 + Math.floor(i / 10));
    seats.push({ id: row + ((i % 10) + 1), state: i < occupied ? "occupied" : "available" });
  }
  return seats;
}

let nextId = 4;
let selectedId = parseInt(localStorage.getItem("selectedCafeId"), 10) || 1;
let editingId = null;

const API_URL = "http://localhost:3000/api/admin/cafeterias";
let cafes = [];

async function loadCafes() {
  try {
    const res = await fetch(API_URL);
    const json = await res.json();
    if (!json.success) throw new Error(json.message);

    cafes = json.data.map(c => ({
      id: c.cafeteria_id,
      name: c.cafeteria_name,
      location: c.description || "-",
      hours: "Not set",
      status: c.is_active ? "Open" : "Closed",
      seats: c.seats.map(s => ({
        id: s.seat_number,
        state: s.seat_status === "unavailable" ? "maintenance" : s.seat_status,
      })),
    }));

    const stillThere = cafes.some(c => c.id === selectedId);
if (!stillThere) selectedId = cafes.length ? cafes[0].id : null;
try { localStorage.setItem("selectedCafeId", selectedId); } catch (e) {}
    nextId = cafes.reduce((m, c) => Math.max(m, c.id), 0) + 1;
    renderCafes();
    renderSeats();
  } catch (err) {
    console.error(err);
    document.getElementById("cafeList").innerHTML =
      "<p>Cannot load cafeterias. Is the backend running?</p>";
  }
}

const countState = (c, state) => c.seats.filter(s => s.state === state).length;

function renderCafes() {
  document.getElementById("cafeList").innerHTML = cafes.map(c => `
    <div class="cafe-card">
      <div class="card-top">
        <h4>${c.name}</h4>
        <span class="badge ${c.status}">${c.status}</span>
      </div>
      <p>📍 ${c.location}</p>
      <p>🕒 ${c.hours}</p>
      <p>🪑 ${c.seats.length} seats (${countState(c, "occupied")} occupied)</p>
      <div class="card-actions">
        <button class="btn-small" onclick="selectCafe(${c.id})">View seats</button>
        <button class="btn-small" onclick="openModal(${c.id})">Edit</button>
        <button class="btn-small danger" onclick="deleteCafe(${c.id})">Delete</button>
      </div>
    </div>`).join("") || "<p>No cafeterias yet. Click “Add Cafeteria”.</p>";

  const select = document.getElementById("cafeSelect");
  select.innerHTML = cafes.map(c =>
    `<option value="${c.id}" ${c.id === selectedId ? "selected" : ""}>${c.name}</option>`).join("");
}

function renderSeats() {
  const cafe = cafes.find(c => c.id === selectedId);
  const grid = document.getElementById("seatGrid");
  const summary = document.getElementById("seatSummary");

  if (!cafe) {
    grid.innerHTML = "";
    summary.innerHTML = "";
    return;
  }

  summary.innerHTML = `
    <span><b>Total:</b> ${cafe.seats.length}</span>
    <span><b>Available:</b> ${countState(cafe, "available")}</span>
    <span><b>Occupied:</b> ${countState(cafe, "occupied")}</span>
    <span><b>Maintenance:</b> ${countState(cafe, "maintenance")}</span>`;

  grid.innerHTML = cafe.seats.map(s =>
    `<div class="seat ${s.state}" onclick="toggleSeat('${s.id}')">${s.id}</div>`).join("");
}

function selectCafe(id) {
  selectedId = id;
  try { localStorage.setItem("selectedCafeId", selectedId); } catch (e) {}
  renderCafes();
  renderSeats();
  document.getElementById("seatGrid").scrollIntoView({ behavior: "smooth" });
}

function toggleSeat(seatId) {
  const cafe = cafes.find(c => c.id === selectedId);
  const seat = cafe.seats.find(s => s.id === seatId);
  if (seat.state === "occupied") {
    alert("Seat " + seatId + " is currently occupied and cannot be changed.");
    return;
  }
  seat.state = seat.state === "available" ? "maintenance" : "available";
  renderCafes();
  renderSeats();
}

function openModal(id) {
  editingId = id || null;
  const cafe = cafes.find(c => c.id === id);
  document.getElementById("modalTitle").textContent = cafe ? "Edit Cafeteria" : "Add Cafeteria";
  document.getElementById("fName").value = cafe ? cafe.name : "";
  document.getElementById("fLocation").value = cafe ? cafe.location : "";
  document.getElementById("fSeats").value = cafe ? cafe.seats.length : "";
  document.getElementById("fHours").value = cafe ? cafe.hours : "";
  document.getElementById("fStatus").value = cafe ? cafe.status : "Open";
  document.getElementById("modal").classList.add("show");
}

function closeModal() {
  document.getElementById("modal").classList.remove("show");
}

function deleteCafe(id) {
  const cafe = cafes.find(c => c.id === id);
  if (!confirm("Delete " + cafe.name + "?")) return;
  cafes = cafes.filter(c => c.id !== id);
  if (selectedId === id) selectedId = cafes.length ? cafes[0].id : null;
  renderCafes();
  renderSeats();
}

document.getElementById("cafeForm").addEventListener("submit", async function (e) {
  e.preventDefault();
  const name = document.getElementById("fName").value.trim();
  const description = document.getElementById("fLocation").value.trim();

  if (!name) {
    alert("Name is required.");
    return;
  }

  try {
    const isEdit = Boolean(editingId);
    const res = await fetch(isEdit ? `${API_URL}/${editingId}` : API_URL, {
      method: isEdit ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description }),
    });
        const json = await res.json();
    if (!json.success) throw new Error(json.message);

    const savedId = isEdit ? editingId : json.cafeteria_id;
    const isActive = document.getElementById("fStatus").value === "Open";
    const statusRes = await fetch(`${API_URL}/${savedId}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: isActive }),
    });
    const statusJson = await statusRes.json();
    if (!statusJson.success) throw new Error(statusJson.message);

    closeModal();
    await loadCafes();
  } catch (err) {
    alert("Could not save: " + err.message);
  }
});

document.getElementById("addCafeBtn").addEventListener("click", () => openModal());
document.getElementById("cancelModal").addEventListener("click", closeModal);
document.getElementById("cafeSelect").addEventListener("change", e => {
  selectedId = parseInt(e.target.value, 10);
  try { localStorage.setItem("selectedCafeId", selectedId); } catch (e) {}
  renderSeats();
});

loadCafes();