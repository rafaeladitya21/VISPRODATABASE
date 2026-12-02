<?php
/**
 * Isi halaman Pengadaan — dipakai pengadaan.php (Admin, $pgdAdmin = true) dan karyawan/pengadaan.php
 * ($pgdAdmin = false: hanya pengajuan sendiri, tanpa ringkasan & aksi Admin). JS: assets/js/pengadaan.js
 */
$X = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
?>
<header class="page-head fbu">
  <div>
    <h1 class="page-head__title"><?= $pgdAdmin ? 'Pengadaan Barang' : 'Pengajuan Barang' ?></h1>
    <p class="page-head__sub"><?= $pgdAdmin
      ? 'Ajukan → disetujui → dibeli → diterima (bisa langsung masuk Inventaris)'
      : 'Ajukan barang yang dibutuhkan. Admin akan menyetujui atau menolak, dan statusnya terlihat di sini.' ?></p>
  </div>
  <div class="page-head__actions">
    <button class="btn btn--primary" type="button" id="pd-new">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
      Ajukan Barang
    </button>
  </div>
</header>

<?php if ($pgdAdmin): ?>
<div class="pd-sum fbu" id="pd-sum" role="group" aria-label="Ringkasan pengadaan">
  <button type="button" class="pd-sum__item" data-go="diajukan"><span>Menunggu persetujuan</span><strong class="num" data-s="menunggu">0</strong><small data-s="mendesak"></small></button>
  <button type="button" class="pd-sum__item" data-go="disetujui"><span>Disetujui, belum dibeli</span><strong class="num" data-s="akan_dibeli">0</strong><small data-s="anggaran_disetujui"></small></button>
  <button type="button" class="pd-sum__item" data-go="dibeli"><span>Dibeli, belum diterima</span><strong class="num" data-s="menunggu_diterima">0</strong><small>cek barang datang</small></button>
  <div class="pd-sum__item is-static"><span>Belanja bulan ini</span><strong class="num" data-s="belanja_bulan_ini">Rp 0</strong><small>dari harga realisasi</small></div>
</div>
<?php endif; ?>

<div class="pd-bar fbu">
  <div class="seg seg--count" role="tablist" aria-label="Status" id="pd-tabs" data-tabs-content="#pd-list">
    <button type="button" class="seg__btn is-active" role="tab" aria-selected="true" data-f="aktif">Berjalan <small class="num" data-c="aktif">0</small></button>
    <button type="button" class="seg__btn" role="tab" aria-selected="false" data-f="diajukan">Diajukan <small class="num" data-c="diajukan">0</small></button>
    <button type="button" class="seg__btn" role="tab" aria-selected="false" data-f="disetujui">Disetujui <small class="num" data-c="disetujui">0</small></button>
    <button type="button" class="seg__btn" role="tab" aria-selected="false" data-f="dibeli">Dibeli <small class="num" data-c="dibeli">0</small></button>
    <button type="button" class="seg__btn" role="tab" aria-selected="false" data-f="selesai">Selesai <small class="num" data-c="selesai">0</small></button>
    <button type="button" class="seg__btn" role="tab" aria-selected="false" data-f="semua">Semua <small class="num" data-c="semua">0</small></button>
  </div>
  <label class="ak-search">
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
    <span class="sr-only">Cari pengajuan</span>
    <input class="input" type="search" id="pd-q" placeholder="Cari barang<?= $pgdAdmin ? ', pemohon' : '' ?>, kategori…" autocomplete="off">
  </label>
</div>

<div id="pd-error" hidden></div>
<section class="pd-list fbu" id="pd-list" aria-live="polite"><p class="ak-empty">Memuat…</p></section>

<!-- Form ajukan / ubah -->
<dialog class="modal mform" id="pd-modal" aria-labelledby="pd-modal-title">
  <form class="mform__form" id="pd-form" novalidate autocomplete="off">
    <header class="mform__head">
      <div class="mform__heading">
        <h2 class="mform__title" id="pd-modal-title">Ajukan Barang</h2>
        <p class="mform__sub">Semakin jelas keperluannya, semakin cepat diputuskan.</p>
      </div>
      <button class="mform__close" type="button" data-close aria-label="Tutup"><?= $X ?></button>
    </header>
    <div class="mform__body">
      <input type="hidden" name="id">
      <div class="field">
        <label class="field__label" for="pd-nama">Nama barang</label>
        <input class="input" id="pd-nama" name="nama_barang" maxlength="150" required placeholder="mis. Baterai Sony NP-FZ100">
      </div>
      <div class="mform__grid2">
        <div class="field">
          <label class="field__label" for="pd-kat">Kategori</label>
          <select class="input" id="pd-kat" name="kategori"></select>
        </div>
        <div class="field">
          <label class="field__label" for="pd-prio">Prioritas</label>
          <select class="input" id="pd-prio" name="prioritas"></select>
        </div>
      </div>
      <div class="mform__grid2">
        <div class="field">
          <label class="field__label" for="pd-jml">Jumlah</label>
          <div class="pd-qty">
            <input class="input num" id="pd-jml" name="jumlah" type="number" min="1" max="100000" value="1" required>
            <select class="input" id="pd-sat" name="satuan" aria-label="Satuan"></select>
          </div>
        </div>
        <div class="field">
          <label class="field__label" for="pd-harga">Perkiraan harga satuan <span class="dft-opsional">(opsional)</span></label>
          <input class="input num" id="pd-harga" name="harga_perkiraan" placeholder="Rp">
          <p class="field__hint" id="pd-total" aria-live="polite"></p>
        </div>
      </div>
      <div class="field">
        <label class="field__label" for="pd-perlu">Untuk keperluan apa?</label>
        <textarea class="input" id="pd-perlu" name="keperluan" rows="3" maxlength="2000" required placeholder="mis. Baterai cadangan untuk event outdoor 8 jam, yang lama sudah drop"></textarea>
      </div>
      <div class="mform__grid2">
        <div class="field">
          <label class="field__label" for="pd-butuh">Dibutuhkan sebelum <span class="dft-opsional">(opsional)</span></label>
          <input class="input" id="pd-butuh" name="butuh_tanggal" type="date">
        </div>
        <div class="field">
          <label class="field__label" for="pd-ev">Untuk event <span class="dft-opsional">(opsional)</span></label>
          <select class="input" id="pd-ev" name="transaction_id"><option value="">— Tidak terkait event —</option></select>
        </div>
      </div>
      <div class="field">
        <label class="field__label" for="pd-link">Link pembelian (Shopee, Tokopedia, dll.) <span class="dft-opsional">(opsional)</span></label>
        <input class="input" id="pd-link" name="link_referensi" type="text" inputmode="url" maxlength="1000" placeholder="Tempel link Shopee / Tokopedia (boleh langsung dari tombol Bagikan)">
      </div>
      <div id="pd-form-error" hidden></div>
    </div>
    <footer class="mform__foot">
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="pd-save"><span class="spinner btn__spinner" aria-hidden="true"></span><span id="pd-save-lbl">Kirim Pengajuan</span></button>
    </footer>
  </form>
</dialog>

<!-- Pindah status (setujui / tolak / dibeli / diterima / batalkan / buka lagi) -->
<dialog class="modal mform" id="pd-act" aria-labelledby="pd-act-title">
  <form class="mform__form" id="pd-act-form" novalidate autocomplete="off">
    <header class="mform__head">
      <div class="mform__heading">
        <h2 class="mform__title" id="pd-act-title">Setujui</h2>
        <p class="mform__sub" id="pd-act-sub"></p>
      </div>
      <button class="mform__close" type="button" data-close aria-label="Tutup"><?= $X ?></button>
    </header>
    <div class="mform__body">
      <div data-for="dibeli" hidden>
        <p class="pd-act-link" id="pd-act-link" hidden></p>
        <div class="mform__grid2">
          <div class="field">
            <label class="field__label" for="pd-real">Total harga dibayar</label>
            <input class="input num" id="pd-real" name="harga_realisasi" placeholder="Rp">
            <p class="field__hint" id="pd-real-hint"></p>
          </div>
          <div class="field">
            <label class="field__label" for="pd-tgl">Tanggal beli</label>
            <input class="input" id="pd-tgl" name="tanggal_beli" type="date">
          </div>
        </div>
        <div class="mform__grid2">
          <div class="field">
            <label class="field__label" for="pd-toko">Toko <span class="dft-opsional">(opsional)</span></label>
            <input class="input" id="pd-toko" name="toko" maxlength="150" placeholder="mis. Tokopedia · Toko Kamera X">
          </div>
          <div class="field">
            <label class="field__label" for="pd-nota">Link nota <span class="dft-opsional">(opsional)</span></label>
            <input class="input" id="pd-nota" name="nota_url" type="text" inputmode="url" maxlength="1000" placeholder="https://drive.google.com/…">
          </div>
        </div>
        <p class="field__hint">Ingat catat juga uang keluarnya di Laporan Keuangan.</p>
      </div>
      <div class="field" data-for="diterima" hidden>
        <label class="field__label" for="pd-inv">Masukkan ke Inventaris?</label>
        <select class="input" id="pd-inv" name="inventaris"></select>
        <p class="field__hint">Pilih item yang sudah ada untuk menambah stoknya, atau buat item baru. Barang habis pakai / kantor tidak perlu.</p>
      </div>
      <div class="field">
        <label class="field__label" for="pd-cat" id="pd-cat-lbl">Catatan untuk pemohon <span class="dft-opsional">(opsional)</span></label>
        <textarea class="input" id="pd-cat" name="catatan" rows="2" maxlength="2000"></textarea>
      </div>
      <div id="pd-act-error" hidden></div>
    </div>
    <footer class="mform__foot">
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="pd-act-ok"><span class="spinner btn__spinner" aria-hidden="true"></span><span id="pd-act-lbl">Simpan</span></button>
    </footer>
  </form>
</dialog>
