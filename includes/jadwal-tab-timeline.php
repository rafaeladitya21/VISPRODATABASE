<?php /* Tab "Timeline Crew" di halaman Jadwal (jadwal.php?tab=timeline) — dipindah dari timeline.php; JS: assets/js/timeline.js */ ?>

<div class="ct-bar fbu">
  <div class="sc-nav">
    <button class="btn-icon sc-nav__btn" type="button" id="ct-prev" aria-label="Sebelumnya">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>
    </button>
    <h2 class="sc-nav__title" id="ct-title" aria-live="polite">&nbsp;</h2>
    <button class="btn-icon sc-nav__btn" type="button" id="ct-next" aria-label="Berikutnya">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
    </button>
    <button class="btn btn--secondary sc-today" type="button" id="ct-today">Hari ini</button>
  </div>
  <div class="ct-tools">
    <div class="seg" role="group" aria-label="Rentang" id="ct-range" data-tabs-content="#ct-scroll">
      <button type="button" class="seg__btn" data-days="7">7 hari</button>
      <button type="button" class="seg__btn" data-days="14">14 hari</button>
      <button type="button" class="seg__btn" data-days="31">31 hari</button>
    </div>
    <select class="input tg-select" id="ct-tipe" aria-label="Filter tipe">
      <option value="">Semua crew</option><option value="admin">Admin</option><option value="inhouse">In-house</option><option value="freelance">Freelance</option><option value="intern">Intern</option>
    </select>
    <label class="check"><input type="checkbox" id="ct-busy"><span>Hanya yang ada jadwal</span></label>
  </div>
</div>

<ul class="sc-legend ct-legend fbu" aria-label="Keterangan">
  <li><i class="ct-key ct-key--job" aria-hidden="true"></i>Job (Confirmed / Selesai)</li>
  <li><i class="ct-key ct-key--draft" aria-hidden="true"></i>Job Draft</li>
  <li><i class="ct-key ct-key--task" aria-hidden="true"></i>Deadline tugas</li>
  <li><i class="ct-key ct-key--clash" aria-hidden="true"></i>2+ job di hari yang sama</li>
</ul>

<div id="ct-error" hidden></div>
<section class="card card--flush fbu ct-card">
  <div class="ct-scroll" id="ct-scroll"><p class="ak-empty">Memuat…</p></div>
</section>
<p class="footnote fbu" id="ct-note"></p>
