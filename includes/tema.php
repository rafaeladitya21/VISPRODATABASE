<?php
/**
 * Tema Natal 2026 untuk akun tertentu (assets/css/natal.css + assets/js/natal.js + assets/img/natal/).
 * Lewat tanggal akhirnya tampilan kembali seperti semula sendiri; setelah itu semua berkas tema boleh dihapus.
 */
declare(strict_types=1);

const TEMA_NATAL_USERS = [6];                    // 6 = Edward Ruru
const TEMA_NATAL_DARI = '2026-12-01';
const TEMA_NATAL_SAMPAI = '2026-12-28';          // termasuk tanggal 28 (WIB), tidak berulang tahun depan

function tema_natal(?array $user, ?string $tgl = null): bool
{
    $tgl ??= date('Y-m-d');
    return $user !== null
        && in_array((int)($user['id'] ?? 0), TEMA_NATAL_USERS, true)
        && $tgl >= TEMA_NATAL_DARI && $tgl <= TEMA_NATAL_SAMPAI;
}

/** Hiasan cemara yang menggantung di bawah header (assets/img/natal/cemara.webp) */
function natal_hiasan(): void
{
    echo '<div class="nl-cemara" aria-hidden="true" data-daun="' . asset('assets/img/natal/cemara.webp') . '" data-lampu="'
        . asset('assets/img/natal/cemara-lampu.webp') . '"></div>';   // digerakkan assets/js/natal.js
}

/** Sumber gambar: wajib dicantumkan oleh lisensi gratis Magnific (dulu Freepik) — jangan dihapus. */
function natal_kredit(): void
{
    echo '<p class="nl-kredit">Gambar Natal: '
        . '<a href="https://www.magnific.com/free-ai-image/christmas-celebration-concept_94960305.htm" target="_blank" rel="noopener">Magnific</a> &amp; '
        . '<a href="https://www.magnific.com/free-psd/festive-christmas-decoration-holly-jolly-holiday-border_407793973.htm" target="_blank" rel="noopener">xadartstudio / Magnific</a></p>';
}
