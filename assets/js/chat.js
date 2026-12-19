/* Chat grup tim — tombol bulat di pojok kanan bawah → panel chat ala WhatsApp (api/chat.php).
   Gelembung bertanda ekor, nama pengirim berwarna di atas gelembung, tanggal, "sedang mengetik…", hapus pesan sendiri.
   Realtime lewat polling ringan: ±1,5 detik selama panel terbuka, 10 detik saat tertutup (lencana belum dibaca),
   berhenti saat tab tidak terlihat. Dipasang untuk area admin/karyawan/magang (includes/layout.php). */
(function () {
  'use strict';
  if (!window.MH || !MH.api) return;

  var API = 'api/chat.php';
  var POLL_BUKA = 1500, POLL_TUTUP = 10000, POLL_GAGAL = 4000;
  var HP = window.matchMedia('(max-width: 640px)');
  var HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

  /* Stiker: disimpan sebagai teks pendek (tanpa file / kolom baru); gambar = logo yang sudah dimuat aplikasi */
  var STIKER = { vispro: '::stiker:vispro::' };
  function stikerDari(isi) { for (var k in STIKER) if (STIKER[k] === String(isi || '').trim()) return k; return null; }
  function stikerHtml() {
    return '<span class="stk" role="img" aria-label="Stiker Visual Production"><img src="assets/img/logo-mark.png" alt="" draggable="false">' +
      '<i class="stk__sp"></i><i class="stk__sp"></i><i class="stk__sp"></i><i class="stk__sp"></i></span>';
  }

  var st = {
    buka: false, siap: false, memuat: false, me: 0, anggota: 0,
    msgs: [],            // pesan urut id (termasuk yang masih dikirim: id null, cid)
    ids: {},             // id → true (anti dobel)
    last: 0, ts: '', bacaKirim: 0, lagi: false, lamaMuat: false,
    timer: null, jalan: false, ketikAt: 0, baruBawah: 0, belum: 0
  };

  /* ---------- Kerangka ---------- */
  var fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'chat-fab';
  fab.id = 'chat-fab';
  fab.setAttribute('aria-label', 'Chat tim');
  fab.setAttribute('aria-expanded', 'false');
  fab.innerHTML = '<i class="ri-chat-smile-3-fill chat-fab__ico" aria-hidden="true"></i>' +
    '<i class="ri-close-line chat-fab__x" aria-hidden="true"></i><b class="chat-fab__badge num" hidden>0</b>';

  var box = document.createElement('section');
  box.className = 'chat';
  box.id = 'chat';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Chat tim');
  box.hidden = true;
  box.innerHTML =
    '<header class="chat__head">' +
      '<button type="button" class="chat__hbtn chat__back" data-chat-x aria-label="Tutup chat"><i class="ri-arrow-left-line" aria-hidden="true"></i></button>' +
      '<span class="chat__ava" aria-hidden="true"><img src="assets/img/logo-mark.png" alt=""></span>' +
      '<span class="chat__ttl"><strong>Tim Visual Production</strong><small class="chat__sub" id="chat-sub">Grup tim</small></span>' +
      '<button type="button" class="chat__hbtn chat__close" data-chat-x aria-label="Tutup chat"><i class="ri-close-line" aria-hidden="true"></i></button>' +
    '</header>' +
    '<div class="chat__body" id="chat-body"><div class="chat__list" id="chat-list" aria-live="polite"></div></div>' +
    '<button type="button" class="chat__down" id="chat-down" aria-label="Ke pesan terbaru" hidden><i class="ri-arrow-down-s-line" aria-hidden="true"></i><b class="num" hidden>0</b></button>' +
    '<div class="chat__tray" id="chat-tray" hidden><span class="chat__tray-t">Stiker</span>' +
      '<button type="button" class="chat__stkpick" data-stiker="vispro" aria-label="Kirim stiker Visual Production">' + stikerHtml() + '</button></div>' +
    '<form class="chat__form" id="chat-form" autocomplete="off">' +
      '<div class="chat__field"><button type="button" class="chat__ibtn" id="chat-stk" aria-label="Stiker" aria-expanded="false" aria-controls="chat-tray"><i class="ri-emoji-sticker-line" aria-hidden="true"></i></button><textarea class="chat__input" id="chat-input" rows="1" maxlength="2000" placeholder="Ketik pesan" aria-label="Ketik pesan"></textarea></div>' +
      '<button type="submit" class="chat__send" aria-label="Kirim"><i class="ri-send-plane-2-fill" aria-hidden="true"></i></button>' +
    '</form>';

  document.body.appendChild(box);
  document.body.appendChild(fab);
  document.documentElement.classList.add('has-chat');   // ruang di bawah halaman (HP) supaya tombol tidak menutupi isi terakhir

  var body = box.querySelector('#chat-body');
  var list = box.querySelector('#chat-list');
  var sub = box.querySelector('#chat-sub');
  var down = box.querySelector('#chat-down');
  var form = box.querySelector('#chat-form');
  var input = box.querySelector('#chat-input');
  var badge = fab.querySelector('.chat-fab__badge');

  /* ---------- Bantuan ---------- */
  function esc(s) { return MH.esc(String(s == null ? '' : s)); }
  function jam(t) { return t ? t.slice(11, 13) + '.' + t.slice(14, 16) : ''; }
  function hariIni() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function labelTgl(tgl) {
    var now = new Date(hariIni() + 'T00:00:00'), d = new Date(tgl + 'T00:00:00');
    var beda = Math.round((now - d) / 864e5);
    if (beda === 0) return 'Hari ini';
    if (beda === 1) return 'Kemarin';
    if (beda > 1 && beda < 7) return HARI[d.getDay()];
    return d.getDate() + ' ' + MH.BULAN[d.getMonth()] + ' ' + d.getFullYear();
  }
  function hue(uid) { return (uid * 137) % 360; }
  /** Nama panggilan: kata pertama, kecuali awalan umum (Muhammad, Moh., M.) → kata berikutnya */
  var AWALAN = /^(muhammad|muhamad|mohammad|mohamad|mochammad|mochamad|moh|muh|m)\.?$/i;
  function panggilan(nama) {
    var k = String(nama || '').trim().split(/\s+/);
    return k.length > 1 && AWALAN.test(k[0]) ? k[1] : k[0];
  }
  function teks(isi) {
    var h = esc(isi).replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
    return h.replace(/\n/g, '<br>');
  }
  var RE_EMOJI = /^(?:\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*\s*){1,3}$/u;
  function emojiSaja(isi) { try { return RE_EMOJI.test(isi.trim()); } catch (e) { return false; } }
  function diBawah() { return body.scrollHeight - body.scrollTop - body.clientHeight < 90; }
  function keBawah(halus) { body.scrollTo({ top: body.scrollHeight, behavior: halus ? 'smooth' : 'auto' }); }

  /* ---------- Gelembung ---------- */
  function nodePesan(m, prev, pop) {
    var keluar = m.uid === st.me;
    var pertama = !prev || prev.uid !== m.uid || (prev.t || '').slice(0, 10) !== (m.t || '').slice(0, 10);
    var stiker = !m.hapus && stikerDari(m.isi);
    var el = document.createElement('div');
    el.className = 'cm ' + (keluar ? 'cm--out' : 'cm--in') + (pertama ? ' cm--first' : '') +
      (m.hapus ? ' cm--del' : '') + (stiker ? ' cm--stiker' : (!m.hapus && emojiSaja(m.isi) ? ' cm--emoji' : '')) +
      (m.id ? '' : ' cm--pending') + (m.gagal ? ' cm--fail' : '') + (pop ? ' cm--pop' : '');
    if (m.id) el.dataset.id = m.id;
    if (m.cid) el.dataset.cid = m.cid;
    var nama = !keluar && pertama ? '<span class="cm__name" style="--h:' + hue(m.uid) + '">' + esc(m.nama) + '</span>' : '';
    var isi = m.hapus
      ? '<span class="cm__txt"><i class="ri-forbid-line" aria-hidden="true"></i> Pesan ini dihapus</span>'
      : stiker ? stikerHtml() : '<span class="cm__txt">' + teks(m.isi) + '</span>';
    var tanda = keluar && !m.hapus
      ? (m.gagal ? '<i class="ri-error-warning-fill" aria-hidden="true"></i>' : m.id ? '<i class="ri-check-line" aria-hidden="true"></i>' : '<i class="ri-time-line" aria-hidden="true"></i>')
      : '';
    el.innerHTML = '<div class="cm__bub">' + nama + isi + '<span class="cm__meta"><time>' + jam(m.t) + '</time>' + tanda + '</span></div>' +
      (m.gagal ? '<button type="button" class="cm__act cm__retry">Gagal terkirim · ketuk untuk kirim ulang</button>' : '') +
      (keluar && m.id && !m.hapus ? '<button type="button" class="cm__act cm__del">Hapus pesan</button>' : '');
    // Stiker punya beberapa animasi bertingkat → class dilepas setelah semuanya selesai
    if (pop && stiker) setTimeout(function () { el.classList.remove('cm--pop'); }, 1600);
    else if (pop) el.addEventListener('animationend', function () { el.classList.remove('cm--pop'); }, { once: true });
    return el;
  }
  function chipTgl(tgl) {
    var c = document.createElement('div');
    c.className = 'chat__day';
    c.dataset.day = tgl;
    c.innerHTML = '<span>' + esc(labelTgl(tgl)) + '</span>';
    return c;
  }
  function garisBelum(n) {
    var g = document.createElement('div');
    g.className = 'chat__unread';
    g.innerHTML = '<span>' + n + ' pesan belum dibaca</span>';
    return g;
  }

  /** Susun ulang seluruh daftar (awal, muat pesan lama). batasBaca: id terakhir yang sudah dibaca → garis "belum dibaca" */
  function renderSemua(batasBaca) {
    var frag = document.createDocumentFragment(), prev = null, garis = null;
    var belum = batasBaca == null ? [] : st.msgs.filter(function (m) { return m.id && m.id > batasBaca && m.uid !== st.me && !m.hapus; });
    st.msgs.forEach(function (m) {
      var tgl = (m.t || hariIni()).slice(0, 10);
      if (!prev || (prev.t || '').slice(0, 10) !== tgl) { frag.appendChild(chipTgl(tgl)); prev = null; }
      if (belum.length && m === belum[0]) { garis = garisBelum(belum.length); frag.appendChild(garis); }
      frag.appendChild(nodePesan(m, prev, false));
      prev = m;
    });
    if (!st.msgs.length) {
      var kosong = document.createElement('div');
      kosong.className = 'chat__empty';
      kosong.innerHTML = '<i class="ri-chat-smile-2-line" aria-hidden="true"></i><strong>Belum ada pesan</strong><span>Sapa tim — pesan di sini terlihat oleh semua anggota.</span>';
      frag.appendChild(kosong);
    }
    list.innerHTML = '';
    list.appendChild(frag);
    return garis;
  }

  /** Tambah pesan baru di bawah (dengan efek gelembung muncul) */
  function tambah(m, pop) {
    var kosong = list.querySelector('.chat__empty');
    if (kosong) kosong.remove();
    var prev = st.msgs.length ? st.msgs[st.msgs.length - 1] : null;
    var tgl = (m.t || hariIni()).slice(0, 10);
    if (!prev || (prev.t || '').slice(0, 10) !== tgl) { list.appendChild(chipTgl(tgl)); prev = null; }
    st.msgs.push(m);
    if (m.id) st.ids[m.id] = true;
    list.appendChild(nodePesan(m, prev, pop));
  }

  function ganti(m) {
    // Gelembung sementara dicari lewat cid (id server baru saja dipasang ke data, belum ke elemen)
    var el = (m.cid && list.querySelector('.cm[data-cid="' + m.cid + '"]')) || (m.id && list.querySelector('.cm[data-id="' + m.id + '"]'));
    if (!el) return;
    var i = st.msgs.indexOf(m), prev = null;
    for (var j = i - 1; j >= 0; j--) { if ((st.msgs[j].t || '').slice(0, 10) === (m.t || '').slice(0, 10)) prev = st.msgs[j]; break; }
    el.replaceWith(nodePesan(m, prev, false));
  }

  /* ---------- Lencana & judul ---------- */
  function setBadge(n) {
    st.belum = n;
    badge.hidden = !n || st.buka;
    badge.textContent = n > 99 ? '99+' : String(n);
    fab.classList.toggle('has-unread', !!n && !st.buka);
  }
  function setSub(ketik, online) {
    if (online) st.online = online;
    ketik = (ketik || []).map(panggilan);
    if (ketik.length) {
      sub.textContent = (ketik.length > 2 ? ketik.slice(0, 2).join(', ') + ' +' + (ketik.length - 2) : ketik.join(', ')) + ' sedang mengetik…';
      sub.classList.add('is-typing');
      sub.removeAttribute('title');
    } else {
      var n = (st.online || []).length;
      sub.innerHTML = (st.anggota ? st.anggota + ' anggota' : 'Grup tim') +
        (n ? '<span class="chat__sep" aria-hidden="true"></span><span class="chat__onl"><i aria-hidden="true"></i>' + n + ' online</span>' : '');
      sub.classList.remove('is-typing');
      if (n) sub.title = 'Online: ' + st.online.map(panggilan).join(', '); else sub.removeAttribute('title');
    }
  }
  function setDown() {
    var bawah = diBawah();
    down.hidden = bawah;
    if (bawah) st.baruBawah = 0;
    var b = down.querySelector('b');
    b.hidden = !st.baruBawah;
    b.textContent = st.baruBawah;
  }

  /* ---------- Polling ---------- */
  function jadwal(ms) {
    clearTimeout(st.timer);
    st.timer = setTimeout(putar, ms);
  }
  function putar() {
    if (document.hidden || st.jalan) return;
    st.jalan = true;
    var p = st.buka && st.siap ? tanya() : status();
    p.then(function () { st.jalan = false; jadwal(st.buka ? POLL_BUKA : POLL_TUTUP); },
      function () { st.jalan = false; jadwal(POLL_GAGAL); });
  }
  function status() {
    return MH.api(API + '?aksi=status', { timeout: 15000 }).then(function (d) { setBadge(d.unread || 0); });
  }
  function bacaSampai() {
    if (!st.buka || !diBawah()) return 0;
    var maks = 0;
    st.msgs.forEach(function (m) { if (m.id && m.id > maks) maks = m.id; });
    return maks > st.bacaKirim ? maks : 0;
  }
  function tanya() {
    var baca = bacaSampai();
    var url = API + '?since=' + Math.max(0, st.last - 3) + '&ts=' + encodeURIComponent(st.ts) + (baca ? '&baca=' + baca : '');
    return MH.api(url, { timeout: 15000 }).then(function (d) {
      if (baca) st.bacaKirim = Math.max(st.bacaKirim, baca);
      st.ts = d.now || st.ts;
      terima(d.items || [], true);
      (d.hapus || []).forEach(function (id) {
        var m = st.msgs.find(function (x) { return x.id === id; });
        if (m && !m.hapus) { m.hapus = true; m.isi = ''; ganti(m); }
      });
      setSub(d.ketik, d.online);
      if ((d.items || []).length >= 100) jadwal(50);   // masih ada lanjutan → ambil lagi segera
    });
  }

  /** Pesan dari server → tambahkan yang belum ada (pesan sendiri yang sedang dikirim diadopsi, tidak dobel) */
  function terima(items, pop) {
    var bawah = diBawah(), baru = 0, punyaSendiri = false;
    items.forEach(function (it) {
      if (it.id > st.last) st.last = it.id;
      if (st.ids[it.id]) return;
      if (it.uid === st.me) {
        var tunggu = st.msgs.find(function (x) { return !x.id && !x.gagal && x.isi === it.isi; });
        if (tunggu) { tunggu.id = it.id; tunggu.t = it.t; st.ids[it.id] = true; ganti(tunggu); return; }
        punyaSendiri = true;
      }
      tambah(it, pop);
      if (it.uid !== st.me) baru++;
    });
    if (!baru && !punyaSendiri) return;
    if (bawah || punyaSendiri) { keBawah(true); } else { st.baruBawah += baru; }
    setDown();
  }

  /* ---------- Buka / tutup ---------- */
  function buka() {
    if (st.buka) return;
    st.buka = true;
    box.hidden = false;
    requestAnimationFrame(function () { box.classList.add('is-open'); });
    fab.classList.add('is-open');
    fab.setAttribute('aria-expanded', 'true');
    setBadge(st.belum);
    if (HP.matches) document.documentElement.classList.add('chat-penuh');
    var nt = document.getElementById('nt-panel');
    if (nt && !nt.hidden) { var c = document.getElementById('nt-close'); if (c) c.click(); }
    if (!st.siap) muatAwal();
    else {
      var garis = renderSemua(st.bacaKirim);
      if (garis) garis.scrollIntoView({ block: 'center' }); else keBawah(false);
      jadwal(0);
    }
    if (window.matchMedia('(pointer: fine)').matches) setTimeout(function () { input.focus(); }, 120);
  }
  function tutup() {
    if (!st.buka) return;
    st.buka = false;
    box.classList.remove('is-open');
    fab.classList.remove('is-open');
    fab.setAttribute('aria-expanded', 'false');
    document.documentElement.classList.remove('chat-penuh');
    setTimeout(function () { if (!st.buka) box.hidden = true; }, 220);
    setBadge(0);
    jadwal(POLL_TUTUP);
  }
  function muatAwal() {
    if (st.memuat) return;
    st.memuat = true;
    list.innerHTML = '<div class="chat__loading"><span class="spinner" aria-hidden="true"></span>Memuat pesan…</div>';
    MH.api(API + '?aksi=awal', { timeout: 20000 }).then(function (d) {
      st.me = d.me; st.anggota = d.anggota; st.ts = d.now; st.lagi = d.lagi;
      st.msgs = d.items || [];
      st.ids = {};
      st.msgs.forEach(function (m) { st.ids[m.id] = true; if (m.id > st.last) st.last = m.id; });
      st.bacaKirim = d.baca || 0;
      st.siap = true;
      setSub(null, d.online || []);
      var garis = renderSemua(st.bacaKirim);
      if (garis) garis.scrollIntoView({ block: 'center' }); else keBawah(false);
      setDown();
      jadwal(0);
    }).catch(function (e) {
      list.innerHTML = '<div class="chat__empty"><i class="ri-wifi-off-line" aria-hidden="true"></i><strong>Gagal memuat</strong><span>' + esc(e.message) + '</span><button type="button" class="btn btn--secondary btn--sm" data-chat-ulang>Coba lagi</button></div>';
    }).then(function () { st.memuat = false; });
  }
  function muatLama() {
    if (st.lamaMuat || !st.lagi || !st.msgs.length) return;
    var awal = st.msgs.find(function (m) { return m.id; });
    if (!awal) return;
    st.lamaMuat = true;
    MH.api(API + '?before=' + awal.id, { timeout: 15000 }).then(function (d) {
      var tinggi = body.scrollHeight, atas = body.scrollTop;
      var lama = (d.items || []).filter(function (m) { return !st.ids[m.id]; });
      lama.forEach(function (m) { st.ids[m.id] = true; });
      st.msgs = lama.concat(st.msgs);
      st.lagi = d.lagi;
      renderSemua(null);
      body.scrollTop = body.scrollHeight - tinggi + atas;
    }).catch(function () {}).then(function () { st.lamaMuat = false; });
  }

  /* ---------- Kirim ---------- */
  function kirim(m) {
    m.gagal = false;
    MH.api(API, { method: 'POST', body: { isi: m.isi, cid: m.cid }, timeout: 20000 }).then(function (d) {
      var it = d.item;
      if (m.id === it.id) { ganti(m); return; }   // sudah diadopsi polling
      if (st.ids[it.id]) {   // sudah masuk lewat polling sebagai gelembung terpisah → buang gelembung sementara
        var i = st.msgs.indexOf(m);
        if (i > -1 && !m.id) { st.msgs.splice(i, 1); var el = list.querySelector('.cm[data-cid="' + m.cid + '"]'); if (el) el.remove(); }
        return;
      }
      m.id = it.id; m.t = it.t; st.ids[it.id] = true;
      ganti(m);
    }).catch(function (e) {
      m.gagal = true;
      ganti(m);
      MH.toast(e.message || 'Pesan gagal terkirim.');
    });
  }
  function besarkan() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 132) + 'px';
  }
  function kirimIsi(isi) {
    var d = new Date();
    var m = {
      id: null, cid: 'c' + Date.now() + Math.random().toString(36).slice(2, 6), uid: st.me, nama: '', isi: isi, hapus: false,
      t: hariIni() + 'T' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2)
    };
    tambah(m, true);
    keBawah(true);
    kirim(m);
  }
  var tray = box.querySelector('#chat-tray'), stkBtn = box.querySelector('#chat-stk');
  function baki(buka) {
    tray.hidden = !buka;
    stkBtn.setAttribute('aria-expanded', buka ? 'true' : 'false');
    stkBtn.classList.toggle('is-on', buka);
  }
  stkBtn.addEventListener('click', function () { baki(tray.hidden); });
  tray.addEventListener('click', function (e) {
    var b = e.target.closest('[data-stiker]');
    if (!b || !st.siap) return;
    baki(false);
    kirimIsi(STIKER[b.dataset.stiker]);
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var isi = input.value.replace(/\s+$/, '').replace(/^\s*\n/, '');
    if (!isi.trim() || !st.siap) return;
    baki(false);
    var d = new Date();
    var m = {
      id: null, cid: 'c' + Date.now() + Math.random().toString(36).slice(2, 6), uid: st.me, nama: '', isi: isi, hapus: false,
      t: hariIni() + 'T' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2)
    };
    tambah(m, true);
    keBawah(true);
    input.value = '';
    besarkan();
    st.ketikAt = 0;
    kirim(m);
    if (window.matchMedia('(pointer: fine)').matches) input.focus();
  });
  input.addEventListener('keydown', function (e) {
    // Laptop: Enter = kirim, Shift+Enter = baris baru. HP: Enter = baris baru (seperti WhatsApp)
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && window.matchMedia('(pointer: fine)').matches) {
      e.preventDefault();
      form.requestSubmit();
    }
    if (e.key === 'Escape') tutup();
  });
  input.addEventListener('input', function () {
    besarkan();
    var now = Date.now();
    if (input.value.trim() && now - st.ketikAt > 3000) {
      st.ketikAt = now;
      MH.api(API + '?aksi=ketik', { method: 'POST', body: {}, timeout: 8000 }).catch(function () {});
    }
  });

  /* ---------- Klik ---------- */
  fab.addEventListener('click', function () { if (st.buka) tutup(); else buka(); });
  box.addEventListener('click', function (e) {
    if (e.target.closest('[data-chat-x]')) return tutup();
    if (e.target.closest('[data-chat-ulang]')) return muatAwal();
    var cm = e.target.closest('.cm');
    var retry = e.target.closest('.cm__retry');
    if (retry && cm) {
      var mr = st.msgs.find(function (x) { return x.cid === cm.dataset.cid; });
      if (mr) { mr.gagal = false; ganti(mr); kirim(mr); }
      return;
    }
    var del = e.target.closest('.cm__del');
    if (del && cm) {
      if (!del.classList.contains('is-armed')) { del.classList.add('is-armed'); del.textContent = 'Yakin hapus? Ketuk lagi'; return; }
      var id = Number(cm.dataset.id);
      del.disabled = true;
      MH.api(API + '?aksi=hapus', { method: 'POST', body: { id: id }, timeout: 15000 }).then(function () {
        var m = st.msgs.find(function (x) { return x.id === id; });
        if (m) { m.hapus = true; m.isi = ''; ganti(m); }
      }).catch(function (er) { MH.toast(er.message); del.disabled = false; });
      return;
    }
    if (e.target.closest('a')) return;
    if (!e.target.closest('#chat-tray, #chat-stk')) baki(false);
    var stk = e.target.closest('.cm .stk');
    if (stk) { stk.classList.remove('is-play'); void stk.offsetWidth; stk.classList.add('is-play'); }
    // Ketuk gelembung sendiri → munculkan tombol Hapus
    list.querySelectorAll('.cm.is-sel').forEach(function (x) { if (x !== cm) { x.classList.remove('is-sel'); var b = x.querySelector('.cm__del'); if (b) { b.classList.remove('is-armed'); b.textContent = 'Hapus pesan'; } } });
    if (cm && cm.classList.contains('cm--out') && e.target.closest('.cm__bub')) cm.classList.toggle('is-sel');
  });
  down.addEventListener('click', function () { keBawah(true); });
  body.addEventListener('scroll', function () {
    setDown();
    if (body.scrollTop < 80) muatLama();
  }, { passive: true });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && st.buka && !document.querySelector('dialog[open]')) tutup(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) jadwal(0); });
  HP.addEventListener('change', function () { document.documentElement.classList.toggle('chat-penuh', st.buka && HP.matches); });

  jadwal(600);
})();
