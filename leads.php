<?php
/**
 * Leads — CRM sederhana: calon klien dari kontak masuk sampai deal (data: api/leads.php).
 * Tampilan sederhana (2026-12-19): tab Follow-up / Deal / Ditolak, kartu dengan tombol langsung (WA, Deal, Tolak),
 * detail = ringkasan baca + tombol Ubah. Tab Pesan Web = isi form website (dulu menu Database Web, api/leadsweb.php).
 * URL: leads.php[?tab=web|deal|refusing][&lead=ID → buka detail]
 */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
require_once __DIR__ . '/includes/leads.php';
require __DIR__ . '/includes/layout.php';

function ld_icon(string $paths): string { return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' . $paths . '</svg>'; }
const L_PLUS   = '<path d="M12 5v14M5 12h14"/>';
const L_X      = '<path d="M18 6 6 18M6 6l12 12"/>';
const L_UPLOAD = '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>';

layout_start('Leads', 'leads');
?>
<header class="page-head fbu">
  <div>
    <h1 class="page-head__title">Leads</h1>
    <!-- Ringkasan satu baris: perlu follow-up · potensi · deal bulan ini -->
    <p class="page-head__sub lx-sum" id="lx-sum">Memuat…</p>
  </div>
  <div class="page-head__actions">
    <div class="lx-more">
      <button class="btn-icon lx-more__btn" type="button" id="lx-more" aria-haspopup="menu" aria-expanded="false" aria-label="Menu lainnya">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>
      </button>
      <div class="lx-menu" id="lx-menu" role="menu" hidden>
        <button type="button" role="menuitem" id="ld-import"><?= ld_icon(L_UPLOAD) ?>Import CSV</button>
      </div>
    </div>
    <button class="btn btn--primary" type="button" id="ld-add"><?= ld_icon(L_PLUS) ?>Tambah Lead</button>
  </div>
</header>

<div id="ld-error" hidden></div>

<!-- Tab tahapan -->
<div class="lx-tabs fbu" role="tablist" aria-label="Tahapan lead" id="lx-tabs">
  <button type="button" role="tab" class="lx-tab" data-tab="WEB" aria-selected="false" title="Pesan dari form Let's talk di visualproduction.id">Pesan Web <span class="lx-tab__n num" data-n="WEB">0</span></button>
  <button type="button" role="tab" class="lx-tab" data-tab="HOLD" aria-selected="true">Follow-up <span class="lx-tab__n num" data-n="HOLD">0</span></button>
  <button type="button" role="tab" class="lx-tab" data-tab="DEAL" aria-selected="false">Deal <span class="lx-tab__n num" data-n="DEAL">0</span></button>
  <button type="button" role="tab" class="lx-tab" data-tab="REFUSING" aria-selected="false">Ditolak <span class="lx-tab__n num" data-n="REFUSING">0</span></button>
</div>

<!-- Cari + filter (disembunyikan di tombol Filter) -->
<div class="lx-tools fbu">
  <label class="search lx-search">
    <span class="sr-only">Cari nama, perusahaan, atau layanan</span>
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
    <input class="input" type="search" id="ld-search" name="q_led_3m8" placeholder="Cari nama, perusahaan, layanan…"
           autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-form-type="other" data-noac readonly>
  </label>
  <button class="btn btn--secondary lx-filter-btn" type="button" id="lx-filter-btn" aria-expanded="false" aria-controls="lx-filter">
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>Filter<span class="lx-filter-n num" id="lx-filter-n" hidden></span>
  </button>
</div>
<div class="card lx-filter" id="lx-filter" hidden>
  <div class="lx-filter__row"><span class="lx-filter__lbl">Kategori</span><div class="seg ld-chips" id="ld-cat" role="group" aria-label="Filter kategori"></div></div>
  <div class="lx-filter__row"><span class="lx-filter__lbl">Sumber</span><div class="seg ld-chips" id="ld-srcf" role="group" aria-label="Filter sumber"></div></div>
  <div class="lx-filter__row">
    <span class="lx-filter__lbl">PIC</span>
    <select class="input lx-filter__sel" id="ld-pic" name="sel_pic_2c5" autocomplete="off" data-lpignore="true" data-form-type="other"><option value="">Semua PIC</option></select>
    <span class="lx-filter__lbl">Urutkan</span>
    <select class="input lx-filter__sel" id="lx-sort" name="sel_sort_4k1" autocomplete="off" data-lpignore="true" data-form-type="other">
      <option value="new">Terbaru masuk</option>
      <option value="value">Nilai terbesar</option>
      <option value="event">Event terdekat</option>
    </select>
    <button class="btn btn--secondary lx-filter__reset" type="button" id="lx-reset">Hapus filter</button>
  </div>
</div>

<!-- Daftar lead -->
<section class="lx-list fbu" id="lx-list" aria-live="polite" aria-label="Daftar lead"><p class="upc__empty">Memuat…</p></section>
<div class="sr-only" aria-live="polite" id="ld-live"></div>

<!-- Modal tambah lead: wajib nama, WA, layanan; sisanya di "Detail lainnya" -->
<dialog class="modal ld-modal" id="add-modal" aria-labelledby="add-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="add-title">Tambah Lead</span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup"><?= ld_icon(L_X) ?></button>
  </div>
  <form class="window__body" id="add-form" novalidate autocomplete="off" data-form-type="other">
    <div class="field">
      <label class="field__label" for="a-name">Nama client</label>
      <input class="input" id="a-name" name="client_name" maxlength="150" required aria-describedby="a-name-err" autocomplete="off" data-lpignore="true" data-form-type="other">
      <div class="field__msg" id="a-name-err" aria-live="polite"></div>
    </div>
    <div class="field">
      <label class="field__label" for="a-wa">No. WhatsApp</label>
      <input class="input" id="a-wa" name="whatsapp" type="tel" inputmode="tel" maxlength="30" placeholder="08123456789" required aria-describedby="a-wa-err" autocomplete="off" data-lpignore="true" data-form-type="other">
      <div class="field__msg" id="a-wa-err" aria-live="polite"></div>
    </div>
    <div class="field">
      <label class="field__label" for="a-services">Butuh layanan apa?</label>
      <input class="input" id="a-services" name="services" maxlength="160" placeholder="Livecam, Dokumentasi" required aria-describedby="a-services-err" autocomplete="off" data-lpignore="true" data-form-type="other">
      <div class="field__msg" id="a-services-err" aria-live="polite"></div>
    </div>
    <details class="lx-more-fields">
      <summary>Detail lainnya <small>(boleh dikosongkan)</small></summary>
      <div class="grid2">
        <div class="field">
          <label class="field__label" for="a-company">Perusahaan</label>
          <input class="input" id="a-company" name="company" maxlength="150" autocomplete="off" data-lpignore="true" data-form-type="other">
        </div>
        <div class="field">
          <label class="field__label" for="a-event">Perkiraan tgl event</label>
          <input class="input" id="a-event" name="event" maxlength="60" placeholder="22 November 2026 / Akhir November" autocomplete="off" data-lpignore="true" data-form-type="other">
        </div>
        <div class="field">
          <label class="field__label" for="a-value">Perkiraan nilai</label>
          <input class="input input--money" id="a-value" name="contract_value" placeholder="Rp 0">
        </div>
        <div class="field">
          <label class="field__label" for="a-source">Tahu dari mana?</label>
          <select class="input" id="a-source" name="source">
            <option value="">Pilih sumber…</option>
            <?php foreach (LEAD_SOURCES as $s): ?><option value="<?= $s ?>"><?= $s ?></option><?php endforeach; ?>
          </select>
        </div>
        <div class="field">
          <label class="field__label" for="a-date">Tgl leads masuk</label>
          <input class="input" id="a-date" name="lead_date" type="date">
        </div>
        <div class="field">
          <label class="field__label" for="a-pic">PIC</label>
          <input class="input" id="a-pic" name="pic" maxlength="60" value="<?= e($user['name']) ?>" autocomplete="off" data-lpignore="true" data-form-type="other">
        </div>
      </div>
      <fieldset class="field ld-fieldset">
        <legend class="field__label">Seberapa serius?</legend>
        <div class="seg ld-seg" role="radiogroup">
          <?php foreach (['HOT' => 'HOT · siap deal', 'WARM' => 'WARM · tertarik', 'COLD' => 'COLD · baru tanya'] as $c => $lbl): ?>
            <label class="seg__opt"><input type="radio" name="category" value="<?= $c ?>"><span><?= $lbl ?></span></label>
          <?php endforeach; ?>
        </div>
      </fieldset>
    </details>
    <div id="add-error" hidden></div>
    <div class="modal__actions">
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="add-save"><span class="spinner btn__spinner" aria-hidden="true"></span><span>Simpan</span></button>
    </div>
  </form>
</dialog>

<!-- Modal import CSV -->
<dialog class="modal ld-modal" id="imp-modal" aria-labelledby="imp-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="imp-title">Import CSV</span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup"><?= ld_icon(L_X) ?></button>
  </div>
  <div class="window__body">
    <p class="card__sub">Di Google Sheet: <strong>File → Download → Comma-separated values (.csv)</strong> pada sheet Leads, lalu pilih file di sini.
      Duplikat (nama client + perusahaan + tgl masuk sama) otomatis dilewati.</p>
    <label class="ld-drop" id="imp-drop">
      <input type="file" id="imp-file" accept=".csv,text/csv" class="sr-only">
      <?= ld_icon(L_UPLOAD) ?>
      <span id="imp-file-label"><strong>Pilih file CSV</strong> atau tarik ke sini</span>
    </label>
    <div id="imp-preview" aria-live="polite"></div>
    <div id="imp-error" hidden></div>
    <div class="modal__actions">
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="button" id="imp-save" disabled><span class="spinner btn__spinner" aria-hidden="true"></span><span id="imp-save-label">Simpan</span></button>
    </div>
  </div>
</dialog>

<!-- Panel detail -->
<div class="drawer" id="ld-drawer" hidden>
  <div class="drawer__backdrop" data-drawer-close></div>
  <aside class="drawer__panel ld-drawer" role="dialog" aria-modal="true" aria-labelledby="dl-name" tabindex="-1">
    <header class="drawer__head">
      <button class="btn-icon drawer__close" type="button" data-drawer-close aria-label="Tutup"><?= ld_icon(L_X) ?></button>
      <p class="drawer__meta" id="dl-meta"></p>
      <h2 class="drawer__name" id="dl-name"></h2>
      <p class="drawer__wa" id="dl-company"></p>
    </header>
    <div class="drawer__body" id="dl-body"></div>
  </aside>
</div>
<?php layout_end(['leads.js'], [
    'lead_sources' => LEAD_SOURCES, 'lead_categories' => LEAD_CATEGORIES, 'lead_stages' => LEAD_STAGES,
    'me' => $user['name'],
]); ?>
