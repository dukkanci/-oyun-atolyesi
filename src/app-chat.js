/* ---------- notifications & sound ---------- */
let audioCtx = null;
S.sound = ls.get("atolye-sound") !== "off";
function unlockAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
  } catch (e) {}
}
for (const ev of ["pointerdown", "keydown"]) addSafeListener(document, ev, unlockAudio, { capture: true }, 'audio-unlock-' + ev);
function chime() {
  if (!S.sound || !audioCtx || audioCtx.state !== "running") return;
  const t0 = audioCtx.currentTime;
  [[880, 0], [1318.5, 0.12]].forEach(([f, d]) => {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = "sine"; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0 + d);
    g.gain.exponentialRampToValueAtTime(0.25, t0 + d + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.45);
    o.connect(g).connect(audioCtx.destination);
    o.start(t0 + d); o.stop(t0 + d + 0.5);
  });
}
const SOUNDS = {
  new:   { label: "Yeni not",      wave: "sine",     notes: [[880, 0, .35], [1318.5, .12, .4]] },
  reply: { label: "Yanit",         wave: "triangle", notes: [[784, 0, .12], [988, .1, .2]] },
  edit:  { label: "Duzenleme",     wave: "sine",     notes: [[523, 0, .3]], vol: .18 },
  done:  { label: "Not bitti",     wave: "triangle", notes: [[523, 0, .18], [659, .1, .18], [784, .2, .18], [1046.5, .3, .55]] },
  yes:   { label: "Onay",          wave: "sine",     notes: [[659, 0, .16], [880, .13, .38]] },
  no:    { label: "Ret",           wave: "sawtooth", notes: [[392, 0, .2], [294, .17, .42]], vol: .09 },
  work:  { label: "Ilgileniyor",   wave: "triangle", notes: [[330, 0, .08], [330, .14, .08], [494, .28, .16]] },
  chat:  { label: "Sohbet mesaji", wave: "sine",     notes: [[600, 0, .14, 1200]] },
  ai:    { label: "AI cevabi", wave: "sine",     notes: [[1046.5, 0, .14], [1318.5, .08, .14], [1568, .16, .14], [2093, .24, .35]], vol: .14 },
  ping:  { label: "Durtme",        fn: force => pingSound(force) }
};
function playSound(k, force) {
  if ((!S.sound && !force) || !audioCtx || audioCtx.state !== "running") return;
  const s = SOUNDS[k] || SOUNDS.new;
  if (s.fn) return s.fn(force);
  const t0 = audioCtx.currentTime, vol = s.vol || .25;
  for (const [f, d, dur, f2] of s.notes) {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = s.wave;
    o.frequency.setValueAtTime(f, t0 + d);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + d + dur);
    g.gain.setValueAtTime(0.0001, t0 + d);
    g.gain.exponentialRampToValueAtTime(vol, t0 + d + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(t0 + d); o.stop(t0 + d + dur + 0.05);
  }
}
const PRIO = ["done", "yes", "no", "new", "reply", "work", "edit"];
const topSound = items => PRIO.find(p => items.some(i => i.snd === p)) || "new";
for (const [k, s] of Object.entries(SOUNDS)) $("snd-list").append(h("button", { type: "button", class: "chip",
  onclick: () => { unlockAudio(); setSafeTimeout(() => playSound(k, true), 30); } }, "▶ " + s.label));

function renderSoundBtn() {
  const b = $("btn-sound");
  b.textContent = S.sound ? "Ses acik" : "Ses kapali";
  b.setAttribute("aria-pressed", String(S.sound));
}
addSafeListener($("btn-sound"), "click", () => {
  S.sound = !S.sound; ls.set("atolye-sound", S.sound ? "on" : "off");
  renderSoundBtn(); unlockAudio(); setSafeTimeout(chime, 30);
}, {}, 'btn-sound-click');
renderSoundBtn();

function detectNews(prev, next) {
  if (!S.meId) return [];
  const old = new Map(prev.map(n => [n.id, n]));
  const out = [];
  for (const n of next) {
    const o = old.get(n.id);
    if (!o) {
      if (n.author !== S.meId && n.createdAt > S.liveSince) out.push({ by: n.author, snd: "new", text: "yeni not ekledi", id: n.id, title: n.title, kind: n.kind });
      continue;
    }
    for (const [uid, val] of Object.entries(n.working || {})) {
      const ow = (o.working || {})[uid];
      if (uid !== S.meId && val && val.at > S.liveSince && (!ow || ow.at !== val.at))
        out.push({ by: uid, snd: "work", text: "bu konuyla ilgilenmeye basladi ⚒", id: n.id, title: n.title, kind: n.kind });
    }
    for (const [k, m] of Object.entries(n.rvotes || {})) for (const [uid, val] of Object.entries(m || {})) {
      const orv = ((o.rvotes || {})[k] || {})[uid];
      if (uid !== S.meId && val && val.at > S.liveSince && (!orv || orv.at !== val.at))
        out.push({ by: uid, snd: val.v, text: val.v === "yes" ? "bir yorumu onayladi ✓" : "bir yorumu reddetti ✕", id: n.id, title: n.title, kind: n.kind });
    }
    for (const [uid, val] of Object.entries(n.votes || {})) {
      const ov = (o.votes || {})[uid];
      if (uid !== S.meId && val && val.at > S.liveSince && (!ov || ov.at !== val.at))
        out.push({ by: uid, snd: val.v, text: val.v === "yes" ? "fikre onay verdi ✓" : "fikri reddetti ✕", id: n.id, title: n.title, kind: n.kind });
    }
    if (n.updatedAt === o.updatedAt) continue;
    const fresh = (n.replies || []).slice((o.replies || []).length).filter(r => r.a !== S.meId && r.at > S.liveSince);
    if (fresh.length) out.push({ by: fresh[fresh.length - 1].a, snd: "reply", text: "yanit yazdi", id: n.id, title: n.title, kind: n.kind, quote: fresh[fresh.length - 1].t });
    else if (n.updatedBy !== S.meId && n.updatedAt > S.liveSince) out.push({ by: n.updatedBy, snd: n.status === "bitti" && o.status !== "bitti" ? "done" : "edit", text: n.status === "bitti" && o.status !== "bitti" ? "notu bitirdi ✓" : "notu guncelledi", id: n.id, title: n.title, kind: n.kind });
  }
  return out;
}
function notify(item) {
  const el = h("button", { type: "button", class: "notif", style: kindVars(item.kind) + ";--uc:" + ucol(item.by),
    onclick: () => { el.remove(); if (item.chat) setView("chat"); else if (item.upd) setView("upd"); else openSheet(item.id); } },
    avatar(item.by),
    h("div", {}, h("div", {}, nameEl(item.by), " " + item.text),
      h("div", { class: "nt" }, item.title),
      item.quote && h("div", { class: "nq" }, item.quote)));
  $("notifs").prepend(el);
  setSafeTimeout(() => el.remove(), 8000);
}

/* ---------- ping ("durt") ---------- */
S.pingSubs = {}; S.pingOut = {}; S.pingIn = null;
let lastPingAt = 0;
function pingSound() {
  if ((!S.sound && !arguments[0]) || !audioCtx || audioCtx.state !== "running") return;
  const t0 = audioCtx.currentTime;
  [[660, 0], [660, .18], [990, .36], [660, .85], [660, 1.03], [990, 1.21]].forEach(([f, d]) => {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = "square"; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0 + d);
    g.gain.exponentialRampToValueAtTime(0.16, t0 + d + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.15);
    o.connect(g).connect(audioCtx.destination);
    o.start(t0 + d); o.stop(t0 + d + 0.17);
  });
}
async function sendPing(to, noteId) {
  const last = S.pingOut[to];
  if (last && last.from === S.meId && Date.now() - last.at < 10000) { toast("Az once durttun, biraz bekle"); return; }
  const n = noteId ? S.notes.find(x => x.id === noteId) : null;
  if (await write(() => S.db.doc("pings/" + to).set({ from: S.meId, at: Date.now(), note: noteId || null, title: n ? n.title : null, seenAt: null })))
    toast(who(to) + " durtuldu");
}
async function ackPing() {
  $("pingbar").hidden = true;
  await write(() => S.db.doc("pings/" + S.meId).update({ seenAt: Date.now() }));
}
function renderPingIn() {
  const p = S.pingIn, box = $("pingbar");
  const active = !!(p && p.from && p.from !== S.meId && !(p.seenAt && p.seenAt >= p.at));
  box.hidden = !active;
  if (!active) return;
  if (p.at > lastPingAt) { if (p.at > S.liveSince) pingSound(); lastPingAt = p.at; }
  box.replaceChildren(avatar(p.from),
    h("div", { class: "pt" }, h("div", {}, nameEl(p.from), " seni durttu, cevap bekliyor"),
      h("div", { class: "ps" }, (p.title ? "“" + p.title + "” · " : "") + ago(p.at))),
    p.note && h("button", { class: "btn", type: "button", onclick: () => { ackPing(); openSheet(p.note); } }, "Notu ac"),
    h("button", { class: "btn primary", type: "button", onclick: ackPing }, "Gordum"));
}
function watchPings() {
  if (!S.db || !S.meId) return;
  if (!S.pingSubs[S.meId]) S.pingSubs[S.meId] = S.db.doc("pings/" + S.meId).onSnapshot(s => {
    S.pingIn = s.exists ? s.data() : null; renderPingIn();
  }, () => {});
  for (const id of S.colorOrder || []) if (id !== S.meId && !S.pingSubs[id])
    S.pingSubs[id] = S.db.doc("pings/" + id).onSnapshot(s => {
      const prev = S.pingOut[id], cur = s.exists ? s.data() : null;
      S.pingOut[id] = cur;
      if (prev && cur && cur.from === S.meId && !prev.seenAt && cur.seenAt && cur.at === prev.at) toast(who(id) + " durtmeni gordu ✓");
      renderPeople(S.lastIds || new Set());
    }, () => {});
}

/* ---------- chat ---------- */
S.chat = []; S.chatIds = null; S.chatSeen = Number(ls.get("atolye-chatseen")) || 0;
function markChatSeen() { pushSeen(); if (S.unreadFrom == null) { S.unreadFrom = S.chatSeen; S.unreadUntil = Date.now(); } S.chatSeen = Date.now(); ls.set("atolye-chatseen", String(S.chatSeen)); renderChatBadge(); }
function renderChatBadge() {
  const unread = S.chat.filter(m => m.a !== S.meId && m.at > S.chatSeen).length, b = $("n-chat");
  b.hidden = !unread; b.textContent = unread;
  renderTotals();
}
/* ---------- notification counter (top bar): unread chat + new/changed notes ---------- */
S.seenNotes = (() => { try { return JSON.parse(ls.get("atolye-seen-notes") || "{}") || {}; } catch (e) { return {}; } })();
function markNoteSeen(id) { S.seenNotes[id] = Date.now(); ls.set("atolye-seen-notes", JSON.stringify(S.seenNotes)); }
function counts() {
  const notes = S.notes.filter(isFresh).length;
  const chat = S.chat.filter(m => m.a !== S.meId && m.at > S.chatSeen).length;
  return { notes, chat, total: notes + chat };
}
function renderTotals() {
  const c = counts(), b = $("bell");
  b.classList.toggle("has", c.total > 0);
  $("bell-n").textContent = c.total;
  $("bell-parts").textContent = "Sohbet " + c.chat + " · Not " + c.notes;
  b.title = "Okunmamis sohbet: " + c.chat + " · Yeni/degisen not: " + c.notes + " · Toplam: " + c.total;
  if (!$("pop-bell").hidden) fillBell();
}
function closeBell() {
  clearListeners('bell'); // Clean up bell-specific listeners
  clearListeners('bell-close-outside');
  $("pop-bell").hidden = true;
  $("bell").setAttribute("aria-expanded", "false");
}
function fillBell() {
  const c = counts();
  $("pop-bell").replaceChildren(
    h("span", { class: "label" }, "Bildirimler"),
    h("div", { class: "brow" }, h("span", {}, "Okunmamis sohbet: ", h("b", {}, c.chat)),
      h("button", { class: "btn sm", type: "button", onclick: () => { closeBell(); setView("chat"); } }, "Sohbeti ac")),
    h("div", { class: "brow" }, h("span", {}, "Yeni / degisen not: ", h("b", {}, c.notes)),
      h("button", { class: "btn sm", type: "button", onclick: () => { closeBell(); S.f.fresh = true; setView("active"); } }, "Goster")),
    h("div", { class: "brow" }, h("span", {}, "Toplam: ", h("b", {}, c.total))),
    h("button", { class: "btn", type: "button", disabled: !c.total, onclick: markAllSeen }, "Hepsini okundu say"));
}
function markAllSeen() {
  S.prevSeen = Date.now(); ls.set(LS_SEEN, String(S.prevSeen));
  S.seenNotes = {}; ls.set("atolye-seen-notes", "{}");
  S.f.fresh = false;
  markChatSeen(); render();
}
addSafeListener($("bell"), "click", () => {
  const pop = $("pop-bell"); pop.hidden = !pop.hidden;
  $("bell").setAttribute("aria-expanded", String(!pop.hidden));
  if (!pop.hidden) fillBell();
}, {}, 'bell-click');
addSafeListener(document, "click", e => { if (!e.target.closest("#bellwrap")) closeBell(); }, {}, 'bell-close-outside');
addSafeListener($("fresh-clear"), "click", () => { S.f.fresh = false; renderCards(); }, {}, 'fresh-clear-click');
function onChat(snap) {
  const prev = S.chatIds;
  S.chat = snap.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(m => typeof m.at === "number").reverse();
  if (prev) {
    const fresh = S.chat.filter(m => !prev.has(m.id) && m.a !== S.meId && m.at > S.liveSince);
    const viewing = S.view === "chat" && !document.hidden;
    if (fresh.length) {
      playSound("chat");
      if (!viewing) {
        const last = fresh[fresh.length - 1];
        render().then(() => notify({ chat: true, by: last.a, text: last.poll ? "oylama baslatti 📊" : last.sticker || last.cst ? "sticker gonderdi" : last.voice ? "sesli mesaj gonderdi 🎤" : (last.files || []).length ? "dosya gonderdi" : (last.imgs || []).length ? "fotograf gonderdi" : "mesaj gonderdi",
          title: (last.t || (last.poll && last.poll.q) || (last.sticker && STICKERS[last.sticker] ? STICKERS[last.sticker].join(" ") : "") || ((last.files || [])[0] || {}).name || "Fotograf").slice(0, 140) }));
      }
    }
  }
  S.chatIds = new Set(S.chat.map(m => m.id));
  if (S.view === "chat" && !document.hidden) markChatSeen();
  render();
}
function renderChat(forceBottom) {
  const chatLog = $("chat-log");
  const nearBottom = chatLog.scrollHeight - chatLog.scrollTop - chatLog.clientHeight < 80;
  chatLog.replaceChildren();
  if (!S.chat.length) chatLog.append(h("div", { class: "empty" }, h("strong", {}, "Sohbet bos"),
    "Fikirlerden bagimsiz konusmak icin buraya yaz. Mesajlar kaydedilir, ikiniz de gorursunuz."));
  let lastDay = "", lastBy = null, lastAt = 0, lineDone = false;
  const lastMine = [...S.chat].reverse().find(x => x.a === S.meId);
  for (const m of S.chat) {
    if (!lineDone && S.view === "chat" && S.unreadFrom != null && m.a !== S.meId && m.at > S.unreadFrom && m.at <= S.unreadUntil) {
      const cnt = S.chat.filter(x => x.a !== S.meId && x.at > S.unreadFrom && x.at <= S.unreadUntil).length;
      chatLog.append(h("div", { class: "unread-line" }, cnt + " okunmamis mesaj")); lineDone = true; lastBy = null;
    }
    const d = new Date(m.at);
    const day = d.toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" });
    if (day !== lastDay) { chatLog.append(h("div", { class: "day" }, day)); lastDay = day; lastBy = null; }
    const mine = m.a === S.meId, grouped = lastBy === m.a && m.at - lastAt < 5 * 60 * 1000;
    let del = null;
    if (mine) {
      del = h("button", { class: "mdel", type: "button" }, "sil");
      addSafeListener(del, "click", async () => {
        if (del.dataset.sure !== "1") { del.dataset.sure = "1"; del.textContent = "emin misin? tekrar tikla"; return; }
        await write(() => S.db.doc("chat/" + m.id).delete());
      }, {}, 'chat-del-' + m.id);
    }
    chatLog.append(h("div", { class: "msg" + (mine ? " me" : ""), style: "--uc:" + ucol(m.a), "data-mid": m.id },
      grouped ? h("span", { class: "ph" }) : avatar(m.a, "sm"),
      h("div", { class: "mb" },
        !grouped && h("div", { class: "mh" }, nameEl(m.a), " ", h("span", { class: "mt" }, d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" }))),
        m.re && m.re.id ? h("button", { type: "button", class: "mquote", style: "--qc:" + ucol(m.re.a), title: "Yanitlanan mesaja git", onclick: () => jumpTo(m.re.id) },
          h("b", {}, who(m.re.a)), " ", m.re.t || "…") : null,
        (m.imgs || []).length ? h("div", { class: "mimgs" }, m.imgs.map(id => assetElement("img", id, { alt: "", loading: "lazy",
          onclick: () => lightbox(id),
          onload: () => { const l = $("chat-log"); if (l.scrollHeight - l.scrollTop - l.clientHeight < 400) l.scrollTop = l.scrollHeight; } }))) : null,
        (m.files || []).length ? h("div", { class: "mfiles" }, m.files.map(fl => fl.type && fl.type.startsWith("video/")
          ? assetElement("video", fl.id, { controls: true, preload: "metadata", playsinline: true })
          : assetElement("a", fl.id, { class: "mfile", target: "_blank", rel: "noopener", title: "Yeni sekmede ac" }, "href", "",
              h("span", { class: "fx" }, String(fl.name || "").split(".").pop().slice(0, 4) || "dosya"),
              h("span", { class: "fn" }, fl.name || "dosya"), h("span", { class: "fs" }, fmtSize(fl.size || 0))))) : null,
        m.voice && m.voice.id ? h("div", { class: "mvoice" }, assetElement("audio", m.voice.id, { controls: true, preload: "metadata" }),
          h("span", { class: "fs" }, "🎤 " + fmtDur(m.voice.dur || 0))) : null,
        m.poll ? pollEl(m) : null,
        m.sticker && STICKERS[m.sticker] ? stickerEl(m.sticker) : null,
        m.cst && m.cst.img ? customStickerEl({ a: m.cst.by || m.a, img: m.cst.img, label: m.cst.label }) : null,
        S.editing === m.id ? editBox(m)
          : m.t ? h("div", { class: "mx" + (BIG_EMOJI.test(m.t) && m.t.length <= 12 ? " big" : "") }, linkify(m.t), m.editedAt ? h("span", { class: "edited" }, " (duzenlendi)") : null) : null,
        h("div", { class: "macts" }, mine ? seenTick(m, lastMine && lastMine.id === m.id) : null,
          h("button", { class: "mdel", type: "button", onclick: () => setReply(m) }, "↩ yanitla"),
          mine && m.t && S.editing !== m.id ? h("button", { class: "mdel", type: "button", onclick: () => startEdit(m) }, "✎ duzenle") : null, del))));
    lastBy = m.a; lastAt = m.at;
  }
  if (forceBottom || nearBottom) chatLog.scrollTop = chatLog.scrollHeight;
  const ta = S.editing && $("edit-in");
  if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
}
S.chatImgs = []; S.chatFiles = []; S.chatUploading = 0;
/* file types the platform's asset store accepts (besides images); 20 MB per file is a platform limit */
const FILE_TYPES = { pdf: "application/pdf", mp4: "video/mp4", webm: "video/webm", txt: "text/plain", md: "text/markdown", csv: "text/csv", json: "application/json" };
function fileType(f) {
  const ext = (String(f.name || "").split(".").pop() || "").toLowerCase();
  return FILE_TYPES[ext] || (Object.values(FILE_TYPES).includes(f.type) ? f.type : null);
}
const fmtSize = b => b >= 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB";
function renderChatAtt() {
  const box = $("chat-att");
  box.hidden = !S.chatImgs.length && !S.chatFiles.length && !S.chatUploading;
  box.replaceChildren();
  for (const fl of S.chatFiles) box.append(h("div", { class: "attf" }, h("span", {}, fl.name), h("span", { class: "fs" }, fmtSize(fl.size)),
    h("button", { type: "button", "aria-label": "Dosyayi cikar", onclick: () => {
      S.chatFiles = S.chatFiles.filter(x => x !== fl); renderChatAtt();
      if (S.assets) S.assets.delete(fl.id).catch(() => {});
    } }, "×")));
  for (const id of S.chatImgs) box.append(h("div", { class: "thumb" }, assetElement("img", id, { alt: "" }),
    h("button", { type: "button", "aria-label": "Fotografi cikar", onclick: () => {
      S.chatImgs = S.chatImgs.filter(x => x !== id); renderChatAtt();
      if (S.assets) S.assets.delete(id).catch(() => {});
    } }, "×")));
  for (let i = 0; i < S.chatUploading; i++) box.append(h("div", { class: "thumb loading" }, "yukleniyor"));
}
async function addChatImages(files) {
  files = [...files];
  if (!files.length) return;
  if (!S.assets) { toast("Dosya eklemek icin sayfanin sahibi seni Duzenleyici yapmali."); return; }
  const imgs = files.filter(f => IMG_TYPES.includes(f.type)), others = files.filter(f => !IMG_TYPES.includes(f.type));
  S.chatUploading += files.length; renderChatAtt();
  if (imgs.length) {
    const got = await uploadMedia(imgs, { set textContent(v) { if (v) toast(v); } });
    S.chatImgs.push(...got.images);
  }
  for (const f of others) {
    const type = fileType(f);
    if (!type) toast((f.name || "Dosya") + ": bu tur yuklenemiyor. Gorsel, PDF, MP4/WEBM, TXT, MD, CSV ve JSON destekleniyor.");
    else if (f.size > 20 * 1024 * 1024) toast((f.name || "Dosya") + " 20 MB'tan buyuk. Maksimum 20 MB dosya boyutu.");
    else {
      try { const r = await S.assets.upload(f, { type }); S.chatFiles.push({ id: r.id, name: String(f.name || "dosya").slice(0, 120), type, size: f.size }); }
      catch (e) { toast(assetErr(e)); }
    }
  }
  S.chatUploading -= files.length; renderChatAtt();
  $("chat-in").focus();
}
async function sendChat() {
  const inp = $("chat-in"), t = inp.value.trim(), imgs = S.chatImgs.slice(), files = S.chatFiles.slice();
  if ((!t && !imgs.length && !files.length) || !S.meId) return;
  if (S.chatUploading) { toast("Dosya yukleniyor, bir saniye…"); return; }
  inp.value = ""; S.chatImgs = []; S.chatFiles = []; renderChatAtt();
  const re = S.replyTo || null; S.replyTo = null; renderReplyBar();

  let ok = false;
  if (S.collabEnabled && S.yjsStore) {
    S.yjsStore.createMessage({ a: S.meId, t: t.slice(0, 4000), at: Date.now(), imgs, files, re });
    ok = true;
  } else {
    ok = await write(() => S.db.collection("chat").add({ a: S.meId, t: t.slice(0, 4000), at: Date.now(), imgs, files, re }));
  }

  if (!ok) { inp.value = t; S.chatImgs = imgs; S.chatFiles = files; renderChatAtt(); S.replyTo = re; renderReplyBar(); } else setSafeTimeout(() => renderChat(true), 0);
}
/* voice messages: record with the microphone, upload the clip as an asset (webm/mp4 container), store {voice:{id,type,dur}} in chat */
const fmtDur = s => Math.floor(s / 60) + ":" + String(Math.round(s % 60)).padStart(2, "0");
S.rec = null;
async function toggleVoice() {
  const btn = $("voice-btn");
  if (S.rec) { S.rec.mr.stop(); return; }
  if (!S.assets) { toast("Sesli mesaj gondermek icin sayfanin sahibi seni Duzenleyici yapmali."); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { toast("Bu tarayici ses kaydini desteklemiyor."); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  // Artifact cercevesi mikrofona izin vermiyor (Izinler menusunde de cikmaz); sesli sohbet ayri sayfada calisir.
  catch (e) { toast("Claude sayfasi mikrofona izin vermiyor. Sesli sohbet icin 📞 dugmesini kullan; yeni sekmede acilir."); return; }
  const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || "";
  const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined), chunks = [], start = Date.now();
  const tick = setSafeInterval(() => { btn.textContent = "■ " + fmtDur((Date.now() - start) / 1000); }, 500);
  S.rec = { mr };
  btn.classList.add("rec"); btn.setAttribute("aria-pressed", "true"); btn.textContent = "■ 0:00"; btn.title = "Kaydi bitir ve gonder";
  mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  mr.onstop = async () => {
    clearSafeInterval(tick); stream.getTracks().forEach(t => t.stop()); S.rec = null;
    btn.classList.remove("rec"); btn.setAttribute("aria-pressed", "false"); btn.textContent = "🎤"; btn.title = "Sesli mesaj kaydet: bir kez tikla baslasin, tekrar tikla gonderilsin";
    const dur = (Date.now() - start) / 1000;
    if (dur < 0.7 || !chunks.length) { toast("Kayit cok kisa, gonderilmedi."); return; }
    const type = (mr.mimeType || mime).includes("mp4") ? "video/mp4" : "video/webm";
    const blob = new Blob(chunks, { type });
    if (blob.size > 20 * 1024 * 1024) { toast("Sesli mesaj 20 MB'tan buyuk, gonderilemedi."); return; }
    toast("Sesli mesaj gonderiliyor…");
    let r;
    try { r = await S.assets.upload(blob, { type }); } catch (e) { toast(assetErr(e)); return; }
    const re = S.replyTo || null; S.replyTo = null; renderReplyBar();
    if (await write(() => S.db.collection("chat").add({ a: S.meId, t: "", at: Date.now(), voice: { id: r.id, type, dur: Math.round(dur) }, re })))
      setSafeTimeout(() => renderChat(true), 0);
  };
  mr.start(1000);
  if (S.recMax) clearSafeTimeout(S.recMax);
  S.recMax = setSafeTimeout(() => { if (S.rec && S.rec.mr === mr) mr.stop(); }, 5 * 60 * 1000);
}
addSafeListener($("voice-btn"), "click", toggleVoice, {}, 'voice-btn-click');
/* read receipts: each person keeps chatseen/<id> = time they last looked at the chat */
S.seenBy = {};
let seenTimer = null;
function pushSeen() {
  clearSafeTimeout(seenTimer);
  seenTimer = setSafeTimeout(() => { if (S.db && S.meId) S.db.doc("chatseen/" + S.meId).set({ at: Date.now() }).catch(() => {}); }, 800);
}
function seenTick(m, isLast) {
  const seenIds = Object.entries(S.seenBy || {}).filter(([id, v]) => id !== S.meId && v && v.at >= m.at).map(([id]) => id);
  const t = new Date(m.at).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  const label = seenIds.length
    ? "✓✓" + (isLast ? " " + seenIds.map(who).join(", ") + " gordu" : "")
    : "✓" + (isLast ? " Iletildi, henuz gorulmedi" : "");
  return h("span", { class: "tick" + (seenIds.length ? " seen" : ""),
    title: seenIds.length ? "Gordu: " + seenIds.map(who).join(", ") : "Gonderildi (" + t + "), henuz gorulmedi" }, label);
}
/* edit your own text messages in place */
S.editing = null; S.editDraft = "";
function startEdit(m) { S.editing = m.id; S.editDraft = m.t || ""; renderChat(false); }
function cancelEdit() { S.editing = null; renderChat(false); }
function editBox(m) {
  const ta = h("textarea", { class: "field", id: "edit-in", rows: "2", "aria-label": "Mesaji duzenle" });
  ta.value = S.editDraft;
  addSafeListener(ta, "input", () => { S.editDraft = ta.value; }, {}, 'edit-input-' + m.id);
  addSafeListener(ta, "keydown", e => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); saveEdit(m); }
    else if (e.key === "Escape") { e.stopPropagation(); cancelEdit(); }
  }, {}, 'edit-keydown-' + m.id);
  return h("div", { class: "editbox" }, ta, h("div", { class: "macts" },
    h("button", { class: "btn sm primary", type: "button", onclick: () => saveEdit(m) }, "Kaydet"),
    h("button", { class: "btn sm ghost", type: "button", onclick: cancelEdit }, "Iptal")));
}
async function saveEdit(m) {
  const t = S.editDraft.trim();
  if (!t) { toast("Mesaj bos olamaz. Silmek icin “sil”i kullan."); return; }
  if (t === m.t) { cancelEdit(); return; }
  if (await write(() => S.db.doc("chat/" + m.id).update({ t: t.slice(0, 4000), editedAt: Date.now() }))) cancelEdit();
}

/* reply to a message: a short quote travels with the new message */
S.replyTo = null;
function msgSnippet(m) {
  if (m.t) return m.t.replace(/\s+/g, " ").slice(0, 120);
  if (m.sticker && STICKERS[m.sticker]) return STICKERS[m.sticker].join(" ");
  if (m.poll) return "Oylama: " + m.poll.q;
  if (m.cst) return "Sticker" + (m.cst.label ? ": " + m.cst.label : "");
  if ((m.imgs || []).length) return "Fotograf";
  if ((m.files || []).length) return "Dosya: " + (m.files[0].name || "");
  return "…";
}
function setReply(m) {
  S.replyTo = { id: m.id, a: m.a, t: msgSnippet(m) };
  renderReplyBar(); $("chat-in").focus();
}
function renderReplyBar() {
  const bar = $("replybar"), r = S.replyTo;
  bar.hidden = !r; bar.replaceChildren();
  if (!r) return;
  bar.style.setProperty("--qc", ucol(r.a));
  bar.append(h("span", {}, "↩ "), nameEl(r.a), h("span", {}, " adli kisiye yanit:"), h("span", { class: "rt" }, r.t),
    h("button", { class: "btn ghost sm", type: "button", "aria-label": "Yaniti iptal et", onclick: () => { S.replyTo = null; renderReplyBar(); } }, "×"));
}
function jumpTo(id) {
  const el = document.querySelector('[data-mid="' + String(id).replace(/[^A-Za-z0-9_-]/g, "") + '"]');
  if (!el) { toast("Bu mesaj artik sohbette yok"); return; }
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
  setSafeTimeout(() => el.classList.remove("flash"), 1500);
}
addSafeListener($("chat-in"), "keydown", e => { if (e.key === "Escape" && S.replyTo) { S.replyTo = null; renderReplyBar(); } }, {}, 'chat-in-keydown-escape');
addSafeListener($("chat-file"), "change", e => { const fs = [...e.target.files]; e.target.value = ""; addChatImages(fs); }, {}, 'chat-file-change');
addSafeListener($("chat-in"), "paste", e => {
  const fs = [...((e.clipboardData && e.clipboardData.files) || [])];
  if (fs.length) { e.preventDefault(); addChatImages(fs); }
}, {}, 'chat-in-paste');
addSafeListener($("chat"), "dragover", e => { e.preventDefault(); $("chat").classList.add("drag"); }, {}, 'chat-dragover');
addSafeListener($("chat"), "dragleave", e => { if (e.target === $("chat")) $("chat").classList.remove("drag"); }, {}, 'chat-dragleave');
addSafeListener($("chat"), "drop", e => { e.preventDefault(); $("chat").classList.remove("drag"); addChatImages(e.dataTransfer.files); }, {}, 'chat-drop');

/* emoji picker and the team's own sticker set */
const EMOJI = {
  "Yuzler": "😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 😉 😍 🥰 😘 😋 😜 🤪 😎 🤩 🥳 😏 😒 😔 😢 😭 😤 😡 🤯 😱 🤔 🤫 🙄 😴 🤤 😬 🥲 💀 👻 🤖",
  "El": "👍 👎 👏 🙌 👋 🤝 🙏 💪 ✌️ 🤞 👌 🤌 👀 🫡 ☝️ 👉",
  "Oyun": "🎮 🕹️ 👾 🎲 🏆 🥇 ⚔️ 🛡️ 🏹 💣 💎 🪙 🗺️ 🧩 🐉 🧟 🧙 🚀 👑 🔑 💰 🎯",
  "Simge": "❤️ 🧡 💛 💚 💙 💜 🖤 💔 🔥 ✨ ⭐ ⚡ 💥 💯 ✅ ❌ ⚠️ ❓ ❗ 🐛 🎉 💡 📌 ⏳"
};
const STICKERS = {
  yaniyor: ["🔥", "YANIYOR"], koptum: ["😂", "KOPTUM"], helal: ["👏", "HELAL"], akil: ["🤯", "AKIL ALMAZ"],
  oldum: ["💀", "OLDUM"], oyna: ["🎮", "OYNAYALIM"], bug: ["🐛", "BUG VAR"], tamam: ["✅", "TAMAMDIR"],
  uyku: ["😴", "UYKUM VAR"], gazla: ["🚀", "GAZLA"], sevdim: ["❤️", "SEVDIM"], emin: ["🤔", "EMIN DEGILIM"],
  gg: ["🏆", "GG"], bekle: ["⏳", "BEKLE"], efsane: ["👑", "EFSANE"], noluyor: ["😱", "NOLUYOR"],
  bendecalisiyor: ["🤷", "BENDE CALISIYOR"], ozellik: ["🙃", "BUG DEGIL OZELLIK"], deadline: ["😰", "DEADLINE YARIN"], kahve: ["☕", "KAHVE LAZIM"],
  patladi: ["💥", "KOD PATLADI"], yarin: ["🫠", "YARIN BAKARIZ"], beyin: ["🧠", "BEYNIM.EXE COKTU"], spagetti: ["🍝", "SPAGETTI KOD"],
  yolunda: ["🙂", "HER SEY YOLUNDA"], ctrlz: ["⏪", "CTRL+Z"], boss: ["🐉", "BOSS FIGHT"], lag: ["🐢", "LAG VAR"],
  teksatir: ["😵", "TEK SATIR DEGISTI"], patch: ["🩹", "PATCH GELIYOR"], nerf: ["🔨", "NERF SART"], buff: ["💪", "BUFF LAZIM"],
  kaydet: ["💾", "KAYDETTIN MI?"], rage: ["🤬", "RAGE QUIT"], easter: ["🥚", "EASTER EGG"], sabah: ["🌅", "SABAH OLDU"]
};
const BIG_EMOJI = /^(?:\p{Extended_Pictographic}|️|‍|\s)+$/u;
const STK_KINDS = ["fikir", "mekanik", "hikaye", "sanat", "gorev", "hata", "videolar"];
function stickerEl(key, tag, extra) {
  const [e, label] = STICKERS[key], k = STK_KINDS[Object.keys(STICKERS).indexOf(key) % STK_KINDS.length];
  return h(tag || "div", Object.assign({ class: "stk", style: `--sc:var(--k-${k});--sb:var(--k-${k}-bg)` }, extra || {}),
    h("span", { class: "se" }, e), h("span", { class: "st" }, label));
}
S.epTab = "Yuzler";
function renderEmojiPop() {
  const pop = $("emoji-pop");
  const keepLabel = $("stk-label") ? $("stk-label").value : "";
  const tabs = Object.keys(EMOJI).concat(["Sticker"]);
  pop.replaceChildren(h("div", { class: "etabs" }, tabs.map(t => h("button", { type: "button", "aria-pressed": String(S.epTab === t),
    onclick: () => { S.epTab = t; renderEmojiPop(); } }, t))),
    S.epTab === "Sticker"
      ? h("div", { class: "sgrid" },
          (S.stickers || []).map(st => h("div", { class: "stkwrap" },
            customStickerEl(st, "button", { type: "button", title: st.label || "", onclick: () => sendCustomSticker(st) }),
            st.a === S.meId ? h("button", { class: "stkdel", type: "button", "aria-label": "Sticker'i sil", onclick: () => write(() => S.db.doc("stickers/" + st.id).delete()) }, "×") : null)),
          Object.keys(STICKERS).map(k => stickerEl(k, "button", { type: "button", title: STICKERS[k][1], onclick: () => sendSticker(k) })))
      : h("div", { class: "egrid" }, EMOJI[S.epTab].split(" ").map(e => h("button", { type: "button", onclick: () => insertEmoji(e) }, e))),
    S.epTab === "Sticker" && S.assets && S.meId ? h("div", { class: "stkadd" },
      h("input", { class: "field", id: "stk-label", maxlength: "24", placeholder: "Kendi sticker'in: yazi (istege bagli)" }),
      h("label", { class: "btn sm", for: "stk-file" }, "+ Resim sec ve ekle",
        h("input", { type: "file", id: "stk-file", accept: IMG_TYPES.join(","), hidden: true, onchange: addCustomSticker }))) : null);
  if ($("stk-label")) $("stk-label").value = keepLabel;
}
function customStickerEl(st, tag, extra) {
  return h(tag || "div", Object.assign({ class: "stk cst", style: "--sc:" + ucol(st.a) + ";--sb:var(--paper-2)" }, extra || {}),
    assetElement("img", st.img, { alt: "" }), st.label ? h("span", { class: "st" }, st.label) : null);
}
async function sendCustomSticker(st) {
  if (!S.meId) return;
  toggleEmoji(false);
  if (await write(() => S.db.collection("chat").add({ a: S.meId, t: "", at: Date.now(), cst: { img: st.img, label: st.label || "", by: st.a } })))
    setSafeTimeout(() => renderChat(true), 0);
}
async function addCustomSticker(e) {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  const label = ($("stk-label").value || "").trim().toLocaleUpperCase("tr").slice(0, 24);
  const got = await uploadMedia([f], { set textContent(v) { if (v) toast(v); } });
  if (!got.images[0]) return;
  if (await write(() => S.db.collection("stickers").add({ a: S.meId, img: got.images[0], label, at: Date.now() }))) {
    $("stk-label").value = ""; toast("Sticker eklendi, ikiniz de kullanabilirsiniz");
  }
}
function toggleEmoji(open) {
  const pop = $("emoji-pop");
  pop.hidden = open === undefined ? !pop.hidden : !open;
  $("emoji-btn").setAttribute("aria-expanded", String(!pop.hidden));
  if (!pop.hidden) renderEmojiPop();
}
function insertEmoji(e) {
  const inp = $("chat-in");
  const s = inp.selectionStart != null ? inp.selectionStart : inp.value.length, en = inp.selectionEnd != null ? inp.selectionEnd : s;
  inp.setRangeText(e, s, en, "end"); inp.focus();
}
async function sendSticker(key) {
  if (!S.meId) return;
  toggleEmoji(false);
  if (await write(() => S.db.collection("chat").add({ a: S.meId, t: "", at: Date.now(), sticker: key }))) setSafeTimeout(() => renderChat(true), 0);
}
addSafeListener($("emoji-btn"), "click", () => toggleEmoji(), {}, 'emoji-btn-click');

/* polls on any topic: a chat message with poll {q, opts, closed}; votes in pv {userId: optionIndex} */
S.pollDraft = null;
function togglePollForm(open) {
  const pop = $("poll-pop");
  pop.hidden = open === undefined ? !pop.hidden : !open;
  $("poll-btn").setAttribute("aria-expanded", String(!pop.hidden));
  if (!pop.hidden) { if (!S.pollDraft) S.pollDraft = { q: "" }; renderPollForm(); setSafeTimeout(() => $("poll-q") && $("poll-q").focus(), 0); }
}
function renderPollForm() {
  const d = S.pollDraft, pop = $("poll-pop");
  const q = h("input", { class: "field", id: "poll-q", maxlength: "200", placeholder: "Ne oylansin? Orn: Ana karakter hangi sinif olsun?" });
  q.value = d.q; addSafeListener(q, "input", () => { d.q = q.value; }, {}, 'poll-q-input');
  addSafeListener(q, "keydown", e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); startPoll(); } }, {}, 'poll-q-keydown');
  pop.replaceChildren(h("span", { class: "label" }, "Yeni oylama · onay / ret"), q,
    h("div", { class: "actions" },
      h("button", { class: "btn primary sm", type: "button", onclick: startPoll }, "Oylamayi baslat"),
      h("button", { class: "btn ghost sm", type: "button", onclick: () => togglePollForm(false) }, "Vazgec")),
    h("p", { class: "err", id: "poll-err" }));
}
async function startPoll() {
  const q = S.pollDraft.q.trim();
  if (!q) { $("poll-err").textContent = "Oylamanin konusunu yaz."; return; }
  if (await write(() => S.db.collection("chat").add({ a: S.meId, t: "", at: Date.now(), poll: { q: q.slice(0, 200), opts: ["✓ Onayliyorum", "✕ Reddediyorum"], yn: true, closed: false }, pv: {} }), $("poll-err"))) {
    S.pollDraft = null; togglePollForm(false); setSafeTimeout(() => renderChat(true), 0);
  }
}
function pollEl(m) {
  const p = m.poll, pv = m.pv || {}, closed = !!p.closed;
  const votes = Object.entries(pv).filter(([, v]) => typeof v === "number");
  const total = votes.length, mine = typeof pv[S.meId] === "number" ? pv[S.meId] : null;
  const counts = (p.opts || []).map((_, i) => votes.filter(([, v]) => v === i).length), top = Math.max(0, ...counts);
  return h("div", { class: "poll" + (closed ? " closed" : "") },
    h("div", { class: "pq" }, "📊 ", p.q),
    (p.opts || []).map((o, i) => {
      const voters = votes.filter(([, v]) => v === i).map(([id]) => id), pct = total ? Math.round(voters.length * 100 / total) : 0;
      return h("button", { class: "popt" + (mine === i ? " on" : "") + (closed && total && counts[i] === top ? " win" : ""), type: "button",
        disabled: closed || !S.canWrite || !S.meId, style: "--p:" + pct + "%" + (p.yn ? ";--uc:var(--k-" + (i === 0 ? "gorev" : "hata") + ")" : ""),
        onclick: () => votePoll(m, mine === i ? null : i) },
        h("span", { class: "pl" }, (mine === i && !p.yn ? "✓ " : "") + o + (mine === i && p.yn ? "  (senin oyun)" : "")), h("span", { class: "pc" }, voters.length + " oy · %" + pct),
        voters.length ? h("span", { class: "pav" }, voters.map(id => h("span", { title: who(id) }, avatar(id, "sm")))) : null);
    }),
    h("div", { class: "pf" }, total + " kisi oy verdi" + (closed ? " · oylama kapandi" : mine === null ? " · oy vermek icin bir secenege bas" : " · degistirmek icin baska secenege bas"),
      m.a === S.meId && !closed ? h("button", { class: "mdel", type: "button", style: "opacity:1", onclick: () => write(() => S.db.doc("chat/" + m.id).update({ poll: { closed: true } })) }, "oylamayi kapat") : null));
}
async function votePoll(m, i) {
  if (!S.meId || (m.poll && m.poll.closed)) return;
  await write(() => S.db.doc("chat/" + m.id).update({ pv: { [S.meId]: i } }));
}
addSafeListener($("poll-btn"), "click", () => { toggleEmoji(false); togglePollForm(); }, {}, 'poll-btn-click');
/* composedPath keeps the click's ancestors even when a re-render has already removed the clicked button */
const clickedIn = (e, ...ids) => e.composedPath().some(el => el && ids.includes(el.id));
addSafeListener(document, "click", e => { if (!clickedIn(e, "poll-pop", "poll-btn")) { const pp = $("poll-pop"); if (!pp.hidden) togglePollForm(false); } }, {}, 'poll-close-outside');
addSafeListener(document, "click", e => { if (!e.composedPath().some(el => el && (el.id === "emoji-pop" || el.id === "emoji-btn"))) toggleEmoji(false); }, {}, 'emoji-close-outside');
addSafeListener(document, "keydown", e => { if (e.key === "Escape" && !$("emoji-pop").hidden) toggleEmoji(false); }, {}, 'emoji-close-escape');
addSafeListener($("f-chat"), "submit", e => { e.preventDefault(); sendChat(); }, {}, 'f-chat-submit');
addSafeListener($("chat-in"), "keydown", e => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendChat(); }
}, {}, 'chat-in-keydown-enter');
addSafeListener(document, "visibilitychange", () => { if (!document.hidden && S.view === "chat") markChatSeen(); }, {}, 'chat-visibilitychange');
