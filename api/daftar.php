<?php
/**
 * API form pendaftaran karyawan — PUBLIK (tanpa login), dijaga kode link (lihat includes/daftar.php).
 *   POST {k, name, whatsapp, darurat_wa, darurat_nama, email, alamat, role_kerja, tipe (inhouse|freelance|intern), bank, no_rekening, atas_nama, foto?, password, password2, situs}
 *        foto = data URL opsional, sudah diperkecil di browser (≤ 80 KB) → foto profil akun (user_foto)
 *        → email / nama sudah ada (akun karyawan) : akun itu DIPERBARUI (WA, alamat, role, rekening; jabatan diatur Admin) — job, slip,
 *          riwayat tetap; nama, email login, kata sandi, tipe, gaji & status aktif tidak diubah.
 *        → selain itu: akun karyawan baru, NONAKTIF sampai Admin mengaktifkan di Akun Karyawan.
 * "situs" = field jebakan yang tersembunyi dari manusia; terisi → dianggap bot (dibalas sukses palsu).
 */
declare(strict_types=1);
require_once __DIR__ . '/../includes/db.php';
require_once __DIR__ . '/../includes/daftar.php';
require_once __DIR__ . '/../includes/sandi.php';
require_once __DIR__ . '/../includes/karyawan.php';
require_once __DIR__ . '/../includes/loginlog.php';
require_once __DIR__ . '/../includes/guru.php';
/* Intern: sekolah, kelas, magang_mulai, magang_selesai wajib; rekening opsional; guru pendamping otomatis bila tepat
   satu akun guru dari sekolah yang sama (selain itu diisi Admin sebelum mengaktifkan). Jam kerja default 08:00–16:00. */

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') json_error('Metode tidak diizinkan.', 405);

try {
    $in = read_json();
    if (!daftar_token_valid((string)($in['k'] ?? ''))) {
        json_error('Form pendaftaran sudah ditutup atau link tidak berlaku. Minta link baru ke Admin.', 403);
    }
    if (trim((string)($in['situs'] ?? '')) !== '') json_response(['ok' => true]);

    $name = trim(preg_replace('/\s+/u', ' ', (string)($in['name'] ?? '')));
    $email = mb_strtolower(trim((string)($in['email'] ?? '')));
    $wa = trim((string)($in['whatsapp'] ?? ''));
    $alamat = trim(preg_replace('/\s+/u', ' ', (string)($in['alamat'] ?? '')));
    $darWa = trim((string)($in['darurat_wa'] ?? ''));
    $darNama = trim(preg_replace('/\s+/u', ' ', (string)($in['darurat_nama'] ?? '')));
    $role = trim(preg_replace('/\s+/u', ' ', (string)($in['role_kerja'] ?? '')));
    $tipe = (string)($in['tipe'] ?? '');
    $pass = (string)($in['password'] ?? '');

    if ($name === '' || mb_strlen($name) > 150) json_error('Isi nama lengkap (maks. 150 karakter).', 422);
    if (!preg_match('/^\+?[0-9 ()-]{8,20}$/', $wa) || strlen(preg_replace('/\D+/', '', $wa)) < 8) {
        json_error('Nomor telepon / WhatsApp tidak valid (8–20 digit).', 422);
    }
    if (!preg_match('/^\+?[0-9 ()-]{8,20}$/', $darWa) || strlen(preg_replace('/\D+/', '', $darWa)) < 8) {
        json_error('Nomor darurat tidak valid (8–20 digit).', 422);
    }
    if (preg_replace('/\D+/', '', $darWa) === preg_replace('/\D+/', '', $wa)) json_error('Nomor darurat harus nomor keluarga / kerabat, bukan nomor kamu sendiri.', 422);
    if ($darNama === '' || mb_strlen($darNama) > 100) json_error('Isi nama & hubungan kontak darurat (maks. 100 karakter).', 422);
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 190) json_error('Alamat Gmail tidak valid.', 422);
    if (mb_strlen($alamat) < 10) json_error('Isi alamat rumah lengkap.', 422);
    if (mb_strlen($alamat) > 300) json_error('Alamat maksimal 300 karakter.', 422);
    if ($role === '' || mb_strlen($role) > 60) json_error('Isi role (mis. Videographer).', 422);
    if (!in_array($tipe, ['inhouse', 'freelance', 'intern'], true)) json_error('Pilih status kerja: In-house, Freelance, atau Intern.', 422);
    $magang = null;
    if ($tipe === 'intern') {
        $tgl = fn($v) => is_string($v) && preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $v, $m) && checkdate((int)$m[2], (int)$m[3], (int)$m[1]) ? $v : null;
        $sekolah = trim(preg_replace('/\s+/u', ' ', (string)($in['sekolah'] ?? '')));
        $kelas = trim(preg_replace('/\s+/u', ' ', (string)($in['kelas'] ?? '')));
        $mulai = $tgl($in['magang_mulai'] ?? null);
        $selesai = $tgl($in['magang_selesai'] ?? null);
        if ($sekolah === '' || mb_strlen($sekolah) > 150) json_error('Isi asal sekolah / kampus.', 422);
        if ($kelas === '' || mb_strlen($kelas) > 100) json_error('Isi kelas / jurusan.', 422);
        if (!$mulai) json_error('Isi tanggal mulai magang.', 422);
        if (!$selesai) json_error('Isi tanggal selesai magang.', 422);
        if ($selesai < $mulai) json_error('Tanggal selesai magang harus sesudah tanggal mulai.', 422);
        $magang = ['sekolah' => $sekolah, 'kelas' => $kelas, 'mulai' => $mulai, 'selesai' => $selesai];
    }
    $rek = daftar_rekening_input($in, $tipe !== 'intern');
    if (is_string($rek)) json_error($rek, 422);
    [$bank, $noRek, $atas] = $rek;
    $foto = daftar_foto_parse($in['foto'] ?? '');
    if (is_string($foto)) json_error($foto, 422);
    if (strlen($pass) < 8) json_error('Kata sandi minimal 8 karakter.', 422);
    if (strlen($pass) > 72) json_error('Kata sandi maksimal 72 karakter.', 422);
    if ($pass !== (string)($in['password2'] ?? '')) json_error('Ulangi kata sandi tidak sama.', 422);

    // Batas per IP per jam: pendaftaran baru + pembaruan (dicatat di log_aktivitas dengan ip)
    $ip = loginlog_ip();
    $st = db()->prepare("SELECT COUNT(*) FROM log_aktivitas
                         WHERE aksi IN ('daftar', 'daftar_update') AND created_at > LOCALTIMESTAMP(0) - INTERVAL '1 hour'
                           AND (CASE WHEN aksi IN ('daftar', 'daftar_update') AND detail LIKE '{%' THEN detail::jsonb->>'ip' END) = ?");
    $st->execute([$ip]);
    if ((int)$st->fetchColumn() >= DAFTAR_MAKS_PER_JAM) json_error('Terlalu banyak pengiriman dari jaringan ini. Coba lagi 1 jam lagi.', 429);

    // Akun yang sudah ada → DIPERBARUI (tidak dibuat dobel, tidak ada yang dihapus):
    //   1) email sama, atau 2) nama sama persis (huruf besar/kecil & spasi diabaikan) dengan tepat SATU akun karyawan.
    $cols = 'id, name, email, role, tipe, jabatan, whatsapp, darurat_wa, darurat_nama, alamat, role_kerja, bank, no_rekening, atas_nama, sekolah, kelas, magang_mulai, magang_selesai';
    $st = db()->prepare("SELECT $cols FROM users WHERE email = ?");
    $st->execute([$email]);
    $lama = $st->fetch() ?: null;
    if ($lama && ($lama['role'] !== 'karyawan' || $lama['tipe'] === 'guru')) {
        json_error('Email ini dipakai akun lain. Pakai Gmail pribadi kamu.', 409);
    }
    if (!$lama) {
        $st = db()->prepare("SELECT $cols FROM users WHERE role = 'karyawan' AND tipe <> 'guru' AND " . sprintf(SQL_NAME_KEY, 'name') . ' = ? LIMIT 2');
        $st->execute([name_key($name)]);
        $cocok = $st->fetchAll();
        if (count($cocok) === 1) $lama = $cocok[0];
    }

    if ($lama) {
        // Hanya data kontak, alamat, role & rekening. Jabatan, nama, email login, kata sandi, tipe, gaji, status aktif TIDAK diubah.
        $id = (int)$lama['id'];
        // Rekening kosong (mis. intern) tidak menghapus rekening lama
        $adaRek = $noRek !== null;
        db()->prepare('UPDATE users SET whatsapp = ?, darurat_wa = ?, darurat_nama = ?, alamat = ?, role_kerja = ?, bank = COALESCE(?, bank), no_rekening = COALESCE(?, no_rekening),
                                         atas_nama = COALESCE(?, atas_nama), form_update_at = LOCALTIMESTAMP(0) WHERE id = ?')
            ->execute([$wa, $darWa, $darNama, $alamat, $role, $bank, $noRek, $adaRek ? ($atas ?? $lama['name']) : null, $id]);
        // Akun intern: sekolah, kelas & periode magang ikut diperbarui (guru pendamping tidak diubah)
        if ($magang && $lama['tipe'] === 'intern') {
            db()->prepare('UPDATE users SET sekolah = ?, kelas = ?, magang_mulai = ?, magang_selesai = ? WHERE id = ?')
                ->execute([$magang['sekolah'], $magang['kelas'], $magang['mulai'], $magang['selesai'], $id]);
        }
        $kunci = ['whatsapp', 'darurat_wa', 'darurat_nama', 'alamat', 'role_kerja', 'bank', 'no_rekening', 'atas_nama', 'sekolah', 'kelas', 'magang_mulai', 'magang_selesai'];
        log_activity($id, 'daftar_update', 'users', $id, [
            'ip' => $ip,
            'sebelum' => array_intersect_key($lama, array_flip($kunci)),
            'form' => ['name' => $name, 'email' => $email, 'tipe' => $tipe],   // nama/email/tipe dari form (tidak diterapkan)
        ]);
        if ($foto) daftar_foto_simpan($id, $foto);   // foto baru menggantikan foto lama
        json_response(['ok' => true, 'name' => $lama['name'], 'mode' => 'update',
                       'email' => $lama['email'], 'email_beda' => mb_strtolower((string)$lama['email']) !== $email]);
    }

    try {
        $st = db()->prepare("INSERT INTO users (name, email, password_hash, must_change_password, role, jabatan, tipe, gaji_pokok, aktif,
                                                whatsapp, darurat_wa, darurat_nama, alamat, role_kerja, bank, no_rekening, atas_nama, daftar_at, daftar_ip,
                                                sekolah, kelas, magang_mulai, magang_selesai, jam_masuk, jam_pulang, guru_id, batch)
                             VALUES (?, ?, ?, 0, 'karyawan', ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, LOCALTIMESTAMP(0), ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id");
        $st->execute([$name, $email, password_hash($pass, PASSWORD_DEFAULT), null, $tipe,
                      $wa, $darWa, $darNama, $alamat, $role, $bank, $noRek, $noRek !== null ? ($atas ?? $name) : null, $ip,
                      $magang['sekolah'] ?? null, $magang['kelas'] ?? null, $magang['mulai'] ?? null, $magang['selesai'] ?? null,
                      $magang ? '08:00' : null, $magang ? '16:00' : null, $magang ? guru_by_sekolah($magang['sekolah']) : null,
                      $magang ? batch_otomatis($magang['mulai']) : null]);
    } catch (PDOException $e) {
        if (is_unique_violation($e)) json_error('Email ini sudah terdaftar. Coba kirim lagi.', 409);
        throw $e;
    }
    $id = (int)$st->fetchColumn();
    sandi_simpan($id, $pass, 'dibuat', null);
    crew_link_user($id);
    if ($foto) daftar_foto_simpan($id, $foto);
    log_activity($id, 'daftar', 'users', $id, ['ip' => $ip, 'tipe' => $tipe, 'role' => $role]);
    json_response(['ok' => true, 'name' => $name, 'mode' => 'baru'], 201);
} catch (PDOException $e) {
    error_log('[daftar] ' . $e->getMessage());
    json_error('Gagal menyimpan. Coba lagi beberapa saat lagi.', 500);
}
