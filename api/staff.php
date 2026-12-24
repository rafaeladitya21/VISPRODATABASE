<?php
/**
 * API Akun Karyawan — ADMIN
 *   GET                                                                → daftar karyawan + jumlah per tipe
 *   POST {name, email, jabatan, tipe, gaji_pokok, password, aktif}     → tambah
 *   PUT  {id, name, email, jabatan, tipe, gaji_pokok, aktif, password?} → ubah (password kosong = tidak diganti)
 *   GET  ?sandi=ID                                                     → kata sandi terkini + riwayat (includes/sandi.php)
 *   GET  ?daftar=1                                                     → kode link form pendaftaran ('' = ditutup)
 *   PATCH {buka: bool, ganti?: bool}                                   → buka / tutup form pendaftaran, ganti = kode baru
 *   DELETE ?id= {pin}                                                  → hapus akun permanen, wajib kode sandi hapus.
 *          Ditolak (409) bila akun punya riwayat (job, slip, absen, jurnal, tugas) → nonaktifkan saja agar riwayat utuh.
 *   Semua tipe: alamat, role_kerja, bank, no_rekening, atas_nama (opsional; lihat includes/daftar.php).
 *   Pendaftar dari form (daftar_at terisi, nonaktif) tampil paling atas; in-house boleh gaji pokok 0 selama nonaktif.
 *   tarif_khusus: {tarif_output_id: {fee, tampil}} (freelance saja) → tarif yang DIPAKAI orang ini (tampil=true),
 *                 dengan harga khusus opsional (kosong = tarif umum). Tarif yang tidak dipilih tidak terlihat
 *                 oleh freelancer itu (mis. videografer hanya melihat VIDEOGRAPHER).
 * Tipe: 'inhouse' (gaji pokok wajib, > 0), 'freelance' (gaji pokok 0), atau 'intern' (anak magang: gaji 0, tanpa
 *       tarif; wajib magang_mulai/magang_selesai; divisi, jam_masuk (08:00), jam_pulang (16:00), mentor_id opsional).
 *       Intern juga: guru_id (akun bertipe guru, WAJIB — kosong → otomatis bila tepat satu guru dengan sekolah sama),
 *       sekolah (asal sekolah) & kelas (kelas / jurusan). Guru: siswa_ids [] → daftar siswa bimbingan.
 *       'guru' (guru pendamping sekolah): hanya nama, email, whatsapp, sekolah — tanpa gaji, tarif, jam kerja;
 *       bukan crew, tanpa slip / absen / jadwal. Banner guru: kota_sekolah, logo_sekolah (data URL PNG/JPG/WebP ≤ 1 MB;
 *       kosong = tidak diubah) dan hapus_logo = true untuk menghapus logo. Satu guru → banyak intern; satu intern → satu guru
 *       UTAMA (users.guru_id) + guru tambahan (tabel guru_siswa) yang ikut memantau.
 * Akun tidak dihapus (slip lama tetap utuh) — cukup dinonaktifkan; akun nonaktif tidak bisa login
 * dan session yang masih ada langsung berakhir (lihat auth-check.php).
 * Setelah simpan, baris crew transaksi dengan nama sama otomatis ditautkan ke akun ini.
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/slip.php';
require_once __DIR__ . '/../includes/guru.php';
require_once __DIR__ . '/../includes/sandi.php';
require_once __DIR__ . '/../includes/daftar.php';
require_once __DIR__ . '/../includes/pin.php';

function staff_list(): array
{
    $rows = db()->query("SELECT u.id, u.name, u.email, u.jabatan, u.tipe, u.gaji_pokok, u.aktif, u.foto,
            u.batch, u.divisi, u.magang_mulai, u.magang_selesai, u.jam_masuk, u.jam_pulang, u.mentor_id, m.name AS mentor_name,
            u.alamat, u.darurat_wa, u.darurat_nama, u.role_kerja, u.bank, u.no_rekening, u.atas_nama, u.daftar_at, u.form_update_at,
            u.whatsapp, u.sekolah, u.panggilan, u.kelas, u.kota_sekolah, u.logo_sekolah, u.guru_id, g.name AS guru_name, g.whatsapp AS guru_wa,
            (SELECT COUNT(*) FROM users x WHERE x.tipe = 'intern' AND x.aktif = 1
               AND (x.guru_id = u.id OR x.id IN (SELECT gs.intern_id FROM guru_siswa gs WHERE gs.guru_id = u.id))) AS siswa,
            (SELECT COUNT(DISTINCT tc.transaction_id) FROM transaction_crew tc WHERE tc.user_id = u.id) AS jobs,
            (SELECT COUNT(*) FROM slip s WHERE s.user_id = u.id AND s.status = 'diajukan') AS pending, " . STAFF_RIWAYAT_SQL . "
        FROM users u LEFT JOIN users m ON m.id = u.mentor_id LEFT JOIN users g ON g.id = u.guru_id
        WHERE u.role = 'karyawan' ORDER BY (u.daftar_at IS NOT NULL AND u.aktif = 0) DESC, u.aktif DESC, u.name")->fetchAll();
    // Guru tambahan per intern: [intern_id => [[id, name], ...]]
    $tambahan = [];
    foreach (db()->query('SELECT gs.intern_id, g.id, g.name FROM guru_siswa gs JOIN users g ON g.id = gs.guru_id ORDER BY g.name') as $r) {
        $tambahan[(int)$r['intern_id']][] = ['id' => (int)$r['id'], 'name' => $r['name']];
    }
    $khusus = [];
    foreach (db()->query('SELECT user_id, tarif_output_id, fee, tampil FROM tarif_khusus') as $r) {
        $khusus[(int)$r['user_id']][(string)$r['tarif_output_id']] = [
            'fee' => $r['fee'] === null ? null : (int)$r['fee'], 'tampil' => (bool)$r['tampil'],
        ];
    }
    return array_map(fn($r) => [
        'id' => (int)$r['id'], 'name' => $r['name'], 'email' => $r['email'], 'jabatan' => $r['jabatan'],
        'tipe' => $r['tipe'], 'gaji_pokok' => (int)$r['gaji_pokok'], 'aktif' => (bool)$r['aktif'], 'foto' => $r['foto'],
        'jobs' => (int)$r['jobs'], 'pending' => (int)$r['pending'],
        'riwayat' => staff_riwayat_teks($r),   // '' = boleh dihapus permanen
        'alamat' => $r['alamat'], 'darurat_wa' => $r['darurat_wa'], 'darurat_nama' => $r['darurat_nama'], 'role_kerja' => $r['role_kerja'], 'bank' => $r['bank'], 'no_rekening' => $r['no_rekening'], 'atas_nama' => $r['atas_nama'],
        'form_update_at' => $r['form_update_at'],   // terakhir diperbarui sendiri lewat form pendaftaran
        'daftar_at' => $r['daftar_at'], 'pendaftar' => $r['daftar_at'] !== null && !(int)$r['aktif'],   // dari form, belum diaktifkan
        'tarif_khusus' => (object)($khusus[(int)$r['id']] ?? []),   // {tarif_output_id: {fee, tampil}}
        // Anak magang
        'batch' => $r['batch'] === null ? null : (int)$r['batch'],
        'divisi' => $r['divisi'], 'magang_mulai' => $r['magang_mulai'], 'magang_selesai' => $r['magang_selesai'],
        'jam_masuk' => $r['jam_masuk'] ? substr($r['jam_masuk'], 0, 5) : null, 'jam_pulang' => $r['jam_pulang'] ? substr($r['jam_pulang'], 0, 5) : null,
        'mentor_id' => $r['mentor_id'] === null ? null : (int)$r['mentor_id'], 'mentor' => $r['mentor_name'],
        'kelas' => $r['kelas'], 'guru_id' => $r['guru_id'] === null ? null : (int)$r['guru_id'],
        'guru' => $r['guru_name'], 'guru_wa' => $r['guru_wa'], 'guru_wa_url' => wa_url($r['guru_wa']),
        'guru_tambahan' => $tambahan[(int)$r['id']] ?? [],   // guru lain yang ikut memantau (guru_siswa)
        // Guru pendamping
        'whatsapp' => $r['whatsapp'], 'wa_url' => wa_url($r['whatsapp']), 'sekolah' => $r['sekolah'], 'panggilan' => $r['panggilan'], 'siswa' => (int)$r['siswa'],
        'kota_sekolah' => $r['kota_sekolah'], 'logo_sekolah' => $r['logo_sekolah'],
        'logo_bawaan' => LOGO_SEKOLAH_BAWAAN[logo_sekolah_key($r['sekolah'])] ?? null,   // file assets/img bila belum upload
    ], $rows);
}

/**
 * Riwayat yang membuat akun TIDAK boleh dihapus permanen (data lain akan ikut hilang / kehilangan orangnya).
 * Kolom: jobs (transaction_crew), n_slip, n_absen, n_jurnal, n_tugas.
 */
const STAFF_RIWAYAT_SQL = "
            (SELECT COUNT(*) FROM slip s WHERE s.user_id = u.id) AS n_slip,
            (SELECT COUNT(*) FROM absensi a WHERE a.user_id = u.id) AS n_absen,
            (SELECT COUNT(*) FROM jurnal j WHERE j.user_id = u.id) AS n_jurnal,
            (SELECT COUNT(*) FROM tugas t WHERE t.pic_id = u.id) AS n_tugas";

/** "3 job, 2 slip gaji" — '' bila tidak ada riwayat */
function staff_riwayat_teks(array $r): string
{
    $out = [];
    foreach (['jobs' => 'job', 'n_slip' => 'slip gaji', 'n_absen' => 'absen', 'n_jurnal' => 'jurnal', 'n_tugas' => 'tugas'] as $k => $label) {
        if ((int)($r[$k] ?? 0) > 0) $out[] = (int)$r[$k] . ' ' . $label;
    }
    return implode(', ', $out);
}

/** Tarif freelance aktif (untuk bagian "Tarif khusus orang ini" di form) */
function freelance_tarif(string $tipe = 'freelance'): array
{
    $st = db()->prepare("SELECT id, nama, fee_per_hari, satuan FROM tarif_output
                         WHERE tipe = ? AND aktif = 1 ORDER BY sort_order, id");
    $st->execute([$tipe]);
    $rows = $st->fetchAll();
    return array_map(fn($r) => ['id' => (int)$r['id'], 'nama' => $r['nama'], 'fee' => (int)$r['fee_per_hari'],
                                'satuan' => satuan_of($r['satuan'])], $rows);
}

/**
 * Simpan tarif yang dipakai: hanya untuk freelance & hanya tarif bertipe freelance; fee kosong/0 = pakai tarif umum.
 * Karyawan in-house → semua tarif khusus dihapus.
 */
function save_tarif_khusus(int $userId, string $tipe, mixed $map): void
{
    $pdo = db();
    $pdo->prepare('DELETE FROM tarif_khusus WHERE user_id = ?')->execute([$userId]);
    if ($tipe !== 'freelance' || !is_array($map)) return;
    $valid = array_flip(array_column(freelance_tarif(), 'id'));
    $ins = $pdo->prepare('INSERT INTO tarif_khusus (user_id, tarif_output_id, fee, tampil) VALUES (?, ?, ?, ?)');
    foreach ($map as $tid => $row) {
        $tid = (int)$tid;
        if (!isset($valid[$tid])) continue;
        // {fee, tampil}; angka saja = format lama (fee)
        $row = is_array($row) ? $row : ['fee' => $row];
        $fee = ($row['fee'] ?? null) === null || $row['fee'] === '' ? 0 : to_rupiah($row['fee']);
        $tampil = !array_key_exists('tampil', $row) || !empty($row['tampil']);
        // Freelancer hanya melihat tarif yang dipilih di sini; tidak dipilih = tidak disimpan (tidak terlihat)
        if ($tampil) $ins->execute([$userId, $tid, $fee > 0 ? $fee : null, 1]);
    }
}

function staff_response(int $status = 200): never
{
    json_response(['ok' => true, 'items' => staff_list(), 'tarif_freelance' => freelance_tarif(), 'tarif_inhouse' => freelance_tarif('inhouse'), 'mentors' => mentor_options(),
                   'gurus' => array_map(fn($g) => ['id' => $g['id'], 'name' => $g['name'], 'sekolah' => $g['sekolah'], 'aktif' => $g['aktif']], guru_all())], $status);
}

function staff_input(array $in, bool $create): array
{
    $name = trim(preg_replace('/\s+/u', ' ', (string)($in['name'] ?? '')));
    $email = mb_strtolower(trim((string)($in['email'] ?? '')));
    $jabatan = trim((string)($in['jabatan'] ?? ''));
    $tipe = (string)($in['tipe'] ?? 'inhouse');
    $password = (string)($in['password'] ?? '');
    if ($name === '' || mb_strlen($name) > 150) json_error('Nama wajib diisi.', 422);
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 190) json_error('Email tidak valid.', 422);
    if (mb_strlen($jabatan) > 100) json_error('Jabatan maksimal 100 karakter.', 422);
    if (!array_key_exists($tipe, TIPE_KARYAWAN)) json_error('Pilih tipe karyawan.', 422);
    $aktif = !isset($in['aktif']) || !empty($in['aktif']) ? 1 : 0;
    $gp = 0;
    if ($tipe === 'inhouse') {
        $gp = to_rupiah($in['gaji_pokok'] ?? 0);
        // Pendaftar baru boleh disimpan dulu tanpa gaji pokok; wajib saat akun diaktifkan
        if ($gp <= 0 && $aktif) json_error('Gaji pokok wajib diisi untuk karyawan in-house.', 422);
    }
    $roleKerja = trim(preg_replace('/\s+/u', ' ', (string)($in['role_kerja'] ?? '')));
    if (mb_strlen($roleKerja) > 60) json_error('Role maksimal 60 karakter.', 422);
    $alamat = trim(preg_replace('/\s+/u', ' ', (string)($in['alamat'] ?? '')));
    if (mb_strlen($alamat) > 300) json_error('Alamat maksimal 300 karakter.', 422);
    $darWa = trim((string)($in['darurat_wa'] ?? ''));
    if ($darWa !== '' && (!preg_match('/^\+?[0-9 ()-]{8,20}$/', $darWa) || strlen(preg_replace('/\D+/', '', $darWa)) < 8)) {
        json_error('Nomor darurat tidak valid (8–20 digit).', 422);
    }
    $darNama = trim(preg_replace('/\s+/u', ' ', (string)($in['darurat_nama'] ?? '')));
    if (mb_strlen($darNama) > 100) json_error('Nama kontak darurat maksimal 100 karakter.', 422);
    $rek = daftar_rekening_input($in, false);
    if (is_string($rek)) json_error($rek, 422);
    if (($create || $password !== '') && strlen($password) < 8) json_error('Kata sandi minimal 8 karakter.', 422);

    // Anak magang: divisi, periode (wajib), jam kerja, mentor (admin / in-house aktif). Tanpa gaji & tarif.
    $intern = ['divisi' => null, 'mulai' => null, 'selesai' => null, 'jam_masuk' => null, 'jam_pulang' => null, 'mentor_id' => null,
               'guru_id' => null, 'kelas' => null, 'intern_sekolah' => null, 'batch' => null];
    if ($tipe === 'intern') {
        $date = fn($v) => is_string($v) && preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $v, $m) && checkdate((int)$m[2], (int)$m[3], (int)$m[1]) ? $v : null;
        $time = fn($v, $def) => is_string($v) && preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $v) ? $v : ($v === null || $v === '' ? $def : false);
        $divisi = trim((string)($in['divisi'] ?? ''));
        if (mb_strlen($divisi) > 100) json_error('Divisi maksimal 100 karakter.', 422);
        $mulai = $date($in['magang_mulai'] ?? null);
        $selesai = $date($in['magang_selesai'] ?? null);
        if (!$mulai || !$selesai) json_error('Isi tanggal mulai dan selesai magang.', 422);
        if ($selesai < $mulai) json_error('Tanggal selesai magang harus sesudah tanggal mulai.', 422);
        // Batch kosong: akun lama tetap di batch-nya, akun baru ditentukan otomatis dari tanggal mulai
        $batch = trim((string)($in['batch'] ?? ''));
        if ($batch !== '' && (!ctype_digit($batch) || (int)$batch < 1 || (int)$batch > 999)) json_error('Batch harus angka 1–999.', 422);
        if ($batch === '' && !$create) {
            $st = db()->prepare("SELECT batch FROM users WHERE id = ? AND tipe = 'intern'");
            $st->execute([(int)($in['id'] ?? 0)]);
            $batch = (string)($st->fetchColumn() ?: '');
        }
        $jm = $time($in['jam_masuk'] ?? null, '08:00');
        $jp = $time($in['jam_pulang'] ?? null, '16:00');
        if ($jm === false || $jp === false) json_error('Format jam tidak valid (JJ:MM).', 422);
        if ($jp <= $jm) json_error('Jam pulang harus sesudah jam masuk.', 422);
        $mentor = null;
        if (!empty($in['mentor_id'])) {
            $st = db()->prepare("SELECT id FROM users WHERE id = ? AND aktif = 1 AND (role = 'admin' OR (role = 'karyawan' AND tipe = 'inhouse'))");
            $st->execute([(int)$in['mentor_id']]);
            $mentor = $st->fetchColumn();
            if ($mentor === false) json_error('Mentor harus akun admin atau karyawan in-house yang aktif.', 422);
            $mentor = (int)$mentor;
        }
        $guruId = null;
        if (!empty($in['guru_id'])) {
            $st = db()->prepare("SELECT id FROM users WHERE id = ? AND role = 'karyawan' AND tipe = 'guru'");
            $st->execute([(int)$in['guru_id']]);
            $guruId = $st->fetchColumn();
            if ($guruId === false) json_error('Guru pendamping harus akun bertipe Guru Pendamping.', 422);
            $guruId = (int)$guruId;
        }
        $kelas = trim((string)($in['kelas'] ?? ''));
        if (mb_strlen($kelas) > 100) json_error('Kelas/Jurusan maksimal 100 karakter.', 422);
        $iSekolah = trim(preg_replace('/\s+/u', ' ', (string)($in['sekolah'] ?? '')));
        if (mb_strlen($iSekolah) > 150) json_error('Asal sekolah maksimal 150 karakter.', 422);
        // Guru pendamping wajib: kosong → tautkan otomatis ke satu-satunya guru dari sekolah yang sama
        $guruId ??= guru_by_sekolah($iSekolah);
        if ($guruId === null) json_error('Pilih guru pendamping (atau isi asal sekolah yang sama dengan satu akun guru).', 422);
        $intern = ['divisi' => $divisi === '' ? null : $divisi, 'mulai' => $mulai, 'selesai' => $selesai,
                   'jam_masuk' => $jm, 'jam_pulang' => $jp, 'mentor_id' => $mentor,
                   'guru_id' => $guruId, 'kelas' => $kelas === '' ? null : $kelas, 'intern_sekolah' => $iSekolah === '' ? null : $iSekolah,
                   'batch' => $batch === '' ? batch_otomatis($mulai) : (int)$batch];
    }
    // No. WhatsApp: semua tipe akun (guru, juga crew yang dikirimi info job lewat Fonnte)
    $wa = trim((string)($in['whatsapp'] ?? ''));
    if ($wa !== '' && !preg_match('/^\+?[0-9 ()-]{8,20}$/', $wa)) json_error('Nomor WhatsApp tidak valid (8–20 digit).', 422);
    // Guru pendamping: asal sekolah (tanpa jabatan, gaji, tarif, jam kerja)
    $guru = ['whatsapp' => $wa === '' ? null : $wa, 'sekolah' => null, 'panggilan' => null, 'kota_sekolah' => null, 'logo' => false];
    if ($tipe === 'guru') {
        $sekolah = trim(preg_replace('/\s+/u', ' ', (string)($in['sekolah'] ?? '')));
        if ($sekolah === '') json_error('Asal sekolah wajib diisi untuk guru pendamping.', 422);
        if (mb_strlen($sekolah) > 150) json_error('Asal sekolah maksimal 150 karakter.', 422);
        $panggilan = (string)($in['panggilan'] ?? '');
        if (!in_array($panggilan, ['', 'Pak', 'Bu'], true)) json_error('Panggilan harus Pak atau Bu.', 422);
        $kota = trim(preg_replace('/\s+/u', ' ', (string)($in['kota_sekolah'] ?? '')));
        if (mb_strlen($kota) > 100) json_error('Kota sekolah maksimal 100 karakter.', 422);
        // Logo: logo_sekolah = data URL baru, hapus_logo = true → dihapus, selain itu tidak diubah (false)
        $logo = false;
        if (!empty($in['hapus_logo'])) $logo = null;
        if (is_string($in['logo_sekolah'] ?? null) && str_starts_with($in['logo_sekolah'], 'data:')) {
            $logo = logo_sekolah_parse($in['logo_sekolah']);
            if (is_string($logo)) json_error($logo, 422);
        }
        $guru = ['whatsapp' => $wa === '' ? null : $wa, 'sekolah' => $sekolah, 'panggilan' => $panggilan === '' ? null : $panggilan,
                 'kota_sekolah' => $kota === '' ? null : $kota, 'logo' => $logo];
        $jabatan = '';
        // Siswa bimbingan dari form guru (opsional): hanya id akun intern
        if (isset($in['siswa_ids']) && is_array($in['siswa_ids'])) {
            $guru['siswa_ids'] = array_values(array_unique(array_filter(array_map('intval', $in['siswa_ids']), fn($v) => $v > 0)));
        }
    }
    // Intern: users.sekolah = asal sekolah siswa (dipakai penautan otomatis ke guru)
    if ($tipe === 'intern') $guru['sekolah'] = $intern['intern_sekolah'];
    return [
        'name' => $name, 'email' => $email, 'jabatan' => $jabatan === '' ? null : $jabatan,
        'tipe' => $tipe, 'gaji_pokok' => $gp,
        'aktif' => $aktif,
        'password' => $password,
        'role_kerja' => $tipe === 'guru' || $roleKerja === '' ? null : $roleKerja,
        'bank' => $rek[0], 'no_rekening' => $rek[1], 'atas_nama' => $rek[2],
        'alamat' => $alamat === '' ? null : $alamat,
        'darurat_wa' => $darWa === '' ? null : $darWa, 'darurat_nama' => $darNama === '' ? null : $darNama,
    ] + $intern + $guru;
}

/**
 * Siswa bimbingan dari form guru: intern di $ids dipantau guru ini. Intern tanpa guru utama → guru ini jadi guru
 * UTAMA (users.guru_id); intern yang sudah punya guru utama lain → guru ini jadi guru TAMBAHAN (guru_siswa),
 * guru utamanya tidak berubah. Intern yang tadinya tertaut tapi tidak ada di daftar dilepas
 * (utama → guru_id NULL, tambahan → baris guru_siswa dihapus). Tanpa siswa_ids (null) → tidak diubah.
 */
function save_siswa_bimbingan(int $guruId, ?array $ids): void
{
    if ($ids === null) return;
    $pdo = db();
    if ($ids) {
        $in = implode(',', array_fill(0, count($ids), '?'));
        $pdo->prepare("UPDATE users SET guru_id = NULL WHERE guru_id = ? AND id NOT IN ($in)")->execute([$guruId, ...$ids]);
        $pdo->prepare("DELETE FROM guru_siswa WHERE guru_id = ? AND intern_id NOT IN ($in)")->execute([$guruId, ...$ids]);
        $pdo->prepare("UPDATE users SET guru_id = ? WHERE id IN ($in) AND guru_id IS NULL AND role = 'karyawan' AND tipe = 'intern'")->execute([$guruId, ...$ids]);
        $pdo->prepare("INSERT INTO guru_siswa (guru_id, intern_id)
                       SELECT ?, id FROM users WHERE id IN ($in) AND guru_id <> ? AND role = 'karyawan' AND tipe = 'intern'
                       ON CONFLICT DO NOTHING")->execute([$guruId, ...$ids, $guruId]);
    } else {
        $pdo->prepare('UPDATE users SET guru_id = NULL WHERE guru_id = ?')->execute([$guruId]);
        $pdo->prepare('DELETE FROM guru_siswa WHERE guru_id = ?')->execute([$guruId]);
    }
}

/** Guru utama sebuah intern tidak perlu tercatat juga sebagai guru tambahannya */
function guru_tambahan_rapikan(int $internId): void
{
    db()->prepare('DELETE FROM guru_siswa gs USING users u WHERE u.id = gs.intern_id AND gs.intern_id = ? AND gs.guru_id = u.guru_id')->execute([$internId]);
}

/** Calon mentor: admin & karyawan in-house yang aktif */
function mentor_options(): array
{
    $rows = db()->query("SELECT id, name, role, jabatan FROM users
                         WHERE aktif = 1 AND (role = 'admin' OR (role = 'karyawan' AND tipe = 'inhouse')) ORDER BY role, name")->fetchAll();
    return array_map(fn($r) => ['id' => (int)$r['id'], 'name' => $r['name'],
                                'label' => $r['role'] === 'admin' ? 'Admin' : ($r['jabatan'] ?: 'In-house')], $rows);
}

$method = $_SERVER['REQUEST_METHOD'];

try {
    if ($method === 'GET' && isset($_GET['sandi'])) {
        $sid = (int)$_GET['sandi'];
        $chk = db()->prepare("SELECT 1 FROM users WHERE id = ? AND role = 'karyawan'");
        $chk->execute([$sid]);
        if (!$chk->fetchColumn()) json_error('Karyawan tidak ditemukan.', 404);
        json_response(['ok' => true] + sandi_lihat($sid));
    }
    if ($method === 'GET' && isset($_GET['daftar'])) json_response(['ok' => true, 'token' => daftar_token()]);
    if ($method === 'GET') staff_response();

    // Form pendaftaran: buka (kode lama dipakai lagi kecuali ganti = true) / tutup
    if ($method === 'PATCH') {
        $in = read_json();
        $token = '';
        if (!empty($in['buka'])) {
            $token = empty($in['ganti']) ? daftar_token() : '';
            if ($token === '') $token = daftar_token_baru();
        }
        daftar_set_token($token, (int)$user['id']);
        log_activity((int)$user['id'], $token === '' ? 'daftar_tutup' : (empty($in['ganti']) ? 'daftar_buka' : 'daftar_ganti_link'), 'pengaturan', null);
        json_response(['ok' => true, 'token' => $token]);
    }

    if ($method === 'POST') {
        $in = read_json();
        $d = staff_input($in, true);
        try {
            $st = db()->prepare("INSERT INTO users (name, email, password_hash, must_change_password, role, jabatan, tipe, gaji_pokok, aktif,
                                                    divisi, magang_mulai, magang_selesai, jam_masuk, jam_pulang, mentor_id,
                                                    guru_id, kelas, whatsapp, sekolah, panggilan, kota_sekolah,
                                                    role_kerja, bank, no_rekening, atas_nama, alamat, darurat_wa, darurat_nama, batch)
                                 VALUES (?, ?, ?, 0, 'karyawan', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id");
            $st->execute([$d['name'], $d['email'], password_hash($d['password'], PASSWORD_DEFAULT), $d['jabatan'], $d['tipe'], $d['gaji_pokok'], $d['aktif'],
                           $d['divisi'], $d['mulai'], $d['selesai'], $d['jam_masuk'], $d['jam_pulang'], $d['mentor_id'],
                           $d['guru_id'], $d['kelas'], $d['whatsapp'], $d['sekolah'], $d['panggilan'], $d['kota_sekolah'],
                           $d['role_kerja'], $d['bank'], $d['no_rekening'], $d['atas_nama'], $d['alamat'], $d['darurat_wa'], $d['darurat_nama'], $d['batch']]);
        } catch (PDOException $e) {
            if (is_unique_violation($e)) json_error('Email sudah dipakai akun lain.', 409);
            throw $e;
        }
        $newId = (int)$st->fetchColumn();
        sandi_simpan($newId, $d['password'], 'dibuat', (int)$user['id']);
        save_tarif_khusus($newId, $d['tipe'], $in['tarif_khusus'] ?? null);
        crew_link_user($newId);
        if ($d['tipe'] === 'guru') save_siswa_bimbingan($newId, $d['siswa_ids'] ?? null);
        if ($d['tipe'] === 'intern') guru_tambahan_rapikan($newId);
        if ($d['tipe'] === 'guru' && is_array($d['logo'])) logo_sekolah_save($newId, $d['logo']);
        staff_response(201);
    }

    if ($method === 'PUT') {
        $in = read_json();
        $id = (int)($in['id'] ?? 0);
        $d = staff_input($in, false);
        $chk = db()->prepare("SELECT 1 FROM users WHERE id = ? AND role = 'karyawan'");
        $chk->execute([$id]);
        if (!$chk->fetchColumn()) json_error('Karyawan tidak ditemukan.', 404);
        try {
            // Slip draft ikut tipe & gaji pokok baru saat dibuka berikutnya; slip yang sudah diajukan memakai snapshot
            if ($d['mentor_id'] === $id) json_error('Mentor tidak boleh diri sendiri.', 422);
            if ($d['guru_id'] === $id) json_error('Guru pendamping tidak boleh diri sendiri.', 422);
            db()->prepare('UPDATE users SET name = ?, email = ?, jabatan = ?, tipe = ?, gaji_pokok = ?, aktif = ?,
                             divisi = ?, magang_mulai = ?, magang_selesai = ?, jam_masuk = ?, jam_pulang = ?, mentor_id = ?,
                             guru_id = ?, kelas = ?, whatsapp = ?, sekolah = ?, panggilan = ?, kota_sekolah = ?,
                             role_kerja = ?, bank = ?, no_rekening = ?, atas_nama = ?, alamat = ?, darurat_wa = ?, darurat_nama = ?, batch = COALESCE(?, batch) WHERE id = ?')
                ->execute([$d['name'], $d['email'], $d['jabatan'], $d['tipe'], $d['gaji_pokok'], $d['aktif'],
                           $d['divisi'], $d['mulai'], $d['selesai'], $d['jam_masuk'], $d['jam_pulang'], $d['mentor_id'],
                           $d['guru_id'], $d['kelas'], $d['whatsapp'], $d['sekolah'], $d['panggilan'], $d['kota_sekolah'],
                           $d['role_kerja'], $d['bank'], $d['no_rekening'], $d['atas_nama'], $d['alamat'], $d['darurat_wa'], $d['darurat_nama'], $d['batch'], $id]);
            // Bukan guru lagi → lepaskan siswa yang tadinya dibimbing
            if ($d['tipe'] !== 'guru') {
                db()->prepare('UPDATE users SET guru_id = NULL WHERE guru_id = ?')->execute([$id]);
                db()->prepare('DELETE FROM guru_siswa WHERE guru_id = ?')->execute([$id]);
                logo_sekolah_save($id, null);   // logo sekolah hanya untuk akun guru
            } else {
                save_siswa_bimbingan($id, $d['siswa_ids'] ?? null);
                if ($d['logo'] !== false) logo_sekolah_save($id, $d['logo']);
            }
            if ($d['tipe'] === 'intern') guru_tambahan_rapikan($id);
            else db()->prepare('DELETE FROM guru_siswa WHERE intern_id = ?')->execute([$id]);
        } catch (PDOException $e) {
            if (is_unique_violation($e)) json_error('Email sudah dipakai akun lain.', 409);
            throw $e;
        }
        if ($d['password'] !== '') {
            db()->prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?')
                ->execute([password_hash($d['password'], PASSWORD_DEFAULT), $id]);
            sandi_simpan($id, $d['password'], 'diganti', (int)$user['id']);
        }
        save_tarif_khusus($id, $d['tipe'], $in['tarif_khusus'] ?? null);
        crew_link_user($id);
        staff_response();
    }

    if ($method === 'DELETE') {
        // Wajib kode sandi hapus (dikirim di body, bukan di URL agar tidak tercatat di log)
        $id = (int)($_GET['id'] ?? 0);
        $st = db()->prepare("SELECT u.id, u.name, u.email,
                (SELECT COUNT(DISTINCT tc.transaction_id) FROM transaction_crew tc WHERE tc.user_id = u.id) AS jobs, " . STAFF_RIWAYAT_SQL . "
            FROM users u WHERE u.id = ? AND u.role = 'karyawan'");
        $st->execute([$id]);
        $row = $st->fetch();
        if (!$row) json_error('Karyawan tidak ditemukan.', 404);
        $riwayat = staff_riwayat_teks($row);
        if ($riwayat !== '') {
            json_error("Akun ini punya riwayat ($riwayat). Nonaktifkan saja (hapus centang \"Akun aktif\") supaya riwayatnya tetap utuh.", 409);
        }
        // Data milik akun (tarif khusus, foto, riwayat sandi, relasi guru–siswa) ikut terhapus lewat ON DELETE CASCADE;
        // rujukan lain (mentor, guru pendamping, log) menjadi NULL.
        db()->prepare("DELETE FROM users WHERE id = ? AND role = 'karyawan'")->execute([$id]);
        log_activity((int)$user['id'], 'hapus_karyawan', 'users', $id, ['name' => $row['name'], 'email' => $row['email']]);
        staff_response();
    }

    json_error('Metode tidak diizinkan.', 405);
} catch (PDOException $e) {
    error_log('[staff] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
