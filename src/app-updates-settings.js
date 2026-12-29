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

addSafeListener($("btn-settings"), "click", () => {
  const pop = $("pop-settings"); pop.hidden = !pop.hidden;
  $("btn-settings").setAttribute("aria-expanded", String(!pop.hidden));
  if (!pop.hidden) {
    const workshop = S.workshops.find(item => item.id === S.currentWorkshop);
    $("inv-link-value").textContent = workshop?.inviteToken || "";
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
  const workshop = S.workshops.find(w => w.id === S.currentWorkshop && !w.isDeleted);
  if (!workshop) { toast("Önce bir atölye açın."); return; }
  const inviteToken = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  if (await write(() => S.db.collection("workshops").doc(workshop.id).update({ inviteToken }))) {
    $("inv-link-value").textContent = inviteToken;
  }
}, {}, 'generate-invite');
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
    // Check if user is workshop owner/admin
    if (!S.isAdmin) {
      toast("Sadece atölye sahibi işbirlikli modu açabilir.");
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
  const isCreator = !!workshop && workshop.createdBy === S.meId;
  const users = Object.keys(members).map(id => ({
    id,
    name: id === S.meId
      ? S.username || "Sen"
      : S.profiles[id]?.name || "Arkadaşın " + String(id).slice(0, 8),
    isCurrent: id === S.meId
  }));

  const existing = document.getElementById("user-list-modal");
  if (existing) existing.remove();

  // Modal oluştur
  const modal = document.createElement("dialog");
  modal.id = "user-list-modal";
  modal.className = "modal-overlay";
  modal.setAttribute("aria-label", "Kullanıcı Listesi");
  modal.innerHTML = `
    <div class="modal">
      <div class="modal-header">
        <h3>Kullanıcı Listesi</h3>
        <button class="modal-close" type="button" aria-label="Kapat">×</button>
      </div>
      <div class="modal-body">
        ${users.length === 0
          ? '<p class="empty">Atölye üyesi bulunamadı.</p>'
          : users.map(u => `
            <div class="user-item" data-id="${escapeHtml(u.id)}">
              <span class="user-name">${escapeHtml(u.name)}${u.isCurrent ? ' (Sen)' : ''}</span>
              ${isCreator && !u.isCurrent ? `<button class="btn danger btn-sm user-remove" type="button" data-id="${escapeHtml(u.id)}" title="Kullanıcıyı çıkar">Çıkar</button>` : ''}
            </div>
          `).join('')}
      </div>
    </div>
  `;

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

  // Kapatma olayları
  addSafeListener(modal.querySelector(".modal-close"), "click", closeModal, {}, 'modal-close-btn');
  addSafeListener(modal, "click", e => { if (e.target === modal) closeModal(); }, {}, 'modal-close-overlay');
  addSafeListener(modal, "cancel", e => { e.preventDefault(); closeModal(); }, {}, 'user-list-esc');

  // Çıkarma butonları
  modal.querySelectorAll(".user-remove").forEach(btn => {
    addSafeListener(btn, "click", async (e) => {
      const userId = e.target.dataset.id;
      const confirmed = await appConfirm("Bu kullanıcıyı atölyeden çıkarmak istediğinizden emin misiniz?", {
        title: "Kullanıcıyı Çıkar",
        confirmText: "Çıkar",
        danger: true
      });
      if (confirmed) {
        btn.disabled = true;
        if (await removeWorkshopMember(userId)) {
          closeModal();
          showUserListModal();
        } else {
          btn.disabled = false;
        }
      }
    }, {}, 'user-remove-' + btn.dataset.id);
  });
}

async function removeWorkshopMember(userId) {
  try {
    const workshop = S.workshops.find(item => item.id === S.currentWorkshop);
    if (!workshop || workshop.createdBy !== S.meId || userId === S.meId) {
      throw new Error("Yalnızca atölye kurucusu diğer üyeleri çıkarabilir.");
    }

    let updatedData;
    if (S.db.removeWorkshopMember) {
      const result = await S.db.removeWorkshopMember(S.currentWorkshop, userId);
      if (!result || !result.data) throw new Error("Atölye üyesi çıkarılamadı; atölye bulunamadı.");
      updatedData = result.data;
    } else {
      const members = { ...workshop.members };
      if (!members[userId]) throw new Error("Atölye üyesi bulunamadı.");
      delete members[userId];
      updatedData = {
        members: members,
        memberCount: Object.keys(members).length,
        updatedAt: Date.now()
      };
      await S.db.doc("workshops/" + S.currentWorkshop).update({
        members: updatedData.members,
        memberCount: updatedData.memberCount,
        updatedAt: updatedData.updatedAt
      });
    }

    Object.assign(workshop, updatedData);
    delete S.profiles[userId];
    renderLobby();
    toast("Kullanıcı atölyeden çıkarıldı.");
    return true;
  } catch (e) {
    error("Atölye üyesi çıkarma hatası:", e);
    toast("Kullanıcı çıkarılamadı: " + e.message);
    return false;
  }
}
