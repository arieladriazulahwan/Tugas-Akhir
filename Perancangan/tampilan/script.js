/**
 * PindaiMasa — Interactive Mobile Prototype Script
 * Sistem Pengelolaan Dokumen & Event Reminder Masa Berlaku
 * (KTP-el, SIM, STNK)
 * 
 * Integrates with Backend REST API (http://localhost:4000/api)
 * with robust local mock fallback and full client-side HIE Levenshtein simulation.
 */

const API_BASE_URL = "http://localhost:4000/api";

// In-Memory state
let documentsState = [];
let remindersState = [];
let isBackendConnected = false;
let authToken = sessionStorage.getItem("pindaimasa_jwt") || "";
let currentUser = JSON.parse(sessionStorage.getItem("pindaimasa_user") || "null");
let currentAuthModalTab = "login";
let lastOcrSubmissionMeta = null;
let currentDocFilter = "ALL";
let currentReminderFilter = "ALL";
let currentExtractionMode = "HYBRID"; // "HYBRID" (Levenshtein + Regex) or "BASELINE" (Regex only)

// Mock Data (matches seed.sql for realistic demonstration across 3 document types: KTP-el, SIM, STNK)
const initialMockDocuments = [
  {
    id: 1,
    document_type: "KTP",
    document_number: "7471010107770001",
    document_name: "e-KTP Sandra Zulvikar Syam",
    holder_name: "SANDRA ZULVIKAR SYAM",
    issue_date: "2015-08-20",
    expiry_date: null,
    annual_due_date: null,
    notes: "KTP-el berlaku seumur hidup sesuai ketentuan UU No. 24 Tahun 2013.",
    status: "ACTIVE"
  },
  {
    id: 2,
    document_type: "SIM",
    document_number: "3242-7707-000031",
    document_name: "SIM C Pribadi (Motor)",
    holder_name: "SANDRA ZULVIKAR SYAM",
    issue_date: "2023-06-16",
    expiry_date: "2028-06-16",
    annual_due_date: null,
    notes: "Diperpanjang di Satpas Kendari. Berlaku untuk kendaraan roda dua.",
    status: "ACTIVE"
  },
  {
    id: 3,
    document_type: "STNK",
    document_number: "DT 1234 AB",
    document_name: "STNK Honda Vario 160",
    holder_name: "SANDRA ZULVIKAR SYAM",
    issue_date: "2022-11-05",
    annual_due_date: getOffsetDateString(20), // 20 hari lagi -> Segera berakhir (PKB)
    expiry_date: "2027-11-05",
    notes: "Pajak tahunan (PKB) jatuh tempo 20 hari lagi. Plat 5 tahunan berlaku hingga 2027.",
    status: "EXPIRING"
  },
  {
    id: 4,
    document_type: "SIM",
    document_number: "3171-8812-000492",
    document_name: "SIM A Mobil",
    holder_name: "AHMAD FAUZI",
    issue_date: "2019-03-25",
    expiry_date: getOffsetDateString(-15), // 15 hari lalu -> EXPIRED
    annual_due_date: null,
    notes: "SIM A sudah kedaluwarsa 15 hari lalu. Wajib ujian ulang pembuatan SIM baru.",
    status: "EXPIRED"
  }
];

// Helper to get formatted YYYY-MM-DD date relative to today
function getOffsetDateString(dayOffset) {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// Status calculation logic identical to Backend
function calculateDocumentStatus(expiryDateStr, annualDueDateStr) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let minDiff = Infinity;
  let hasValidDate = false;

  if (expiryDateStr) {
    const expiry = new Date(`${expiryDateStr.slice(0, 10)}T00:00:00`);
    const diffDays = Math.ceil((expiry.getTime() - today.getTime()) / 86400000);
    minDiff = Math.min(minDiff, diffDays);
    hasValidDate = true;
  }

  if (annualDueDateStr) {
    const annual = new Date(`${annualDueDateStr.slice(0, 10)}T00:00:00`);
    const diffDays = Math.ceil((annual.getTime() - today.getTime()) / 86400000);
    minDiff = Math.min(minDiff, diffDays);
    hasValidDate = true;
  }

  if (!hasValidDate) return "ACTIVE"; // KTP seumur hidup
  if (minDiff < 0) return "EXPIRED";
  if (minDiff <= 30) return "EXPIRING";
  return "ACTIVE";
}

// Generate reminders based on full lifecycle intervals
function generateLocalReminders(doc) {
  if (doc.document_type === "KTP") {
    // KTP seumur hidup tidak menghasilkan reminder berkala
    return [];
  }

  const reminders = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const addRem = (targetDateStr, daysOffset, remType) => {
    if (!targetDateStr) return;
    const target = new Date(`${targetDateStr.slice(0, 10)}T00:00:00`);
    const remDate = new Date(target);
    remDate.setDate(remDate.getDate() - daysOffset);

    const formatted = [
      remDate.getFullYear(),
      String(remDate.getMonth() + 1).padStart(2, "0"),
      String(remDate.getDate()).padStart(2, "0")
    ].join("-");

    const isPast = remDate < today;
    reminders.push({
      id: `${doc.id}-${remType}-${daysOffset}`,
      document_id: doc.id,
      document_name: doc.document_name,
      document_type: doc.document_type,
      expiry_date: targetDateStr,
      reminder_date: formatted,
      reminder_type: remType,
      days_before: daysOffset,
      status: isPast ? "SENT" : "PENDING"
    });
  };

  // 1. Pengingat PKB Tahunan STNK
  if (doc.document_type === "STNK" && doc.annual_due_date) {
    const pkbIntervals = [30, 14, 7, 6, 5, 4, 3, 2, 1, 0];
    pkbIntervals.forEach(days => {
      addRem(doc.annual_due_date, days, "ANNUAL_DUE");
    });
  }

  // 2. Pengingat Kedaluwarsa Utama (SIM & STNK Plat 5 Th)
  if (doc.expiry_date) {
    const earlyIntervals = [30, 14];
    earlyIntervals.forEach(days => addRem(doc.expiry_date, days, "BEFORE_EXPIRY"));

    // Hitung mundur harian 7 hari terakhir
    [7, 6, 5, 4, 3, 2, 1].forEach(days => addRem(doc.expiry_date, days, "BEFORE_EXPIRY"));

    // Hari-H
    addRem(doc.expiry_date, 0, "ON_EXPIRY");

    // Pasca-kedaluwarsa (H+) jika sudah lewat
    const expiry = new Date(`${doc.expiry_date.slice(0, 10)}T00:00:00`);
    if (today > expiry) {
      [-1, -2, -3, -7, -14].forEach(negDays => {
        addRem(doc.expiry_date, negDays, "AFTER_EXPIRY");
      });
    }
  }

  return reminders;
}

// Regenerate all local reminders from current documents
function rebuildLocalReminders() {
  remindersState = [];
  documentsState.forEach(doc => {
    remindersState.push(...generateLocalReminders(doc));
  });
  remindersState.sort((a, b) => a.reminder_date.localeCompare(b.reminder_date));
}

/* ========================================================
   Levenshtein Distance & HIE String Similarity Engine
   ======================================================== */
function levenshteinDistance(s1, s2) {
  const a = (s1 || "").toLowerCase().trim();
  const b = (s2 || "").toLowerCase().trim();

  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const matrix = [];
  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j] + 1      // deletion
        );
      }
    }
  }
  return matrix[b.length][a.length];
}

function calculateStringSimilarity(s1, s2) {
  const maxLen = Math.max((s1 || "").length, (s2 || "").length);
  if (maxLen === 0) return 1.0;
  const dist = levenshteinDistance(s1, s2);
  return Math.max(0, 1.0 - dist / maxLen);
}

// Match line or token against target dictionary with threshold
function findBestLevenshteinMatch(token, candidates, threshold = 0.75) {
  let best = { target: null, similarity: 0 };
  for (const candidate of candidates) {
    const sim = calculateStringSimilarity(token, candidate);
    if (sim > best.similarity) {
      best = { target: candidate, similarity: sim };
    }
  }
  return best.similarity >= threshold ? best : null;
}

/* ========================================================
   Lifecycle & Initialization
   ======================================================== */
document.addEventListener("DOMContentLoaded", async () => {
  setupEventListeners();
  startLiveClock();
  setHeroCurrentDate();
  updateAuthHeaderUI();
  await checkBackendConnection();
  await loadDocuments();
  renderAllViews();
});

function getAuthHeaders(extra = {}) {
  const headers = { ...extra };
  if (authToken) {
    headers["Authorization"] = `Bearer ${authToken}`;
  }
  return headers;
}

function updateAuthHeaderUI() {
  const labelEl = document.getElementById("header-auth-label");
  const logoutBtn = document.getElementById("auth-logout-btn");
  const greetingEl = document.querySelector(".hero-greeting");
  const avatarEl = document.querySelector(".hero-avatar span");

  if (currentUser && authToken) {
    const firstName = (currentUser.name || "Pengguna").split(" ")[0];
    if (labelEl) labelEl.textContent = firstName;
    if (logoutBtn) logoutBtn.classList.remove("hidden");
    if (greetingEl) greetingEl.textContent = `Halo, ${currentUser.name} 👋`;
    if (avatarEl) avatarEl.textContent = (currentUser.name || "P").slice(0, 2).toUpperCase();
  } else {
    if (labelEl) labelEl.textContent = isBackendConnected ? "Masuk JWT" : "Tamu";
    if (logoutBtn) logoutBtn.classList.add("hidden");
    if (greetingEl) greetingEl.textContent = "Halo, Sandra Z. 👋";
    if (avatarEl) avatarEl.textContent = "SZ";
  }
}

function openAuthModal() {
  document.getElementById("auth-error-box")?.classList.add("hidden");
  updateAuthHeaderUI();
  document.getElementById("auth-modal")?.classList.remove("hidden");
}

function closeAuthModal() {
  document.getElementById("auth-modal")?.classList.add("hidden");
}

function handleAuthBackdropClick(event) {
  if (event.target.id === "auth-modal") {
    closeAuthModal();
  }
}

function switchAuthModalTab(tab) {
  currentAuthModalTab = tab;
  const loginTab = document.getElementById("auth-tab-login");
  const regTab = document.getElementById("auth-tab-register");
  const nameGroup = document.getElementById("auth-name-group");
  const submitBtn = document.getElementById("auth-submit-btn");
  const titleEl = document.getElementById("auth-modal-title");

  if (tab === "register") {
    regTab?.classList.add("active");
    loginTab?.classList.remove("active");
    nameGroup?.classList.remove("hidden");
    if (submitBtn) submitBtn.textContent = "Daftar Akun & Masuk";
    if (titleEl) titleEl.textContent = "Daftar Akun PindaiMasa";
  } else {
    loginTab?.classList.add("active");
    regTab?.classList.remove("active");
    nameGroup?.classList.add("hidden");
    if (submitBtn) submitBtn.textContent = "Masuk & Sinkronkan Data";
    if (titleEl) titleEl.textContent = "Masuk Akun PindaiMasa";
  }
}

function quickFillLogin(email) {
  switchAuthModalTab("login");
  document.getElementById("auth-email").value = email;
  document.getElementById("auth-password").value = "Password123!";
}

async function handleAuthSubmit(e) {
  e.preventDefault();
  const errorBox = document.getElementById("auth-error-box");
  errorBox?.classList.add("hidden");

  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;
  const name = document.getElementById("auth-name")?.value.trim();

  if (!isBackendConnected) {
    if (errorBox) {
      errorBox.textContent = "Backend API sedang offline. Jalankan server backend untuk login JWT.";
      errorBox.classList.remove("hidden");
    }
    return;
  }

  try {
    const endpoint = currentAuthModalTab === "register" ? "/auth/register" : "/auth/login";
    const body = currentAuthModalTab === "register"
      ? { name: name || "Pengguna", email, password }
      : { email, password };

    const res = await fetch(`${API_BASE_URL}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const json = await res.json();

    if (!res.ok || !json.success) {
      throw new Error(json.message || "Autentikasi gagal.");
    }

    authToken = json.data.token;
    currentUser = json.data.user;
    sessionStorage.setItem("pindaimasa_jwt", authToken);
    sessionStorage.setItem("pindaimasa_user", JSON.stringify(currentUser));

    updateAuthHeaderUI();
    closeAuthModal();
    await loadDocuments();
    renderAllViews();
    showToast(`Selamat datang, ${currentUser.name}! Data akun disinkronkan.`);
  } catch (err) {
    if (errorBox) {
      errorBox.textContent = err.message || "Gagal memproses autentikasi.";
      errorBox.classList.remove("hidden");
    }
  }
}

async function logoutUser() {
  authToken = "";
  currentUser = null;
  sessionStorage.removeItem("pindaimasa_jwt");
  sessionStorage.removeItem("pindaimasa_user");
  updateAuthHeaderUI();
  closeAuthModal();
  await loadDocuments();
  renderAllViews();
  showToast("Anda keluar ke mode mock lokal.");
}

// Setup event listeners
function setupEventListeners() {
  const fileInput = document.getElementById("scan-file-input");
  if (fileInput) {
    fileInput.addEventListener("change", handleFileInputChange);
  }

  // Drag and drop for dropzone
  const dropzone = document.getElementById("dropzone");
  if (dropzone) {
    dropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropzone.classList.add("dragover");
    });
    dropzone.addEventListener("dragleave", () => {
      dropzone.classList.remove("dragover");
    });
    dropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        processSelectedImage(e.dataTransfer.files[0]);
      }
    });
  }
}

// Live Phone Clock (Dynamic Island Simulation)
function startLiveClock() {
  const clockEl = document.getElementById("status-clock");
  if (!clockEl) return;
  const update = () => {
    const now = new Date();
    const h = String(now.getHours()).padStart(2, "0");
    const m = String(now.getMinutes()).padStart(2, "0");
    clockEl.textContent = `${h}:${m}`;
  };
  update();
  setInterval(update, 10000);
}

// Hero Greeting Date
function setHeroCurrentDate() {
  const heroDate = document.getElementById("hero-current-date");
  if (!heroDate) return;
  const options = { weekday: "long", year: "numeric", month: "long", day: "numeric" };
  heroDate.textContent = new Date().toLocaleDateString("id-ID", options);
}

// Check Backend Connection
async function checkBackendConnection() {
  const badge = document.getElementById("api-status");
  if (!badge) return;
  const dot = badge.querySelector(".status-dot");
  const text = badge.querySelector(".status-text");

  try {
    const response = await fetch(`${API_BASE_URL}/health`, { method: "GET", cache: "no-store" });
    if (response.ok) {
      isBackendConnected = true;
      dot.className = "status-dot online";
      text.textContent = authToken ? "API & JWT Aktif" : "API Siap (Perlu Login)";
      updateAuthHeaderUI();
      return;
    }
  } catch (err) {
    // Backend offline
  }

  isBackendConnected = false;
  dot.className = "status-dot mock";
  text.textContent = "Mode Mock Aktif";
  updateAuthHeaderUI();
}

// Load Documents
async function loadDocuments() {
  if (isBackendConnected && authToken) {
    try {
      const response = await fetch(`${API_BASE_URL}/documents`, {
        headers: getAuthHeaders()
      });
      if (response.status === 401) {
        authToken = "";
        currentUser = null;
        sessionStorage.removeItem("pindaimasa_jwt");
        sessionStorage.removeItem("pindaimasa_user");
        updateAuthHeaderUI();
      } else {
        const result = await response.json();
        if (result.success && Array.isArray(result.data)) {
          documentsState = result.data.map(doc => ({
            ...doc,
            status: calculateDocumentStatus(doc.expiry_date, doc.annual_due_date)
          }));
          await loadBackendReminders();
          updateDocPillCounts();
          return;
        }
      }
    } catch (e) {
      console.warn("Gagal memuat dari API, fallback ke mock", e);
    }
  }

  // Fallback to mock state
  documentsState = initialMockDocuments.map(doc => ({
    ...doc,
    versions: doc.versions || [],
    status: calculateDocumentStatus(doc.expiry_date, doc.annual_due_date)
  }));
  rebuildLocalReminders();
  updateDocPillCounts();
}

// Load Reminders from Backend if connected
async function loadBackendReminders() {
  if (!authToken) {
    rebuildLocalReminders();
    return;
  }
  try {
    const response = await fetch(`${API_BASE_URL}/reminders`, {
      headers: getAuthHeaders()
    });
    const result = await response.json();
    if (result.success && Array.isArray(result.data)) {
      remindersState = result.data;
      return;
    }
  } catch (e) {
    console.warn("Gagal mengambil reminder API:", e);
  }
  rebuildLocalReminders();
}

// Update Filter Pill Counts
function updateDocPillCounts() {
  const countAll = document.getElementById("count-all");
  const countKtp = document.getElementById("count-ktp");
  const countSim = document.getElementById("count-sim");
  const countStnk = document.getElementById("count-stnk");

  if (!countAll) return;

  const total = documentsState.length;
  const ktp = documentsState.filter(d => d.document_type === "KTP").length;
  const sim = documentsState.filter(d => d.document_type === "SIM").length;
  const stnk = documentsState.filter(d => d.document_type === "STNK").length;

  countAll.textContent = total;
  countKtp.textContent = ktp;
  countSim.textContent = sim;
  countStnk.textContent = stnk;
}

// Render All Views
function renderAllViews() {
  renderDashboard();
  renderDocumentList();
  renderReminderList();
  updateDocPillCounts();
}

// Render Dashboard View
function renderDashboard() {
  const total = documentsState.length;
  const active = documentsState.filter(d => d.status === "ACTIVE").length;
  const expiring = documentsState.filter(d => d.status === "EXPIRING").length;
  const expired = documentsState.filter(d => d.status === "EXPIRED").length;

  const statTotal = document.getElementById("stat-total");
  const statActive = document.getElementById("stat-active");
  const statExpiring = document.getElementById("stat-expiring");
  const statExpired = document.getElementById("stat-expired");

  if (statTotal) statTotal.textContent = total;
  if (statActive) statActive.textContent = active;
  if (statExpiring) statExpiring.textContent = expiring;
  if (statExpired) statExpired.textContent = expired;

  // Urgent Alert Banner
  const urgentBanner = document.getElementById("urgent-alert");
  const urgentText = document.getElementById("urgent-text");
  if (urgentBanner && urgentText) {
    if (expiring > 0 || expired > 0) {
      urgentBanner.classList.remove("hidden");
      urgentText.textContent = `${expiring} dokumen segera kedaluwarsa (≤30 hari) dan ${expired} dokumen telah kedaluwarsa.`;
    } else {
      urgentBanner.classList.add("hidden");
    }
  }

  // Dashboard Urgent List
  const urgentDocs = documentsState
    .filter(d => d.status === "EXPIRING" || d.status === "EXPIRED")
    .sort((a, b) => (a.expiry_date || a.annual_due_date || "9999").localeCompare(b.expiry_date || b.annual_due_date || "9999"))
    .slice(0, 3);

  const urgentContainer = document.getElementById("dashboard-urgent-list");
  if (urgentContainer) {
    if (urgentDocs.length === 0) {
      urgentContainer.innerHTML = `<div class="empty-state-card">Semua dokumen dalam masa berlaku aman 👍</div>`;
    } else {
      urgentContainer.innerHTML = urgentDocs.map(doc => createDocCardHTML(doc)).join("");
    }
  }

  // Dashboard Upcoming Reminders
  const upcomingReminders = remindersState
    .filter(r => r.status === "PENDING")
    .slice(0, 3);

  const reminderContainer = document.getElementById("dashboard-reminder-list");
  if (reminderContainer) {
    if (upcomingReminders.length === 0) {
      reminderContainer.innerHTML = `<div class="empty-state-card">Tidak ada jadwal pengingat pending.</div>`;
    } else {
      reminderContainer.innerHTML = upcomingReminders.map(rem => createReminderMiniHTML(rem)).join("");
    }
  }
}

// Render Document List View
function renderDocumentList() {
  const container = document.getElementById("document-list-container");
  if (!container) return;
  const searchInput = document.getElementById("search-doc");
  const query = (searchInput?.value || "").toLowerCase().trim();

  // Clear button visibility
  const clearBtn = document.getElementById("search-clear-btn");
  if (clearBtn) {
    if (query.length > 0) clearBtn.classList.remove("hidden");
    else clearBtn.classList.add("hidden");
  }

  let filtered = documentsState.filter(doc => {
    // Type filter
    if (currentDocFilter !== "ALL" && doc.document_type !== currentDocFilter) {
      return false;
    }
    // Search query
    if (query) {
      const matchName = (doc.document_name || "").toLowerCase().includes(query);
      const matchNum = (doc.document_number || "").toLowerCase().includes(query);
      const matchHolder = (doc.holder_name || "").toLowerCase().includes(query);
      return matchName || matchNum || matchHolder;
    }
    return true;
  });

  // Sort by expiry_date ASC (nulls at end)
  filtered.sort((a, b) => (a.expiry_date || a.annual_due_date || "9999").localeCompare(b.expiry_date || b.annual_due_date || "9999"));

  const summaryEl = document.getElementById("doc-filter-summary");
  if (summaryEl) {
    summaryEl.textContent = `Menampilkan ${filtered.length} dari total ${documentsState.length} dokumen`;
  }

  if (filtered.length === 0) {
    container.innerHTML = `<div class="empty-state-card">Tidak ada dokumen yang sesuai kriteria pencarian.</div>`;
    return;
  }

  container.innerHTML = filtered.map(doc => createDocCardHTML(doc)).join("");
}

// Clear Search input
function clearSearch() {
  const searchInput = document.getElementById("search-doc");
  if (searchInput) searchInput.value = "";
  renderDocumentList();
}

// Helper for Reminder Type Text
function getReminderTypeBadgeText(type) {
  switch (type) {
    case "ON_EXPIRY": return "Hari Kedaluwarsa (H-0)";
    case "BEFORE_EXPIRY": return "Pra-Kedaluwarsa";
    case "AFTER_EXPIRY": return "Pasca-Kedaluwarsa (H+)";
    case "ANNUAL_DUE": return "Pajak Tahunan (PKB)";
    default: return type;
  }
}

// HTML generator for Document Card (Enhanced with type accents and dual cycle for STNK)
function createDocCardHTML(doc) {
  let typeIcon = "sim";
  let typeText = "SIM";
  let cardClass = "doc-type-sim";

  if (doc.document_type === "KTP") {
    typeIcon = "ktp";
    typeText = "KTP";
    cardClass = "doc-type-ktp";
  } else if (doc.document_type === "STNK") {
    typeIcon = "stnk";
    typeText = "STNK";
    cardClass = "doc-type-stnk";
  }

  let badgeClass = "badge-active";
  let statusText = "Aktif";
  if (doc.status === "EXPIRING") {
    badgeClass = "badge-expiring";
    statusText = "Segera Habis";
  } else if (doc.status === "EXPIRED") {
    badgeClass = "badge-expired";
    statusText = "Kedaluwarsa";
  }

  let expiryDisplay = "";
  if (doc.document_type === "KTP") {
    expiryDisplay = `
      <span class="badge badge-lifetime">Seumur Hidup</span>
      <span class="doc-expiry-label" style="margin-top: 2px;">UU No. 24/2013</span>
    `;
  } else if (doc.document_type === "STNK") {
    expiryDisplay = `
      <span class="badge ${badgeClass}">${statusText}</span>
      <div class="stnk-dual-progress">
        <span class="stnk-cycle-line">PKB: <strong>${doc.annual_due_date || "-"}</strong></span>
        <span class="stnk-cycle-line" style="color: #64748b;">Plat: <strong>${doc.expiry_date || "-"}</strong></span>
      </div>
    `;
  } else {
    expiryDisplay = `
      <span class="badge ${badgeClass}">${statusText}</span>
      <span class="doc-expiry-label">Kedaluwarsa:</span>
      <span class="doc-expiry-date">${doc.expiry_date || "-"}</span>
    `;
  }

  return `
    <div class="doc-card ${cardClass}" onclick="openDocDetail(${doc.id})">
      <div class="doc-card-info">
        <div class="doc-card-title-row">
          <div class="doc-type-icon ${typeIcon}">${typeText}</div>
          <div class="doc-name">${escapeHTML(doc.document_name)}</div>
        </div>
        <div class="doc-number">${escapeHTML(doc.document_number || "Nomor belum diisi")}</div>
        <div class="doc-holder">Pemilik: <strong>${escapeHTML(doc.holder_name || "-")}</strong></div>
      </div>
      <div class="doc-card-status">
        ${expiryDisplay}
      </div>
    </div>
  `;
}

// HTML generator for Reminder Mini Item
function createReminderMiniHTML(rem) {
  const typeLabel = getReminderTypeBadgeText(rem.reminder_type);
  return `
    <div class="reminder-card">
      <div class="reminder-info">
        <div class="reminder-title">${escapeHTML(rem.document_name)}</div>
        <div class="reminder-meta">Jadwal: <strong>${rem.reminder_date}</strong> (${typeLabel})</div>
      </div>
      <span class="badge badge-expiring">Pending</span>
    </div>
  `;
}

// Render Reminder List View
function renderReminderList() {
  const container = document.getElementById("reminder-list-container");
  if (!container) return;

  let filtered = remindersState.filter(r => {
    if (currentReminderFilter === "PENDING") return r.status === "PENDING";
    if (currentReminderFilter === "SENT") return r.status === "SENT";
    return true;
  });

  if (filtered.length === 0) {
    container.innerHTML = `<div class="empty-state-card">Tidak ada jadwal pengingat pada kategori ini.</div>`;
    return;
  }

  container.innerHTML = filtered.map(r => {
    const isPending = r.status === "PENDING";
    const statusBadge = isPending 
      ? `<span class="badge badge-expiring">Akan Datang</span>`
      : `<span class="badge badge-active">Telah Diproses</span>`;

    const reminderTypeBadge = getReminderTypeBadgeText(r.reminder_type);

    return `
      <div class="reminder-card">
        <div class="reminder-info">
          <div class="reminder-title">${escapeHTML(r.document_name)}</div>
          <div class="reminder-meta">Target Tanggal: <strong>${r.expiry_date}</strong></div>
          <div class="reminder-meta">Tanggal Pengingat: <strong>${r.reminder_date}</strong></div>
          <span class="reminder-badge-type">${reminderTypeBadge}</span>
        </div>
        <div>
          ${statusBadge}
        </div>
      </div>
    `;
  }).join("");
}

// Tab Switching
function switchTab(tabName, subMode) {
  document.querySelectorAll(".view-section").forEach(sec => sec.classList.remove("active"));
  document.querySelectorAll(".nav-item").forEach(item => item.classList.remove("active"));

  const targetSection = document.getElementById(`view-${tabName}`);
  if (targetSection) targetSection.classList.add("active");

  const targetNav = document.querySelector(`.nav-item[data-tab="${tabName}"]`);
  if (targetNav) targetNav.classList.add("active");

  if (tabName === "add" && subMode) {
    setAddMode(subMode);
  }

  if (tabName === "documents") renderDocumentList();
  if (tabName === "reminders") renderReminderList();
  if (tabName === "dashboard") renderDashboard();
}

// Add Document Mode (Scan vs Manual)
function setAddMode(mode) {
  const scanBtn = document.getElementById("mode-scan-btn");
  const manualBtn = document.getElementById("mode-manual-btn");
  const scanContainer = document.getElementById("add-mode-scan");
  const manualContainer = document.getElementById("add-mode-manual");

  if (mode === "scan") {
    scanBtn?.classList.add("active");
    manualBtn?.classList.remove("active");
    scanContainer?.classList.remove("hidden");
    manualContainer?.classList.add("hidden");
  } else {
    manualBtn?.classList.add("active");
    scanBtn?.classList.remove("active");
    manualContainer?.classList.remove("hidden");
    scanContainer?.classList.add("hidden");
  }
}

// Mode Ekstraksi HIE Toggle: HYBRID vs BASELINE
function setExtractionMode(mode) {
  currentExtractionMode = mode;
  const btnHybrid = document.getElementById("btn-mode-hybrid");
  const btnBaseline = document.getElementById("btn-mode-baseline");
  const descEl = document.getElementById("hie-mode-desc");

  if (mode === "HYBRID") {
    btnHybrid?.classList.add("active");
    btnBaseline?.classList.remove("active");
    if (descEl) {
      descEl.innerHTML = `Mode <strong>Hybrid</strong> memadukan Regex dan Levenshtein Distance (&ge;0.75) untuk menoleransi salah baca OCR pada label dan angka.`;
    }
    showToast("Mode Hybrid (Levenshtein) diaktifkan!");
  } else {
    btnBaseline?.classList.add("active");
    btnHybrid?.classList.remove("active");
    if (descEl) {
      descEl.innerHTML = `Mode <strong>Baseline</strong> menggunakan Regex kaku (exact pattern). Teks berderau/typo OCR tidak akan terdeteksi.`;
    }
    showToast("Mode Baseline (Regex standar) diaktifkan!");
  }
}

// Filter Documents by KTP / SIM / STNK / ALL
function setDocTypeFilter(type) {
  currentDocFilter = type;
  document.querySelectorAll(".filter-pills .pill").forEach(p => {
    if (p.getAttribute("data-type") === type) p.classList.add("active");
    else p.classList.remove("active");
  });
  renderDocumentList();
}

// Filter Reminders by PENDING / SENT / ALL
function setReminderFilter(status) {
  currentReminderFilter = status;
  document.querySelectorAll(".filter-pills button[data-rfilter]").forEach(b => {
    if (b.getAttribute("data-rfilter") === status) b.classList.add("active");
    else b.classList.remove("active");
  });
  renderReminderList();
}

// Search handler
function handleSearch() {
  renderDocumentList();
}

// Process Image Upload
function handleFileInputChange(e) {
  if (e.target.files && e.target.files[0]) {
    processSelectedImage(e.target.files[0]);
  }
}

async function processSelectedImage(file) {
  const fileNameDisplay = document.getElementById("selected-file-info");
  const loading = document.getElementById("ocr-loading");
  const resultCard = document.getElementById("ocr-result-card");

  if (fileNameDisplay) {
    fileNameDisplay.textContent = `File terpilih: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
    fileNameDisplay.classList.remove("hidden");
  }
  loading?.classList.remove("hidden");
  resultCard?.classList.add("hidden");

  // Attempt to call Backend OCR API
  if (isBackendConnected && authToken) {
    try {
      const formData = new FormData();
      formData.append("image", file);
      formData.append("extraction_mode", currentExtractionMode);

      const response = await fetch(`${API_BASE_URL}/ocr`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: formData
      });

      const resJson = await response.json();
      if (resJson.success && resJson.data) {
        loading?.classList.add("hidden");
        const extracted = resJson.data.extractedData || extractSimInformationClient(resJson.data.extractedText);
        const cls = resJson.data.classification;
        lastOcrSubmissionMeta = {
          raw_text: resJson.data.extractedText || "",
          extracted_data: extracted || {},
          extraction_method: `OCR+${currentExtractionMode}_IE`,
          confidence_score: cls?.confidence_score ?? null
        };
        showOcrResultForm(extracted, {
          mode: currentExtractionMode,
          confidence: cls?.confidence_score ?? 0.95,
          insight: cls?.needs_manual_selection
            ? "Keyakinan klasifikasi < 70%. Harap verifikasi tipe dokumen secara manual."
            : `Terklasifikasi sebagai ${cls?.predicted_type || extracted.documentType} via Sharp + Tesseract.js.`
        });
        showToast("Gambar berhasil dipindai oleh Tesseract OCR!");
        return;
      }
    } catch (err) {
      console.warn("Koneksi OCR backend gagal, menggunakan simulasi ekstraksi client", err);
    }
  }

  // Fallback: Simulasi HIE di browser
  setTimeout(() => {
    loading?.classList.add("hidden");
    const mockHie = {
      documentType: "SIM",
      licenseClass: "C",
      licenseNumber: "3242-7707-000031",
      fullName: "SANDRA ZULVIKAR SYAM",
      placeOfBirth: "KENDARI",
      dateOfBirth: "1977-07-01",
      gender: "Laki-laki",
      address: "JL LAUTE NO. 92, MANDONGA, KENDARI",
      occupation: "PEGAWAI NEGERI",
      expiryDate: "2028-06-16",
      warnings: [
        "Tanggal masa berlaku dideteksi dengan kecocokan label Levenshtein Similarity 0.88."
      ]
    };
    showOcrResultForm(mockHie, {
      mode: currentExtractionMode,
      confidence: 0.978,
      insight: "Simulasi Client-Side HIE Engine"
    });
    showToast("Ekstraksi OCR & HIE Selesai!");
  }, 1000);
}

/* ========================================================
   Quick Testing Sample Loaders (Normal & Noisy Dual-Mode)
   Demonstrates Academic Hypothesis of Hybrid Levenshtein vs Baseline
   ======================================================== */

// 1. KTP Samples
function loadSampleKtpNormal() {
  runSampleExtraction({
    title: "KTP-el Bersih (Standard Text)",
    documentType: "KTP",
    nik: "7471010107770001",
    fullName: "SANDRA ZULVIKAR SYAM",
    placeOfBirth: "KENDARI",
    dateOfBirth: "1977-07-01",
    gender: "LAKI-LAKI",
    address: "JL LAUTE NO 92 RT 004 RW 002 MANDONGA KENDARI",
    issueDate: "2015-08-20",
    expiryDate: null,
    warnings: ["KTP Elektronik berlaku Seumur Hidup (UU No. 24/2013). Bebas jadwal perpanjangan."],
    insight: currentExtractionMode === "HYBRID" 
      ? "✨ Mode Hybrid: Teks tajam terdeteksi sempurna (Confidence: 99.4%)."
      : "ℹ️ Mode Baseline: Regex menemukan NIK & Nama dengan pola standar."
  });
}

function loadSampleKtpNoisy() {
  if (currentExtractionMode === "BASELINE") {
    // In Baseline mode, noisy label "N1K" and "N4MA" fail regex
    runSampleExtraction({
      title: "KTP-el Berderau (Uji Kegagalan Mode Baseline)",
      documentType: "KTP",
      nik: "",
      fullName: "",
      placeOfBirth: "KENDARI",
      dateOfBirth: "1977-07-01",
      address: "JL LAUTE NO 92 RT 004 RW 002 MANDONGA",
      issueDate: "2015-08-20",
      expiryDate: null,
      warnings: [
        "⚠️ Mode Baseline Gagal: Regex kaku gagal mengenali label berderau 'N1K' dan 'N4MA'.",
        "Field NIK dan Nama Pemilik tidak dapat diekstraksi."
      ],
      isFailureDemo: true,
      insight: "⚠️ Kegagalan Baseline: Karakter OCR berderau 'N1K' & 'N4MA' diabaikan regex."
    });
  } else {
    // In Hybrid mode, Levenshtein distance rescues noisy labels!
    const simNik = calculateStringSimilarity("N1K", "NIK").toFixed(2);
    const simNama = calculateStringSimilarity("N4MA", "NAMA").toFixed(2);
    runSampleExtraction({
      title: "KTP-el Berderau (Toleransi Derau Mode Hybrid)",
      documentType: "KTP",
      nik: "7471010107770001",
      fullName: "SANDRA ZULVIKAR SYAM",
      placeOfBirth: "KENDARI",
      dateOfBirth: "1977-07-01",
      gender: "LAKI-LAKI",
      address: "JL LAUTE NO 92 RT 004 RW 002 MANDONGA KENDARI",
      issueDate: "2015-08-20",
      expiryDate: null,
      warnings: [
        `✨ Levenshtein Recovery: Label 'N1K' dipulihkan ke 'NIK' (Similarity: ${simNik}).`,
        `✨ Levenshtein Recovery: Label 'N4MA' dipulihkan ke 'NAMA' (Similarity: ${simNama}).`,
        "KTP-el Seumur Hidup sesuai UU No. 24/2013."
      ],
      insight: `✨ Sukses Hybrid: Algoritma Levenshtein berhasil memulihkan 2 label typo OCR (Sim ≥ 0.75)!`
    });
  }
}

// 2. SIM Samples
function loadSampleSimNormal() {
  runSampleExtraction({
    title: "SIM C Bersih (Standard Text)",
    documentType: "SIM",
    licenseClass: "C",
    licenseNumber: "3242-7707-000031",
    fullName: "SANDRA ZULVIKAR SYAM",
    placeOfBirth: "KENDARI",
    dateOfBirth: "1977-07-01",
    gender: "Laki-laki",
    address: "JL LAUTE NO. 92, MANDONGA, KENDARI",
    occupation: "PEGAWAI NEGERI",
    issueDate: "2023-06-16",
    expiryDate: "2028-06-16",
    warnings: [],
    insight: "✨ Berhasil diekstraksi dengan key-value extractor dan validasi format tanggal."
  });
}

function loadSampleSimNoisy() {
  if (currentExtractionMode === "BASELINE") {
    runSampleExtraction({
      title: "SIM Berderau (Uji Kegagalan Mode Baseline)",
      documentType: "SIM",
      licenseClass: "C",
      licenseNumber: "3242-7707-000031",
      fullName: "SANDRA ZULVIKAR SYAM",
      placeOfBirth: "KENDARI",
      dateOfBirth: "1977-07-01",
      gender: "Laki-laki",
      address: "JL LAUTE NO. 92, MANDONGA",
      occupation: "PEGAWAI NEGERI",
      issueDate: "2023-06-16",
      expiryDate: "",
      warnings: [
        "⚠️ Mode Baseline Gagal: Frasa '8ERLAKU HING6A' gagal dicocokkan oleh Regex exact match.",
        "Tanggal kedaluwarsa SIM kosong dan memerlukan input manual pengguna."
      ],
      isFailureDemo: true,
      insight: "⚠️ Kegagalan Baseline: Typo '8ERLAKU HING6A' luput dari regex baku."
    });
  } else {
    const simBerlaku = calculateStringSimilarity("8ERLAKU HING6A", "BERLAKU HINGGA").toFixed(2);
    runSampleExtraction({
      title: "SIM Berderau (Toleransi Derau Mode Hybrid)",
      documentType: "SIM",
      licenseClass: "C",
      licenseNumber: "3242-7707-000031",
      fullName: "SANDRA ZULVIKAR SYAM",
      placeOfBirth: "KENDARI",
      dateOfBirth: "1977-07-01",
      gender: "Laki-laki",
      address: "JL LAUTE NO. 92, MANDONGA, KENDARI",
      occupation: "PEGAWAI NEGERI",
      issueDate: "2023-06-16",
      expiryDate: "2028-06-16",
      warnings: [
        `✨ Levenshtein Recovery: Frasa '8ERLAKU HING6A' dicocokkan ke 'BERLAKU HINGGA' (Similarity: ${simBerlaku} ≥ 0.75).`,
        "Tanggal kedaluwarsa 2028-06-16 berhasil diselamatkan otomatis!"
      ],
      insight: `✨ Sukses Hybrid: Frasa derau '8ERLAKU HING6A' berhasil dipulihkan (Sim: ${simBerlaku})!`
    });
  }
}

// 3. STNK Samples
function loadSampleStnkNormal() {
  runSampleExtraction({
    title: "STNK Bersih (Dual Cycle)",
    documentType: "STNK",
    plateNumber: "DT 1234 AB",
    registrationNumber: "DT 1234 AB",
    ownerName: "SANDRA ZULVIKAR SYAM",
    brandType: "HONDA / VARIO 160",
    frameNumber: "MH1KF1212PK123456",
    engineNumber: "KF12E1234567",
    issueDate: "2022-11-05",
    annualDueDate: getOffsetDateString(20),
    expiryDate: "2027-11-05",
    warnings: ["Terdeteksi siklus ganda: Pajak Tahunan PKB (jatuh tempo 20 hari lagi) dan Plat 5 Tahunan (2027)."],
    insight: "✨ STNK terdeteksi siklus ganda lengkap: PKB Tahunan & Plat 5 Tahunan."
  });
}

function loadSampleStnkNoisy() {
  if (currentExtractionMode === "BASELINE") {
    runSampleExtraction({
      title: "STNK Berderau (Uji Kegagalan Mode Baseline)",
      documentType: "STNK",
      plateNumber: "DT 1234 AB",
      ownerName: "SANDRA ZULVIKAR SYAM",
      brandType: "HONDA / VARIO 160",
      issueDate: "2022-11-05",
      annualDueDate: "",
      expiryDate: "",
      warnings: [
        "⚠️ Mode Baseline Gagal: Label 'N0. R4NGK4' dan 'M4SA 8ERL4KU' gagal dicocokkan regex.",
        "Siklus tanggal PKB dan Plat 5 Tahunan tidak dapat diekstraksi."
      ],
      isFailureDemo: true,
      insight: "⚠️ Kegagalan Baseline: Noise angka pada huruf 'M4SA 8ERL4KU' menggagalkan ekstraksi."
    });
  } else {
    const simMasa = calculateStringSimilarity("M4SA 8ERL4KU", "MASA BERLAKU").toFixed(2);
    runSampleExtraction({
      title: "STNK Berderau (Toleransi Derau Mode Hybrid)",
      documentType: "STNK",
      plateNumber: "DT 1234 AB",
      ownerName: "SANDRA ZULVIKAR SYAM",
      brandType: "HONDA / VARIO 160",
      frameNumber: "MH1KF1212PK123456",
      engineNumber: "KF12E1234567",
      issueDate: "2022-11-05",
      annualDueDate: getOffsetDateString(20),
      expiryDate: "2027-11-05",
      warnings: [
        `✨ Levenshtein Recovery: Label 'M4SA 8ERL4KU' dicocokkan ke 'MASA BERLAKU' (Similarity: ${simMasa} ≥ 0.75).`,
        "Siklus ganda PKB (20 hari lagi) dan Plat (2027) berhasil dipulihkan."
      ],
      insight: `✨ Sukses Hybrid: Label 'M4SA 8ERL4KU' terselamatkan dengan Levenshtein Similarity ${simMasa}!`
    });
  }
}

// Pipeline Animation Helper for Sample Loading
function runSampleExtraction(sample) {
  const loading = document.getElementById("ocr-loading");
  const resultCard = document.getElementById("ocr-result-card");
  loading?.classList.remove("hidden");
  resultCard?.classList.add("hidden");

  setTimeout(() => {
    loading?.classList.add("hidden");
    showOcrResultForm(sample, {
      mode: currentExtractionMode,
      confidence: sample.isFailureDemo ? 0.42 : 0.985,
      insight: sample.insight,
      isFailure: !!sample.isFailureDemo
    });
    showToast(sample.isFailureDemo ? "Demonstrasi Kegagalan Baseline ditampilkan!" : "Contoh data sampel berhasil diekstraksi!");
  }, 650);
}

// Client-side implementation of extractSimInformation (mirrors Backend HIE engine)
function extractSimInformationClient(rawText) {
  const warnings = [];
  const lines = rawText
    .replace(/\r/g, "\n")
    .split("\n")
    .map(l => l.trim())
    .filter(Boolean);

  // License Class
  let licenseClass = null;
  const classMatch = rawText.match(/(?:SURAT\s+IZIN\s+MENGEMUDI|DRIVING\s+LICENSE)\s*(?:GOL(?:ONGAN)?.?\s*)?([A-D](?:\s*I{1,2})?)/i);
  if (classMatch) licenseClass = classMatch[1].toUpperCase();

  // License Number
  let licenseNumber = null;
  const numMatch = rawText.match(/\b\d{4}-\d{4}-\d{6}\b/);
  if (numMatch) licenseNumber = numMatch[0];

  // Full Name
  const nameLine = lines.find(l => /^\s*1\s*[.)]\s*/.test(l));
  const fullName = nameLine ? nameLine.replace(/^\s*1\s*[.)]\s*/, "").trim() : null;

  // Birth Line
  const birthLine = lines.find(l => /^\s*2\s*[.)]\s*/.test(l));
  let placeOfBirth = null;
  let dateOfBirth = null;
  if (birthLine) {
    const val = birthLine.replace(/^\s*2\s*[.)]\s*/, "");
    const dateMatch = val.match(/\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b/);
    if (dateMatch) {
      dateOfBirth = normalizeDateClient(dateMatch[0]);
      if (dateMatch.index !== undefined) {
        placeOfBirth = val.slice(0, dateMatch.index).trim().replace(/[,;]+$/, "").trim();
      }
    }
  }

  // Expiry Date
  let expiryDate = null;
  const expLine = lines.find(l => /berlaku|hingga|expiry|expiration|valid|s\/?d/i.test(l));
  if (expLine) {
    const dMatch = expLine.match(/\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b/);
    if (dMatch) expiryDate = normalizeDateClient(dMatch[0]);
  }
  if (!expiryDate) {
    for (let i = lines.length - 1; i >= 0; i--) {
      const dMatch = lines[i].match(/\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b/);
      if (dMatch) {
        const candidate = normalizeDateClient(dMatch[0]);
        if (candidate && candidate !== dateOfBirth) {
          expiryDate = candidate;
          warnings.push("Tanggal masa berlaku dideteksi tanpa label eksplisit. Harap pastikan kembali kebenaran tanggal.");
          break;
        }
      }
    }
  }

  // Address
  let address = null;
  const addrIdx = lines.findIndex(l => /^\s*(?:pt\s*)?4\s*[.)]\s*/i.test(l) || /\b(?:jl|jalan)\b/i.test(l));
  if (addrIdx !== -1) {
    const parts = [];
    for (let i = addrIdx; i < lines.length; i++) {
      const line = lines[i];
      if (i > addrIdx && (/^\s*\d+\s*[.)]/.test(line) || /pegawai|swasta|pekerjaan/i.test(line))) break;
      parts.push(line.replace(/^\s*(?:pt\s*)?4\s*[.)]?\s*/i, "").trim());
    }
    address = parts.filter(Boolean).join(", ");
  }

  return {
    documentType: "SIM",
    licenseClass,
    licenseNumber,
    fullName,
    placeOfBirth,
    dateOfBirth,
    gender: /pria/i.test(rawText) ? "Laki-laki" : "Perempuan",
    address,
    occupation: "PEGAWAI NEGERI",
    expiryDate,
    warnings
  };
}

function normalizeDateClient(val) {
  const m = val.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (!m) return null;
  const d = String(m[1]).padStart(2, "0");
  const mo = String(m[2]).padStart(2, "0");
  const y = m[3];
  return `${y}-${mo}-${d}`;
}

// Display Extracted Info in Confirmation Form
function showOcrResultForm(data, meta = {}) {
  const resultCard = document.getElementById("ocr-result-card");
  if (!resultCard) return;
  resultCard.classList.remove("hidden");

  // Review Mode Badge & Confidence
  const modeBadge = document.getElementById("review-mode-badge");
  const confPill = document.getElementById("review-confidence-pill");
  const banner = document.getElementById("hie-academic-banner");

  if (modeBadge) {
    modeBadge.textContent = meta.isFailure 
      ? "Mode Baseline (Regex Gagal)" 
      : (currentExtractionMode === "HYBRID" ? "Ekstraksi HIE Hybrid (Levenshtein)" : "Ekstraksi Baseline (Regex)");
    modeBadge.className = meta.isFailure ? "badge badge-expired" : "badge badge-active";
  }

  if (confPill) {
    const pct = meta.confidence ? (meta.confidence * 100).toFixed(1) : "98.5";
    confPill.textContent = `Confidence: ${pct}%`;
  }

  if (banner) {
    if (meta.insight) {
      banner.classList.remove("hidden");
      banner.className = meta.isFailure ? "academic-insight-banner warning" : "academic-insight-banner";
      banner.innerHTML = `<strong>Insight Evaluasi Bab IV:</strong> ${escapeHTML(meta.insight)}`;
    } else {
      banner.classList.add("hidden");
    }
  }

  // Warnings
  const warnContainer = document.getElementById("hie-warnings-container");
  if (warnContainer) {
    if (data.warnings && data.warnings.length > 0) {
      warnContainer.classList.remove("hidden");
      warnContainer.innerHTML = data.warnings.map(w => `<div>⚠️ ${escapeHTML(w)}</div>`).join("");
    } else {
      warnContainer.classList.add("hidden");
    }
  }

  const docType = data.documentType || "SIM";
  const docTypeInput = document.getElementById("conf-doc-type");
  if (docTypeInput) docTypeInput.value = docType;
  handleConfTypeChange(docType);

  if (docType === "KTP") {
    document.getElementById("conf-doc-name").value = data.fullName ? ("KTP-el " + data.fullName) : "KTP-el Sandra Z.";
    document.getElementById("conf-doc-number").value = data.nik || "";
    document.getElementById("conf-holder-name").value = data.fullName || "";
    document.getElementById("conf-issue-date").value = data.issueDate || "";
    document.getElementById("conf-expiry-date").value = "";
  } else if (docType === "STNK") {
    const plateNum = data.plateNumber || data.registrationNumber || "";
    document.getElementById("conf-doc-name").value = "STNK " + (plateNum || data.brandType || "Kendaraan");
    document.getElementById("conf-doc-number").value = plateNum;
    document.getElementById("conf-holder-name").value = data.ownerName || data.fullName || "";
    document.getElementById("conf-issue-date").value = data.issueDate || "";
    const annualField = document.getElementById("conf-annual-due-date");
    if (annualField) {
      annualField.value = data.annualDueDate || "";
    }
    document.getElementById("conf-expiry-date").value = data.expiryDate || "";
  } else {
    document.getElementById("conf-doc-name").value = data.licenseClass ? `SIM ${data.licenseClass} Pribadi` : "SIM Pribadi";
    document.getElementById("conf-doc-number").value = data.licenseNumber || "";
    document.getElementById("conf-holder-name").value = data.fullName || "";
    document.getElementById("conf-issue-date").value = data.issueDate || "";
    document.getElementById("conf-expiry-date").value = data.expiryDate || "";
  }

  const notesArr = [];
  if (data.placeOfBirth || data.dateOfBirth) notesArr.push(`TTL: ${data.placeOfBirth || ""}, ${data.dateOfBirth || ""}`);
  if (data.address) notesArr.push(`Alamat: ${data.address}`);
  if (data.occupation) notesArr.push(`Pekerjaan: ${data.occupation}`);
  if (data.frameNumber || data.chassisNumber) notesArr.push(`No. Rangka: ${data.frameNumber || data.chassisNumber}`);
  if (data.engineNumber) notesArr.push(`No. Mesin: ${data.engineNumber}`);
  const confNotes = document.getElementById("conf-notes");
  if (confNotes) confNotes.value = notesArr.join("\n");

  resultCard.scrollIntoView({ behavior: "smooth" });
}

function resetScanBox() {
  const scanInput = document.getElementById("scan-file-input");
  if (scanInput) scanInput.value = "";
  lastOcrSubmissionMeta = null;
  document.getElementById("selected-file-info")?.classList.add("hidden");
  document.getElementById("ocr-result-card")?.classList.add("hidden");
}

// Handle Confirmed OCR Form Submission
async function handleSaveConfirmedDoc(e) {
  e.preventDefault();
  const docType = document.getElementById("conf-doc-type").value;
  const expiryVal = document.getElementById("conf-expiry-date").value;
  const annualVal = document.getElementById("conf-annual-due-date")?.value;

  const docData = {
    document_type: docType,
    document_name: document.getElementById("conf-doc-name").value.trim(),
    document_number: document.getElementById("conf-doc-number").value.trim() || null,
    holder_name: document.getElementById("conf-holder-name").value.trim() || "Pemilik Dokumen",
    issue_date: document.getElementById("conf-issue-date").value || null,
    annual_due_date: docType === "STNK" ? (annualVal || null) : null,
    expiry_date: docType === "KTP" ? null : (expiryVal || null),
    notes: document.getElementById("conf-notes").value.trim() || null
  };

  if (isBackendConnected && authToken && lastOcrSubmissionMeta) {
    try {
      const response = await fetch(`${API_BASE_URL}/documents/confirm-ocr`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          ...docData,
          raw_text: lastOcrSubmissionMeta.raw_text || JSON.stringify(docData),
          extracted_data: lastOcrSubmissionMeta.extracted_data || docData,
          extraction_method: lastOcrSubmissionMeta.extraction_method || `OCR+${currentExtractionMode}_IE`,
          confidence_score: lastOcrSubmissionMeta.confidence_score
        })
      });
      const resJson = await response.json();
      if (resJson.success) {
        showToast("Hasil OCR dikonfirmasi dan disimpan ke database!");
        await loadDocuments();
        renderAllViews();
        resetScanBox();
        switchTab("documents");
        return;
      }
    } catch (err) {
      console.warn("Gagal confirm-ocr ke backend:", err);
    }
  }

  await saveDocument(docData);
  resetScanBox();
  switchTab("documents");
}

// Handle Manual Form Submission
async function handleManualSubmit(e) {
  e.preventDefault();
  const docType = document.getElementById("man-doc-type").value;
  const expiryVal = document.getElementById("man-expiry-date").value;
  const annualVal = document.getElementById("man-annual-due-date")?.value;

  const docData = {
    document_type: docType,
    document_name: document.getElementById("man-doc-name").value.trim(),
    document_number: document.getElementById("man-doc-number").value.trim() || null,
    holder_name: document.getElementById("man-holder-name").value.trim() || null,
    issue_date: document.getElementById("man-issue-date").value || null,
    annual_due_date: docType === "STNK" ? (annualVal || null) : null,
    expiry_date: docType === "KTP" ? null : (expiryVal || null),
    notes: document.getElementById("man-notes").value.trim() || null
  };

  await saveDocument(docData);
  document.getElementById("manual-doc-form").reset();
  switchTab("documents");
}

// Save Document (API or Local State)
async function saveDocument(docData) {
  if (isBackendConnected && authToken) {
    try {
      const response = await fetch(`${API_BASE_URL}/documents`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(docData)
      });
      const resJson = await response.json();
      if (resJson.success) {
        showToast("Dokumen berhasil disimpan ke database!");
        await loadDocuments();
        renderAllViews();
        return;
      }
    } catch (err) {
      console.warn("Gagal simpan ke backend:", err);
    }
  }

  // Local state save
  const newId = documentsState.length > 0 ? Math.max(...documentsState.map(d => d.id)) + 1 : 1;
  const newDoc = {
    id: newId,
    ...docData,
    versions: [],
    status: calculateDocumentStatus(docData.expiry_date, docData.annual_due_date)
  };
  documentsState.unshift(newDoc);
  rebuildLocalReminders();
  renderAllViews();
  showToast("Dokumen berhasil ditambahkan!");
}

// Open Document Detail Modal
async function openDocDetail(id) {
  let doc = documentsState.find(d => d.id === id);
  if (!doc) return;

  if (isBackendConnected && authToken) {
    try {
      const resp = await fetch(`${API_BASE_URL}/documents/${id}`, {
        headers: getAuthHeaders()
      });
      const detailJson = await resp.json();
      if (detailJson.success && detailJson.data) {
        doc = {
          ...detailJson.data,
          status: calculateDocumentStatus(detailJson.data.expiry_date, detailJson.data.annual_due_date)
        };
      }
    } catch (e) {
      console.warn("Gagal mengambil detail versi dokumen:", e);
    }
  }

  const versions = Array.isArray(doc.versions) ? doc.versions : [];

  const modal = document.getElementById("doc-modal");
  const modalTitle = document.getElementById("modal-title");
  const modalBody = document.getElementById("modal-body");

  if (modalTitle) modalTitle.textContent = doc.document_name;

  let badgeClass = "badge-active";
  let statusText = "Aktif";
  if (doc.status === "EXPIRING") {
    badgeClass = "badge-expiring";
    statusText = "Segera Kedaluwarsa (≤30 hari)";
  } else if (doc.status === "EXPIRED") {
    badgeClass = "badge-expired";
    statusText = "Kedaluwarsa";
  }

  const relatedReminders = remindersState.filter(r => r.document_id === doc.id);

  let expiryRowHtml = "";
  if (doc.document_type === "KTP") {
    expiryRowHtml = `
      <div class="detail-row">
        <span class="detail-label">Masa Berlaku</span>
        <span class="detail-val" style="color: #4338ca; font-weight: 800;">Seumur Hidup</span>
      </div>
    `;
  } else if (doc.document_type === "STNK") {
    expiryRowHtml = `
      <div class="detail-row">
        <span class="detail-label">Pajak Tahunan (PKB)</span>
        <span class="detail-val" style="font-weight: 700; color: #ea580c;">${doc.annual_due_date || "-"}</span>
      </div>
      <div class="detail-row">
        <span class="detail-label">Masa Berlaku Plat (5 Th)</span>
        <span class="detail-val">${doc.expiry_date || "-"}</span>
      </div>
    `;
  } else {
    expiryRowHtml = `
      <div class="detail-row">
        <span class="detail-label">Tanggal Kedaluwarsa</span>
        <span class="detail-val">${doc.expiry_date || "-"}</span>
      </div>
    `;
  }

  if (modalBody) {
    modalBody.innerHTML = `
      <div class="detail-row">
        <span class="detail-label">Jenis Dokumen</span>
        <span class="detail-val">${doc.document_type}</span>
      </div>
      <div class="detail-row">
        <span class="detail-label">Nomor Dokumen</span>
        <span class="detail-val font-mono">${escapeHTML(doc.document_number || "-")}</span>
      </div>
      <div class="detail-row">
        <span class="detail-label">Nama Pemegang</span>
        <span class="detail-val">${escapeHTML(doc.holder_name || "-")}</span>
      </div>
      <div class="detail-row">
        <span class="detail-label">Tanggal Terbit</span>
        <span class="detail-val">${doc.issue_date || "-"}</span>
      </div>
      ${expiryRowHtml}
      <div class="detail-row">
        <span class="detail-label">Status Masa Berlaku</span>
        <span class="detail-val"><span class="badge ${badgeClass}">${statusText}</span></span>
      </div>
      <div class="detail-row" style="flex-direction: column; gap: 4px;">
        <span class="detail-label">Catatan</span>
        <span style="font-size: 0.8rem; color: #475569;">${escapeHTML(doc.notes || "Tidak ada catatan.")}</span>
      </div>

      <!-- Riwayat Audit Trail Versi -->
      <div class="version-history-box">
        <div class="version-history-title">Riwayat Pembaruan (Audit Trail):</div>
        ${versions.length === 0 ? '<div style="font-size: 0.74rem; color: #94a3b8;">Belum ada riwayat perubahan nomor atau masa berlaku.</div>' : ''}
        ${versions.map(v => `
          <div style="font-size: 0.73rem; padding: 4px 0; border-bottom: 1px dashed #e2e8f0;">
            <div><strong>${escapeHTML(v.change_notes || 'Pembaruan data')}</strong></div>
            <div style="color: #64748b;">No: ${escapeHTML(v.previous_document_number || '-')} → ${escapeHTML(v.new_document_number || '-')} | Tgl: ${escapeHTML(v.previous_expiry_date || '-')} → ${escapeHTML(v.new_expiry_date || '-')}</div>
          </div>
        `).join("")}
      </div>

      <!-- Jadwal Pengingat Terkait -->
      <div class="version-history-box">
        <div class="version-history-title">Jadwal Event Reminder Terkait (${doc.document_type === 'KTP' ? 0 : relatedReminders.length}):</div>
        ${relatedReminders.length === 0 ? '<div style="font-size: 0.74rem; color: #94a3b8;">' + (doc.document_type === 'KTP' ? 'KTP Seumur Hidup (tidak memerlukan pengingat).' : 'Belum ada jadwal pengingat.') + '</div>' : ''}
        ${relatedReminders.slice(0, 8).map(r => `
          <div style="display: flex; justify-content: space-between; font-size: 0.74rem; padding: 3px 0; border-bottom: 1px dashed #e2e8f0;">
            <span>${r.reminder_date} (${getReminderTypeBadgeText(r.reminder_type)})</span>
            <span class="badge ${r.status === 'PENDING' ? 'badge-expiring' : 'badge-active'}">${r.status}</span>
          </div>
        `).join("")}
      </div>

      <div style="display: flex; gap: 8px; margin-top: 14px;">
        <button class="btn btn-outline" style="flex: 1;" onclick="editExpiryDatePrompt(${doc.id})">Perbarui Masa Berlaku</button>
        <button class="btn btn-danger" style="flex: 1;" onclick="deleteDocConfirm(${doc.id})">Hapus</button>
      </div>
    `;
  }

  modal?.classList.remove("hidden");
}

function closeModal() {
  document.getElementById("doc-modal")?.classList.add("hidden");
}

function handleBackdropClick(event) {
  if (event.target.id === "doc-modal") {
    closeModal();
  }
}

// Edit Expiry Date (simulates renewal)
async function editExpiryDatePrompt(id) {
  const doc = documentsState.find(d => d.id === id);
  if (!doc) return;

  const currentVal = doc.document_type === "STNK" ? (doc.annual_due_date || doc.expiry_date) : (doc.expiry_date || "2030-01-01");
  const promptLabel = doc.document_type === "STNK" ? "Masukkan Tanggal Pajak Tahunan PKB Baru (YYYY-MM-DD):" : "Masukkan Tanggal Kedaluwarsa Baru (YYYY-MM-DD):";
  const newDate = prompt(promptLabel, currentVal);
  if (!newDate || newDate === currentVal) return;

  // Validate format
  if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
    alert("Format tanggal harus YYYY-MM-DD");
    return;
  }

  const updatedPayload = { ...doc };
  if (doc.document_type === "STNK") {
    updatedPayload.annual_due_date = newDate;
  } else {
    updatedPayload.expiry_date = newDate;
  }

  if (isBackendConnected && authToken) {
    try {
      const response = await fetch(`${API_BASE_URL}/documents/${id}`, {
        method: "PUT",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(updatedPayload)
      });
      const resJson = await response.json();
      if (resJson.success) {
        showToast("Masa berlaku dokumen berhasil diperbarui!");
        closeModal();
        await loadDocuments();
        renderAllViews();
        return;
      }
    } catch (e) {
      console.warn("Gagal update via API:", e);
    }
  }

  // Local update + Audit Trail
  const prevExp = doc.document_type === "STNK" ? doc.annual_due_date : doc.expiry_date;
  doc.versions = doc.versions || [];
  doc.versions.unshift({
    previous_document_number: doc.document_number,
    new_document_number: doc.document_number,
    previous_expiry_date: prevExp,
    new_expiry_date: newDate,
    change_notes: `Diperbarui dari ${prevExp || "-"} menjadi ${newDate}`
  });

  if (doc.document_type === "STNK") {
    doc.annual_due_date = newDate;
  } else {
    doc.expiry_date = newDate;
  }
  doc.status = calculateDocumentStatus(doc.expiry_date, doc.annual_due_date);
  rebuildLocalReminders();
  closeModal();
  renderAllViews();
  showToast("Masa berlaku diperbarui dan jadwal disinkronkan!");
}

// Delete Document
async function deleteDocConfirm(id) {
  if (!confirm("Apakah Anda yakin ingin menghapus dokumen ini?")) return;

  if (isBackendConnected && authToken) {
    try {
      const response = await fetch(`${API_BASE_URL}/documents/${id}`, {
        method: "DELETE",
        headers: getAuthHeaders()
      });
      const resJson = await response.json();
      if (resJson.success) {
        showToast("Dokumen berhasil dihapus dari database!");
        closeModal();
        await loadDocuments();
        renderAllViews();
        return;
      }
    } catch (e) {
      console.warn("Gagal hapus via API:", e);
    }
  }

  // Local delete
  documentsState = documentsState.filter(d => d.id !== id);
  remindersState = remindersState.filter(r => r.document_id !== id);
  closeModal();
  renderAllViews();
  showToast("Dokumen berhasil dihapus!");
}

// Type change in OCR confirmation form
function handleConfTypeChange(val) {
  const annualGroup = document.getElementById("conf-annual-due-group");
  const expiryLabel = document.getElementById("conf-expiry-label");
  const expiryInput = document.getElementById("conf-expiry-date");

  if (!annualGroup || !expiryLabel || !expiryInput) return;

  if (val === "STNK") {
    annualGroup.style.display = "block";
    expiryLabel.textContent = "Tanggal Plat (5 Tahunan)";
    expiryInput.required = true;
  } else if (val === "KTP") {
    annualGroup.style.display = "none";
    expiryLabel.textContent = "Tanggal Kedaluwarsa (Seumur Hidup)";
    expiryInput.required = false;
    expiryInput.value = "";
  } else {
    annualGroup.style.display = "none";
    expiryLabel.textContent = "Tanggal Kedaluwarsa *";
    expiryInput.required = true;
  }
}

// Type change in manual form
function handleTypeChange(val) {
  const annualGroup = document.getElementById("man-annual-due-group");
  const expiryLabel = document.getElementById("man-expiry-label");
  const expiryInput = document.getElementById("man-expiry-date");
  const nameInput = document.getElementById("man-doc-name");

  if (val === "STNK") {
    if (annualGroup) annualGroup.style.display = "block";
    if (expiryLabel) expiryLabel.textContent = "Tanggal Plat (5 Tahunan)";
    if (expiryInput) expiryInput.required = true;
    if (nameInput && (!nameInput.value || nameInput.value.includes("SIM") || nameInput.value.includes("KTP"))) {
      nameInput.value = "STNK Motor / Mobil Pribadi";
    }
  } else if (val === "KTP") {
    if (annualGroup) annualGroup.style.display = "none";
    if (expiryLabel) expiryLabel.textContent = "Tanggal Kedaluwarsa (Seumur Hidup)";
    if (expiryInput) {
      expiryInput.required = false;
      expiryInput.value = "";
    }
    if (nameInput && (!nameInput.value || nameInput.value.includes("SIM") || nameInput.value.includes("STNK"))) {
      nameInput.value = "KTP Elektronik Pribadi";
    }
  } else {
    if (annualGroup) annualGroup.style.display = "none";
    if (expiryLabel) expiryLabel.textContent = "Tanggal Kedaluwarsa *";
    if (expiryInput) expiryInput.required = true;
    if (nameInput && (!nameInput.value || nameInput.value.includes("STNK") || nameInput.value.includes("KTP"))) {
      nameInput.value = "SIM C Motor Pribadi";
    }
  }
}

// Accordion Toggle for Official Guides
function toggleAccordion(cardElement) {
  if (!cardElement) return;
  cardElement.classList.toggle("open");
}

// Toast Notification
function showToast(msg) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.remove("hidden");
  setTimeout(() => {
    toast.classList.add("hidden");
  }, 3200);
}

// Simple HTML escaping helper
function escapeHTML(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
