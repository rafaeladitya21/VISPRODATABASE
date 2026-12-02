<?php
/**
 * Transaksi › Runway — set up saldo awal kas.
 * Saldo awal disimpan sebagai catatan kas manual: masuk · kategori "Lain-lain" · keterangan "Saldo awal kas"
 * (satu catatan per buku; menyimpan lagi = mengubah catatan itu). Runway = saldo kas ÷ rata-rata pengeluaran
 * 3 bulan terakhir (rumus yang sama dengan kartu Runway di Laporan). JS: assets/js/transaksi-runway.js.
 */
declare(strict_types=1);
?>
<div class="rw-setup">
  <!-- Ringkasan runway saat ini -->
  <section class="card rw-now" aria-labelledby="rw-now-title">
    <div class="rw-now__head">
      <h2 class="card__title" id="rw-now-title">Runway kas</h2>
      <span class="lk-rw__badge rw-now__badge" id="rw-badge" hidden></span>
    </div>
    <p class="rw-now__big num"><span id="rw-bulan">–</span><small>bulan</small></p>
    <dl class="rw-now__list">
      <div><dt>Saldo kas sekarang</dt><dd class="num" id="rw-saldo">–</dd></div>
      <div><dt>Pengeluaran rata-rata / bulan</dt><dd class="num" id="rw-burn">–</dd></div>
      <div><dt>Saldo awal tercatat</dt><dd class="num" id="rw-awal-now">–</dd></div>
    </dl>
    <p class="rw-now__note">Runway = saldo kas ÷ rata-rata pengeluaran 3 bulan terakhir. Angka yang sama tampil di kartu <a href="laporan.php">Runway kas di Laporan</a>.</p>
  </section>

  <!-- Form saldo awal -->
  <section class="card rw-form" aria-labelledby="rw-form-title">
    <h2 class="card__title" id="rw-form-title">Saldo awal kas</h2>
    <p class="rw-form__sub">Isi uang kas / saldo rekening perusahaan saat mulai mencatat. Dicatat sebagai pemasukan
      <b>"Saldo awal kas"</b> di buku kas, jadi Laporan &amp; runway langsung ikut terhitung.</p>
    <form id="rw-form" novalidate autocomplete="off" data-form-type="other">
      <div class="grid2">
        <div class="field">
          <label class="field__label" for="rw-nominal">Saldo awal</label>
          <div class="lk-prefix">
            <span aria-hidden="true">Rp</span>
            <input class="input input--money" id="rw-nominal" name="nominal" placeholder="0" maxlength="19" data-lpignore="true">
          </div>
        </div>
        <div class="field">
          <label class="field__label" for="rw-tanggal">Per tanggal</label>
          <input class="input" id="rw-tanggal" name="tanggal" type="date" min="2000-01-01" max="2100-12-31">
        </div>
      </div>
      <div id="rw-error" hidden></div>
      <div class="rw-form__foot">
        <button class="btn btn--primary" type="submit" id="rw-save">
          <span class="spinner btn__spinner" aria-hidden="true"></span>
          <span id="rw-save-txt">Simpan saldo awal</span>
        </button>
      </div>
    </form>
  </section>
</div>
<?php
layout_end(['transaksi-runway.js']);
