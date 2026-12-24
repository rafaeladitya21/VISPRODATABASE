<?php
/**
 * Form pendaftaran karyawan (daftar.php + api/daftar.php).
 *
 * - Admin membuka/menutup form di Akun Karyawan → tombol "Form Pendaftaran". Link berisi kode acak
 *   (pengaturan.daftar_token); kosong = form ditutup. "Ganti link" membuat kode baru → link lama mati.
 * - Karyawan mengisi: nama lengkap, No. WhatsApp, email (Gmail), role, jabatan, In-house/Freelance,
 *   bank + nomor rekening + atas nama. Tanpa kata sandi (login lewat Google dengan email itu).
 * - Hasilnya langsung menjadi akun di Akun Karyawan, tetapi NONAKTIF (daftar_at terisi, kartu "Pendaftar baru")
 *   sampai Admin memeriksa, mengisi gaji pokok (in-house), lalu mencentang "Akun aktif".
 * - Pembatasan: maks. DAFTAR_MAKS_PER_JAM pendaftaran per IP per jam + field jebakan (honeypot) untuk bot.
 */
declare(strict_types=1);

const DAFTAR_MAKS_PER_JAM = 5;
/** Saran pilihan (boleh diketik bebas) */
const DAFTAR_ROLE = ['Photographer', 'Videographer', 'Editor', 'Visual Jockey', 'Drone Pilot', 'Pilot FPV',
                     'Livecam Operator', 'Campers', 'Operator', 'PIC'];
const DAFTAR_JABATAN = ['Crew', 'Staff', 'Koordinator', 'PIC', 'Kepala Divisi'];
const DAFTAR_BANK = ['BCA', 'BRI', 'BNI', 'Mandiri', 'BSI', 'Bank Jatim', 'CIMB Niaga', 'Permata', 'BTN', 'Danamon',
                     'SeaBank', 'Bank Jago', 'blu by BCA', 'DANA', 'GoPay', 'OVO', 'ShopeePay'];

/** Bank yang paling banyak dipakai tim → langsung terlihat di form; sisanya di balik tombol "Bank lain" */
const DAFTAR_BANK_UTAMA = ['BCA', 'BRI', 'Mandiri', 'SeaBank', 'DANA'];

/** Logo berupa ikon tanpa tulisan → nama bank tetap ditampilkan di bawah logo */
const DAFTAR_BANK_IKON = ['DANA'];

/** Kunci file logo: nama bank → assets/img/bank/{kunci}.png (huruf kecil, tanpa spasi/tanda baca) */
function bank_key(?string $bank): string
{
    return preg_replace('/[^a-z0-9]+/', '', mb_strtolower((string)$bank));
}

/** URL logo bank (relatif ke root aplikasi) atau null bila belum ada file logonya */
function bank_logo(?string $bank): ?string
{
    // "Bank BCA" = "BCA", "Jatim" = "Bank Jatim"
    $k = bank_key($bank);
    if ($k === '') return null;
    foreach ([$k, preg_replace('/^bank/', '', $k), "bank$k"] as $c) {
        if ($c !== '' && is_file(dirname(__DIR__) . "/assets/img/bank/$c.png")) return "assets/img/bank/$c.png";
    }
    return null;
}

/** {kunci: url logo} semua bank yang punya file logo — untuk JavaScript (pratinjau logo saat mengetik) */
function bank_logo_map(): array
{
    $out = [];
    foreach (glob(dirname(__DIR__) . '/assets/img/bank/*.png') ?: [] as $f) {
        $out[basename($f, '.png')] = 'assets/img/bank/' . basename($f);
    }
    return $out;
}

/** Kode link yang berlaku ('' = form ditutup) */
function daftar_token(): string
{
    return setting('daftar_token');
}

/** Simpan kode link baru ('' = tutup form) */
function daftar_set_token(string $token, ?int $olehId): void
{
    db()->prepare("INSERT INTO pengaturan (key, value, updated_at, updated_by) VALUES ('daftar_token', ?, LOCALTIMESTAMP(0), ?)
                   ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by")
        ->execute([$token, $olehId]);
}

function daftar_token_baru(): string
{
    return bin2hex(random_bytes(12));
}

/** Kode dari link cocok dengan kode yang berlaku (form terbuka) */
function daftar_token_valid(string $k): bool
{
    $t = daftar_token();
    return $t !== '' && $k !== '' && hash_equals($t, $k);
}

/** Nomor rekening: hanya angka (spasi / titik / strip dibuang), 5–30 digit. null = kosong, false = tidak valid */
function daftar_rekening(mixed $v): string|null|false
{
    $raw = trim((string)$v);
    if ($raw === '') return null;
    if (!preg_match('/^[0-9 .\-]+$/', $raw)) return false;
    $d = preg_replace('/\D+/', '', $raw);
    return strlen($d) >= 5 && strlen($d) <= 30 ? $d : false;
}

/**
 * Validasi data rekening (dipakai form pendaftaran & Admin → Ubah karyawan).
 * $wajib = true untuk form pendaftaran. Mengembalikan [bank, no_rekening, atas_nama] atau pesan error (string).
 */
function daftar_rekening_input(array $in, bool $wajib): array|string
{
    $bank = trim(preg_replace('/\s+/u', ' ', (string)($in['bank'] ?? '')));
    $atas = trim(preg_replace('/\s+/u', ' ', (string)($in['atas_nama'] ?? '')));
    $rek = daftar_rekening($in['no_rekening'] ?? '');
    if (mb_strlen($bank) > 60) return 'Nama bank maksimal 60 karakter.';
    if (mb_strlen($atas) > 150) return 'Nama pemilik rekening maksimal 150 karakter.';
    if ($rek === false) return 'Nomor rekening hanya angka, 5–30 digit.';
    if ($wajib && $bank === '') return 'Isi nama bank / e-wallet.';
    if ($wajib && $rek === null) return 'Isi nomor rekening.';
    if ($rek !== null && $bank === '') return 'Isi nama bank untuk nomor rekening ini.';
    return [$bank === '' ? null : $bank, $rek, $atas === '' ? null : $atas];
}

/** Foto profil dari form: sudah diperkecil di browser (persegi ≤ 320 px, JPEG/WebP) → maks. 80 KB di database */
const DAFTAR_FOTO_MAX_BYTES = 80 * 1024;

/**
 * Data URL foto → [mime, base64] siap simpan; null = tidak ada foto; string = pesan error.
 */
function daftar_foto_parse(mixed $data): array|string|null
{
    $data = (string)$data;
    if ($data === '') return null;
    if (!preg_match('#^data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$#', $data, $m)) return 'Foto harus JPG, PNG, atau WebP.';
    $bin = base64_decode($m[2], true);
    if ($bin === false || strlen($bin) > DAFTAR_FOTO_MAX_BYTES) return 'Ukuran foto terlalu besar. Pilih foto lain.';
    $info = @getimagesizefromstring($bin);
    if (!$info || $info['mime'] !== $m[1] || $info[0] < 32 || $info[1] < 32 || $info[0] > 512 || $info[1] > 512) {
        return 'File foto tidak valid.';
    }
    return [$m[1], base64_encode($bin)];
}

/** Pasang foto profil akun (tabel user_foto + users.foto = URL berversi, sama dengan api/foto.php) */
function daftar_foto_simpan(int $uid, array $foto): void
{
    [$mime, $b64] = $foto;
    db()->prepare('INSERT INTO user_foto (user_id, mime, data) VALUES (?, ?, ?)
                   ON CONFLICT (user_id) DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data, updated_at = LOCALTIMESTAMP(0)')
        ->execute([$uid, $mime, $b64]);
    db()->prepare('UPDATE users SET foto = ? WHERE id = ?')
        ->execute(['api/foto.php?id=' . $uid . '&v=' . substr(md5($b64), 0, 10), $uid]);
}
