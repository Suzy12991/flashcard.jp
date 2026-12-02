// =============================================
// ⚙️ GANTI DENGAN KREDENSIAL SUPABASE-MU
// =============================================
const SUPABASE_URL = "https://mbymnjcsrdzcisiyibck.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_-9p5LSVnfHxt1QWaAx8Brg_2kbsxviJ";

const { createClient } = supabase;
const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ===== STATE =====
let allVocab = [];
let selectedIds = new Set();
let testQueue = [];
let testIndex = 0;
let currentUser = null;

// ===== DOM ELEMENTS =====
const views = {
  auth: document.getElementById("auth-view"),
  main: document.getElementById("main-view"),
  list: document.getElementById("list-view"),
  test: document.getElementById("test-view"),
};

const searchInput = document.getElementById("search-input");
const searchResultsContainer = document.getElementById("search-results-container");
const searchResultsEl = document.getElementById("search-results");
const selectedListEl = document.getElementById("selected-list");
const selectionCountEl = document.getElementById("selection-count");

function showView(name) {
  Object.values(views).forEach((v) => v.classList.add("hidden"));
  if (views[name]) views[name].classList.remove("hidden");
}

// ================= AUTHENTICATION =================
db.auth.onAuthStateChange((event, session) => {
  if (session) {
    currentUser = session.user;
    showView("main");
    loadVocab(); // Load semua kosakata
    loadUserSelections(); // Load pilihan user dari DB
  } else {
    currentUser = null;
    allVocab = [];
    selectedIds.clear();
    showView("auth");
  }
});

// Login
document.getElementById("btn-login").addEventListener("click", async () => {
  const email = document.getElementById("auth-email").value;
  const password = document.getElementById("auth-password").value;
  const msg = document.getElementById("auth-message");

  msg.textContent = "Loading...";
  const { error } = await db.auth.signInWithPassword({ email, password });

  if (error) msg.textContent = "Error: " + error.message;
  else msg.textContent = "";
});

// Register
document.getElementById("btn-register").addEventListener("click", async () => {
  const email = document.getElementById("auth-email").value;
  const password = document.getElementById("auth-password").value;
  const msg = document.getElementById("auth-message");

  msg.textContent = "Mendaftarkan...";
  const { error } = await db.auth.signUp({ email, password });

  if (error) msg.textContent = "Error: " + error.message;
  else msg.textContent = "Cek email kamu untuk verifikasi (jika diaktifkan). Atau langsung login.";
});

// Logout
document.getElementById("btn-logout").addEventListener("click", async () => {
  await db.auth.signOut();
});

// ================= LOAD DATA =================
async function loadVocab() {
  const { data, error } = await db.from("vocabulary").select("*").order("id", { ascending: true });
  if (!error) allVocab = data || [];
}

async function loadUserSelections() {
  if (!currentUser) return;

  // Ambil daftar vocabulary_id yang dipilih oleh user ini
  const { data, error } = await db.from("user_vocabulary").select("vocabulary_id").eq("user_id", currentUser.id);

  if (!error && data) {
    selectedIds = new Set(data.map((item) => item.vocabulary_id));
    renderSelectedList();
  }
}

// ================= NAVIGASI =================
document.getElementById("btn-list").addEventListener("click", () => {
  searchInput.value = "";
  searchResultsContainer.classList.add("hidden");
  renderSelectedList();
  showView("list");
});

document.getElementById("btn-test").addEventListener("click", () => {
  if (selectedIds.size === 0) {
    alert("Pilih minimal 1 kotoba dulu di List Kotoba ya!");
    return;
  }
  startTest();
});

document.querySelectorAll("[data-back]").forEach((btn) => {
  btn.addEventListener("click", () => showView("main"));
});

// ================= RENDER LIST & SEARCH =================
function renderSelectedList() {
  selectedListEl.innerHTML = "";
  const selectedVocab = allVocab.filter((v) => selectedIds.has(v.id));

  if (selectedVocab.length === 0) {
    selectedListEl.innerHTML = '<p class="empty-msg">Belum ada kosakata dipilih.<br>Gunakan kolom pencarian di atas.</p>';
    selectionCountEl.textContent = "0 Dipilih";
    return;
  }

  selectedVocab.forEach((v) => {
    const div = document.createElement("div");
    div.className = "vocab-item selected";
    div.innerHTML = `
      <div class="vocab-info">
        <span class="v-word">${v.word || v.reading}</span>
        <span class="v-reading">${v.word ? v.reading : ""}</span>
      </div>
      <span class="vocab-meaning">${v.meaning || "-"}</span>
    `;

    div.addEventListener("click", async () => {
      // Hapus dari DB
      await db.from("user_vocabulary").delete().match({ user_id: currentUser.id, vocabulary_id: v.id });
      selectedIds.delete(v.id);
      renderSelectedList();
      if (searchInput.value.trim().length > 0) handleSearch(searchInput.value);
    });
    selectedListEl.appendChild(div);
  });
  selectionCountEl.textContent = `${selectedIds.size} Dipilih`;
}

searchInput.addEventListener("input", (e) => handleSearch(e.target.value));

function handleSearch(query) {
  const cleanQuery = query.toLowerCase().trim();
  searchResultsEl.innerHTML = "";

  if (cleanQuery.length === 0) {
    searchResultsContainer.classList.add("hidden");
    return;
  }

  searchResultsContainer.classList.remove("hidden");
  const filtered = allVocab.filter((v) => (v.word && v.word.toLowerCase().includes(cleanQuery)) || (v.reading && v.reading.toLowerCase().includes(cleanQuery)) || (v.meaning && v.meaning.toLowerCase().includes(cleanQuery)));

  if (filtered.length === 0) {
    searchResultsEl.innerHTML = '<p class="empty-msg">Kosakata tidak ditemukan.</p>';
    return;
  }

  filtered.forEach((v) => {
    const isSelected = selectedIds.has(v.id);
    const div = document.createElement("div");
    div.className = "vocab-item" + (isSelected ? " selected" : "");
    div.innerHTML = `
      <div class="vocab-info">
        <span class="v-word">${v.word || v.reading}</span>
        <span class="v-reading">${v.word ? v.reading : ""}</span>
      </div>
      <span class="vocab-meaning">${v.meaning || "-"}</span>
    `;

    div.addEventListener("click", async () => {
      if (selectedIds.has(v.id)) {
        // Jika sudah dipilih, hapus dari DB dan lokal
        await db.from("user_vocabulary").delete().match({ user_id: currentUser.id, vocabulary_id: v.id });
        selectedIds.delete(v.id);
      } else {
        // Jika belum, simpan ke DB dan lokal
        await db.from("user_vocabulary").insert({ user_id: currentUser.id, vocabulary_id: v.id });
        selectedIds.add(v.id);
      }
      renderSelectedList();
      handleSearch(query);
    });

    searchResultsEl.appendChild(div);
  });
}

// ================= TEST / FLASHCARD LOGIC =================
document.getElementById("btn-start-test").addEventListener("click", () => {
  if (selectedIds.size === 0) return alert("Pilih minimal 1 kotoba dulu.");
  startTest();
});

function startTest() {
  const selected = allVocab.filter((v) => selectedIds.has(v.id));
  if (selected.length === 0) {
    alert("Tidak ada kosakata terpilih.");
    return;
  }

  testQueue = shuffle(selected.slice());
  testIndex = 0;
  showView("test");
  renderCard();
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function renderCard() {
  const card = testQueue[testIndex];
  if (!card) return;

  const hasKanji = card.word && card.word.trim() !== "";
  document.getElementById("card-word").textContent = hasKanji ? card.word : card.reading;

  const readingEl = document.getElementById("card-reading");
  readingEl.textContent = hasKanji ? card.reading : "";
  readingEl.classList.add("hidden"); // Sembunyikan hiragana

  const meaningEl = document.getElementById("card-meaning");
  meaningEl.textContent = card.meaning || "";
  meaningEl.classList.add("hidden");

  document.getElementById("test-progress").textContent = `${testIndex + 1} / ${testQueue.length}`;
}

document.getElementById("btn-reveal").addEventListener("click", () => {
  const readingEl = document.getElementById("card-reading");
  const meaningEl = document.getElementById("card-meaning");

  meaningEl.classList.toggle("hidden");
  if (readingEl.textContent.trim() !== "") readingEl.classList.toggle("hidden");
});

document.getElementById("btn-next").addEventListener("click", () => {
  if (testIndex < testQueue.length - 1) {
    testIndex++;
    renderCard();
  } else {
    if (confirm("Sudah kotoba terakhir. Ulangi dengan urutan acak baru?")) {
      testQueue = shuffle(testQueue.slice());
      testIndex = 0;
      renderCard();
    } else {
      showView("main");
    }
  }
});

document.getElementById("btn-prev").addEventListener("click", () => {
  if (testIndex > 0) {
    testIndex--;
    renderCard();
  }
});

document.getElementById("flashcard").addEventListener("click", () => {
  document.getElementById("btn-reveal").click();
});
