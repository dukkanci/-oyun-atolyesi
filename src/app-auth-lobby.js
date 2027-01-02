/* ---------- boot & routing ---------- */

async function boot() {
  try {
    if (window.supabaseBackendReady) await window.supabaseBackendReady;
  } catch (e) {
    error("Shared backend initialization failed:", e);
    const message = $("noaccess-message");
    if (message) message.textContent = e.message || "Paylaşımlı atölye sunucusuna bağlanılamadı. Supabase URL, public anon key, Anonymous Sign-Ins ve veritabanı migration ayarlarını kontrol edin.";
    show("s-noaccess");
    return;
  }

  const use = window.claude && window.claude.use;
  const [db, user, assets] = use ? await Promise.all([window.claude.use("db"), window.claude.use("user"), window.claude.use("assets")]) : [null, null, null];
  if (!db) { show("s-noaccess"); return; }
  S.db = db; S.user = user; S.assets = assets;

  // Register the Service Worker relative to the configured app base for previews and GitHub Pages.
  if ('serviceWorker' in navigator) {
    try {
      const swPath = new URL('sw.js', document.baseURI).href;
      const reg = await navigator.serviceWorker.register(swPath);
      log('SW registered:', reg.scope);
      // Listen for SW updates
      // Listen for SW updates
      addSafeListener(reg, 'updatefound', () => {
        const newWorker = reg.installing;
        if (newWorker) {
          addSafeListener(newWorker, 'statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              showToast('Yeni sürüm hazır. Sayfayı yenileyin.', true);
            }
          }, {}, 'sw-statechange');
        }
      });
    } catch (e) {
      warn('SW registration failed:', e);
    }

    // Listen for online/offline events
    addSafeListener(window, 'online', () => { S.offline = false; updateOfflineBanner(); toast('Çevrimiçi - veriler senkronize ediliyor'); }, {}, 'online-listener');
    addSafeListener(window, 'offline', () => { S.offline = true; updateOfflineBanner(); toast('Çevrimdışı mod - değişiklikler lokal saklanıyor'); }, {}, 'offline-listener');
  }

  if (S.db && S.user) {
    try {
      const authUser = await S.user.me();
      let profile = await S.user.profile();
      if (!profile && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
        profile = await S.user.ensureGuestProfile();
      }
      if (profile) {
        S.meId = authUser?.id || null;
        S.username = profile.username || ls.get(LS_USERNAME) || "Misafir";
        S.accountType = profile.accountType || "guest";
        S.isGlobalAdmin = profile.isAdmin === true;
        S.canWrite = true;
        ls.set(LS_USERNAME, S.username);
        ls.set("atolye-meid", S.meId);
      }
    } catch (e) {
      warn("Kullanıcı profili yüklenemedi:", e);
      S.meId = null;
      S.username = null;
      S.canWrite = false;
    }
  } else {
    const storedUsername = ls.get(LS_USERNAME);
    const storedMeId = ls.get("atolye-meid");
    if (storedUsername) {
      S.meId = storedMeId || generateUserId(storedUsername);
      S.username = storedUsername;
      S.accountType = "guest";
      S.isGlobalAdmin = false;
      S.canWrite = true;
    } else {
      S.meId = null;
      S.username = null;
      S.accountType = null;
      S.isGlobalAdmin = false;
      S.canWrite = false;
    }
  }

  S.prevSeen = Number(ls.get(LS_SEEN)) || 0;
  const markSeen = () => ls.set(LS_SEEN, String(Date.now()));
  addSafeListener(document, "visibilitychange", () => { if (document.hidden) markSeen(); }, {}, 'visibility-mark-seen');
  addSafeListener(window, "pagehide", markSeen, {}, 'pagehide-mark-seen');

  // Oturum dogrulama: localStorage'da kullanici varsa meId'yi dogrula
  if (S.meId) {
    try {
      const me = await user?.me();
      if (me && me.id && me.id !== S.meId) {
        warn("MeId uyusmazligi, localStorage guncelleniyor:", S.meId, "->", me.id);
        ls.set("atolye-meid", me.id);
        S.meId = me.id;
      }
    } catch (e) {
      warn("Oturum dogrulama hatasi:", e);
    }
  }

  // MeId'yi localStorage'da da sakla (oturum kaliciligi icin)
  if (S.meId) {
    ls.set("atolye-meid", S.meId);
  }

  S.prevSeen = Number(ls.get(LS_SEEN)) || 0;

  S.settings = null;

  // Initialize global workshops
  if (S.db) startGlobalWorkshopsListener();
  else loadGlobalWorkshops();
  setupLocalStorageSync();

  // Show login/lobby while no workshop-scoped settings document is selected.
  route();

  // Fix: gizli dosya input'una name attribute ekle (form validation hatasi onlemi)
  setSafeTimeout(() => {
    const fileInput = document.getElementById("nw-file");
    if (fileInput && !fileInput.name) {
      fileInput.name = "nw-file";
    }
  }, 0);
}

function generateUserId(username) {
  // Simple hash to generate consistent user ID from username
  let hash = 0;
  for (let i = 0; i < username.length; i++) {
    hash = ((hash << 5) - hash) + username.charCodeAt(i);
    hash = hash & hash;
  }
  return "user_" + Math.abs(hash).toString(36);
}

/* ---------- Lobby/Workshop Management (Global) ---------- */
const GLOBAL_WORKSHOPS_KEY = "atolye-global-workshops";
const WORKSHOPS_KEY = "atolye-workshops"; // Legacy per-user key (kept for backward compatibility)
const MAX_MEMBERS_DEFAULT = 999;
let selectedLobbyWorkshopId = null;

// Legacy function for loading user's workshops from localStorage (backward compatibility)
function loadUserWorkshops() {
  try {
    const stored = ls.get(WORKSHOPS_KEY);
    S.workshops = stored ? JSON.parse(stored) : [];
    log("🔍 Loaded user workshops:", S.workshops);
  } catch (e) {
    warn("Workshops load error:", e);
    S.workshops = [];
  }
}

function loadGlobalWorkshops() {
  // Load the shared workshop list from the active backend.
  if (!S.db) {
    try {
      const stored = ls.get(GLOBAL_WORKSHOPS_KEY);
      S.workshops = stored ? JSON.parse(stored) : [];
      log("🔍 Loaded global workshops from localStorage:", S.workshops);
      renderLobby();
      return;
    } catch (e) {
      warn("Global workshops load error:", e);
      S.workshops = [];
      renderLobby();
      return;
    }
  }

  log("🔍 Shared backend available, loading the public workshop directory...");
  startGlobalWorkshopsListener();
}

function saveGlobalWorkshops(workshops) {
  if (S.db) return; // The shared backend handles persistence.
  try {
    ls.set(GLOBAL_WORKSHOPS_KEY, JSON.stringify(workshops));
  } catch (e) {
    warn("Global workshops save error:", e);
  }
}

function setupLocalStorageSync() {
  // Cross-tab sync for localStorage fallback
  addSafeListener(window, "storage", e => {
    if (e.key === GLOBAL_WORKSHOPS_KEY && !S.db) {
      loadGlobalWorkshops();
    }
  }, {}, 'global-workshops-sync');
}

// Legacy function for backward compatibility (per-user workshop list)
function addWorkshopToUser(workshop) {
  try {
    const stored = ls.get(WORKSHOPS_KEY);
    const userWorkshops = stored ? JSON.parse(stored) : [];
    const exists = userWorkshops.some(w => w.id === workshop.id);
    if (!exists) {
      userWorkshops.push(workshop);
      ls.set(WORKSHOPS_KEY, JSON.stringify(userWorkshops));
    }
  } catch (e) {
    warn("Add workshop to user error:", e);
  }
}

function startGlobalWorkshopsListener() {
  if (S.globalWorkshopsUnsub || !S.db) return;

  // Read safe lobby metadata and receive directory-table updates in real time.
  log("🔄 Loading the public workshop directory...");
  let firstLoad = true;

  S.globalWorkshopsUnsub = S.db.collection("workshops")
    .onSnapshot(snapshot => {
      const workshops = snapshot.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(w => w.isDeleted !== true);
      S.workshops = workshops;
      renderLobby();
      if (firstLoad) {
        log("🔍 Loaded", S.workshops.length, "global workshops");
        firstLoad = false;
      }
    }, err => {
      warn("Workshops listener error:", err);
      toast("Atölyeler yüklenemedi. Bağlantıyı kontrol edin.");
    });
}

async function findWorkshopByInviteCode(code, targetWorkshopId) {
  const normalizedCode = String(code || "").trim();
  if (!normalizedCode) return null;

  const isMatch = workshop => workshop.inviteToken &&
    String(workshop.inviteToken).trim().toLowerCase() === normalizedCode.toLowerCase() &&
    !workshop.isDeleted &&
    (!targetWorkshopId || workshop.id === targetWorkshopId);
  if (S.db && S.db.joinByInviteCode) {
    const workshop = await S.db.joinByInviteCode(normalizedCode, targetWorkshopId);
    if (!workshop || !isMatch(workshop)) return null;
    const index = S.workshops.findIndex(item => item.id === workshop.id);
    if (index === -1) S.workshops.push(workshop);
    else S.workshops[index] = workshop;
    return workshop;
  }
  const cachedWorkshop = S.workshops.find(isMatch);
  if (cachedWorkshop) return cachedWorkshop;
  if (!S.db) return null;

  const candidates = [...new Set([
    normalizedCode,
    normalizedCode.toLowerCase(),
    normalizedCode.toUpperCase()
  ])];
  for (const candidate of candidates) {
    const snapshot = await S.db.collection("workshops").where("inviteToken", "==", candidate).get();
    const workshop = snapshot.docs
      .map(doc => ({ id: doc.id, ...doc.data() }))
      .find(isMatch);
    if (workshop) {
      const index = S.workshops.findIndex(item => item.id === workshop.id);
      if (index === -1) S.workshops.push(workshop);
      else S.workshops[index] = workshop;
      return workshop;
    }
  }
  return null;
}

async function createWorkshop(gameName) {
  const authUser = await S.user?.me();
  const meId = authUser?.id || S.meId;
  if (!meId) return null;
  S.meId = meId;
  ls.set("atolye-meid", meId);

  const workshopId = "ws_" + Date.now() + "_" + Math.random().toString(36).substring(2, 8);
  const now = Date.now();
  const settingsKey = `workshop_${workshopId}_settings`;
  const newSettings = {
    game: gameName || "Oyun Atölyesi",
    createdBy: meId,
    createdAt: now,
    workshopId: workshopId
  };

  const workshopData = {
    id: workshopId,
    game: gameName || "Oyun Atölyesi",
    inviteToken: crypto.randomUUID().replace(/-/g, "").slice(0, 12),
    settings: newSettings,
    createdBy: meId,
    createdAt: now,
    updatedAt: now,
    updatedBy: meId,
    members: { [meId]: { joinedAt: now, lastSeen: now } },
    memberCount: 1,
    maxMembers: 999, // Geniş sınır - herkes katılabilir
    isDeleted: false
  };

  // Save to the shared backend first (must succeed for global visibility).
  if (S.db) {
    try {
      if (typeof S.db.createWorkshop === "function") {
        Object.assign(workshopData, await S.db.createWorkshop(workshopId, workshopData));
      } else {
        await S.db.collection("workshops").doc(workshopId).set(workshopData);
      }
      log("🔍 Workshop created in shared backend:", workshopId);
    } catch (e) {
      warn("Shared backend workshop create error:", e);
      throw new Error("Atölye sunucuya kaydedilemedi: " + (e.message || "bilinmiyor") + ". Bağlantınızı kontrol edin.");
    }
  } else {
    throw new Error("Paylaşımlı sunucu bağlantısı yok. Çevrimdışı modda atölye oluşturulamaz.");
  }

  // Add to global workshops (local cache)
  const workshopIndex = S.workshops.findIndex(w => w.id === workshopId);
  if (workshopIndex === -1) S.workshops.push(workshopData);
  else S.workshops[workshopIndex] = workshopData;

  // Also add to user's local workshops for backward compatibility
  addWorkshopToUser({ id: workshopId, game: workshopData.game, createdAt: now });

  // Create settings for this workshop (using a workshop-specific key)
  ls.set(`supabase_doc_${settingsKey}`, JSON.stringify(newSettings));

  log("🔍 Workshop created:", workshopData);
  return workshopData;
}

async function joinWorkshop(workshopId) {
  if (!S.meId) return false;
  const ws = S.workshops.find(w => w.id === workshopId);
  if (!ws) return false;
  ws.members = ws.members || {};
  if (ws.members[S.meId]) {
    await switchWorkshop(workshopId);
    return true;
  }
  if (!S.isGlobalAdmin) {
    if (typeof checkUserBanned === "function") {
      const ban = await checkUserBanned(S.meId, workshopId);
      if (ban && ban.banned) {
        const msg = ban.scope === "global"
          ? "Sistemden yasaklandığınız için atölyelere katılamazsınız." + (ban.reason ? " Sebep: " + ban.reason : "")
          : "Bu atölyeden yasaklandığınız için tekrar katılamazsınız." + (ban.reason ? " Sebep: " + ban.reason : "");
        toast(msg);
        return false;
      }
    }
    if (ws.memberCount >= (ws.maxMembers || MAX_MEMBERS_DEFAULT)) {
      toast("Atölye dolu!");
      return false;
    }
  }

  if (S.isGlobalAdmin) {
    if (S.db?.joinWorkshopAsAdmin) {
      try {
        const workshop = await S.db.joinWorkshopAsAdmin(workshopId);
        if (!workshop) {
          toast("Atölye bulunamadı veya açma yetkiniz yok.");
          return false;
        }
        const index = S.workshops.findIndex(item => item.id === workshopId);
        if (index === -1) S.workshops.push(workshop);
        else S.workshops[index] = workshop;
        await switchWorkshop(workshopId);
        return true;
      } catch (e) {
        warn("Admin workshop access failed:", e);
        toast("Atölye açılamadı. Yönetici yetkisi veya bağlantıyı kontrol edin.");
        return false;
      }
    }
    // Local/preview mode admin join (bypasses invite code and capacity)
    const now = Date.now();
    const members = { ...ws.members, [S.meId]: { joinedAt: now, lastSeen: now } };
    const memberCount = Object.keys(members).length;
    ws.members = members;
    ws.memberCount = memberCount;
    ws.updatedAt = now;
    if (S.db?.collection) {
      try {
        await S.db.collection("workshops").doc(workshopId).update({ members, memberCount, updatedAt: now });
      } catch (e) {
        warn("Local admin workshop join failed:", e);
      }
    } else {
      saveGlobalWorkshops(S.workshops);
    }
    renderLobby();
    await switchWorkshop(workshopId);
    toast("Yönetici olarak atölyeye giriş yapıldı.");
    return true;
  }

  const now = Date.now();
  const members = { ...ws.members, [S.meId]: { joinedAt: now, lastSeen: now } };
  const memberCount = Object.keys(members).length;

  if (S.db) {
    try {
      await S.db.collection("workshops").doc(workshopId).update({
        members: members,
        memberCount: memberCount,
        updatedAt: now
      });
      log("🔍 Joined workshop in shared backend:", workshopId);
    } catch (e) {
      warn("Shared backend join error:", e);
      toast("Atölyeye katılamadınız. Bağlantınızı kontrol edip tekrar deneyin.");
      return false;
    }
  } else {
    ws.members = members;
    ws.memberCount = memberCount;
    ws.updatedAt = now;
    saveGlobalWorkshops(S.workshops);
  }

  ws.members = members;
  ws.memberCount = memberCount;
  ws.updatedAt = now;
  toast("Atölyeye katıldınız!");
  renderLobby();
  // Auto-switch to workshop
  await switchWorkshop(workshopId);
  return true;
}

async function leaveWorkshop(workshopId) {
  if (!S.meId) return;
  const ws = S.workshops.find(w => w.id === workshopId);
  if (!ws || !ws.members[S.meId]) return;

  const remainingMembers = { ...ws.members };
  delete remainingMembers[S.meId];
  const updatedAt = Date.now();

  if (S.db) {
    try {
      if (S.db.leaveWorkshop) {
        const result = await S.db.leaveWorkshop(workshopId);
        ws.members = result && result.data ? result.data.members : remainingMembers;
        ws.memberCount = Object.keys(ws.members).length;
      } else {
        ws.members = remainingMembers;
        ws.memberCount = Object.keys(ws.members).length;
        ws.updatedAt = updatedAt;
        await S.db.collection("workshops").doc(workshopId).update({
          members: ws.members,
          memberCount: ws.memberCount,
          updatedAt: ws.updatedAt
        });
      }
      log("🔍 Left workshop in shared backend:", workshopId);
    } catch (e) {
      warn("Shared backend leave error:", e);
      toast(e.code === "P0001" ? "Son üye atölyeden ayrılamaz. Atölyeyi silmeniz gerekir." : "Atölyeden ayrılamadınız. Bağlantınızı kontrol edip tekrar deneyin.");
      return;
    }
  } else {
    ws.members = remainingMembers;
    ws.memberCount = Object.keys(ws.members).length;
    ws.updatedAt = updatedAt;
    saveGlobalWorkshops(S.workshops);
  }

  if (S.currentWorkshop === workshopId) {
    S.currentWorkshop = null;
    ls.del("atolye-current-workshop");
    if (S.settingsUnsub) { S.settingsUnsub(); S.settingsUnsub = null; }
    S.settings = null;
    showLobby();
  }
  toast("Atölyeden çıktınız");
  renderLobby();
}

async function deleteWorkshop(workshopId) {
  const ws = S.workshops.find(w => w.id === workshopId);
  if (!ws) return;

  const isCreator = ws.isCreator === true || ws.createdBy === S.meId;
  const isAdmin = S.isGlobalAdmin || S.isAdmin;
  if (!isCreator && !isAdmin) { toast("Bu atölyeyi silme yetkiniz yok"); return; }

  const confirmed = await appConfirm("Atölye lobi listesinden kaldırılacak ve artık açılamayacak. Emin misiniz?", {
    title: "Atölyeyi Sil",
    confirmText: "Sil",
    danger: true
  });
  if (!confirmed) return;

  if (S.isGlobalAdmin && S.db?.deleteWorkshopAsAdmin) {
    try {
      const result = await S.db.deleteWorkshopAsAdmin(workshopId);
      if (!result) throw new Error("Workshop not found.");
      log("🔍 Workshop deleted in shared backend:", workshopId);
    } catch (e) {
      warn("Admin workshop delete failed:", e);
      toast("Atölye silinemedi. Yönetici yetkisi veya bağlantıyı kontrol edin.");
      return;
    }
  } else {
    ws.isDeleted = true;
    ws.updatedAt = Date.now();
    if (S.db) {
      try {
        await S.db.collection("workshops").doc(workshopId).update({
          isDeleted: true,
          updatedAt: ws.updatedAt
        });
        log("🔍 Workshop deleted in shared backend:", workshopId);
      } catch (e) {
        warn("Shared backend delete error:", e);
        toast("Atölye silinemedi. Bağlantınızı kontrol edip tekrar deneyin.");
        return;
      }
    } else {
      saveGlobalWorkshops(S.workshops);
    }
  }
  ws.isDeleted = true;
  ws.updatedAt = Date.now();

  // Clean up workshop-specific localStorage
  const settingsKey = `supabase_doc_workshop_${workshopId}_settings`;
  ls.del(settingsKey);

  toast("Atölye silindi");
  renderLobby();

  // If user was in this workshop, go back to lobby
  if (S.currentWorkshop === workshopId) {
    S.currentWorkshop = null;
    ls.del("atolye-current-workshop");
    if (S.settingsUnsub) { S.settingsUnsub(); S.settingsUnsub = null; }
    S.settings = null;
    showLobby();
  }
}

async function switchWorkshop(workshopId) {
  S.currentWorkshop = workshopId;
  ls.set("atolye-current-workshop", workshopId);
  const workshop = S.workshops.find(item => item.id === workshopId);
  if (S.db && S.meId && S.username) {
    try {
      await S.db.doc("users/" + S.meId).set({ id: S.meId, name: S.username, updatedAt: Date.now() });
    } catch (e) {
      warn("Workshop profile save failed:", e);
      toast("Kullanıcı adınız üye listesine kaydedilemedi.");
    }
  }
  const migrationMarker = "oyun-atolyesi-supabase-data-migration-v1";
  if (S.db?.hasLocalData && S.db.hasLocalData() && !ls.get(migrationMarker)) {
    const shouldMigrate = await appConfirm("Bu cihazdaki eski not, sohbet ve dosyalar seçtiğiniz atölyenin üyeleriyle paylaşılacak. Aktarılsın mı?", {
      title: "Veri Aktarımı",
      confirmText: "Aktar"
    });
    if (shouldMigrate) {
      try {
        await S.db.migrateLocalData(workshopId);
        toast("Bu cihazdaki eski veriler atölyeye aktarıldı.");
      } catch (e) {
        warn("Local data migration failed:", e);
        toast("Eski veriler aktarılamadı. Yerel kopyanız korunuyor; bağlantıyı kontrol edin.");
      }
    } else {
      ls.set(migrationMarker, "declined");
    }
  }
  if (workshop && workshop.settings) {
    S.settings = { ...workshop.settings };
  } else {
    S.settings = {};
  }
  // Read legacy workshop settings stored before the shared backend was enabled.
  const settingsKey = `workshop_${workshopId}_settings`;
  const storedSettings = ls.get(`supabase_doc_${settingsKey}`);
  if (storedSettings) {
    try {
      S.settings = { ...S.settings, ...JSON.parse(storedSettings) };
    } catch (e) {
      warn("Settings parse error:", e);
      // Don't overwrite S.settings with null - keep existing settings
    }
  }
  if (S.settingsUnsub) S.settingsUnsub();
  if (S.db) {
    const selectedSettings = S.settings;
    try {
      const settingsRef = S.db.doc("team/settings");
      const snapshot = await settingsRef.get();
      if (S.currentWorkshop !== workshopId) return;
      if (snapshot.exists) S.settings = { ...selectedSettings, ...snapshot.data() };
      else await settingsRef.set(selectedSettings);
      if (typeof ensureDefaultAvatar === "function") await ensureDefaultAvatar(S.meId);
    } catch (e) {
      warn("Workshop settings initialization failed:", e);
      toast("Atölye ayarları kaydedilemedi. Bağlantınızı kontrol edin.");
    }
    if (S.currentWorkshop !== workshopId) return;
    S.settingsUnsub = S.db.doc("team/settings").onSnapshot(snap => {
      if (snap.exists) S.settings = { ...S.settings, ...snap.data() };
      S.isAdmin = S.settings?.isAdmin === true && S.settings?.adminUserId === S.meId;
      if (typeof ensureDefaultAvatar === "function") ensureDefaultAvatar(S.meId);
      route();
    }, err => {
      warn("Workshop settings listener error:", err);
      toast("Atölye ayarları yüklenemedi. Bağlantınızı kontrol edin.");
    });
  }
  route();
}

function openJoinWorkshopModal(workshop) {
  selectedLobbyWorkshopId = workshop ? workshop.id : null;
  const title = $("join-workshop-title");
  const name = $("jw-workshop-name");
  const modal = $("join-workshop-modal");
  if (!modal) return;
  if (title) title.textContent = workshop ? "Atölyeyi Davet Koduyla Aç" : "Davet Kodu ile Katıl";
  if (name) {
    name.hidden = !workshop;
    name.textContent = workshop ? "Atölye: " + workshop.game : "";
  }
  $("jw-err").textContent = "";
  modal.showModal();
  setSafeTimeout(() => {
    const input = $("jw-code");
    if (input) input.focus();
  }, 100);
}

function renderLobby() {
  const box = $("lobby-workshops");
  if (!box) return;

  // Filter out deleted workshops
  const activeWorkshops = S.workshops.filter(ws => !ws.isDeleted);

  if (activeWorkshops.length === 0) {
    box.innerHTML = '<div class="empty">Henüz atölye yok. Yeni atölye oluşturun.</div>';
    return;
  }

  box.innerHTML = '';
  for (const ws of activeWorkshops) {
    const isMember = ws.isMember === true || Boolean(ws.members && ws.members[S.meId]);
    const isCreator = ws.isCreator === true || ws.createdBy === S.meId;
    const isFull = !S.isGlobalAdmin && ws.memberCount >= (ws.maxMembers || MAX_MEMBERS_DEFAULT);

    const item = h("div", { class: "workshop-item" },
      h("div", { class: "workshop-info" },
        h("div", { class: "workshop-name" }, ws.game),
        h("div", { class: "workshop-meta" },
          `Üyeler: ${ws.memberCount}/${ws.maxMembers || MAX_MEMBERS_DEFAULT}`,
          ` · Oluşturulma: ${new Date(ws.createdAt).toLocaleDateString("tr-TR")}`,
          isFull ? ` · <span class="badge-full">Dolu</span>` : ""
        )
      ),
      h("div", { class: "workshop-actions" },
        h("button", {
          class: "btn primary",
          type: "button",
          disabled: isFull && !isMember,
          onclick: () => S.isGlobalAdmin ? joinWorkshop(ws.id) : openJoinWorkshopModal(ws)
        }, isFull && !isMember ? "Atölye Dolu" : S.isGlobalAdmin ? "Yönetici Olarak Aç" : "Davet Kodu ile Aç"),
        (isCreator || S.isGlobalAdmin) ? h("button", {
          class: "btn danger",
          type: "button",
          onclick: () => deleteWorkshop(ws.id)
        }, "Sil") : null
      )
    );
    box.appendChild(item);
  }
}

function syncAdminButtons() {
  const isAdmin = S.isGlobalAdmin === true;
  const hide = (id, flag) => { const el = $(id); if (el) el.hidden = flag; };
  hide("btn-admin-login-welcome", isAdmin);
  hide("btn-admin-panel-welcome", !isAdmin);
  hide("btn-admin-login-lobby", isAdmin);
  hide("btn-admin-panel-lobby", !isAdmin);
  hide("settings-admin-wrap", !isAdmin);
}

function showLobby() {
  // Update username display
  const usernameEl = $("lobby-username");
  if (usernameEl) usernameEl.textContent = S.username || "Kullanıcı";
  $("btn-account-register-lobby").hidden = S.accountType === "permanent";
  $("btn-account-login-lobby").hidden = S.accountType === "permanent";
  syncAdminButtons();

  // Render workshops
  renderLobby();
  show("s-lobby");
}

function showLanding() {
  show("s-landing");
  if (typeof renderLandingDemos === "function") renderLandingDemos();
}

function showWelcomeScreen() {
  const usernameEl = $("welcome-username");
  if (usernameEl) usernameEl.textContent = S.username || "Kullanıcı";
  $("btn-account-register-welcome").hidden = S.accountType === "permanent";
  $("btn-account-login-welcome").hidden = S.accountType === "permanent";
  if ($("btn-open-lobby-guest")) $("btn-open-lobby-guest").hidden = S.accountType === "permanent";
  syncAdminButtons();
  S.entered = true;
  S.welcomeShown = true;
  show("s-welcome");
}

function showApp() {
  S.entered = true;
  show("s-app");
}

async function route() {
  log("🔍 route() cagrildi", { meId: S.meId, settings: S.settings, hasSettings: !!S.settings, currentWorkshop: S.currentWorkshop, entered: !!S.entered });
  const st = S.settings;
  if (st === undefined) {
    log("🔍 route: settings undefined, showing s-loading");
    return show("s-loading");
  }

  // Check if user has username
  if (!S.meId) {
    log("🔍 route: no meId, showing s-landing");
    showLanding();
    // Clean up any active subscriptions
    if (S.notesUnsub) { S.notesUnsub(); S.notesUnsub = null; S.notes = []; closeSheet(); }
    if (S.chatUnsub) { S.chatUnsub(); S.chatUnsub = null; S.chat = []; S.chatIds = null; }
    if (S.lobbyUnsub) { S.lobbyUnsub(); S.lobbyUnsub = null; }
    return;
  }

  log("🔍 route: has meId, checking settings", { st: !!st, currentWorkshop: S.currentWorkshop });

  // User has username - check if workshop selected
  if (!S.currentWorkshop) {
    if (!S.entered) {
      log("🔍 route: landing not dismissed yet, showing s-landing");
      showLanding();
      return;
    }
    const showWelcome = !S.welcomeShown;
    if (showWelcome) {
      log("🔍 route: no workshop selected, showing welcome");
      showWelcomeScreen();
    } else {
      log("🔍 route: no workshop selected, showing lobby");
      showLobby();
    }
    return;
  }

  log("🔍 route: showing s-app", { game: st.game, workshop: S.currentWorkshop, collabEnabled: st.collabEnabled });

  // Workshop selected - show app
  showApp();
  syncAdminButtons();
  const lockGameEl = $("lock-game");
  if (lockGameEl) lockGameEl.textContent = st.game || "Oyun Atolyesi";
  $("game-name").textContent = st.game || "Oyun Atolyesi";
  if (document.activeElement !== $("st-game")) $("st-game").value = st.game || "";
  const workshop = S.workshops.find(w => w.id === S.currentWorkshop);
  if (typeof syncInviteSettings === "function") syncInviteSettings(workshop);
  else $("inv-link-value").textContent = workshop?.inviteToken || "";

  // Check if collaborative mode is enabled for this workshop
  S.collabEnabled = st.collabEnabled === true;

  if (S.collabEnabled) {
    // Initialize yjs collaboration
    await initYjsCollaboration();
    if (S.collabEnabled) mountNewNoteEditor();
  } else {
    // Use existing Firebase listeners
    initFirebaseListeners();
  }

  render();
}

// Initialize yjs collaboration for the current workshop
async function initYjsCollaboration() {
  log("🔍 Initializing yjs collaboration for workshop:", S.currentWorkshop);

  // Clean up any existing Firebase listeners
  cleanupFirebaseListeners();
  S.liveSince = Date.now();

  // Create yjs client and connect
  S.yjsClient = new YjsClient(S.currentWorkshop, S.meId, S.username, ucol(S.meId));

  try {
    await S.yjsClient.connect();
    log("🔍 yjs client connected, status:", S.yjsClient.status);
  } catch (err) {
    error("yjs connection failed:", err);
    toast("İşbirlikli mod başlatılamadı. Varsayılan moda dönülüyor.");
    S.collabEnabled = false;
    initFirebaseListeners();
    return;
  }

  // Create yjs store
  S.yjsStore = new YjsStore(S.yjsClient, S.db, S.meId);
  await S.yjsStore.init();

  // Run migration if needed (first time enabling collab mode)
  if (!S.settings?.migrations?.yjs_v1) {
    await migrateToYjs();
  }

  // Set up yjs observers
  setupYjsObservers();
  watchPings();
  if (typeof initVoiceRoom === "function") initVoiceRoom();
  if (typeof ensureDefaultAvatar === "function") ensureDefaultAvatar(S.meId);

  // Listen for connection status changes
  S.yjsClient.on('status', (status) => {
    log("🔍 yjs status:", status);
    updateCollabStatusUI(status);
  });

  // Listen for sync status
  S.yjsClient.on('sync', (isSynced) => {
    log("🔍 yjs sync:", isSynced);
    if (isSynced) {
      S.yjsClient.setStatus('synced');
    }
  });
}

// Initialize Firebase listeners (non-collaborative mode)
function initFirebaseListeners() {
  cleanupFirebaseListeners();

  S.liveSince = Date.now();
  S.notesLoaded = false;
  S.notesUnsub = S.db.collection("notes").orderBy("updatedAt", "desc").limit(500).onSnapshot(snap => {
    const prev = S.notes;
    S.notes = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
    const news = detectNews(prev, S.notes);
    S.notesLoaded = true;
    render().then(() => { if (news.length) { playSound(topSound(news)); news.slice(0, 3).forEach(notify); } });
  }, () => toast("Notlar yüklenemedi. Sayfayı yenile."));

  startJobs();
  startUpdates();
  watchPings();
  if (typeof initVoiceRoom === "function") initVoiceRoom();
  if (typeof ensureDefaultAvatar === "function") ensureDefaultAvatar(S.meId);

  if (!S.lsUnsub) S.lsUnsub = S.db.collection("lastseen").onSnapshot(s => {
    S.lastSeenOnline = Object.fromEntries(s.docs.map(d => [d.id, d.data().at]));
    renderPeople(S.lastIds || new Set());
  }, () => {});
  if (!S.seenUnsub) S.seenUnsub = S.db.collection("chatseen").onSnapshot(s => {
    S.seenBy = Object.fromEntries(s.docs.map(d => [d.id, d.data()]));
    renderChat(false);
  }, () => {});
  if (!S.stkUnsub) S.stkUnsub = S.db.collection("stickers").orderBy("at", "asc").limit(100).onSnapshot(s => {
    S.stickers = s.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(x => x.img);
    if (!$("emoji-pop").hidden && S.epTab === "Sticker") renderEmojiPop();
  }, () => {});
  if (!S.chatUnsub) S.chatUnsub = S.db.collection("chat").orderBy("at", "desc").limit(300).onSnapshot(onChat, () => toast("Sohbet yüklenemedi. Sayfayı yenile."));
}

// Clean up all Firebase listeners
function cleanupFirebaseListeners() {
  if (S.notesUnsub) { S.notesUnsub(); S.notesUnsub = null; }
  if (S.chatUnsub) { S.chatUnsub(); S.chatUnsub = null; S.chat = []; S.chatIds = null; }
  if (S.updUnsub) { S.updUnsub(); S.updUnsub = null; S.updPrev = null; }
  if (S.buildUnsub) { S.buildUnsub(); S.buildUnsub = null; S.buildPrev = null; }
  if (S.lsUnsub) { S.lsUnsub(); S.lsUnsub = null; }
  if (S.seenUnsub) { S.seenUnsub(); S.seenUnsub = null; }
  if (S.stkUnsub) { S.stkUnsub(); S.stkUnsub = null; }
  if (S.pingUnsub) { S.pingUnsub(); S.pingUnsub = null; }
  if (typeof resetPings === "function") resetPings();
  if (typeof destroyVoiceRoom === "function") destroyVoiceRoom();
  if (typeof resetDefaultAvatarState === "function") resetDefaultAvatarState();
  if (S.jobsUnsub) { S.jobsUnsub(); S.jobsUnsub = null; S.jobsPrev = null; }
  S.notesLoaded = false;

  // Clear all Firestore listeners (deduplicated ones)
  clearAllFirestoreListeners();

  // Also clean up yjs if it exists
  if (S.yjsClient) {
    S.yjsClient.disconnect();
    S.yjsClient = null;
  }
  if (S.yjsStore) {
    S.yjsStore = null;
  }
  S.simpleEditors.forEach(editor => editor.destroy());
  S.simpleEditors.clear();
}

// Set up yjs observers for all collections
function setupYjsObservers() {
  // Notes observer
  S.yjsStore.observeNotes((key, value) => {
    if (value) {
      const idx = S.notes.findIndex(n => n.id === key);
      const noteObj = S.yjsStore.yMapToObject(value);
      noteObj.id = key;
      const prevNote = idx >= 0 ? S.notes[idx] : null;
      if (idx >= 0) {
        S.notes[idx] = noteObj;
      } else {
        S.notes.unshift(noteObj);
      }
      if (S.yjsClient && S.yjsClient.status === 'synced') {
        const news = detectNews(prevNote ? [prevNote] : [], [noteObj]);
        if (news.length) { playSound(topSound(news)); news.slice(0, 3).forEach(notify); }
      }
    } else {
      // Deleted
      S.notes = S.notes.filter(n => n.id !== key);
    }
    render();
  });

  // Chat observer
  S.yjsStore.observeChat((key, value) => {
    let isFresh = false;
    let msgObj = null;
    if (value) {
      const idx = S.chat.findIndex(m => m.id === key);
      msgObj = S.yjsStore.yMapToObject(value);
      msgObj.id = key;
      if (idx >= 0) {
        S.chat[idx] = msgObj;
      } else {
        S.chat.unshift(msgObj);
        const floor = typeof liveFloor === "function" ? liveFloor() : (S.liveSince || 0) - 120000;
        if (S.yjsClient && S.yjsClient.status === 'synced' && msgObj.a !== S.meId && typeof msgObj.at === "number" && msgObj.at > floor) isFresh = true;
      }
    } else {
      S.chat = S.chat.filter(m => m.id !== key);
    }
    if (isFresh && msgObj) {
      playSound("chat");
      const viewing = S.view === "chat" && !document.hidden;
      if (!viewing) {
        notify({ chat: true, by: msgObj.a, text: msgObj.poll ? "oylama başlattı 📊" : msgObj.sticker || msgObj.cst ? "sticker gönderdi" : msgObj.voice ? "sesli mesaj gönderdi 🎤" : (msgObj.files || []).length ? "dosya gönderdi" : (msgObj.imgs || []).length ? "fotoğraf gönderdi" : "mesaj gönderdi",
          title: (msgObj.t || (msgObj.poll && msgObj.poll.q) || (msgObj.sticker && STICKERS[msgObj.sticker] ? STICKERS[msgObj.sticker].join(" ") : "") || ((msgObj.files || [])[0] || {}).name || "Fotoğraf").slice(0, 140) });
      }
    }
    renderChat(false);
    renderChatBadge();
  });

  // Updates observer
  S.yjsStore.observeUpdates((key, value) => {
    if (value) {
      const idx = S.updates.findIndex(u => u.id === key);
      const updObj = S.yjsStore.yMapToObject(value);
      updObj.id = key;
      if (idx >= 0) {
        S.updates[idx] = updObj;
      } else {
        S.updates.unshift(updObj);
      }
    } else {
      S.updates = S.updates.filter(u => u.id !== key);
    }
    renderUpd();
  });

  // Builds observer
  S.yjsStore.observeBuilds((key, value) => {
    if (value) {
      const idx = S.builds.findIndex(b => b.id === key);
      const buildObj = S.yjsStore.yMapToObject(value);
      buildObj.id = key;
      if (idx >= 0) {
        S.builds[idx] = buildObj;
      } else {
        S.builds.unshift(buildObj);
      }
    } else {
      S.builds = S.builds.filter(b => b.id !== key);
    }
    renderUpd();
  });

  // Settings observer
  S.yjsStore.observeSettings((key, value) => {
    if (value) {
      const settingsObj = S.yjsStore.yMapToObject(value);
      S.settings = { ...S.settings, ...settingsObj };
      // Check for collab mode change
      if (settingsObj.collabEnabled !== S.collabEnabled) {
        log("🔍 collabEnabled changed:", settingsObj.collabEnabled);
        route();
      }
    }
    render();
  });
}

// Migrate existing Firebase data to yjs
async function migrateToYjs() {
  log("🔍 Starting migration to yjs...");

  try {
    // Migrate notes
    const notesSnap = await S.db.collection("notes").get();
    for (const doc of notesSnap.docs) {
      const data = doc.data();
      const noteData = {
        id: doc.id,
        title: data.title,
        body: data.body || '',
        kind: data.kind,
        status: data.status,
        author: data.author,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
        updatedBy: data.updatedBy,
        replies: data.replies || [],
        images: data.images || [],
        videos: data.videos || [],
        doneAt: data.doneAt || null,
        starred: data.starred || {},
        votes: data.votes || {},
        rvotes: data.rvotes || {},
        working: data.working || {}
      };
      S.yjsStore.createNote(noteData);
    }
    log("🔍 Migrated", notesSnap.docs.length, "notes");

    // Migrate chat
    const chatSnap = await S.db.collection("chat").get();
    for (const doc of chatSnap.docs) {
      const data = doc.data();
      const msgData = {
        id: doc.id,
        a: data.a,
        t: data.t,
        at: data.at,
        imgs: data.imgs || [],
        files: data.files || [],
        re: data.re || null,
        editedAt: data.editedAt || null,
        voice: data.voice || null,
        sticker: data.sticker || null,
        cst: data.cst || null,
        poll: data.poll || null,
        pv: data.pv || {}
      };
      S.yjsStore.createMessage(msgData);
    }
    log("🔍 Migrated", chatSnap.docs.length, "chat messages");

    // Migrate updates
    const updSnap = await S.db.collection("updates").get();
    for (const doc of updSnap.docs) {
      S.yjsStore.createUpdate({ ...doc.data(), id: doc.id });
    }
    log("🔍 Migrated", updSnap.docs.length, "updates");

    // Migrate builds
    const buildSnap = await S.db.collection("builds").get();
    for (const doc of buildSnap.docs) {
      S.yjsStore.createBuild({ ...doc.data(), id: doc.id });
    }
    log("🔍 Migrated", buildSnap.docs.length, "builds");

    // Migrate settings
    const settingsSnap = await S.db.collection("settings").get();
    for (const doc of settingsSnap.docs) {
      const data = doc.data();
      const settingsObj = { ...data };
      delete settingsObj.id;
      S.yjsStore.updateSettings(settingsObj);
    }
    log("🔍 Migrated settings");

    // Mark migration as complete
    await S.db.doc("team/settings").update({
      migrations: { yjs_v1: Date.now() }
    });
    log("🔍 Migration complete, flag set");

    toast("Veriler işbirlikli moda taşındı");
  } catch (error) {
    error("Migration failed:", error);
    toast("Veri taşıma başarısız: " + error.message);
  }
}

// Update collaborative status UI
function updateCollabStatusUI(status) {
  // Could add a status indicator in the header
  const statusMap = {
    'disconnected': '🔴 Çevrimdışı',
    'connecting': '🟡 Bağlanıyor...',
    'connected': '🟢 Bağlı',
    'synced': '🟢 Senkronize'
  };
  // Update a status element if it exists
  const statusEl = $("collab-status");
  if (statusEl) {
    statusEl.textContent = statusMap[status] || status;
    statusEl.className = 'collab-status ' + status;
  }
}

// Migrate existing Firebase data to yjs
async function migrateToYjs() {
  log("🔍 Starting migration to yjs...");

  try {
    // Migrate notes
    const notesSnap = await S.db.collection("notes").get();
    for (const doc of notesSnap.docs) {
      const data = doc.data();
      const noteData = {
        id: doc.id,
        title: data.title,
        body: data.body || '',
        kind: data.kind,
        status: data.status,
        author: data.author,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
        updatedBy: data.updatedBy,
        replies: data.replies || [],
        images: data.images || [],
        videos: data.videos || [],
        doneAt: data.doneAt || null,
        starred: data.starred || {},
        votes: data.votes || {},
        rvotes: data.rvotes || {},
        working: data.working || {}
      };
      S.yjsStore.createNote(noteData);
    }
    log("🔍 Migrated", notesSnap.docs.length, "notes");

    // Migrate chat
    const chatSnap = await S.db.collection("chat").get();
    for (const doc of chatSnap.docs) {
      const data = doc.data();
      const msgData = {
        id: doc.id,
        a: data.a,
        t: data.t,
        at: data.at,
        imgs: data.imgs || [],
        files: data.files || [],
        re: data.re || null,
        editedAt: data.editedAt || null,
        voice: data.voice || null,
        sticker: data.sticker || null,
        cst: data.cst || null,
        poll: data.poll || null,
        pv: data.pv || {}
      };
      S.yjsStore.createMessage(msgData);
    }
    log("🔍 Migrated", chatSnap.docs.length, "chat messages");

    // Migrate updates
    const updSnap = await S.db.collection("updates").get();
    for (const doc of updSnap.docs) {
      S.yjsStore.createUpdate({ ...doc.data(), id: doc.id });
    }
    log("🔍 Migrated", updSnap.docs.length, "updates");

    // Migrate builds
    const buildSnap = await S.db.collection("builds").get();
    for (const doc of buildSnap.docs) {
      S.yjsStore.createBuild({ ...doc.data(), id: doc.id });
    }
    log("🔍 Migrated", buildSnap.docs.length, "builds");

    // Migrate settings
    const settingsSnap = await S.db.collection("settings").get();
    for (const doc of settingsSnap.docs) {
      const data = doc.data();
      const settingsObj = { ...data };
      delete settingsObj.id;
      S.yjsStore.updateSettings(settingsObj);
    }
    log("🔍 Migrated settings");

    // Mark migration as complete
    await S.db.doc("team/settings").update({
      migrations: { yjs_v1: Date.now() }
    });
    log("🔍 Migration complete, flag set");

    toast("Veriler işbirlikli moda taşındı");
  } catch (error) {
    error("Migration failed:", error);
    toast("Veri taşıma başarısız: " + error.message);
  }
}

// Update collaborative status UI
function updateCollabStatusUI(status) {
  // Could add a status indicator in the header
  const statusMap = {
    'disconnected': '🔴 Çevrimdışı',
    'connecting': '🟡 Bağlanıyor...',
    'connected': '🟢 Bağlı',
    'synced': '🟢 Senkronize'
  };
  // Update a status element if it exists
  const statusEl = $("collab-status");
  if (statusEl) {
    statusEl.textContent = statusMap[status] || status;
    statusEl.className = 'collab-status ' + status;
  }
}

addSafeListener($("f-login"), "submit", async e => {
  e.preventDefault();
  const email = $("lg-email").value.trim();
  const password = $("lg-password").value;
  const err = $("lg-err");
  if (!email) { err.textContent = "E-posta adresinizi girin."; return; }
  if (S.user?.login && !password) { err.textContent = "Şifrenizi girin."; return; }
  err.textContent = "";
  try {
    let profile;
    let authUser;
    if (S.user?.login) {
      profile = await S.user.login(email, password);
      authUser = await S.user.me();
      S.meId = authUser?.id || null;
    } else {
      authUser = await S.user?.me();
      const username = email.split("@")[0];
      S.meId = authUser?.id || generateUserId(username);
      profile = { username, accountType: "guest" };
    }
    S.username = profile.username;
    S.accountType = profile.accountType || "permanent";
    S.isGlobalAdmin = profile.isAdmin === true;
    S.canWrite = true;
    ls.set(LS_USERNAME, S.username);
    ls.set("atolye-meid", S.meId);
    S.entered = true;
    S.welcomeShown = false;
    if (S.db && !S.globalWorkshopsUnsub) startGlobalWorkshopsListener();
    route();
  } catch (e) {
    warn("Account login failed:", e);
    err.textContent = e.message && /invalid login credentials|invalid_credentials/i.test(e.message)
      ? "E-posta veya şifre hatalı."
      : "Giriş yapılamadı. Bağlantınızı kontrol edip tekrar deneyin.";
  }
});

addSafeListener($("f-register"), "submit", async e => {
  e.preventDefault();
  const email = $("rg-email").value.trim();
  const username = $("rg-username").value.trim();
  const password = $("rg-password").value;
  const confirm = $("rg-password-confirm").value;
  const err = $("rg-err");
  if (!email) { err.textContent = "E-posta adresinizi girin."; return; }
  if (username.length < 3) { err.textContent = "Kullanıcı adı en az 3 karakter olmalı."; return; }
  if (!/^[\p{L}\p{N}_-]+$/u.test(username)) { err.textContent = "Kullanıcı adı sadece harf, rakam, _ ve - içerebilir."; return; }
  if (username.toLowerCase() === "admin07onur" && S.username?.toLowerCase() !== "admin07onur") {
    err.textContent = "Bu kullanıcı adı mevcut yönetici hesabına ayrılmıştır.";
    return;
  }
  if (password.length < 8) { err.textContent = "Şifre en az 8 karakter olmalı."; return; }
  if (password !== confirm) { err.textContent = "Şifreler eşleşmiyor."; return; }
  err.textContent = "";
  try {
    let profile;
    let authUser;
    if (S.user?.register) {
      profile = await S.user.register(email, username, password);
      authUser = await S.user.me();
      S.meId = authUser?.id || null;
    } else {
      authUser = await S.user?.me();
      S.meId = authUser?.id || generateUserId(username);
      profile = { username, accountType: "permanent" };
    }
    S.username = profile.username;
    S.accountType = profile.accountType || "permanent";
    S.isGlobalAdmin = profile.isAdmin === true;
    S.canWrite = true;
    ls.set(LS_USERNAME, S.username);
    ls.set("atolye-meid", S.meId);
    S.entered = true;
    S.welcomeShown = false;
    toast("Hesabınız oluşturuldu.");
    if (S.db && !S.globalWorkshopsUnsub) startGlobalWorkshopsListener();
    route();
  } catch (e) {
    warn("Account registration failed:", e);
    const message = String(e.message || "");
    err.textContent = /email_provider_disabled|provider_disabled/i.test(message)
      ? "E-posta ile kayıt şu anda kapalı. Lütfen daha sonra tekrar deneyin."
      : /username_taken/i.test(message)
        ? "Bu kullanıcı adı zaten alınmış."
        : /reserved_username/i.test(message)
          ? "Bu kullanıcı adı yönetici hesabına ayrılmış ve yeni hesaplara verilemez."
        : /email_exists|already been registered|user already registered/i.test(message)
          ? "Bu e-posta zaten bir hesaba bağlı. Giriş yapmayı deneyin."
          : /invalid_username/i.test(message)
            ? "Kullanıcı adı 3-30 karakter olmalı; harf, rakam, _ veya - kullanın."
            : "Hesap oluşturulamadı. E-posta adresinizi ve bağlantınızı kontrol edip tekrar deneyin.";
  }
});

async function logout() {
  if (typeof clearLocalAdminSession === "function") {
    try { await clearLocalAdminSession(); } catch (e) { /* ignore */ }
  }
  try {
    if (S.user?.signOut) await S.user.signOut();
    if (S.user?.startGuestSession) {
      const username = await S.user.startGuestSession();
      const authUser = await S.user.me();
      S.meId = authUser?.id || null;
      S.username = username;
      S.accountType = "guest";
      S.isGlobalAdmin = false;
      S.canWrite = true;
      ls.set(LS_USERNAME, S.username);
      ls.set("atolye-meid", S.meId);
    } else {
      ls.del(LS_USERNAME);
      ls.del("atolye-meid");
      S.meId = null;
      S.username = null;
      S.accountType = null;
      S.isGlobalAdmin = false;
      S.canWrite = false;
    }
  } catch (e) {
    warn("Logout failed:", e);
    toast("Oturum kapatılamadı. Tekrar deneyin.");
    return;
  }
  syncAdminButtons();
  ls.del("atolye-current-workshop");
  cleanupFirebaseListeners();
  S.notes = [];
  if (S.settingsUnsub) { S.settingsUnsub(); S.settingsUnsub = null; }
  if (S.globalWorkshopsUnsub) { S.globalWorkshopsUnsub(); S.globalWorkshopsUnsub = null; }
  if (S.lobbyUnsub) { S.lobbyUnsub(); S.lobbyUnsub = null; }
  S.workshops = [];
  S.currentWorkshop = null;
  S.settings = null;
  S.entered = false;
  S.welcomeShown = false;
  route();
  toast("Çıkış yapıldı.");
}

for (const id of ["btn-logout", "btn-logout-welcome", "btn-logout-lobby"]) {
  addSafeListener($(id), "click", logout, {}, "logout-" + id);
}

function setAccountFormMode(mode) {
  const isRegister = mode === "register";
  $("f-login").hidden = isRegister;
  $("f-register").hidden = !isRegister;
  $("auth-tab-login").classList.toggle("active", !isRegister);
  $("auth-tab-register").classList.toggle("active", isRegister);
  $("auth-tab-login").setAttribute("aria-selected", String(!isRegister));
  $("auth-tab-register").setAttribute("aria-selected", String(isRegister));
  if (isRegister) {
    $("rg-username").value = S.username || "";
    $("rg-email").focus();
  } else {
    $("lg-email").focus();
  }
}

function openAccountForm(mode) {
  show("s-login");
  setAccountFormMode(mode);
}

addSafeListener($("auth-tab-login"), "click", () => {
  setAccountFormMode("login");
});
addSafeListener($("auth-tab-register"), "click", () => {
  setAccountFormMode("register");
});
for (const id of ["btn-account-register-welcome", "btn-account-register-lobby"]) {
  addSafeListener($(id), "click", () => openAccountForm("register"));
}
for (const id of ["btn-account-login-welcome", "btn-account-login-lobby"]) {
  addSafeListener($(id), "click", () => openAccountForm("login"));
}
for (const button of document.querySelectorAll(".auth-cancel")) {
  addSafeListener(button, "click", route);
}

addSafeListener($("btn-change-username-welcome"), "click", async () => {
  try {
    const username = await S.user.changeUsername();
    S.username = username;
    ls.set(LS_USERNAME, username);
    $("welcome-username").textContent = username;
    if ($("lobby-username")) $("lobby-username").textContent = username;
    toast("Kullanıcı adınız değiştirildi.");
  } catch (e) {
    warn("Username change failed:", e);
    toast("Kullanıcı adı değiştirilemedi.");
  }
});
addSafeListener($("btn-change-username-lobby"), "click", async () => {
  try {
    const username = await S.user.changeUsername();
    S.username = username;
    ls.set(LS_USERNAME, username);
    $("lobby-username").textContent = username;
    toast("Kullanıcı adınız değiştirildi.");
  } catch (e) {
    warn("Username change failed:", e);
    toast("Kullanıcı adı değiştirilemedi.");
  }
});

/* Lobby event handlers */
addSafeListener($("btn-create-workshop"), "click", () => {
  const modal = $("create-workshop-modal");
  if (modal) {
    modal.showModal();
    setSafeTimeout(() => {
      const input = $("cw-game");
      if (input) input.focus();
    }, 100);
  }
});

addSafeListener($("btn-cancel-create"), "click", () => {
  const modal = $("create-workshop-modal");
  if (modal) modal.close();
});

addSafeListener($("f-create-workshop"), "submit", async e => {
  e.preventDefault();
  const gameName = $("cw-game").value.trim();
  const err = $("cw-err");
  if (!gameName) { err.textContent = "Atölye adı girin."; return; }
  try {
    const workshop = await createWorkshop(gameName);
    if (workshop) {
      const modal = $("create-workshop-modal");
      if (modal) modal.close();
      $("cw-game").value = "";
      toast("Atölye oluşturuldu!");
      renderLobby();
      // Auto-switch to new workshop
      await switchWorkshop(workshop.id);
      showApp();
    } else {
      err.textContent = "Atölye oluşturulamadı. Lütfen tekrar deneyin.";
    }
  } catch (e) {
    log("Workshop creation error:", e);
    const msg = e.message || (e.code ? "Kod: " + e.code : "bilinmiyor");
    err.textContent = "Kaydedilemedi: " + msg + ". Bağlantınızı kontrol edip tekrar deneyin.";
  }
});

addSafeListener($("btn-join-workshop"), "click", () => {
  openJoinWorkshopModal(null);
});

addSafeListener($("btn-cancel-join"), "click", () => {
  const modal = $("join-workshop-modal");
  if (modal) modal.close();
  selectedLobbyWorkshopId = null;
});

addSafeListener($("btn-refresh-lobby"), "click", () => {
  if (S.globalWorkshopsUnsub) {
    S.globalWorkshopsUnsub();
    S.globalWorkshopsUnsub = null;
  }
  loadGlobalWorkshops();
  toast("Lobi yenilendi!");
});

addSafeListener($("f-join-workshop"), "submit", async e => {
  e.preventDefault();
  const code = $("jw-code").value.trim();
  const err = $("jw-err");
  const targetWorkshopId = selectedLobbyWorkshopId;
  if (!code) { err.textContent = "Davet kodu girin."; return; }
  let workshop;
  try {
    workshop = await findWorkshopByInviteCode(code, targetWorkshopId);
  } catch (e) {
    warn("Invite lookup failed:", e);
    const msg = String(e.message || "");
    err.textContent = msg.includes("user_banned_global")
      ? "Sistemden yasaklandığınız için atölyelere katılamazsınız."
      : msg.includes("user_banned_workshop")
        ? "Bu atölyeden yasaklandığınız için katılamazsınız."
        : msg === "workshop_full"
          ? "Atölye dolu."
          : "Davet kodu doğrulanamadı. Bağlantınızı kontrol edip tekrar deneyin.";
    return;
  }
  if (!workshop) {
    err.textContent = targetWorkshopId
      ? "Bu atölye için davet kodu geçersiz."
      : "Geçersiz davet kodu.";
    return;
  }
  if (!await joinWorkshop(workshop.id)) return;
  const modal = $("join-workshop-modal");
  if (modal) modal.close();
  $("jw-code").value = "";
  selectedLobbyWorkshopId = null;
});

addSafeListener($("btn-open-lobby"), "click", () => {
  S.welcomeShown = true;
  showLobby();
});
if ($("btn-open-lobby-guest")) {
  addSafeListener($("btn-open-lobby-guest"), "click", () => {
    S.welcomeShown = true;
    showLobby();
  });
}

addSafeListener(document, "click", e => {
  if (e.target.classList.contains("modal-overlay") || e.target.classList.contains("modal-close")) {
    document.querySelectorAll("dialog.modal-overlay[open]").forEach(modal => modal.close());
  }
}, {}, 'modal-close-handler');

/* Landing page navigation & interactive examples */
const ldState = {
  tab: "active",
  notes: [
    { id: "d1", kind: "fikir", kindLabel: "Fikir", color: "var(--k-fikir)", author: "Deniz", when: "12 dk önce", title: "Gece feneri ışık mekaniği", body: "Fener yakıtı azaldıkça gölgeler uzasın ve düşmanlar yaklaşabilsin.", starred: false, status: "active", votes: { yes: 1, no: 0 }, myVote: null },
    { id: "d2", kind: "mekanik", kindLabel: "Mekanik", color: "var(--k-mekanik)", author: "Ece", when: "1 sa önce", title: "Zıplama tampon süresi", body: "Platform kenarından ayrıldıktan sonra 120 ms zıplama payı verelim.", starred: true, status: "active" },
    { id: "d3", kind: "hata", kindLabel: "Hata", color: "var(--k-hata)", author: "Deniz", when: "Dün", title: "Envanter açılınca karakter yürüyor", body: "Panel açıkken hareket girdileri kilitlenmeli; düzeltildi.", starred: false, status: "done" }
  ],
  pollChoice: null,
  pollBase: [
    { label: "Fener & Hançer", votes: 3 },
    { label: "Ağır Kılıç", votes: 1 },
    { label: "Uzun Yay", votes: 2 }
  ],
  phase: "prototip",
  phases: {
    prototip: {
      label: "Prototip",
      pct: 45,
      logs: [
        { ver: "v0.4", type: "Hata düzeltme", title: "Zıplama tampon süresi ayarlandı", body: "Platform kenarında takılma sorunu giderildi." },
        { ver: "v0.3", type: "Yeni özellik", title: "İlk mağara odası ve fener ışığı", body: "Dinamik gölge testi ve temel hareket eklendi." }
      ]
    },
    alfa: {
      label: "Alfa",
      pct: 70,
      logs: [
        { ver: "v0.7", type: "İçerik / hikâye", title: "İlk üç bölüm ve diyalog akışı", body: "Karakter konuşma ağacı tamamlandı." },
        { ver: "v0.6", type: "Denge / ayar", title: "Düşman hasar ve dayanıklılık tablosu", body: "İlk oynanış testine göre sayılar güncellendi." }
      ]
    },
    beta: {
      label: "Beta",
      pct: 90,
      logs: [
        { ver: "v0.9", type: "Görsel / ses", title: "Ortam sesleri ve final efektleri", body: "Adım sesleri ve mağara yankısı eklendi." },
        { ver: "v0.8", type: "Hata düzeltme", title: "Kayıt yükleme kararlılığı", body: "Farklı çözünürlüklerde arayüz hizalandı." }
      ]
    }
  }
};

function renderLandingNotes() {
  const box = $("ld-demo-notes");
  if (!box) return;
  const visible = ldState.notes.filter(n => {
    if (ldState.tab === "done") return n.status === "done";
    if (ldState.tab === "star") return n.status !== "done" && n.starred;
    return n.status !== "done" && !n.starred;
  });
  document.querySelectorAll("[data-ld-tab]").forEach(btn => {
    btn.setAttribute("aria-selected", String(btn.dataset.ldTab === ldState.tab));
  });
  if (!visible.length) {
    box.replaceChildren(h("div", { class: "ld-demo-empty" }, "Bu sekmede örnek not kalmadı. Diğer sekmelerden bir notu yıldızlayabilirsin."));
    return;
  }
  box.replaceChildren(...visible.map(n => {
    const starBtn = h("button", {
      type: "button",
      class: "ld-star-btn",
      "aria-pressed": String(n.starred),
      onclick: () => { n.starred = !n.starred; renderLandingNotes(); }
    }, n.starred ? "★ Yıldızlı" : "☆ Yıldızla");

    const voteRow = n.kind === "fikir" ? [
      h("button", {
        type: "button",
        class: "ld-vote-btn yes",
        "aria-pressed": String(n.myVote === "yes"),
        onclick: () => { n.myVote = n.myVote === "yes" ? null : "yes"; renderLandingNotes(); }
      }, "✓ Onayla (" + (n.votes.yes + (n.myVote === "yes" ? 1 : 0)) + ")"),
      h("button", {
        type: "button",
        class: "ld-vote-btn no",
        "aria-pressed": String(n.myVote === "no"),
        onclick: () => { n.myVote = n.myVote === "no" ? null : "no"; renderLandingNotes(); }
      }, "✕ Reddet (" + (n.votes.no + (n.myVote === "no" ? 1 : 0)) + ")")
    ] : [];

    return h("article", { class: "ld-demo-card" },
      h("div", { class: "ld-demo-card-top" },
        h("span", { class: "ld-demo-kmeta" },
          h("span", { class: "ld-dot", style: "background:" + n.color }),
          n.kindLabel + " · " + n.author + " · " + n.when
        ),
        n.status !== "done" ? starBtn : h("span", { class: "ld-demo-kmeta" }, "Tamamlandı")
      ),
      h("h3", { class: "ld-demo-title" }, n.title),
      h("p", { class: "ld-demo-body" }, n.body),
      voteRow.length ? h("div", { class: "ld-demo-actions" }, ...voteRow) : null
    );
  }));
}

function renderLandingPoll() {
  const wrap = $("ld-demo-poll");
  if (!wrap) return;
  const optsBox = wrap.querySelector(".ld-poll-opts");
  const foot = $("ld-demo-poll-foot");
  const totals = ldState.pollBase.map((o, i) => o.votes + (ldState.pollChoice === i ? 1 : 0));
  const sum = totals.reduce((a, b) => a + b, 0);
  optsBox.replaceChildren(...ldState.pollBase.map((o, i) => {
    const count = totals[i];
    const pct = sum ? Math.round((count * 100) / sum) : 0;
    return h("button", {
      type: "button",
      class: "ld-poll-opt",
      style: "--p:" + pct + "%",
      "aria-pressed": String(ldState.pollChoice === i),
      onclick: () => { ldState.pollChoice = ldState.pollChoice === i ? null : i; renderLandingPoll(); }
    },
      h("span", {}, (ldState.pollChoice === i ? "✓ " : "") + o.label),
      h("span", { class: "mono tabular-nums" }, count + " oy · %" + pct)
    );
  }));
  if (foot) {
    foot.textContent = sum + " oy kullanıldı · " + (ldState.pollChoice === null ? "Oy vermek için bir seçeneğe tıkla" : "Seçimini değiştirmek için tekrar tıkla");
  }
}

function renderLandingPhases() {
  const data = ldState.phases[ldState.phase];
  if (!data || !$("ld-rel-bar")) return;
  document.querySelectorAll("[data-ld-phase]").forEach(btn => {
    btn.setAttribute("aria-selected", String(btn.dataset.ldPhase === ldState.phase));
  });
  $("ld-rel-stage").textContent = data.label;
  $("ld-rel-pct").textContent = "%" + data.pct;
  $("ld-rel-bar").style.width = data.pct + "%";
  $("ld-rel-log").replaceChildren(...data.logs.map(item =>
    h("div", { class: "ld-rel-item" },
      h("strong", {}, item.ver + " · " + item.title),
      h("span", {}, item.type + " · " + item.body)
    )
  ));
}

function renderLandingDemos() {
  renderLandingNotes();
  renderLandingPoll();
  renderLandingPhases();
}

function enterFromLanding() {
  S.entered = true;
  if (S.meId) {
    S.welcomeShown = false;
    showWelcomeScreen();
  } else {
    openAccountForm("login");
  }
}

async function enterAsGuest() {
  const btn = $("btn-landing-guest");
  if (S.meId) {
    S.entered = true;
    S.welcomeShown = false;
    showWelcomeScreen();
    return;
  }
  if (btn) btn.disabled = true;
  try {
    if (S.user?.startGuestSession) {
      const username = await S.user.startGuestSession();
      const authUser = await S.user.me();
      S.meId = authUser?.id || generateUserId(username);
      S.username = username;
    } else {
      const username = typeof window.pickRandomGuestUsername === "function"
        ? window.pickRandomGuestUsername()
        : "Misafir-" + Math.floor(1000 + Math.random() * 9000);
      S.meId = generateUserId(username);
      S.username = username;
    }
    S.accountType = "guest";
    S.isGlobalAdmin = false;
    S.canWrite = true;
    ls.set(LS_USERNAME, S.username);
    ls.set("atolye-meid", S.meId);
    S.entered = true;
    S.welcomeShown = false;
    showWelcomeScreen();
  } catch (e) {
    warn("Guest session start failed:", e);
    toast("Misafir oturumu başlatılamadı. Tekrar deneyin.");
  } finally {
    if (btn) btn.disabled = false;
  }
}

for (const id of ["btn-landing-enter", "btn-landing-hero-enter", "btn-landing-footer-enter"]) {
  if ($(id)) addSafeListener($(id), "click", enterFromLanding, {}, id + "-click");
}
if ($("btn-landing-guest")) {
  addSafeListener($("btn-landing-guest"), "click", enterAsGuest, {}, "landing-guest-click");
}
if ($("btn-landing-register")) {
  addSafeListener($("btn-landing-register"), "click", () => {
    openAccountForm("register");
  }, {}, "landing-register-click");
}
if ($("btn-landing-login")) {
  addSafeListener($("btn-landing-login"), "click", () => {
    openAccountForm("register");
  }, {}, "landing-login-click");
}
document.querySelectorAll('#s-landing a[href^="#"]').forEach(link => {
  addSafeListener(link, "click", e => {
    const id = (link.getAttribute("href") || "").slice(1);
    const target = id ? $(id) : null;
    if (target) {
      e.preventDefault();
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, {}, "ld-anchor-" + (link.getAttribute("href") || ""));
});
document.querySelectorAll("[data-ld-tab]").forEach(btn => {
  addSafeListener(btn, "click", () => {
    ldState.tab = btn.dataset.ldTab;
    renderLandingNotes();
  }, {}, "ld-tab-" + btn.dataset.ldTab);
});
document.querySelectorAll("[data-ld-phase]").forEach(btn => {
  addSafeListener(btn, "click", () => {
    ldState.phase = btn.dataset.ldPhase;
    renderLandingPhases();
  }, {}, "ld-phase-" + btn.dataset.ldPhase);
});
if ($("ld-copy-demo")) {
  addSafeListener($("ld-copy-demo"), "click", () => {
    const code = $("ld-demo-code")?.textContent || "fener-48a2";
    const btn = $("ld-copy-demo");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    btn.textContent = "Kopyalandı ✓";
    setSafeTimeout(() => { btn.textContent = "Kopyala"; }, 1800);
  }, {}, "ld-copy-demo-click");
}

