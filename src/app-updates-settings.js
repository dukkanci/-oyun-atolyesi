/* ---------- game progress + release notes ---------- */
const UPD_TYPES = { ozellik: ["Yeni özellik", "gorev"], duzeltme: ["Hata düzeltme", "hata"], icerik: ["İçerik / hikâye", "hikaye"], denge: ["Denge / ayar", "mekanik"], gorsel: ["Görsel / ses", "sanat"], diger: ["Diğer", "fikir"] };
const PHASES = { fikir: "Fikir aşaması", prototip: "Prototip aşaması", alfa: "Alfa aşaması", beta: "Beta aşaması", yayin: "Yayın aşaması" };
const PHASE_ORDER = Object.keys(PHASES);
let lastProgressKey = null;
S.updates = []; S.updPrev = null; S.updSeen = Number(ls.get("atolye-upd-seen")) || 0;
S.jobs = []; S.jobsPrev = null;
function markUpdSeen() { S.updSeen = Date.now(); ls.set("atolye-upd-seen", String(S.updSeen)); }
function startJobs() {
  if (S.jobsUnsub || !S.db) return;
  S.jobsUnsub = S.db.collection("jobs").orderBy("at", "desc").limit(200).onSnapshot(snap => {
    const prev = S.jobsPrev;
    S.jobs = snap.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(j => typeof j.at === "number");
    const floor = typeof liveFloor === "function" ? liveFloor() : (S.liveSince || 0) - 120000;
    const fresh = prev ? S.jobs.filter(j => !prev.has(j.id) && j.a !== S.meId && j.at > floor) : [];
    S.jobsPrev = new Set(S.jobs.map(j => j.id));
    if (fresh.length) {
      playSound("new");
      render().then(() => notify({ job: true, by: fresh[0].a, text: "yeni görev eklendi", title: fresh[0].title }));
    } else render();
  }, () => {});
}
function startUpdates() {
  if (S.updUnsub || !S.db) return;
  S.updUnsub = S.db.collection("updates").orderBy("at", "desc").limit(200).onSnapshot(snap => {
    const prev = S.updPrev;
    S.updates = snap.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(u => typeof u.at === "number");
    const floor = typeof liveFloor === "function" ? liveFloor() : (S.liveSince || 0) - 120000;
    const fresh = prev ? S.updates.filter(u => !prev.has(u.id) && u.a !== S.meId && u.at > floor) : [];
    S.updPrev = new Set(S.updates.map(u => u.id));
    if (S.view === "upd" && !document.hidden) markUpdSeen();
    if (fresh.length) {
      playSound("new");
      render().then(() => notify({ upd: true, by: fresh[0].a, text: "guncelleme yayinladi", title: (fresh[0].ver ? fresh[0].ver + " · " : "") + fresh[0].title }));
    } else render();
  }, () => {});
  startBuilds();
}
/* ---------- game files: version history (newest = guncel, older ones stay) ---------- */
S.builds = []; S.buildPrev = null; S.buildDel = null; S.buildUploading = false;
const BUILD_MAX = 20 * 1024 * 1024, BUILD_FILES = 5;
function startBuilds() {
  if (S.buildUnsub || !S.db) return;
  S.buildUnsub = S.db.collection("builds").orderBy("at", "desc").limit(200).onSnapshot(snap => {
    const prev = S.buildPrev;
    S.builds = snap.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(b => typeof b.at === "number");
    const floor = typeof liveFloor === "function" ? liveFloor() : (S.liveSince || 0) - 120000;
    const fresh = prev ? S.builds.filter(b => !prev.has(b.id) && b.a !== S.meId && b.at > floor) : [];
    S.buildPrev = new Set(S.builds.map(b => b.id));
    if (fresh.length) {
      playSound("new");
      render().then(() => notify({ upd: true, by: fresh[0].a, text: "oyunun yeni sürümünü yükledi", title: fresh[0].ver + (fresh[0].note ? " · " + fresh[0].note : "") }));
    } else render();
  }, () => {});
}
function renderBuilds() {
  const list = $("build-list"); if (!list || !S.builds) return;
  $("bd-file").disabled = !S.assets;
  $("bd-submit").disabled = S.buildUploading;
  $("bd-submit").textContent = S.buildUploading ? "Yükleniyor…" : "Sürümü yükle";
  list.replaceChildren();
  if (!S.builds.length) list.append(h("div", { class: "empty" }, h("strong", {}, "Henüz oyun dosyası yok"),
    "Soldan oyunun güncel sürümünü yükle. Her yeni yükleme en üste \"güncel\" olarak gelir, eskiler aşağıda saklanır."));
  S.builds.forEach((b, i) => {
    const mine = b.a === S.meId && S.canWrite;
    const files = Array.isArray(b.files) ? b.files : [];
    const link = typeof b.link === "string" && /^https?:\/\//i.test(b.link) ? b.link : null;
    list.append(h("article", { class: "airun" + (i ? " old" : ""), style: "--uc:" + ucol(b.a) },
      h("div", { class: "airh" }, h("span", { class: "uver" }, b.ver || "sürüm"), i ? h("span", { class: "bold" }, "eski") : h("span", { class: "bcur" }, "güncel"),
        h("span", { class: "mt", style: "margin-left:auto" }, new Date(b.at).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" }))),
      b.note ? h("div", { class: "aians" }, b.note) : null,
      files.length || link ? h("div", { class: "mfiles", style: "width:100%" },
        files.map(fl => assetElement("a", fl.id, { class: "mfile", target: "_blank", rel: "noopener", download: fl.name || "dosya", title: "İndir" }, "href", "",
          h("span", { class: "fx" }, String(fl.name || "").split(".").pop().slice(0, 4) || "dosya"),
          h("span", { class: "fn" }, fl.name || "dosya"), h("span", { class: "fs" }, fmtSize(fl.size || 0)))),
        link ? h("a", { class: "mfile", href: link, target: "_blank", rel: "noopener noreferrer", title: "Bağlantıyı aç" },
          h("span", { class: "fx" }, "link"), h("span", { class: "fn" }, link.replace(/^https?:\/\//i, "")), h("span", { class: "fs" }, "dış bağlantı")) : null) : null,
      h("div", { class: "airh" }, avatar(b.a, "sm"), nameEl(b.a), h("span", { class: "mt" }, " · " + ago(b.at)),
        mine && S.buildDel !== b.id ? h("span", { class: "own", style: "margin-left:auto" },
          h("button", { type: "button", class: "del", onclick: () => { S.buildDel = b.id; renderBuilds(); } }, "sil")) : null),
      mine && S.buildDel === b.id ? h("div", { class: "confirm" }, h("span", {}, "Bu sürüm ve dosyaları silinsin mi?"),
        h("button", { class: "btn danger sm", type: "button", onclick: async () => {
          const cur = S.builds.find(x => x.id === b.id); if (!cur || cur.a !== S.meId) return;
          if (await write(() => S.db.doc("builds/" + b.id).delete())) {
            S.buildDel = null; toast("Sürüm silindi");
            if (S.assets) for (const fl of files) S.assets.delete(fl.id).catch(() => {});
          }
        } }, "Evet, sil"),
        h("button", { class: "btn ghost sm", type: "button", onclick: () => { S.buildDel = null; renderBuilds(); } }, "Vazgeç")) : null));
  });
}
addSafeListener($("f-build"), "submit", async e => {
  e.preventDefault();
  if (!S.meId || S.buildUploading) return;
  const err = $("bd-err"); err.textContent = "";
  const ver = $("bd-ver").value.trim().slice(0, 20), note = $("bd-note").value.trim().slice(0, 200);
  const link = $("bd-link").value.trim().slice(0, 500), picked = [...$("bd-file").files];
  if (!ver) { err.textContent = "Sürüm adını yaz (ör. v0.4)."; return; }
  if (!picked.length && !link) { err.textContent = "Bir dosya seç ya da bağlantı ekle."; return; }
  if (link && !/^https?:\/\//i.test(link)) { err.textContent = "Bağlantı http:// veya https:// ile başlamalı."; return; }
  if (picked.length && !S.assets) { err.textContent = "Dosya yüklemek için sayfanın sahibi seni Düzenleyici yapmalı. Şimdilik bağlantı ekleyebilirsin."; return; }
  if (picked.length > BUILD_FILES) { err.textContent = "Bir sürüme en fazla " + BUILD_FILES + " dosya eklenebilir."; return; }
  for (const f of picked) {
    const type = IMG_TYPES.includes(f.type) ? f.type : fileType(f);
    if (!type) { err.textContent = (f.name || "Dosya") + ": bu tür yüklenemiyor. Zip/exe gibi paketleri Drive veya itch.io'ya yükleyip bağlantısını ekle. Desteklenen: görsel, PDF, MP4/WEBM, TXT, MD, CSV, JSON."; return; }
    if (f.size > BUILD_MAX) { err.textContent = (f.name || "Dosya") + " çok büyük (" + fmtSize(f.size) + "). Dosya başına en fazla 20 MB yüklenebilir; büyük dosyalar için bağlantı ekle."; return; }
  }
  S.buildUploading = true; renderBuilds();
  const files = [];
  try {
    for (const f of picked) {
      const type = IMG_TYPES.includes(f.type) ? f.type : fileType(f);
      const r = await S.assets.upload(f, { type });
      files.push({ id: r.id, name: String(f.name || "dosya").slice(0, 120), type, size: f.size });
    }
  } catch (x) {
    const c = (x && x.code) || "";
    err.textContent = c === "unsupported_type" ? "Bu dosya türü yüklenemiyor. Zip/exe gibi paketler için bağlantı ekle."
      : c === "quota_or_state" ? "Dosya alanı dolu. Eski sürümlerden birini silip tekrar dene."
      : assetErr(x).replace("Görsel yüklenemedi", "Dosya yüklenemedi").replace("görsel yükleyemiyorsun", "dosya yükleyemiyorsun");
    for (const fl of files) S.assets.delete(fl.id).catch(() => {});
    S.buildUploading = false; renderBuilds(); return;
  }
  const doc = { a: S.meId, at: Date.now(), ver, note, files, link: link || "" };
  let ok = false;
  if (S.collabEnabled && S.yjsStore) {
    S.yjsStore.createBuild(doc);
    ok = true;
  } else {
    ok = await write(() => S.db.collection("builds").add(doc), err);
  }
  S.buildUploading = false;
  if (ok) {
    $("bd-ver").value = ""; $("bd-note").value = ""; $("bd-link").value = ""; $("bd-file").value = "";
    toast(ver + " güncel sürüm olarak yüklendi, ekibe bildirim gitti");
  } else for (const fl of files) S.assets.delete(fl.id).catch(() => {});
  renderBuilds();
});
function renderUpd() {
  const list = $("upd-list"); if (!list) return;
  renderBuilds();
  const unread = S.updates.filter(u => u.a !== S.meId && u.at > S.updSeen).length;
  $("n-upd").hidden = !unread || S.view === "upd"; $("n-upd").textContent = unread;
  const p = (S.settings && S.settings.progress) || {};
  const curPhase = PHASES[p.phase] ? p.phase : "fikir";
  const pct = Math.max(0, Math.min(100, Number(p.pct) || 0));
  $("upd-bar").style.width = pct + "%";
  if (document.activeElement !== $("upd-pct")) { $("upd-pct").value = pct; $("upd-pctv").textContent = "%" + pct; }
  if (document.activeElement !== $("upd-phase")) $("upd-phase").value = curPhase;
  const curI = PHASE_ORDER.indexOf(curPhase);
  for (const o of $("upd-phase").options) { const i = PHASE_ORDER.indexOf(o.value); o.disabled = i > curI + 1 || (i === curI + 1 && pct < 100); }
  const stepsEl = $("upd-phase-steps");
  if (stepsEl) {
    stepsEl.replaceChildren();
    PHASE_ORDER.forEach((key, idx) => {
      const done = idx < curI || (idx === curI && pct >= 100);
      const active = idx === curI;
      if (idx > 0) stepsEl.append(h("span", { class: "ps-arrow", "aria-hidden": "true" }, "→"));
      stepsEl.append(h("span", { class: "ps-item" + (done ? " done" : active ? " active" : "") },
        done ? "✓ " : "", PHASES[key]));
    });
  }
  $("upd-pmeta").textContent = p.at ? PHASES[curPhase] + " · %" + pct + " · son güncelleyen " + who(p.by) + ", " + ago(p.at) : "Henüz durum girilmedi. Aşamayı ve yüzdeyi seç, herkes görsün.";
  const curKey = curPhase + ":" + pct;
  if (p.at) {
    if (lastProgressKey !== null && pct >= 100 && lastProgressKey !== curKey) {
      lastProgressKey = curKey;
      showPhaseCelebration(curPhase);
    } else if (lastProgressKey === null || pct < 100) {
      lastProgressKey = curKey;
    }
  }
  list.replaceChildren();
  if (!S.updates.length) list.append(h("div", { class: "empty" }, h("strong", {}, "Henüz güncelleme notu yok"),
    "Oyunda bir şey değiştiğinde soldan not ekle: sürüm, ne eklendi, ne düzeltildi. Ekip buradan takip eder."));
  for (const u of S.updates) {
    const t = UPD_TYPES[u.type] || UPD_TYPES.diger;
    const mine = u.a === S.meId && S.canWrite;
    let del = null;
    if (mine && !(S.updEdit && S.updEdit.id === u.id) && S.updDel !== u.id) {
      del = h("span", { class: "own", style: "margin-left:auto" },
        h("button", { type: "button", onclick: () => { S.updEdit = { id: u.id, ver: u.ver || "", title: u.title || "", body: u.body || "" }; S.updDel = null; renderUpd(); if ($("ue-title")) $("ue-title").focus(); } }, "düzenle"),
        h("button", { type: "button", class: "del", onclick: () => { S.updDel = u.id; S.updEdit = null; renderUpd(); } }, "sil"));
    }
    if (mine && S.updEdit && S.updEdit.id === u.id) { list.append(updEditForm(u)); continue; }
    list.append(h("article", { class: "airun", style: "--uc:" + ucol(u.a) },
      h("div", { class: "airh" }, u.ver ? h("span", { class: "uver" }, u.ver) : null, h("span", { class: "tag", style: kindVars(t[1]) }, t[0]),
        typeof u.pct === "number" ? h("span", { class: "mt" }, "oyun %" + u.pct) : null,
        h("span", { class: "mt", style: "margin-left:auto" }, new Date(u.at).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" }))),
      h("h3", { class: "utitle" }, u.title),
      u.body ? h("div", { class: "aians" }, mdLite(u.body)) : null,
      h("div", { class: "airh" }, avatar(u.a, "sm"), nameEl(u.a), h("span", { class: "mt" }, " · " + ago(u.at) + (u.ed ? " · düzenlendi" : "")), del),
      mine && S.updDel === u.id ? h("div", { class: "confirm" }, h("span", {}, "Bu güncelleme notu silinsin mi?"),
        h("button", { class: "btn danger sm", type: "button", onclick: async () => {
          const cur = S.updates.find(x => x.id === u.id); if (!cur || cur.a !== S.meId) return;
          if (await write(() => S.db.doc("updates/" + u.id).delete())) { S.updDel = null; toast("Güncelleme notu silindi"); }
        } }, "Evet, sil"),
        h("button", { class: "btn ghost sm", type: "button", onclick: () => { S.updDel = null; renderUpd(); } }, "Vazgeç")) : null));
  }
}
function updEditForm(u) {
  const e = S.updEdit, foc = document.activeElement && document.activeElement.id;
  const verIn = h("input", { class: "field", id: "ue-ver", value: e.ver, maxlength: "20", placeholder: "Sürüm (ör. v0.3)", "aria-label": "Sürüm" });
  const titleIn = h("input", { class: "field", id: "ue-title", value: e.title, maxlength: "120", placeholder: "Başlık", "aria-label": "Başlık" });
  const bodyIn = h("textarea", { class: "field", id: "ue-body", rows: "5", placeholder: "Ne değişti?", "aria-label": "Açıklama" });
  bodyIn.value = e.body;
  addSafeListener(verIn, "input", () => { e.ver = verIn.value; }, {}, 'upd-edit-ver-input');
  addSafeListener(titleIn, "input", () => { e.title = titleIn.value; }, {}, 'upd-edit-title-input');
  addSafeListener(bodyIn, "input", () => { e.body = bodyIn.value; }, {}, 'upd-edit-body-input');
  const err = h("p", { class: "err" });
  const save = async () => {
    const title = e.title.trim(); if (!title) { err.textContent = "Başlık boş olamaz."; return; }
    const cur = S.updates.find(x => x.id === u.id); if (!cur || cur.a !== S.meId) { S.updEdit = null; renderUpd(); return; }
    if (await write(() => S.db.doc("updates/" + u.id).update({ ver: e.ver.trim(), title, body: e.body.trim(), ed: Date.now() }), err)) { S.updEdit = null; renderUpd(); toast("Güncelleme notu düzenlendi"); }
  };
  const box = h("article", { class: "airun", style: "--uc:" + ucol(u.a) + ";display:grid;gap:8px" },
    h("div", { class: "airh" }, h("strong", {}, "Güncelleme notunu düzenle")),
    verIn, titleIn, bodyIn, err,
    h("div", { class: "actions" },
      h("button", { class: "btn primary sm", type: "button", onclick: save }, "Kaydet"),
      h("button", { class: "btn ghost sm", type: "button", onclick: () => { S.updEdit = null; renderUpd(); } }, "Vazgeç")));
  if (foc && /^ue-/.test(foc)) setSafeTimeout(() => { const el = $(foc); if (el) el.focus(); }, 0);
  return box;
}
function closePhaseCelebration() {
  const modal = $("phase-celebration");
  if (modal) modal.hidden = true;
}
function showPhaseCelebration(phaseKey) {
  const modal = $("phase-celebration");
  if (!modal || !PHASES[phaseKey]) return;
  const label = PHASES[phaseKey];
  const idx = PHASE_ORDER.indexOf(phaseKey);
  const nextKey = idx >= 0 && idx < PHASE_ORDER.length - 1 ? PHASE_ORDER[idx + 1] : null;
  const badge = $("pc-badge");
  if (badge) badge.textContent = nextKey ? "🎉" : "🏆";
  const title = $("pc-title");
  if (title) title.textContent = "Tebrikler! " + label + "nı tamamladın!";
  const sub = $("pc-sub");
  if (sub) {
    sub.textContent = nextKey
      ? "Harika iş çıkardın! Şimdi " + PHASES[nextKey] + "na geçmeye hazırsın."
      : "Büyük başarı! Oyunun tüm aşamalarını tamamladın ve yayına hazır!";
  }
  const conf = $("pc-confetti");
  if (conf) {
    conf.replaceChildren();
    const colors = ["#f2b705", "#2a9d8f", "#e76f51", "#457b9d", "#e63946", "#8ab17d"];
    for (let i = 0; i < 24; i++) {
      const piece = h("i", {
        class: "pc-piece",
        style: `left:${(i * 4.2 + (i % 3) * 1.4).toFixed(1)}%;background:${colors[i % colors.length]};animation-delay:${(i % 8) * 0.08}s;--dx:${((i % 2 ? 1 : -1) * (12 + (i % 5) * 9))}px;--rot:${(i % 2 ? 1 : -1) * (180 + (i % 4) * 90)}deg`
      });
      conf.append(piece);
    }
  }
  const actions = $("pc-actions");
  if (actions) {
    actions.replaceChildren();
    if (nextKey) {
      actions.append(
        h("button", {
          class: "btn primary",
          type: "button",
          onclick: () => {
            closePhaseCelebration();
            saveProgress({ phase: nextKey, pct: 0 });
          }
        }, PHASES[nextKey] + "na geç →"),
        h("button", { class: "btn ghost", type: "button", onclick: closePhaseCelebration }, "Burada kal")
      );
    } else {
      actions.append(h("button", { class: "btn primary", type: "button", onclick: closePhaseCelebration }, "Harika!"));
    }
  }
  modal.hidden = false;
  if (typeof playSound === "function") playSound("done");
}
if ($("pc-backdrop")) addSafeListener($("pc-backdrop"), "click", closePhaseCelebration, {}, "pc-backdrop-click");
addSafeListener(document, "keydown", e => {
  const modal = $("phase-celebration");
  if (e.key === "Escape" && modal && !modal.hidden) closePhaseCelebration();
}, {}, "pc-escape-close");
async function saveProgress(patch) {
  const prev = (S.settings && S.settings.progress) || {};
  const prevPhase = PHASES[prev.phase] ? prev.phase : "fikir";
  const prevPct = Number(prev.pct) || 0;
  const next = Object.assign({ phase: "fikir", pct: 0 }, prev, patch, { at: Date.now(), by: S.meId });
  if (!PHASES[next.phase]) next.phase = "fikir";
  next.pct = Math.max(0, Math.min(100, Number(next.pct) || 0));
  if (await write(() => S.db.doc("team/settings").update({ progress: next }))) {
    const completed = next.pct >= 100 && (prevPhase !== next.phase || prevPct < 100);
    lastProgressKey = next.phase + ":" + next.pct;
    S.settings = Object.assign({}, S.settings || {}, { progress: next });
    renderUpd();
    if (completed) showPhaseCelebration(next.phase);
    else toast("Oyunun durumu güncellendi");
  }
}
addSafeListener($("upd-pct"), "input", e => { $("upd-pctv").textContent = "%" + e.target.value; $("upd-bar").style.width = e.target.value + "%"; }, {}, 'upd-pct-input');
addSafeListener($("upd-pct"), "change", e => saveProgress({ pct: Number(e.target.value) }), {}, 'upd-pct-change');
addSafeListener($("upd-phase"), "change", e => {
  const p = (S.settings && S.settings.progress) || {};
  const cur = PHASES[p.phase] ? p.phase : "fikir", pct = Number(p.pct) || 0;
  const from = PHASE_ORDER.indexOf(cur), to = PHASE_ORDER.indexOf(e.target.value);
  if (to > from + 1) { e.target.value = cur; toast("Aşamalar sırayla geçilir, aradaki aşamayı atlayamazsın."); return; }
  if (to === from + 1 && pct < 100) { e.target.value = cur; toast("Bu aşama henüz %" + pct + ". Önce %100 tamamla, sonra sonraki aşamaya geçebilirsin."); return; }
  saveProgress(to === from + 1 ? { phase: e.target.value, pct: 0 } : { phase: e.target.value });
});
addSafeListener($("f-upd"), "submit", async e => {
  e.preventDefault();
  const title = $("upd-title").value.trim(); if (!title || !S.meId) return;
  const p = (S.settings && S.settings.progress) || {};
  const doc = { a: S.meId, at: Date.now(), ver: $("upd-ver").value.trim().slice(0, 20), type: $("upd-type").value, title: title.slice(0, 120),
    body: $("upd-body").value.trim().slice(0, 8000), pct: Math.max(0, Math.min(100, Number(p.pct) || 0)) };
  let ok = false;
  if (S.collabEnabled && S.yjsStore) {
    S.yjsStore.createUpdate(doc);
    ok = true;
  } else {
    ok = await write(() => S.db.collection("updates").add(doc), $("upd-err"));
  }
  if (ok) {
    $("upd-title").value = ""; $("upd-body").value = ""; toast("Güncelleme yayınlandı, ekibe bildirim gitti");
  }
});

/* ---------- settings ---------- */
// Every workshop has an invite token; entering from the public lobby requires it.

function isWorkshopCreator(workshop) {
  if (!workshop || !S.meId) return false;
  return workshop.createdBy === S.meId || workshop.isCreator === true;
}

function canManageInviteCode(workshop) {
  return isWorkshopCreator(workshop) || S.isGlobalAdmin === true;
}

function showInviteCustomError(msg) {
  const errEl = $("inv-custom-err");
  if (!errEl) return;
  errEl.textContent = msg || "";
  errEl.hidden = !msg;
}

function validateCustomInviteCode(raw) {
  const code = String(raw || "").trim().toLowerCase();
  if (code.length !== 12) {
    return { ok: false, code, error: "Davet kodu tam 12 haneli olmalıdır." };
  }
  if (!/^[a-z0-9]{12}$/.test(code)) {
    return { ok: false, code, error: "Davet kodu yalnızca İngilizce harf (a-z) ve rakam (0-9) içerebilir." };
  }
  return { ok: true, code, error: "" };
}

function syncInviteSettings(workshop) {
  const current = workshop || S.workshops.find(item => item.id === S.currentWorkshop && !item.isDeleted);
  const valEl = $("inv-link-value");
  if (valEl) valEl.textContent = current?.inviteToken || "";
  const canEdit = canManageInviteCode(current);
  const genBtn = $("btn-generate-invite");
  const customWrap = $("inv-custom-wrap");
  const nonCreatorHint = $("inv-noncreator-hint");
  if (genBtn) genBtn.hidden = !canEdit;
  if (customWrap) customWrap.hidden = !canEdit;
  if (nonCreatorHint) nonCreatorHint.hidden = !current || canEdit;
  showInviteCustomError("");
}

function mapInviteUpdateError(err) {
  const msg = String(err?.message || err || "");
  if (msg.includes("only_creator_can_change_invite")) return "Davet kodunu yalnızca atölye kurucusu değiştirebilir.";
  if (msg.includes("invite_code_already_used")) return "Bu davet kodu başka bir atölyede kullanılıyor. Farklı bir kod deneyin.";
  if (msg.includes("invalid_invite_code_format")) return "Davet kodu yalnızca harf ve rakam içeren tam 12 haneli olmalıdır.";
  return "";
}

async function updateWorkshopInviteCode(newCode, successMsg) {
  const workshop = S.workshops.find(w => w.id === S.currentWorkshop && !w.isDeleted);
  if (!workshop) { toast("Önce bir atölye açın."); return false; }
  if (!canManageInviteCode(workshop)) {
    const msg = "Davet kodunu yalnızca atölye kurucusu değiştirebilir.";
    showInviteCustomError(msg);
    toast(msg);
    return false;
  }
  const checked = validateCustomInviteCode(newCode);
  if (!checked.ok) {
    showInviteCustomError(checked.error);
    toast(checked.error);
    return false;
  }
  const code = checked.code;
  showInviteCustomError("");

  if (S.db && S.db.collection) {
    try {
      const existing = await S.db.collection("workshops").where("inviteToken", "==", code).get();
      const taken = existing && Array.isArray(existing.docs) && existing.docs.some(doc => {
        if (doc.id === workshop.id) return false;
        const data = typeof doc.data === "function" ? doc.data() : null;
        return !(data && data.isDeleted);
      });
      if (taken) {
        const msg = "Bu davet kodu başka bir atölyede kullanılıyor. Farklı bir kod deneyin.";
        showInviteCustomError(msg);
        toast(msg);
        return false;
      }
    } catch (e) {
      warn("Invite uniqueness pre-check failed:", e);
    }
  }

  let saved = false;
  try {
    await S.db.collection("workshops").doc(workshop.id).update({ inviteToken: code });
    saved = true;
  } catch (e) {
    const mapped = mapInviteUpdateError(e);
    const msg = mapped || "Davet kodu kaydedilemedi. Bağlantınızı kontrol edip tekrar deneyin.";
    showInviteCustomError(msg);
    toast(msg);
    warn("Invite update failed:", e);
    return false;
  }
  if (!saved) return false;
  workshop.inviteToken = code;
  const valEl = $("inv-link-value");
  if (valEl) valEl.textContent = code;
  const customIn = $("inv-custom-input");
  if (customIn) customIn.value = "";
  toast(successMsg || "Davet kodu güncellendi.");
  return true;
}

addSafeListener($("btn-settings"), "click", () => {
  const pop = $("pop-settings"); pop.hidden = !pop.hidden;
  $("btn-settings").setAttribute("aria-expanded", String(!pop.hidden));
  if (!pop.hidden) {
    syncInviteSettings();
  }
}, {}, 'btn-settings-click');
addSafeListener(document, "click", e => {
  if (!e.target.closest(".menu")) { $("pop-settings").hidden = true; $("btn-settings").setAttribute("aria-expanded", "false"); }
}, {}, 'settings-close-outside');
addSafeListener($("f-game"), "submit", async e => {
  e.preventDefault();
  if (await write(() => S.db.doc("team/settings").update({ game: $("st-game").value.trim() }))) toast("Oyun adi kaydedildi");
}, {}, 'f-game-submit');

addSafeListener($("btn-generate-invite"), "click", async () => {
  const inviteToken = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  await updateWorkshopInviteCode(inviteToken, "Yeni rastgele davet kodu oluşturuldu.");
}, {}, 'generate-invite');
if ($("btn-save-invite")) {
  addSafeListener($("btn-save-invite"), "click", async () => {
    const input = $("inv-custom-input");
    await updateWorkshopInviteCode(input ? input.value : "", "Özel davet kodu kaydedildi.");
  }, {}, 'save-custom-invite');
}
if ($("inv-custom-input")) {
  addSafeListener($("inv-custom-input"), "input", () => {
    showInviteCustomError("");
  }, {}, 'custom-invite-input');
  addSafeListener($("inv-custom-input"), "keydown", async e => {
    if (e.key === "Enter") {
      e.preventDefault();
      await updateWorkshopInviteCode(e.target.value, "Özel davet kodu kaydedildi.");
    }
  }, {}, 'custom-invite-keydown');
}
addSafeListener($("btn-copy-invite"), "click", async () => {
  const inviteToken = $("inv-link-value").textContent.trim();
  if (!inviteToken) { toast("Önce davet kodu oluşturun."); return; }
  try {
    await navigator.clipboard.writeText(inviteToken);
    toast("Davet kodu kopyalandı.");
  } catch (e) {
    warn("Invite copy failed:", e);
    toast("Kod kopyalanamadı. Kodu seçip kopyalayın.");
  }
}, {}, 'copy-invite');
addSafeListener($("btn-apply-invite"), "click", async () => {
  const input = $("invite-code-input");
  const code = input.value.trim();
  let workshop;
  try {
    workshop = await findWorkshopByInviteCode(code);
  } catch (e) {
    warn("Invite lookup failed:", e);
    toast("Davet kodu doğrulanamadı. Bağlantınızı kontrol edip tekrar deneyin.");
    return;
  }
  if (!workshop) { toast("Geçersiz davet kodu."); return; }
  if (!await joinWorkshop(workshop.id)) return;
  input.value = "";
  $("pop-settings").hidden = true;
}, {}, 'apply-invite');

/* collaborative mode toggle */
addSafeListener($("collab-toggle"), "change", async () => {
  const enabled = $("collab-toggle").checked;
  const collabSettings = $("collab-settings");
  const collabHint = $("collab-hint");

  if (enabled) {
    // Check if user is workshop owner or global admin
    if (!S.isAdmin && !S.isGlobalAdmin) {
      toast("Sadece atölye sahibi veya yönetici işbirlikli modu açabilir.");
      $("collab-toggle").checked = false;
      return;
    }
    collabSettings.classList.add("enabled");
    if (collabHint) collabHint.textContent = "İşbirlikli mod aktif. Tüm üyeler aynı anda düzenleyebilir.";
  } else {
    collabSettings.classList.remove("enabled");
    if (collabHint) collabHint.textContent = "Açıldığında bu atölyedeki herkes aynı anda notları, sohbeti ve güncellemeleri düzenleyebilir. Değişiklikler anlık senkronize olur.";
  }

  // Update settings in yjsStore or Firebase
  if (S.collabEnabled && S.yjsStore) {
    S.yjsStore.updateSettings({ collabEnabled: enabled });
  } else if (S.db && S.settings) {
    await write(() => S.db.doc("team/settings").update({ collabEnabled: enabled }));
  }
}, {}, 'collab-toggle-change');

// Kullanıcı Listesi butonu - event delegation ile (buton DOM'da olmasa bile çalışır)
addSafeListener(document, "click", e => {
  if (e.target.closest("#btn-user-list")) showUserListModal();
}, {}, 'btn-user-list-delegate');

function showUserListModal() {
  const workshop = S.workshops.find(item => item.id === S.currentWorkshop);
  const members = workshop && workshop.members || {};
  const isCreator = isWorkshopCreator(workshop);
  const isAdmin = S.isGlobalAdmin === true;
  const canRemove = isCreator || isAdmin;
  const users = Object.keys(members).map(id => ({
    id,
    name: id === S.meId
      ? S.username || "Sen"
      : S.profiles[id]?.name || "Arkadaşın " + String(id).slice(0, 8),
    isCurrent: id === S.meId,
    isCreator: !!workshop && workshop.createdBy === id
  }));

  const existing = document.getElementById("user-list-modal");
  if (existing) existing.remove();

  const body = h("div", { class: "modal-body" });
  if (users.length === 0) {
    body.append(h("p", { class: "empty" }, "Atölye üyesi bulunamadı."));
  } else {
    for (const u of users) {
      const actions = h("div", { class: "user-item-actions" });
      if (canRemove && !u.isCurrent) {
        actions.append(h("button", {
          class: "btn danger btn-sm user-remove",
          type: "button",
          title: "Kullanıcıyı çıkar",
          onclick: async e => {
            const btn = e.currentTarget;
            const confirmed = await appConfirm("Bu kullanıcıyı atölyeden çıkarmak istediğinizden emin misiniz?", {
              title: "Kullanıcıyı Çıkar",
              confirmText: "Çıkar",
              danger: true
            });
            if (!confirmed) return;
            btn.disabled = true;
            if (await removeWorkshopMember(u.id)) {
              closeModal();
              showUserListModal();
            } else {
              btn.disabled = false;
            }
          }
        }, "Çıkar"));
      }
      if (isAdmin && !u.isCurrent) {
        actions.append(h("button", {
          class: "btn danger btn-sm",
          type: "button",
          title: "Bu lobiden yasakla",
          onclick: async e => {
            const btn = e.currentTarget;
            const ok = await appConfirm(`${u.name} kullanıcısı bu atölyeden yasaklansın mı? Tekrar katılamaz.`, {
              title: "Lobiden Yasakla",
              confirmText: "Yasakla",
              danger: true
            });
            if (!ok) return;
            btn.disabled = true;
            if (await banUserAsAdmin(u.id, S.currentWorkshop, "Yönetici tarafından yasaklandı")) {
              closeModal();
              showUserListModal();
            } else {
              btn.disabled = false;
            }
          }
        }, "Yasakla"));
        actions.append(h("button", {
          class: "btn danger btn-sm",
          type: "button",
          title: "Tüm atölyelerden yasakla",
          onclick: async e => {
            const btn = e.currentTarget;
            const ok = await appConfirm(`${u.name} kullanıcısı TÜM atölyelerden yasaklansın mı?`, {
              title: "Genel Yasakla",
              confirmText: "Genel Yasakla",
              danger: true
            });
            if (!ok) return;
            btn.disabled = true;
            if (await banUserAsAdmin(u.id, null, "Yönetici tarafından genel olarak yasaklandı")) {
              closeModal();
              showUserListModal();
            } else {
              btn.disabled = false;
            }
          }
        }, "Genel Yasakla"));
      }
      body.append(h("div", { class: "user-item", "data-id": u.id },
        h("div", { class: "user-item-info" },
          h("span", { class: "user-name" }, u.name + (u.isCurrent ? " (Sen)" : "")),
          u.isCreator ? h("span", { class: "admin-badge creator" }, "Kurucu") : null
        ),
        actions
      ));
    }
  }

  const closeBtn = h("button", { class: "modal-close", type: "button", "aria-label": "Kapat" }, "×");
  const modal = h("dialog", { id: "user-list-modal", class: "modal-overlay", "aria-label": "Kullanıcı Listesi" },
    h("div", { class: "modal" },
      h("div", { class: "modal-header" },
        h("h3", {}, "Kullanıcı Listesi"),
        closeBtn
      ),
      body
    )
  );

  document.body.appendChild(modal);
  if (typeof modal.showModal === "function") modal.showModal();
  else modal.setAttribute("open", "");

  const closeModal = () => {
    if (modal.open && typeof modal.close === "function") modal.close();
    modal.remove();
    clearListeners('modal-close-btn');
    clearListeners('modal-close-overlay');
    clearListeners('user-list-esc');
  };

  addSafeListener(closeBtn, "click", closeModal, {}, 'modal-close-btn');
  addSafeListener(modal, "click", e => { if (e.target === modal) closeModal(); }, {}, 'modal-close-overlay');
  addSafeListener(modal, "cancel", e => { e.preventDefault(); closeModal(); }, {}, 'user-list-esc');
}

async function removeWorkshopMember(userId, workshopIdOverride) {
  try {
    const targetWsId = workshopIdOverride || S.currentWorkshop;
    const workshop = S.workshops.find(item => item.id === targetWsId);
    const allowed = !!workshop && (isWorkshopCreator(workshop) || S.isGlobalAdmin === true);
    if (!allowed || userId === S.meId) {
      throw new Error("Yalnızca atölye kurucusu veya yönetici diğer üyeleri çıkarabilir.");
    }

    let updatedData;
    if (S.db && S.db.removeWorkshopMember) {
      const result = await S.db.removeWorkshopMember(targetWsId, userId);
      if (!result || !result.data) throw new Error("Atölye üyesi çıkarılamadı; atölye bulunamadı.");
      updatedData = result.data;
    } else {
      const members = { ...(workshop.members || {}) };
      if (!members[userId]) throw new Error("Atölye üyesi bulunamadı.");
      delete members[userId];
      updatedData = {
        members: members,
        memberCount: Object.keys(members).length,
        updatedAt: Date.now()
      };
      if (S.db && S.db.doc) {
        await S.db.doc("workshops/" + targetWsId).update({
          members: updatedData.members,
          memberCount: updatedData.memberCount,
          updatedAt: updatedData.updatedAt
        });
      }
    }

    Object.assign(workshop, updatedData);
    if (typeof saveGlobalWorkshops === "function" && (!S.db || !S.db.removeWorkshopMember)) {
      saveGlobalWorkshops(S.workshops);
    }
    if (targetWsId === S.currentWorkshop) delete S.profiles[userId];
    renderLobby();
    toast("Kullanıcı atölyeden çıkarıldı.");
    return true;
  } catch (e) {
    error("Atölye üyesi çıkarma hatası:", e);
    toast("Kullanıcı çıkarılamadı: " + e.message);
    return false;
  }
}

/* ---------- Admin login & moderation panel ---------- */
const LS_LOCAL_BANS = "atolye-banned-users";
let adminSelectedWorkshopId = null;
let adminActiveTab = "lobbies";

function isSupabaseModeActive() {
  return Boolean(window.supabaseClient);
}

function loadLocalBans() {
  try {
    const raw = ls.get(LS_LOCAL_BANS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function saveLocalBans(bans) {
  try { ls.set(LS_LOCAL_BANS, JSON.stringify(bans)); } catch (e) {}
}

function getLocalBanForUser(userId, workshopId) {
  if (!userId) return null;
  const bans = loadLocalBans();
  const globalBan = bans.find(b => b.userId === userId && !b.workshopId);
  if (globalBan) return { banned: true, scope: "global", workshopId: null, reason: globalBan.reason || "" };
  if (workshopId) {
    const wsBan = bans.find(b => b.userId === userId && b.workshopId === workshopId);
    if (wsBan) return { banned: true, scope: "workshop", workshopId, reason: wsBan.reason || "" };
  }
  return { banned: false };
}

async function checkUserBanned(userId, workshopId) {
  if (S.db && typeof S.db.getMyBanStatus === "function" && userId === S.meId) {
    try {
      const status = await S.db.getMyBanStatus(workshopId || null);
      if (status && status.banned) return status;
    } catch (e) {
      warn("Ban status check failed:", e);
    }
  }
  return getLocalBanForUser(userId, workshopId);
}

async function clearLocalAdminSession() {
  const token = S.adminBearerToken;
  S.adminBearerToken = null;
  if (token) {
    try {
      await fetch("/api/admin/logout", {
        method: "POST",
        headers: { Authorization: "Bearer " + token }
      });
    } catch (e) { /* ignore network errors during logout */ }
  }
}

async function verifyLocalAdminSession() {
  if (!S.adminBearerToken) return isSupabaseModeActive() && S.isGlobalAdmin === true;
  try {
    const res = await fetch("/api/admin/status", {
      headers: { Authorization: "Bearer " + S.adminBearerToken },
      cache: "no-store"
    });
    if (!res.ok) return false;
    const data = await res.json();
    if (!data.authenticated) {
      S.adminBearerToken = null;
      S.isGlobalAdmin = false;
      if (typeof syncAdminButtons === "function") syncAdminButtons();
      return false;
    }
    return true;
  } catch (e) {
    return false;
  }
}

async function banUserAsAdmin(userId, workshopId, reason) {
  if (S.isGlobalAdmin !== true) {
    toast("Bu işlem için yönetici yetkisi gereklidir.");
    return false;
  }
  const cleanUid = String(userId || "").trim();
  const cleanWsId = workshopId ? String(workshopId).trim() : null;
  const cleanReason = String(reason || "").trim().slice(0, 240);
  if (!cleanUid) { toast("Kullanıcı kimliği (ID) gerekli."); return false; }
  if (cleanUid === S.meId) { toast("Kendinizi yasaklayamazsınız."); return false; }

  try {
    if (S.db && typeof S.db.banUserAsAdmin === "function") {
      await S.db.banUserAsAdmin(cleanUid, cleanWsId, cleanReason);
    } else {
      if (!await verifyLocalAdminSession()) {
        toast("Yönetici oturumunuz sona erdi. Tekrar giriş yapın.");
        return false;
      }
      const bans = loadLocalBans().filter(b => !(b.userId === cleanUid && (b.workshopId || null) === cleanWsId));
      const ws = cleanWsId ? S.workshops.find(w => w.id === cleanWsId) : null;
      bans.unshift({
        userId: cleanUid,
        username: S.profiles[cleanUid]?.name || cleanUid.slice(0, 8),
        workshopId: cleanWsId,
        workshopName: ws ? ws.game : (cleanWsId || null),
        reason: cleanReason,
        createdAt: Date.now()
      });
      saveLocalBans(bans);
    }

    // Update local workshops membership immediately
    for (const ws of S.workshops) {
      if (ws.isDeleted) continue;
      if (!cleanWsId || ws.id === cleanWsId) {
        if (ws.members && ws.members[cleanUid]) {
          const next = { ...ws.members };
          delete next[cleanUid];
          ws.members = next;
          ws.memberCount = Object.keys(next).length;
          ws.updatedAt = Date.now();
        }
      }
    }
    if (!isSupabaseModeActive() && typeof saveGlobalWorkshops === "function") {
      saveGlobalWorkshops(S.workshops);
    }
    if (cleanWsId === S.currentWorkshop || !cleanWsId) delete S.profiles[cleanUid];
    renderLobby();
    toast(cleanWsId ? "Kullanıcı bu lobiden yasaklandı." : "Kullanıcı tüm lobilerden yasaklandı.");
    return true;
  } catch (e) {
    warn("Admin ban failed:", e);
    toast("Yasaklama başarısız: " + (e.message || e));
    return false;
  }
}

async function unbanUserAsAdmin(userId, workshopId) {
  if (S.isGlobalAdmin !== true) {
    toast("Bu işlem için yönetici yetkisi gereklidir.");
    return false;
  }
  const cleanUid = String(userId || "").trim();
  const cleanWsId = workshopId ? String(workshopId).trim() : null;
  try {
    if (S.db && typeof S.db.unbanUserAsAdmin === "function") {
      await S.db.unbanUserAsAdmin(cleanUid, cleanWsId);
    } else {
      if (!await verifyLocalAdminSession()) {
        toast("Yönetici oturumunuz sona erdi. Tekrar giriş yapın.");
        return false;
      }
      const next = loadLocalBans().filter(b => !(b.userId === cleanUid && (b.workshopId || null) === cleanWsId));
      saveLocalBans(next);
    }
    toast("Yasak kaldırıldı.");
    return true;
  } catch (e) {
    warn("Admin unban failed:", e);
    toast("Yasak kaldırılamadı: " + (e.message || e));
    return false;
  }
}

async function fetchBannedUsersForAdmin() {
  if (S.db && typeof S.db.listBannedUsersAsAdmin === "function") {
    try {
      return await S.db.listBannedUsersAsAdmin();
    } catch (e) {
      warn("Fetch banned users failed:", e);
      return [];
    }
  }
  return loadLocalBans();
}

async function fetchWorkshopMembersForAdmin(workshopId) {
  if (S.db && typeof S.db.getWorkshopMembersAsAdmin === "function") {
    try {
      return await S.db.getWorkshopMembersAsAdmin(workshopId);
    } catch (e) {
      warn("Fetch workshop members failed:", e);
    }
  }
  const ws = S.workshops.find(w => w.id === workshopId);
  if (!ws || !ws.members) return [];
  const bans = loadLocalBans();
  return Object.entries(ws.members).map(([uid, info]) => ({
    userId: uid,
    username: uid === S.meId ? (S.username || "Sen") : (S.profiles[uid]?.name || uid.slice(0, 8)),
    joinedAt: info && info.joinedAt ? info.joinedAt : null,
    isCreator: ws.createdBy === uid,
    isBannedGlobal: bans.some(b => b.userId === uid && !b.workshopId),
    isBannedWorkshop: bans.some(b => b.userId === uid && b.workshopId === workshopId)
  }));
}

function setAdminFormError(id, msg) {
  const el = $(id);
  if (!el) return;
  el.textContent = msg || "";
  el.hidden = !msg;
}

async function openAdminLoginModal() {
  const modal = $("admin-login-modal");
  if (!modal) return;
  if (S.isGlobalAdmin === true) {
    openAdminPanel();
    return;
  }
  const fSetup = $("f-admin-local-setup");
  const fLocal = $("f-admin-local-login");
  if (fSetup) fSetup.hidden = true;
  if (fLocal) fLocal.hidden = true;
  setAdminFormError("adm-setup-err", "");
  setAdminFormError("adm-local-err", "");

  if (typeof modal.showModal === "function") modal.showModal();
  else modal.setAttribute("open", "");

  try {
    const res = await fetch("/api/admin/status", { cache: "no-store" });
    const status = await res.json();
    if (!status.configured) {
      if (fSetup) fSetup.hidden = false;
      setSafeTimeout(() => { if ($("adm-setup-user")) $("adm-setup-user").focus(); }, 60);
    } else {
      if (fLocal) fLocal.hidden = false;
      setSafeTimeout(() => { if ($("adm-local-user")) $("adm-local-user").focus(); }, 60);
    }
  } catch (e) {
    if (fLocal) fLocal.hidden = false;
    setAdminFormError("adm-local-err", "Sunucu ile iletişim kurulamadı.");
  }
}

function closeAdminLoginModal() {
  const modal = $("admin-login-modal");
  if (!modal) return;
  if (modal.open && typeof modal.close === "function") modal.close();
  else modal.removeAttribute("open");
}

function closeAdminPanel() {
  const modal = $("admin-panel-modal");
  if (!modal) return;
  if (modal.open && typeof modal.close === "function") modal.close();
  else modal.removeAttribute("open");
}

function switchAdminTab(tab) {
  adminActiveTab = tab;
  const tabL = $("admin-tab-lobbies");
  const tabB = $("admin-tab-bans");
  const vL = $("admin-view-lobbies");
  const vM = $("admin-view-members");
  const vB = $("admin-view-bans");
  if (tabL) { tabL.classList.toggle("active", tab !== "bans"); tabL.setAttribute("aria-selected", String(tab !== "bans")); }
  if (tabB) { tabB.classList.toggle("active", tab === "bans"); tabB.setAttribute("aria-selected", String(tab === "bans")); }
  if (vL) vL.hidden = tab !== "lobbies";
  if (vM) vM.hidden = tab !== "members";
  if (vB) vB.hidden = tab !== "bans";
}

async function renderAdminMembersView(workshopId) {
  adminSelectedWorkshopId = workshopId;
  const ws = S.workshops.find(w => w.id === workshopId);
  const titleEl = $("admin-members-title");
  if (titleEl) titleEl.textContent = (ws ? ws.game : workshopId) + " — Üyeler";
  const box = $("admin-members-list");
  if (!box) return;
  box.replaceChildren(h("p", { class: "hint" }, "Üyeler yükleniyor…"));
  switchAdminTab("members");

  const members = await fetchWorkshopMembersForAdmin(workshopId);
  box.replaceChildren();
  if (!members.length) {
    box.append(h("div", { class: "empty" }, "Bu lobide kayıtlı üye bulunmuyor."));
    return;
  }

  for (const m of members) {
    const isSelf = m.userId === S.meId;
    const titleRow = h("div", { class: "admin-row-title" }, m.username || m.userId.slice(0, 8));
    if (m.isCreator) titleRow.append(h("span", { class: "admin-badge creator" }, "Kurucu"));
    if (isSelf) titleRow.append(h("span", { class: "admin-badge" }, "Sen"));
    if (m.isBannedGlobal) titleRow.append(h("span", { class: "admin-badge danger" }, "Genel Yasaklı"));
    else if (m.isBannedWorkshop) titleRow.append(h("span", { class: "admin-badge danger" }, "Lobi Yasaklı"));

    const actions = h("div", { class: "admin-row-actions" });
    if (!isSelf) {
      actions.append(h("button", {
        type: "button",
        class: "btn btn-sm",
        onclick: async () => {
          const ok = await appConfirm(`${m.username} bu lobiden çıkarılsın mı?`, { title: "Üyeyi Çıkar", confirmText: "Çıkar", danger: true });
          if (!ok) return;
          if (await removeWorkshopMember(m.userId, workshopId)) {
            await renderAdminMembersView(workshopId);
            await renderAdminKpis();
          }
        }
      }, "Çıkar"));
      actions.append(h("button", {
        type: "button",
        class: "btn danger btn-sm",
        onclick: async () => {
          const ok = await appConfirm(`${m.username} bu lobiden yasaklansın mı?`, { title: "Lobiden Yasakla", confirmText: "Yasakla", danger: true });
          if (!ok) return;
          if (await banUserAsAdmin(m.userId, workshopId, "Yönetici panelinden yasaklandı")) {
            await renderAdminMembersView(workshopId);
            await renderAdminKpis();
          }
        }
      }, "Lobiden Yasakla"));
      actions.append(h("button", {
        type: "button",
        class: "btn danger btn-sm",
        onclick: async () => {
          const ok = await appConfirm(`${m.username} TÜM lobilerden yasaklansın mı?`, { title: "Genel Yasakla", confirmText: "Genel Yasakla", danger: true });
          if (!ok) return;
          if (await banUserAsAdmin(m.userId, null, "Yönetici panelinden genel olarak yasaklandı")) {
            await renderAdminMembersView(workshopId);
            await renderAdminKpis();
          }
        }
      }, "Genel Yasakla"));
    }

    box.append(h("div", { class: "admin-row" },
      h("div", { class: "admin-row-info" },
        titleRow,
        h("div", { class: "admin-row-meta" },
          "ID: " + m.userId + (m.joinedAt ? " · Katılım: " + new Date(m.joinedAt).toLocaleDateString("tr-TR") : "")
        )
      ),
      actions
    ));
  }
}

async function renderAdminKpis(bansCache) {
  const kpiBox = $("admin-kpis");
  if (!kpiBox) return;
  const active = S.workshops.filter(w => !w.isDeleted);
  const totalMembers = active.reduce((sum, w) => sum + (Number(w.memberCount) || Object.keys(w.members || {}).length), 0);
  const bans = Array.isArray(bansCache) ? bansCache : await fetchBannedUsersForAdmin();
  kpiBox.replaceChildren(
    h("div", { class: "admin-kpi" },
      h("span", { class: "admin-kpi-val" }, String(active.length)),
      h("span", { class: "admin-kpi-label" }, "Aktif Lobi")
    ),
    h("div", { class: "admin-kpi" },
      h("span", { class: "admin-kpi-val" }, String(totalMembers)),
      h("span", { class: "admin-kpi-label" }, "Toplam Üyelik")
    ),
    h("div", { class: "admin-kpi" },
      h("span", { class: "admin-kpi-val" }, String(bans.length)),
      h("span", { class: "admin-kpi-label" }, "Yasaklı Kayıt")
    )
  );
}

async function renderAdminPanel() {
  const active = S.workshops.filter(w => !w.isDeleted);
  const bans = await fetchBannedUsersForAdmin();
  await renderAdminKpis(bans);

  // Lobbies list
  const wsBox = $("admin-workshops-list");
  if (wsBox) {
    wsBox.replaceChildren();
    if (!active.length) {
      wsBox.append(h("div", { class: "empty" }, "Aktif lobi bulunmuyor."));
    } else {
      for (const ws of active) {
        const memberCount = Number(ws.memberCount) || Object.keys(ws.members || {}).length;
        const created = ws.createdAt ? new Date(ws.createdAt).toLocaleDateString("tr-TR") : "—";
        wsBox.append(h("div", { class: "admin-row" },
          h("div", { class: "admin-row-info" },
            h("div", { class: "admin-row-title" },
              ws.game || "İsimsiz Atölye",
              ws.id === S.currentWorkshop ? h("span", { class: "admin-badge creator" }, "Açık") : null
            ),
            h("div", { class: "admin-row-meta" },
              `Üye: ${memberCount}/${ws.maxMembers || MAX_MEMBERS_DEFAULT} · Oluşturulma: ${created}` +
              (ws.inviteToken ? ` · Kod: ${ws.inviteToken}` : "")
            )
          ),
          h("div", { class: "admin-row-actions" },
            h("button", {
              type: "button",
              class: "btn primary btn-sm",
              onclick: async () => {
                closeAdminPanel();
                await joinWorkshop(ws.id);
              }
            }, "Yönetici Olarak Aç"),
            h("button", {
              type: "button",
              class: "btn btn-sm",
              onclick: () => renderAdminMembersView(ws.id)
            }, "Üyeler"),
            h("button", {
              type: "button",
              class: "btn danger btn-sm",
              onclick: async () => {
                await deleteWorkshop(ws.id);
                await renderAdminPanel();
              }
            }, "Sil")
          )
        ));
      }
    }
  }

  // Ban scope selector
  const scopeSel = $("admin-ban-scope");
  if (scopeSel) {
    const prev = scopeSel.value;
    scopeSel.replaceChildren(h("option", { value: "" }, "Tüm lobiler (Genel yasak)"));
    for (const ws of active) {
      scopeSel.append(h("option", { value: ws.id }, "Sadece: " + (ws.game || ws.id)));
    }
    if (prev) scopeSel.value = prev;
  }

  // Bans list
  const banBox = $("admin-bans-list");
  if (banBox) {
    banBox.replaceChildren();
    if (!bans.length) {
      banBox.append(h("div", { class: "empty" }, "Yasaklı kullanıcı bulunmuyor."));
    } else {
      for (const b of bans) {
        const scopeLabel = b.workshopId ? ("Lobi: " + (b.workshopName || b.workshopId)) : "Genel Yasak";
        banBox.append(h("div", { class: "admin-row" },
          h("div", { class: "admin-row-info" },
            h("div", { class: "admin-row-title" },
              b.username || b.userId.slice(0, 8),
              h("span", { class: "admin-badge danger" }, scopeLabel)
            ),
            h("div", { class: "admin-row-meta" },
              `ID: ${b.userId}` +
              (b.reason ? ` · Sebep: ${b.reason}` : "") +
              (b.createdAt ? ` · ${new Date(b.createdAt).toLocaleDateString("tr-TR")}` : "")
            )
          ),
          h("div", { class: "admin-row-actions" },
            h("button", {
              type: "button",
              class: "btn btn-sm",
              onclick: async () => {
                if (await unbanUserAsAdmin(b.userId, b.workshopId || null)) {
                  await renderAdminPanel();
                }
              }
            }, "Yasağı Kaldır")
          )
        ));
      }
    }
  }
}

async function openAdminPanel() {
  if (S.isGlobalAdmin !== true) {
    openAdminLoginModal();
    return;
  }
  if (!await verifyLocalAdminSession()) {
    toast("Yönetici oturumunuz sona erdi. Tekrar giriş yapın.");
    openAdminLoginModal();
    return;
  }
  const modal = $("admin-panel-modal");
  if (!modal) return;
  switchAdminTab("lobbies");
  await renderAdminPanel();
  if (typeof modal.showModal === "function") modal.showModal();
  else modal.setAttribute("open", "");
}

// Wire admin login buttons & panel controls
["btn-admin-login-gate", "btn-admin-login-welcome", "btn-admin-login-lobby"].forEach(id => {
  const btn = $(id);
  if (btn) addSafeListener(btn, "click", () => openAdminLoginModal(), {}, id + "-click");
});
["btn-admin-panel-welcome", "btn-admin-panel-lobby", "btn-admin-panel-app"].forEach(id => {
  const btn = $(id);
  if (btn) addSafeListener(btn, "click", () => openAdminPanel(), {}, id + "-click");
});
if ($("admin-login-close")) addSafeListener($("admin-login-close"), "click", closeAdminLoginModal, {}, "adm-login-close");
if ($("admin-panel-close")) addSafeListener($("admin-panel-close"), "click", closeAdminPanel, {}, "adm-panel-close");
if ($("admin-tab-lobbies")) addSafeListener($("admin-tab-lobbies"), "click", () => { switchAdminTab("lobbies"); renderAdminPanel(); }, {}, "adm-tab-lobbies");
if ($("admin-tab-bans")) addSafeListener($("admin-tab-bans"), "click", () => { switchAdminTab("bans"); renderAdminPanel(); }, {}, "adm-tab-bans");
if ($("admin-members-back")) addSafeListener($("admin-members-back"), "click", () => { switchAdminTab("lobbies"); renderAdminPanel(); }, {}, "adm-members-back");

if ($("btn-admin-logout")) {
  addSafeListener($("btn-admin-logout"), "click", async () => {
    closeAdminPanel();
    if (S.adminBearerToken) {
      await clearLocalAdminSession();
      S.isGlobalAdmin = false;
      if (typeof syncAdminButtons === "function") syncAdminButtons();
      renderLobby();
      toast("Yetkili oturumu kapatıldı.");
    } else if (isSupabaseModeActive() && typeof logout === "function") {
      await logout();
    } else {
      S.isGlobalAdmin = false;
      if (typeof syncAdminButtons === "function") syncAdminButtons();
      renderLobby();
      toast("Yetkili oturumu kapatıldı.");
    }
  }, {}, "adm-logout-click");
}

if ($("f-admin-local-setup")) {
  addSafeListener($("f-admin-local-setup"), "submit", async e => {
    e.preventDefault();
    const username = ($("adm-setup-user")?.value || "").trim();
    const pw = $("adm-setup-pw")?.value || "";
    const pw2 = $("adm-setup-pw2")?.value || "";
    const submit = $("adm-setup-submit");
    setAdminFormError("adm-setup-err", "");
    if (username.length < 3 || username.length > 64) { setAdminFormError("adm-setup-err", "Kullanıcı adı 3-64 karakter olmalı."); return; }
    if (pw.length < 8) { setAdminFormError("adm-setup-err", "Şifre en az 8 karakter olmalı."); return; }
    if (pw !== pw2) { setAdminFormError("adm-setup-err", "Şifreler eşleşmiyor."); return; }
    if (submit) submit.disabled = true;
    try {
      const res = await fetch("/api/admin/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password: pw })
      });
      const data = await res.json();
      if (!res.ok || !data.token) {
        setAdminFormError("adm-setup-err", data.error || "Kurulum tamamlanamadı.");
        return;
      }
      S.adminBearerToken = data.token;
      S.isGlobalAdmin = true;
      S.canWrite = true;
      S.entered = true;
      if ($("adm-setup-user")) $("adm-setup-user").value = "";
      if ($("adm-setup-pw")) $("adm-setup-pw").value = "";
      if ($("adm-setup-pw2")) $("adm-setup-pw2").value = "";
      if (typeof syncAdminButtons === "function") syncAdminButtons();
      renderLobby();
      closeAdminLoginModal();
      toast("Yönetici hesabı oluşturuldu ve giriş yapıldı.");
      openAdminPanel();
    } catch (err) {
      setAdminFormError("adm-setup-err", "Sunucuya bağlanılamadı.");
    } finally {
      if (submit) submit.disabled = false;
    }
  }, {}, "f-admin-setup-submit");
}

if ($("f-admin-local-login")) {
  addSafeListener($("f-admin-local-login"), "submit", async e => {
    e.preventDefault();
    const username = ($("adm-local-user")?.value || "").trim();
    const pw = $("adm-local-pw")?.value || "";
    const submit = $("adm-local-submit");
    setAdminFormError("adm-local-err", "");
    if (!username || !pw) { setAdminFormError("adm-local-err", "Kullanıcı adı ve yönetici şifresini girin."); return; }
    if (submit) submit.disabled = true;
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password: pw })
      });
      const data = await res.json();
      if (!res.ok || !data.token) {
        setAdminFormError("adm-local-err", data.error || "Giriş başarısız.");
        return;
      }
      S.adminBearerToken = data.token;
      S.isGlobalAdmin = true;
      S.canWrite = true;
      S.entered = true;
      if ($("adm-local-pw")) $("adm-local-pw").value = "";
      if (typeof syncAdminButtons === "function") syncAdminButtons();
      renderLobby();
      closeAdminLoginModal();
      toast("Yetkili oturumu açıldı.");
      openAdminPanel();
    } catch (err) {
      setAdminFormError("adm-local-err", "Sunucuya bağlanılamadı.");
    } finally {
      if (submit) submit.disabled = false;
    }
  }, {}, "f-admin-local-submit");
}

if ($("f-admin-quick-ban")) {
  addSafeListener($("f-admin-quick-ban"), "submit", async e => {
    e.preventDefault();
    const uid = ($("admin-ban-uid")?.value || "").trim();
    const scope = $("admin-ban-scope")?.value || "";
    const reason = ($("admin-ban-reason")?.value || "").trim();
    if (!uid) return;
    if (await banUserAsAdmin(uid, scope || null, reason)) {
      if ($("admin-ban-uid")) $("admin-ban-uid").value = "";
      if ($("admin-ban-reason")) $("admin-ban-reason").value = "";
      await renderAdminPanel();
    }
  }, {}, "f-admin-quick-ban-submit");
}

