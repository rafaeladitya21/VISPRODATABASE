<?php
/**
 * Impor price list rental rekanan ke Pengaturan › Rekanan Rental (tabel rental_alat — BUKAN Inventaris).
 * Dipakai tools/import-*.php. Baris: [nama, kategori, harga 8 jam, harga 12 jam, harga 24 jam, catatan?]
 * — harga dalam ribuan, null = tidak ada. Rekanan dibuat otomatis bila belum ada.
 * Alat yang namanya sudah ada di rekanan itu diperbarui (kategori, harga, catatan) — aman dijalankan ulang.
 * Tanpa --simpan = pratinjau saja.
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require_once __DIR__ . '/../includes/rental.php';

function import_rental(string $rekanan, array $alat, array $argv): void
{
    $simpan = in_array('--simpan', $argv, true);
    $pdo = db();
    $rekId = rental_rekanan_id($rekanan);
    $ada = [];
    if ($rekId) {
        $st = $pdo->prepare('SELECT LOWER(nama), id FROM rental_alat WHERE rekanan_id = ?');
        $st->execute([$rekId]);
        $ada = $st->fetchAll(PDO::FETCH_KEY_PAIR);
    }

    $rp = fn(?int $h) => $h === null ? '-' : 'Rp ' . number_format($h * 1000, 0, ',', '.');
    $baru = 0; $ubah = 0; $lihat = [];
    foreach ($alat as $r) {
        [$nama, $kat, $h8, $h12, $h24] = $r;
        $k = mb_strtolower($nama);
        if (isset($lihat[$k])) { echo "  dobel di daftar, dilewati: $nama\n"; continue; }
        $lihat[$k] = true;
        isset($ada[$k]) ? $ubah++ : $baru++;
        printf("  %-6s %-62s %-20s 8j %-11s 12j %-11s 24j %s\n", isset($ada[$k]) ? 'ubah' : 'baru',
            mb_strimwidth($nama, 0, 62), $kat, $rp($h8), $rp($h12), $rp($h24));
    }
    echo "\nRekanan $rekanan" . ($rekId ? '' : ' (baru)') . ": $baru alat baru, $ubah diperbarui.\n";
    if (!$simpan) { echo "Pratinjau saja. Jalankan ulang dengan --simpan untuk menyimpan.\n"; return; }

    $pdo->beginTransaction();
    try {
        $rekId = rental_rekanan_id($rekanan, true);
        $up = $pdo->prepare('INSERT INTO rental_alat (rekanan_id, nama, kategori, harga_8, harga_12, harga_24, catatan)
                             VALUES (?, ?, ?, ?, ?, ?, ?)
                             ON CONFLICT (rekanan_id, LOWER(nama)) DO UPDATE SET kategori = EXCLUDED.kategori,
                               harga_8 = EXCLUDED.harga_8, harga_12 = EXCLUDED.harga_12, harga_24 = EXCLUDED.harga_24,
                               catatan = EXCLUDED.catatan, diubah_at = LOCALTIMESTAMP(0)');
        $kali = fn(?int $h) => $h === null ? null : $h * 1000;
        foreach ($alat as $r) {
            [$nama, $kat, $h8, $h12, $h24] = $r;
            $up->execute([$rekId, $nama, $kat, $kali($h8), $kali($h12), $kali($h24), ($r[5] ?? '') !== '' ? $r[5] : null]);
        }
        $pdo->commit();
        echo "Tersimpan.\n";
    } catch (Throwable $e) {
        $pdo->rollBack();
        fwrite(STDERR, 'Gagal, tidak ada yang disimpan: ' . $e->getMessage() . "\n");
        exit(1);
    }
}
