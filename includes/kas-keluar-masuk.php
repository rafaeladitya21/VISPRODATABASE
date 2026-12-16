<?php
/**
 * Bagian "Keluar Masuk" di halaman Laporan (dulu tab Keluar Masuk di Transaksi): transaksi per project dalam FOLDER.
 *   Tampilan awal  = kotak-kotak folder (satu per project + "Tanpa project"): jumlah catatan, masuk / keluar / selisih.
 *   Folder dibuka  = tabel isi folder (Tanggal · Nama · Customer · Vendor · Total · Type) + pindah folder per catatan,
 *                    Ganti nama / Hapus folder (catatan di folder yang dihapus pindah ke "Tanpa project").
 * Data buku kas: api/kas.php; folder = kas_project. Pop-up: "Transaksi Baru" (masuk / keluar + folder) dan "Folder".
 * Dipanggil dari laporan.php; JS: assets/js/transaksi-kas.js (id tx-search, tx-new, tk-*).
 */
declare(strict_types=1);
?>
<!-- Keluar Masuk: folder per project → isi folder -->
<section class="card card--flush tk-box fbu" aria-labelledby="tx-kas-title">
  <div class="lk-tbl-head tk-box__head">
    <div>
      <h2 class="card__title" id="tx-kas-title">Keluar Masuk per Project</h2>
      <p class="tk-box__sub" id="tk-box-sub">Setiap project punya folder sendiri. Klik folder untuk melihat transaksinya.</p>
    </div>
    <div class="lk-tbl-tools">
      <label class="search tk-search">
        <span class="sr-only">Cari transaksi atau folder</span>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input class="input" type="search" id="tx-search" name="q_kas_7f1" placeholder="Cari…"
               autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-form-type="other" data-noac readonly>
      </label>
      <button class="btn btn--secondary" type="button" id="tk-folder-new">
        <i class="ri-folder-add-line" aria-hidden="true"></i>
        Folder Baru
      </button>
      <button class="btn btn--primary" type="button" id="tx-new">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
        Transaksi Baru
      </button>
    </div>
  </div>

  <!-- Tampilan awal: kotak folder (transaksi-kas.js → renderFolders) -->
  <div class="tk-folders" id="tk-folders" aria-live="polite"><p class="tk-empty">Memuat…</p></div>

  <!-- Folder dibuka (transaksi-kas.js → renderIsi) -->
  <div class="tk-isi" id="tk-isi" hidden>
    <div class="tk-isi__top">
      <button type="button" class="tk-back" id="tk-back"><i class="ri-arrow-left-line" aria-hidden="true"></i>Semua folder</button>
      <div class="tk-isi__title">
        <i class="ri-folder-3-fill" id="tk-isi-ikon" aria-hidden="true"></i>
        <h3 id="tk-isi-nama"></h3>
      </div>
      <div class="tk-isi__acts" id="tk-isi-acts">
        <button type="button" class="btn btn--secondary" id="tk-folder-ubah"><i class="ri-pencil-line" aria-hidden="true"></i>Ganti nama</button>
        <button type="button" class="btn btn--secondary tk-danger" id="tk-folder-hapus"><i class="ri-delete-bin-line" aria-hidden="true"></i>Hapus folder</button>
      </div>
    </div>
    <!-- 3 angka utama + bar: dari uang masuk, berapa persen terpakai & berapa persen sisa -->
    <div class="tk-stats" id="tk-stats"></div>
    <!-- Biaya per kategori: % dari nilai project (uang masuk folder) + total operasional — transaksi-kas.js → katHtml -->
    <div class="tk-kat" id="tk-kat" hidden></div>

    <!-- Muncul saat ada transaksi dicentang -->
    <div class="tk-bulk" id="tk-bulk" hidden>
      <strong id="tk-bulk-n"></strong>
      <label class="tk-bulk__to"><span>Pindahkan ke</span>
        <select class="input" id="tk-bulk-to" aria-label="Folder tujuan"></select>
      </label>
      <button type="button" class="btn btn--primary" id="tk-bulk-go">Pindahkan</button>
      <label class="tk-bulk__to"><span>Kategori</span>
        <select class="input" id="tk-bulk-kat" aria-label="Kategori pengeluaran"></select>
      </label>
      <button type="button" class="btn btn--primary" id="tk-bulk-kat-go">Ubah kategori</button>
      <button type="button" class="btn btn--secondary" id="tk-bulk-batal">Batal</button>
    </div>

    <!-- Urutan tabel isi folder (disimpan di browser) — transaksi-kas.js → urutkan() -->
    <div class="tk-sort">
      <label class="tk-sort__lbl" for="tk-urut">Urutkan</label>
      <select class="input" id="tk-urut" autocomplete="off" data-lpignore="true">
        <option value="baru">Terbaru</option>
        <option value="keluar">Pengeluaran terbesar</option>
        <option value="masuk">Pemasukan terbesar</option>
        <option value="lama">Terlama</option>
      </select>
    </div>
    <div class="table-wrap">
      <table class="table tk-table">
        <thead>
          <tr>
            <th class="tk-cek"><input type="checkbox" id="tk-cek-all" aria-label="Pilih semua transaksi"></th>
            <th>Tanggal</th>
            <th>Nama transaksi</th>
            <th class="tk-katcol">Kategori</th>
            <th class="r">Jumlah</th>
            <th class="tk-aksi"><span class="sr-only">Hapus</span></th>
          </tr>
        </thead>
        <tbody id="tx-kas-body"></tbody>
      </table>
    </div>
    <p class="tk-hint" id="tk-hint"></p>
  </div>
</section>

<!-- Transaksi Baru: uang masuk / keluar → POST api/kas.php -->
<dialog class="modal tk-modal" id="tk-modal" aria-labelledby="tk-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="tk-title">Transaksi Baru</span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
  </div>
  <form class="window__body" id="tk-form" novalidate autocomplete="off" data-form-type="other">
    <div class="seg tk-jenis" role="group" aria-label="Type">
      <button class="seg__btn is-active" type="button" data-jenis="masuk" aria-pressed="true">Pemasukan</button>
      <button class="seg__btn" type="button" data-jenis="keluar" aria-pressed="false">Pengeluaran</button>
    </div>
    <div class="field">
      <label class="field__label" for="tk-ket" id="tk-ket-label">Nama event</label>
      <input class="input" id="tk-ket" name="keterangan" maxlength="255" placeholder="Mis. Pelunasan wedding Rani &amp; Dafa" data-lpignore="true">
    </div>
    <div class="field" id="tk-cust-field">
      <label class="field__label" for="tk-cust">Nama customer <span class="lk-opt">(opsional)</span></label>
      <!-- Teks bebas: tidak ditautkan ke data Customer (Vendor tidak diisi dari form ini) -->
      <input class="input" id="tk-cust" name="customer_nama" maxlength="150" placeholder="Nama customer"
             autocomplete="off" data-lpignore="true" data-form-type="other">
    </div>
    <!-- Hanya Pengeluaran: kategori untuk rincian per kategori di folder project -->
    <div class="field" id="tk-kat-field" hidden>
      <span class="field__label" id="tk-kat-label">Kategori pengeluaran</span>
      <div class="tk-katpil" id="tk-katpil" role="group" aria-labelledby="tk-kat-label"></div>
    </div>
    <div class="field">
      <label class="field__label" for="tk-proj">Folder project <span class="lk-opt">(opsional)</span></label>
      <!-- Diisi transaksi-kas.js: Tanpa project · daftar folder · + Folder baru… -->
      <select class="input" id="tk-proj" name="project"></select>
      <input class="input tk-proj-baru" id="tk-proj-baru" name="project_baru" maxlength="100" placeholder="Nama folder baru, mis. Preston Fest"
             autocomplete="off" data-lpignore="true" data-form-type="other" hidden>
    </div>
    <div class="grid2">
      <div class="field">
        <label class="field__label" for="tk-nominal">Total</label>
        <div class="lk-prefix">
          <span aria-hidden="true">Rp</span>
          <input class="input input--money" id="tk-nominal" name="nominal" placeholder="0" maxlength="19" data-lpignore="true">
        </div>
      </div>
      <div class="field">
        <label class="field__label" for="tk-tanggal">Tanggal</label>
        <input class="input" id="tk-tanggal" name="tanggal" type="date" min="2000-01-01" max="2100-12-31">
      </div>
    </div>
    <div id="tk-error" hidden></div>
    <div class="modal__actions">
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="tk-save">
        <span class="spinner btn__spinner" aria-hidden="true"></span>
        <span>Simpan</span>
      </button>
    </div>
  </form>
</dialog>

<!-- Folder: buat baru (tombol Folder Baru / + Folder baru… di baris) atau ganti nama — judul & tombol diatur transaksi-kas.js -->
<dialog class="modal tp-modal" id="tp-modal" aria-labelledby="tp-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="tp-title">Folder baru</span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
  </div>
  <form class="window__body" id="tp-form" novalidate autocomplete="off" data-form-type="other">
    <p class="tp-for" id="tp-for"></p>
    <div class="field">
      <label class="field__label" for="tp-nama">Nama folder</label>
      <input class="input" id="tp-nama" name="nama" maxlength="100" placeholder="Mis. Preston Fest" data-lpignore="true" data-form-type="other">
    </div>
    <div id="tp-error" hidden></div>
    <div class="modal__actions">
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="tp-save">
        <span class="spinner btn__spinner" aria-hidden="true"></span>
        <span>Simpan</span>
      </button>
    </div>
  </form>
</dialog>
