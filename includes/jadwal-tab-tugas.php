<?php /* Tab "Tugas & Deadline" di halaman Jadwal (jadwal.php?tab=tugas) — mengawal post-pro freelance. JS: assets/js/tugas.js
   Alur: tombol "Jadwalkan post-pro" → pop-up 3 langkah (event → yang mengerjakan → centang tugas + deadline H+n).
   Daftar: 4 tab — Berjalan (dikelompokkan per event, yang terlambat paling atas) · Perlu dicek (Kirim ke klien / Setujui / Revisi) ·
   Di klien (menunggu jawaban klien di hasil.php) · Selesai. */ ?>

<div class="pp-top fbu">
  <button type="button" class="pp-new" id="pp-new">
    <span class="pp-new__ic"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></span>
    <span class="pp-new__txt"><strong>Jadwalkan post-pro</strong><small>Pilih event → freelance → tugas &amp; deadline</small></span>
  </button>
  <div class="pp-stats" id="pp-stats" aria-live="polite">
    <button type="button" class="pp-stat is-late" data-go="jalan"><strong class="num" data-n="telat">0</strong><span>Terlambat</span></button>
    <button type="button" class="pp-stat is-today" data-go="jalan"><strong class="num" data-n="dekat">0</strong><span>Deadline hari ini / besok</span></button>
    <button type="button" class="pp-stat is-cek" data-go="cek"><strong class="num" data-n="cek">0</strong><span>Menunggu dicek</span></button>
  </div>
</div>

<section class="card pp-card fbu">
  <div class="pp-bar">
    <div class="seg pp-tabs" id="pp-tabs" role="tablist" aria-label="Tampilkan">
      <button type="button" class="seg__btn" data-v="jalan" role="tab">Berjalan <small class="num" data-c="jalan">0</small></button>
      <button type="button" class="seg__btn" data-v="cek" role="tab">Perlu dicek <small class="num" data-c="cek">0</small></button>
      <button type="button" class="seg__btn" data-v="klien" role="tab">Di klien <small class="num" data-c="klien">0</small></button>
      <button type="button" class="seg__btn" data-v="selesai" role="tab">Selesai <small class="num" data-c="selesai">0</small></button>
    </div>
    <div class="pp-filter">
      <select class="input" id="pp-pic" aria-label="Filter yang mengerjakan"><option value="">Semua crew</option></select>
      <label class="pp-search">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <span class="sr-only">Cari</span>
        <input class="input" type="search" id="pp-q" placeholder="Cari tugas / event…" autocomplete="off">
      </label>
    </div>
  </div>
  <div id="tg-error" hidden></div>
  <div class="pp-list" id="pp-list" aria-live="polite"><p class="ak-empty">Memuat…</p></div>
</section>

<!-- Jadwalkan post-pro: 3 langkah dalam satu pop-up -->
<dialog class="modal mform pp-wiz" id="pp-wiz" aria-labelledby="pp-wiz-title">
  <form class="mform__form" id="pp-wiz-form" novalidate autocomplete="off">
    <header class="mform__head">
      <div class="mform__heading">
        <h2 class="mform__title" id="pp-wiz-title">Jadwalkan post-pro</h2>
        <p class="mform__sub">Crew langsung dapat notifikasi &amp; diingatkan tiap hari sampai hasilnya dikumpulkan.</p>
      </div>
      <button class="mform__close" type="button" data-close aria-label="Tutup">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </header>
    <div class="mform__body pp-steps">
      <section class="pp-step" id="pp-s1">
        <h3 class="pp-step__h"><span class="pp-step__n">1</span>Event</h3>
        <div class="pp-picked" id="pp-ev-picked" hidden></div>
        <div id="pp-ev-pick">
          <input class="input" type="search" id="pp-ev-q" placeholder="Cari nama event, klien, atau invoice…" autocomplete="off">
          <ul class="pp-evlist" id="pp-ev-list" role="listbox" aria-label="Event"><li class="pp-evlist__none">Memuat…</li></ul>
        </div>
      </section>

      <section class="pp-step" id="pp-s2">
        <h3 class="pp-step__h"><span class="pp-step__n">2</span>Siapa yang mengerjakan?</h3>
        <div class="pp-picked" id="pp-crew-picked" hidden></div>
        <div class="pp-crewpick" id="pp-crew-pick">
          <label class="pp-search pp-search--lg">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
            <span class="sr-only">Cari crew</span>
            <input class="input" type="search" id="pp-crew-q" placeholder="Ketik nama crew…" autocomplete="off"
                   role="combobox" aria-expanded="false" aria-controls="pp-crew" aria-autocomplete="list">
          </label>
          <ul class="pp-evlist pp-crewlist" id="pp-crew" role="listbox" aria-label="Crew" hidden></ul>
        </div>
      </section>

      <section class="pp-step" id="pp-s3">
        <h3 class="pp-step__h"><span class="pp-step__n">3</span>Tugas apa saja? <small id="pp-base"></small></h3>
        <div class="pp-pick" role="group" aria-label="Pilih tugas">
          <div class="pp-pick__chips" id="pp-chips"></div>
          <label class="pp-addchip">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
            <input id="pp-add-judul" maxlength="120" placeholder="Tugas lain" aria-label="Tugas lain — ketik lalu Enter" enterkeyhint="done">
          </label>
        </div>
        <ul class="pp-sel" id="pp-rows" hidden></ul>
        <label class="pp-note">
          <span>Catatan untuk crew <em>(opsional)</em></span>
          <input class="input" id="pp-cat" maxlength="1000" placeholder="mis. Format 16:9, musik sesuai brief klien">
        </label>
      </section>
      <div id="pp-wiz-error" hidden></div>
    </div>
    <footer class="mform__foot pp-wiz__foot">
      <p class="pp-wiz__sum" id="pp-wiz-sum"></p>
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="pp-wiz-save">Jadwalkan</button>
    </footer>
  </form>
</dialog>

<!-- Ubah satu tugas -->
<dialog class="modal mform" id="tg-modal" aria-labelledby="tg-modal-title">
  <form class="mform__form" id="tg-form" novalidate autocomplete="off">
    <header class="mform__head">
      <div class="mform__heading">
        <h2 class="mform__title" id="tg-modal-title">Ubah tugas</h2>
        <p class="mform__sub" id="tg-modal-sub"></p>
      </div>
      <button class="mform__close" type="button" data-close aria-label="Tutup">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </header>
    <div class="mform__body">
      <div class="field">
        <label class="field__label" for="tg-judul">Nama tugas</label>
        <input class="input" id="tg-judul" name="judul" maxlength="120" required>
      </div>
      <div class="mform__grid2">
        <div class="field">
          <label class="field__label" for="tg-pic-in">Dikerjakan oleh</label>
          <select class="input" id="tg-pic-in" name="pic_id"></select>
        </div>
        <div class="field">
          <label class="field__label" for="tg-deadline">Deadline</label>
          <input class="input" id="tg-deadline" name="deadline" type="date" required>
          <div class="pp-chips" id="tg-quick" aria-label="Deadline cepat"></div>
        </div>
      </div>
      <div class="field">
        <span class="field__label">Status</span>
        <div class="pp-stsel" id="tg-st" role="radiogroup" aria-label="Status">
          <label><input type="radio" name="status" value="belum"><span>Belum mulai</span></label>
          <label><input type="radio" name="status" value="proses"><span>Dikerjakan</span></label>
          <label><input type="radio" name="status" value="review"><span>Perlu dicek</span></label>
          <label><input type="radio" name="status" value="selesai"><span>Selesai</span></label>
        </div>
      </div>
      <div class="field">
        <label class="field__label" for="tg-link">Link hasil <span class="dft-opsional">(opsional)</span></label>
        <input class="input" id="tg-link" name="link_hasil" type="url" maxlength="500" placeholder="https://drive.google.com/…">
      </div>
      <div class="field">
        <label class="field__label" for="tg-cat">Catatan <span class="dft-opsional">(opsional)</span></label>
        <textarea class="input" id="tg-cat" name="catatan" rows="2" maxlength="1000"></textarea>
      </div>
      <div class="kl-riwayat" id="tg-riwayat" hidden></div>
      <div id="tg-form-error" hidden></div>
    </div>
    <footer class="mform__foot">
      <button class="btn btn--secondary tg-del" type="button" id="tg-del">Hapus</button>
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="tg-save">Simpan</button>
    </footer>
  </form>
</dialog>

<!-- Bagikan link klien -->
<dialog class="modal mform" id="kl-modal" aria-labelledby="kl-title">
  <div class="mform__form">
    <header class="mform__head">
      <div class="mform__heading">
        <h2 class="mform__title" id="kl-title">Link untuk klien</h2>
        <p class="mform__sub" id="kl-sub"></p>
      </div>
      <button class="mform__close" type="button" data-close aria-label="Tutup">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </header>
    <div class="mform__body">
      <div class="field">
        <label class="field__label" for="kl-url">Satu link untuk semua hasil event ini</label>
        <div class="kt-paste"><input class="input" id="kl-url" readonly><button type="button" class="btn btn--secondary" id="kl-copy">Salin</button></div>
        <p class="field__hint">Klien bisa menyetujui atau meminta revisi tanpa login. Siapa pun yang punya link ini bisa menjawab, jadi kirim hanya ke klien. Pastikan juga link hasilnya (mis. Google Drive) bisa dibuka klien.</p>
      </div>
    </div>
    <footer class="mform__foot">
      <button class="btn btn--secondary tg-del" type="button" id="kl-baru">Ganti link</button>
      <a class="btn btn--primary" id="kl-wa" target="_blank" rel="noopener">Buka WhatsApp</a>
    </footer>
  </div>
</dialog>

<!-- Minta revisi -->
<dialog class="modal mform" id="pp-rev" aria-labelledby="pp-rev-title">
  <form class="mform__form" id="pp-rev-form" novalidate autocomplete="off">
    <header class="mform__head">
      <div class="mform__heading">
        <h2 class="mform__title" id="pp-rev-title">Minta revisi</h2>
        <p class="mform__sub" id="pp-rev-sub"></p>
      </div>
      <button class="mform__close" type="button" data-close aria-label="Tutup">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </header>
    <div class="mform__body">
      <div class="field">
        <label class="field__label" for="pp-rev-cat">Apa yang perlu diperbaiki?</label>
        <textarea class="input" id="pp-rev-cat" rows="3" maxlength="1000" required placeholder="mis. Musik terlalu keras di menit 1, logo klien belum ada"></textarea>
      </div>
      <div class="field">
        <label class="field__label" for="pp-rev-date">Deadline revisi</label>
        <input class="input" id="pp-rev-date" type="date" required>
        <div class="pp-chips" id="pp-rev-quick"></div>
      </div>
      <div id="pp-rev-error" hidden></div>
    </div>
    <footer class="mform__foot">
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="pp-rev-save">Kirim revisi</button>
    </footer>
  </form>
</dialog>
