<?php /* Tab "Tugas & Deadline" di halaman Jadwal (jadwal.php?tab=tugas) — dipindah dari tugas.php; JS: assets/js/tugas.js */ ?>

<!-- Tambah tugas — semua bagian langsung terlihat, disusun rapi (assets/js/tugas.js):
     judul "Tugas baru" · nama tugas (lebar) · 4 kolom sama rata (Untuk siapa · Deadline · Event · Catatan)
     · baris bawah: deadline cepat + tugas standar event | tombol Tambah. Ubah tugas lama tetap lewat pop-up. -->
<form class="tg-qa card fbu" id="tg-qa" novalidate autocomplete="off" aria-labelledby="tg-qa-h">
  <div class="tg-qa__head">
    <h2 class="tg-qa__h" id="tg-qa-h">Tugas baru</h2>
    <span class="tg-qa__kbd">Tekan <kbd>Enter</kbd> untuk menambah</span>
  </div>

  <label class="tg-qa__field tg-qa__title">
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
    <span class="sr-only">Nama tugas</span>
    <input class="input" id="tg-qa-judul" name="judul" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" maxlength="120" placeholder="Nama tugas — mis. Edit Highlight">
  </label>

  <div class="tg-qa__grid">
    <div class="tg-qa__cell">
      <label class="tg-qa__label" for="tg-qa-pic">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>Untuk siapa
      </label>
      <select class="input" id="tg-qa-pic" name="pic_id"><option value="">— Pilih yang mengerjakan —</option></select>
    </div>
    <div class="tg-qa__cell">
      <label class="tg-qa__label" for="tg-qa-date">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>Deadline
      </label>
      <input class="input" id="tg-qa-date" name="deadline" type="date">
    </div>
    <div class="tg-qa__cell tg-qa__ev">
      <label class="tg-qa__label" for="tg-qa-tx"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>Event <span class="tg-qa__hint">opsional</span></label>
      <div class="tg-qa__evbox">
        <div class="tg-qa__picked" id="tg-qa-picked" hidden></div>
        <input class="input" id="tg-qa-tx" type="search" placeholder="Cari event yang sudah lewat…"
               role="combobox" aria-expanded="false" aria-controls="tg-qa-txlist" aria-autocomplete="list">
        <ul class="tg-tx__list tg-qa__txlist" id="tg-qa-txlist" role="listbox" hidden></ul>
      </div>
    </div>
    <div class="tg-qa__cell">
      <label class="tg-qa__label" for="tg-qa-cat">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/></svg>Catatan <span class="tg-qa__hint">opsional</span>
      </label>
      <input class="input" id="tg-qa-cat" name="catatan" maxlength="1000" placeholder="mis. Format 16:9">
    </div>
  </div>

  <!-- Layanan event: menyaring saran nama tugas & tugas standar (includes/tugas.php → TUGAS_LAYANAN) -->
  <div class="tg-qa__lay">
    <span class="tg-qa__label">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10"/></svg>Layanan <span class="tg-qa__hint">pilih sesuai paket event · boleh lebih dari satu</span>
    </span>
    <div class="tg-lay" id="tg-qa-lay" role="group" aria-label="Layanan event"></div>
  </div>

  <div class="tg-qa__foot">
    <div class="tg-qa__quickwrap">
      <span class="tg-qa__qlbl">Deadline cepat<span class="tg-qa__hint" id="tg-qa-dlhint"></span></span>
      <div class="tg-quick" id="tg-qa-quick" aria-label="Deadline cepat"></div>
    </div>
    <div class="tg-qa__actions">
      <button class="btn btn--secondary tg-qa__tpl" type="button" id="tg-qa-tpl" hidden>Buat semua tugas standar event ini</button>
      <button class="btn btn--primary tg-qa__add" type="submit" id="tg-qa-save">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Tambah tugas
      </button>
    </div>
  </div>
</form>

<div class="tg-sum fbu" id="tg-sum" role="group" aria-label="Filter waktu deadline">
  <button type="button" class="tg-sum__item is-danger" data-kat="telat"><span>Terlambat</span><strong class="num" data-n="telat">0</strong></button>
  <button type="button" class="tg-sum__item" data-kat="hari_ini"><span>Hari ini</span><strong class="num" data-n="hari_ini">0</strong></button>
  <button type="button" class="tg-sum__item" data-kat="besok"><span>Besok</span><strong class="num" data-n="besok">0</strong></button>
  <button type="button" class="tg-sum__item" data-kat="minggu"><span>7 hari ke depan</span><strong class="num" data-n="minggu">0</strong></button>
  <button type="button" class="tg-sum__item" data-kat="nanti"><span>Nanti</span><strong class="num" data-n="nanti">0</strong></button>
  <button type="button" class="tg-sum__item" data-kat="selesai"><span>Selesai (14 hari)</span><strong class="num" data-n="selesai">0</strong></button>
</div>

<div class="tg-bar fbu">
  <label class="ak-search">
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
    <span class="sr-only">Cari tugas</span>
    <input class="input" type="search" id="tg-q" placeholder="Cari tugas, event, invoice…" autocomplete="off">
  </label>
  <select class="input tg-select" id="tg-pic" aria-label="Filter yang mengerjakan"><option value="">Semua karyawan</option></select>
  <select class="input tg-select" id="tg-status" aria-label="Tampilkan">
    <option value="aktif">Aktif + selesai 14 hari</option>
    <option value="semua">Semua tugas</option>
    <option value="selesai">Hanya selesai</option>
  </select>
  <button type="button" class="btn btn--secondary" id="tg-clear" hidden>Hapus filter</button>
</div>

<div id="tg-error" hidden></div>
<section class="tg-list fbu" id="tg-list" aria-live="polite"><p class="ak-empty">Memuat…</p></section>

<dialog class="modal mform" id="tg-modal" aria-labelledby="tg-modal-title">
  <form class="mform__form" id="tg-form" novalidate autocomplete="off">
    <header class="mform__head">
      <div class="mform__heading">
        <h2 class="mform__title" id="tg-modal-title">Tambah Tugas</h2>
        <p class="mform__sub" id="tg-modal-sub">Pilih event, siapa yang mengerjakan, dan deadline.</p>
      </div>
      <button class="mform__close" type="button" data-close aria-label="Tutup">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </header>
    <div class="mform__body">
      <input type="hidden" name="id">
      <input type="hidden" name="transaction_id">
      <div class="field tg-tx">
        <label class="field__label" for="tg-tx-q">Event / transaksi</label>
        <div class="tg-tx__picked" id="tg-tx-picked" hidden></div>
        <input class="input" id="tg-tx-q" type="search" placeholder="Cari invoice, nama event, atau klien…" autocomplete="off"
               role="combobox" aria-expanded="false" aria-controls="tg-tx-list" aria-autocomplete="list">
        <ul class="tg-tx__list" id="tg-tx-list" role="listbox" hidden></ul>
        <p class="field__hint">Boleh kosong untuk tugas yang tidak terkait event.</p>
      </div>
      <div class="tg-tpl" id="tg-tpl" hidden>
        <p class="field__hint" id="tg-tpl-text"></p>
        <button type="button" class="btn btn--secondary" id="tg-tpl-btn">Buat tugas standar</button>
      </div>
      <div class="field">
        <label class="field__label" for="tg-judul">Nama tugas</label>
        <input class="input" id="tg-judul" name="judul" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" maxlength="120" required placeholder="mis. Edit Highlight">
        <datalist id="tg-judul-list"></datalist>
      </div>
      <div class="mform__grid2">
        <div class="field">
          <label class="field__label" for="tg-pic-in">Dikerjakan oleh</label>
          <select class="input" id="tg-pic-in" name="pic_id"></select>
        </div>
        <div class="field">
          <label class="field__label" for="tg-deadline">Deadline</label>
          <input class="input" id="tg-deadline" name="deadline" type="date" required>
          <div class="tg-quick" id="tg-quick" aria-label="Deadline cepat"></div>
        </div>
      </div>
      <div class="field">
        <label class="field__label" for="tg-st">Status</label>
        <select class="input" id="tg-st" name="status">
          <option value="belum">Belum mulai</option><option value="proses">Dikerjakan</option>
          <option value="review">Review</option><option value="selesai">Selesai</option>
        </select>
      </div>
      <div class="field">
        <label class="field__label" for="tg-link">Link hasil <span class="dft-opsional">(opsional)</span></label>
        <input class="input" id="tg-link" name="link_hasil" type="url" maxlength="500" placeholder="https://drive.google.com/…">
      </div>
      <div class="field">
        <label class="field__label" for="tg-cat">Catatan <span class="dft-opsional">(opsional)</span></label>
        <textarea class="input" id="tg-cat" name="catatan" rows="2" maxlength="1000" placeholder="mis. durasi 3 menit, musik sesuai brief klien"></textarea>
      </div>
      <div id="tg-form-error" hidden></div>
    </div>
    <footer class="mform__foot">
      <button class="btn btn--secondary tg-del" type="button" id="tg-del" hidden>Hapus</button>
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="tg-save">Simpan Tugas</button>
    </footer>
  </form>
</dialog>
<dialog class="modal mform" id="tg-sb" aria-labelledby="tg-sb-title">
  <form class="mform__form" id="tg-sb-form" novalidate autocomplete="off">
    <header class="mform__head">
      <div class="mform__heading">
        <h2 class="mform__title" id="tg-sb-title">Kumpulkan Hasil</h2>
        <p class="mform__sub" id="tg-sb-sub"></p>
      </div>
      <button class="mform__close" type="button" data-close aria-label="Tutup">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </header>
    <div class="mform__body">
      <div class="field">
        <label class="field__label" for="tg-sb-link">Link hasil</label>
        <input class="input" id="tg-sb-link" name="link" type="url" maxlength="500" required placeholder="https://drive.google.com/…">
        <p class="field__hint">Tempel link Google Drive / folder hasil (pastikan aksesnya bisa dibuka). Setelah dikumpulkan, status otomatis jadi <strong>Review</strong>.</p>
      </div>
      <div id="tg-sb-error" hidden></div>
    </div>
    <footer class="mform__foot">
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="tg-sb-save">Kumpulkan</button>
    </footer>
  </form>
</dialog>
<dialog class="modal mform" id="tg-rm"aria-labelledby="tg-rm-title">
  <div class="mform__form">
    <header class="mform__head">
      <div class="mform__heading">
        <h2 class="mform__title" id="tg-rm-title">Pengingat WhatsApp</h2>
        <p class="mform__sub">Otomatis tiap pagi 07.00 WIB. Tiap tugas hanya diingatkan sekali per hari per jenis (H-1, hari H, terlambat s/d 7 hari).</p>
      </div>
      <button class="mform__close" type="button" data-close aria-label="Tutup">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </header>
    <div class="mform__body" id="tg-rm-body"><p class="field__hint">Memuat…</p></div>
    <footer class="mform__foot">
      <button class="btn btn--secondary" type="button" data-close>Tutup</button>
      <button class="btn btn--primary" type="button" id="tg-rm-send" disabled>Kirim sekarang</button>
    </footer>
  </div>
</dialog>
