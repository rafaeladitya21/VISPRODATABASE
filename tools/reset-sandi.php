<?php
/**
 * Reset kata sandi akun (termasuk ADMIN) dari laptop — untuk pemilik yang lupa sandi.
 * Jalankan di terminal sendiri (bukan di hosting; folder tools/ tidak diupload ke Vercel):
 *
 *   C:\xampp\php\php.exe tools\reset-sandi.php
 *
 * Skrip menampilkan daftar akun admin, minta ID akun, lalu kata sandi baru (diketik 2x, min. 8 karakter).
 * Yang diubah: users.password_hash (bcrypt) — sama dengan login biasa. Session lama akun itu ikut dihapus.
 * Memakai database dari .env (DATABASE_URL), jadi berlaku juga untuk aplikasi di Vercel.
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require_once __DIR__ . '/../includes/db.php';

function tanya(string $teks): string
{
    echo $teks;
    $v = fgets(STDIN);
    return $v === false ? '' : trim($v);
}

$pdo = db();
echo "\nAkun ADMIN:\n";
foreach ($pdo->query("SELECT id, name, email, aktif FROM users WHERE role = 'admin' ORDER BY id") as $r) {
    printf("  [%d] %s  <%s>%s\n", $r['id'], $r['name'], $r['email'], $r['aktif'] ? '' : '  (nonaktif)');
}
// ID boleh langsung diberikan: php tools/reset-sandi.php 2
$id = (int)($argv[1] ?? 0) ?: (int)tanya("\nID akun yang di-reset (mis. 2): ");
$st = $pdo->prepare('SELECT id, name, email, role FROM users WHERE id = ?');
$st->execute([$id]);
$u = $st->fetch();
if (!$u) exit("Akun tidak ditemukan. Batal.\n");
echo "Akun: {$u['name']} <{$u['email']}> ({$u['role']})\n";
echo "Catatan: kata sandi yang diketik akan terlihat di layar ini — pastikan tidak ada yang melihat.\n";
$p1 = tanya('Kata sandi baru (min. 8 karakter): ');
if (strlen($p1) < 8) exit("Terlalu pendek. Batal.\n");
$p2 = tanya('Ulangi kata sandi baru: ');
if ($p1 !== $p2) exit("Tidak sama. Batal.\n");
if (strtolower(tanya('Simpan? (y/n): ')) !== 'y') exit("Batal.\n");

$pdo->beginTransaction();
$pdo->prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?')->execute([password_hash($p1, PASSWORD_DEFAULT), $id]);
// Keluarkan session lama akun ini (bila ada) — data session menyimpan "user";s:...;"id";i:<id>
$pdo->prepare("DELETE FROM sessions WHERE data LIKE ?")->execute(['%"id";i:' . $id . ';%']);
log_activity($id, 'reset_sandi_cli', 'users', $id, 'Kata sandi direset lewat tools/reset-sandi.php');
$pdo->commit();
require_once __DIR__ . '/../includes/sandi.php';
sandi_simpan($id, $p1, 'diganti');   // salinan yang bisa dilihat Super Admin (Pengaturan › Akses Admin)
echo "\nBerhasil. Masuk di https://visprodatabase.vercel.app/login.php dengan email {$u['email']} dan kata sandi baru.\n";
