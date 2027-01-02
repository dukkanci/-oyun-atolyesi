/* ---------- images ---------- */
const IMG_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
const VID_TYPES = ["video/mp4", "video/webm"];
const imgUrl = id => "/_blob/" + id;
function assetElement(tag, id, attrs = {}, urlAttribute = "src", suffix = "", ...kids) {
  const el = h(tag, attrs, ...kids);
  if (!S.assets || typeof S.assets.getUrl !== "function") {
    el.setAttribute(urlAttribute, imgUrl(id) + suffix);
    return el;
  }

  let requestId = 0;
  let didRetry = false;
  const resolveUrl = refresh => {
    const currentRequest = ++requestId;
    Promise.resolve()
      .then(() => S.assets.getUrl(id, refresh))
      .then(url => {
        if (currentRequest === requestId) el.setAttribute(urlAttribute, url + suffix);
      })
      .catch(error => {
        if (currentRequest !== requestId) return;
        el.classList.add("asset-error");
        el.title = "Medya yüklenemedi";
        warn("Asset URL load failed:", id, error);
      });
  };
  if (urlAttribute === "src") {
    el.addEventListener("error", () => {
      if (didRetry) return;
      didRetry = true;
      resolveUrl(true);
    });
  }
  resolveUrl(false);
  return el;
}
S.newImages = []; S.newVideos = []; S.uploading = 0;
function mediaOk(n, m) {
  const im = (n.images || []).length, vd = (n.videos || []).length;
  return m === "all" || (m === "text" && !im && !vd) || (m === "image" && im > 0) || (m === "video" && vd > 0);
}
function cardMedia(n) {
  const im = n.images || [], vd = n.videos || [];
  if (!im.length && !vd.length) return null;
  const label = [im.length && im.length + " görsel", vd.length && vd.length + " video"].filter(Boolean).join(" · ");
  const el = im.length ? assetElement("img", im[0], { alt: "", loading: "lazy" })
    : assetElement("video", vd[0], { controls: true, preload: "metadata", playsinline: true, onclick: e => e.stopPropagation() });
  return h("div", { class: "card-img" + (im.length ? "" : " vid"), onclick: im.length ? null : e => e.stopPropagation() }, el, h("span", { class: "imgn" }, label));
}
function assetErr(e) {
  const c = (e && e.code) || "bilinmiyor";
  if (c === "too_large") return "Dosya 20 MB'tan büyük.";
  if (c === "unsupported_type") return "Sadece PNG, JPG, GIF, WEBP görseller ve MP4, WEBM videolar yüklenebilir.";
  if (c === "quota_or_state") return "Görsel alanı dolu. Eski görselleri kaldırıp tekrar dene.";
  if (c === "rate_limited") return "Çok hızlı yükleniyor. Biraz bekleyip tekrar dene.";
  if (c === "not_granted" || c === "capability_disabled") return "Bu hesapla görsel yükleyemiyorsun. Sahibi seni Düzenleyici yapmalı.";
  return "Görsel yüklenemedi (" + c + ").";
}
async function uploadMedia(files, errEl) {
  const out = { images: [], videos: [] };
  if (!S.assets) { errEl.textContent = "Görsel ve video yükleme sadece Düzenleyicilere açık."; return out; }
  for (const f of files) {
    const isImg = IMG_TYPES.includes(f.type), isVid = VID_TYPES.includes(f.type);
    if (!isImg && !isVid) { errEl.textContent = (f.name || "Dosya") + ": sadece PNG, JPG, GIF, WEBP görseller ve MP4, WEBM videolar yüklenebilir."; continue; }
    if (f.size > 20 * 1024 * 1024) { errEl.textContent = (f.name || "Dosya") + " 20 MB'tan büyük."; continue; }
    try { const id = (await S.assets.upload(f, { type: f.type })).id; (isImg ? out.images : out.videos).push(id); }
    catch (e) { errEl.textContent = assetErr(e); }
  }
  return out;
}
function lightbox(id) {
  const lb = h("div", { class: "lightbox", role: "dialog", "aria-label": "Görsel", onclick: () => lb.remove() }, assetElement("img", id, { alt: "" }));
  document.body.append(lb);
}
function renderNewThumbs() {
  const box = $("nw-thumbs"); box.replaceChildren();
  for (const id of S.newImages) box.append(h("div", { class: "thumb" }, assetElement("img", id, { alt: "" }),
    h("button", { type: "button", "aria-label": "Görseli çıkar", onclick: () => {
      S.newImages = S.newImages.filter(x => x !== id); renderNewThumbs();
      if (S.assets) S.assets.delete(id).catch(() => {});
    } }, "×")));
  for (const id of S.newVideos) box.append(h("div", { class: "thumb" }, assetElement("video", id, { muted: true, preload: "metadata" }, "src", "#t=0.1"),
    h("button", { type: "button", "aria-label": "Videoyu çıkar", onclick: () => {
      S.newVideos = S.newVideos.filter(x => x !== id); renderNewThumbs();
      if (S.assets) S.assets.delete(id).catch(() => {});
    } }, "×")));
  for (let i = 0; i < S.uploading; i++) box.append(h("div", { class: "thumb loading" }, "yükleniyor"));
  $("nw-submit").disabled = S.uploading > 0;
}
async function addNewImages(files) {
  files = [...files].filter(f => f.type.startsWith("image/") || f.type.startsWith("video/"));
  if (!files.length) return;
  $("nw-err").textContent = "";
  S.uploading += files.length; renderNewThumbs();
  const got = await uploadMedia(files, $("nw-err"));
  S.uploading -= files.length; S.newImages.push(...got.images); S.newVideos.push(...got.videos); renderNewThumbs();
}
addSafeListener($("nw-file"), "change", e => { const fs = [...e.target.files]; e.target.value = ""; addNewImages(fs); }, {}, 'nw-file-change');
addSafeListener($("f-new"), "paste", e => {
  const fs = [...((e.clipboardData && e.clipboardData.files) || [])];
  if (fs.length) { e.preventDefault(); addNewImages(fs); }
}, {}, 'f-new-paste');
addSafeListener($("f-new"), "dragover", e => { e.preventDefault(); $("f-new").classList.add("drag"); }, {}, 'f-new-dragover');
addSafeListener($("f-new"), "dragleave", () => $("f-new").classList.remove("drag"), {}, 'f-new-dragleave');
addSafeListener($("f-new"), "drop", e => { e.preventDefault(); $("f-new").classList.remove("drag"); addNewImages(e.dataTransfer.files); }, {}, 'f-new-drop');

/* ---------- new note ---------- */
function renderNewKinds() {
  const box = $("nw-kinds"); box.replaceChildren();
  for (const [k, n] of KINDS) box.append(h("button", {
    type: "button", class: "chip k", style: kindVars(k), "aria-pressed": String(S.newKind === k),
    onclick: () => { S.newKind = k; renderNewKinds(); }
  }, h("span", { class: "dot", style: `background:var(--k-${k})` }), n));
}
addSafeListener($("f-new"), "submit", async e => {
  e.preventDefault();
  const title = $("nw-title").value.trim(); if (!title) return;
  const now = Date.now(), btn = $("nw-submit");
  btn.disabled = true;

  const editor = S.simpleEditors.get('new');
  const bodyContent = S.collabEnabled && editor
    ? editor.yXmlFragment.toJSON()
    : $("nw-body").value.trim();

  let ok = false;
  if (S.collabEnabled && S.yjsStore) {
    // Use yjsStore for collaborative mode
    const noteId = S.yjsStore.createNote({
      title,
      body: bodyContent,
      kind: S.newKind,
      status: "acik",
      author: S.meId,
      createdAt: now,
      updatedAt: now,
      updatedBy: S.meId,
      replies: [],
      images: S.newImages.slice(),
      videos: S.newVideos.slice(),
      doneAt: null,
      starred: {},
      votes: {},
      rvotes: {},
      working: {}
    });
    ok = !!noteId;
  } else {
    // Use Firebase for non-collaborative mode
    ok = await write(() => S.db.collection("notes").add({
      title, body: bodyContent, kind: S.newKind, status: "acik",
      author: S.meId, createdAt: now, updatedAt: now, updatedBy: S.meId, replies: [], images: S.newImages.slice(), videos: S.newVideos.slice()
    }), $("nw-err"));
  }

  btn.disabled = false;
  if (ok) {
    $("nw-title").value = "";
    if (S.collabEnabled && S.simpleEditors.has('new')) {
      const editor = S.simpleEditors.get('new');
      editor.destroy();
      S.simpleEditors.delete('new');
      // Create a fresh editor for the next note
      setSafeTimeout(() => {
        const mountEl = $("nw-body");
        if (mountEl) {
          const editor = new SimpleEditor('new', S.yjsClient, S.yjsStore, mountEl, 'Fikrini, mekaniğini, hikâye parçasını yaz…');
          editor.mount();
          S.simpleEditors.set('new', editor);
        }
      }, 0);
    } else {
      $("nw-body").value = "";
    }
    S.newImages = []; S.newVideos = []; renderNewThumbs(); toast("Not eklendi");
  }
});

function mountNewNoteEditor() {
  if (!S.yjsClient || !S.yjsStore || S.simpleEditors.has('new')) return;
  const mountEl = $("nw-body");
  if (!mountEl) return;
  const editor = new SimpleEditor('new', S.yjsClient, S.yjsStore, mountEl, 'Fikrini, mekaniğini, hikâye parçasını yaz…');
  editor.mount();
  S.simpleEditors.set('new', editor);
}

/* ---------- filters ---------- */
/* starred open notes live in their own tab and leave the work desk; starred finished notes stay in Bitenler */
function inView(n) { return S.view === "done" ? n.status === "bitti" : n.status !== "bitti" && (S.view === "star") === !!n.starred; }
function setView(v) {
  if (v !== "chat") S.unreadFrom = null;
  // Clean up previous view's listeners
  if (S.view && S.view !== v) {
    clearListeners('chat'); // chat-specific listeners
    clearListeners('upd');  // update/build listeners
    clearListeners('cards'); // card/list listeners
    clearListeners('chat-typing'); // chat typing indicators
  }
  S.view = v; S.f.status = "all";
  if (v !== "chat") S.unreadFrom = null;
  const chat = v === "chat", upd = v === "upd", wide = chat || upd;
  $("main-content").classList.toggle("chatmode", wide);
  // Use explicit attribute manipulation for reliability
  if (chat) { $("chat").removeAttribute("hidden"); } else { $("chat").setAttribute("hidden", ""); }
  if (upd) { $("upd").removeAttribute("hidden"); } else { $("upd").setAttribute("hidden", ""); }
  if (wide) { $("cards").setAttribute("hidden", ""); $("mainbar").setAttribute("hidden", ""); } else { $("cards").removeAttribute("hidden"); $("mainbar").removeAttribute("hidden"); }
  if (upd) { markUpdSeen(); renderUpd(); }
  renderFilters(); renderCards();
  if (chat) { renderChat(true); markChatSeen(); setSafeTimeout(() => $("chat-in").focus(), 0); }
}
addSafeListener($("tab-active"), "click", () => setView("active"), {}, 'tab-active-click');
addSafeListener($("tab-star"), "click", () => setView("star"), {}, 'tab-star-click');
addSafeListener($("tab-done"), "click", () => setView("done"), {}, 'tab-done-click');
addSafeListener($("tab-chat"), "click", () => setView("chat"), {}, 'tab-chat-click');
addSafeListener($("tab-upd"), "click", () => setView("upd"), {}, 'tab-upd-click');
addSafeListener($("q"), "input", e => { S.f.q = e.target.value.trim().toLocaleLowerCase("tr"); renderCards(); }, {}, 'q-input');
function seg(boxId, opts, key) {
  const box = $(boxId); box.replaceChildren();
  for (const [v, n] of opts) box.append(h("button", {
    type: "button", "aria-pressed": String(S.f[key] === v),
    onclick: () => { S.f[key] = v; renderFilters(); renderCards(); }
  }, n));
}
function renderFilters() {
  seg("flt-who", [["all", "Hepsi"], ["me", "Benim"], ["them", "Arkadaşın"]], "who");
  const inDone = S.view === "done";
  $("lbl-status").hidden = $("flt-status").hidden = inDone;
  if (!inDone) {
    seg("flt-status", [["all", "Hepsi"]].concat(STATUS.filter(s => s[0] !== "bitti"), [["working", "İlgilenilen"]]), "status");
    $("flt-status").style.gridTemplateColumns = "repeat(2, 1fr)";
  }
  seg("flt-media", [["all", "Hepsi"], ["text", "Metin"], ["image", "Görsel"], ["video", "Video"]], "media");
  const box = $("flt-kinds"); box.replaceChildren();
  const count = k => S.notes.filter(n => inView(n) && (k === "all" || n.kind === k)).length;
  for (const [k, n] of [["all", "Hepsi"]].concat(KINDS)) box.append(h("button", {
    type: "button", class: k === "all" ? "chip" : "chip k", style: k !== "all" && kindVars(k), "aria-pressed": String(S.f.kind === k),
    onclick: () => { S.f.kind = k; renderFilters(); renderCards(); }
  }, k !== "all" && h("span", { class: "dot", style: `background:var(--k-${k})` }), n, h("span", { class: "n" }, count(k))));
}

/* ---------- main render ---------- */
/* fresh = changed by someone else since my last visit, unless I opened that note since */
function isFresh(n) {
  const keep = S.prevSeen;
  if (!keep) return false;
  S.prevSeen = Math.max(keep, (S.seenNotes || {})[n.id] || 0);
  try { return isFresh0(n); } finally { S.prevSeen = keep; }
}
/* red dot: someone else shared this note after my last visit and I haven't opened it yet */
function isUnseenNew(n) {
  const since = S.prevSeen || S.liveSince;
  if (!S.meId || n.author === S.meId || !since) return false;
  return n.createdAt > since && !(S.seenNotes || {})[n.id];
}
function isFresh0(n) {
  if (!S.prevSeen) return false;
  if (n.updatedAt > S.prevSeen && n.updatedBy !== S.meId) return true;
  if (Object.entries(n.votes || {}).some(([uid, val]) => val && uid !== S.meId && val.at > S.prevSeen)) return true;
  if (workers(n).some(w => w.id !== S.meId && w.at > S.prevSeen)) return true;
  if (Object.values(n.rvotes || {}).some(m => Object.entries(m || {}).some(([uid, val]) => val && uid !== S.meId && val.at > S.prevSeen))) return true;
  return (n.replies || []).some(r => r.at > S.prevSeen && r.a !== S.meId);
}
async function render() {
  try {
    const ids = new Set();
    for (const n of S.notes) { ids.add(n.author); ids.add(n.updatedBy); for (const r of n.replies || []) ids.add(r.a); }
    if (S.meId) ids.add(S.meId);
    for (const m of S.chat || []) ids.add(m.a);
    for (const u of S.updates || []) ids.add(u.a);
    if (S.settings && S.settings.progress && S.settings.progress.by) ids.add(S.settings.progress.by);
    if (S.settings && S.settings.createdBy) ids.add(S.settings.createdBy);
    const currentWorkshop = S.workshops.find(workshop => workshop.id === S.currentWorkshop);
    for (const id of Object.keys(currentWorkshop && currentWorkshop.members || {})) ids.add(id);
    if (typeof vrRoomParticipantsIds === "function") for (const id of vrRoomParticipantsIds()) ids.add(id);
    ids.delete(undefined); ids.delete(null);
    if (S.user && ids.size) S.profiles = await S.user.profiles([...ids]);
    computeColors(); S.lastIds = ids; watchPings(); renderAvList(); renderPeople(ids); renderNewKinds(); renderFilters(); renderCards(); renderEvents(); renderSheetLive(); renderChat(false); renderChatBadge(); renderUpd();
    if (typeof renderVoiceRoomUI === "function") renderVoiceRoomUI();
  } catch (e) {
    error("Render error:", e);
  }
}
/* online status: everyone with the page open is in the room; closing the tab leaves it */
const PRES = { on: "cevrimici", away: "arka planda", off: "cevrimdisi" };
S.online = {};
async function startPresence() {
  try {
    const room = window.claude && window.claude.use ? await window.claude.use("room") : null;
    if (!room) return voiceFallback();
    S.room = room;
    const push = () => { room.presence({ visible: !document.hidden }).catch(() => {}); if (document.hidden) markLastSeen(S.meId); };
    push();
    addSafeListener(document, "visibilitychange", push, {}, 'presence-visibilitychange');
    addSafeListener(window, "pagehide", () => markLastSeen(S.meId), {}, 'presence-pagehide');
    /* typing indicator: presence.typing is true while I type, cleared 3 s after the last key or on send */
    let typingTimer = null, typingOn = false;
    const setTyping = v => { if (v !== typingOn) { typingOn = v; room.presence({ typing: v }).catch(() => {}); } };
    addSafeListener($("chat-in"), "input", () => {
      setTyping(!!$("chat-in").value.trim());
      clearSafeTimeout(typingTimer); typingTimer = setSafeTimeout(() => setTyping(false), 3000);
    }, {}, 'chat-typing-input');
    addSafeListener($("f-chat"), "submit", () => { clearSafeTimeout(typingTimer); setTyping(false); }, {}, 'chat-typing-submit');
    addSafeListener($("chat-in"), "keydown", e => { if (e.key === "Enter" && !e.shiftKey) { clearSafeTimeout(typingTimer); setTyping(false); } }, {}, 'chat-typing-keydown');
    addSafeListener($("chat-in"), "blur", () => { clearSafeTimeout(typingTimer); setTyping(false); }, {}, 'chat-typing-blur');
    room.onPeers(ch => {
      const typing = new Set();
      for (const p of ch.peers) if (p.kind === "viewer" && p.by && p.by !== S.meId && p.presence && p.presence.typing === true) typing.add(p.by);
      S.typing = typing; renderTyping();
      for (const p of ch.left)
        if (p.kind === "viewer" && p.by && p.by !== S.meId && !ch.peers.some(q => q.by === p.by)) markLastSeen(p.by);
      const on = {};
      for (const p of ch.peers) if (p.kind === "viewer" && p.by) {
        const vis = !p.presence || p.presence.visible !== false;
        on[p.by] = on[p.by] === "on" || vis ? "on" : "away";
      }
      S.online = on;
      renderPeople(S.lastIds || new Set());
    }, () => {});
    startVoiceCall(room);
  } catch (e) {
    error("startPresence error:", e);
    voiceFallback();
  }
}
/* live voice chat: WebRTC audio between everyone who joined, signalled over room topic "voice";
   presence.voice marks who is in the call, and of each pair the lower peer label sends the offer */
// Artifact cercevesi mikrofonu engelliyor; sesli sohbet GitHub Pages'teki sayfada acilir.
function openVoicePage() {
  window.open("https://dukkanci.github.io/-oyun-atolyesi/efsane-proje/ses/#" + ((S.settings && S.settings.createdAt) || ""), "_blank");
  toast("Sesli sohbet yeni sekmede açılıyor");
}
/* room yoksa da 📞 görünsün: doğrudan GitHub sayfasını açar */
function voiceFallback() {
  if ($("vroom")) return;
  $("vcall").hidden = false;
  $("vc-join").textContent = "📞 Sesli sohbet başlat";
  addSafeListener($("vc-join"), "click", openVoicePage, {}, 'vc-join-fallback');
}
function startVoiceCall(room) {
  if (!window.RTCPeerConnection || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return voiceFallback();
  const V = { me: null, stream: null, muted: false, pcs: {}, pend: {} };
  const box = $("vcall"); box.hidden = false;
  const sig = (to, kind, extra) => room.emit("voice", Object.assign({ to, kind }, extra)).catch(() => {});
  const close = peer => {
    const pc = V.pcs[peer]; if (!pc) return;
    delete V.pcs[peer]; delete V.pend[peer];
    try { pc.close(); } catch (e) {}
    const a = document.getElementById("vc-a-" + peer); if (a) a.remove();
  };
  const makePc = peer => {
    if (V.pcs[peer]) return V.pcs[peer];
    const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    V.pcs[peer] = pc; V.pend[peer] = [];
    V.stream.getTracks().forEach(t => pc.addTrack(t, V.stream));
    pc.onicecandidate = e => { if (e.candidate) sig(peer, "ice", { cand: e.candidate.toJSON() }); };
    pc.ontrack = e => {
      let a = document.getElementById("vc-a-" + peer);
      if (!a) { a = document.createElement("audio"); a.id = "vc-a-" + peer; a.autoplay = true; a.hidden = true; document.body.appendChild(a); }
      a.srcObject = e.streams[0]; a.play().catch(() => {});
    };
    pc.onconnectionstatechange = () => { if (pc.connectionState === "failed") close(peer); };
    return pc;
  };
  const flush = async peer => {
    const pc = V.pcs[peer], q = V.pend[peer] || [];
    V.pend[peer] = [];
    for (const c of q) await pc.addIceCandidate(c).catch(() => {});
  };
  const callPeers = () => room.peers().filter(p => !p.sameTab && p.presence && p.presence.voice === true);
  const sync = () => {
    const mine = room.peers().find(p => p.sameTab); if (mine) V.me = mine.peer;
    const inCall = callPeers();
    if (V.stream && V.me) {
      for (const p of inCall) if (!V.pcs[p.peer] && V.me < p.peer) {
        const pc = makePc(p.peer);
        pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => sig(p.peer, "offer", { sdp: pc.localDescription.sdp })).catch(() => close(p.peer));
      }
      for (const peer of Object.keys(V.pcs)) if (!inCall.some(p => p.peer === peer)) close(peer);
    }
    const who$ = $("vc-who"); who$.textContent = "";
    const ids = [...new Set(inCall.filter(p => p.kind === "viewer" && p.by).map(p => p.by))];
    if (V.stream) ids.unshift(S.meId);
    if (ids.length) {
      who$.append("Sesli sohbette: ");
      ids.forEach((id, i) => {
        if (i) who$.append(", ");
        const muted = id === S.meId ? V.muted : inCall.some(p => p.by === id && p.presence.vm === true);
        who$.append(h("span", { class: muted ? "" : "talk" }, who(id) + (muted ? " 🔇" : "")));
      });
    }
    box.classList.toggle("on", !!V.stream);
    $("vc-join").textContent = V.stream ? "📴 Ayril" : ids.length ? "📞 Sesli sohbete katil" : "📞 Sesli sohbet baslat";
    $("vc-mute").hidden = !V.stream;
    $("vc-mute").textContent = V.muted ? "🔇" : "🎙️";
    $("vc-mute").classList.toggle("muted", V.muted);
  };
  room.on("voice", async m => {
    const d = m.data;
    if (m.sameTab || !V.stream || !d || d.to !== V.me || typeof d.kind !== "string") return;
    const from = m.peer;
    try {
      if (d.kind === "offer" && typeof d.sdp === "string") {
        close(from);
        const pc = makePc(from);
        await pc.setRemoteDescription({ type: "offer", sdp: d.sdp });
        await flush(from);
        await pc.setLocalDescription(await pc.createAnswer());
        sig(from, "answer", { sdp: pc.localDescription.sdp });
      } else if (d.kind === "answer" && typeof d.sdp === "string" && V.pcs[from]) {
        await V.pcs[from].setRemoteDescription({ type: "answer", sdp: d.sdp });
        await flush(from);
      } else if (d.kind === "ice" && d.cand && typeof d.cand === "object") {
        const pc = V.pcs[from];
        if (pc && pc.remoteDescription) await pc.addIceCandidate(d.cand).catch(() => {});
        else (V.pend[from] = V.pend[from] || []).push(d.cand);
      } else if (d.kind === "bye") close(from);
    } catch (e) { close(from); }
  }, () => {});
  room.onPeers(sync, () => {});
  const leave = () => {
    if (!V.stream) return;
    for (const peer of Object.keys(V.pcs)) { sig(peer, "bye"); close(peer); }
    V.stream.getTracks().forEach(t => t.stop());
    V.stream = null; V.muted = false;
    room.presence({ voice: null, vm: null }).catch(() => {});
    sync();
  };
  addSafeListener($("vc-join"), "click", async () => {
    if (V.stream) return leave();
    try {
      V.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      return openVoicePage();
    }
    V.muted = false;
    room.presence({ voice: true, vm: false }).catch(() => {});
    sync();
    toast("Sesli sohbete katildin");
  }, {}, 'vc-join-click');
  addSafeListener($("vc-mute"), "click", () => {
    if (!V.stream) return;
    V.muted = !V.muted;
    V.stream.getAudioTracks().forEach(t => (t.enabled = !V.muted));
    room.presence({ vm: V.muted }).catch(() => {});
    sync();
  }, {}, 'vc-mute-click');
  addSafeListener(window, "pagehide", leave, {}, 'voice-pagehide');
}
/* last time someone was online: written when their tab hides or closes, and by whoever sees them leave */
S.lastSeenOnline = {};
function markLastSeen(id) { if (S.db && id) S.db.doc("lastseen/" + id).set({ at: Date.now() }).catch(() => {}); }
function presLabel(id, st) {
  const at = S.lastSeenOnline[id];
  return PRES[st] + (st === "off" && at && typeof at === 'number' && !isNaN(at) ? " · son gorulme " + ago(at) : "");
}
setSafeInterval(() => { if (S.lastIds) renderPeople(S.lastIds); }, 60000);
S.typing = new Set();
function renderTyping() {
  const box = $("typing"), ids = [...S.typing];
  box.hidden = !ids.length;
  box.replaceChildren();
  if (!ids.length) return;
  ids.forEach((id, i) => { if (i) box.append(", "); box.append(nameEl(id)); });
  box.append(" yaziyor", h("span", { class: "tdots", "aria-hidden": "true" }, h("i"), h("i"), h("i")));
}
function renderOnlineLine() {
  const box = $("chat-online"); if (!box) return;
  box.replaceChildren();
  if (!S.room) return;
  for (const id of S.lastIds || []) if (id !== S.meId) {
    const st = S.online[id] || "off";
    box.append(h("span", { class: "pst2 " + st }, h("span", { class: "pdot inl " + st }), who(id) + " " + presLabel(id, st)));
  }
}
function renderPeople(ids) {
  renderOnlineLine();
  const box = $("people"); box.replaceChildren();
  for (const id of ids) {
    const st = id === S.meId ? "on" : S.room ? (S.online[id] || "off") : null;
    const chip = h("span", { class: "ppl", title: who(id) + (st ? " · " + PRES[st] : "") },
      h("span", { class: "avwrap" }, avatar(id), st ? h("span", { class: "pdot " + st }) : null), nameEl(id),
      st && id !== S.meId ? h("span", { class: "pst2 " + st }, presLabel(id, st)) : null);
    if (id !== S.meId && S.canWrite && S.meId) {
      const out = S.pingOut[id];
      let st = "";
      if (out && out.from === S.meId) {
        const seenAt = out.seenAt;
        const at = out.at;
        if (seenAt && typeof seenAt === 'number' && at && typeof at === 'number' && seenAt >= at) {
          st = "gördü ✓";
        } else if (at) {
          st = "bekliyor…";
        }
      }
      chip.append(h("button", { class: "pingbtn", type: "button", title: "Dürt: sesli uyarı gider", onclick: () => sendPing(id) }, "Dürt"),
        ...(st ? [h("span", { class: "pst" }, st)] : []));
    }
    box.append(chip);
  }
  renderTotals();
}
function renderCards() {
  const f = S.f;
  const list = S.notes.filter(n =>
    (f.kind === "all" || n.kind === f.kind) &&
    inView(n) &&
    (!f.fresh || isFresh(n)) &&
    (S.view === "done" || f.status === "all" || (f.status === "working" ? workers(n).length > 0 : n.status === f.status)) &&
    mediaOk(n, f.media) &&
    (f.who === "all" || (f.who === "me") === (n.author === S.meId)) &&
    (!f.q || ((n.title || "") + " " + (n.body || "")).toLocaleLowerCase("tr").includes(f.q))
  ).sort((a, b) => byPin(a, b) || byStar(a, b));
  const viewAll = S.notes.filter(inView);
  const doneAll = S.notes.filter(n => n.status === "bitti");
  $("count").textContent = list.length + " / " + viewAll.length + " not";
  $("fresh-clear").hidden = !f.fresh;
  const starAll = S.notes.filter(n => n.status !== "bitti" && n.starred).length;
  $("n-active").textContent = S.notes.length - doneAll.length - starAll;
  $("n-star").textContent = starAll;
  $("n-done").textContent = doneAll.length;
  $("tab-active").setAttribute("aria-selected", String(S.view === "active"));
  $("tab-star").setAttribute("aria-selected", String(S.view === "star"));
  $("tab-done").setAttribute("aria-selected", String(S.view === "done"));
  $("tab-chat").setAttribute("aria-selected", String(S.view === "chat"));
  $("tab-upd").setAttribute("aria-selected", String(S.view === "upd"));
  const sum = $("donesum"); sum.replaceChildren();
  sum.hidden = S.view !== "done" || !doneAll.length;
  if (!sum.hidden) {
    sum.append(h("span", { class: "label" }, "Bitirdikleriniz"));
    for (const [k, t] of KINDS) {
      const c = doneAll.filter(n => n.kind === k).length;
      if (c) sum.append(h("span", { class: "tag", style: kindVars(k) }, KICON[k] + " " + c + " " + t));
    }
  }
  const box = $("cards"); box.replaceChildren();
  if (S.notes.length && !viewAll.length) {
    box.append(S.view === "done"
      ? h("div", { class: "empty" }, h("strong", {}, "Henüz biten bir şey yok"), "Bir notu açıp ✓ Bitti dediğinizde buraya taşınır ve çalışma masasından kalkar.")
      : S.view === "star"
      ? h("div", { class: "empty" }, h("strong", {}, "Henüz yıldızlı görev yok"), "Çalışma masasındaki bir notun ☆ düğmesine bastığında buraya taşınır; yıldızı kaldırınca masaya geri döner.")
      : h("div", { class: "empty" }, h("strong", {}, "Masa tertemiz"), "Her şey bitmiş ya da yıldızlı. Yıldızlıları ★ Yıldızlılar, bitenleri ✓ Bitenler sekmesinde bulabilir ya da yeni bir not ekleyebilirsin."));
    return;
  }
  if (!S.notes.length) {
    box.append(h("div", { class: "empty" }, h("strong", {}, "Atölye boş"),
      "Soldaki kutudan ilk notu ekle: bir oyun fikri, bir mekanik ya da yapılacak bir iş. Arkadaşın girdiğinde hepsini görecek."));
    return;
  }
  if (!list.length) { box.append(h("div", { class: "empty" }, h("strong", {}, "Eşleşen not yok"), "Filtreleri ya da aramayı değiştir.")); return; }
  for (const n of list) {
    const rc = (n.replies || []).length;
    box.append(h("div", {
      role: "button", tabindex: "0", class: "card" + (n.status === "bitti" ? " done" : "") + (n.starred ? " starred" : "") + (n.pinned ? " pinned" : ""), style: kindVars(n.kind) + ";--uc:" + ucol(n.author),
      onclick: () => openSheet(n.id),
      onkeydown: e => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openSheet(n.id); } }
    },
      isUnseenNew(n) && h("span", { class: "reddot", title: "Yeni paylaşıldı, henüz açmadın", "aria-label": "Yeni not" }),
      isFresh(n) && h("span", { class: "newdot" }, "yeni"),
      n.pinned && h("span", { class: "pin-badge", title: "Sabitlenmiş" }, "📌"),
      h("div", { class: "meta" }, h("span", { class: "tag" }, (KICON[n.kind] || "") + " " + (KIND[n.kind] || n.kind)),
        n.status !== "acik" && h("span", { class: "status " + n.status },
          n.status === "bitti" ? "✓ Bitti · " + ago(n.doneAt || n.updatedAt) : STATUS_N[n.status]), starBtn(n), pinBtn(n)),
      workBanner(n),
      h("h3", {}, n.title),
      cardMedia(n),
      n.body && h("div", { class: "body" }, n.body),
      links(n.body).length ? h("div", { class: "lnks" }, links(n.body).slice(0, 3).map(linkCard)) : null,
      n.kind === "fikir" && voteBox(n),
      h("div", { class: "meta" }, h("span", { class: "by" }, avatar(n.author, "sm"), nameEl(n.author)), h("span", {}, ago(n.createdAt)), workBtn(n), finishBtn(n)),
      rc ? h("div", { class: "card-replies" },
        rc > 3 && h("div", { class: "more" }, "+" + (rc - 3) + " önceki yanıt"),
        n.replies.slice(-3).map(r => h("div", { class: "cr" }, avatar(r.a, "sm"),
          h("div", { style: "--uc:" + ucol(r.a) }, h("span", { class: "crw" }, nameEl(r.a), " · " + ago(r.at)), h("div", { class: "crt" }, linkify(r.t)), n.kind === "fikir" ? replyVotes(n, r, true) : null)))
      ) : null
    ));
  }
}
/* ---------- links ---------- */
const URL_RE = /https?:\/\/[^\s<>"']+/g;
const links = text => [...new Set((text || "").match(URL_RE) || [])];
function linkCard(u) {
  let host;
  try { host = new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return null; }
  const yt = /(^|\.)youtube\.com$|^youtu\.be$/.test(host);
  return h("a", { class: "lnk" + (yt ? " yt" : ""), href: u, target: "_blank", rel: "noopener noreferrer",
    title: "Yeni sekmede aç", onclick: e => e.stopPropagation() },
    h("span", { class: "lk" }, yt ? "▶ YouTube" : "↗ " + host), h("span", { class: "lu" }, u));
}
function linkify(text) {
  const out = []; let last = 0;
  for (const m of (text || "").matchAll(URL_RE)) {
    out.push(text.slice(last, m.index));
    out.push(h("a", { href: m[0], target: "_blank", rel: "noopener noreferrer", onclick: e => e.stopPropagation() }, m[0]));
    last = m.index + m[0].length;
  }
  out.push((text || "").slice(last));
  return out;
}

/* ---------- who is working on what ---------- */
const workers = n => Object.entries(n.working || {}).filter(([, v]) => v).sort((a, b) => a[1].at - b[1].at).map(([id, v]) => ({ id, at: v.at }));
/* someone else claimed it and I haven't joined: I may not close or delete it */
function lockedFor(n) {
  const ws = workers(n);
  return ws.length && !ws.some(w => w.id === S.meId) ? ws : null;
}
function lockMsg(n, del) {
  const names = workers(n).map(w => who(w.id)).join(" ve ");
  return names + " bu konuyla ilgileniyor. " + (del ? "Silmek" : "Bitirmek") + " için önce “Ben ilgileniyorum” de ya da " + names + " bitirsin.";
}
function workBanner(n) {
  const ws = workers(n);
  if (!ws.length || n.status === "bitti") return null;
  return h("div", { class: "working" }, h("span", { class: "wico", "aria-hidden": "true" }, "⚒"),
    h("div", { class: "wl" }, ws.map(w => h("span", { class: "wp" }, avatar(w.id, "sm"), nameEl(w.id))),
      h("span", { class: "ws" }, "ilgileniyor · " + ago(ws[0].at) + " başladı")));
}
function workBtn(n) {
  if (!S.canWrite || !S.meId || n.status === "bitti") return null;
  const mine = !!(n.working || {})[S.meId];
  return h("button", { type: "button", class: "wb" + (mine ? " on" : ""), "aria-pressed": String(mine),
    onclick: e => { e.stopPropagation(); toggleWork(n); } }, mine ? "⚒ İlgileniyorsun · bırak" : "⚒ Ben ilgileniyorum");
}
/* one-click finish straight from the card (same rules as the sheet's ✓ Bitti) */
function finishBtn(n) {
  if (!S.canWrite || !S.meId || n.status === "bitti" || lockedFor(n)) return null;
  return h("button", { type: "button", class: "wb fin", title: "Notu bitti olarak işaretle",
    onclick: e => { e.stopPropagation(); finishNote(n.id); } }, "✓ Bitir");
}
async function finishNote(id) {
  const cur = S.notes.find(x => x.id === id); if (!cur || cur.status === "bitti") return;
  if (lockedFor(cur)) { toast(lockMsg(cur)); return; }
  const at = Date.now();
  if (await write(() => S.db.doc("notes/" + id).update({ status: "bitti", doneAt: at, updatedAt: at, updatedBy: S.meId })))
    toast("Bitti! Not, Bitenler paneline taşındı");
}
async function toggleWork(n) {
  const mine = !!(n.working || {})[S.meId], at = Date.now();
  const patch = { working: { [S.meId]: mine ? null : { at } } };
  if (!mine && n.status === "acik") patch.status = "suruyor";
  if (await write(() => S.db.doc("notes/" + n.id).update(patch)))
    toast(mine ? "Artık bu konuyla ilgilenmiyorsun" : "Herkes bu konuyla ilgilendiğini görüyor");
}

/* ---------- stars: shared by the whole team, anyone may star any note (not limited to the author) ---------- */
const byStar = (a, b) => (b.starred ? 1 : 0) - (a.starred ? 1 : 0);
function starBtn(n) {
  const on = !!n.starred, can = !!(S.canWrite && S.meId);
  return h("button", { type: "button", class: "star" + (on ? " on" : ""), "aria-pressed": String(on), disabled: !can,
    "aria-label": on ? "Yıldızı kaldır" : "Yıldızla",
    title: on ? "Yıldızlı" + (n.starred.by ? " · " + who(n.starred.by) + " yıldızladı" : "") + (can ? " · kaldırmak için tıkla" : "") : "Önemli: yıldızla, hep en başta dursun",
    onclick: e => { e.stopPropagation(); toggleStar(n.id); } }, on ? "★" : "☆");
}
async function toggleStar(id) {
  const cur = S.notes.find(x => x.id === id); if (!cur || !S.meId) return;
  const on = !cur.starred;
  if (await write(() => S.db.doc("notes/" + id).update({ starred: on ? { by: S.meId, at: Date.now() } : null })))
    toast(on ? (cur.status === "bitti" ? "Yıldızlandı" : "Yıldızlandı, not ★ Yıldızlılar sekmesine taşındı") : (cur.status === "bitti" ? "Yıldız kaldırıldı" : "Yıldız kaldırıldı, not çalışma masasına döndü"));
}

/* ---------- pins: pinned notes sit at the very top (above starred) ---------- */
const byPin = (a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.pinnedAt || 0) - (a.pinnedAt || 0);
function pinBtn(n) {
  const on = !!n.pinned, can = !!(S.canWrite && S.meId);
  return h("button", { type: "button", class: "pin" + (on ? " on" : ""), "aria-pressed": String(on), disabled: !can,
    "aria-label": on ? "Sabitlemeyi kaldır" : "Sabitle",
    title: on ? "Sabitlenmiş" + (n.pinnedBy ? " · " + who(n.pinnedBy) + " sabitledi" : "") + (can ? " · kaldırmak için tıkla" : "") : "Önemli: sabitle, her zaman en üstte dursun",
    onclick: e => { e.stopPropagation(); togglePin(n.id); } }, on ? "📌" : "📍");
}
async function togglePin(id) {
  const cur = S.notes.find(x => x.id === id); if (!cur || !S.meId) return;
  const on = !cur.pinned;
  const patch = on ? { pinned: true, pinnedAt: Date.now(), pinnedBy: S.meId } : { pinned: null, pinnedAt: null, pinnedBy: null };
  if (await write(() => S.db.doc("notes/" + id).update(patch)))
    toast(on ? (cur.status === "bitti" ? "Sabitlendi" : "Sabitlendi, not en üstte duracak") : (cur.status === "bitti" ? "Sabitleme kaldırıldı" : "Sabitleme kaldırıldı, not normal sıraya döndü"));
}

/* ---------- idea voting ---------- */
const vget = (n, id) => { const x = (n.votes || {})[id]; return x && x.v || null; };
function voteBox(n) {
  const people = [...new Set((S.colorOrder || []).concat(Object.keys(n.votes || {})))].filter(Boolean);
  if (!people.length && S.meId) people.push(S.meId);
  const yes = people.filter(id => vget(n, id) === "yes").length, no = people.filter(id => vget(n, id) === "no").length;
  const [cls, text] = people.length && yes === people.length ? ["ok", "✓ Onaylandı"]
    : people.length && no === people.length ? ["bad", "✕ Reddedildi"]
    : yes && no ? ["mixed", "Görüş ayrılığı"]
    : ["wait", "Oy bekleniyor"];
  const mine = vget(n, S.meId);
  const btns = S.canWrite && S.meId ? [
    h("button", { type: "button", class: "vb yes" + (mine === "yes" ? " on" : ""), "aria-pressed": String(mine === "yes"),
      onclick: () => vote(n.id, mine === "yes" ? null : "yes") }, "✓ Onayla"),
    h("button", { type: "button", class: "vb no" + (mine === "no" ? " on" : ""), "aria-pressed": String(mine === "no"),
      onclick: () => vote(n.id, mine === "no" ? null : "no") }, "✕ Reddet")
  ] : [];
  return h("div", { class: "votes", onclick: e => e.stopPropagation() },
    h("div", { class: "vhead" }, h("span", { class: "verdict " + cls }, text), btns),
    h("div", { class: "voters" }, people.map(id => {
      const v = vget(n, id);
      return h("span", { class: "voter " + (v || "wait") }, avatar(id, "sm"), nameEl(id),
        h("span", { class: "vv" }, v === "yes" ? "✓ onayladı" : v === "no" ? "✕ reddetti" : "bekliyor"));
    })));
}
const rkey = r => r.a + "_" + r.at;
function replyVotes(n, r, compact) {
  const ents = Object.entries(((n.rvotes || {})[rkey(r)]) || {}).filter(([, v]) => v);
  const yesIds = ents.filter(([, v]) => v.v === "yes").map(([id]) => id);
  const noIds = ents.filter(([, v]) => v.v === "no").map(([id]) => id);
  const mineE = ents.find(([id]) => id === S.meId), mine = mineE ? mineE[1].v : null;
  const can = !!(S.canWrite && S.meId);
  const btn = (v, label, ids) => h("button", { type: "button", class: "rv " + v + (mine === v ? " on" : ""), disabled: !can,
    "aria-pressed": String(mine === v), "aria-label": (v === "yes" ? "Onayla" : "Reddet") + ", " + ids.length + " oy",
    title: ids.length ? ids.map(who).join(", ") : "Henüz kimse",
    onclick: e => { e.stopPropagation(); voteReply(n.id, r, mine === v ? null : v); } }, label + " " + ids.length);
  return h("div", { class: "rvotes", onclick: e => e.stopPropagation() },
    btn("yes", "✓", yesIds), btn("no", "✕", noIds),
    !compact && ents.length ? h("span", { class: "rvn" }, ents.map(([id, v]) => h("span", {}, nameEl(id), v.v === "yes" ? " onayladı" : " reddetti"))) : null);
}
async function voteReply(noteId, r, v) {
  if (!S.meId) return;
  const at = Date.now();
  await write(() => S.db.doc("notes/" + noteId).update({ rvotes: { [rkey(r)]: { [S.meId]: v ? { v, at } : null } } }));
}
async function vote(id, v) {
  if (!S.meId) return;
  const at = Date.now();
  if (await write(() => S.db.doc("notes/" + id).update({ votes: { [S.meId]: v ? { v, at } : null } })))
    toast(v === "yes" ? "Onay verdin" : v === "no" ? "Reddettin" : "Oyunu geri aldın");
}

const EVENTS_PREVIEW = 7;
const EVENTS_MAX = 40;
function renderEvents() {
  const evs = [];
  const addEvent = (at, by, text, note) => {
    if (typeof at === 'number' && !isNaN(at)) evs.push({ at, by, text, note });
  };
  for (const n of S.notes) {
    addEvent(n.createdAt, n.author, "not ekledi: ", n);
    if (n.updatedAt - n.createdAt > 2000 && !(n.replies || []).some(r => r.at === n.updatedAt))
      addEvent(n.updatedAt, n.updatedBy, "notu güncelledi: ", n);
    for (const r of n.replies || []) addEvent(r.at, r.a, "yanıt yazdı: ", n);
    for (const [uid, val] of Object.entries(n.votes || {})) if (val) addEvent(val.at, uid, val.v === "yes" ? "onay verdi: " : "reddetti: ", n);
    for (const w of workers(n)) addEvent(w.at, w.id, "ilgilenmeye başladı: ", n);
    if (n.starred && n.starred.at) addEvent(n.starred.at, n.starred.by, "★ yıldızladı: ", n);
    for (const m of Object.values(n.rvotes || {})) for (const [uid, val] of Object.entries(m || {}))
      if (val) addEvent(val.at, uid, val.v === "yes" ? "bir yorumu onayladı: " : "bir yorumu reddetti: ", n);
  }
  evs.sort((a, b) => b.at - a.at);
  const box = $("events"); box.replaceChildren();
  const panel = $("log-panel"), moreBtn = $("events-more");
  const total = Math.min(evs.length, EVENTS_MAX);
  const canExpand = total > EVENTS_PREVIEW;
  const expanded = !!S.eventsExpanded && canExpand;
  if (panel) panel.classList.toggle("expanded", expanded);
  if (moreBtn) {
    moreBtn.hidden = !canExpand;
    moreBtn.textContent = expanded ? "Daha az göster" : "Daha fazlasını göster";
    moreBtn.setAttribute("aria-expanded", String(expanded));
  }
  if (!evs.length) { box.append(h("p", { class: "hint" }, "İkinizin eklediği, düzenlediği ve yanıtladığı her şey burada sırayla görünür.")); return; }
  const visible = expanded ? evs.slice(0, EVENTS_MAX) : evs.slice(0, EVENTS_PREVIEW);
  for (const e of visible) box.append(h("div", {
    class: "ev" + (S.prevSeen && e.at > S.prevSeen && e.by !== S.meId ? " fresh" : ""),
    role: "button", tabindex: "0", onclick: () => openSheet(e.note.id),
    onkeydown: ev => { if (ev.key === "Enter") openSheet(e.note.id); }
  }, avatar(e.by, "sm"), h("div", {},
    h("div", { class: "what" }, nameEl(e.by), " " + e.text, e.note.title),
    h("div", { class: "when" }, ago(e.at)))));
  if (!expanded) box.scrollTop = 0;
}
if ($("events-more")) {
  addSafeListener($("events-more"), "click", () => {
    S.eventsExpanded = !S.eventsExpanded;
    renderEvents();
  }, {}, 'events-more-click');
}

/* ---------- detail sheet ---------- */
function closeSheet() {
  // Destroy TipTap editor if it exists for the current open note
  if (S.openId && S.simpleEditors.has(S.openId)) {
    const editor = S.simpleEditors.get(S.openId);
    editor.destroy();
    S.simpleEditors.delete(S.openId);
  }
  // Clean up all sheet-specific listeners
  clearListeners('sheet');
  clearListeners('sh-reply-keydown');
  clearListeners('sh-reply-input'); // for future use
  // Clear dynamic reply editor listeners (will be handled by clearListeners with prefix if we use a common prefix)
  // For now, we clear known static IDs and rely on the fact that dynamic IDs like 'redit-input-{k}'
  // are recreated on each renderSheetLive, so old ones become orphaned but won't accumulate infinitely
  // since k (reply key) changes per reply
  S.openId = null;
  S.rEdit = null;
  S.rDel = null;
  $("sheet-root").replaceChildren();
}
addSafeListener(document, "keydown", e => {
  if (e.key !== "Escape") return;
  const lb = document.querySelector(".lightbox");
  if (lb) lb.remove(); else if (S.openId) closeSheet();
}, {}, 'global-escape');

function openSheet(id) {
  const n = S.notes.find(x => x.id === id); if (!n) return;
  S.openId = id;
  markNoteSeen(id);
  const ref = S.db.doc("notes/" + id);
  const kindSel = h("select", { class: "field", id: "sh-kind" }, KINDS.map(([k, t]) => h("option", { value: k, selected: n.kind === k }, t)));
  const statSel = h("select", { class: "field", id: "sh-status" }, STATUS.map(([k, t]) => h("option", { value: k, selected: n.status === k }, t)));
  const titleIn = h("input", { class: "title-in", id: "sh-title", value: n.title, maxlength: "120", "aria-label": "Baslik" });

  // Use TipTap editor in collaborative mode, textarea otherwise
  let bodyIn;
  if (S.collabEnabled) {
    bodyIn = h("div", { class: "field", id: "sh-editor", "data-placeholder": "Fikrini, mekaniğini, hikâye parçasını yaz…", style: "min-height:280px" });
  } else {
    bodyIn = h("textarea", { class: "field", id: "sh-body", rows: "8", "aria-label": "Not" });
    bodyIn.value = n.body || "";
  }

  const saveErr = h("p", { class: "err" });
  const delBox = h("div", {});
  /* only the note's author may edit its content or delete it; others can still finish / reopen */
  const own = n.author === S.meId;
  if (!own) {
    titleIn.readOnly = true; bodyIn.readOnly = true; kindSel.disabled = true; statSel.disabled = true;
    titleIn.classList.add("ro"); bodyIn.classList.add("ro");
  }

  // Mount SimpleEditor after sheet is rendered
  const mountSimpleEditor = () => {
    if (S.collabEnabled && S.yjsStore && !S.simpleEditors.has(id)) {
      const mountEl = $("sh-editor");
      if (mountEl) {
        const editor = new SimpleEditor(id, S.yjsClient, S.yjsStore, mountEl, 'Fikrini, mekaniğini, hikâye parçasını yaz…');
        editor.mount();
        S.simpleEditors.set(id, editor);
        // Set initial content from note
        if (n.body) {
          try {
            // SimpleEditor uses HTML content directly
            editor.setContent(n.body);
          } catch (e) {
            // If body is not valid HTML, ignore
          }
        }
      }
    }
  };

  const save = async () => {
    const cur = S.notes.find(x => x.id === id); if (!cur) return;

    // Get body content - from TipTap in collab mode, from textarea in non-collab
    let bodyContent = "";
    if (S.collabEnabled && S.simpleEditors.has(id)) {
      const editor = S.simpleEditors.get(id);
      bodyContent = editor.getContent();
    } else {
      bodyContent = $("sh-body").value.trim();
    }

    const patch = cur.author === S.meId
      ? { title: titleIn.value.trim() || cur.title, body: bodyContent, kind: kindSel.value, status: statSel.value }
      : { title: cur.title, body: cur.body || "", kind: cur.kind, status: statSel.value };
    if (patch.title === cur.title && patch.body === (cur.body || "") && patch.kind === cur.kind && patch.status === cur.status) { toast("Değişiklik yok"); return; }
    const finishing = patch.status === "bitti" && cur.status !== "bitti";
    if (finishing && lockedFor(cur)) { statSel.value = cur.status; saveErr.textContent = lockMsg(cur); return; }
    const reopening = cur.status === "bitti" && patch.status !== "bitti";
    patch.updatedAt = Date.now(); patch.updatedBy = S.meId;
    if (finishing) patch.doneAt = patch.updatedAt;

    let ok = false;
    if (S.collabEnabled && S.yjsStore) {
      // Use yjsStore for collaborative mode
      S.yjsStore.updateNote(id, patch);
      ok = true;
    } else {
      // Use Firebase for non-collaborative mode
      ok = await write(() => ref.update(patch), saveErr);
    }

    if (ok) {
      if (finishing) { closeSheet(); toast("Bitti! Not, Bitenler paneline taşındı"); }
      else if (reopening) { closeSheet(); toast(cur.starred ? "Not tekrar açıldı, ★ Yıldızlılar sekmesine döndü" : "Not tekrar çalışma masasına döndü"); }
      else toast("Kaydedildi");
    }
  };
  const askDelete = () => {
    const curD = S.notes.find(x => x.id === id);
    if (curD && curD.author !== S.meId) { saveErr.textContent = "Bu notu sadece yazan kişi silebilir."; return; }
    if (curD && lockedFor(curD)) { saveErr.textContent = lockMsg(curD, true); return; }
    delBox.replaceChildren(h("div", { class: "confirm" }, h("span", {}, "Bu not ve yanıtları silinsin mi?"),
      h("button", { class: "btn danger", type: "button", onclick: async () => {
        let ok = false;
        if (S.collabEnabled && S.yjsStore) {
          S.yjsStore.deleteNote(id);
          ok = true;
        } else {
          ok = await write(() => ref.delete(), saveErr);
        }
        if (ok) { closeSheet(); toast("Not silindi"); }
      } }, "Evet, sil"),
      h("button", { class: "btn ghost", type: "button", onclick: () => delBox.replaceChildren() }, "Vazgeç")));
  };

  const replyIn = h("textarea", { class: "field", id: "sh-reply", rows: "2", placeholder: "Yanıt yaz, Enter ile gönder…", style: "min-height:60px" });
  const sendReply = async () => {
    const t = replyIn.value.trim(); if (!t) return;
    const cur = S.notes.find(x => x.id === id); if (!cur) return;
    const at = Date.now();
    const replies = (cur.replies || []).concat([{ a: S.meId, t, at }]);
    let ok = false;
    if (S.collabEnabled && S.yjsStore) {
      S.yjsStore.updateNote(id, { replies, updatedAt: at, updatedBy: S.meId });
      ok = true;
    } else {
      ok = await write(() => ref.update({ replies, updatedAt: at, updatedBy: S.meId }), saveErr);
    }
    if (ok) replyIn.value = "";
  };
  addSafeListener(replyIn, "keydown", e => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendReply(); }
  }, {}, 'sh-reply-keydown');
  const addImgs = async e => {
    const files = [...e.target.files]; e.target.value = "";
    const got = await uploadMedia(files, saveErr); if (!got.images.length && !got.videos.length) return;
    const cur = S.notes.find(x => x.id === id); if (!cur) return;
    const at = Date.now();
    let ok = false;
    if (S.collabEnabled && S.yjsStore) {
      S.yjsStore.updateNote(id, { images: (cur.images || []).concat(got.images), videos: (cur.videos || []).concat(got.videos), updatedAt: at, updatedBy: S.meId });
      ok = true;
    } else {
      ok = await write(() => ref.update({ images: (cur.images || []).concat(got.images), videos: (cur.videos || []).concat(got.videos), updatedAt: at, updatedBy: S.meId }), saveErr);
    }
    if (ok) toast("Eklendi");
  };

  const sheet = h("div", { class: "scrim", onclick: e => { if (e.target === e.currentTarget) closeSheet(); } },
    h("div", { class: "sheet", role: "dialog", "aria-label": "Not ayrıntısı" },
      h("div", { class: "sheet-head" }, h("span", { class: "label", id: "sh-meta" }), h("span", { id: "sh-star", style: "margin-left:auto;display:inline-flex" }), h("button", { class: "btn ghost", type: "button", onclick: closeSheet }, "Kapat")),
      titleIn,
      h("div", { class: "row2" },
        h("label", {}, h("span", { class: "label" }, "Tür"), kindSel),
        h("label", {}, h("span", { class: "label" }, "Durum"), statSel)),
      h("div", { id: "sh-work", class: "actions" }),
      h("div", { id: "sh-votes" }),
      bodyIn,
      h("div", { class: "lnks", id: "sh-links" }),
      h("div", { class: "gallery", id: "sh-gallery" }),
      S.assets && h("label", { class: "btn sm", for: "sh-file" }, "Görsel / video ekle",
        h("input", { type: "file", id: "sh-file", accept: IMG_TYPES.concat(VID_TYPES).join(","), multiple: true, hidden: true, onchange: addImgs })),
      h("div", { class: "actions" },
        own && h("button", { class: "btn primary", type: "button", onclick: save }, "Değişiklikleri kaydet"),
        n.status !== "bitti"
          ? h("button", { class: "btn", type: "button", onclick: () => { statSel.value = "bitti"; save(); } }, "✓ Bitti")
          : h("button", { class: "btn", type: "button", onclick: () => { statSel.value = "acik"; save(); } }, "Tekrar aç"),
        own && h("button", { class: "btn ghost danger", type: "button", onclick: askDelete }, "Sil"),
        !own && h("span", { class: "hint", style: "flex-basis:100%" }, "Bu notu " + who(n.author) + " yazdı; içeriğini sadece o düzenleyip silebilir. Sen yanıt yazabilir, yıldızlayabilir, bitirebilirsin."),
        h("span", { class: "hint", id: "sh-changed" })),
      saveErr, delBox,
      h("span", { class: "label" }, "Konuşma"),
      h("div", { class: "replies", id: "sh-replies" }),
      replyIn,
      h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: sendReply }, "Yanıtla"),
        S.canWrite && (S.colorOrder || []).filter(x => x !== S.meId).map(pid =>
          h("button", { class: "pingbtn", type: "button", onclick: () => sendPing(pid, id) }, "Bu not için dürt: " + who(pid))),
        h("span", { class: "hint" }, "Enter gönderir · Shift + Enter yeni satır"))
    ));
  sheet.dataset.base = String(n.updatedAt);
  $("sheet-root").replaceChildren(sheet);
  renderSheetLive();
  renderCards(); renderTotals();
  titleIn.focus();
}
function renderSheetLive() {
  if (!S.openId) return;
  const n = S.notes.find(x => x.id === S.openId);
  if (!n) { closeSheet(); toast("Bu not silindi"); return; }
  const meta = $("sh-meta"); if (!meta) return;
  meta.textContent = who(n.author) + " yazdı · " + ago(n.createdAt);
  const shs = $("sh-star"); if (shs) shs.replaceChildren(starBtn(n));
  const base = Number($("sheet-root").firstChild.dataset.base);
  $("sh-changed").textContent = n.updatedAt > base && n.updatedBy !== S.meId
    ? who(n.updatedBy) + " bu notu az önce değiştirdi. Kaydedersen senin hâlin geçerli olur." : "";
  const lk = n.status !== "bitti" && lockedFor(n);
  $("sh-work").replaceChildren(...[workBanner(n), workBtn(n),
    lk ? h("span", { class: "hint", style: "flex-basis:100%" }, "Kilitli: bu notu sadece ilgilenen kişi bitirebilir ya da silebilir.") : null].filter(Boolean));
  const bo = $("sh-status").querySelector('option[value="bitti"]');
  if (bo) bo.disabled = !!lk;

  // Update TipTap editor content if in collab mode and editor exists
  if (S.collabEnabled && S.simpleEditors.has(S.openId)) {
    const editor = S.simpleEditors.get(S.openId);
    if (editor && n.body) {
      try {
        const json = typeof n.body === 'string' ? JSON.parse(n.body) : n.body;
        // Only update if content differs (avoid cursor position issues)
        const currentJson = editor.getJSON();
        if (JSON.stringify(currentJson) !== JSON.stringify(json)) {
          editor.setContent(json);
        }
      } catch (e) {
        // Ignore parse errors
      }
    }
  }

  // For non-collab mode, update the textarea
  if (!S.collabEnabled) {
    const bodyTextarea = $("sh-body");
    if (bodyTextarea && n.body) {
      bodyTextarea.value = n.body;
    }
  }

  $("sh-links").replaceChildren(...links(n.body).map(linkCard).filter(Boolean));
  const vbx = $("sh-votes"); vbx.replaceChildren();
  if (n.kind === "fikir") vbx.append(voteBox(n));
  const gal = $("sh-gallery"); gal.replaceChildren();
  const media = (n.images || []).map(x => ["images", x]).concat((n.videos || []).map(x => ["videos", x]));
  for (const [field, mid] of media) {
    const rm = S.canWrite && n.author === S.meId && h("button", { class: "btn ghost sm", type: "button" }, "Kaldır");
    if (rm) addSafeListener(rm, "click", async () => {
      if (rm.dataset.sure !== "1") { rm.dataset.sure = "1"; rm.textContent = "Emin misin? Tekrar tıkla"; return; }
      const cur = S.notes.find(x => x.id === n.id); if (!cur) return;
      const at = Date.now();
      let ok = false;
      if (S.collabEnabled && S.yjsStore) {
        const newImages = field === "images" ? (cur.images || []).filter(x => x !== mid) : cur.images || [];
        const newVideos = field === "videos" ? (cur.videos || []).filter(x => x !== mid) : cur.videos || [];
        S.yjsStore.updateNote(n.id, { [field]: newImages, [field === "images" ? "videos" : "images"]: field === "images" ? cur.videos || [] : cur.images || [], updatedAt: at, updatedBy: S.meId });
        ok = true;
      } else {
        ok = await write(() => S.db.doc("notes/" + n.id).update({ [field]: (cur[field] || []).filter(x => x !== mid), updatedAt: at, updatedBy: S.meId }));
      }
      if (ok && S.assets) S.assets.delete(mid).catch(() => {});
    }, {}, 'gallery-rm-' + field + '-' + mid);
    const el = field === "images"
      ? assetElement("img", mid, { alt: "", loading: "lazy", onclick: () => lightbox(mid) })
      : assetElement("video", mid, { controls: true, preload: "metadata", playsinline: true });
    gal.append(h("figure", { class: field === "videos" ? "vid" : null }, el, rm));
  }
  const box = $("sh-replies"); box.replaceChildren();
  const rs = n.replies || [];
  if (!rs.length) box.append(h("p", { class: "hint", style: "margin:0" }, "Henüz yanıt yok. Fikrini aşağıya yaz."));
  const hadFocus = document.activeElement && document.activeElement.id === "sh-redit";
  for (const r of rs) box.append(h("div", { class: "reply", style: "--uc:" + ucol(r.a) }, avatar(r.a),
    h("div", {}, h("div", { class: "who" }, nameEl(r.a), " · " + ago(r.at), r.ed ? h("span", { class: "mt" }, " · düzenlendi") : null, replyOwn(n, r)),
      replyBody(n, r), n.kind === "fikir" ? replyVotes(n, r, false) : null)));
  if (hadFocus && $("sh-redit")) $("sh-redit").focus();
}
function replyOwn(n, r) {
  if (!S.canWrite || !S.meId || r.a !== S.meId) return null;
  const k = rkey(r);
  if ((S.rEdit && S.rEdit.key === k) || S.rDel === k) return null;
  return h("span", { class: "own" },
    h("button", { type: "button", onclick: () => { S.rEdit = { noteId: n.id, key: k, t: r.t }; S.rDel = null; renderSheetLive(); if ($("sh-redit")) $("sh-redit").focus(); } }, "düzenle"),
    h("button", { type: "button", class: "del", onclick: () => { S.rDel = k; S.rEdit = null; renderSheetLive(); } }, "sil"));
}
function replyBody(n, r) {
  const k = rkey(r), mine = r.a === S.meId;
  if (mine && S.rEdit && S.rEdit.key === k && S.rEdit.noteId === n.id) {
    const ta = h("textarea", { class: "field", id: "sh-redit", rows: "2", style: "min-height:60px", "aria-label": "Yanıtı düzenle" });
    ta.value = S.rEdit.t;
    addSafeListener(ta, "input", () => { if (S.rEdit) S.rEdit.t = ta.value; }, {}, 'redit-input-' + k);
    addSafeListener(ta, "keydown", e => { if (e.key === "Escape") { e.stopPropagation(); S.rEdit = null; renderSheetLive(); } }, {}, 'redit-keydown-' + k);
    return h("div", {}, ta, h("div", { class: "actions", style: "margin-top:6px" },
      h("button", { class: "btn primary sm", type: "button", onclick: () => saveReplyEdit(n.id, k) }, "Kaydet"),
      h("button", { class: "btn ghost sm", type: "button", onclick: () => { S.rEdit = null; renderSheetLive(); } }, "Vazgeç")));
  }
  if (mine && S.rDel === k) return h("div", {}, h("div", { class: "bubble" }, linkify(r.t)),
    h("div", { class: "confirm" }, h("span", {}, "Bu yanıt silinsin mi?"),
      h("button", { class: "btn danger sm", type: "button", onclick: () => deleteReply(n.id, k) }, "Evet, sil"),
      h("button", { class: "btn ghost sm", type: "button", onclick: () => { S.rDel = null; renderSheetLive(); } }, "Vazgeç")));
  return h("div", { class: "bubble" }, linkify(r.t));
}
async function saveReplyEdit(id, k) {
  const t = ((S.rEdit && S.rEdit.t) || "").trim(); if (!t) { toast("Yanıt boş olamaz; silmek istersen \"sil\"i kullan"); return; }
  const cur = S.notes.find(x => x.id === id); if (!cur) return;
  const r0 = (cur.replies || []).find(x => rkey(x) === k);
  if (!r0 || r0.a !== S.meId) { S.rEdit = null; renderSheetLive(); return; }
  const at = Date.now();
  const replies = cur.replies.map(x => rkey(x) === k ? Object.assign({}, x, { t, ed: at }) : x);
  let ok = false;
  if (S.collabEnabled && S.yjsStore) {
    S.yjsStore.updateNote(id, { replies, updatedAt: at, updatedBy: S.meId });
    ok = true;
  } else {
    ok = await write(() => S.db.doc("notes/" + id).update({ replies, updatedAt: at, updatedBy: S.meId }));
  }
  if (ok) { S.rEdit = null; renderSheetLive(); toast("Yanıt güncellendi"); }
}
async function deleteReply(id, k) {
  const cur = S.notes.find(x => x.id === id); if (!cur) return;
  const r0 = (cur.replies || []).find(x => rkey(x) === k);
  if (!r0 || r0.a !== S.meId) { S.rDel = null; renderSheetLive(); return; }
  const at = Date.now();
  let ok = false;
  if (S.collabEnabled && S.yjsStore) {
    S.yjsStore.updateNote(id, { replies: cur.replies.filter(x => rkey(x) !== k), updatedAt: at, updatedBy: S.meId });
    ok = true;
  } else {
    ok = await write(() => S.db.doc("notes/" + id).update({ replies: cur.replies.filter(x => rkey(x) !== k), updatedAt: at, updatedBy: S.meId }));
  }
  if (ok) { S.rDel = null; renderSheetLive(); toast("Yanıt silindi"); }
}

boot();
