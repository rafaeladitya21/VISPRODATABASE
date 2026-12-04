<?php
/**
 * POST api/auth.php — login email & kata sandi: DIMATIKAN.
 * Masuk sekarang hanya lewat Google (api/google.php): email Google harus sama dengan email akun.
 */
declare(strict_types=1);
require_once __DIR__ . '/../includes/db.php';

json_error('Masuk dengan email & kata sandi sudah dinonaktifkan. Gunakan tombol "Masuk dengan Google".', 410);
