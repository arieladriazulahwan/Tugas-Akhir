/**
 * PindaiMasa — Interactive Mobile Prototype Script
 * Sistem Pengelolaan Masa Berlaku SIM, STNK, dan SPPT PBB-P2
 *
 * Integrates with Backend REST API (http://localhost:4000/api)
 * with local mock fallback, Dual-Metric HIE simulation, and KTP lifetime rejection.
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
let currentExtractionMode = "HYBRID";

// Mock Data (selaras dengan seed.sql: SIM, STNK, SPPT PBB-P2)
const initialMockDocuments = [
  {
    id: 1,
    document_type: "PBB",
    document_number: "72.71.010.001.001-0123.0",
    document_name: "SPPT PBB Rumah Palu 2026",
    holder_name: "ARIEL ADRIAZUL AHWAN",
    issue_date: "2026-02-10",
    expiry_date: getOffsetDateString(21),
    annual_due_date: null,
    notes: "Letak Objek: JL. MOH. YAMIN NO. 15 PALU | Tahun Pajak: 2026 | Ketetapan: Rp 245.000",
    status: "EXPIRING"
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
    notes: "Diperpanjang di Satpas Palu. Berlaku untuk kendaraan roda dua.",
    status: "ACTIVE"
  },
  {
    id: 3,
    document_type: "STNK",
    document_number: "DN 4589 XY",
    document_name: "STNK Honda Vario 160",
    holder_name: "ARIEL ADRIAZUL AHWAN",
    issue_date: "2022-11-05",
    annual_due_date: getOffsetDateString(6), // H-6 pajak tahunan PKB
    expiry_date: "2027-11-05",
    notes: "Pajak tahunan (PKB) jatuh tempo 6 hari lagi. Plat 5 tahunan berlaku hingga 2027.",
    status: "EXPIRING"
  },
  {
    id: 4,
    document_type: "SIM",
    document_number: "3171-8812-000492",
    document_name: "SIM A Mobil",
    holder_name: "AHMAD FAUZI",
    issue_date: "2019-03-25",
    expiry_date: getOffsetDateString(-15),
    annual_due_date: null,
    notes: "SIM A sudah kedaluwarsa 15 hari lalu. Wajib ujian ulang pembuatan SIM baru.",
    status: "EXPIRED"
  }
];

function getOffsetDateString(dayOffset) {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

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

  if (!hasValidDate) return "ACTIVE";
  if (minDiff < 0) return "EXPIRED";
  if (minDiff <= 30) return "EXPIRING";
  return "ACTIVE";
}

function generateLocalReminders(doc) {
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

  if (doc.document_type === "STNK" && doc.annual_due_date) {
    [30, 14, 7, 6, 5, 4, 3, 2, 1, 0].forEach(days => {
      addRem(doc.annual_due_date, days, "ANNUAL_DUE");
    });
  }

  if (doc.expiry_date) {
    [30, 14, 7, 6, 5, 4, 3, 2, 1].forEach(days => addRem(doc.expiry_date, days, "BEFORE_EXPIRY"));
    addRem(doc.expiry_date, 0, "ON_EXPIRY");

    const expiry = new Date(`${doc.expiry_date.slice(0, 10)}T00:00:00`);
    if (today > expiry) {
      [-1, -2, -3, -7, -14].forEach(negDays => {
        addRem(doc.expiry_date, negDays, "AFTER_EXPIRY");
      });
    }
  }

  return reminders;
}

function rebuildLocalReminders() {
  remindersState = [];
  documentsState.forEach(doc => {
    remindersState.push(...generateLocalReminders(doc));
  });
  remindersState.sort((a, b) => a.reminder_date.localeCompare(b.reminder_date));
}

/* ========================================================
   Dual-Metric Levenshtein & Partial Alignment
   ======================================================== */
function levenshteinDistance(s1, s2) {
  const a = (s1 || "").toUpperCase().trim();
  const b = (s2 || "").toUpperCase().trim();

  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const matrix = [];
  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  return matrix[b.length][a.length];
}

function calculateStringSimilarity(s1, s2) {
  const a = (s1 || "").toUpperCase().trim();
  const b = (s2 || "").toUpperCase().trim();
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1.0;
  const globalSim = Math.max(0, 1.0 - levenshteinDistance(a, b) / maxLen);

  let partialSim = 0;
  if (a.length >= 4 && a.length <= b.length) {
    for (let i = 0; i <= b.length - a.length; i++) {
      const slice = b.slice(i, i + a.length);
      const sim = 1 - levenshteinDistance(a, slice) / a.length;
      if (sim > partialSim) partialSim = sim;
    }
  }
  return Math.max(globalSim, partialSim);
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
  if (authToken) headers["Authorization"] = `Bearer ${authToken}`;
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
    if (greetingEl) greetingEl.textContent = "Halo, Ariel Adriazul 👋";
    if (avatarEl) avatarEl.textContent = "AA";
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
  if (event.target.id === "auth-modal") closeAuthModal();
}

function switchAuthModalTab(tab) {
  currentAuthModalTab = tab;
}

function setupEventListeners() {
  const fileInput = document.getElementById("scan-file-input");
  if (fileInput) fileInput.addEventListener("change", handleFileInputChange);

  const dropzone = document.getElementById("dropzone");
  if (dropzone) {
    dropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropzone.classList.add("dragover");
    });
    dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
    dropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        processSelectedImage(e.dataTransfer.files[0]);
      }
    });
  }
}

function startLiveClock() {
  const clockEl = document.getElementById("status-clock");
  if (!clockEl) return;
  const update = () => {
    const now = new Date();
    clockEl.textContent = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  };
  update();
  setInterval(update, 10000);
}

function setHeroCurrentDate() {
  const heroDate = document.getElementById("hero-current-date");
  if (!heroDate) return;
  const options = { weekday: "long", year: "numeric", month: "long", day: "numeric" };
  heroDate.textContent = new Date().toLocaleDateString("id-ID", options);
}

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

  documentsState = initialMockDocuments.map(doc => ({
    ...doc,
    versions: doc.versions || [],
    status: calculateDocumentStatus(doc.expiry_date, doc.annual_due_date)
  }));
  rebuildLocalReminders();
  updateDocPillCounts();
}

async function loadBackendReminders() {
  if (!authToken) {
    rebuildLocalReminders();
    return;
  }
  try {
    const response = await fetch(`${API_BASE_URL}/reminders`, { headers: getAuthHeaders() });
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

function updateDocPillCounts() {
  const countAll = document.getElementById("count-all");
  const countSim = document.getElementById("count-sim");
  const countStnk = document.getElementById("count-stnk");
  const countPbb = document.getElementById("count-pbb");
  if (!countAll) return;

  countAll.textContent = documentsState.length;
  countSim.textContent = documentsState.filter(d => d.document_type === "SIM").length;
  countStnk.textContent = documentsState.filter(d => d.document_type === "STNK").length;
  countPbb.textContent = documentsState.filter(d => d.document_type === "PBB").length;
}

function renderAllViews() {
  renderDashboard();
  renderDocumentList();
  renderReminderList();
  updateDocPillCounts();
}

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

  const urgentDocs = documentsState
    .filter(d => d.status === "EXPIRING" || d.status === "EXPIRED")
    .sort((a, b) => (a.expiry_date || a.annual_due_date || "9999").localeCompare(b.expiry_date || b.annual_due_date || "9999"))
    .slice(0, 3);

  const urgentContainer = document.getElementById("dashboard-urgent-list");
  if (urgentContainer) {
    urgentContainer.innerHTML = urgentDocs.length === 0
      ? `<div class="empty-state-card">Semua dokumen dalam masa berlaku aman 👍</div>`
      : urgentDocs.map(doc => createDocCardHTML(doc)).join("");
  }

  const upcomingReminders = remindersState.filter(r => r.status === "PENDING").slice(0, 3);
  const reminderContainer = document.getElementById("dashboard-reminder-list");
  if (reminderContainer) {
    reminderContainer.innerHTML = upcomingReminders.length === 0
      ? `<div class="empty-state-card">Tidak ada jadwal pengingat pending.</div>`
      : upcomingReminders.map(rem => createReminderMiniHTML(rem)).join("");
  }
}

function renderDocumentList() {
  const container = document.getElementById("document-list-container");
  if (!container) return;
  const searchInput = document.getElementById("search-doc");
  const query = (searchInput?.value || "").toLowerCase().trim();

  const clearBtn = document.getElementById("search-clear-btn");
  if (clearBtn) {
    if (query.length > 0) clearBtn.classList.remove("hidden");
    else clearBtn.classList.add("hidden");
  }

  const filtered = documentsState.filter(doc => {
    if (currentDocFilter !== "ALL" && doc.document_type !== currentDocFilter) return false;
    if (query) {
      return (
        (doc.document_name || "").toLowerCase().includes(query) ||
        (doc.document_number || "").toLowerCase().includes(query) ||
        (doc.holder_name || "").toLowerCase().includes(query)
      );
    }
    return true;
  });

  filtered.sort((a, b) => (a.expiry_date || a.annual_due_date || "9999").localeCompare(b.expiry_date || b.annual_due_date || "9999"));

  const summaryEl = document.getElementById("doc-filter-summary");
  if (summaryEl) {
    summaryEl.textContent = `Menampilkan ${filtered.length} dari total ${documentsState.length} dokumen`;
  }

  container.innerHTML = filtered.length === 0
    ? `<div class="empty-state-card">Tidak ada dokumen yang sesuai kriteria pencarian.</div>`
    : filtered.map(doc => createDocCardHTML(doc)).join("");
}

function clearSearch() {
  const searchInput = document.getElementById("search-doc");
  if (searchInput) searchInput.value = "";
  renderDocumentList();
}

function getReminderTypeBadgeText(type) {
  switch (type) {
    case "ON_EXPIRY": return "Hari Kedaluwarsa (H-0)";
    case "BEFORE_EXPIRY": return "Pra-Kedaluwarsa";
    case "AFTER_EXPIRY": return "Pasca-Kedaluwarsa (H+)";
    case "ANNUAL_DUE": return "Pajak Tahunan (PKB)";
    default: return type;
  }
}

function createDocCardHTML(doc) {
  let typeIcon = "sim";
  let typeText = "SIM";
  let cardClass = "doc-type-sim";

  if (doc.document_type === "PBB") {
    typeIcon = "pbb";
    typeText = "PBB";
    cardClass = "doc-type-pbb";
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
  if (doc.document_type === "STNK") {
    expiryDisplay = `
      <span class="badge ${badgeClass}">${statusText}</span>
      <div class="stnk-dual-progress">
        <span class="stnk-cycle-line">PKB: <strong>${doc.annual_due_date || "-"}</strong></span>
        <span class="stnk-cycle-line" style="color: #64748b;">Plat: <strong>${doc.expiry_date || "-"}</strong></span>
      </div>
    `;
  } else if (doc.document_type === "PBB") {
    expiryDisplay = `
      <span class="badge ${badgeClass}">${statusText}</span>
      <span class="doc-expiry-label">Jatuh Tempo PBB:</span>
      <span class="doc-expiry-date">${doc.expiry_date || "-"}</span>
    `;
  } else {
    expiryDisplay = `
      <span class="badge ${badgeClass}">${statusText}</span>
      <span class="doc-expiry-label">Kedaluwarsa (5 Thn):</span>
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

function renderReminderList() {
  const container = document.getElementById("reminder-list-container");
  if (!container) return;

  const filtered = remindersState.filter(r => {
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
        <div>${statusBadge}</div>
      </div>
    `;
  }).join("");
}

function switchTab(tabName, subMode) {
  document.querySelectorAll(".view-section").forEach(sec => sec.classList.remove("active"));
  document.querySelectorAll(".nav-item").forEach(item => item.classList.remove("active"));

  document.getElementById(`view-${tabName}`)?.classList.add("active");
  document.querySelector(`.nav-item[data-tab="${tabName}"]`)?.classList.add("active");

  if (tabName === "add" && subMode) setAddMode(subMode);
  if (tabName === "documents") renderDocumentList();
  if (tabName === "reminders") renderReminderList();
  if (tabName === "dashboard") renderDashboard();
}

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

function setExtractionMode(mode) {
  currentExtractionMode = mode;
  const btnHybrid = document.getElementById("btn-mode-hybrid");
  const btnBaseline = document.getElementById("btn-mode-baseline");
  const descEl = document.getElementById("hie-mode-desc");

  if (mode === "HYBRID") {
    btnHybrid?.classList.add("active");
    btnBaseline?.classList.remove("active");
    if (descEl) {
      descEl.innerHTML = `Mode <strong>Dual-Metric Hybrid</strong> memadukan Levenshtein, Partial Alignment (&ge;0.75), pemilah 4 peran tanggal, dan Regex.`;
    }
    showToast("Mode Dual-Metric Hybrid diaktifkan!");
  } else {
    btnBaseline?.classList.add("active");
    btnHybrid?.classList.remove("active");
    if (descEl) {
      descEl.innerHTML = `Mode <strong>Baseline</strong> menggunakan Regex kaku (exact pattern). Label terpotong / derau OCR gagal dikenali.`;
    }
    showToast("Mode Baseline (Regex standar) diaktifkan!");
  }
}

function setDocTypeFilter(type) {
  currentDocFilter = type;
  document.querySelectorAll(".filter-pills .pill").forEach(p => {
    if (p.getAttribute("data-type") === type) p.classList.add("active");
    else p.classList.remove("active");
  });
  renderDocumentList();
}

function setReminderFilter(status) {
  currentReminderFilter = status;
  document.querySelectorAll(".filter-pills button[data-rfilter]").forEach(b => {
    if (b.getAttribute("data-rfilter") === status) b.classList.add("active");
    else b.classList.remove("active");
  });
  renderReminderList();
}

function handleSearch() {
  renderDocumentList();
}

function handleFileInputChange(e) {
  if (e.target.files && e.target.files[0]) processSelectedImage(e.target.files[0]);
}

function showPoliteKtpRejection(msg) {
  const banner = document.getElementById("ktp-rejection-banner");
  if (banner) {
    banner.innerHTML = `<strong>ℹ️ Dokumen Di Luar Cakupan Pengingat:</strong> ${escapeHTML(msg)}`;
    banner.classList.remove("hidden");
  }
  document.getElementById("ocr-result-card")?.classList.add("hidden");
  document.getElementById("selected-file-info")?.classList.add("hidden");
  const scanInput = document.getElementById("scan-file-input");
  if (scanInput) scanInput.value = "";
  showToast("KTP-el (Seumur Hidup) ditolak ramah & foto sementara dihapus.");
}

async function processSelectedImage(file) {
  const fileNameDisplay = document.getElementById("selected-file-info");
  const loading = document.getElementById("ocr-loading");
  const resultCard = document.getElementById("ocr-result-card");
  document.getElementById("ktp-rejection-banner")?.classList.add("hidden");

  if (fileNameDisplay) {
    fileNameDisplay.textContent = `File terpilih: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
    fileNameDisplay.classList.remove("hidden");
  }
  loading?.classList.remove("hidden");
  resultCard?.classList.add("hidden");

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
      if (resJson.out_of_scope || resJson.data?.out_of_scope) {
        loading?.classList.add("hidden");
        showPoliteKtpRejection(resJson.message || "Dokumen KTP-el berlaku seumur hidup dan berada di luar cakupan pengingat.");
        return;
      }

      if (resJson.success && resJson.data) {
        loading?.classList.add("hidden");
        const extracted = resJson.data.extractedData || extractSimInformationClient(resJson.data.extractedText);
        const cls = resJson.data.classification;
        const drCls = resJson.data.date_role_classification;
        lastOcrSubmissionMeta = {
          raw_text: resJson.data.extractedText || "",
          extracted_data: extracted || {},
          extraction_method: `OCR+${currentExtractionMode}_IE`,
          date_role_confidence: drCls?.overall_confidence ?? cls?.confidence_score ?? null
        };
        showOcrResultForm(extracted, {
          mode: currentExtractionMode,
          confidence: drCls?.overall_confidence ?? cls?.confidence_score ?? 0.95,
          insight: cls?.needs_manual_selection || drCls?.needs_manual_selection
            ? "Keyakinan klasifikasi / peran tanggal < 70%. Harap verifikasi tipe & tanggal secara manual."
            : `Terklasifikasi sebagai ${cls?.predicted_type || extracted.documentType} via Sharp (border 30px) + Multi-PSM Tesseract.`
        });
        showToast("Gambar berhasil dipindai oleh Tesseract OCR!");
        return;
      }
    } catch (err) {
      console.warn("Koneksi OCR backend gagal, menggunakan simulasi ekstraksi client", err);
    }
  }

  setTimeout(() => {
    loading?.classList.add("hidden");
    const mockHie = {
      documentType: "SIM",
      licenseClass: "C",
      licenseNumber: "3242-7707-000031",
      fullName: "SANDRA ZULVIKAR SYAM",
      placeOfBirth: "PALU",
      dateOfBirth: "1977-07-01",
      gender: "Laki-laki",
      address: "JL. SAM RATULANGI NO. 42 PALU",
      occupation: "PEGAWAI NEGERI",
      expiryDate: "2028-06-16",
      warnings: ["Peran tanggal FIVE_YEAR_EXPIRY dipisahkan dari tanggal lahir."]
    };
    showOcrResultForm(mockHie, {
      mode: currentExtractionMode,
      confidence: 0.978,
      insight: "Simulasi Client-Side Dual-Metric HIE"
    });
    showToast("Ekstraksi OCR & HIE Selesai!");
  }, 850);
}

/* ========================================================
   Quick Testing Sample Loaders (SIM, STNK, SPPT PBB, KTP Rejection)
   ======================================================== */
function loadSampleKtpReject() {
  const loading = document.getElementById("ocr-loading");
  loading?.classList.remove("hidden");
  setTimeout(() => {
    loading?.classList.add("hidden");
    showPoliteKtpRejection(
      "Dokumen KTP-el berlaku seumur hidup dan berada di luar cakupan pengingat masa berlaku rutin PindaiMasa (hanya mendukung SIM, STNK, dan SPPT PBB). Foto sementara telah dihapus otomatis."
    );
  }, 450);
}

function loadSampleSimNormal() {
  runSampleExtraction({
    title: "SIM C Bersih",
    documentType: "SIM",
    licenseClass: "C",
    licenseNumber: "3242-7707-000031",
    fullName: "SANDRA ZULVIKAR SYAM",
    placeOfBirth: "PALU",
    dateOfBirth: "1977-07-01",
    gender: "Laki-laki",
    address: "JL. SAM RATULANGI NO. 42 PALU",
    occupation: "PEGAWAI NEGERI",
    issueDate: "2023-06-16",
    expiryDate: "2028-06-16",
    warnings: [],
    insight: "✨ Pemilah peran tanggal memisahkan 01-07-1977 (Non-Kedaluwarsa) dari 16-06-2028 (Lima Tahunan)."
  });
}

function loadSampleSimNoisy() {
  if (currentExtractionMode === "BASELINE") {
    runSampleExtraction({
      title: "SIM Berderau (Gagal di Mode Baseline)",
      documentType: "SIM",
      licenseClass: "C",
      licenseNumber: "3242-7707-000031",
      fullName: "SANDRA ZULVIKAR SYAM",
      placeOfBirth: "PALU",
      dateOfBirth: "1977-07-01",
      address: "JL. SAM RATULANGI NO. 42",
      issueDate: "2023-06-16",
      expiryDate: "",
      warnings: ["⚠️ Mode Baseline Gagal: Label terpotong 'RLAKU HING6A' gagal dicocokkan Regex kaku."],
      isFailureDemo: true,
      insight: "⚠️ Kegagalan Baseline: Label terpotong & typo 'RLAKU HING6A' terlewat."
    });
  } else {
    const simDual = calculateStringSimilarity("RLAKU HING6A", "BERLAKU HINGGA").toFixed(2);
    runSampleExtraction({
      title: "SIM Berderau (Pulih via Dual-Metric Hybrid)",
      documentType: "SIM",
      licenseClass: "C",
      licenseNumber: "3242-7707-000031",
      fullName: "SANDRA ZULVIKAR SYAM",
      placeOfBirth: "PALU",
      dateOfBirth: "1977-07-01",
      address: "JL. SAM RATULANGI NO. 42 PALU",
      issueDate: "2023-06-16",
      expiryDate: "2028-06-16",
      warnings: [`✨ Dual-Metric Partial Alignment: 'RLAKU HING6A' → 'BERLAKU HINGGA' (Sim: ${simDual} ≥ 0.75).`],
      insight: `✨ Sukses Dual-Metric Hybrid: Potongan label terpotong berhasil diselamatkan (Sim: ${simDual})!`
    });
  }
}

function loadSampleStnkNormal() {
  runSampleExtraction({
    title: "STNK Bersih (Siklus Ganda)",
    documentType: "STNK",
    plateNumber: "DN 4589 XY",
    ownerName: "ARIEL ADRIAZUL AHWAN",
    brandType: "HONDA / VARIO 160",
    frameNumber: "MH1KF1212PK123456",
    engineNumber: "KF12E1234567",
    issueDate: "2022-11-05",
    annualDueDate: getOffsetDateString(6),
    expiryDate: "2027-11-05",
    warnings: ["Terdeteksi siklus ganda: PKB Tahunan & Plat TNKB 5 Tahunan."],
    insight: "✨ Pemilah peran memisahkan STNK_PKB_ANNUAL dan FIVE_YEAR_EXPIRY secara akurat."
  });
}

function loadSampleStnkNoisy() {
  if (currentExtractionMode === "BASELINE") {
    runSampleExtraction({
      title: "STNK Berderau (Gagal di Mode Baseline)",
      documentType: "STNK",
      plateNumber: "DN 4589 XY",
      ownerName: "ARIEL ADRIAZUL AHWAN",
      brandType: "HONDA / VARIO 160",
      issueDate: "2022-11-05",
      annualDueDate: "",
      expiryDate: "",
      warnings: ["⚠️ Mode Baseline Gagal: Label 'TUH TEMP0 PAJAK' & 'M4SA 8ERL4KU' terlewat oleh Regex."],
      isFailureDemo: true,
      insight: "⚠️ Kegagalan Baseline: Label terpotong & angka menggantikan huruf tidak dikenali."
    });
  } else {
    const simDual = calculateStringSimilarity("TUH TEMP0 PAJAK", "JATUH TEMPO PAJAK").toFixed(2);
    runSampleExtraction({
      title: "STNK Berderau (Pulih via Dual-Metric Hybrid)",
      documentType: "STNK",
      plateNumber: "DN 4589 XY",
      ownerName: "ARIEL ADRIAZUL AHWAN",
      brandType: "HONDA / VARIO 160",
      frameNumber: "MH1KF1212PK123456",
      engineNumber: "KF12E1234567",
      issueDate: "2022-11-05",
      annualDueDate: getOffsetDateString(6),
      expiryDate: "2027-11-05",
      warnings: [`✨ Dual-Metric Recovery: 'TUH TEMP0 PAJAK' → 'JATUH TEMPO PAJAK' (Sim: ${simDual} ≥ 0.75).`],
      insight: `✨ Sukses Dual-Metric Hybrid: Siklus ganda PKB & Plat 5Y pulih 100%!`
    });
  }
}

function loadSamplePbbNormal() {
  const pbbDue = getOffsetDateString(21);
  runSampleExtraction({
    title: "SPPT PBB-P2 Bersih",
    documentType: "PBB",
    nop: "72.71.010.001.001-0123.0",
    taxYear: "2026",
    taxpayerName: "BUDI SANTOSO",
    objectAddress: "JL. MOH. YAMIN NO. 15 PALU",
    taxAmount: "Rp 245.000",
    issueDate: "2026-02-10",
    expiryDate: pbbDue,
    warnings: ["Tanggal penetapan 2026-02-10 diklasifikasikan NON_EXPIRY_DATE agar tidak tertukar jatuh tempo."],
    insight: "✨ NOP 18 digit & jatuh tempo tahunan PBB terekstraksi sempurna."
  });
}

function loadSamplePbbNoisy() {
  const pbbDue = getOffsetDateString(21);
  if (currentExtractionMode === "BASELINE") {
    runSampleExtraction({
      title: "SPPT PBB Berderau (Gagal di Mode Baseline)",
      documentType: "PBB",
      nop: "",
      taxYear: "",
      taxpayerName: "",
      issueDate: "",
      expiryDate: "",
      warnings: ["⚠️ Mode Baseline Gagal: NOP '72.71.O1O...' & potongan label 'TUH TEMP0' gagal diekstraksi."],
      isFailureDemo: true,
      insight: "⚠️ Kegagalan Baseline: Substitusi O->0 pada NOP 18 digit & label terpotong gagal."
    });
  } else {
    const simDual = calculateStringSimilarity("TUH TEMP0", "TANGGAL JATUH TEMPO").toFixed(2);
    runSampleExtraction({
      title: "SPPT PBB Berderau (Pulih via Dual-Metric Hybrid)",
      documentType: "PBB",
      nop: "72.71.010.001.001-0123.0",
      taxYear: "2026",
      taxpayerName: "BUDI SANTOSO",
      objectAddress: "JL. MOH. YAMIN NO. 15 PALU",
      taxAmount: "Rp 245.000",
      issueDate: "2026-02-10",
      expiryDate: pbbDue,
      warnings: [`✨ Dual-Metric + Digit Norm: NOP 18 digit dipulihkan & 'TUH TEMP0' cocok 'JATUH TEMPO' (Sim: ${simDual}).`],
      insight: `✨ Sukses Dual-Metric Hybrid: SPPT PBB berderau terekstraksi 100%!`
    });
  }
}

function runSampleExtraction(sample) {
  document.getElementById("ktp-rejection-banner")?.classList.add("hidden");
  const loading = document.getElementById("ocr-loading");
  const resultCard = document.getElementById("ocr-result-card");
  loading?.classList.remove("hidden");
  resultCard?.classList.add("hidden");

  setTimeout(() => {
    loading?.classList.add("hidden");
    showOcrResultForm(sample, {
      mode: currentExtractionMode,
      confidence: sample.isFailureDemo ? 0.42 : 0.96,
      insight: sample.insight,
      isFailure: !!sample.isFailureDemo
    });
    showToast(sample.isFailureDemo ? "Demonstrasi Kegagalan Baseline ditampilkan!" : "Contoh sampel berhasil diekstraksi!");
  }, 600);
}

function extractSimInformationClient(rawText) {
  const lines = rawText.replace(/\r/g, "\n").split("\n").map(l => l.trim()).filter(Boolean);
  let licenseClass = null;
  const classMatch = rawText.match(/(?:SURAT\s+IZIN\s+MENGEMUDI|DRIVING\s+LICENSE)\s*(?:GOL(?:ONGAN)?.?\s*)?([A-D](?:\s*I{1,2})?)/i);
  if (classMatch) licenseClass = classMatch[1].toUpperCase();
  const numMatch = rawText.match(/\b\d{4}-\d{4}-\d{6}\b/);
  const nameLine = lines.find(l => /^\s*1\s*[.)]\s*/.test(l));
  const fullName = nameLine ? nameLine.replace(/^\s*1\s*[.)]\s*/, "").trim() : null;
  return {
    documentType: "SIM",
    licenseClass,
    licenseNumber: numMatch ? numMatch[0] : null,
    fullName,
    expiryDate: null,
    warnings: []
  };
}

function showOcrResultForm(data, meta = {}) {
  const resultCard = document.getElementById("ocr-result-card");
  if (!resultCard) return;
  resultCard.classList.remove("hidden");

  const modeBadge = document.getElementById("review-mode-badge");
  const confPill = document.getElementById("review-confidence-pill");
  const banner = document.getElementById("hie-academic-banner");

  if (modeBadge) {
    modeBadge.textContent = meta.isFailure
      ? "Mode Baseline (Regex Gagal)"
      : currentExtractionMode === "HYBRID"
      ? "Ekstraksi Dual-Metric Hybrid"
      : "Ekstraksi Baseline (Regex)";
    modeBadge.className = meta.isFailure ? "badge badge-expired" : "badge badge-active";
  }

  if (confPill) {
    const pct = meta.confidence ? (meta.confidence * 100).toFixed(1) : "96.0";
    confPill.textContent = `Peran Tgl Conf: ${pct}%`;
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

  if (docType === "PBB") {
    document.getElementById("conf-doc-name").value = `SPPT PBB ${data.taxYear ? `Tahun ${data.taxYear} ` : ""}${data.taxpayerName || ""}`.trim();
    document.getElementById("conf-doc-number").value = data.nop || "";
    document.getElementById("conf-holder-name").value = data.taxpayerName || "";
    document.getElementById("conf-issue-date").value = data.issueDate || "";
    document.getElementById("conf-expiry-date").value = data.expiryDate || "";
  } else if (docType === "STNK") {
    const plateNum = data.plateNumber || data.registrationNumber || "";
    document.getElementById("conf-doc-name").value = "STNK " + (plateNum || data.brandType || "Kendaraan");
    document.getElementById("conf-doc-number").value = plateNum;
    document.getElementById("conf-holder-name").value = data.ownerName || data.fullName || "";
    document.getElementById("conf-issue-date").value = data.issueDate || "";
    const annualField = document.getElementById("conf-annual-due-date");
    if (annualField) annualField.value = data.annualDueDate || "";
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
  if (data.objectAddress) notesArr.push(`Letak Objek: ${data.objectAddress}`);
  if (data.taxYear) notesArr.push(`Tahun Pajak: ${data.taxYear}`);
  if (data.taxAmount) notesArr.push(`Ketetapan: ${data.taxAmount}`);
  if (data.frameNumber) notesArr.push(`No. Rangka: ${data.frameNumber}`);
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
  document.getElementById("ktp-rejection-banner")?.classList.add("hidden");
}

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
    expiry_date: expiryVal,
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
          date_role_confidence: lastOcrSubmissionMeta.date_role_confidence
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
    expiry_date: expiryVal,
    notes: document.getElementById("man-notes").value.trim() || null
  };

  await saveDocument(docData);
  document.getElementById("manual-doc-form").reset();
  switchTab("documents");
}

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

async function openDocDetail(id) {
  let doc = documentsState.find(d => d.id === id);
  if (!doc) return;

  if (isBackendConnected && authToken) {
    try {
      const resp = await fetch(`${API_BASE_URL}/documents/${id}`, { headers: getAuthHeaders() });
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
  if (doc.document_type === "STNK") {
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
  } else if (doc.document_type === "PBB") {
    expiryRowHtml = `
      <div class="detail-row">
        <span class="detail-label">Jatuh Tempo SPPT PBB (1 Thn)</span>
        <span class="detail-val" style="font-weight: 700; color: #0f766e;">${doc.expiry_date || "-"}</span>
      </div>
    `;
  } else {
    expiryRowHtml = `
      <div class="detail-row">
        <span class="detail-label">Tanggal Kedaluwarsa (5 Thn)</span>
        <span class="detail-val">${doc.expiry_date || "-"}</span>
      </div>
    `;
  }

  if (modalBody) {
    modalBody.innerHTML = `
      <div class="detail-row">
        <span class="detail-label">Jenis Dokumen</span>
        <span class="detail-val">${doc.document_type === "PBB" ? "SPPT PBB-P2" : doc.document_type}</span>
      </div>
      <div class="detail-row">
        <span class="detail-label">Nomor Dokumen</span>
        <span class="detail-val font-mono">${escapeHTML(doc.document_number || "-")}</span>
      </div>
      <div class="detail-row">
        <span class="detail-label">${doc.document_type === "PBB" ? "Nama Wajib Pajak" : "Nama Pemegang"}</span>
        <span class="detail-val">${escapeHTML(doc.holder_name || "-")}</span>
      </div>
      <div class="detail-row">
        <span class="detail-label">${doc.document_type === "PBB" ? "Tanggal Penetapan" : "Tanggal Terbit"}</span>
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

      <div class="version-history-box">
        <div class="version-history-title">Jadwal Event Reminder Terkait (${relatedReminders.length}):</div>
        ${relatedReminders.length === 0 ? '<div style="font-size: 0.74rem; color: #94a3b8;">Belum ada jadwal pengingat.</div>' : ''}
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
  if (event.target.id === "doc-modal") closeModal();
}

async function editExpiryDatePrompt(id) {
  const doc = documentsState.find(d => d.id === id);
  if (!doc) return;

  const currentVal = doc.document_type === "STNK" ? (doc.annual_due_date || doc.expiry_date) : doc.expiry_date;
  const promptLabel = doc.document_type === "STNK"
    ? "Masukkan Tanggal Pajak Tahunan PKB Baru (YYYY-MM-DD):"
    : "Masukkan Tanggal Jatuh Tempo / Kedaluwarsa Baru (YYYY-MM-DD):";
  const newDate = prompt(promptLabel, currentVal);
  if (!newDate || newDate === currentVal) return;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
    alert("Format tanggal harus YYYY-MM-DD");
    return;
  }

  const updatedPayload = { ...doc };
  if (doc.document_type === "STNK") updatedPayload.annual_due_date = newDate;
  else updatedPayload.expiry_date = newDate;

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

  const prevExp = doc.document_type === "STNK" ? doc.annual_due_date : doc.expiry_date;
  doc.versions = doc.versions || [];
  doc.versions.unshift({
    previous_document_number: doc.document_number,
    new_document_number: doc.document_number,
    previous_expiry_date: prevExp,
    new_expiry_date: newDate,
    change_notes: `Diperbarui dari ${prevExp || "-"} menjadi ${newDate}`
  });

  if (doc.document_type === "STNK") doc.annual_due_date = newDate;
  else doc.expiry_date = newDate;

  doc.status = calculateDocumentStatus(doc.expiry_date, doc.annual_due_date);
  rebuildLocalReminders();
  closeModal();
  renderAllViews();
  showToast("Masa berlaku diperbarui dan jadwal disinkronkan!");
}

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

  documentsState = documentsState.filter(d => d.id !== id);
  remindersState = remindersState.filter(r => r.document_id !== id);
  closeModal();
  renderAllViews();
  showToast("Dokumen berhasil dihapus!");
}

function handleConfTypeChange(val) {
  const annualGroup = document.getElementById("conf-annual-due-group");
  const expiryLabel = document.getElementById("conf-expiry-label");
  const expiryInput = document.getElementById("conf-expiry-date");

  if (!annualGroup || !expiryLabel || !expiryInput) return;

  if (val === "STNK") {
    annualGroup.style.display = "block";
    expiryLabel.textContent = "Tanggal Plat (5 Tahunan) *";
    expiryInput.required = true;
  } else if (val === "PBB") {
    annualGroup.style.display = "none";
    expiryLabel.textContent = "Tanggal Jatuh Tempo SPPT PBB *";
    expiryInput.required = true;
  } else {
    annualGroup.style.display = "none";
    expiryLabel.textContent = "Tanggal Kedaluwarsa SIM *";
    expiryInput.required = true;
  }
}

function handleTypeChange(val) {
  const annualGroup = document.getElementById("man-annual-due-group");
  const expiryLabel = document.getElementById("man-expiry-label");
  const expiryInput = document.getElementById("man-expiry-date");
  const nameInput = document.getElementById("man-doc-name");

  if (val === "STNK") {
    if (annualGroup) annualGroup.style.display = "block";
    if (expiryLabel) expiryLabel.textContent = "Tanggal Plat (5 Tahunan) *";
    if (expiryInput) expiryInput.required = true;
    if (nameInput && (!nameInput.value || nameInput.value.includes("SIM") || nameInput.value.includes("PBB"))) {
      nameInput.value = "STNK Motor / Mobil Pribadi";
    }
  } else if (val === "PBB") {
    if (annualGroup) annualGroup.style.display = "none";
    if (expiryLabel) expiryLabel.textContent = "Tanggal Jatuh Tempo PBB *";
    if (expiryInput) expiryInput.required = true;
    if (nameInput && (!nameInput.value || nameInput.value.includes("SIM") || nameInput.value.includes("STNK"))) {
      nameInput.value = "SPPT PBB Rumah Pribadi";
    }
  } else {
    if (annualGroup) annualGroup.style.display = "none";
    if (expiryLabel) expiryLabel.textContent = "Tanggal Kedaluwarsa SIM *";
    if (expiryInput) expiryInput.required = true;
    if (nameInput && (!nameInput.value || nameInput.value.includes("STNK") || nameInput.value.includes("PBB"))) {
      nameInput.value = "SIM C Motor Pribadi";
    }
  }
}

function toggleAccordion(cardElement) {
  if (!cardElement) return;
  cardElement.classList.toggle("open");
}

function showToast(msg) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.remove("hidden");
  setTimeout(() => toast.classList.add("hidden"), 3200);
}

function escapeHTML(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
