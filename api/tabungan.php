<?php
/**
 * API Tabungan (Laporan Keuangan) — sheet hitung-hitungan ala spreadsheet, hanya Admin.
 *   GET                                                     → { sheets: [{id, nama, target, target_tanggal, rows}] }
 *   POST {aksi:'sheet', nama, target?, target_tanggal?}     → sheet baru → { sheets, id }
 *   PUT  {aksi:'sheet', id, nama, target, target_tanggal}   → ubah sheet → { sheets }
 *   PUT  {aksi:'rincian', id, ver, rincian:[{id, judul, items:[{nama, qty, harga, daftar, link?}]}]} → simpan semua tabel rincian sheet
 *        link = {s: id sheet, t: id tabel | ''} → harga satuan diambil dari total sheet/tabel lain (dihitung di halaman)
 *   DELETE ?sheet=&rincian=<index> {pin}                   → hapus satu tabel rincian
 *   DELETE ?sheet= {pin}                                → hapus sheet + semua barisnya (wajib kode sandi)
 *   POST {aksi:'baris', tabungan_id, tanggal?, …}           → baris baru → { row }
 *   PUT  {aksi:'baris', id, tanggal, keterangan, setor, tarik, catatan} → { row }
 *   DELETE ?baris= {pin?}                                   → hapus baris; baris berisi nominal wajib kode sandi
 * Baris diurutkan sesuai urutan dibuat (seperti spreadsheet); saldo berjalan dihitung di halaman.
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/pin.php';
require_once __DIR__ . '/../includes/laporan-lock.php';
laporan_require_unlock();

$method = $_SERVER['REQUEST_METHOD'];
$uid = (int)$user['id'];

function tb_tanggal(mixed $v, bool $wajib): ?string
{
    $s = trim((string)($v ?? ''));
    if ($s === '') {
        if ($wajib) json_error('Tanggal wajib diisi.');
        return null;
    }
    $d = DateTime::createFromFormat('!Y-m-d', $s);
    if (!$d || $d->format('Y-m-d') !== $s || (int)$d->format('Y') < 2000 || (int)$d->format('Y') > 2100) {
        json_error('Tanggal tidak valid.');
    }
    return $s;
}

function tb_teks(mixed $v, int $max, string $label): string
{
    $s = trim(preg_replace('/\s+/u', ' ', (string)($v ?? '')));
    if (mb_strlen($s) > $max) json_error("$label maksimal $max karakter.");
    return $s;
}

function tb_row(array $r): array
{
    return [
        'id' => (int)$r['id'], 'tabungan_id' => (int)$r['tabungan_id'], 'tanggal' => (string)$r['tanggal'],
        'keterangan' => (string)$r['keterangan'], 'setor' => (int)$r['setor'], 'tarik' => (int)$r['tarik'],
        'catatan' => (string)$r['catatan'],
    ];
}

/** ID tabel rincian: stabil walau urutan tabel berubah (dipakai link antar sheet) */
function tb_blok_id(mixed $v): string
{
    return is_string($v) && preg_match('/^[a-z0-9]{1,24}$/', $v) ? $v : '';
}

/** Link harga satuan → total sheet lain ({s}) atau satu tabelnya ({s, t}) */
function tb_link(mixed $l): ?array
{
    if (!is_array($l) || (int)($l['s'] ?? 0) <= 0) return null;
    return ['s' => (int)$l['s'], 't' => tb_blok_id($l['t'] ?? '')];
}

/** Rincian lama (hanya nominal) → qty 1 × harga = nominal; nominal selalu = qty × harga */
function tb_rincian_norm(array $list): array
{
    return array_map(fn($b) => [
        'id' => tb_blok_id($b['id'] ?? ''),
        'judul' => (string)($b['judul'] ?? ''),
        'items' => array_map(function ($it) {
            $qty = isset($it['qty']) ? max(0, (int)$it['qty']) : 1;
            $harga = isset($it['harga']) ? (int)$it['harga'] : (int)($it['nominal'] ?? 0);
            $daftar = array_map('strval', array_values(array_filter(is_array($it['daftar'] ?? null) ? $it['daftar'] : [], 'is_scalar')));
            return ['nama' => (string)($it['nama'] ?? ''), 'qty' => $qty, 'harga' => $harga, 'nominal' => $qty * $harga,
                    'daftar' => $daftar, 'link' => tb_link($it['link'] ?? null)];
        }, is_array($b['items'] ?? null) ? $b['items'] : []),
    ], $list);
}

function tb_sheets(): array
{
    $pdo = db();
    $sheets = [];
    foreach ($pdo->query('SELECT id, nama, target, target_tanggal, rincian, md5(rincian::text) AS ver FROM tabungan ORDER BY id') as $s) {
        $sheets[(int)$s['id']] = [
            'id' => (int)$s['id'], 'nama' => (string)$s['nama'], 'target' => (int)$s['target'],
            'target_tanggal' => $s['target_tanggal'] ? (string)$s['target_tanggal'] : null, 'ver' => (string)$s['ver'],
            'rincian' => tb_rincian_norm(json_decode((string)$s['rincian'], true) ?: []), 'rows' => [],
        ];
    }
    // Tabel lama belum punya id → beri id permanen sekali (link antar sheet merujuk id ini)
    foreach ($sheets as $sid => $s) {
        $rc = $s['rincian'];
        $ubah = false;
        foreach ($rc as $i => $b) {
            if ($b['id'] === '') { $rc[$i]['id'] = bin2hex(random_bytes(5)); $ubah = true; }
        }
        if (!$ubah) continue;
        $st = $pdo->prepare('UPDATE tabungan SET rincian = ?::jsonb WHERE id = ? AND md5(rincian::text) = ? RETURNING md5(rincian::text)');
        $st->execute([json_encode($rc, JSON_UNESCAPED_UNICODE), $sid, $s['ver']]);
        $ver = $st->fetchColumn();
        if ($ver !== false) { $sheets[$sid]['rincian'] = $rc; $sheets[$sid]['ver'] = (string)$ver; }
    }
    foreach ($pdo->query('SELECT id, tabungan_id, tanggal, keterangan, setor, tarik, catatan FROM tabungan_baris ORDER BY tabungan_id, id') as $r) {
        if (isset($sheets[(int)$r['tabungan_id']])) $sheets[(int)$r['tabungan_id']]['rows'][] = tb_row($r);
    }
    return array_values($sheets);
}

function tb_sheet_input(array $in): array
{
    $nama = tb_teks($in['nama'] ?? '', 80, 'Nama sheet');
    if ($nama === '') json_error('Nama sheet wajib diisi.');
    return [$nama, to_rupiah($in['target'] ?? 0), tb_tanggal($in['target_tanggal'] ?? '', false)];
}

function tb_get_row(int $id): array
{
    $st = db()->prepare('SELECT id, tabungan_id, tanggal, keterangan, setor, tarik, catatan FROM tabungan_baris WHERE id = ?');
    $st->execute([$id]);
    $r = $st->fetch();
    if (!$r) json_error('Baris tidak ditemukan — mungkin sudah dihapus admin lain. Muat ulang halaman.', 404);
    return $r;
}

try {
    $pdo = db();
    if ($method === 'GET') json_response(['ok' => true, 'sheets' => tb_sheets()]);

    $in = $method === 'DELETE' ? [] : read_json();
    $aksi = (string)($in['aksi'] ?? '');

    if ($method === 'POST' && $aksi === 'sheet') {
        [$nama, $target, $tgl] = tb_sheet_input($in);
        $st = $pdo->prepare('INSERT INTO tabungan (nama, target, target_tanggal, dibuat_oleh) VALUES (?, ?, ?, ?) RETURNING id');
        $st->execute([$nama, $target, $tgl, $uid]);
        $id = (int)$st->fetchColumn();
        json_response(['ok' => true, 'id' => $id, 'sheets' => tb_sheets()], 201);
    }

    if ($method === 'PUT' && $aksi === 'sheet') {
        [$nama, $target, $tgl] = tb_sheet_input($in);
        $st = $pdo->prepare('UPDATE tabungan SET nama = ?, target = ?, target_tanggal = ? WHERE id = ?');
        $st->execute([$nama, $target, $tgl, (int)($in['id'] ?? 0)]);
        if (!$st->rowCount()) json_error('Sheet tidak ditemukan — mungkin sudah dihapus admin lain.', 404);
        json_response(['ok' => true, 'sheets' => tb_sheets()]);
    }

    if ($method === 'PUT' && $aksi === 'rincian') {
        $list = $in['rincian'] ?? null;
        if (!is_array($list) || count($list) > 30) json_error('Data rincian tidak valid (maks. 30 tabel).');
        $bersih = [];
        foreach (array_values($list) as $b) {
            if (!is_array($b) || !is_array($b['items'] ?? null) || count($b['items']) > 200) {
                json_error('Data rincian tidak valid (maks. 200 baris per tabel).');
            }
            $items = [];
            foreach (array_values($b['items']) as $it) {
                if (!is_array($it)) json_error('Data rincian tidak valid.');
                $qty = (int)to_rupiah($it['qty'] ?? 1);
                if ($qty > 1000000) json_error('Qty maksimal 1.000.000.');
                $harga = to_rupiah($it['harga'] ?? 0);
                $daftar = $it['daftar'] ?? [];
                if (!is_array($daftar) || count($daftar) > 1000) json_error('Daftar nama tidak valid (maks. 1.000 nama).');
                $daftar = array_map(fn($n) => tb_teks(is_scalar($n) ? $n : '', 80, 'Nama penerima'), array_values($daftar));
                while ($daftar && end($daftar) === '') array_pop($daftar);   // slot kosong di akhir tidak disimpan
                $items[] = ['nama' => tb_teks($it['nama'] ?? '', 120, 'Nama kebutuhan'), 'qty' => $qty, 'harga' => $harga,
                            'nominal' => $qty * $harga, 'daftar' => $daftar, 'link' => tb_link($it['link'] ?? null)];
            }
            $bersih[] = ['id' => tb_blok_id($b['id'] ?? '') ?: bin2hex(random_bytes(5)), 'judul' => tb_teks($b['judul'] ?? '', 120, 'Judul tabel'), 'items' => $items];
        }
        // Cegah tab lama / admin lain menimpa: hanya simpan bila versi yang dikirim = versi di database
        $st = $pdo->prepare('UPDATE tabungan SET rincian = ?::jsonb WHERE id = ? AND md5(rincian::text) = ?
                             RETURNING md5(rincian::text)');
        $st->execute([json_encode($bersih, JSON_UNESCAPED_UNICODE), (int)($in['id'] ?? 0), (string)($in['ver'] ?? '')]);
        $ver = $st->fetchColumn();
        if ($ver === false) {
            json_error('Rincian sudah diubah di tab/perangkat lain. Muat ulang halaman supaya tidak menimpa data terbaru.', 409);
        }
        json_response(['ok' => true, 'ver' => $ver]);
    }

    if ($method === 'POST' && $aksi === 'baris') {
        $sid = (int)($in['tabungan_id'] ?? 0);
        $st = $pdo->prepare('SELECT 1 FROM tabungan WHERE id = ?');
        $st->execute([$sid]);
        if (!$st->fetchColumn()) json_error('Sheet tidak ditemukan — mungkin sudah dihapus admin lain.', 404);
        $st = $pdo->prepare('INSERT INTO tabungan_baris (tabungan_id, tanggal, keterangan, setor, tarik, catatan, dibuat_oleh)
                             VALUES (?, ?, ?, ?, ?, ?, ?)
                             RETURNING id, tabungan_id, tanggal, keterangan, setor, tarik, catatan');
        $st->execute([$sid, tb_tanggal($in['tanggal'] ?? '', false) ?? date('Y-m-d'),
                      tb_teks($in['keterangan'] ?? '', 255, 'Keterangan'), to_rupiah($in['setor'] ?? 0),
                      to_rupiah($in['tarik'] ?? 0), tb_teks($in['catatan'] ?? '', 255, 'Catatan'), $uid]);
        json_response(['ok' => true, 'row' => tb_row($st->fetch())], 201);
    }

    if ($method === 'PUT' && $aksi === 'baris') {
        $st = $pdo->prepare('UPDATE tabungan_baris SET tanggal = ?, keterangan = ?, setor = ?, tarik = ?, catatan = ?,
                                    diubah_oleh = ?, diubah_at = LOCALTIMESTAMP(0)
                              WHERE id = ?
                          RETURNING id, tabungan_id, tanggal, keterangan, setor, tarik, catatan');
        $st->execute([tb_tanggal($in['tanggal'] ?? '', true), tb_teks($in['keterangan'] ?? '', 255, 'Keterangan'),
                      to_rupiah($in['setor'] ?? 0), to_rupiah($in['tarik'] ?? 0),
                      tb_teks($in['catatan'] ?? '', 255, 'Catatan'), $uid, (int)($in['id'] ?? 0)]);
        $r = $st->fetch();
        if (!$r) json_error('Baris tidak ditemukan — mungkin sudah dihapus admin lain. Muat ulang halaman.', 404);
        json_response(['ok' => true, 'row' => tb_row($r)]);
    }

    if ($method === 'DELETE' && isset($_GET['sheet'], $_GET['rincian'])) {
        require_pin('delete_tabungan', DELETE_CUSTOMER_PIN_HASH, read_json()['pin'] ?? null);
        $st = $pdo->prepare('UPDATE tabungan
                                SET rincian = COALESCE((SELECT jsonb_agg(x.v ORDER BY x.i)
                                                          FROM jsonb_array_elements(rincian) WITH ORDINALITY AS x(v, i)
                                                         WHERE x.i <> ?::int + 1), \'[]\'::jsonb)
                              WHERE id = ? RETURNING md5(rincian::text)');
        $st->execute([(int)$_GET['rincian'], (int)$_GET['sheet']]);
        json_response(['ok' => true, 'ver' => (string)$st->fetchColumn()]);
    }

    if ($method === 'DELETE' && isset($_GET['sheet'])) {
        require_pin('delete_tabungan', DELETE_CUSTOMER_PIN_HASH, read_json()['pin'] ?? null);
        $st = $pdo->prepare('DELETE FROM tabungan WHERE id = ?');
        $st->execute([(int)$_GET['sheet']]);
        json_response(['ok' => true, 'sheets' => tb_sheets()]);
    }

    if ($method === 'DELETE' && isset($_GET['baris'])) {
        $r = tb_get_row((int)$_GET['baris']);
        // Baris kosong (belum ada nominal) boleh langsung dihapus; yang berisi uang wajib kode sandi
        if ((int)$r['setor'] > 0 || (int)$r['tarik'] > 0) {
            require_pin('delete_tabungan', DELETE_CUSTOMER_PIN_HASH, read_json()['pin'] ?? null);
        }
        $pdo->prepare('DELETE FROM tabungan_baris WHERE id = ?')->execute([(int)$r['id']]);
        json_response(['ok' => true]);
    }

    json_error('Permintaan tidak dikenal.', 405);
} catch (PDOException $e) {
    error_log('[tabungan] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
