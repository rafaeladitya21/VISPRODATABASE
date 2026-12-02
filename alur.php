<?php
/**
 * Alur Kerja — flow chart SOP dari client pertama menghubungi sampai project selesai (hanya Admin).
 * Semua isi ada di $FASE di bawah: ubah prosedur cukup di sini. Tiap langkah menunjuk menu aplikasi
 * yang dipakai, siapa yang mengerjakan, apa yang dilakukan, dan syarat untuk lanjut.
 *
 * Bentuk node: 'langkah' (kotak), 'cek' (keputusan ◆ dengan cabang), 'akhir' (titik selesai).
 */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
require __DIR__ . '/includes/layout.php';

$FASE = [
    [
        'id' => 'calon', 'judul' => 'Calon klien', 'ringkas' => 'Klien masuk & ditawari',
        'node' => [
            ['langkah', 'Klien menghubungi', 'Admin', ['Leads', 'leads.php'], [
                'Tambah lead baru: nama, nomor WhatsApp, layanan, tanggal event, lokasi.',
                'Isi <b>Sumber</b> (Relasi / Instagram / Omvis / Lainnya) dan <b>Kategori</b>: HOT = siap jalan, WARM = masih menimbang, COLD = sekadar tanya.',
                'Isi <b>PIC</b> (siapa yang follow up). Tahapan otomatis <b>HOLD</b>.',
            ], 'Data kontak & tanggal event tercatat, PIC jelas.'],
            ['langkah', 'Penawaran & negosiasi', 'Admin / PIC', ['Harga Alat', 'harga-alat.php'], [
                'Hitung kebutuhan alat & crew dari daftar harga, kirim penawaran ke klien.',
                'Catat <b>Nilai kontrak</b> (penawaran) dan setelah sepakat <b>Nilai dealing</b> di lead.',
                'Follow up lead HOT lebih dulu; tulis hasil tiap obrolan di Catatan.',
            ], 'Klien sudah menjawab penawaran.'],
            ['cek', 'Klien setuju?', [
                ['Ya', 'Ubah tahapan lead ke <b>DEAL</b> → lanjut ke langkah berikut.', 'ok'],
                ['Belum', 'Tetap <b>HOLD</b>, jadwalkan follow up lagi.', 'ulang'],
                ['Tidak', 'Ubah ke <b>REFUSING</b> dan tulis alasannya di Catatan. Alur berhenti.', 'stop'],
            ]],
        ],
    ],
    [
        'id' => 'deal', 'judul' => 'Deal & transaksi', 'ringkas' => 'Invoice dibuat, DP ditagih',
        'node' => [
            ['langkah', 'Buat transaksi dari lead', 'Admin', ['Leads › Buat Transaksi', 'leads.php'], [
                'Buka lead berstatus DEAL, klik <b>Buat Transaksi</b>.',
                'Sistem otomatis mencari / membuat <b>Customer</b> dan membuat <b>Transaksi</b> baru berstatus <b>Draft</b> dengan nomor invoice. Revenue = nilai dealing.',
            ], 'Lead sudah tersambung ke nomor invoice.'],
            ['langkah', 'Lengkapi transaksi (bagian 1–6)', 'Admin', ['Transaksi', 'transaksi.php'], [
                '<b>1 · Info Client & Proyek</b>: nama event, PIC event, WhatsApp.',
                '<b>2 · Jadwal & Teknis</b>: tanggal, lokasi + shareloc, jam standby & load-in, dress code, catatan teknis.',
                '<b>3 · Finance & Termin</b>: revenue, DP, metode bayar.',
                '<b>4 · Transport & Akomodasi</b>, <b>5 · Crew & Honor</b> (pilih akun crew + role), <b>6 · Sewa Alat</b>.',
                'Laba bersih dihitung otomatis dari revenue − operasional.',
            ], 'Semua bagian terisi; crew & alat sudah dipilih.'],
            ['cek', 'DP sudah masuk?', [
                ['Ya', 'Isi nominal DP, Status Termin <b>Termin Berjalan</b>, status transaksi <b>Confirmed</b>.', 'ok'],
                ['Belum', 'Tetap <b>Draft</b> dan tagih DP. Di Dashboard event ini dihitung sebagai <i>proyeksi</i>, belum laba.', 'ulang'],
                ['Batal', 'Status <b>Batal</b>: event hilang dari Jadwal & Timeline Crew.', 'stop'],
            ]],
        ],
    ],
    [
        'id' => 'siap', 'judul' => 'Persiapan', 'ringkas' => 'Crew, SPK, alat',
        'node' => [
            ['langkah', 'Cek jadwal crew', 'Admin', ['Jadwal & Timeline Crew › Timeline', 'jadwal.php?tab=timeline'], [
                'Pastikan tidak ada crew yang <b>bentrok</b> (kotak merah = 2+ job di hari yang sama).',
                'Crew tanpa akun tetap tampil di catatan: buatkan akunnya di Akun Karyawan supaya jadwalnya muncul di HP mereka.',
            ], 'Tidak ada bentrok; semua crew punya akun.'],
            ['langkah', 'Kabari crew & cetak SPK', 'Admin', ['Transaksi › Cetak Dokumen', 'transaksi.php'], [
                'Klik <b>Kirim WA ke Crew</b>: detail event (tanggal, lokasi, jam, role) terkirim lewat WhatsApp.',
                'Klik <b>Cetak SPK Tim</b>, atau SPK perorangan (bisa dengan honor).',
                'Crew bisa melihat job-nya di menu <b>Jadwal Saya</b>.',
            ], 'Semua crew sudah menerima info job.'],
            ['langkah', 'Siapkan alat', 'Admin / Crew', ['Inventaris', 'inventaris.php'], [
                'Checkout alat ke nomor invoice event ini (jumlah per alat).',
                'Cek kondisi alat sebelum dibawa; alat yang sedang servis tidak bisa dipakai.',
                'Alat kurang / rusak? Ajukan pembelian di <b>Pengadaan</b> (Ajukan Barang → disetujui → dibeli → diterima, otomatis menambah stok Inventaris).',
            ], 'Semua alat di bagian 6 sudah di-checkout.'],
        ],
    ],
    [
        'id' => 'hari-h', 'judul' => 'Hari H', 'ringkas' => 'Event berjalan',
        'node' => [
            ['langkah', 'Pelaksanaan event', 'Crew', ['Jadwal Saya (akun crew)', null], [
                'Crew datang sesuai jam <b>standby</b> & <b>load-in</b> di SPK, pakai dress code.',
                'Sampai di venue, crew menekan <b>Check-in</b> di Beranda HP (GPS, jam server). Telat dari jam standby otomatis masuk KPI. Pastikan titik lokasi event (shareloc) diisi di transaksi supaya check-in terverifikasi.',
                'PIC event menandatangani SPK.',
                'Rekam/foto sesuai catatan teknis.',
            ], 'Event selesai, semua materi terekam.'],
            ['langkah', 'Kembalikan alat', 'Crew / Admin', ['Inventaris › Checkin', 'inventaris.php'], [
                'Checkin setiap alat: kondisi <b>baik</b> → kembali tersedia, <b>servis</b> → masuk daftar servis.',
            ], 'Tidak ada alat yang masih tercatat dipakai untuk invoice ini.'],
        ],
    ],
    [
        'id' => 'pasca', 'judul' => 'Pasca-event', 'ringkas' => 'Editing & kirim file',
        'node' => [
            ['langkah', 'Buat tugas pasca-event', 'Admin', ['Jadwal & Timeline Crew › Tugas', 'jadwal.php?tab=tugas'], [
                'Tambah <b>tugas standar</b> untuk event ini, deadline dihitung dari tanggal event:',
                'Edit Teaser <b>H+2</b> · Edit Highlight <b>H+3</b> · Edit Full Documentation <b>H+7</b> · Kirim File ke Klien <b>H+7</b>.',
                'Pilih <b>siapa yang mengerjakan</b> (karyawan editor) untuk tiap tugas. Dia dapat pengingat WhatsApp.',
            ], 'Setiap tugas sudah ada yang mengerjakan & deadline-nya.'],
            ['langkah', 'Editing & review', 'Editor → Admin', ['Tugas', 'jadwal.php?tab=tugas'], [
                'Editor mengubah status: <b>Belum mulai → Dikerjakan → Review</b>, lalu isi link hasil.',
                'Admin cek hasilnya; kalau oke ubah ke <b>Selesai</b>, kalau belum kembalikan ke Dikerjakan.',
                'Tugas lewat deadline muncul merah di Dashboard › Perlu perhatian.',
            ], 'Semua tugas berstatus Selesai.'],
            ['langkah', 'Kirim file ke klien', 'Admin', ['Tugas', 'jadwal.php?tab=tugas'], [
                'Kirim link hasil ke WhatsApp klien, minta konfirmasi sudah diterima.',
                'Tandai tugas <b>Kirim File ke Klien</b> selesai.',
            ], 'Klien sudah menerima file.'],
        ],
    ],
    [
        'id' => 'bayar', 'judul' => 'Pembayaran', 'ringkas' => 'Pelunasan & honor',
        'node' => [
            ['langkah', 'Tagih pelunasan', 'Admin', ['Transaksi › Finance & Termin', 'transaksi.php'], [
                'Tagih sisa = revenue − DP.',
                'Setelah dibayar: isi DP = revenue (lunas penuh), Status Termin <b>Lunas</b>.',
                'Event yang sudah lewat tapi belum lunas muncul sebagai <b>Piutang</b> di Dashboard.',
                'Catat uang masuk di Laporan Keuangan (buku kas).',
            ], 'Termin Lunas, tidak muncul lagi di Piutang.'],
            ['langkah', 'Bayar honor crew', 'Admin', ['Slip Gaji', 'slip-gaji.php'], [
                'Masukkan job event ini ke slip tiap crew.',
                'Status slip: <b>Draft → Diajukan → Disetujui → Dibayar</b>.',
                'Catat uang keluar di Laporan Keuangan.',
            ], 'Semua slip crew untuk event ini Dibayar.'],
            ['cek', 'Semua sudah beres?', [
                ['Ya', 'Tugas selesai, klien lunas, alat kembali, honor dibayar → tutup project.', 'ok'],
                ['Belum', 'Kembali ke langkah yang belum selesai (cek Dashboard › Perlu perhatian).', 'ulang'],
            ]],
        ],
    ],
    [
        'id' => 'selesai', 'judul' => 'Selesai', 'ringkas' => 'Project ditutup',
        'node' => [
            ['langkah', 'Tutup transaksi', 'Admin', ['Transaksi', 'transaksi.php'], [
                'Ubah status transaksi ke <b>Selesai</b>.',
                'Minta testimoni / review dari klien; simpan kontaknya untuk project berikutnya (Customer).',
            ], null],
            ['akhir', 'Project selesai'],
        ],
    ],
];

/** Teks bebas di $FASE boleh berisi <b>/<i> saja */
function af_html(string $s): string
{
    return strip_tags($s, '<b><i>');
}

layout_start('Alur Kerja', 'alur');
$no = 0;
?>
<header class="page-head fbu">
  <div>
    <h1 class="page-head__title">Alur Kerja</h1>
    <p class="page-head__sub">Dari client pertama kali menghubungi sampai project selesai: siapa, mengerjakan apa, di menu mana</p>
  </div>
  <div class="page-head__actions">
    <button class="btn btn--secondary" type="button" onclick="window.print()">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V4h10v4M7 17H5a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2M7 14h10v6H7z"/></svg>
      Cetak
    </button>
  </div>
</header>

<nav class="af-map fbu" aria-label="Tahapan">
  <ol>
    <?php foreach ($FASE as $i => $f): ?>
    <li><a href="#af-<?= e($f['id']) ?>"><span class="af-map__no num"><?= $i + 1 ?></span>
      <span><strong><?= e($f['judul']) ?></strong><small><?= e($f['ringkas']) ?></small></span></a></li>
    <?php endforeach; ?>
  </ol>
</nav>

<div class="af-legend fbu" aria-hidden="true">
  <span><i class="af-k af-k--step"></i>Langkah</span>
  <span><i class="af-k af-k--cek"></i>Keputusan</span>
  <span><i class="af-k af-k--ok"></i>Lanjut</span>
  <span><i class="af-k af-k--ulang"></i>Tunggu / ulangi</span>
  <span><i class="af-k af-k--stop"></i>Berhenti</span>
</div>

<div class="af-flow">
  <?php foreach ($FASE as $i => $f): ?>
  <section class="af-fase fbu" id="af-<?= e($f['id']) ?>" aria-labelledby="af-h-<?= e($f['id']) ?>">
    <h2 class="af-fase__title" id="af-h-<?= e($f['id']) ?>"><span class="num">Tahap <?= $i + 1 ?></span><?= e($f['judul']) ?></h2>
    <ol class="af-nodes">
      <?php foreach ($f['node'] as $n): ?>
        <?php if ($n[0] === 'langkah'): $no++; [, $judul, $siapa, [$menu, $href], $isi, $syarat] = $n; ?>
        <li class="af-node af-step">
          <span class="af-dot num" aria-hidden="true"><?= $no ?></span>
          <div class="af-box">
            <div class="af-box__head">
              <h3><span class="sr-only">Langkah <?= $no ?>: </span><?= e($judul) ?></h3>
              <span class="af-who"><?= e($siapa) ?></span>
            </div>
            <p class="af-where">Di aplikasi:
              <?php if ($href): ?><a href="<?= e($href) ?>"><?= e($menu) ?></a><?php else: ?><b><?= e($menu) ?></b><?php endif; ?>
            </p>
            <ul class="af-do">
              <?php foreach ($isi as $x): ?><li><?= af_html($x) ?></li><?php endforeach; ?>
            </ul>
            <?php if ($syarat): ?>
            <p class="af-next"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>
              <span><b>Lanjut kalau:</b> <?= af_html($syarat) ?></span></p>
            <?php endif; ?>
          </div>
        </li>
        <?php elseif ($n[0] === 'cek'): ?>
        <li class="af-node af-cek">
          <span class="af-diamond" aria-hidden="true"><i>?</i></span>
          <div class="af-cek__body">
            <h3><?= e($n[1]) ?></h3>
            <ul class="af-branch">
              <?php foreach ($n[2] as [$label, $teks, $jenis]): ?>
              <li class="af-branch__item is-<?= e($jenis) ?>"><span class="af-branch__lbl"><?= e($label) ?></span><span><?= af_html($teks) ?></span></li>
              <?php endforeach; ?>
            </ul>
          </div>
        </li>
        <?php else: ?>
        <li class="af-node af-end">
          <span class="af-end__dot" aria-hidden="true"><svg class="icon" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>
          <strong><?= e($n[1]) ?></strong>
        </li>
        <?php endif; ?>
      <?php endforeach; ?>
    </ol>
  </section>
  <?php endforeach; ?>
</div>
<?php layout_end(); ?>
