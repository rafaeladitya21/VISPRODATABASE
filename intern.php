<?php
/**
 * Intern — admin: satu halaman untuk Absensi & Jurnal anak magang, pindah lewat tab geser (#absensi / #jurnal).
 *   Absensi: rekap, statistik, catatan harian + koreksi (assets/js/absensi.js, absensi-stat.js)
 *   Content Plan: jadwal kerja harian 3 posisi (assets/js/rencana-magang.js, api/rencanamagang.php)
 *   Jurnal : linimasa jurnal + komentar (assets/js/jurnal-magang.js)
 * absensi.php & jurnal-magang.php dialihkan ke sini.
 */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
require __DIR__ . '/includes/layout.php';
require_once __DIR__ . '/includes/magang.php';

// Batch (angkatan): satu pilihan di atas halaman menyaring rekap, statistik, catatan harian, dan jurnal sekaligus
$batches = batch_list();
$batchAktif = batch_default($batches);
$arsip = array_values(array_filter($batches, 'batch_arsip'));
$berjalan = array_values(array_filter($batches, fn($b) => !batch_arsip($b)));
$kosong = !in_array($batchAktif, array_column($batches, 'batch'), true);   // batch berikutnya, belum ada orangnya
$orangArsip = [];   // [batch => [[name, foto], …]] untuk kartu Arsip di halaman kosong
if ($kosong && $arsip) {
    foreach (db()->query("SELECT batch, name, foto FROM users WHERE role = 'karyawan' AND tipe = 'intern' AND batch IS NOT NULL ORDER BY name") as $r) $orangArsip[(int)$r['batch']][] = $r;
}
$inisial = fn(string $n) => mb_strtoupper(implode('', array_map(fn($w) => mb_substr($w, 0, 1), array_slice(preg_split('/\s+/u', trim($n)), 0, 2))));

layout_start('Intern', 'intern');
?>
<header class="page-head fbu">
  <div>
    <h1 class="page-head__title">Intern</h1>
    <p class="page-head__sub" id="in-sub">Absensi &amp; jurnal anak magang. Koreksi absen hanya oleh Admin, alasan wajib &amp; tercatat.</p>
  </div>
  <div class="page-head__actions" id="in-actions">
    <a class="btn btn--secondary" id="ab-csv" href="api/absensi.php?export=csv">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v12M6 11l6 6 6-6M5 20h14"/></svg>Excel
    </a>
    <a class="btn btn--secondary" id="ab-pdf" href="absensi-cetak.php" target="_blank" rel="noopener">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 9V3h10v6M7 18H4v-7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7h-3"/><path d="M7 14h10v7H7z"/></svg>PDF
    </a>
  </div>
</header>

<div class="in-bar fbu" id="in-bar">
<div class="seg seg--count in-tabs" role="tablist" aria-label="Halaman Intern" id="in-tabs" data-tabs-content="#in-rencana, #in-absensi, #in-jurnal">
  <button type="button" class="seg__btn" role="tab" id="in-tab-rencana" aria-selected="false" aria-controls="in-rencana" data-in-tab="rencana">Content Plan</button>
  <button type="button" class="seg__btn is-active" role="tab" id="in-tab-absensi" aria-selected="true" aria-controls="in-absensi" data-in-tab="absensi">Absensi</button>
  <button type="button" class="seg__btn" role="tab" id="in-tab-jurnal" aria-selected="false" aria-controls="in-jurnal" data-in-tab="jurnal">Jurnal <small class="num" id="in-unseen" hidden>0</small></button>
</div>
<label class="in-batch"><span class="sr-only">Batch anak magang</span>
  <select class="input ab-select" id="in-batch">
    <?php if ($kosong): ?>
    <option value="<?= $batchAktif ?>" data-kosong selected>Batch <?= $batchAktif ?> · belum ada</option>
    <?php endif; ?>
    <?php foreach ($berjalan as $b): ?>
    <option value="<?= $b['batch'] ?>" data-akhir="<?= e((string)$b['selesai']) ?>"<?= $b['batch'] === $batchAktif ? ' selected' : '' ?>>Batch <?= $b['batch'] ?> · <?= $b['n'] ?> orang<?= $b['aktif'] ? '' : ($b['mulai'] > date('Y-m-d') ? ' (belum mulai)' : ' (nonaktif)') ?></option>
    <?php endforeach; ?>
    <?php if ($arsip): ?>
    <optgroup label="Arsip">
      <?php foreach ($arsip as $b): ?>
      <option value="<?= $b['batch'] ?>" data-akhir="<?= e((string)$b['selesai']) ?>">Arsip Batch <?= $b['batch'] ?> · <?= $b['n'] ?> orang</option>
      <?php endforeach; ?>
      <option value="">Semua batch</option>
    </optgroup>
    <?php endif; ?>
  </select>
</label>
</div>

<?php if ($kosong): ?>
<div class="in-kosong fbu" id="in-kosong">
  <section class="in-kosong__hero" aria-labelledby="in-kosong-title">
    <div class="in-kosong__teks">
      <h2 id="in-kosong-title">Batch <?= $batchAktif ?> masih kosong</h2>
      <p>Rekap absen dan jurnal muncul di sini begitu anak magang pertama masuk.</p>
      <a class="btn btn--primary" href="akun-karyawan.php">Tambah anak magang</a>
    </div>
    <!-- Bayangan daftar rekap: gambaran isi halaman ini nanti -->
    <div class="in-ghost" aria-hidden="true">
      <?php for ($i = 0; $i < 3; $i++): ?>
      <div class="in-ghost__row"><i class="in-ghost__ring"></i><span class="in-ghost__nama"><i></i><i></i></span><span class="in-ghost__angka"><i></i><i></i><i></i><i></i></span></div>
      <?php endfor; ?>
    </div>
  </section>

  <?php if ($arsip): ?>
  <section class="in-arsip" aria-labelledby="in-arsip-title">
    <h2 class="ab-sec__title" id="in-arsip-title">Arsip</h2>
    <div class="in-arsip__list">
      <?php foreach ($arsip as $b): $orang = $orangArsip[$b['batch']] ?? []; ?>
      <button type="button" class="in-arsip__item" data-buka-batch="<?= $b['batch'] ?>">
        <span class="in-arsip__foto" aria-hidden="true">
          <?php foreach (array_slice($orang, 0, 4) as $o): ?>
          <span class="ab-ava"><?php if ($o['foto']): ?><img src="<?= e($o['foto']) ?>" alt=""><?php else: ?><?= e($inisial($o['name'])) ?><?php endif; ?></span>
          <?php endforeach; ?>
        </span>
        <span class="in-arsip__info">
          <strong>Batch <?= $b['batch'] ?></strong>
          <small><?= e(implode(', ', array_column($orang, 'name'))) ?></small>
        </span>
        <span class="in-arsip__tgl num"><?= e(tgl_id($b['mulai'], false)) ?> – <?= e(tgl_id($b['selesai'], false)) ?></span>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
      </button>
      <?php endforeach; ?>
    </div>
  </section>
  <?php endif; ?>
</div>
<?php endif; ?>

<div class="in-pane" id="in-rencana" role="tabpanel" aria-labelledby="in-tab-rencana" hidden>
  <div class="ct-bar">
    <div class="sc-nav">
      <button class="btn-icon sc-nav__btn" type="button" id="rc-prev" aria-label="Minggu sebelumnya"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button>
      <h2 class="sc-nav__title" id="rc-title" aria-live="polite">&nbsp;</h2>
      <button class="btn-icon sc-nav__btn" type="button" id="rc-next" aria-label="Minggu berikutnya"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>
    </div>
  </div>
  <div id="rc-error" hidden></div>
  <button type="button" class="rc-tujuan" id="rc-tujuan" hidden></button>
  <section class="card card--flush"><div class="jh-scroll"><table class="jh" id="rc-table"><tbody><tr><td class="empty">Memuat…</td></tr></tbody></table></div></section>
</div>

<div class="in-pane" id="in-absensi" role="tabpanel" aria-labelledby="in-tab-absensi">
<!-- Ringkasan per anak magang -->
<section class="ab-sec fbu" aria-labelledby="ab-rekap-title">
  <div class="ab-sec__head">
    <div>
      <h2 class="ab-sec__title" id="ab-rekap-title">Rekap total</h2>
      <p class="ab-sec__sub" id="ab-rekap-sub">Hari kerja yang lewat tanpa absen dihitung Alpa.</p>
    </div>
    <label><span class="sr-only">Periode rekap</span>
      <select class="input ab-select ab-select--sm" id="ab-rekap-pilih"><option value="">Sejak awal masuk</option></select>
    </label>
  </div>
  <div class="ab-people" id="ab-rekap"><p class="empty">Memuat…</p></div>
</section>

<!-- Statistik & grafik (assets/js/absensi-stat.js, api/absensi.php?statistik=1) -->
<section class="ab-sec fbu" aria-labelledby="as-title">
  <div class="ab-sec__head">
    <div>
      <h2 class="ab-sec__title" id="as-title">Statistik kehadiran</h2>
      <p class="ab-sec__sub">Kehadiran = hadir + terlambat + ngejob dibanding semua hari kerja. Tepat waktu = absen masuk sebelum jam masuk.</p>
    </div>
    <div class="as-tools">
      <label class="year-select"><span class="sr-only">Bulan statistik</span><input class="input" type="month" id="as-bulan"></label>
      <label><span class="sr-only">Anak magang</span><select class="input ab-select" id="as-user"><option value="">Semua anak magang</option></select></label>
    </div>
  </div>

  <div class="as-kpis" id="as-kpis" aria-live="polite"></div>

  <div class="as-grid">
    <article class="card as-card">
      <div class="card__head"><div><h3 class="card__title">Kurva kehadiran harian</h3><p class="card__sub" id="as-harian-sub">% anak magang yang hadir tiap hari kerja</p></div></div>
      <div class="chart as-chart" id="as-harian"></div>
    </article>
    <article class="card as-card">
      <div class="card__head"><div><h3 class="card__title">Tren 6 bulan</h3><p class="card__sub">% kehadiran per bulan</p></div></div>
      <div class="chart as-chart" id="as-tren"></div>
    </article>
    <article class="card as-card">
      <div class="card__head"><div><h3 class="card__title">Kehadiran per anak magang</h3><p class="card__sub" id="as-orang-sub">Bulan terpilih</p></div></div>
      <div class="as-people" id="as-orang"></div>
    </article>
    <article class="card as-card">
      <div class="card__head"><div><h3 class="card__title">Sebaran jam masuk</h3><p class="card__sub">Jumlah absen masuk per 15 menit · garis putus = jam masuk</p></div></div>
      <div class="chart as-chart" id="as-jam"></div>
    </article>
  </div>

  <details class="as-table">
    <summary>Lihat tabel data harian</summary>
    <div class="table-wrap"><table class="table"><thead><tr><th>Tanggal</th><th class="r">Kehadiran</th><th class="r">Tepat waktu</th><th class="r">Terlambat</th><th class="r">Ngejob</th><th class="r">Izin</th><th class="r">Sakit</th><th class="r">Alpa</th></tr></thead><tbody id="as-tbody"></tbody></table></div>
  </details>
</section>

<!-- Catatan harian -->
<section class="ab-sec fbu" aria-labelledby="ab-list-title">
  <div class="ab-sec__head">
    <div>
      <h2 class="ab-sec__title" id="ab-list-title">Catatan harian</h2>
      <p class="ab-sec__sub" id="ab-radius"></p>
    </div>
    <div class="seg seg--count ab-tabs" role="tablist" aria-label="Daftar" id="ab-tabs" data-tabs-content="#ab-body, #ab-tolak">
      <button type="button" class="seg__btn is-active" role="tab" aria-selected="true" data-tab="absen">Absen <small class="num" data-count="absen">0</small></button>
      <button type="button" class="seg__btn" role="tab" aria-selected="false" data-tab="ditolak">Ditolak <small class="num" data-count="ditolak">0</small></button>
    </div>
  </div>

  <div class="ab-toolbar">
    <div class="seg" role="group" aria-label="Rentang" data-tabs-content="#ab-body">
      <button type="button" class="seg__btn is-active" data-mode="bulan" aria-pressed="true">Bulan</button>
      <button type="button" class="seg__btn" data-mode="tanggal" aria-pressed="false">Tanggal</button>
    </div>
    <label class="year-select"><span class="sr-only">Bulan</span><input class="input" type="month" id="ab-bulan"></label>
    <label class="year-select" hidden id="ab-tgl-wrap"><span class="sr-only">Tanggal</span><input class="input" type="date" id="ab-tgl"></label>
    <label><span class="sr-only">Nama</span><select class="input ab-select" id="ab-user"><option value="">Semua anak magang</option></select></label>
    <label><span class="sr-only">Status</span>
      <select class="input ab-select" id="ab-status">
        <option value="">Semua status</option><option value="hadir">Hadir</option><option value="job">Ngejob</option><option value="terlambat">Terlambat</option>
        <option value="izin">Izin</option><option value="sakit">Sakit</option><option value="alpa">Alpa</option>
      </select>
    </label>
    <label><span class="sr-only">Kantor</span><select class="input ab-select" id="ab-kantor"><option value="">Semua kantor</option></select></label>
  </div>

  <div id="ab-error" hidden></div>
  <div class="ab-days" data-pane="absen" id="ab-body"><p class="empty">Memuat…</p></div>
  <div class="ab-days" data-pane="ditolak" id="ab-tolak" hidden><p class="empty">Memuat…</p></div>
</section>
</div>

<div class="in-pane" id="in-jurnal" role="tabpanel" aria-labelledby="in-tab-jurnal" hidden>
<div class="tl-page in-jurnal">
  <p class="tl-head__sub in-jurnal__sub" id="jm-belum" aria-live="polite">Memuat…</p>
  <div class="tl-bar fbu">
    <div class="seg seg--count tl-tabs" role="tablist" aria-label="Tampilkan" data-tabs-content="#jm-feed">
      <button type="button" class="seg__btn is-active" role="tab" aria-selected="true" data-belum="0">Semua</button>
      <button type="button" class="seg__btn" role="tab" aria-selected="false" data-belum="1">Belum dilihat <small class="num" id="jm-unseen">0</small></button>
    </div>
    <div class="tl-bar__right">
      <label><span class="sr-only">Nama</span><select class="input tl-select" id="jm-user"><option value="">Semua anak magang</option></select></label>
      <button type="button" class="tl-icon" id="jm-cal" aria-expanded="false" aria-controls="jm-range" title="Rentang tanggal">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>
        <span class="sr-only">Rentang tanggal</span>
      </button>
    </div>
    <div class="tl-range" id="jm-range" hidden>
      <label><span class="sr-only">Dari tanggal</span><input class="input" type="date" id="jm-from" aria-label="Dari tanggal"></label>
      <span aria-hidden="true">sampai</span>
      <label><span class="sr-only">Sampai tanggal</span><input class="input" type="date" id="jm-to" aria-label="Sampai tanggal"></label>
      <button type="button" class="tl-link" id="jm-range-clear">Hapus</button>
    </div>
  </div>

  <div id="jm-error" hidden></div>
  <div class="tl-feed" id="jm-feed" aria-live="polite"><p class="tl-empty">Memuat…</p></div>
  <div class="tl-more" id="jm-more" hidden>
    <button type="button" class="btn btn--secondary" id="jm-more-btn"><span class="spinner btn__spinner" aria-hidden="true"></span><span>Muat jurnal sebelumnya</span></button>
  </div>
</div>
</div>

<dialog class="modal" id="rc-modal" aria-labelledby="rc-modal-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="rc-modal-title"></span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
  </div>
  <form class="window__body adm-form" id="rc-form" novalidate autocomplete="off">
    <div class="field"><label class="field__label" for="rc-judul" id="rc-l-judul">Pekerjaan</label><input class="input" id="rc-judul" name="judul" maxlength="150"></div>
    <div class="field"><label class="field__label" for="rc-langkah" id="rc-l-langkah">Langkah (satu baris satu langkah)</label><textarea class="input" id="rc-langkah" name="langkah" rows="6" maxlength="2000"></textarea></div>
    <div class="field" id="rc-f-target"><label class="field__label" for="rc-target">Hasil yang dituju</label><input class="input" id="rc-target" name="target" maxlength="300"></div>
    <div id="rc-form-error" hidden></div>
    <div class="modal__actions">
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="rc-save">Simpan</button>
    </div>
  </form>
</dialog>

<dialog class="modal" id="ab-modal" aria-labelledby="ab-modal-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="ab-modal-title">Koreksi absen</span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
  </div>
  <form class="window__body adm-form" id="ab-form" novalidate autocomplete="off">
    <p class="card__sub" id="ab-who"></p>
    <div class="field">
      <label class="field__label" for="ab-st">Status</label>
      <select class="input" id="ab-st" name="status">
        <option value="auto">Hadir — status dari jam masuk (Tepat waktu / Terlambat)</option>
        <option value="izin">Izin</option><option value="sakit">Sakit</option><option value="alpa">Alpa</option>
      </select>
    </div>
    <div class="grid2">
      <div class="field">
        <label class="field__label" for="ab-jm">Jam masuk</label>
        <input class="input" id="ab-jm" name="jam_masuk" type="time">
      </div>
      <div class="field">
        <label class="field__label" for="ab-jp">Jam pulang</label>
        <input class="input" id="ab-jp" name="jam_pulang" type="time">
      </div>
    </div>
    <p class="field__hint" id="ab-preview"></p>
    <div class="field">
      <label class="field__label" for="ab-alasan">Alasan koreksi (wajib)</label>
      <textarea class="input" id="ab-alasan" name="alasan" rows="3" maxlength="500" placeholder="mis. Lupa absen, sudah konfirmasi ke mentor" required></textarea>
    </div>
    <div id="ab-form-error" hidden></div>
    <div class="modal__actions" style="justify-content:space-between">
      <button class="btn btn--danger-ghost" type="button" id="ab-del" hidden>Hapus catatan</button>
      <span style="display:flex;gap:10px">
        <button class="btn btn--secondary" type="button" data-close>Batal</button>
        <button class="btn btn--primary" type="submit" id="ab-save"><span class="spinner btn__spinner" aria-hidden="true"></span><span>Simpan koreksi</span></button>
      </span>
    </div>
  </form>
</dialog>

<dialog class="modal modal--wide" id="ab-map-modal" aria-labelledby="ab-map-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="ab-map-title">Lokasi absen</span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
  </div>
  <div class="window__body">
    <p class="card__sub" id="ab-map-who"></p>
    <div class="lk-map lk-map--tall" id="ab-map"></div>
    <ul class="ab-map-legend" id="ab-map-list"></ul>
  </div>
</dialog>
<?php layout_end(['absensi.js', 'absensi-stat.js', 'jurnal-magang.js', 'rencana-magang.js', 'intern.js'], ['today' => date('Y-m-d')]); ?>
