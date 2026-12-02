// =============================================
// ⚙️ GANTI DENGAN KREDENSIAL SUPABASE-MU
// =============================================
const SUPABASE_URL = "https://mbymnjcsrdzcisiyibck.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_-9p5LSVnfHxt1QWaAx8Brg_2kbsxviJ";

const { createClient } = supabase;
const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ===== STATE =====
let selectedIds = new Set(); // Menyimpan ID kosakata yang dipilih (untuk ceklis hijau)
let currentPageData = []; // Menyimpan data khusus untuk halaman yang sedang aktif
let testQueue = [];
let testIndex = 0;
let currentUser = null;
let searchTimeout = null;

// State Pagination
let currentPage = 1;
const ITEMS_PER_PAGE = 20; // Ubah angka ini jika ingin menampilkan lebih banyak per halaman
let totalSelectedCount = 0;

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

const paginationControls = document.getElementById("pagination-controls");
const btnPrevPage = document.getElementById("btn-prev-page");
const btnNextPage = document.getElementById("btn-next-page");
const pageInfo = document.getElementById("page-info");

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
    currentPage = 1;
    await loadUserSelections(currentPage);
  } else {
    console.log("🚪 User Logout");
    currentUser = null;
    selectedIds.clear();
    currentPageData = [];
    totalSelectedCount = 0;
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

// ================= LOAD DATA & PAGINATION =================
async function loadUserSelections(page = 1) {
  if (!currentUser) return;

  console.log(`⏳ Mengambil pilihan kosakata halaman ${page}...`);

  // 1. Ambil total data & semua ID (untuk sinkronisasi centang hijau di search)
  const { data: allIdsData, count, error: countError } = await db.from("user_vocabulary").select("vocabulary_id", { count: "exact" }).eq("user_id", currentUser.id);

  if (countError) {
    console.error("❌ GAGAL LOAD ID PILIHAN:", countError);
    return;
  }

  totalSelectedCount = count || 0;
  selectedIds = new Set(allIdsData.map((item) => item.vocabulary_id));

  // 2. Ambil data hanya untuk halaman yang aktif (Pagination)
  const from = (page - 1) * ITEMS_PER_PAGE;
  const to = from + ITEMS_PER_PAGE - 1;

  const { data: pageData, error: pageError } = await db
    .from("user_vocabulary")
    .select(`vocabulary (id, word, reading, meaning)`)
    .eq("user_id", currentUser.id)
    .order("id", { ascending: false }) // Urutkan dari yang terbaru
    .range(from, to);

  if (pageError) {
    console.error("❌ GAGAL LOAD DATA HALAMAN:", pageError);
  } else {
    currentPageData = pageData.map((item) => item.vocabulary).filter((v) => v !== null);
    renderSelectedList();
  }
}

// ================= RENDER LIST (UI) =================
function renderSelectedList() {
  selectedListEl.innerHTML = "";

  if (totalSelectedCount === 0) {
    selectedListEl.innerHTML = '<p class="empty-msg">Belum ada kosakata dipilih.<br>Gunakan kolom pencarian di atas.</p>';
    selectionCountEl.textContent = "0 Dipilih";
    paginationControls.classList.add("hidden");
    return;
  }

  // Render item untuk halaman ini
  currentPageData.forEach((v) => {
    const div = document.createElement("div");
    div.className = "vocab-item selected";
    div.innerHTML = `
      <div class="vocab-info">
        <span class="v-word">${v.word || v.reading || "-"}</span>
        <span class="v-reading">${v.word ? v.reading || "" : ""}</span>
      </div>
      <span class="vocab-meaning">${v.meaning || "-"}</span>
    `;

    // Klik untuk menghapus dari daftar pilihan
    div.addEventListener("click", async () => {
      await db.from("user_vocabulary").delete().match({ user_id: currentUser.id, vocabulary_id: v.id });

      selectedIds.delete(v.id);

      // Cek jika halaman ini jadi kosong setelah dihapus, mundurkan halaman
      if (currentPageData.length === 1 && currentPage > 1) {
        currentPage--;
      }

      // Reload data
      await loadUserSelections(currentPage);

      if (searchInput.value.trim().length > 0) handleSearch(searchInput.value);
    });
    selectedListEl.appendChild(div);
  });

  // Update UI Teks & Pagination
  selectionCountEl.textContent = `${totalSelectedCount} Dipilih`;

  const totalPages = Math.ceil(totalSelectedCount / ITEMS_PER_PAGE) || 1;
  pageInfo.textContent = `${currentPage} / ${totalPages}`;

  if (totalPages > 1) {
    paginationControls.classList.remove("hidden");
    btnPrevPage.disabled = currentPage === 1;
    btnNextPage.disabled = currentPage === totalPages;
  } else {
    paginationControls.classList.add("hidden");
  }
}

// Event Listener Tombol Pagination
btnPrevPage.addEventListener("click", () => {
  if (currentPage > 1) {
    currentPage--;
    loadUserSelections(currentPage);
  }
});

btnNextPage.addEventListener("click", () => {
  currentPage++;
  loadUserSelections(currentPage);
});

// ================= NAVIGASI =================
document.getElementById("btn-list").addEventListener("click", () => {
  searchInput.value = "";
  searchResultsContainer.classList.add("hidden");
  showView("list");
});

document.getElementById("btn-test").addEventListener("click", () => {
  if (totalSelectedCount === 0) return alert("Pilih minimal 1 kotoba dulu di List Kotoba ya!");
  startTest();
});

document.querySelectorAll("[data-back]").forEach((btn) => {
  btn.addEventListener("click", () => showView("main"));
});

// ================= SERVER-SIDE SEARCH =================
searchInput.addEventListener("input", (e) => {
  clearTimeout(searchTimeout);
  const query = e.target.value;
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

  const { data: filtered, error } = await db.from("vocabulary").select("*").or(`word.ilike.%${cleanQuery}%,reading.ilike.%${cleanQuery}%,meaning.ilike.%${cleanQuery}%`).limit(50);

  if (error) {
    console.error("Gagal mencari:", error);
    searchResultsEl.innerHTML = '<p class="empty-msg">Terjadi kesalahan sistem.</p>';
    return;
  }

  if (filtered.length === 0) {
    searchResultsEl.innerHTML = '<p class="empty-msg">Kosakata tidak ditemukan.</p>';
    return;
  }

  searchResultsEl.innerHTML = "";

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

    div.addEventListener("click", async () => {
      if (selectedIds.has(v.id)) {
        // Batal Pilih
        await db.from("user_vocabulary").delete().match({ user_id: currentUser.id, vocabulary_id: v.id });
        selectedIds.delete(v.id);
        totalSelectedCount--;

        // Jika user membatalkan pilihan dari halaman yang sedang aktif, reload list
        if (currentPageData.some((item) => item.id === v.id)) {
          if (currentPageData.length === 1 && currentPage > 1) currentPage--;
          await loadUserSelections(currentPage);
        } else {
          // Cukup update UI angka & pagination tanpa reload tabel
          selectionCountEl.textContent = `${totalSelectedCount} Dipilih`;
          const totalPages = Math.ceil(totalSelectedCount / ITEMS_PER_PAGE) || 1;
          pageInfo.textContent = `${currentPage} / ${totalPages}`;
          if (totalSelectedCount === 0) renderSelectedList();
        }
      } else {
        // Pilih (Simpan ke DB)
        await db.from("user_vocabulary").insert({ user_id: currentUser.id, vocabulary_id: v.id });
        selectedIds.add(v.id);
        totalSelectedCount++;

        // Reload list dari database untuk memasukkan data baru ke urutan teratas
        await loadUserSelections(currentPage);
      }

      // Render ulang hasil search untuk update visual border
      handleSearch(query);
    });

    searchResultsEl.appendChild(div);
  });
}

// ================= TEST / FLASHCARD LOGIC =================
async function startTest() {
  if (totalSelectedCount === 0) return alert("Tidak ada kosakata terpilih.");

  // Ambil SEMUA data yang dipilih langsung dari database saat mau test
  // (Biar tidak perlu narik 1000 data di background, kita panggil yg dipilih aja)
  const { data: selected, error } = await db.from("user_vocabulary").select(`vocabulary (id, word, reading, meaning)`).eq("user_id", currentUser.id);

  if (error || !selected) {
    alert("Gagal memuat data test.");
    return;
  }

  const testData = selected.map((item) => item.vocabulary).filter((v) => v !== null);

  if (testData.length === 0) {
    alert("Data tidak ditemukan di database.");
    return;
  }

  testQueue = shuffle(testData.slice());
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
