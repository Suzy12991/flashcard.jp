// =============================================
// ⚙️ GANTI DENGAN KREDENSIAL SUPABASE-MU
// =============================================
const SUPABASE_URL = "https://mbymnjcsrdzcisiyibck.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_-9p5LSVnfHxt1QWaAx8Brg_2kbsxviJ";

const { createClient } = supabase;
const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ===== STATE =====
let selectedIds = new Set(); // Menyimpan ID kosakata yang dipilih
let selectedVocabData = []; // Menyimpan detail kosakata yang dipilih
let testQueue = [];
let testIndex = 0;
let currentUser = null;
let searchTimeout = null; // Untuk mencegah spam request ke database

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
  Object.values(views).forEach((v) => {
    if (v) v.classList.add("hidden");
  });
  if (views[name]) views[name].classList.remove("hidden");
}

// ================= AUTHENTICATION =================
db.auth.onAuthStateChange(async (event, session) => {
  if (session) {
    currentUser = session.user;
    console.log("🔐 User Login:", currentUser.email);
    showView("main");
    await loadUserSelections();
  } else {
    console.log("🚪 User Logout");
    currentUser = null;
    selectedIds.clear();
    selectedVocabData = [];
    showView("auth");
  }
});

document.getElementById("btn-login").addEventListener("click", async () => {
  const email = document.getElementById("auth-email").value;
  const password = document.getElementById("auth-password").value;
  const msg = document.getElementById("auth-message");
  msg.textContent = "Loading...";
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) msg.textContent = "Error: " + error.message;
  else {
    msg.textContent = "";
    document.getElementById("auth-email").value = "";
    document.getElementById("auth-password").value = "";
  }
});

document.getElementById("btn-register").addEventListener("click", async () => {
  const email = document.getElementById("auth-email").value;
  const password = document.getElementById("auth-password").value;
  const msg = document.getElementById("auth-message");
  msg.textContent = "Mendaftarkan...";
  const { error } = await db.auth.signUp({ email, password });
  if (error) msg.textContent = "Error: " + error.message;
  else msg.textContent = "Cek email kamu untuk verifikasi. Atau langsung login.";
});

document.getElementById("btn-logout").addEventListener("click", async () => {
  await db.auth.signOut();
});

// ================= LOAD USER SELECTIONS =================
async function loadUserSelections() {
  if (!currentUser) return;

  console.log("⏳ Mengambil pilihan kosakata user...");
  // Mengambil relasi user_vocabulary dan data vocabulary-nya sekaligus (JOIN)
  const { data, error } = await db
    .from("user_vocabulary")
    .select(
      `
      vocabulary_id,
      vocabulary (id, word, reading, meaning)
    `
    )
    .eq("user_id", currentUser.id);

  if (error) {
    console.error("❌ GAGAL LOAD PILIHAN:", error);
  } else if (data) {
    selectedVocabData = data.map((item) => item.vocabulary).filter((v) => v !== null);
    selectedIds = new Set(selectedVocabData.map((v) => v.id));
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
  if (selectedIds.size === 0) return alert("Pilih minimal 1 kotoba dulu di List Kotoba ya!");
  startTest();
});

document.querySelectorAll("[data-back]").forEach((btn) => {
  btn.addEventListener("click", () => showView("main"));
});

// ================= RENDER KOSAKATA TERPILIH =================
function renderSelectedList() {
  selectedListEl.innerHTML = "";

  if (selectedVocabData.length === 0) {
    selectedListEl.innerHTML = '<p class="empty-msg">Belum ada kosakata dipilih.<br>Gunakan kolom pencarian di atas.</p>';
    selectionCountEl.textContent = "0 Dipilih";
    return;
  }

  selectedVocabData.forEach((v) => {
    const div = document.createElement("div");
    div.className = "vocab-item selected";
    div.innerHTML = `
      <div class="vocab-info">
        <span class="v-word">${v.word || v.reading || "-"}</span>
        <span class="v-reading">${v.word ? v.reading || "" : ""}</span>
      </div>
      <span class="vocab-meaning">${v.meaning || "-"}</span>
    `;

    // Klik untuk menghapus dari daftar pilihan (Deck)
    div.addEventListener("click", async () => {
      await db.from("user_vocabulary").delete().match({ user_id: currentUser.id, vocabulary_id: v.id });

      selectedIds.delete(v.id);
      selectedVocabData = selectedVocabData.filter((item) => item.id !== v.id);

      renderSelectedList();

      // Jika kolom search sedang berisi teks, update border hijaunya
      if (searchInput.value.trim().length > 0) {
        handleSearch(searchInput.value);
      }
    });
    selectedListEl.appendChild(div);
  });
  selectionCountEl.textContent = `${selectedIds.size} Dipilih`;
}

// ================= SERVER-SIDE SEARCH =================
searchInput.addEventListener("input", (e) => {
  clearTimeout(searchTimeout);
  const query = e.target.value;
  // Debounce 300ms: tunggu user berhenti mengetik baru request ke DB
  searchTimeout = setTimeout(() => handleSearch(query), 300);
});

async function handleSearch(query) {
  const cleanQuery = query.toLowerCase().trim();
  searchResultsEl.innerHTML = "";

  if (cleanQuery.length === 0) {
    searchResultsContainer.classList.add("hidden");
    return;
  }

  searchResultsContainer.classList.remove("hidden");
  searchResultsEl.innerHTML = '<p class="empty-msg">Mencari...</p>';

  // Query pencarian langsung ke database menggunakan ILIKE (Case-Insensitive)
  const { data: filtered, error } = await db.from("vocabulary").select("*").or(`word.ilike.%${cleanQuery}%,reading.ilike.%${cleanQuery}%,meaning.ilike.%${cleanQuery}%`).limit(50); // Batasi tampil maksimal 50 hasil agar UI tidak lag

  if (error) {
    console.error("Gagal mencari:", error);
    searchResultsEl.innerHTML = '<p class="empty-msg">Terjadi kesalahan sistem.</p>';
    return;
  }

  if (filtered.length === 0) {
    searchResultsEl.innerHTML = '<p class="empty-msg">Kosakata tidak ditemukan.</p>';
    return;
  }

  searchResultsEl.innerHTML = ""; // Bersihkan teks "Mencari..."

  filtered.forEach((v) => {
    const isSelected = selectedIds.has(v.id);
    const div = document.createElement("div");
    div.className = "vocab-item" + (isSelected ? " selected" : "");
    div.innerHTML = `
      <div class="vocab-info">
        <span class="v-word">${v.word || v.reading || "-"}</span>
        <span class="v-reading">${v.word ? v.reading || "" : ""}</span>
      </div>
      <span class="vocab-meaning">${v.meaning || "-"}</span>
    `;

    // Klik untuk memilih / membatalkan pilihan
    div.addEventListener("click", async () => {
      if (selectedIds.has(v.id)) {
        // Batal Pilih
        await db.from("user_vocabulary").delete().match({ user_id: currentUser.id, vocabulary_id: v.id });
        selectedIds.delete(v.id);
        selectedVocabData = selectedVocabData.filter((item) => item.id !== v.id);
      } else {
        // Pilih (Simpan ke DB)
        await db.from("user_vocabulary").insert({ user_id: currentUser.id, vocabulary_id: v.id });
        selectedIds.add(v.id);
        selectedVocabData.push(v);
      }

      renderSelectedList();
      // Render ulang hasil search untuk update visual border
      handleSearch(query);
    });

    searchResultsEl.appendChild(div);
  });
}

// ================= TEST / FLASHCARD LOGIC =================
function startTest() {
  if (selectedVocabData.length === 0) {
    alert("Tidak ada kosakata terpilih.");
    return;
  }

  testQueue = shuffle(selectedVocabData.slice());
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
  readingEl.classList.add("hidden");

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
