<?php
/**
 * Impor daftar alat sewaan Padangan Rental (price list update 5 Agustus 2026) ke Pengaturan › Rekanan Rental "Padangan Rental" (bukan Inventaris).
 * Harga di price list per hari = harga 24 jam. Kelas lensa (SS/A/B/C) masuk kolom catatan —
 * dipakai paket "Sony A7II + Lens A/B/C".
 * Aturan impor: tools/import-rental-lib.php (harga dalam ribuan; alat yang sudah ada diperbarui, aman dijalankan ulang).
 *   C:\xampp\php\php.exe tools\import-padangan-rental.php           → pratinjau saja (tidak menyimpan)
 *   C:\xampp\php\php.exe tools\import-padangan-rental.php --simpan  → simpan ke database
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require_once __DIR__ . '/import-rental-lib.php';

const PEMILIK = 'Padangan Rental';
const LENSA = 'harga lensa saja';

// [nama, kategori, 8 jam, 12 jam, 24 jam, catatan] — harga dalam ribuan, null = tidak tersedia
$alat = [
    // Body kamera fullframe
    ['SONY A7IV (BODY ONLY)',  'Kamera', null, null, 275, 'termasuk 1 baterai + strap + tas'],
    ['SONY FX30 (BODY ONLY)',  'Kamera', null, null, 245, 'termasuk 1 baterai + strap + tas'],
    ['SONY A7C (BODY ONLY)',   'Kamera', null, null, 185, 'termasuk 1 baterai + strap + tas'],
    ['SONY A7III (BODY ONLY)', 'Kamera', null, null, 175, 'termasuk 1 baterai + strap + tas'],
    ['SONY A7II (BODY ONLY)',  'Kamera', null, null, 85,
        'termasuk 2 baterai + strap + tas · paket A7II + lensa kelas A Rp 155.000 / B Rp 135.000 / C Rp 120.000 per hari'],

    // Lensa fullframe (harga lensa saja)
    ['SONY FE 70-200mm F4 G OSS MARK II (Tele & Macro)', 'Lensa', null, null, 200, 'kelas SS · ' . LENSA],
    ['SONY FE 24-70mm F/2.8 GM II',      'Lensa', null, null, 225, 'kelas SS · ' . LENSA],
    ['VILTROX AF FE 50mm F1.4',          'Lensa', null, null, 85,  'kelas A · ' . LENSA],
    ['TAMRON FE 28-200mm F/2.8-5.6',     'Lensa', null, null, 85,  'kelas A · ' . LENSA],
    ['SONY FE 20mm F1.8 G',              'Lensa', null, null, 85,  'kelas A · ' . LENSA],
    ['SONY FE 16-35mm F4 ZEISS',         'Lensa', null, null, 75,  'kelas A · ' . LENSA],
    ['SIGMA ART FE 35mm DG F1.4',        'Lensa', null, null, 85,  'kelas A · ' . LENSA],
    ['SAMYANG FE 35mm F1.8',             'Lensa', null, null, 55,  'kelas B · ' . LENSA],
    ['7ARTISANS FE 35mm F1.8',           'Lensa', null, null, 55,  'kelas B · ' . LENSA],
    ['SONY FE 24-70mm F4 ZEISS',         'Lensa', null, null, 55,  'kelas B · ' . LENSA],
    ['SONY FE 85mm F1.8',                'Lensa', null, null, 55,  'kelas B · ' . LENSA],
    ['SONY FE 55mm F1.8 ZEISS',          'Lensa', null, null, 55,  'kelas B · ' . LENSA],
    ['SONY FE 28mm F2',                  'Lensa', null, null, 45,  'kelas C · ' . LENSA],
    ['SONY FE 50mm F1.8',                'Lensa', null, null, 45,  'kelas C · ' . LENSA],
];

import_rental(PEMILIK, $alat, $argv);
