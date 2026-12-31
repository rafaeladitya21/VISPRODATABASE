<?php
/**
 * Mapping Sekolah: daftar SMA & SMK Malang Raya + sampai mana pendekatannya per angkatan (tahun lulus).
 * Dipakai includes/pengaturan-mapping.php dan api/mapping.php. Data awal: includes/sekolah-data.php.
 */
declare(strict_types=1);
require_once __DIR__ . '/db.php';

const MAPPING_TAHAP = ['belum' => 'Belum dihubungi', 'dihubungi' => 'Sudah dihubungi', 'tertarik' => 'Tertarik', 'deal' => 'Deal', 'tidak' => 'Tidak jadi'];
const MAPPING_TARGET = [5, 10];   // target deal video angkatan per tahun
const MAPPING_KOLOM = ['npsn', 'nama', 'jenis', 'negeri', 'wilayah', 'kecamatan', 'alamat', 'telp', 'wa', 'email', 'web', 'ig', 'ig_pasti', 'ig_osis',
                       'lat', 'lng', 'siswa12', 'bukti', 'bukti_tgl', 'bukti_judul', 'bukti_url', 'bukti_oleh', 'dulu'];

/** Angkatan yang sedang dikejar: Januari–Juni = lulus tahun ini, Juli–Desember = lulus tahun depan */
function mapping_tahun(string $today): int
{
    return (int)substr($today, 0, 4) + ((int)substr($today, 5, 2) >= 7 ? 1 : 0);
}

/** Isi tabel sekolah dari berkas data, sekali saja (kunci per transaksi: aman bila dua orang membuka bersamaan) */
function mapping_isi_awal(): void
{
    $pdo = db();
    if ($pdo->query('SELECT EXISTS (SELECT 1 FROM sekolah)')->fetchColumn()) return;
    $rows = require __DIR__ . '/sekolah-data.php';
    $pdo->beginTransaction();
    try {
        $pdo->query("SELECT pg_advisory_xact_lock(hashtext('mhub_sekolah'))");
        if (!$pdo->query('SELECT EXISTS (SELECT 1 FROM sekolah)')->fetchColumn()) {
            $satu = '(' . implode(',', array_fill(0, count(MAPPING_KOLOM), '?')) . ')';
            foreach (array_chunk($rows, 100) as $bagian) {
                $isi = [];
                foreach ($bagian as $r) foreach ($r as $v) $isi[] = is_bool($v) ? ($v ? 't' : 'f') : $v;
                $pdo->prepare('INSERT INTO sekolah (' . implode(',', MAPPING_KOLOM) . ') VALUES ' . implode(',', array_fill(0, count($bagian), $satu)))->execute($isi);
            }
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
}

/** Semua sekolah (atau satu) + tahapnya untuk angkatan $tahun */
function mapping_daftar(int $tahun, ?int $id = null): array
{
    $st = db()->prepare("SELECT s.*, COALESCE(p.tahap, 'belum') AS tahap, p.kontak_nama, p.kontak_wa, p.catatan, p.diubah, u.name AS oleh
          FROM sekolah s
          LEFT JOIN sekolah_progres p ON p.sekolah_id = s.id AND p.tahun = ?
          LEFT JOIN users u ON u.id = p.user_id" . ($id ? ' WHERE s.id = ?' : ' ORDER BY s.dulu DESC, (s.bukti = \'video\') DESC NULLS LAST, s.jenis, s.siswa12 DESC NULLS LAST, s.nama'));
    $st->execute($id ? [$tahun, $id] : [$tahun]);
    return array_map(function (array $r): array {
        foreach (['negeri', 'ig_pasti', 'dulu'] as $k) $r[$k] = in_array($r[$k], [true, 't', '1', 1], true);
        foreach (['lat', 'lng'] as $k) $r[$k] = $r[$k] === null ? null : (float)$r[$k];
        $r['id'] = (int)$r['id'];
        $r['siswa12'] = $r['siswa12'] === null ? null : (int)$r['siswa12'];
        return $r;
    }, $st->fetchAll());
}
