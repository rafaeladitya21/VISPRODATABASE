<?php
/**
 * Salinan kata sandi karyawan yang BISA DIBACA ADMIN (permintaan pemilik: admin bisa melihat sandi
 * karyawan yang lupa). Login tetap memakai users.password_hash (bcrypt); kolom ini hanya untuk dilihat.
 *
 * - users.password_enc   : sandi terkini, terenkripsi AES-256-GCM
 * - password_history     : semua sandi yang pernah dipakai (sumber: dibuat / diganti oleh admin, atau
 *                          tercatat saat login — untuk akun lama yang sandinya belum pernah tersimpan)
 *
 * Kunci: env PASSWORD_VIEW_KEY bila diisi; kalau tidak, diturunkan dari kredensial database
 * (sama di lokal & Vercel karena memakai database yang sama). Mengganti kunci / password database
 * membuat salinan lama tidak terbaca lagi (login tidak terpengaruh) — sandi tercatat ulang saat
 * admin mengganti sandi atau karyawan login berikutnya.
 */
declare(strict_types=1);

function sandi_key(): string
{
    $k = getenv('PASSWORD_VIEW_KEY');
    if ($k !== false && $k !== '') return hash('sha256', 'mhub-sandi|' . $k, true);
    [$host, , $name, $dbUser, $pass] = db_config();
    return hash('sha256', "mhub-sandi|$dbUser|$pass|$name", true);
}

function sandi_encrypt(string $plain): string
{
    $iv = random_bytes(12);
    $ct = openssl_encrypt($plain, 'aes-256-gcm', sandi_key(), OPENSSL_RAW_DATA, $iv, $tag);
    if ($ct === false) throw new RuntimeException('Enkripsi kata sandi gagal.');
    return 'v1:' . base64_encode($iv . $tag . $ct);
}

/** null bila kosong / rusak / kunci sudah berbeda */
function sandi_decrypt(?string $enc): ?string
{
    if ($enc === null || !str_starts_with($enc, 'v1:')) return null;
    $raw = base64_decode(substr($enc, 3), true);
    if ($raw === false || strlen($raw) < 29) return null;
    $out = openssl_decrypt(substr($raw, 28), 'aes-256-gcm', sandi_key(), OPENSSL_RAW_DATA, substr($raw, 0, 12), substr($raw, 12, 16));
    return $out === false ? null : $out;
}

/** Simpan sandi terkini + catat di riwayat. $sumber: 'dibuat' | 'diganti' | 'login' */
function sandi_simpan(int $userId, string $plain, string $sumber, ?int $olehId = null): void
{
    $enc = sandi_encrypt($plain);
    db()->prepare('UPDATE users SET password_enc = ? WHERE id = ?')->execute([$enc, $userId]);
    db()->prepare('INSERT INTO password_history (user_id, password_enc, sumber, diset_oleh) VALUES (?, ?, ?, ?)')
        ->execute([$userId, $enc, $sumber, $olehId]);
}

/** Untuk admin: sandi terkini + riwayat (terbaru dulu) */
function sandi_lihat(int $userId): array
{
    $st = db()->prepare('SELECT password_enc FROM users WHERE id = ?');
    $st->execute([$userId]);
    $cur = $st->fetchColumn();
    $st = db()->prepare('SELECT h.password_enc, h.sumber, h.created_at, o.name AS oleh
                         FROM password_history h LEFT JOIN users o ON o.id = h.diset_oleh
                         WHERE h.user_id = ? ORDER BY h.created_at DESC, h.id DESC LIMIT 30');
    $st->execute([$userId]);
    $hist = array_map(fn($r) => [
        'sandi' => sandi_decrypt($r['password_enc']), 'sumber' => $r['sumber'],
        'waktu' => $r['created_at'], 'oleh' => $r['oleh'],
    ], $st->fetchAll());
    return [
        'tersimpan' => $cur !== false && $cur !== null,
        'sekarang'  => $cur ? sandi_decrypt($cur) : null,
        'riwayat'   => $hist,
    ];
}
