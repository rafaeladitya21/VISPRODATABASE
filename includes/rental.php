<?php
/**
 * Rekanan Rental (Pengaturan › Rekanan Rental): price list alat dari rental rekanan.
 * Terpisah dari Inventaris (alat milik Visual Production). Tabel: rental_rekanan, rental_alat (migrasi 43).
 * Dipakai oleh api/rental.php dan tools/import-rental-lib.php.
 */
declare(strict_types=1);
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/inventory.php';

/** Saran kategori: kategori Inventaris + yang sudah dipakai di rental (tetap boleh ketik baru) */
function rental_kategori(): array
{
    $base = array_values(array_diff(INV_CATEGORIES, ['Lainnya']));
    $seen = array_map('mb_strtolower', INV_CATEGORIES);
    $extra = [];
    foreach (db()->query('SELECT DISTINCT kategori FROM rental_alat ORDER BY kategori')->fetchAll(PDO::FETCH_COLUMN) as $k) {
        if (in_array(mb_strtolower($k), $seen, true)) continue;
        $seen[] = mb_strtolower($k);
        $extra[] = $k;
    }
    return [...$base, ...$extra, 'Lainnya'];
}

/** Semua rekanan (urut dibuat) + jumlah alat */
function rental_rekanan_list(): array
{
    $rows = db()->query('SELECT r.id, r.nama, r.diskon, COUNT(a.id) AS jumlah
                         FROM rental_rekanan r LEFT JOIN rental_alat a ON a.rekanan_id = r.id
                         GROUP BY r.id ORDER BY r.id')->fetchAll();
    return array_map(fn($r) => ['id' => (int)$r['id'], 'nama' => $r['nama'], 'jumlah' => (int)$r['jumlah'],
                                 'diskon' => $r['diskon'] === null ? null : (int)$r['diskon']], $rows);
}

function rental_alat_list(): array
{
    $rows = db()->query('SELECT id, rekanan_id, nama, kategori, harga_8, harga_12, harga_24, catatan
                         FROM rental_alat ORDER BY rekanan_id, kategori, nama')->fetchAll();
    $int = fn($v) => $v === null ? null : (int)$v;
    return array_map(fn($r) => [
        'id' => (int)$r['id'], 'rekanan_id' => (int)$r['rekanan_id'], 'nama' => $r['nama'], 'kategori' => $r['kategori'],
        'harga_8' => $int($r['harga_8']), 'harga_12' => $int($r['harga_12']), 'harga_24' => $int($r['harga_24']),
        'catatan' => $r['catatan'],
    ], $rows);
}

/** Id rekanan dari nama (tidak peka huruf besar/kecil); $buat = tambahkan bila belum ada */
function rental_rekanan_id(string $nama, bool $buat = false): ?int
{
    $st = db()->prepare('SELECT id FROM rental_rekanan WHERE LOWER(nama) = LOWER(?)');
    $st->execute([$nama]);
    $id = $st->fetchColumn();
    if ($id !== false) return (int)$id;
    if (!$buat) return null;
    $st = db()->prepare('INSERT INTO rental_rekanan (nama) VALUES (?) RETURNING id');
    $st->execute([$nama]);
    return (int)$st->fetchColumn();
}
