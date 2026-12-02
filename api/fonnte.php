<?php
/**
 * API WhatsApp (Fonnte) — ADMIN
 *   GET                         → status sambungan: {configured, ok, device, connected, quota, …}
 *   GET ?groups=1[&refresh=1]   → daftar grup WhatsApp perangkat: {groups:[{id,name}]}
 *   POST {target, message?}     → kirim pesan tes ke nomor (08… / 62…) atau ID grup (…@g.us)
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/fonnte.php';

if ($_SERVER['REQUEST_METHOD'] === 'GET' && isset($_GET['groups'])) {
    $g = fonnte_groups(!empty($_GET['refresh']));
    if (!$g['ok']) json_error($g['reason'], 502);
    json_response(['ok' => true, 'groups' => $g['groups']]);
}
if ($_SERVER['REQUEST_METHOD'] === 'GET') json_response(['ok' => true, 'fonnte' => fonnte_device()]);
if ($_SERVER['REQUEST_METHOD'] !== 'POST') json_error('Metode tidak diizinkan.', 405);

$in = read_json();
$target = (string)($in['target'] ?? '');
$msg = trim(str_replace("\r\n", "\n", (string)($in['message'] ?? '')));
if ($msg === '') $msg = 'Tes dari Management Hub Visual Production: WhatsApp (Fonnte) sudah tersambung. ✅';
if (mb_strlen($msg) > 1000) json_error('Pesan terlalu panjang (maks. 1000 karakter).', 422);
if (fonnte_target($target) === '') json_error('Nomor WhatsApp tujuan tidak valid (contoh 081234567890).', 422);

$r = fonnte_send($target, $msg);
error_log('[fonnte] tes ke ' . fonnte_target($target) . ' oleh user ' . $user['id'] . ': ' . ($r['ok'] ? 'ok' : $r['reason']));
if (!$r['ok']) json_error($r['reason'], 502);
json_response(['ok' => true, 'detail' => $r['reason']]);
