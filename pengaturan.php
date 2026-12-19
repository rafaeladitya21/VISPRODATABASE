<?php
/**
 * Pengaturan karyawan — admin:
 *  - master tarif output, dipisah Tarif In-house / Tarif Freelance (fee + satuan per hari/project/jam)
 *  - pesan penyemangat di Beranda karyawan & magang
 *  - Pengumuman: kartu "Info dari Admin" di Beranda (api/pengumuman.php, assets/js/pengumuman.js)
 *  - Lokasi Absen: titik kantor (peta Leaflet + OpenStreetMap) & radius absen anak magang (api/lokasi.php)
 *  - Tab "Harga Alat" (?tab=harga-alat): daftar harga sewa alat (api/equipment.php, assets/js/harga-alat.js)
 *  - Tab "Rekanan Rental" (?tab=rekanan-rental): price list alat dari rental rekanan, terpisah dari Inventaris (api/rental.php, assets/js/rental.js)
 *  - Tab "Log Aktif Admin" (?tab=log-aktif&admin=ID): lama Admin aktif per hari (includes/aktif.php, heartbeat assets/js/aktif.js)
 * Tarif khusus per freelancer diatur di Akun Karyawan → Ubah.
 */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
require_once __DIR__ . '/includes/slip.php';
require_once __DIR__ . '/includes/pengumuman.php';
require_once __DIR__ . '/includes/calc.php';
require_once __DIR__ . '/includes/aktif.php';
require_once __DIR__ . '/includes/sandi.php';
require_once __DIR__ . '/includes/kas.php';
require __DIR__ . '/includes/layout.php';

// Tab: ?tab=harga-alat / ?tab=rekanan-rental / ?tab=log-aktif; selain itu tab pertama (Umum)
$tab = in_array($_GET['tab'] ?? '', ['harga-alat', 'rekanan-rental', 'log-aktif', 'notif-hp'], true) ? $_GET['tab'] : 'umum';

// Tab Akses Admin (?tab=akses): hanya Super Admin — matikan fitur per Admin (includes/fitur.php)
$isSuper = is_super_admin($user);
if ($isSuper && in_array($_GET['tab'] ?? '', ['akses', 'buku-kas'], true)) $tab = $_GET['tab'];

// Tab Buku Kas (?tab=buku-kas): hanya Super Admin — tutup buku (buku baru mulai Rp 0) & buka arsip v.01 dst
$bkList = []; $bkErr = null;
if ($isSuper) {
    try {
        $bkList = kas_buku_list();
        $bkStat = [];
        foreach (db()->query("SELECT buku, COUNT(*) AS n, COALESCE(SUM(CASE WHEN jenis = 'masuk' THEN nominal ELSE -nominal END), 0) AS saldo
                                FROM " . KAS_SEMUA_SQL . ' GROUP BY buku') as $r) {
            $bkStat[(int)$r['buku']] = ['n' => (int)$r['n'], 'saldo' => (int)$r['saldo']];
        }
    } catch (PDOException $e) {
        error_log('[pengaturan] buku kas: ' . $e->getMessage());
        $bkErr = 'Daftar buku kas tidak dapat dimuat.';
    }
}$axAdmins = []; $axErr = null;
if ($isSuper) {
    try {
        $axAdmins = db()->query("SELECT id, name, email, aktif, fitur_off, password_enc FROM users
                                 WHERE role = 'admin' AND NOT super_admin ORDER BY aktif DESC, name")->fetchAll();
    } catch (PDOException $e) {
        error_log('[pengaturan] akses admin: ' . $e->getMessage());
        $axErr = 'Daftar Admin tidak dapat dimuat.';
    }
}

// Log Aktif Admin (includes/aktif.php): per hari per Admin, ?admin=<id> untuk satu Admin
$aaAdmin = (int)($_GET['admin'] ?? 0);
try {
    $aaRows = aktif_log($aaAdmin);
    $aa7 = aktif_total(7);
    $aa30 = aktif_total(30);
    $aaAdmins = db()->query("SELECT id, name FROM users WHERE role = 'admin' ORDER BY aktif DESC, name")->fetchAll();
    $aaErr = null;
} catch (PDOException $e) {
    error_log('[pengaturan] log aktif: ' . $e->getMessage());
    $aaRows = $aa7 = $aa30 = $aaAdmins = [];
    $aaErr = 'Log aktif Admin tidak dapat dimuat.';
}
// Notifikasi HP (?tab=notif-hp): siapa yang sudah mengaktifkan Web Push (tabel push_langganan) — semua akun aktif yang memakai lonceng
$nhRows = []; $nhErr = null;
try {
    $nhRows = db()->query("SELECT u.id, u.name, u.role, u.tipe, COUNT(p.id) AS n, MAX(p.last_ok_at) AS ok_at, MAX(p.created_at) AS dibuat,
                                   STRING_AGG(COALESCE(p.ua, ''), '||') AS uas
                            FROM users u LEFT JOIN push_langganan p ON p.user_id = u.id
                            WHERE u.aktif = 1 AND (u.role = 'admin' OR (u.role = 'karyawan' AND COALESCE(u.tipe, 'inhouse') <> 'guru'))
                            GROUP BY u.id, u.name, u.role, u.tipe")->fetchAll();
} catch (PDOException $e) {
    error_log('[pengaturan] notif hp: ' . $e->getMessage());
    $nhErr = 'Status notifikasi HP tidak dapat dimuat.';
}
const NH_GRUP = ['Admin', 'In-house', 'Freelance', 'Magang'];
function nh_grup(array $r): string
{
    $a = user_area($r);
    return $a === 'admin' ? 'Admin' : ($a === 'magang' ? 'Magang' : (normal_tipe($r['tipe']) === 'freelance' ? 'Freelance' : 'In-house'));
}
/** Nama perangkat dari user-agent langganan push: iPhone, Android, Windows, … (unik, urut kemunculan) */
function nh_perangkat(?string $uas): array
{
    $out = [];
    foreach (explode('||', (string)$uas) as $ua) {
        if ($ua === '') { $out[] = 'Perangkat'; continue; }
        $out[] = match (true) {
            (bool)preg_match('/iPhone/i', $ua) => 'iPhone',
            (bool)preg_match('/iPad/i', $ua) => 'iPad',
            (bool)preg_match('/Android/i', $ua) => 'Android',
            (bool)preg_match('/Windows/i', $ua) => 'Windows',
            (bool)preg_match('/Macintosh|Mac OS/i', $ua) => 'Mac',
            (bool)preg_match('/Linux|CrOS/i', $ua) => 'Laptop',
            default => 'Perangkat',
        };
    }
    return array_values(array_unique($out));
}
function nh_waktu(?string $ts): string
{
    if (!$ts) return '';
    $t = strtotime($ts);
    $hari = (int)((strtotime('today') - strtotime(date('Y-m-d', $t))) / 86400);
    $jam = date('H.i', $t);
    return $hari <= 0 ? 'hari ini ' . $jam : ($hari === 1 ? 'kemarin ' . $jam : date('j', $t) . ' ' . LOG_BLN[(int)date('n', $t) - 1] . ' ' . $jam);
}
const LOG_HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
function log_tanggal(string $ymd): string
{
    $t = strtotime($ymd);
    return LOG_HARI[(int)date('w', $t)] . ', ' . date('j', $t) . ' ' . LOG_BLN[(int)date('n', $t) - 1] . ' ' . date('Y', $t);
}
const LOG_BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

layout_start('Pengaturan', 'pengaturan');
?>
<header class="page-head fbu">
  <div>
    <h1 class="page-head__title">Pengaturan</h1>
    <p class="page-head__sub">Tarif output untuk slip gaji, pesan &amp; pengumuman untuk Beranda, lokasi absen anak magang, harga sewa alat, log aktif Admin, dan status notifikasi HP</p>
  </div>
</header>

<nav class="seg ptabs fbu" role="tablist" aria-label="Bagian pengaturan" id="ptabs">
  <button type="button" class="seg__btn" role="tab" id="tabbtn-umum" data-tab="umum" aria-controls="tab-umum"
          aria-selected="<?= $tab === 'umum' ? 'true' : 'false' ?>"<?= $tab === 'umum' ? '' : ' tabindex="-1"' ?>>Umum</button>
  <button type="button" class="seg__btn" role="tab" id="tabbtn-harga-alat" data-tab="harga-alat" aria-controls="tab-harga-alat"
          aria-selected="<?= $tab === 'harga-alat' ? 'true' : 'false' ?>"<?= $tab === 'harga-alat' ? '' : ' tabindex="-1"' ?>>Harga Alat</button>
  <button type="button" class="seg__btn" role="tab" id="tabbtn-rekanan-rental" data-tab="rekanan-rental" aria-controls="tab-rekanan-rental"
          aria-selected="<?= $tab === 'rekanan-rental' ? 'true' : 'false' ?>"<?= $tab === 'rekanan-rental' ? '' : ' tabindex="-1"' ?>>Rekanan Rental</button>
  <button type="button" class="seg__btn" role="tab" id="tabbtn-log-aktif" data-tab="log-aktif" aria-controls="tab-log-aktif"
          aria-selected="<?= $tab === 'log-aktif' ? 'true' : 'false' ?>"<?= $tab === 'log-aktif' ? '' : ' tabindex="-1"' ?>>Log Aktif Admin</button>
  <button type="button" class="seg__btn" role="tab" id="tabbtn-notif-hp" data-tab="notif-hp" aria-controls="tab-notif-hp"
          aria-selected="<?= $tab === 'notif-hp' ? 'true' : 'false' ?>"<?= $tab === 'notif-hp' ? '' : ' tabindex="-1"' ?>>Notifikasi HP</button>
  <?php if ($isSuper): ?>
  <button type="button" class="seg__btn" role="tab" id="tabbtn-akses" data-tab="akses" aria-controls="tab-akses"
          aria-selected="<?= $tab === 'akses' ? 'true' : 'false' ?>"<?= $tab === 'akses' ? '' : ' tabindex="-1"' ?>>Akses Admin</button>
  <button type="button" class="seg__btn" role="tab" id="tabbtn-buku-kas" data-tab="buku-kas" aria-controls="tab-buku-kas"
          aria-selected="<?= $tab === 'buku-kas' ? 'true' : 'false' ?>"<?= $tab === 'buku-kas' ? '' : ' tabindex="-1"' ?>>Buku Kas</button>
  <?php endif; ?>
</nav>

<div class="ptabs-panel" id="tab-umum" role="tabpanel" aria-labelledby="tabbtn-umum"<?= $tab === 'umum' ? '' : ' hidden' ?>>
<div class="adm-grid">
  <section class="card card--flush fbu" aria-labelledby="tf-title">
    <div class="card__head card__head--pad">
      <div>
        <h2 class="card__title" id="tf-title">Tarif output</h2>
        <p class="card__sub" id="tf-sub">Karyawan hanya melihat tarif sesuai tipenya. Perubahan harga hanya berlaku untuk pekerjaan baru.</p>
      </div>
      <button class="btn btn--primary" type="button" id="tf-add">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span id="tf-add-label">Tambah</span>
      </button>
    </div>
    <div class="tf-tabs">
      <div class="seg seg--count" role="tablist" aria-label="Daftar tarif" id="tf-tabs" data-tabs-content="#tf-body">
        <button type="button" class="seg__btn is-active" role="tab" aria-selected="true" data-tipe="inhouse">Tarif In-house <small class="num" data-count="inhouse">0</small></button>
        <button type="button" class="seg__btn" role="tab" aria-selected="false" data-tipe="freelance">Tarif Freelance <small class="num" data-count="freelance">0</small></button>
      </div>
    </div>
    <div id="tf-error" hidden style="padding:0 20px 12px"></div>
    <div class="table-wrap">
      <table class="table">
        <thead><tr><th>Output</th><th class="r">Fee</th><th>Satuan</th><th>Status</th><th style="width:190px"><span class="sr-only">Aksi</span></th></tr></thead>
        <tbody id="tf-body"><tr><td colspan="5" class="empty">Memuat…</td></tr></tbody>
      </table>
    </div>
  </section>

  <section class="card fbu" aria-labelledby="ps-title">
    <div class="card__head">
      <h2 class="card__title" id="ps-title">Pesan untuk karyawan</h2>
    </div>
    <form class="adm-form" id="ps-form" novalidate>
      <div class="field">
        <label class="field__label" for="ps-semangat">Pesan penyemangat untuk karyawan</label>
        <input class="input" id="ps-semangat" name="pesan_semangat" maxlength="300" placeholder="mis. Terima kasih untuk kerja kerasnya minggu ini!">
        <p class="field__hint">Tampil di bawah sapaan Beranda semua karyawan. Kosongkan untuk menyembunyikan.</p>
      </div>
      <div class="field">
        <label class="field__label" for="ps-semangat-intern">Pesan penyemangat untuk anak magang</label>
        <input class="input" id="ps-semangat-intern" name="pesan_semangat_intern" maxlength="300" placeholder="mis. Semangat belajar hari ini, jangan lupa isi jurnal!">
        <p class="field__hint">Tampil di Beranda &amp; Absen anak magang. Kosong = memakai pesan penyemangat karyawan di atas.</p>
      </div>
      <div class="field">
        <label class="field__label" for="ps-bayar">Info pembayaran freelance</label>
        <textarea class="input" id="ps-bayar" name="info_bayar_freelance" rows="3" maxlength="1000" placeholder="mis. Slip diajukan paling lambat tanggal 25. Transfer setiap tanggal 1 &amp; 15."></textarea>
        <p class="field__hint">Tampil di panduan <b>Cara mengajukan pembayaran</b> di Slip Gaji freelance (jadwal transfer, batas pengajuan, dll.). Kosong = tidak ditampilkan.</p>
      </div>
      <div class="field">
        <label class="field__label" for="ps-invoice">Info pembayaran di invoice</label>
        <textarea class="input" id="ps-invoice" name="info_invoice" rows="4" maxlength="1000" placeholder="mis. BCA 1234567890 a.n. Visual Production&#10;BRI 0987654321 a.n. Visual Production&#10;Konfirmasi pembayaran: 0812xxxxxxx"></textarea>
        <p class="field__hint">Dicetak di bagian <b>Pembayaran</b> setiap invoice (rekening, atas nama, nomor konfirmasi). Kosong = tidak ditampilkan.</p>
      </div>
      <div class="field">
        <label class="field__label" for="ps-wa-admin">WhatsApp Admin untuk lupa kata sandi</label>
        <input class="input" id="ps-wa-admin" name="wa_admin" inputmode="tel" maxlength="20" placeholder="mis. 081234567890">
        <p class="field__hint">Tombol "Lupa?" di halaman login membuka chat WhatsApp ke nomor ini. Kosong = hanya ditampilkan "hubungi Admin".</p>
      </div>
      <div id="ps-error" hidden></div>
      <div class="modal__actions" style="justify-content:space-between;align-items:center">
        <span class="adm-saved" id="ps-saved"></span>
        <button class="btn btn--primary" type="submit" id="ps-save">
          <span class="spinner btn__spinner" aria-hidden="true"></span><span>Simpan</span>
        </button>
      </div>
    </form>
  </section>

  <!-- Layanan & Tugas Standar untuk Jadwal › Tugas (api/tugas.php ?layanan=1 / PUT layanan_set; includes/tugas.php) -->
  <section class="card fbu ly-card" aria-labelledby="ly-title">
    <div class="card__head">
      <div>
        <h2 class="card__title" id="ly-title">Layanan &amp; Tugas Standar</h2>
        <p class="card__sub">Dipakai di Jadwal › Tugas: pilih layanan event → saran nama tugas &amp; tombol "Buat tugas standar" mengikuti daftar ini.
          Tugas <b>Umum</b> selalu ikut di setiap event. Deadline dihitung dari tanggal event (H+).</p>
      </div>
      <button class="btn btn--secondary" type="button" id="ly-add">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Tambah layanan
      </button>
    </div>
    <div class="ly-list" id="ly-list"><p class="muted">Memuat…</p></div>
    <div id="ly-error" hidden></div>
    <div class="modal__actions" style="justify-content:space-between;align-items:center">
      <span class="adm-saved" id="ly-saved"></span>
      <button class="btn btn--primary" type="button" id="ly-save">
        <span class="spinner btn__spinner" aria-hidden="true"></span><span>Simpan</span>
      </button>
    </div>
  </section>

  <!-- WhatsApp otomatis lewat Fonnte (token di environment FONNTE_TOKEN, lihat includes/fonnte.php) -->
  <section class="card fbu wa-card" aria-labelledby="wa-title">
    <div class="card__head">
      <div>
        <h2 class="card__title" id="wa-title">WhatsApp (Fonnte)</h2>
        <p class="card__sub">Kirim pesan WhatsApp otomatis dari nomor yang disambungkan di Fonnte.</p>
      </div>
      <span class="wa-status" id="wa-status">Memeriksa…</span>
    </div>
    <div class="wa-info" id="wa-info"></div>
    <form class="adm-form wa-test" id="wa-form" novalidate hidden>
      <div class="field">
        <label class="field__label" for="wa-group">Kirim pesan tes ke</label>
        <div class="wa-to">
          <select class="input" id="wa-group">
            <option value="">Nomor WhatsApp…</option>
          </select>
          <button class="btn btn--secondary" type="button" id="wa-groups-load">Muat grup</button>
        </div>
      </div>
      <div class="field" id="wa-target-field">
        <label class="field__label" for="wa-target">Nomor tujuan</label>
        <input class="input" id="wa-target" inputmode="tel" maxlength="20" placeholder="mis. 081234567890">
      </div>
      <div class="field">
        <label class="field__label" for="wa-msg">Isi pesan</label>
        <textarea class="input" id="wa-msg" rows="2" maxlength="1000" placeholder="Kosong = pesan tes bawaan"></textarea>
      </div>
      <div id="wa-error" hidden></div>
      <div class="modal__actions" style="justify-content:space-between;align-items:center">
        <span class="adm-saved" id="wa-ok"></span>
        <button class="btn btn--primary" type="submit" id="wa-send"><span class="spinner btn__spinner" aria-hidden="true"></span><span>Kirim pesan tes</span></button>
      </div>
    </form>
  </section>
</div>

<section class="card card--flush fbu" id="pengumuman" aria-labelledby="pg-title">
  <div class="card__head card__head--pad">
    <div>
      <h2 class="card__title" id="pg-title">Pengumuman</h2>
      <p class="card__sub">Tampil di kartu "Info dari Admin" pada Beranda karyawan &amp; anak magang.</p>
    </div>
    <button class="btn btn--primary" type="button" id="pg-add">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>Tambah</span>
    </button>
  </div>
  <div class="seg seg--count pg-tabs" role="tablist" aria-label="Filter status pengumuman" id="pg-tabs" data-tabs-content="#pg-body">
  <button type="button" class="seg__btn is-active" role="tab" aria-selected="true" data-status="semua">Semua <small class="num" data-count="semua">0</small></button>
  <button type="button" class="seg__btn" role="tab" aria-selected="false" data-status="aktif">Aktif <small class="num" data-count="aktif">0</small></button>
  <button type="button" class="seg__btn" role="tab" aria-selected="false" data-status="terjadwal">Terjadwal <small class="num" data-count="terjadwal">0</small></button>
  <button type="button" class="seg__btn" role="tab" aria-selected="false" data-status="berakhir">Berakhir <small class="num" data-count="berakhir">0</small></button>
</div>

<div id="pg-error" hidden style="padding:0 20px 12px"></div>

<div class="table-wrap">
    <table class="table">
      <thead>
        <tr><th>Judul</th><th>Target</th><th>Periode tampil</th><th>Status</th><th style="width:170px"><span class="sr-only">Aksi</span></th></tr>
      </thead>
      <tbody id="pg-body"><tr><td colspan="5" class="empty">Memuat…</td></tr></tbody>
    </table>
  </div>
  <p class="footnote pg-foot">Beranda menampilkan maksimal <?= PENGUMUMAN_BERANDA ?> pengumuman aktif (penting dulu, lalu terbaru) — sisanya lewat tombol "Lihat semua".</p>
</section>

<section class="card fbu lk-section" id="lokasi" aria-labelledby="lk-title">
  <div class="card__head">
    <div>
      <h2 class="card__title" id="lk-title">Lokasi Absen</h2>
      <p class="card__sub">Anak magang hanya bisa absen di dekat kantor aktif. Server memilih kantor terdekat secara otomatis — intern tidak memilih kantor.</p>
    </div>
    <button class="btn btn--primary" type="button" id="lk-add">
      <span class="spinner btn__spinner" aria-hidden="true"></span>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>Tambah kantor</span>
    </button>
  </div>

  <form class="lk-rule" id="lk-rule" novalidate>
    <div>
      <p class="lk-rule__title">Aturan anak magang</p>
      <p class="card__sub">Absen hanya sah bila jarak ke kantor terdekat ≤ radius. Akurasi GPS lebih dari ±50 m diminta coba lagi.</p>
    </div>
    <div class="lk-rule__field">
      <label class="field__label" for="lk-radius">Radius (m)</label>
      <input class="input num" id="lk-radius" type="number" inputmode="numeric" min="50" max="300" step="5" value="100">
    </div>
    <button class="btn btn--secondary" type="submit" id="lk-radius-save"><span class="spinner btn__spinner" aria-hidden="true"></span><span>Simpan radius</span></button>
    <div id="lk-rule-error" class="lk-rule__err" hidden></div>
  </form>

  <div id="lk-error" hidden></div>
  <div class="lk-list" id="lk-list"><p class="empty">Memuat…</p></div>
</section>

</div>

<div class="ptabs-panel" id="tab-harga-alat" role="tabpanel" aria-labelledby="tabbtn-harga-alat"<?= $tab === 'harga-alat' ? '' : ' hidden' ?>>
<div class="eq-bar fbu">
  <p class="page-head__sub eq-bar__meta" id="eq-updated">&nbsp;</p>
  <div class="page-head__actions">
    <label class="search">
      <span class="sr-only">Cari alat</span>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input class="input" type="search" id="eq-search" name="q_eqp_4b8" placeholder="Cari alat…"
             autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-form-type="other" data-noac readonly>
    </label>
    <button class="btn btn--primary" type="button" id="eq-add">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
      Tambah Alat
    </button>
  </div>
</div>

<div class="seg seg-filter fbu" id="eq-chips" role="group" aria-label="Filter kategori"></div>

<section class="card card--flush fbu">
  <div class="table-wrap eq-scroll">
    <table class="table eq-table">
      <thead>
        <tr>
          <th>Nama Alat</th>
          <th>Kategori</th>
          <th class="r">Harga Normal / 24 jam</th>
          <th class="r">Diskon 30%</th>
          <th class="r">Diskon 50%</th>
        </tr>
      </thead>
      <tbody id="eq-body">
        <tr><td colspan="5" class="empty">Memuat…</td></tr>
      </tbody>
    </table>
  </div>
</section>

<p class="footnote fbu">Harga sewa per 24 jam · Diskon 30% = bayar 70% dari harga normal · Diskon 50% = bayar setengah harga.</p>
</div>

<!-- Tab Rekanan Rental: price list alat dari rental rekanan (bukan Inventaris). api/rental.php, assets/js/rental.js -->
<div class="ptabs-panel" id="tab-rekanan-rental" role="tabpanel" aria-labelledby="tabbtn-rekanan-rental"<?= $tab === 'rekanan-rental' ? '' : ' hidden' ?>>
<div class="eq-bar fbu">
  <div class="seg seg--count" role="tablist" aria-label="Rekanan rental" id="rr-tabs"></div>
  <button class="btn btn--secondary" type="button" id="rr-add-rek">
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
    Tambah Rekanan
  </button>
</div>

<div id="rr-error" hidden></div>

<section class="card card--flush fbu" id="rr-card" hidden>
  <div class="card__head rr-head">
    <div>
      <h2 class="card__title" id="rr-title"></h2>
      <p class="card__sub" id="rr-sub">&nbsp;</p>
    </div>
    <div class="page-head__actions">
      <label class="search">
        <span class="sr-only">Cari alat</span>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input class="input" type="search" id="rr-search" name="q_rr_5c2" placeholder="Cari alat…"
               autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-form-type="other" data-noac readonly>
      </label>
      <button class="btn btn--secondary" type="button" id="rr-edit-rek">Ubah / Hapus Rekanan</button>
      <button class="btn btn--primary" type="button" id="rr-to-eq" hidden>Ubah di Harga Alat</button>
      <button class="btn btn--primary" type="button" id="rr-add">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
        Tambah Alat
      </button>
    </div>
  </div>
  <div class="seg seg-filter rr-chips" id="rr-chips" role="group" aria-label="Filter kategori"></div>
  <div class="table-wrap eq-scroll">
    <table class="table eq-table rr-table">
      <thead>
        <tr>
          <th>Alat</th>
          <th>Kategori</th>
          <th class="r" id="rr-th1">8 Jam</th>
          <th class="r" id="rr-th2">12 Jam</th>
          <th class="r" id="rr-th3">24 Jam</th>
          <th class="r" id="rr-th4" hidden>Diskon</th>
        </tr>
      </thead>
      <tbody id="rr-body"><tr><td colspan="5" class="empty">Memuat…</td></tr></tbody>
    </table>
  </div>
</section>

<section class="card inv-empty fbu" id="rr-empty" hidden>
  <h2 class="inv-empty__title">Belum ada rekanan rental</h2>
  <p class="inv-empty__text">Tambahkan rental rekanan dulu, lalu isi daftar alat &amp; harga sewanya.</p>
</section>

<p class="footnote fbu">Omah Visual = harga sewa milik sendiri (data tab Harga Alat). Rekanan lain = price list rental rekanan — terpisah dari Inventaris. Klik baris rekanan untuk mengubah.</p>
</div>

<div class="ptabs-panel" id="tab-log-aktif" role="tabpanel" aria-labelledby="tabbtn-log-aktif"<?= $tab === 'log-aktif' ? '' : ' hidden' ?>>
<section class="card card--flush fbu" aria-labelledby="la-title">
  <div class="card__head card__head--pad">
    <div>
      <h2 class="card__title" id="la-title">Log Aktif Admin</h2>
      <p class="card__sub">Lama tiap Admin aktif membuka aplikasi per hari (tab terbuka &amp; ada gerakan/ketikan dalam <?= AKTIF_DIAM_MENIT ?> menit terakhir). Jeda lebih dari <?= AKTIF_JEDA_DETIK ?> detik = sesi baru.</p>
    </div>
  </div>
  <?php if ($aaAdmins): ?>
  <div class="la-sum">
    <?php foreach ($aaAdmins as $a): ?>
      <a class="la-sum__item<?= $aaAdmin === (int)$a['id'] ? ' is-on' : '' ?>" href="pengaturan.php?tab=log-aktif<?= $aaAdmin === (int)$a['id'] ? '' : '&amp;admin=' . (int)$a['id'] ?>">
        <b><?= e($a['name']) ?></b>
        <span class="num">7 hari: <?= e(aktif_durasi($aa7[$a['id']] ?? 0)) ?></span>
        <span class="num muted">30 hari: <?= e(aktif_durasi($aa30[$a['id']] ?? 0)) ?></span>
      </a>
    <?php endforeach; ?>
  </div>
  <?php endif; ?>
  <?php if ($aaErr): ?><p class="empty" role="alert"><?= e($aaErr) ?></p><?php endif; ?>
  <div class="table-wrap">
    <table class="table ll-table">
      <thead><tr><th>Tanggal</th><th>Admin</th><th>Mulai</th><th>Terakhir</th><th class="r">Total aktif</th><th class="r">Sesi</th></tr></thead>
      <tbody>
      <?php if (!$aaRows): ?>
        <tr><td colspan="6" class="empty">Belum ada catatan aktif Admin.</td></tr>
      <?php endif; ?>
      <?php foreach ($aaRows as $r): ?>
        <tr>
          <td class="ll-nowrap"><?= e(log_tanggal($r['tanggal'])) ?></td>
          <td><b><?= e($r['name']) ?></b></td>
          <td class="num"><?= e(substr((string)$r['mulai'], 11, 8)) ?></td>
          <td class="num"><?= e(substr((string)$r['terakhir'], 11, 8)) ?></td>
          <td class="r num"><b><?= e(aktif_durasi((int)$r['detik'])) ?></b></td>
          <td class="r num"><?= (int)$r['sesi'] ?></td>
        </tr>
      <?php endforeach; ?>
      </tbody>
    </table>
  </div>
  <p class="footnote ll-foot">Menampilkan <?= AKTIF_LOG_TAMPIL ?> catatan terbaru<?= $aaAdmin ? ' untuk satu Admin · <a href="pengaturan.php?tab=log-aktif">tampilkan semua</a>' : '' ?>. Catatan lebih dari <?= AKTIF_LOG_HARI ?> hari dihapus otomatis.</p>
</section>
</div>

<?php if ($isSuper): ?>
<!-- Tab Akses Admin (khusus Super Admin): matikan fitur per Admin (includes/fitur.php, api/aksesadmin.php, assets/js/akses-admin.js) -->
<?php
// ---------- Tab Notifikasi HP ----------
$nhList = array_map(fn($r) => $r + ['grup' => nh_grup($r), 'on' => (int)$r['n'] > 0], $nhRows);
usort($nhList, fn($a, $b) => [array_search($a['grup'], NH_GRUP, true), mb_strtolower($a['name'])] <=> [array_search($b['grup'], NH_GRUP, true), mb_strtolower($b['name'])]);
$nhOn = count(array_filter($nhList, fn($r) => $r['on']));
$nhAll = count($nhList);
$nhPct = $nhAll ? (int)round($nhOn / $nhAll * 100) : 0;
?>
<div class="ptabs-panel" id="tab-notif-hp" role="tabpanel" aria-labelledby="tabbtn-notif-hp"<?= $tab === 'notif-hp' ? '' : ' hidden' ?>>
<section class="card card--flush fbu nh" aria-labelledby="nh-title" data-me="<?= (int)$user['id'] ?>">
  <div class="card__head card__head--pad">
    <div>
      <h2 class="card__title" id="nh-title">Notifikasi HP</h2>
      <p class="card__sub">Siapa yang sudah mengaktifkan notifikasi di HP atau laptop. Yang belum tetap menerima pesan di lonceng, tapi tidak muncul di layar HP.</p>
    </div>
  </div>
  <?php if ($nhErr): ?><p class="empty" role="alert"><?= e($nhErr) ?></p><?php else: ?>
  <div class="nh-sum">
    <div class="nh-sum__num"><b class="num"><?= $nhOn ?></b><span class="num">/ <?= $nhAll ?> orang sudah aktif</span></div>
    <div class="nh-bar" role="progressbar" aria-valuenow="<?= $nhPct ?>" aria-valuemin="0" aria-valuemax="100" aria-label="Persentase sudah aktif"><i style="width:<?= $nhPct ?>%"></i></div>
    <?php if ($nhAll - $nhOn > 0): ?>
    <button type="button" class="btn btn--secondary nh-ingat" id="nh-ingat"
            data-ids="<?= e(implode(',', array_map(fn($r) => (int)$r['id'], array_filter($nhList, fn($r) => !$r['on'] && (int)$r['id'] !== (int)$user['id'])))) ?>">
      <i class="ri-notification-badge-line" aria-hidden="true"></i><span>Ingatkan yang belum</span>
    </button>
    <?php endif; ?>
  </div>
  <div class="nh-tools">
    <div class="seg seg--count" role="tablist" aria-label="Filter status" id="nh-filter">
      <button type="button" class="seg__btn" role="tab" data-f="semua" aria-selected="true">Semua <small class="num"><?= $nhAll ?></small></button>
      <button type="button" class="seg__btn" role="tab" data-f="on" aria-selected="false" tabindex="-1">Aktif <small class="num"><?= $nhOn ?></small></button>
      <button type="button" class="seg__btn" role="tab" data-f="off" aria-selected="false" tabindex="-1">Belum <small class="num"><?= $nhAll - $nhOn ?></small></button>
    </div>
    <label class="search nh-search">
      <span class="sr-only">Cari nama</span>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input class="input" type="search" id="nh-q" placeholder="Cari nama…" autocomplete="off" data-form-type="other">
    </label>
  </div>
  <div class="nh-list" id="nh-list">
    <?php $g = null; foreach ($nhList as $r):
      if ($r['grup'] !== $g): $g = $r['grup'];
        $gOn = count(array_filter($nhList, fn($x) => $x['grup'] === $g && $x['on']));
        $gAll = count(array_filter($nhList, fn($x) => $x['grup'] === $g)); ?>
      <div class="nh-grp" data-grp><span><?= e($g) ?></span><span class="num"><?= $gOn ?>/<?= $gAll ?> aktif</span></div>
    <?php endif;
      $dev = $r['on'] ? nh_perangkat($r['uas']) : [];
      $words = preg_split('/\s+/', trim((string)$r['name']));
      $ini = mb_strtoupper(mb_substr($words[0] ?? '?', 0, 1) . (isset($words[1]) ? mb_substr($words[1], 0, 1) : '')); ?>
      <div class="nh-row<?= $r['on'] ? ' is-on' : '' ?>" data-on="<?= $r['on'] ? 1 : 0 ?>" data-name="<?= e(mb_strtolower($r['name'])) ?>">
        <span class="nh-av" aria-hidden="true"><?= e($ini) ?></span>
        <div class="nh-main">
          <b><?= e($r['name']) ?><?= (int)$r['id'] === (int)$user['id'] ? ' <em class="nh-me">Anda</em>' : '' ?></b>
          <small><?php if ($r['on']): ?>
            <?= e(implode(' · ', $dev)) ?><?= (int)$r['n'] > 1 ? ' (' . (int)$r['n'] . ' perangkat)' : '' ?>
            · <?= $r['ok_at'] ? 'terakhir masuk ' . e(nh_waktu($r['ok_at'])) : 'aktif sejak ' . e(nh_waktu($r['dibuat'])) ?>
          <?php else: ?>Belum diaktifkan<?php endif; ?></small>
        </div>
        <span class="nh-st"><i aria-hidden="true"></i><?= $r['on'] ? 'Aktif' : 'Belum' ?></span>
      </div>
    <?php endforeach; ?>
    <p class="nh-empty" id="nh-empty" hidden>Tidak ada nama yang cocok.</p>
  </div>
  <p class="nh-tip">Cara mengaktifkan: buka aplikasi → ketuk lonceng → <b>Aktifkan suara &amp; notifikasi HP</b> → izinkan.
    iPhone: buka di Safari → Bagikan → <b>Tambah ke Layar Utama</b>, buka dari ikon itu, lalu aktifkan.</p>
  <?php endif; ?>
</section>
</div>

<div class="ptabs-panel" id="tab-akses" role="tabpanel" aria-labelledby="tabbtn-akses"<?= $tab === 'akses' ? '' : ' hidden' ?>>
  <section class="card fbu" aria-labelledby="ax-title">
    <div class="card__head">
      <div>
        <h2 class="card__title" id="ax-title">Akses Admin</h2>
        <p class="card__sub">Hilangkan centang untuk mematikan fitur bagi Admin itu: menunya hilang dan halamannya tertutup. Anda (Super Admin) selalu bisa membuka semua fitur.</p>
      </div>
    </div>
    <?php if ($axErr): ?><p class="empty" role="alert"><?= e($axErr) ?></p>
    <?php elseif (!$axAdmins): ?><p class="empty">Belum ada akun Admin lain.</p>
    <?php else: ?>
    <div class="ax-list">
      <?php foreach ($axAdmins as $a): $off = fitur_off_parse($a['fitur_off']); $sandi = sandi_decrypt($a['password_enc']); ?>
      <form class="ax-admin" data-id="<?= (int)$a['id'] ?>" novalidate>
        <div class="ax-admin__head">
          <strong><?= e($a['name']) ?></strong>
          <?php if (!$a['aktif']): ?><span class="muted">· nonaktif</span><?php endif; ?>
          <span class="ax-admin__count muted" data-count><?= count(FITUR_ADMIN) - count($off) ?>/<?= count(FITUR_ADMIN) ?> fitur aktif</span>
        </div>
        <!-- ID login & kata sandi (salinan terenkripsi, includes/sandi.php) -->
        <dl class="ax-cred">
          <div><dt>ID (email)</dt><dd><code><?= e($a['email']) ?></code></dd></div>
          <div><dt>Kata sandi</dt><dd>
            <?php if ($sandi !== null): ?><code data-sandi><?= e($sandi) ?></code>
            <?php else: ?><span class="muted" data-sandi>Belum tersimpan — isi sandi baru di samping, atau otomatis tercatat saat ia login berikutnya</span><?php endif; ?>
          </dd></div>
          <div class="ax-cred__set">
            <input class="input" type="text" data-newpass placeholder="Sandi baru (min. 8)" maxlength="72" autocomplete="off" spellcheck="false" data-lpignore="true">
            <button class="btn btn--secondary btn--sm" type="button" data-setpass><span class="spinner btn__spinner" aria-hidden="true"></span><span>Ganti sandi</span></button>
          </div>
        </dl>
        <div class="ax-grid">
          <?php foreach (FITUR_ADMIN as $key => [$label]): ?>
          <label class="ax-item"><input type="checkbox" name="fitur" value="<?= e($key) ?>"<?= in_array($key, $off, true) ? '' : ' checked' ?>> <span><?= e($label) ?></span></label>
          <?php endforeach; ?>
        </div>
        <div class="ax-admin__foot">
          <button class="btn btn--secondary btn--sm" type="button" data-all>Aktifkan semua</button>
          <button class="btn btn--primary btn--sm" type="submit"><span class="spinner btn__spinner" aria-hidden="true"></span><span>Simpan</span></button>
        </div>
      </form>
      <?php endforeach; ?>
    </div>
    <?php endif; ?>
  </section>
</div>
<?php endif; ?>

<?php if ($isSuper): ?>
<!-- Tab Buku Kas (khusus Super Admin): tutup buku → buku kas baru mulai Rp 0; catatan lama jadi arsip (assets/js/buku-kas.js) -->
<div class="ptabs-panel" id="tab-buku-kas" role="tabpanel" aria-labelledby="tabbtn-buku-kas"<?= $tab === 'buku-kas' ? '' : ' hidden' ?>>
  <section class="card fbu" aria-labelledby="bk-title">
    <div class="card__head">
      <div>
        <h2 class="card__title" id="bk-title">Buku Kas</h2>
        <p class="card__sub">Tutup buku = Laporan Keuangan mulai lagi dari Rp 0 (saldo, uang masuk &amp; uang keluar), seperti baru buka usaha.
          Tidak ada yang dihapus: semua transaksi &amp; catatan sebelumnya tetap tersimpan sebagai arsip dan bisa dibuka di sini.</p>
      </div>
      <?php if (!$bkErr): ?>
      <button class="btn btn--primary" type="button" id="bk-tutup" data-next="<?= e(sprintf('v.%02d', count($bkList) + 1)) ?>" data-now="<?= e($bkList[0]['label'] ?? 'v.01') ?>">
        Tutup buku &amp; mulai dari Rp 0
      </button>
      <?php endif; ?>
    </div>
    <?php if ($bkErr): ?><p class="empty" role="alert"><?= e($bkErr) ?></p>
    <?php else: ?>
    <ul class="bk-list">
      <?php foreach ($bkList as $b): $st = $bkStat[$b['versi']] ?? ['n' => 0, 'saldo' => 0]; ?>
      <li class="bk-item<?= $b['aktif'] ? ' is-aktif' : '' ?>">
        <div>
          <strong>Buku <?= e($b['label']) ?></strong>
          <span class="badge<?= $b['aktif'] ? '' : ' badge--muted' ?>"><?= $b['aktif'] ? 'Aktif' : 'Arsip' ?></span>
          <p class="muted"><?= $b['mulai'] ? 'Mulai ' . e(date('j', strtotime($b['mulai'])) . ' ' . LOG_BLN[(int)date('n', strtotime($b['mulai'])) - 1] . ' ' . date('Y · H.i', strtotime($b['mulai']))) : 'Awal pencatatan' ?>
            · <span class="num"><?= $st['n'] ?></span> catatan · saldo <span class="num"><?= $st['saldo'] < 0 ? '− ' : '' ?>Rp <?= number_format(abs($st['saldo']), 0, ',', '.') ?></span></p>
        </div>
        <a class="btn btn--secondary btn--sm" href="laporan.php<?= $b['aktif'] ? '' : '?bulan=0&buku=' . $b['versi'] ?>">Buka di Laporan</a>
      </li>
      <?php endforeach; ?>
    </ul>
    <?php endif; ?>
  </section>
</div>
<?php endif; ?>

<!-- Modal tambah / edit alat -->
<dialog class="modal" id="eq-modal" aria-labelledby="eq-modal-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="eq-modal-title">Tambah Alat</span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
  </div>
  <form class="window__body" id="eq-form" novalidate autocomplete="off" data-form-type="other">
    <input type="hidden" name="id">
    <div class="field">
      <label class="field__label" for="eq-name">Nama alat</label>
      <input class="input" id="eq-name" name="name" maxlength="150" required>
    </div>
    <div class="field">
      <label class="field__label" for="eq-category">Kategori</label>
      <select class="input" id="eq-category" name="category" required>
        <?php foreach (EQUIPMENT_CATEGORIES as $c): ?>
          <option value="<?= e($c) ?>"><?= e($c) ?></option>
        <?php endforeach; ?>
      </select>
    </div>
    <div class="field">
      <label class="field__label" for="eq-unit">Jumlah unit</label>
      <input class="input num" id="eq-unit" name="unit" type="number" min="0" max="9999" inputmode="numeric" value="1">
    </div>
    <div class="field">
      <label class="field__label" for="eq-price">Harga normal / 24 jam (Rp)</label>
      <input class="input input--money" id="eq-price" name="price_normal" placeholder="0">
    </div>
    <div id="eq-error" hidden></div>
    <div class="modal__actions">
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="eq-save">
        <span class="spinner btn__spinner" aria-hidden="true"></span>
        <span>Simpan</span>
      </button>
    </div>
  </form>
</dialog>

<!-- Modal rekanan rental: tambah / ganti nama / hapus -->
<dialog class="modal" id="rr-rek-modal" aria-labelledby="rr-rek-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="rr-rek-title">Tambah Rekanan</span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
  </div>
  <form class="window__body" id="rr-rek-form" novalidate autocomplete="off" data-form-type="other">
    <input type="hidden" name="id">
    <div class="field">
      <label class="field__label" for="rr-rek-nama">Nama rental rekanan</label>
      <input class="input" id="rr-rek-nama" name="nama" maxlength="80" required placeholder="mis. Smartpro" data-lpignore="true">
    </div>
    <div class="field">
      <label class="field__label" for="rr-rek-diskon">Diskon (%) <span class="muted">(opsional)</span></label>
      <input class="input num" id="rr-rek-diskon" name="diskon" type="number" inputmode="numeric" min="1" max="99" placeholder="mis. 30">
      <p class="field__hint">Tampil sebagai kolom harga setelah diskon, dihitung dari harga 24 jam.</p>
    </div>
    <div id="rr-rek-err" hidden></div>
    <div class="modal__actions">
      <button class="btn btn--danger-ghost rr-del" type="button" id="rr-rek-del" hidden>Hapus rekanan</button>
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="rr-rek-save">
        <span class="spinner btn__spinner" aria-hidden="true"></span><span>Simpan</span>
      </button>
    </div>
  </form>
</dialog>

<!-- Modal alat rental: tambah / ubah / hapus -->
<dialog class="modal" id="rr-modal" aria-labelledby="rr-modal-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="rr-modal-title">Tambah Alat</span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
  </div>
  <form class="window__body" id="rr-form" novalidate autocomplete="off" data-form-type="other">
    <input type="hidden" name="id">
    <div class="field">
      <label class="field__label" for="rr-nama">Nama alat</label>
      <input class="input" id="rr-nama" name="nama" maxlength="160" required data-lpignore="true">
    </div>
    <div class="grid2">
      <div class="field">
        <label class="field__label" for="rr-rekanan">Rekanan</label>
        <select class="input" id="rr-rekanan" name="rekanan_id"></select>
      </div>
      <div class="field">
        <label class="field__label" for="rr-kategori">Kategori</label>
        <input class="input" id="rr-kategori" name="kategori" maxlength="50" list="rr-kategori-list" placeholder="mis. Lensa" data-lpignore="true">
        <datalist id="rr-kategori-list"></datalist>
      </div>
    </div>
    <div class="rr-harga">
      <div class="field">
        <label class="field__label" for="rr-h8">8 jam</label>
        <input class="input input--money" id="rr-h8" name="harga_8" placeholder="—">
      </div>
      <div class="field">
        <label class="field__label" for="rr-h12">12 jam</label>
        <input class="input input--money" id="rr-h12" name="harga_12" placeholder="—">
      </div>
      <div class="field">
        <label class="field__label" for="rr-h24">24 jam</label>
        <input class="input input--money" id="rr-h24" name="harga_24" placeholder="—">
      </div>
    </div>
    <div class="field">
      <label class="field__label" for="rr-catatan">Catatan <span class="muted">(opsional)</span></label>
      <input class="input" id="rr-catatan" name="catatan" maxlength="300" placeholder="mis. termasuk baterai + strap + tas" data-lpignore="true">
    </div>
    <div id="rr-err" hidden></div>
    <div class="modal__actions">
      <button class="btn btn--danger-ghost rr-del" type="button" id="rr-del" hidden>Hapus alat</button>
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="rr-save">
        <span class="spinner btn__spinner" aria-hidden="true"></span><span>Simpan</span>
      </button>
    </div>
  </form>
</dialog>

<dialog class="modal" id="tf-modal" aria-labelledby="tf-modal-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="tf-modal-title">Tambah Tarif</span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
  </div>
  <form class="window__body adm-form" id="tf-form" novalidate autocomplete="off" data-form-type="other">
    <input type="hidden" name="tid">
    <p class="card__sub" id="tf-form-tipe"></p>
    <div class="field">
      <label class="field__label" for="tf-nama">Nama output</label>
      <input class="input" id="tf-nama" name="nama" maxlength="80" placeholder="mis. TAKE VIDIO" required>
    </div>
    <div class="grid2">
      <div class="field">
        <label class="field__label" for="tf-fee">Fee (Rp)</label>
        <input class="input input--money" id="tf-fee" name="fee_per_hari" placeholder="0" required>
      </div>
      <div class="field">
        <label class="field__label" for="tf-satuan">Satuan</label>
        <select class="input" id="tf-satuan" name="satuan">
          <option value="hari">Per hari</option>
          <option value="project">Per project</option>
          <option value="jam">Per jam</option>
        </select>
      </div>
    </div>
    <label class="check" for="tf-aktif">
      <input type="checkbox" id="tf-aktif" name="aktif" checked>
      <span>Aktif (bisa dipilih karyawan)</span>
    </label>
    <div id="tf-form-error" hidden></div>
    <div class="modal__actions">
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="tf-save">
        <span class="spinner btn__spinner" aria-hidden="true"></span><span>Simpan</span>
      </button>
    </div>
  </form>
</dialog>
<dialog class="modal modal--wide" id="pg-modal" aria-labelledby="pg-modal-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="pg-modal-title">Tambah Pengumuman</span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
  </div>
  <div class="window__body pg-editor">
    <form class="adm-form" id="pg-form" novalidate autocomplete="off">
      <input type="hidden" name="id">
      <div class="field">
        <label class="field__label" for="pg-judul">Judul</label>
        <input class="input" id="pg-judul" name="judul" maxlength="<?= PENGUMUMAN_JUDUL_MAKS ?>" required placeholder="mis. Briefing crew Festival Musik">
        <p class="field__hint pg-count"><span data-count-for="judul">0</span>/<?= PENGUMUMAN_JUDUL_MAKS ?></p>
      </div>
      <div class="field">
        <label class="field__label" for="pg-isi">Isi</label>
        <textarea class="input" id="pg-isi" name="isi" rows="4" maxlength="<?= PENGUMUMAN_ISI_MAKS ?>" required
                  placeholder="mis. Kumpul di kantor Jumat 19.00, bawa baterai cadangan."></textarea>
        <p class="field__hint pg-count"><span data-count-for="isi">0</span>/<?= PENGUMUMAN_ISI_MAKS ?></p>
      </div>
      <div class="field">
        <label class="field__label" for="pg-target">Tampilkan ke</label>
        <select class="input" id="pg-target" name="target">
          <?php foreach (PENGUMUMAN_TARGET as $v => $l): ?><option value="<?= e($v) ?>"><?= e($l) ?></option><?php endforeach; ?>
        </select>
      </div>
      <label class="check" for="pg-penting">
        <input type="checkbox" id="pg-penting" name="penting">
        <span>Tandai penting — tampil paling atas dengan border tegas</span>
      </label>
      <div class="grid2">
        <div class="field">
          <label class="field__label" for="pg-mulai">Tampil mulai</label>
          <input class="input" id="pg-mulai" name="tampil_mulai" type="datetime-local" required>
        </div>
        <div class="field">
          <label class="field__label" for="pg-sampai">Tampil sampai <span class="muted">(opsional)</span></label>
          <input class="input" id="pg-sampai" name="tampil_sampai" type="datetime-local">
          <p class="field__hint">Kosong = tanpa batas.</p>
        </div>
      </div>
      <div id="pg-form-error" hidden></div>
      <div class="modal__actions">
        <button class="btn btn--secondary" type="button" data-close>Batal</button>
        <button class="btn btn--primary" type="submit" id="pg-save">
          <span class="spinner btn__spinner" aria-hidden="true"></span><span>Simpan</span>
        </button>
      </div>
    </form>

    <aside class="pg-preview" aria-label="Preview di Beranda">
      <p class="pg-preview__label">Preview di Beranda</p>
      <section class="card kb-info">
        <div class="card__head">
          <h3 class="card__title">Info dari Admin</h3>
          <?= MH_TOA ?>
        </div>
        <ul class="pg-list" id="pg-preview-list"></ul>
      </section>
      <p class="field__hint" id="pg-preview-who"></p>
    </aside>
  </div>
</dialog>

<?php layout_end(array_merge(['pengaturan.js', 'notif-hp.js', 'lokasi-absen.js', 'pengumuman.js', 'harga-alat.js', 'rental.js'], $isSuper ? ['akses-admin.js', 'buku-kas.js'] : []), ['target' => PENGUMUMAN_TARGET]); ?>
