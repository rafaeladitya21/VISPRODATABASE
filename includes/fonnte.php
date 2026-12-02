<?php
/**
 * WhatsApp lewat Fonnte (https://fonnte.com) — pesan dikirim dari nomor WA yang disambungkan di dashboard Fonnte.
 * Token perangkat di environment FONNTE_TOKEN (Vercel → Settings → Environment Variables; lokal: .env).
 * Token TIDAK disimpan di database.
 */
declare(strict_types=1);

function fonnte_token(): string
{
    return trim((string)(getenv('FONNTE_TOKEN') ?: ''));
}

/** 08xx / +62 / 62xx → 62xx (angka saja); '' bila tidak valid */
function fonnte_nomor(string $n): string
{
    $d = preg_replace('/\D+/', '', $n);
    if (str_starts_with($d, '0')) $d = '62' . substr($d, 1);
    elseif (str_starts_with($d, '8')) $d = '62' . $d;
    return strlen($d) >= 10 && strlen($d) <= 15 ? $d : '';
}

/** ID grup WhatsApp (mis. 120363012345678901@g.us) → ID itu; '' bila bukan */
function fonnte_grup(string $t): string
{
    $t = strtolower(trim($t));
    return preg_match('/^\d{6,30}(-\d{6,15})?@g\.us$/', $t) ? $t : '';
}

/** Target kirim: ID grup apa adanya, atau nomor yang dinormalkan → '' bila tidak valid */
function fonnte_target(string $t): string
{
    return fonnte_grup($t) ?: fonnte_nomor($t);
}

/** POST ke API Fonnte → [status HTTP, array jawaban|null] */
function fonnte_post(string $path, array $fields = []): array
{
    $token = fonnte_token();
    if ($token === '') return [0, null];
    $ch = curl_init('https://api.fonnte.com/' . $path);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20, CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $fields, CURLOPT_HTTPHEADER => ['Authorization: ' . $token],
    ]);
    $body = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    if ($body === false) error_log('[fonnte] ' . $path . ': ' . curl_error($ch));
    $json = is_string($body) ? json_decode($body, true) : null;
    return [$status, is_array($json) ? $json : null];
}

/** Status perangkat WA di Fonnte (nomor, tersambung atau tidak, kuota) */
function fonnte_device(): array
{
    if (fonnte_token() === '') return ['configured' => false];
    [$status, $j] = fonnte_post('device');
    if (!$j) return ['configured' => true, 'ok' => false, 'reason' => 'Tidak bisa menghubungi Fonnte' . ($status ? " (HTTP $status)" : '') . '.'];
    if (empty($j['status'])) return ['configured' => true, 'ok' => false, 'reason' => (string)($j['reason'] ?? 'Token Fonnte ditolak.')];
    $ds = strtolower((string)($j['device_status'] ?? ''));
    return [
        'configured' => true, 'ok' => true,
        'device' => (string)($j['device'] ?? ''), 'name' => (string)($j['name'] ?? ''),
        'connected' => $ds === 'connect' || $ds === 'connected',
        'device_status' => $ds, 'quota' => isset($j['quota']) ? (string)$j['quota'] : null,
        'package' => isset($j['package']) ? (string)$j['package'] : null,
    ];
}

/**
 * Daftar grup WhatsApp perangkat → ['ok'=>bool, 'groups'=>[[id,name]], 'reason'?]
 * $segarkan = minta Fonnte membaca ulang daftar grup dari WA dulu (untuk grup baru yang belum muncul).
 */
function fonnte_groups(bool $segarkan = false): array
{
    if (fonnte_token() === '') return ['ok' => false, 'groups' => [], 'reason' => 'Fonnte belum disambungkan (FONNTE_TOKEN kosong).'];
    if ($segarkan) fonnte_post('fetch-group');
    [$status, $j] = fonnte_post('get-whatsapp-group');
    if (!$j) return ['ok' => false, 'groups' => [], 'reason' => 'Tidak bisa menghubungi Fonnte' . ($status ? " (HTTP $status)" : '') . '.'];
    if (empty($j['status'])) {
        // Daftar grup belum pernah diambil Fonnte → ambil sekali, lalu coba lagi
        if (!$segarkan) return fonnte_groups(true);
        return ['ok' => false, 'groups' => [], 'reason' => (string)($j['reason'] ?? $j['detail'] ?? 'Daftar grup tidak tersedia.')];
    }
    $out = [];
    foreach ((array)($j['data'] ?? []) as $g) {
        $id = fonnte_grup((string)($g['id'] ?? ''));
        if ($id !== '') $out[] = ['id' => $id, 'name' => (string)($g['name'] ?? $id)];
    }
    usort($out, fn($a, $b) => strcasecmp($a['name'], $b['name']));
    return ['ok' => true, 'groups' => $out];
}

/**
 * Jeda acak antar pesan di antrean Fonnte (detik, "min-max") — mengurangi risiko nomor ditandai spam oleh WhatsApp.
 * Dipakai di SETIAP request kirim.
 */
const FONNTE_DELAY = '5-15';

/**
 * Kirim pesan teks ke nomor atau ID grup. → ['ok' => bool, 'reason' => string]
 * $extra: field tambahan Fonnte, mis. ['schedule' => unix timestamp] untuk menjadwalkan pesan.
 */
function fonnte_send(string $target, string $message, array $extra = []): array
{
    if (fonnte_token() === '') return ['ok' => false, 'reason' => 'Fonnte belum disambungkan (FONNTE_TOKEN kosong).'];
    $tujuan = fonnte_target($target);
    if ($tujuan === '') return ['ok' => false, 'reason' => 'Nomor / grup WhatsApp tujuan tidak valid.'];
    $f = ['target' => $tujuan, 'message' => $message, 'delay' => FONNTE_DELAY] + array_intersect_key($extra, ['schedule' => 1]);
    if (fonnte_grup($tujuan) === '') $f['countryCode'] = '62';
    return fonnte_send_hasil($f, '…' . substr($tujuan, -4));
}

/** Teks untuk satu bagian target massal: tanpa "|" dan "," (pemisah format Fonnte) */
function fonnte_var(string $s): string
{
    return trim(preg_replace('/\s+/u', ' ', str_replace(['|', ','], [' ', ' '], $s)));
}

/**
 * Kirim ke BANYAK nomor dalam SATU request — Fonnte yang mengantrekan pesan dengan jeda acak FONNTE_DELAY
 * (bukan looping satu request per nomor, yang terlihat seperti spam).
 * $penerima: [[nomor, nama, var1?, var2?, …], …] → target "62xx|nama|var1,62yy|nama|var1"
 * Di $message: {name} = nama penerima, {var1}, {var2}, … = kolom berikutnya.
 * Satu request = satu hasil untuk semua penerima (Fonnte tidak membalas status per nomor).
 */
function fonnte_send_massal(array $penerima, string $message): array
{
    if (fonnte_token() === '') return ['ok' => false, 'reason' => 'Fonnte belum disambungkan (FONNTE_TOKEN kosong).'];
    $target = [];
    foreach ($penerima as $p) {
        $nomor = fonnte_nomor((string)($p[0] ?? ''));
        if ($nomor === '') return ['ok' => false, 'reason' => 'Ada nomor WhatsApp tujuan yang tidak valid.'];
        $kolom = array_map(fn($v) => fonnte_var((string)$v) ?: '-', array_slice($p, 1));
        if (isset($kolom[0]) && $kolom[0] === '-') $kolom[0] = 'Kak';   // nama kosong → sapaan umum
        $target[] = implode('|', array_merge([$nomor], $kolom));
    }
    if (!$target) return ['ok' => false, 'reason' => 'Belum ada penerima.'];
    $f = ['target' => implode(',', $target), 'message' => $message, 'delay' => FONNTE_DELAY, 'countryCode' => '62'];
    return fonnte_send_hasil($f, count($target) . ' nomor');
}

/** POST send + catat jawaban Fonnte (tanpa isi pesan & nomor lengkap) → ['ok', 'reason'] */
function fonnte_send_hasil(array $f, string $label): array
{
    [$status, $j] = fonnte_post('send', $f);
    // Catat jawaban Fonnte (tanpa isi pesan; nomor disamarkan) untuk melacak pesan yang tidak sampai
    $j2 = is_array($j) ? $j : [];
    unset($j2['target']);
    error_log('[fonnte] send ke ' . $label . " HTTP $status: " . json_encode($j2, JSON_UNESCAPED_UNICODE));
    if (!$j) return ['ok' => false, 'reason' => 'Tidak bisa menghubungi Fonnte' . ($status ? " (HTTP $status)" : '') . '.'];
    if (empty($j['status'])) return ['ok' => false, 'reason' => (string)($j['reason'] ?? $j['detail'] ?? 'Pesan ditolak Fonnte.')];
    return ['ok' => true, 'reason' => (string)($j['detail'] ?? 'Terkirim ke antrean Fonnte.')];
}
