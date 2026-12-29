/* ---------- notifications & sound ---------- */
let audioCtx = null;
S.sound = ls.get("atolye-sound") !== "off";
const liveFloor = () => (S.liveSince || 0) - 120000;
function unlockAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === "suspended" && typeof audioCtx.resume === "function") {
      audioCtx.resume().catch(() => {});
    }
  } catch (e) {}
}
function ensureAudioRunning(fn) {
  try {
    if (!audioCtx) unlockAudio();
    if (!audioCtx) return;
    if (audioCtx.state === "running") {
      fn(audioCtx);
    } else if (audioCtx.state === "suspended" && typeof audioCtx.resume === "function") {
      audioCtx.resume().then(() => {
        if (audioCtx && audioCtx.state === "running") fn(audioCtx);
      }).catch(() => {});
    }
  } catch (e) {}
}
for (const ev of ["pointerdown", "touchstart", "click", "keydown"]) addSafeListener(document, ev, unlockAudio, { capture: true }, 'audio-unlock-' + ev);
addSafeListener(window, "focus", unlockAudio, {}, "audio-unlock-focus");
addSafeListener(document, "visibilitychange", () => { if (!document.hidden) unlockAudio(); }, {}, "audio-unlock-vis");
function chime() {
  if (!S.sound) return;
  ensureAudioRunning(ctx => {
    const t0 = ctx.currentTime;
    [[880, 0], [1318.5, 0.12]].forEach(([f, d]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(0.25, t0 + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.45);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + d); o.stop(t0 + d + 0.5);
    });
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
  if (!S.sound && !force) return;
  const s = SOUNDS[k] || SOUNDS.new;
  if (s.fn) return s.fn(force);
  ensureAudioRunning(ctx => {
    const t0 = ctx.currentTime, vol = s.vol || .25;
    for (const [f, d, dur, f2] of s.notes) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = s.wave;
      o.frequency.setValueAtTime(f, t0 + d);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + d + dur);
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(vol, t0 + d + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + d); o.stop(t0 + d + dur + 0.05);
    }
  });
}
const PRIO = ["done", "yes", "no", "new", "reply", "work", "edit"];
const topSound = items => PRIO.find(p => items.some(i => i.snd === p)) || "new";
for (const [k, s] of Object.entries(SOUNDS)) $("snd-list").append(h("button", { type: "button", class: "chip",
  onclick: () => { unlockAudio(); playSound(k, true); } }, "▶ " + s.label));

function renderSoundBtn() {
  const b = $("btn-sound");
  b.textContent = S.sound ? "Ses açık" : "Ses kapalı";
  b.setAttribute("aria-pressed", String(S.sound));
}
addSafeListener($("btn-sound"), "click", () => {
  S.sound = !S.sound; ls.set("atolye-sound", S.sound ? "on" : "off");
  renderSoundBtn(); unlockAudio(); chime();
}, {}, 'btn-sound-click');
renderSoundBtn();

function detectNews(prev, next) {
  if (!S.meId || S.notesLoaded === false) return [];
  const floor = liveFloor();
  const old = new Map(prev.map(n => [n.id, n]));
  const out = [];
  for (const n of next) {
    const o = old.get(n.id);
    if (!o) {
      if (n.author !== S.meId && n.createdAt > floor) out.push({ by: n.author, snd: "new", text: "yeni not ekledi", id: n.id, title: n.title, kind: n.kind });
      continue;
    }
    for (const [uid, val] of Object.entries(n.working || {})) {
      const ow = (o.working || {})[uid];
      if (uid !== S.meId && val && val.at > floor && (!ow || ow.at !== val.at))
        out.push({ by: uid, snd: "work", text: "bu konuyla ilgilenmeye başladı ⚒", id: n.id, title: n.title, kind: n.kind });
    }
    for (const [k, m] of Object.entries(n.rvotes || {})) for (const [uid, val] of Object.entries(m || {})) {
      const orv = ((o.rvotes || {})[k] || {})[uid];
      if (uid !== S.meId && val && val.at > floor && (!orv || orv.at !== val.at))
        out.push({ by: uid, snd: val.v, text: val.v === "yes" ? "bir yorumu onayladı ✓" : "bir yorumu reddetti ✕", id: n.id, title: n.title, kind: n.kind });
    }
    for (const [uid, val] of Object.entries(n.votes || {})) {
      const ov = (o.votes || {})[uid];
      if (uid !== S.meId && val && val.at > floor && (!ov || ov.at !== val.at))
        out.push({ by: uid, snd: val.v, text: val.v === "yes" ? "fikre onay verdi ✓" : "fikri reddetti ✕", id: n.id, title: n.title, kind: n.kind });
    }
    if (n.updatedAt === o.updatedAt) continue;
    const fresh = (n.replies || []).slice((o.replies || []).length).filter(r => r.a !== S.meId && r.at > floor);
    if (fresh.length) out.push({ by: fresh[fresh.length - 1].a, snd: "reply", text: "yanıt yazdı", id: n.id, title: n.title, kind: n.kind, quote: fresh[fresh.length - 1].t });
    else if (n.updatedBy !== S.meId && n.updatedAt > floor) out.push({ by: n.updatedBy, snd: n.status === "bitti" && o.status !== "bitti" ? "done" : "edit", text: n.status === "bitti" && o.status !== "bitti" ? "notu bitirdi ✓" : "notu güncelledi", id: n.id, title: n.title, kind: n.kind });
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
S.pingSubs = {}; S.pingOut = {}; S.pingIn = null; S.pingInLoaded = false;
let lastPingAt = 0;
function resetPings() {
  for (const unsub of Object.values(S.pingSubs || {})) {
    try { if (typeof unsub === "function") unsub(); } catch (e) {}
  }
  S.pingSubs = {};
  S.pingOut = {};
  S.pingIn = null;
  S.pingInLoaded = false;
  lastPingAt = 0;
  const box = $("pingbar");
  if (box) { box.hidden = true; box.replaceChildren(); }
}
function pingSound(force) {
  if (!S.sound && !force) return;
  ensureAudioRunning(ctx => {
    const t0 = ctx.currentTime;
    [[660, 0], [660, .18], [990, .36], [660, .85], [660, 1.03], [990, 1.21]].forEach(([f, d]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "square"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(0.16, t0 + d + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.15);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + d); o.stop(t0 + d + 0.17);
    });
  });
}
async function sendPing(to, noteId) {
  unlockAudio();
  const last = S.pingOut[to];
  if (last && last.from === S.meId && Date.now() - last.at < 10000) { toast("Az önce dürttün, biraz bekle"); return; }
  const n = noteId ? S.notes.find(x => x.id === noteId) : null;
  const payload = { from: S.meId, at: Date.now(), note: noteId || null, title: n ? n.title : null, seenAt: null };
  if (await write(() => S.db.doc("pings/" + to).set(payload))) {
    S.pingOut[to] = Object.assign({ id: to }, payload);
    renderPeople(S.lastIds || new Set());
    toast(who(to) + " dürtüldü");
  }
}
async function ackPing() {
  const seenAt = Math.max(Date.now(), (S.pingIn && typeof S.pingIn.at === "number" ? S.pingIn.at : 0));
  if (S.pingIn) S.pingIn = Object.assign({}, S.pingIn, { seenAt });
  $("pingbar").hidden = true;
  await write(() => S.db.doc("pings/" + S.meId).update({ seenAt }));
}
function renderPingIn(isInitial) {
  const p = S.pingIn, box = $("pingbar");
  const active = !!(p && p.from && p.from !== S.meId && !(p.seenAt && p.seenAt >= p.at));
  box.hidden = !active;
  if (!active) return;
  if (isInitial) {
    lastPingAt = p.at || 0;
    if (p.at > liveFloor()) pingSound();
  } else if (p.at && p.at !== lastPingAt) {
    lastPingAt = p.at;
    pingSound();
  }
  box.replaceChildren(avatar(p.from),
    h("div", { class: "pt" }, h("div", {}, nameEl(p.from), " seni dürttü, cevap bekliyor"),
      h("div", { class: "ps" }, (p.title ? "“" + p.title + "” · " : "") + ago(p.at))),
    p.note && h("button", { class: "btn", type: "button", onclick: () => { ackPing(); openSheet(p.note); } }, "Notu aç"),
    h("button", { class: "btn primary", type: "button", onclick: ackPing }, "Gördüm"));
}
function watchPings() {
  if (!S.db || !S.meId) return;
  if (!S.pingSubs[S.meId]) S.pingSubs[S.meId] = S.db.doc("pings/" + S.meId).onSnapshot(s => {
    const isInitial = !S.pingInLoaded;
    S.pingInLoaded = true;
    S.pingIn = s.exists ? s.data() : null;
    renderPingIn(isInitial);
  }, () => {});
  const others = new Set([...(S.colorOrder || []), ...(S.lastIds || [])]);
  others.delete(S.meId); others.delete(null); others.delete(undefined);
  for (const id of others) if (!S.pingSubs[id])
    S.pingSubs[id] = S.db.doc("pings/" + id).onSnapshot(s => {
      const prev = S.pingOut[id], cur = s.exists ? s.data() : null;
      S.pingOut[id] = cur;
      if (prev && cur && cur.from === S.meId && !prev.seenAt && cur.seenAt && cur.at === prev.at) toast(who(id) + " dürtmeni gördü ✓");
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
  b.title = "Okunmamış sohbet: " + c.chat + " · Yeni/değişen not: " + c.notes + " · Toplam: " + c.total;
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
    h("div", { class: "brow" }, h("span", {}, "Okunmamış sohbet: ", h("b", {}, c.chat)),
      h("button", { class: "btn sm", type: "button", onclick: () => { closeBell(); setView("chat"); } }, "Sohbeti aç")),
    h("div", { class: "brow" }, h("span", {}, "Yeni / değişen not: ", h("b", {}, c.notes)),
      h("button", { class: "btn sm", type: "button", onclick: () => { closeBell(); S.f.fresh = true; setView("active"); } }, "Göster")),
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
    const floor = liveFloor();
    const fresh = S.chat.filter(m => !prev.has(m.id) && m.a !== S.meId && m.at > floor);
    const viewing = S.view === "chat" && !document.hidden;
    if (fresh.length) {
      playSound("chat");
      if (!viewing) {
        const last = fresh[fresh.length - 1];
        render().then(() => notify({ chat: true, by: last.a, text: last.poll ? "oylama başlattı 📊" : last.sticker || last.cst ? "sticker gönderdi" : last.voice ? "sesli mesaj gönderdi 🎤" : (last.files || []).length ? "dosya gönderdi" : (last.imgs || []).length ? "fotoğraf gönderdi" : "mesaj gönderdi",
          title: (last.t || (last.poll && last.poll.q) || (last.sticker && STICKERS[last.sticker] ? STICKERS[last.sticker].join(" ") : "") || ((last.files || [])[0] || {}).name || "Fotoğraf").slice(0, 140) }));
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
  if (!S.chat.length) chatLog.append(h("div", { class: "empty" }, h("strong", {}, "Sohbet boş"),
    "Fikirlerden bağımsız konuşmak için buraya yaz. Mesajlar kaydedilir, ikiniz de görürsünüz."));
  let lastDay = "", lastBy = null, lastAt = 0, lineDone = false;
  const lastMine = [...S.chat].reverse().find(x => x.a === S.meId);
  for (const m of S.chat) {
    if (!lineDone && S.view === "chat" && S.unreadFrom != null && m.a !== S.meId && m.at > S.unreadFrom && m.at <= S.unreadUntil) {
      const cnt = S.chat.filter(x => x.a !== S.meId && x.at > S.unreadFrom && x.at <= S.unreadUntil).length;
      chatLog.append(h("div", { class: "unread-line" }, cnt + " okunmamış mesaj")); lineDone = true; lastBy = null;
    }
    const d = new Date(m.at);
    const day = d.toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" });
    if (day !== lastDay) { chatLog.append(h("div", { class: "day" }, day)); lastDay = day; lastBy = null; }
    const mine = m.a === S.meId, grouped = lastBy === m.a && m.at - lastAt < 5 * 60 * 1000;
    let del = null;
    if (mine) {
      del = h("button", { class: "mdel", type: "button" }, "sil");
      addSafeListener(del, "click", async () => {
        if (del.dataset.sure !== "1") { del.dataset.sure = "1"; del.textContent = "emin misin? tekrar tıkla"; return; }
        await write(() => S.db.doc("chat/" + m.id).delete());
      }, {}, 'chat-del-' + m.id);
    }
    chatLog.append(h("div", { class: "msg" + (mine ? " me" : ""), style: "--uc:" + ucol(m.a), "data-mid": m.id },
      grouped ? h("span", { class: "ph" }) : avatar(m.a, "sm"),
      h("div", { class: "mb" },
        !grouped && h("div", { class: "mh" }, nameEl(m.a), " ", h("span", { class: "mt" }, d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" }))),
        m.re && m.re.id ? h("button", { type: "button", class: "mquote", style: "--qc:" + ucol(m.re.a), title: "Yanıtlanan mesaja git", onclick: () => jumpTo(m.re.id) },
          h("b", {}, who(m.re.a)), " ", m.re.t || "…") : null,
        (m.imgs || []).length ? h("div", { class: "mimgs" }, m.imgs.map(id => assetElement("img", id, { alt: "", loading: "lazy",
          onclick: () => lightbox(id),
          onload: () => { const l = $("chat-log"); if (l.scrollHeight - l.scrollTop - l.clientHeight < 400) l.scrollTop = l.scrollHeight; } }))) : null,
        (m.files || []).length ? h("div", { class: "mfiles" }, m.files.map(fl => fl.type && fl.type.startsWith("video/")
          ? assetElement("video", fl.id, { controls: true, preload: "metadata", playsinline: true })
          : assetElement("a", fl.id, { class: "mfile", target: "_blank", rel: "noopener", title: "Yeni sekmede aç" }, "href", "",
              h("span", { class: "fx" }, String(fl.name || "").split(".").pop().slice(0, 4) || "dosya"),
              h("span", { class: "fn" }, fl.name || "dosya"), h("span", { class: "fs" }, fmtSize(fl.size || 0))))) : null,
        m.voice && m.voice.id ? h("div", { class: "mvoice" }, assetElement("audio", m.voice.id, { controls: true, preload: "metadata" }),
          h("span", { class: "fs" }, "🎤 " + fmtDur(m.voice.dur || 0))) : null,
        m.poll ? pollEl(m) : null,
        m.sticker && STICKERS[m.sticker] ? stickerEl(m.sticker) : null,
        m.cst && m.cst.img ? customStickerEl({ a: m.cst.by || m.a, img: m.cst.img, label: m.cst.label }) : null,
        S.editing === m.id ? editBox(m)
          : m.t ? h("div", { class: "mx" + (BIG_EMOJI.test(m.t) && m.t.length <= 12 ? " big" : "") }, linkify(m.t), m.editedAt ? h("span", { class: "edited" }, " (düzenlendi)") : null) : null,
        h("div", { class: "macts" }, mine ? seenTick(m, lastMine && lastMine.id === m.id) : null,
          h("button", { class: "mdel", type: "button", onclick: () => setReply(m) }, "↩ yanıtla"),
          mine && m.t && S.editing !== m.id ? h("button", { class: "mdel", type: "button", onclick: () => startEdit(m) }, "✎ düzenle") : null, del))));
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
    h("button", { type: "button", "aria-label": "Fotoğrafı çıkar", onclick: () => {
      S.chatImgs = S.chatImgs.filter(x => x !== id); renderChatAtt();
      if (S.assets) S.assets.delete(id).catch(() => {});
    } }, "×")));
  for (let i = 0; i < S.chatUploading; i++) box.append(h("div", { class: "thumb loading" }, "yükleniyor"));
}
async function addChatImages(files) {
  files = [...files];
  if (!files.length) return;
  if (!S.assets) { toast("Dosya eklemek için sayfanın sahibi seni Düzenleyici yapmalı."); return; }
  const imgs = files.filter(f => IMG_TYPES.includes(f.type)), others = files.filter(f => !IMG_TYPES.includes(f.type));
  S.chatUploading += files.length; renderChatAtt();
  if (imgs.length) {
    const got = await uploadMedia(imgs, { set textContent(v) { if (v) toast(v); } });
    S.chatImgs.push(...got.images);
  }
  for (const f of others) {
    const type = fileType(f);
    if (!type) toast((f.name || "Dosya") + ": bu tür yüklenemiyor. Görsel, PDF, MP4/WEBM, TXT, MD, CSV ve JSON destekleniyor.");
    else if (f.size > 20 * 1024 * 1024) toast((f.name || "Dosya") + " 20 MB'tan büyük. Maksimum 20 MB dosya boyutu.");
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
  if (S.chatUploading) { toast("Dosya yükleniyor, bir saniye…"); return; }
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
  if (!S.assets) { toast("Sesli mesaj göndermek için sayfanın sahibi seni Düzenleyici yapmalı."); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { toast("Bu tarayıcı ses kaydını desteklemiyor."); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (e) { toast("Tarayıcı mikrofona izin vermiyor. Sesli sohbet için 📞 düğmesini kullan; yeni sekmede açılır."); return; }
  const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || "";
  const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined), chunks = [], start = Date.now();
  const tick = setSafeInterval(() => { btn.textContent = "■ " + fmtDur((Date.now() - start) / 1000); }, 500);
  S.rec = { mr };
  btn.classList.add("rec"); btn.setAttribute("aria-pressed", "true"); btn.textContent = "■ 0:00"; btn.title = "Kaydı bitir ve gönder";
  mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  mr.onstop = async () => {
    clearSafeInterval(tick); stream.getTracks().forEach(t => t.stop()); S.rec = null;
    btn.classList.remove("rec"); btn.setAttribute("aria-pressed", "false"); btn.textContent = "🎤"; btn.title = "Sesli mesaj kaydet: bir kez tıkla başlasın, tekrar tıkla gönderilsin";
    const dur = (Date.now() - start) / 1000;
    if (dur < 0.7 || !chunks.length) { toast("Kayıt çok kısa, gönderilmedi."); return; }
    const type = (mr.mimeType || mime).includes("mp4") ? "video/mp4" : "video/webm";
    const blob = new Blob(chunks, { type });
    if (blob.size > 20 * 1024 * 1024) { toast("Sesli mesaj 20 MB'tan büyük, gönderilemedi."); return; }
    toast("Sesli mesaj gönderiliyor…");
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
  const ta = h("textarea", { class: "field", id: "edit-in", rows: "2", "aria-label": "Mesajı düzenle" });
  ta.value = S.editDraft;
  addSafeListener(ta, "input", () => { S.editDraft = ta.value; }, {}, 'edit-input-' + m.id);
  addSafeListener(ta, "keydown", e => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); saveEdit(m); }
    else if (e.key === "Escape") { e.stopPropagation(); cancelEdit(); }
  }, {}, 'edit-keydown-' + m.id);
  return h("div", { class: "editbox" }, ta, h("div", { class: "macts" },
    h("button", { class: "btn sm primary", type: "button", onclick: () => saveEdit(m) }, "Kaydet"),
    h("button", { class: "btn sm ghost", type: "button", onclick: cancelEdit }, "İptal")));
}
async function saveEdit(m) {
  const t = S.editDraft.trim();
  if (!t) { toast("Mesaj boş olamaz. Silmek için “sil”i kullan."); return; }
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
  if ((m.imgs || []).length) return "Fotoğraf";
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
  bar.append(h("span", {}, "↩ "), nameEl(r.a), h("span", {}, " adlı kişiye yanıt:"), h("span", { class: "rt" }, r.t),
    h("button", { class: "btn ghost sm", type: "button", "aria-label": "Yanıtı iptal et", onclick: () => { S.replyTo = null; renderReplyBar(); } }, "×"));
}
function jumpTo(id) {
  const el = document.querySelector('[data-mid="' + String(id).replace(/[^A-Za-z0-9_-]/g, "") + '"]');
  if (!el) { toast("Bu mesaj artık sohbette yok"); return; }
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
  "Yüzler": "😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 😉 😍 🥰 😘 😋 😜 🤪 😎 🤩 🥳 😏 😒 😔 😢 😭 😤 😡 🤯 😱 🤔 🤫 🙄 😴 🤤 😬 🥲 💀 👻 🤖",
  "El": "👍 👎 👏 🙌 👋 🤝 🙏 💪 ✌️ 🤞 👌 🤌 👀 🫡 ☝️ 👉",
  "Oyun": "🎮 🕹️ 👾 🎲 🏆 🥇 ⚔️ 🛡️ 🏹 💣 💎 🪙 🗺️ 🧩 🐉 🧟 🧙 🚀 👑 🔑 💰 🎯",
  "Simge": "❤️ 🧡 💛 💚 💙 💜 🖤 💔 🔥 ✨ ⭐ ⚡ 💥 💯 ✅ ❌ ⚠️ ❓ ❗ 🐛 🎉 💡 📌 ⏳"
};
const STICKERS = {
  yaniyor: ["🔥", "YANIYOR"], koptum: ["😂", "KOPTUM"], helal: ["👏", "HELAL"], akil: ["🤯", "AKIL ALMAZ"],
  oldum: ["💀", "ÖLDÜM"], oyna: ["🎮", "OYNAYALIM"], bug: ["🐛", "BUG VAR"], tamam: ["✅", "TAMAMDIR"],
  uyku: ["😴", "UYKUM VAR"], gazla: ["🚀", "GAZLA"], sevdim: ["❤️", "SEVDİM"], emin: ["🤔", "EMİN DEĞİLİM"],
  gg: ["🏆", "GG"], bekle: ["⏳", "BEKLE"], efsane: ["👑", "EFSANE"], noluyor: ["😱", "NOLUYOR"],
  bendecalisiyor: ["🤷", "BENDE ÇALIŞIYOR"], ozellik: ["🙃", "BUG DEĞİL ÖZELLİK"], deadline: ["😰", "DEADLINE YARIN"], kahve: ["☕", "KAHVE LAZIM"],
  patladi: ["💥", "KOD PATLADI"], yarin: ["🫠", "YARIN BAKARIZ"], beyin: ["🧠", "BEYNİM.EXE ÇÖKTÜ"], spagetti: ["🍝", "SPAGETTİ KOD"],
  yolunda: ["🙂", "HER ŞEY YOLUNDA"], ctrlz: ["⏪", "CTRL+Z"], boss: ["🐉", "BOSS FIGHT"], lag: ["🐢", "LAG VAR"],
  teksatir: ["😵", "TEK SATIR DEĞİŞTİ"], patch: ["🩹", "PATCH GELİYOR"], nerf: ["🔨", "NERF ŞART"], buff: ["💪", "BUFF LAZIM"],
  kaydet: ["💾", "KAYDETTİN Mİ?"], rage: ["🤬", "RAGE QUIT"], easter: ["🥚", "EASTER EGG"], sabah: ["🌅", "SABAH OLDU"]
};
const BIG_EMOJI = /^(?:\p{Extended_Pictographic}|️|‍|\s)+$/u;
const STK_KINDS = ["fikir", "mekanik", "hikaye", "sanat", "gorev", "hata", "videolar"];
function stickerEl(key, tag, extra) {
  const [e, label] = STICKERS[key], k = STK_KINDS[Object.keys(STICKERS).indexOf(key) % STK_KINDS.length];
  return h(tag || "div", Object.assign({ class: "stk", style: `--sc:var(--k-${k});--sb:var(--k-${k}-bg)` }, extra || {}),
    h("span", { class: "se" }, e), h("span", { class: "st" }, label));
}
S.epTab = "Yüzler";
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
            st.a === S.meId ? h("button", { class: "stkdel", type: "button", "aria-label": "Sticker'ı sil", onclick: () => write(() => S.db.doc("stickers/" + st.id).delete()) }, "×") : null)),
          Object.keys(STICKERS).map(k => stickerEl(k, "button", { type: "button", title: STICKERS[k][1], onclick: () => sendSticker(k) })))
      : h("div", { class: "egrid" }, EMOJI[S.epTab].split(" ").map(e => h("button", { type: "button", onclick: () => insertEmoji(e) }, e))),
    S.epTab === "Sticker" && S.assets && S.meId ? h("div", { class: "stkadd" },
      h("input", { class: "field", id: "stk-label", maxlength: "24", placeholder: "Kendi sticker'ın: yazı (isteğe bağlı)" }),
      h("label", { class: "btn sm", for: "stk-file" }, "+ Resim seç ve ekle",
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
  const q = h("input", { class: "field", id: "poll-q", maxlength: "200", placeholder: "Ne oylansın? Örn: Ana karakter hangi sınıf olsun?" });
  q.value = d.q; addSafeListener(q, "input", () => { d.q = q.value; }, {}, 'poll-q-input');
  addSafeListener(q, "keydown", e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); startPoll(); } }, {}, 'poll-q-keydown');
  pop.replaceChildren(h("span", { class: "label" }, "Yeni oylama · onay / ret"), q,
    h("div", { class: "actions" },
      h("button", { class: "btn primary sm", type: "button", onclick: startPoll }, "Oylamayı başlat"),
      h("button", { class: "btn ghost sm", type: "button", onclick: () => togglePollForm(false) }, "Vazgeç")),
    h("p", { class: "err", id: "poll-err" }));
}
async function startPoll() {
  const q = S.pollDraft.q.trim();
  if (!q) { $("poll-err").textContent = "Oylamanın konusunu yaz."; return; }
  if (await write(() => S.db.collection("chat").add({ a: S.meId, t: "", at: Date.now(), poll: { q: q.slice(0, 200), opts: ["✓ Onaylıyorum", "✕ Reddediyorum"], yn: true, closed: false }, pv: {} }), $("poll-err"))) {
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
    h("div", { class: "pf" }, total + " kişi oy verdi" + (closed ? " · oylama kapandı" : mine === null ? " · oy vermek için bir seçeneğe bas" : " · değiştirmek için başka seçeneğe bas"),
      m.a === S.meId && !closed ? h("button", { class: "mdel", type: "button", style: "opacity:1", onclick: () => write(() => S.db.doc("chat/" + m.id).update({ poll: { closed: true } })) }, "oylamayı kapat") : null));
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

/* ---------- voice chat room ("sesli sohbet odasi") ---------- */
const VR = {
  workshopId: null,
  tabId: Math.random().toString(36).slice(2, 10),
  peerId: null,
  transport: null, // "supabase" | "ws" | null
  supaChannel: null,
  supaReady: false,
  ws: null,
  wsRetry: null,
  destroyed: true,
  joined: false,
  joining: false,
  muted: false,
  speaking: false,
  stream: null,
  vadCtx: null,
  vadSrc: null,
  vadAnalyser: null,
  vadRaf: 0,
  vadHoldUntil: 0,
  participants: [], // [{ peerId, userId, muted, speaking, ts }]
  pcs: {},
  pend: {},
  profileReqKey: ""
};

function vrEnsurePeerId() {
  if (!S.meId) return null;
  VR.peerId = S.meId + ":" + VR.tabId;
  return VR.peerId;
}

function vrUniqueUsers() {
  const byUser = new Map();
  for (const p of VR.participants) {
    if (!p || !p.userId) continue;
    const prev = byUser.get(p.userId);
    if (!prev) {
      byUser.set(p.userId, { userId: p.userId, muted: !!p.muted, speaking: !p.muted && !!p.speaking, count: 1 });
    } else {
      prev.count += 1;
      prev.muted = prev.muted && !!p.muted;
      prev.speaking = prev.speaking || (!p.muted && !!p.speaking);
    }
  }
  return [...byUser.values()];
}

function vrRoomParticipantsIds() {
  return [...new Set(VR.participants.map(p => p && p.userId).filter(Boolean))];
}

function vrSendSignal(to, kind, extra) {
  if (!to || !VR.peerId) return;
  const payload = Object.assign({ from: VR.peerId, to, kind }, extra || {});
  if (VR.transport === "supabase" && VR.supaChannel && VR.supaReady) {
    VR.supaChannel.send({ type: "broadcast", event: "voice-signal", payload }).catch(() => {});
  } else if (VR.transport === "ws" && VR.ws && VR.ws.readyState === WebSocket.OPEN) {
    try { VR.ws.send(JSON.stringify(Object.assign({ type: "signal" }, payload))); } catch (e) {}
  }
}

function vrPublishState() {
  if (!VR.joined || !S.meId) return;
  const peerId = vrEnsurePeerId();
  const state = {
    peerId,
    userId: S.meId,
    joined: true,
    muted: !!VR.muted,
    speaking: !VR.muted && !!VR.speaking,
    ts: Date.now()
  };
  if (VR.transport === "supabase" && VR.supaChannel && VR.supaReady) {
    VR.supaChannel.track(state).catch(() => {});
  } else if (VR.transport === "ws" && VR.ws && VR.ws.readyState === WebSocket.OPEN) {
    try { VR.ws.send(JSON.stringify(Object.assign({ type: "state" }, state))); } catch (e) {}
  }
  vrSyncLocalParticipant();
  renderVoiceRoomUI();
}

function vrSyncLocalParticipant() {
  const peerId = VR.peerId;
  const others = VR.participants.filter(p => p && p.peerId !== peerId);
  if (VR.joined && peerId && S.meId) {
    others.push({
      peerId,
      userId: S.meId,
      muted: !!VR.muted,
      speaking: !VR.muted && !!VR.speaking,
      ts: Date.now()
    });
  }
  VR.participants = others;
}

function vrClosePeer(peerId) {
  const pc = VR.pcs[peerId];
  if (pc) {
    delete VR.pcs[peerId];
    delete VR.pend[peerId];
    try { pc.close(); } catch (e) {}
  }
  const safeId = "vr-a-" + String(peerId).replace(/[^A-Za-z0-9_-]/g, "_");
  const audio = document.getElementById(safeId);
  if (audio) audio.remove();
}

function vrMakePc(peerId) {
  if (VR.pcs[peerId]) return VR.pcs[peerId];
  if (typeof RTCPeerConnection !== "function" || !VR.stream) return null;
  const pc = new RTCPeerConnection({
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" }
    ]
  });
  VR.pcs[peerId] = pc;
  VR.pend[peerId] = [];
  VR.stream.getTracks().forEach(t => pc.addTrack(t, VR.stream));
  pc.onicecandidate = e => {
    if (e.candidate) vrSendSignal(peerId, "ice", { cand: e.candidate.toJSON() });
  };
  pc.ontrack = e => {
    const root = $("vr-audio-root") || document.body;
    const safeId = "vr-a-" + String(peerId).replace(/[^A-Za-z0-9_-]/g, "_");
    let a = document.getElementById(safeId);
    if (!a) {
      a = document.createElement("audio");
      a.id = safeId;
      a.autoplay = true;
      a.playsInline = true;
      root.appendChild(a);
    }
    if (e.streams && e.streams[0]) a.srcObject = e.streams[0];
    a.play().catch(() => {});
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "failed" || pc.connectionState === "closed") vrClosePeer(peerId);
  };
  return pc;
}

async function vrFlushIce(peerId) {
  const pc = VR.pcs[peerId];
  const q = VR.pend[peerId] || [];
  VR.pend[peerId] = [];
  if (!pc) return;
  for (const c of q) await pc.addIceCandidate(c).catch(() => {});
}

function vrSyncPeers() {
  if (!VR.joined || !VR.stream || !VR.peerId) return;
  const remotePeers = VR.participants.filter(p => p && p.peerId && p.peerId !== VR.peerId);
  for (const p of remotePeers) {
    if (!VR.pcs[p.peerId] && VR.peerId < p.peerId) {
      const pc = vrMakePc(p.peerId);
      if (pc) {
        pc.createOffer()
          .then(o => pc.setLocalDescription(o))
          .then(() => vrSendSignal(p.peerId, "offer", { sdp: pc.localDescription.sdp }))
          .catch(() => vrClosePeer(p.peerId));
      }
    }
  }
  const activeSet = new Set(remotePeers.map(p => p.peerId));
  for (const peerId of Object.keys(VR.pcs)) {
    if (!activeSet.has(peerId)) vrClosePeer(peerId);
  }
}

async function vrHandleSignal(d) {
  if (!VR.joined || !VR.stream || !d || d.to !== VR.peerId || typeof d.from !== "string" || d.from === VR.peerId) return;
  const from = d.from;
  try {
    if (d.kind === "offer" && typeof d.sdp === "string") {
      vrClosePeer(from);
      const pc = vrMakePc(from);
      if (!pc) return;
      await pc.setRemoteDescription({ type: "offer", sdp: d.sdp });
      await vrFlushIce(from);
      await pc.setLocalDescription(await pc.createAnswer());
      vrSendSignal(from, "answer", { sdp: pc.localDescription.sdp });
    } else if (d.kind === "answer" && typeof d.sdp === "string" && VR.pcs[from]) {
      await VR.pcs[from].setRemoteDescription({ type: "answer", sdp: d.sdp });
      await vrFlushIce(from);
    } else if (d.kind === "ice" && d.cand && typeof d.cand === "object") {
      const pc = VR.pcs[from];
      if (pc && pc.remoteDescription) await pc.addIceCandidate(d.cand).catch(() => {});
      else (VR.pend[from] = VR.pend[from] || []).push(d.cand);
    } else if (d.kind === "bye") {
      vrClosePeer(from);
    }
  } catch (e) {
    vrClosePeer(from);
  }
}

function vrOnParticipants(list) {
  VR.participants = Array.isArray(list) ? list.filter(p => p && p.userId && p.peerId) : [];
  if (VR.joined && VR.peerId && S.meId && !VR.participants.some(p => p.peerId === VR.peerId)) {
    VR.participants.push({
      peerId: VR.peerId,
      userId: S.meId,
      muted: !!VR.muted,
      speaking: !VR.muted && !!VR.speaking,
      ts: Date.now()
    });
  }
  const missing = vrRoomParticipantsIds().filter(id => !(S.profiles && S.profiles[id]));
  if (missing.length) {
    const key = missing.sort().join(",");
    if (key !== VR.profileReqKey) {
      VR.profileReqKey = key;
      if (typeof render === "function") render();
    }
  }
  vrSyncPeers();
  renderVoiceRoomUI();
}

function vrStopVad() {
  if (VR.vadRaf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(VR.vadRaf);
  VR.vadRaf = 0;
  try { if (VR.vadSrc) VR.vadSrc.disconnect(); } catch (e) {}
  VR.vadSrc = null;
  VR.vadAnalyser = null;
  try { if (VR.vadCtx && typeof VR.vadCtx.close === "function") VR.vadCtx.close().catch(() => {}); } catch (e) {}
  VR.vadCtx = null;
  VR.vadHoldUntil = 0;
}

function vrStartVad(stream) {
  vrStopVad();
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC || !stream) return;
  try {
    const ctx = new AC();
    if (ctx.state === "suspended" && typeof ctx.resume === "function") ctx.resume().catch(() => {});
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.6;
    src.connect(analyser);
    VR.vadCtx = ctx;
    VR.vadSrc = src;
    VR.vadAnalyser = analyser;
    const buf = new Uint8Array(analyser.fftSize);
    const tick = () => {
      if (!VR.joined || !VR.vadAnalyser) return;
      if (VR.muted) {
        if (VR.speaking) { VR.speaking = false; vrPublishState(); }
      } else {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / buf.length);
        const now = Date.now();
        if (rms > 0.03) {
          VR.vadHoldUntil = now + 380;
          if (!VR.speaking) { VR.speaking = true; vrPublishState(); }
        } else if (VR.speaking && rms < 0.018 && now > VR.vadHoldUntil) {
          VR.speaking = false;
          vrPublishState();
        }
      }
      if (typeof requestAnimationFrame === "function") VR.vadRaf = requestAnimationFrame(tick);
    };
    tick();
  } catch (e) {}
}

function renderVoiceRoomUI() {
  const corner = $("vr-corner");
  const countEl = $("vr-count");
  const avatarsEl = $("vr-avatars");
  const joinBtn = $("vr-join");
  const muteBtn = $("vr-mute");
  if (!joinBtn) return;

  const users = vrUniqueUsers();
  const total = users.length;

  if (corner && countEl && avatarsEl) {
    corner.hidden = total === 0;
    if (total > 0) {
      countEl.textContent = total + " kişi";
      avatarsEl.replaceChildren();
      for (const u of users) {
        const label = who(u.userId) + (u.muted ? " · mikrofon kapalı" : u.speaking ? " · konuşuyor" : " · odada");
        avatarsEl.append(
          h("span", {
            class: "vr-av-wrap" + (u.speaking ? " speaking" : "") + (u.muted ? " muted" : ""),
            title: label,
            "aria-label": label
          },
          avatar(u.userId, "sm"),
          u.muted ? h("span", { class: "vr-mute-dot", "aria-hidden": "true" }, "🔇") : null)
        );
      }
    }
  }

  joinBtn.classList.toggle("active", VR.joined);
  joinBtn.disabled = VR.joining;
  joinBtn.setAttribute("aria-pressed", String(VR.joined));
  if (VR.joining) joinBtn.textContent = "⏳ Bağlanılıyor…";
  else if (VR.joined) joinBtn.textContent = "📴 Odadan ayrıl";
  else if (total > 0) joinBtn.textContent = "🎙️ Sesli sohbet odası (" + total + ")";
  else joinBtn.textContent = "🎙️ Sesli sohbet odası";

  if (muteBtn) {
    muteBtn.hidden = !VR.joined;
    muteBtn.setAttribute("aria-pressed", String(VR.muted));
    muteBtn.classList.toggle("muted", VR.muted);
    muteBtn.textContent = VR.muted ? "🔇" : "🎙️";
    muteBtn.title = VR.muted ? "Mikrofonu aç" : "Mikrofonu kapat";
  }
}

function vrConnectSupabase(wid) {
  VR.transport = "supabase";
  VR.supaReady = false;
  const ch = window.supabaseClient.channel("voice-room:" + wid, {
    config: {
      presence: { key: vrEnsurePeerId() || ("guest-" + VR.tabId) },
      broadcast: { self: false }
    }
  });
  VR.supaChannel = ch;
  ch.on("presence", { event: "sync" }, () => {
    const state = ch.presenceState() || {};
    const list = [];
    for (const entries of Object.values(state)) {
      for (const item of entries || []) {
        if (item && item.joined && item.userId && item.peerId) list.push(item);
      }
    }
    vrOnParticipants(list);
  });
  ch.on("broadcast", { event: "voice-signal" }, msg => {
    vrHandleSignal(msg && msg.payload);
  });
  ch.subscribe(status => {
    if (status === "SUBSCRIBED") {
      VR.supaReady = true;
      if (VR.joined) vrPublishState();
    } else if (status === "CLOSED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
      VR.supaReady = false;
    }
  });
}

function vrConnectWs(wid) {
  if (typeof WebSocket !== "function") return;
  VR.transport = "ws";
  if (VR.wsRetry) { clearSafeTimeout(VR.wsRetry); VR.wsRetry = null; }
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const url = proto + "//" + location.host + "/voice/" + encodeURIComponent(wid);
  let ws;
  try { ws = new WebSocket(url); } catch (e) { return; }
  VR.ws = ws;
  ws.onopen = () => {
    if (VR.ws !== ws) return;
    const peerId = vrEnsurePeerId();
    if (VR.joined) {
      ws.send(JSON.stringify({ type: "join", peerId, userId: S.meId, muted: VR.muted, speaking: VR.speaking }));
    } else {
      ws.send(JSON.stringify({ type: "observe", peerId, userId: S.meId }));
    }
  };
  ws.onmessage = ev => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === "presence") vrOnParticipants(msg.participants);
      else if (msg.type === "signal") vrHandleSignal(msg);
    } catch (e) {}
  };
  ws.onclose = () => {
    if (VR.ws !== ws) return;
    VR.ws = null;
    if (!VR.destroyed && VR.workshopId === wid) {
      VR.wsRetry = setSafeTimeout(() => { if (!VR.destroyed && VR.workshopId === wid) vrConnectWs(wid); }, 2000);
    }
  };
  ws.onerror = () => {};
}

function initVoiceRoom() {
  const wid = S.currentWorkshop;
  if (!wid || !S.meId) return;
  if (!VR.destroyed && VR.workshopId === wid && (VR.supaChannel || VR.ws)) {
    renderVoiceRoomUI();
    return;
  }
  destroyVoiceRoom();
  VR.destroyed = false;
  VR.workshopId = wid;
  vrEnsurePeerId();
  if (window.supabaseClient && typeof window.supabaseClient.channel === "function") {
    vrConnectSupabase(wid);
  } else {
    vrConnectWs(wid);
  }
  renderVoiceRoomUI();
}

async function joinVoiceRoom() {
  if (VR.joining) return;
  if (VR.joined) { leaveVoiceRoom(); return; }
  if (!S.meId || !S.currentWorkshop) { toast("Önce bir atölyeye gir."); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toast("Bu tarayıcı sesli sohbet için mikrofon erişimini desteklemiyor.");
    return;
  }
  unlockAudio();
  initVoiceRoom();
  VR.joining = true;
  renderVoiceRoomUI();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });
  } catch (e) {
    VR.joining = false;
    renderVoiceRoomUI();
    toast("Mikrofon izni alınamadı. Tarayıcı ayarlarından mikrofona izin verip tekrar dene.");
    return;
  }
  if (VR.destroyed) {
    stream.getTracks().forEach(t => t.stop());
    VR.joining = false;
    return;
  }
  VR.stream = stream;
  VR.joining = false;
  VR.joined = true;
  VR.muted = false;
  VR.speaking = false;
  vrEnsurePeerId();
  vrStartVad(stream);
  if (VR.transport === "ws" && VR.ws && VR.ws.readyState === WebSocket.OPEN) {
    try { VR.ws.send(JSON.stringify({ type: "join", peerId: VR.peerId, userId: S.meId, muted: false, speaking: false })); } catch (e) {}
  }
  vrSyncLocalParticipant();
  vrPublishState();
  vrSyncPeers();
  renderVoiceRoomUI();
  toast("Sesli sohbet odasına katıldın");
}

function leaveVoiceRoom(silent) {
  if (!VR.joined && !VR.stream) return;
  for (const peerId of Object.keys(VR.pcs)) {
    vrSendSignal(peerId, "bye");
    vrClosePeer(peerId);
  }
  vrStopVad();
  if (VR.stream) {
    VR.stream.getTracks().forEach(t => t.stop());
    VR.stream = null;
  }
  VR.joined = false;
  VR.joining = false;
  VR.muted = false;
  VR.speaking = false;
  if (VR.transport === "supabase" && VR.supaChannel && VR.supaReady) {
    VR.supaChannel.untrack().catch(() => {});
  } else if (VR.transport === "ws" && VR.ws && VR.ws.readyState === WebSocket.OPEN) {
    try { VR.ws.send(JSON.stringify({ type: "leave", peerId: VR.peerId, userId: S.meId })); } catch (e) {}
  }
  vrSyncLocalParticipant();
  renderVoiceRoomUI();
  if (!silent) toast("Sesli sohbet odasından ayrıldın");
}

function toggleVoiceMute() {
  if (!VR.joined || !VR.stream) return;
  VR.muted = !VR.muted;
  VR.stream.getAudioTracks().forEach(t => { t.enabled = !VR.muted; });
  if (VR.muted) VR.speaking = false;
  vrPublishState();
}

function destroyVoiceRoom() {
  VR.destroyed = true;
  leaveVoiceRoom(true);
  if (VR.wsRetry) { clearSafeTimeout(VR.wsRetry); VR.wsRetry = null; }
  if (VR.ws) {
    const oldWs = VR.ws;
    VR.ws = null;
    try { oldWs.close(); } catch (e) {}
  }
  if (VR.supaChannel) {
    const oldCh = VR.supaChannel;
    VR.supaChannel = null;
    VR.supaReady = false;
    try {
      if (window.supabaseClient && typeof window.supabaseClient.removeChannel === "function") {
        window.supabaseClient.removeChannel(oldCh);
      } else if (typeof oldCh.unsubscribe === "function") {
        oldCh.unsubscribe();
      }
    } catch (e) {}
  }
  VR.transport = null;
  VR.workshopId = null;
  VR.participants = [];
  VR.profileReqKey = "";
  renderVoiceRoomUI();
}

if ($("vr-join")) addSafeListener($("vr-join"), "click", joinVoiceRoom, {}, "vr-join-click");
if ($("vr-mute")) addSafeListener($("vr-mute"), "click", toggleVoiceMute, {}, "vr-mute-click");
addSafeListener(window, "pagehide", () => leaveVoiceRoom(true), {}, "vr-pagehide");

