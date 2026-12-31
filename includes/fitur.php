<?php
/**
 * Fitur per Admin — Super Admin (users.super_admin, hanya satu: Rafael) bisa mematikan fitur untuk Admin lain.
 *   users.fitur_off = JSON array kunci fitur yang dimatikan untuk Admin itu (mis. ["laporan","slip-gaji"]).
 *   Diatur di Pengaturan › Akses Admin (api/aksesadmin.php). Super Admin selalu bisa semua fitur.
 *
 * Fitur dimatikan → menu & tombolnya hilang, halaman miliknya 403, dan API yang HANYA dipakai fitur itu 403.
 * API yang dipakai bersama beberapa halaman (mis. leads juga dipakai widget Dashboard) tidak ikut ditutup.
 * Hanya berlaku untuk area admin — karyawan, magang & guru tidak terpengaruh.
 */
declare(strict_types=1);

/** kunci => [label, halaman (nama file tanpa .php), API khusus fitur itu (nama file tanpa .php)] */
const FITUR_ADMIN = [
    'ringkasan'     => ['Dashboard',              ['dashboard'],                                   ['summary', 'optarget']],
    'pengingat'     => ['Pengingat',              ['pengingat'],                                   ['pengingat']],
    // Database Web digabung ke Leads (tab Pesan Web, 2026-12-19); database-web.php kini hanya mengalihkan ke leads.php?tab=web
    'leads'         => ['Leads & Pesan Web',      ['leads', 'database-web'],                       ['leadsweb']],
    'mapping'       => ['Mapping Sekolah',        ['mapping'],                                     ['mapping']],
    'transaksi'     => ['Production Plan',              ['transaksi'],                                   []],
    'jadwal'        => ['Jadwal & Timeline Crew', ['jadwal', 'timeline', 'tugas'],                 ['timeline']],
    'customer'      => ['Customer',               ['customer'],                                    []],
    'inventaris'    => ['Inventaris',             ['inventaris', 'label-inventaris'],              []],
    'cctv'          => ['CCTV',                   ['cctv'],                                        ['cctv']],
    'laporan'       => ['Laporan Keuangan',       ['laporan'],                                     ['kas', 'tabungan', 'biayatetap', 'laporanpin']],
    'akun-karyawan' => ['Akun Karyawan',          ['akun-karyawan'],                               ['staff']],
    'slip-gaji'     => ['Slip Gaji',              ['slip-gaji', 'slip-cetak'],                     ['payroll']],
    'intern'        => ['Intern',                 ['intern', 'absensi', 'absensi-cetak', 'jurnal-magang', 'surat-ortu'], ['absensi', 'jurnalmagang', 'rencanamagang']],
    'jurnal-harian' => ['Jurnal Harian',          ['jurnal-harian'],                               ['jurnalharian']],
    'pengaturan'    => ['Pengaturan',             ['pengaturan', 'harga-alat'],                    ['settings', 'tarif', 'security']],
    'alur'          => ['Alur Kerja',             ['alur'],                                        []],
    // Tanpa halaman sendiri: dimatikan → menu Transaksi disembunyikan (Transaksi = Input Transaksi Customer saja)
    'transaksi-client' => ['Input Event Client (Production Plan)', [],                                     []],
];

/** Normalisasi isi users.fitur_off (JSON) → daftar kunci fitur yang dikenal */
function fitur_off_parse(mixed $raw): array
{
    $arr = is_array($raw) ? $raw : json_decode((string)($raw ?? '[]'), true);
    if (!is_array($arr)) return [];
    return array_values(array_intersect(array_keys(FITUR_ADMIN), array_map('strval', $arr)));
}

function is_super_admin(?array $user): bool
{
    return user_area($user) === 'admin' && !empty($user['super']);
}

/** Boleh memakai fitur ini? (Non-admin & Super Admin: selalu true — pembatasan area diatur MH_AREA) */
function fitur_on(?array $user, string $key): bool
{
    if (user_area($user) !== 'admin' || !empty($user['super'])) return true;
    return !in_array($key, $user['fitur_off'] ?? [], true);
}

/** Fitur yang memiliki file halaman/API yang sedang berjalan, atau null */
function fitur_for_script(string $scriptFile, bool $api): ?string
{
    $name = basename($scriptFile, '.php');
    foreach (FITUR_ADMIN as $key => [, $pages, $apis]) {
        if (in_array($name, $api ? $apis : $pages, true)) return $key;
    }
    return null;
}
