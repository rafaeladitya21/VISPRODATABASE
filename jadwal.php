<?php
/**
 * Jadwal — satu halaman dengan 3 tab (menu Jadwal, Tugas & Deadline, Timeline Crew digabung):
 *   ?tab=jadwal   (bawaan) kalender bulanan + agenda harian — data dari transaksi (api/schedule.php)
 *                 URL: jadwal.php?year=2026&month=11&day=5[&view=list]
 *   ?tab=tugas    Tugas & Deadline — includes/jadwal-tab-tugas.php, assets/js/tugas.js (api/tugas.php)
 *   ?tab=timeline Timeline Crew — includes/jadwal-tab-timeline.php, assets/js/timeline.js (api/timeline.php)
 * Skrip tiap tab dimuat saat tab itu pertama dibuka (assets/js/jadwal-tabs.js). tugas.php & timeline.php
 * lama mengalihkan ke sini. Hanya Admin (area admin, sama seperti sebelumnya).
 */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
require __DIR__ . '/includes/layout.php';

const JADWAL_TABS = [
    'jadwal'   => ['Jadwal', 'Diambil otomatis dari transaksi · status Batal tidak ditampilkan'],
    'tugas'    => ['Tugas & Deadline', 'Pekerjaan sesudah event · karyawan yang mengerjakan diingatkan lewat WhatsApp H-1, hari H, dan saat terlambat'],
    'timeline' => ['Timeline Crew', 'Siapa sibuk kapan · job dari Production Plan (crew yang punya akun) + deadline Tugas'],
];
$tab = (string)($_GET['tab'] ?? 'jadwal');
if (!isset(JADWAL_TABS[$tab])) $tab = 'jadwal';
$hide = fn(string $t) => $t === $tab ? '' : ' hidden';

layout_start('Jadwal & Timeline Crew', 'jadwal');
?>
<header class="page-head fbu">
  <div>
    <h1 class="page-head__title">Jadwal &amp; Timeline Crew</h1>
    <p class="page-head__sub" id="jd-sub"><?= e(JADWAL_TABS[$tab][1]) ?></p>
  </div>
  <div class="page-head__actions" data-tab-actions="jadwal"<?= $hide('jadwal') ?>>
    <a class="btn btn--primary" id="sc-add" href="transaksi.php?new=1">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
      Tambah Jadwal
    </a>
  </div>
  <div class="page-head__actions" data-tab-actions="tugas"<?= $hide('tugas') ?>>
    <button class="btn btn--secondary" type="button" id="tg-remind">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>
      Pengingat WA
    </button>
  </div>
</header>

<div class="seg jd-tabs fbu" role="tablist" aria-label="Bagian jadwal" id="jd-tabs">
<?php foreach (JADWAL_TABS as $k => [$label]): ?>
  <button type="button" class="seg__btn<?= $k === $tab ? ' is-active' : '' ?>" role="tab" id="jd-tab-<?= $k ?>" data-tab="<?= $k ?>"
          aria-controls="tab-<?= $k ?>" aria-selected="<?= $k === $tab ? 'true' : 'false' ?>"><?= e($label) ?></button>
<?php endforeach; ?>
</div>

<div class="jd-pane" id="tab-jadwal" role="tabpanel" aria-labelledby="jd-tab-jadwal"<?= $hide('jadwal') ?>>

<!-- Toolbar -->
<div class="sc-bar fbu">
  <div class="sc-nav">
    <button class="btn-icon sc-nav__btn" type="button" id="sc-prev" aria-label="Bulan sebelumnya">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>
    </button>
    <h2 class="sc-nav__title" id="sc-title" aria-live="polite">&nbsp;</h2>
    <button class="btn-icon sc-nav__btn" type="button" id="sc-next" aria-label="Bulan berikutnya">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
    </button>
    <button class="btn btn--secondary sc-today" type="button" id="sc-today">Hari ini</button>
  </div>

  <ul class="sc-legend" aria-label="Keterangan">
    <li><i class="sc-legend__box sc-legend__box--solid" aria-hidden="true"></i>Confirmed</li>
    <li><i class="sc-legend__box sc-legend__box--dash" aria-hidden="true"></i>Draft</li>
    <li><svg class="icon sc-warn" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.2h.01"/></svg>Bentrok</li>
  </ul>

  <div class="seg" role="group" aria-label="Tampilan" id="sc-view" data-tabs-content="#sc-calendar, #sc-list">
    <button type="button" class="seg__btn is-active" data-view="calendar" aria-pressed="true">Kalender</button>
    <button type="button" class="seg__btn" data-view="list" aria-pressed="false">Daftar</button>
  </div>
</div>

<div id="sc-error" hidden></div>

<div class="sc-layout">
  <!-- Kiri: kalender / daftar -->
  <section class="card card--flush sc-main fbu" aria-label="Kalender">
    <div id="sc-calendar">
      <div class="cal__head" aria-hidden="true">
        <span>Sen</span><span>Sel</span><span>Rab</span><span>Kam</span><span>Jum</span><span class="is-weekend">Sab</span><span class="is-weekend">Min</span>
      </div>
      <div class="cal__grid" id="sc-grid" role="group" aria-label="Tanggal">
        <p class="empty">Memuat…</p>
      </div>
    </div>
    <div id="sc-list" class="sc-list" hidden></div>
  </section>

  <!-- Kanan: agenda tanggal terpilih -->
  <aside class="agenda fbu" aria-label="Agenda" aria-live="polite">
    <div class="agenda__head">
      <div>
        <p class="agenda__day" id="ag-day">&nbsp;</p>
        <h2 class="agenda__date" id="ag-date">&nbsp;</h2>
      </div>
      <span class="badge agenda__count num" id="ag-count">0 jadwal</span>
    </div>
    <div class="agenda__body" id="ag-body"></div>
  </aside>
</div>
</div>

<div class="jd-pane" id="tab-tugas" role="tabpanel" aria-labelledby="jd-tab-tugas"<?= $hide('tugas') ?>>
<?php require __DIR__ . '/includes/jadwal-tab-tugas.php'; ?>
</div>

<div class="jd-pane" id="tab-timeline" role="tabpanel" aria-labelledby="jd-tab-timeline"<?= $hide('timeline') ?>>
<?php require __DIR__ . '/includes/jadwal-tab-timeline.php'; ?>
</div>
<?php layout_end(['jadwal-tabs.js'], [
    'jadwal_tab' => $tab,
    'jadwal_sub' => array_map(fn($t) => $t[1], JADWAL_TABS),
    // Skrip per tab — dimuat saat tab pertama kali dibuka
    'jadwal_js'  => ['jadwal' => asset('assets/js/jadwal.js'), 'tugas' => asset('assets/js/tugas.js'), 'timeline' => asset('assets/js/timeline.js')],
]); ?>
