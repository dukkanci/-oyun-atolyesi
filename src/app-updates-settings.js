/* ---------- game progress + release notes ---------- */
const UPD_TYPES = { ozellik: ["Yeni ozellik", "gorev"], duzeltme: ["Hata duzeltme", "hata"], icerik: ["Icerik / hikâye", "hikaye"], denge: ["Denge / ayar", "mekanik"], gorsel: ["Gorsel / ses", "sanat"], diger: ["Diger", "fikir"] };
const PHASES = { fikir: "Fikir asamasi", prototip: "Prototip", alfa: "Alfa", beta: "Beta", yayin: "Yayinda" };
const PHASE_ORDER = Object.keys(PHASES);
S.updates = []; S.updPrev = null; S.updSeen = Number(ls.get("atolye-upd-seen")) || 0;
S.jobs = []; S.jobsPrev = null;
function markUpdSeen() { S.updSeen = Date.now(); ls.set("atolye-upd-seen", String(S.updSeen)); }
function startJobs() {
  if (S.jobsUnsub || !S.db) return;
  S.jobsUnsub = S.db.collection("jobs").orderBy("at", "desc").limit(200).onSnapshot(snap => {
    const prev = S.jobsPrev;
    S.jobs = snap.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(j => typeof j.at === "number");
    const fresh = prev ? S.jobs.filter(j => !prev.has(j.id) && j.a !== S.meId && j.at > S.liveSince) : [];
    S.jobsPrev = new Set(S.jobs.map(j => j.id));
    if (fresh.length) {
      playSound("new");
      render().then(() => notify({ job: true, by: fresh[0].a, text: "yeni gorev eklendi", title: fresh[0].title }));
    } else render();
  }, () => {});
}
function markUpdSeen() { S.updSeen = Date.now(); ls.set("atolye-upd-seen", String(S.updSeen)); }
function startUpdates() {
  if (S.updUnsub || !S.db) return;
  S.updUnsub = S.db.collection("updates").orderBy("at", "desc").limit(200).onSnapshot(snap => {
    const prev = S.updPrev;
    S.updates = snap.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(u => typeof u.at === "number");
    const fresh = prev ? S.updates.filter(u => !prev.has(u.id) && u.a !== S.meId && u.at > S.liveSince) : [];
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
    const fresh = prev ? S.builds.filter(b => !prev.has(b.id) && b.a !== S.meId && b.at > S.liveSince) : [];
    S.buildPrev = new Set(S.builds.map(b => b.id));
    if (fresh.length) {
      playSound("new");
      render().then(() => notify({ upd: true, by: fresh[0].a, text: "oyunun yeni surumunu yukledi", title: fresh[0].ver + (fresh[0].note ? " · " + fresh[0].note : "") }));
    } else render();
  }, () => {});
}
function renderBuilds() {
  const list = $("build-list"); if (!list || !S.builds) return;
  $("bd-file").disabled = !S.assets;
  $("bd-submit").disabled = S.buildUploading;
  $("bd-submit").textContent = S.buildUploading ? "Yukleniyor…" : "Surumu yukle";
  list.replaceChildren();
  if (!S.builds.length) list.append(h("div", { class: "empty" }, h("strong", {}, "Henuz oyun dosyasi yok"),
    "Soldan oyunun guncel surumunu yukle. Her yeni yukleme en uste \"guncel\" olarak gelir, eskiler asagida saklanir."));
  S.builds.forEach((b, i) => {
    const mine = b.a === S.meId && S.canWrite;
    const files = Array.isArray(b.files) ? b.files : [];
    const link = typeof b.link === "string" && /^https?:\/\//i.test(b.link) ? b.link : null;
    list.append(h("article", { class: "airun" + (i ? " old" : ""), style: "--uc:" + ucol(b.a) },
      h("div", { class: "airh" }, h("span", { class: "uver" }, b.ver || "surum"), i ? h("span", { class: "bold" }, "eski") : h("span", { class: "bcur" }, "guncel"),
        h("span", { class: "mt", style: "margin-left:auto" }, new Date(b.at).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" }))),
      b.note ? h("div", { class: "aians" }, b.note) : null,
      files.length || link ? h("div", { class: "mfiles", style: "width:100%" },
        files.map(fl => assetElement("a", fl.id, { class: "mfile", target: "_blank", rel: "noopener", download: fl.name || "dosya", title: "Indir" }, "href", "",
          h("span", { class: "fx" }, String(fl.name || "").split(".").pop().slice(0, 4) || "dosya"),
          h("span", { class: "fn" }, fl.name || "dosya"), h("span", { class: "fs" }, fmtSize(fl.size || 0)))),
        link ? h("a", { class: "mfile", href: link, target: "_blank", rel: "noopener noreferrer", title: "Baglantiyi ac" },
          h("span", { class: "fx" }, "link"), h("span", { class: "fn" }, link.replace(/^https?:\/\//i, "")), h("span", { class: "fs" }, "dis baglanti")) : null) : null,
      h("div", { class: "airh" }, avatar(b.a, "sm"), nameEl(b.a), h("span", { class: "mt" }, " · " + ago(b.at)),
        mine && S.buildDel !== b.id ? h("span", { class: "own", style: "margin-left:auto" },
          h("button", { type: "button", class: "del", onclick: () => { S.buildDel = b.id; renderBuilds(); } }, "sil")) : null),
      mine && S.buildDel === b.id ? h("div", { class: "confirm" }, h("span", {}, "Bu surum ve dosyalari silinsin mi?"),
        h("button", { class: "btn danger sm", type: "button", onclick: async () => {
          const cur = S.builds.find(x => x.id === b.id); if (!cur || cur.a !== S.meId) return;
          if (await write(() => S.db.doc("builds/" + b.id).delete())) {
            S.buildDel = null; toast("Surum silindi");
            if (S.assets) for (const fl of files) S.assets.delete(fl.id).catch(() => {});
          }
        } }, "Evet, sil"),
        h("button", { class: "btn ghost sm", type: "button", onclick: () => { S.buildDel = null; renderBuilds(); } }, "Vazgec")) : null));
  });
}
addSafeListener($("f-build"), "submit", async e => {
  e.preventDefault();
  if (!S.meId || S.buildUploading) return;
  const err = $("bd-err"); err.textContent = "";
  const ver = $("bd-ver").value.trim().slice(0, 20), note = $("bd-note").value.trim().slice(0, 200);
  const link = $("bd-link").value.trim().slice(0, 500), picked = [...$("bd-file").files];
  if (!ver) { err.textContent = "Surum adini yaz (or. v0.4)."; return; }
  if (!picked.length && !link) { err.textContent = "Bir dosya sec ya da baglanti ekle."; return; }
  if (link && !/^https?:\/\//i.test(link)) { err.textContent = "Baglanti http:// veya https:// ile baslamali."; return; }
  if (picked.length && !S.assets) { err.textContent = "Dosya yuklemek icin sayfanin sahibi seni Duzenleyici yapmali. Simdilik baglanti ekleyebilirsin."; return; }
  if (picked.length > BUILD_FILES) { err.textContent = "Bir surume en fazla " + BUILD_FILES + " dosya eklenebilir."; return; }
  for (const f of picked) {
    const type = IMG_TYPES.includes(f.type) ? f.type : fileType(f);
    if (!type) { err.textContent = (f.name || "Dosya") + ": bu tur yuklenemiyor. Zip/exe gibi paketleri Drive veya itch.io'ya yukleyip baglantisini ekle. Desteklenen: gorsel, PDF, MP4/WEBM, TXT, MD, CSV, JSON."; return; }
    if (f.size > BUILD_MAX) { err.textContent = (f.name || "Dosya") + " cok buyuk (" + fmtSize(f.size) + "). Dosya basina en fazla 20 MB yuklenebilir; buyuk dosyalar icin baglanti ekle."; return; }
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
    err.textContent = c === "unsupported_type" ? "Bu dosya turu yuklenemiyor. Zip/exe gibi paketler icin baglanti ekle."
      : c === "quota_or_state" ? "Dosya alani dolu. Eski surumlerden birini silip tekrar dene."
      : assetErr(x).replace("Gorsel yuklenemedi", "Dosya yuklenemedi").replace("gorsel yukleyemiyorsun", "dosya yukleyemiyorsun");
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
    toast(ver + " guncel surum olarak yuklendi, ekibe bildirim gitti");
  } else for (const fl of files) S.assets.delete(fl.id).catch(() => {});
  renderBuilds();
});
function renderUpd() {
  const list = $("upd-list"); if (!list) return;
  renderBuilds();
  const unread = S.updates.filter(u => u.a !== S.meId && u.at > S.updSeen).length;
  $("n-upd").hidden = !unread || S.view === "upd"; $("n-upd").textContent = unread;
  const p = (S.settings && S.settings.progress) || {};
  const pct = Math.max(0, Math.min(100, Number(p.pct) || 0));
  $("upd-bar").style.width = pct + "%";
  if (document.activeElement !== $("upd-pct")) { $("upd-pct").value = pct; $("upd-pctv").textContent = "%" + pct; }
  if (document.activeElement !== $("upd-phase")) $("upd-phase").value = p.phase || "fikir";
  const curI = PHASE_ORDER.indexOf(PHASES[p.phase] ? p.phase : "fikir");
  for (const o of $("upd-phase").options) { const i = PHASE_ORDER.indexOf(o.value); o.disabled = i > curI + 1 || (i === curI + 1 && pct < 100); }
  $("upd-pmeta").textContent = p.at ? (PHASES[p.phase] || "Fikir asamasi") + " · %" + pct + " · son guncelleyen " + who(p.by) + ", " + ago(p.at) : "Henuz durum girilmedi. Asamayi ve yuzdeyi sec, herkes gorsun.";
  list.replaceChildren();
  if (!S.updates.length) list.append(h("div", { class: "empty" }, h("strong", {}, "Henuz guncelleme notu yok"),
    "Oyunda bir sey degistiginde soldan not ekle: surum, ne eklendi, ne duzeltildi. Ekip buradan takip eder."));
  for (const u of S.updates) {
    const t = UPD_TYPES[u.type] || UPD_TYPES.diger;
    const mine = u.a === S.meId && S.canWrite;
    let del = null;
    if (mine && !(S.updEdit && S.updEdit.id === u.id) && S.updDel !== u.id) {
      del = h("span", { class: "own", style: "margin-left:auto" },
        h("button", { type: "button", onclick: () => { S.updEdit = { id: u.id, ver: u.ver || "", title: u.title || "", body: u.body || "" }; S.updDel = null; renderUpd(); if ($("ue-title")) $("ue-title").focus(); } }, "duzenle"),
        h("button", { type: "button", class: "del", onclick: () => { S.updDel = u.id; S.updEdit = null; renderUpd(); } }, "sil"));
    }
    if (mine && S.updEdit && S.updEdit.id === u.id) { list.append(updEditForm(u)); continue; }
    list.append(h("article", { class: "airun", style: "--uc:" + ucol(u.a) },
      h("div", { class: "airh" }, u.ver ? h("span", { class: "uver" }, u.ver) : null, h("span", { class: "tag", style: kindVars(t[1]) }, t[0]),
        typeof u.pct === "number" ? h("span", { class: "mt" }, "oyun %" + u.pct) : null,
        h("span", { class: "mt", style: "margin-left:auto" }, new Date(u.at).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" }))),
      h("h3", { class: "utitle" }, u.title),
      u.body ? h("div", { class: "aians" }, mdLite(u.body)) : null,
      h("div", { class: "airh" }, avatar(u.a, "sm"), nameEl(u.a), h("span", { class: "mt" }, " · " + ago(u.at) + (u.ed ? " · duzenlendi" : "")), del),
      mine && S.updDel === u.id ? h("div", { class: "confirm" }, h("span", {}, "Bu guncelleme notu silinsin mi?"),
        h("button", { class: "btn danger sm", type: "button", onclick: async () => {
          const cur = S.updates.find(x => x.id === u.id); if (!cur || cur.a !== S.meId) return;
          if (await write(() => S.db.doc("updates/" + u.id).delete())) { S.updDel = null; toast("Guncelleme notu silindi"); }
        } }, "Evet, sil"),
        h("button", { class: "btn ghost sm", type: "button", onclick: () => { S.updDel = null; renderUpd(); } }, "Vazgec")) : null));
  }
}
function updEditForm(u) {
  const e = S.updEdit, foc = document.activeElement && document.activeElement.id;
  const verIn = h("input", { class: "field", id: "ue-ver", value: e.ver, maxlength: "20", placeholder: "Surum (orn. v0.3)", "aria-label": "Surum" });
  const titleIn = h("input", { class: "field", id: "ue-title", value: e.title, maxlength: "120", placeholder: "Baslik", "aria-label": "Baslik" });
  const bodyIn = h("textarea", { class: "field", id: "ue-body", rows: "5", placeholder: "Ne degisti?", "aria-label": "Aciklama" });
  bodyIn.value = e.body;
  addSafeListener(verIn, "input", () => { e.ver = verIn.value; }, {}, 'upd-edit-ver-input');
  addSafeListener(titleIn, "input", () => { e.title = titleIn.value; }, {}, 'upd-edit-title-input');
  addSafeListener(bodyIn, "input", () => { e.body = bodyIn.value; }, {}, 'upd-edit-body-input');
  const err = h("p", { class: "err" });
  const save = async () => {
    const title = e.title.trim(); if (!title) { err.textContent = "Baslik bos olamaz."; return; }
    const cur = S.updates.find(x => x.id === u.id); if (!cur || cur.a !== S.meId) { S.updEdit = null; renderUpd(); return; }
    if (await write(() => S.db.doc("updates/" + u.id).update({ ver: e.ver.trim(), title, body: e.body.trim(), ed: Date.now() }), err)) { S.updEdit = null; renderUpd(); toast("Guncelleme notu duzenlendi"); }
  };
  const box = h("article", { class: "airun", style: "--uc:" + ucol(u.a) + ";display:grid;gap:8px" },
    h("div", { class: "airh" }, h("strong", {}, "Guncelleme notunu duzenle")),
    verIn, titleIn, bodyIn, err,
    h("div", { class: "actions" },
      h("button", { class: "btn primary sm", type: "button", onclick: save }, "Kaydet"),
      h("button", { class: "btn ghost sm", type: "button", onclick: () => { S.updEdit = null; renderUpd(); } }, "Vazgec")));
  if (foc && /^ue-/.test(foc)) setSafeTimeout(() => { const el = $(foc); if (el) el.focus(); }, 0);
  return box;
}
async function saveProgress(patch) {
  if (await write(() => S.db.doc("team/settings").update({ progress: Object.assign({ at: Date.now(), by: S.meId }, patch) }))) toast("Oyunun durumu guncellendi");
}
addSafeListener($("upd-pct"), "input", e => { $("upd-pctv").textContent = "%" + e.target.value; $("upd-bar").style.width = e.target.value + "%"; }, {}, 'upd-pct-input');
addSafeListener($("upd-pct"), "change", e => saveProgress({ pct: Number(e.target.value) }), {}, 'upd-pct-change');
addSafeListener($("upd-phase"), "change", e => {
  const p = (S.settings && S.settings.progress) || {};
  const cur = PHASES[p.phase] ? p.phase : "fikir", pct = Number(p.pct) || 0;
  const from = PHASE_ORDER.indexOf(cur), to = PHASE_ORDER.indexOf(e.target.value);
  if (to > from + 1) { e.target.value = cur; toast("Asamalar sirayla gecilir, aradaki asamayi atlayamazsin."); return; }
  if (to === from + 1 && pct < 100) { e.target.value = cur; toast("Bu asama henuz %" + pct + ". Once %100 tamamla, sonra sonraki asamaya gecebilirsin."); return; }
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
    $("upd-title").value = ""; $("upd-body").value = ""; toast("Guncelleme yayinlandi, ekibe bildirim gitti");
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

addSafeListener($("btn-publish"), "click", () => {
  alert("Yerel yayin paketini olusturmak icin 'npm run build' komutunu calistirin.");
}, {}, 'btn-publish-click');

// Kullanici Listesi butonu - event delegation ile (buton DOM'da olmasa bile calisir)
// Bu sayede buton DOM'a eklendiginde (giris yapildiginda panel gorundugunde) otomatik calisir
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

  // Modal olustur
  const modal = document.createElement("dialog");
  modal.className = "modal-overlay";
  modal.innerHTML = `
    <div class="modal">
      <div class="modal-header">
        <h3>Kullanici Listesi</h3>
        <button class="modal-close" aria-label="Kapat">×</button>
      </div>
      <div class="modal-body">
        ${users.length === 0
          ? '<p class="empty">Atölye üyesi bulunamadı.</p>'
          : users.map(u => `
            <div class="user-item" data-id="${escapeHtml(u.id)}">
              <span class="user-name">${escapeHtml(u.name)}${u.isCurrent ? ' (Sen)' : ''}</span>
              ${isCreator && !u.isCurrent ? `<button class="btn danger btn-sm user-remove" data-id="${escapeHtml(u.id)}" title="Kullaniciyi cikar">Cikar</button>` : ''}
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
  modal.showModal();

  const closeModal = () => {
    if (modal.open) modal.close();
    modal.remove();
    clearListeners('modal-close-btn');
    clearListeners('modal-close-overlay');
    clearListeners('user-list-esc');
  };

  // Kapatma olaylari
  addSafeListener(modal.querySelector(".modal-close"), "click", closeModal, {}, 'modal-close-btn');
  addSafeListener(modal, "click", e => { if (e.target === modal) closeModal(); }, {}, 'modal-close-overlay');
  addSafeListener(modal, "cancel", e => { e.preventDefault(); closeModal(); }, {}, 'user-list-esc');

  // Cikarma butonlari
  modal.querySelectorAll(".user-remove").forEach(btn => {
    addSafeListener(btn, "click", async (e) => {
      const userId = e.target.dataset.id;
      if (confirm("Bu kullaniciyi cikarmak istediginizden emin misiniz?")) {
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
