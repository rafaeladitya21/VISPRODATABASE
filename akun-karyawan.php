<?php
/** Akun Karyawan — admin: tambah / ubah akun, tipe (in-house / freelance), jabatan, gaji pokok, aktif/nonaktif. */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
require __DIR__ . '/includes/layout.php';
require __DIR__ . '/includes/daftar.php';

layout_start('Akun Karyawan', 'akun-karyawan');
?>
<header class="page-head fbu">
  <div>
    <h1 class="page-head__title">Akun Karyawan</h1>
    <p class="page-head__sub">Karyawan hanya membuka data miliknya sendiri · Guru pendamping hanya memantau siswa bimbingannya</p>
  </div>
  <div class="page-head__actions">
    <button class="btn btn--secondary" type="button" id="dl-open">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>
      Form Pendaftaran
    </button>
    <button class="btn btn--primary" type="button" id="st-add">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
      Tambah Karyawan
    </button>
  </div>
</header>

<div class="ak-bar fbu">
<div class="seg seg--count" role="tablist" aria-label="Filter tipe karyawan" id="st-tabs" data-tabs-content="#st-body">
  <button type="button" class="seg__btn is-active" role="tab" aria-selected="true" data-tipe="semua">Semua <small class="num" data-count="semua">0</small></button>
  <button type="button" class="seg__btn" role="tab" aria-selected="false" data-tipe="inhouse">In-house <small class="num" data-count="inhouse">0</small></button>
  <button type="button" class="seg__btn" role="tab" aria-selected="false" data-tipe="freelance">Freelance <small class="num" data-count="freelance">0</small></button>
  <button type="button" class="seg__btn" role="tab" aria-selected="false" data-tipe="intern">Intern <small class="num" data-count="intern">0</small></button>
  <button type="button" class="seg__btn" role="tab" aria-selected="false" data-tipe="guru">Guru Pendamping <small class="num" data-count="guru">0</small></button>
  <button type="button" class="seg__btn" role="tab" aria-selected="false" data-tipe="baru" title="Akun yang mendaftar lewat form pendaftaran">Baru Terdaftar <small class="num" data-count="baru">0</small></button>
</div>
<div class="ak-bar__right">
<label class="ak-search">
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
  <span class="sr-only">Cari nama atau email</span>
  <input class="input" type="search" id="st-q" placeholder="Cari nama, email…" autocomplete="off">
</label>
<button class="btn btn--secondary ak-kpi-btn" type="button" id="kf-rank-open">
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>
  KPI Freelance
</button>
</div>
</div>

<div id="st-error" hidden></div>
<div class="ak-notice" id="st-baru" role="status" hidden></div>

<script type="application/json" id="bank-logo"><?= json_encode(bank_logo_map(), JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?></script>
<section class="ak-grid fbu" id="st-body" aria-label="Daftar akun"><p class="ak-empty">Memuat…</p></section>
<p class="footnote fbu">Jadwal karyawan diambil dari crew di form Transaksi (bagian 5): nama crew yang sama dengan nama akun otomatis ditautkan.</p>

<dialog class="modal mform" id="st-modal" aria-labelledby="st-modal-title" aria-describedby="st-modal-sub">
  <form class="mform__form" id="st-form" novalidate autocomplete="off" data-form-type="other">
    <header class="mform__head">
      <div class="mform__heading">
        <h2 class="mform__title" id="st-modal-title">Tambah Karyawan</h2>
        <p class="mform__sub" id="st-modal-sub">Isi data karyawan baru. Akun bisa langsung dipakai untuk login.</p>
      </div>
      <button class="mform__close" type="button" data-close aria-label="Tutup">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </header>

    <div class="mform__body">
      <input type="hidden" name="id">
      <fieldset class="mtipe">
        <legend class="field__label">Tipe karyawan</legend>
        <label class="mtipe__opt">
          <input type="radio" name="tipe" value="inhouse" checked>
          <span class="mtipe__txt">
            <strong>In-house</strong>
            <small title="Karyawan tetap · gaji pokok + fee per job">Karyawan tetap · gaji pokok + fee per job</small>
          </span>
        </label>
        <label class="mtipe__opt">
          <input type="radio" name="tipe" value="freelance">
          <span class="mtipe__txt">
            <strong>Freelance</strong>
            <small title="Dibayar per job, tanpa gaji pokok">Dibayar per job, tanpa gaji pokok</small>
          </span>
        </label>
        <label class="mtipe__opt">
          <input type="radio" name="tipe" value="intern">
          <span class="mtipe__txt">
            <strong>Intern</strong>
            <small title="Anak magang · absen &amp; jurnal harian">Anak magang · absen &amp; jurnal harian</small>
          </span>
        </label>
        <label class="mtipe__opt">
          <input type="radio" name="tipe" value="guru">
          <span class="mtipe__txt">
            <strong>Guru Pendamping</strong>
            <small title="Guru sekolah · memantau siswa bimbingan">Guru sekolah · memantau siswa bimbingan</small>
          </span>
        </label>
      </fieldset>

      <div class="field">
        <label class="field__label" for="st-name">Nama lengkap</label>
        <input class="input" id="st-name" name="name" maxlength="150" required autofocus placeholder="mis. Andhika Rendy Ferdiansyah" aria-describedby="st-name-hint st-name-err">
        <p class="field__hint" id="st-name-hint">Samakan dengan nama crew di transaksi supaya jadwal tertaut otomatis.</p>
        <p class="mform__err" id="st-name-err" hidden></p>
      </div>
      <div class="field">
        <label class="field__label" for="st-email">Email (untuk login)</label>
        <input class="input" id="st-email" name="email" type="email" maxlength="190" required autocomplete="off" placeholder="nama@gmail.com" aria-describedby="st-email-err">
        <p class="mform__err" id="st-email-err" hidden></p>
      </div>
      <div class="field">
        <label class="field__label" for="st-wa">No. WhatsApp</label>
        <input class="input" id="st-wa" name="whatsapp" type="tel" maxlength="20" placeholder="0812xxxxxxx">
        <p class="field__hint">Untuk pesan otomatis, mis. info jadwal job ke crew dari halaman Transaksi.</p>
      </div>
      <div class="mform__grid2">
        <div class="field">
          <label class="field__label" for="st-darurat">Nomor darurat</label>
          <input class="input" id="st-darurat" name="darurat_wa" type="tel" maxlength="20" placeholder="0812xxxxxxx">
        </div>
        <div class="field">
          <label class="field__label" for="st-darurat-nama">Nama &amp; hubungan</label>
          <input class="input" id="st-darurat-nama" name="darurat_nama" maxlength="100" placeholder="mis. Ibu – Siti">
        </div>
      </div>
      <div class="field">
        <label class="field__label" for="st-alamat">Alamat rumah</label>
        <textarea class="input" id="st-alamat" name="alamat" rows="2" maxlength="300" placeholder="Jalan, RT/RW, kelurahan, kecamatan, kota"></textarea>
      </div>
      <div class="mform__grid2" id="st-job-row">
        <div class="field">
          <label class="field__label" for="st-role">Role</label>
          <select class="input" id="st-role" name="role_kerja" data-bawaan="<?= e(json_encode(DAFTAR_ROLE, JSON_UNESCAPED_UNICODE)) ?>">
            <option value="">— Pilih role —</option>
          </select>
          <p class="field__hint st-role-tarif" id="st-role-tarif" aria-live="polite" hidden></p>
        </div>
        <div class="field" id="st-jabatan-field">
          <label class="field__label" for="st-jabatan">Jabatan</label>
          <input class="input" id="st-jabatan" name="jabatan" list="st-jabatan-list" maxlength="100" placeholder="mis. Crew">
          <datalist id="st-jabatan-list"><?php foreach (DAFTAR_JABATAN as $r) echo '<option value="' . e($r) . '">'; ?></datalist>
        </div>
      </div>
      <div class="mform__grid2 is-single" id="st-gp-row">
        <div class="field" id="st-gp-field">
          <label class="field__label" for="st-gp">Gaji pokok</label>
          <div class="mform__affix">
            <span class="mform__prefix" aria-hidden="true">Rp</span>
            <input class="input" id="st-gp" name="gaji_pokok" placeholder="1.000.000" aria-describedby="st-gp-err">
          </div>
          <p class="mform__err" id="st-gp-err" hidden></p>
        </div>
      </div>

      <fieldset class="adm-intern" id="st-rek">
        <legend class="field__label">Rekening gaji</legend>
        <div class="mform__grid2">
          <div class="field">
            <label class="field__label" for="st-bank">Bank / e-wallet</label>
            <div class="mform__affix">
              <input class="input" id="st-bank" name="bank" list="st-bank-list" maxlength="60" placeholder="mis. BCA" style="padding-right:72px">
              <img class="bk-prev" id="st-bank-logo" alt="" hidden>
            </div>
            <datalist id="st-bank-list"><?php foreach (DAFTAR_BANK as $r) echo '<option value="' . e($r) . '">'; ?></datalist>
          </div>
          <div class="field">
            <label class="field__label" for="st-norek">Nomor rekening</label>
            <input class="input" id="st-norek" name="no_rekening" inputmode="numeric" maxlength="34" placeholder="1234567890">
          </div>
        </div>
        <div class="field">
          <label class="field__label" for="st-atas">Atas nama</label>
          <input class="input" id="st-atas" name="atas_nama" maxlength="150" placeholder="Nama pemilik rekening">
        </div>
      </fieldset>

      <fieldset class="adm-intern" id="st-intern" hidden>
        <legend class="field__label">Data magang</legend>
        <div class="mform__grid2">
          <div class="field">
            <label class="field__label" for="st-isekolah">Asal sekolah</label>
            <input class="input" id="st-isekolah" name="sekolah_intern" maxlength="150" placeholder="mis. SMKN 2 Singosari">
          </div>
          <div class="field">
            <label class="field__label" for="st-kelas">Kelas / Jurusan</label>
            <input class="input" id="st-kelas" name="kelas" maxlength="100" placeholder="mis. XII Multimedia">
          </div>
        </div>
        <div class="field">
          <label class="field__label" for="st-guru-id">Guru pendamping</label>
          <select class="input" id="st-guru-id" name="guru_id"></select>
          <p class="field__hint">Wajib. Bila dikosongkan dan asal sekolah sama dengan tepat satu akun guru, guru itu dipilih otomatis.</p>
        </div>
        <div class="mform__grid2">
          <div class="field">
            <label class="field__label" for="st-mulai">Mulai magang</label>
            <input class="input" id="st-mulai" name="magang_mulai" type="date">
          </div>
          <div class="field">
            <label class="field__label" for="st-selesai">Selesai magang</label>
            <input class="input" id="st-selesai" name="magang_selesai" type="date">
          </div>
          <div class="field">
            <label class="field__label" for="st-jm">Jam masuk</label>
            <input class="input" id="st-jm" name="jam_masuk" type="time" value="08:00">
          </div>
          <div class="field">
            <label class="field__label" for="st-jp">Jam pulang</label>
            <input class="input" id="st-jp" name="jam_pulang" type="time" value="16:00">
          </div>
          <div class="field">
            <label class="field__label" for="st-divisi">Divisi</label>
            <input class="input" id="st-divisi" name="divisi" maxlength="100" placeholder="mis. Marketing">
          </div>
          <div class="field">
            <label class="field__label" for="st-mentor">Mentor</label>
            <select class="input" id="st-mentor" name="mentor_id"></select>
          </div>
        </div>
      </fieldset>

      <fieldset class="adm-intern" id="st-guru" hidden>
        <legend class="field__label">Data guru pendamping</legend>
        <div class="field">
          <label class="field__label" for="st-sekolah">Asal sekolah</label>
          <input class="input" id="st-sekolah" name="sekolah" maxlength="150" placeholder="mis. SMK Negeri 4 Malang">
        </div>
        <div class="field">
          <label class="field__label" for="st-kota">Kota sekolah</label>
          <input class="input" id="st-kota" name="kota_sekolah" maxlength="100" placeholder="mis. Malang, Jawa Timur">
        </div>
        <div class="field">
          <label class="field__label" for="st-panggilan">Panggilan</label>
          <select class="input" id="st-panggilan" name="panggilan">
            <option value="Pak">Pak</option><option value="Bu">Bu</option><option value="">— Tanpa panggilan —</option>
          </select>
          <p class="field__hint">Dipakai di sapaan, mis. "Selamat Pagi, Pak Fauzi".</p>
        </div>
        <div class="field">
          <span class="field__label">Logo sekolah</span>
          <div class="logo-up">
            <span class="logo-up__preview" id="st-logo-preview" aria-hidden="true"></span>
            <div class="logo-up__body">
              <div class="logo-up__actions">
                <label class="btn btn--secondary" for="st-logo">Pilih gambar</label>
                <input class="sr-only" id="st-logo" type="file" accept="image/png,image/jpeg,image/webp">
                <button type="button" class="btn btn--secondary" id="st-logo-del" hidden>Hapus logo</button>
              </div>
              <p class="field__hint" id="st-logo-hint">PNG, JPG, atau WebP, maks. 1 MB. Tampil di banner halaman guru.</p>
            </div>
          </div>
        </div>
        <div class="field g-bimb">
          <div class="g-bimb__head">
            <span class="field__label">Siswa bimbingan</span>
            <button type="button" class="btn btn--secondary" id="st-tautkan">+ Tautkan siswa</button>
          </div>
          <ul class="g-bimb__list" id="st-bimb-list"></ul>
          <div class="g-bimb__pick" id="st-bimb-pick" hidden></div>
          <p class="field__hint">Guru hanya melihat absen &amp; jurnal siswa yang ditautkan ke akunnya, dan bisa memberi catatan jurnal.</p>
        </div>
      </fieldset>

      <div class="field tk" id="st-khusus" hidden>
        <p class="field__label">Tarif orang ini</p>
        <p class="field__hint">Centang "Dipakai" hanya untuk tarif role orang ini (mis. videografer → VIDEOGRAPHER). Tarif yang tidak dicentang tidak terlihat olehnya di slip gaji. Harga khusus boleh kosong (= pakai tarif umum).</p>
        <div class="tk__list" id="st-khusus-list"></div>
      </div>

      <div class="field">
        <div class="mform__labelrow">
          <label class="field__label" for="st-pass" id="st-pass-label">Kata sandi awal</label>
          <button type="button" class="mform__link" id="st-pass-gen">Buat otomatis</button>
        </div>
        <div class="mform__affix mform__affix--end">
          <input class="input" id="st-pass" name="password" type="password" minlength="8" autocomplete="new-password" data-lpignore="true" aria-describedby="st-pass-hint st-pass-err">
          <button type="button" class="mform__eye" id="st-pass-eye" aria-label="Tampilkan kata sandi" aria-pressed="false">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" data-eye="show"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" data-eye="hide" hidden><path d="M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6C3.9 8.3 2 12 2 12s3.5 7 10 7c1.8 0 3.4-.5 4.7-1.3M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>
          </button>
        </div>
        <p class="field__hint" id="st-pass-hint">Minimal 8 karakter. Berikan ke karyawan secara langsung.</p>
        <p class="mform__err" id="st-pass-err" hidden></p>
      </div>
      <div class="field sandi" id="st-sandi" hidden>
        <div class="mform__labelrow">
          <p class="field__label">Kata sandi tersimpan</p>
          <button type="button" class="mform__link" id="st-sandi-btn" aria-expanded="false" aria-controls="st-sandi-box">Lihat</button>
        </div>
        <div id="st-sandi-box" hidden></div>
      </div>
      <label class="check" for="st-aktif">
        <input type="checkbox" id="st-aktif" name="aktif" checked>
        <span>Akun aktif (bisa login)</span>
      </label>
      <div id="st-form-error" hidden></div>
    </div>

    <footer class="mform__foot">
      <button class="btn btn--danger-ghost st-del" type="button" id="st-del" hidden>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>
        Hapus Akun
      </button>
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="st-save">Simpan Karyawan</button>
    </footer>
  </form>
</dialog>

<dialog class="modal mform" id="dl-modal" aria-labelledby="dl-title">
  <div class="mform__form">
    <header class="mform__head">
      <div class="mform__heading">
        <h2 class="mform__title" id="dl-title">Form Pendaftaran Karyawan</h2>
        <p class="mform__sub">Bagikan link ini ke karyawan. Karyawan baru masuk sebagai <strong>Pendaftar baru</strong> (belum bisa login sampai Anda aktifkan). Karyawan yang sudah punya akun (Gmail atau nama sama) cukup diperbarui datanya: WA, nomor darurat, alamat, role, rekening. Job, slip, kata sandi, dan status akunnya tetap.</p>
      </div>
      <button class="mform__close" type="button" data-close aria-label="Tutup">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </header>
    <div class="mform__body">
      <p class="dl-status" id="dl-status">Memuat…</p>
      <div class="field" id="dl-link-box" hidden>
        <label class="field__label" for="dl-link">Link pendaftaran</label>
        <div class="dl-link">
          <input class="input" id="dl-link" readonly>
          <button type="button" class="btn btn--primary" id="dl-copy">Salin</button>
        </div>
        <p class="field__hint">Isi form: nama lengkap, No. telepon/WhatsApp, nomor darurat, Gmail, alamat rumah, role, In-house/Freelance, rekening, dan kata sandi.</p>
      </div>
      <div class="dl-actions">
        <button type="button" class="btn btn--primary" id="dl-buka">Buka form</button>
        <a class="btn btn--secondary" id="dl-preview" href="#" target="_blank" rel="noopener" hidden>Lihat form</a>
        <button type="button" class="btn btn--secondary" id="dl-ganti" hidden>Ganti link</button>
        <button type="button" class="btn btn--secondary" id="dl-tutup" hidden>Tutup form</button>
      </div>
      <p class="field__hint">Ganti link = link lama tidak bisa dipakai lagi. Tutup form setelah semua karyawan selesai mengisi.</p>
      <div id="dl-error" hidden></div>
    </div>
  </div>
</dialog>
<!-- KPI crew freelance (assets/js/kpi-freelance.js · api/kpifreelance.php) -->
<dialog class="modal mform kf-modal" id="kf-rank" aria-labelledby="kf-rank-title">
  <div class="mform__form">
    <header class="mform__head">
      <div class="mform__heading">
        <h2 class="mform__title" id="kf-rank-title">KPI Freelance</h2>
        <p class="mform__sub">Peringkat semua crew freelance. Klik nama untuk melihat rincian &amp; memberi nilai per job.</p>
      </div>
      <button class="mform__close" type="button" data-close aria-label="Tutup">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </header>
    <div class="mform__body">
      <div class="seg kf-hari" role="group" aria-label="Periode" id="kf-rank-hari"></div>
      <div id="kf-rank-body" aria-live="polite"><p class="field__hint">Memuat…</p></div>
    </div>
    <footer class="mform__foot">
      <button class="btn btn--secondary" type="button" data-close>Tutup</button>
    </footer>
  </div>
</dialog>
<dialog class="modal mform kf-modal" id="kf-modal" aria-labelledby="kf-title">
  <div class="mform__form">
    <header class="mform__head">
      <div class="mform__heading">
        <h2 class="mform__title" id="kf-title">KPI</h2>
        <p class="mform__sub">Dinilai otomatis oleh sistem: check-in di venue, ketepatan deadline &amp; revisi tugas. Bintang Admin opsional sebagai pelengkap.</p>
      </div>
      <button class="mform__close" type="button" data-close aria-label="Tutup">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </header>
    <div class="mform__body">
      <div class="seg kf-hari" role="group" aria-label="Periode" id="kf-hari"></div>
      <div id="kf-body" aria-live="polite"><p class="field__hint">Memuat…</p></div>
    </div>
    <footer class="mform__foot">
      <button class="btn btn--secondary" type="button" data-close>Tutup</button>
    </footer>
  </div>
</dialog>
<?php layout_end(['akun-karyawan.js', 'kpi-freelance.js']); ?>
