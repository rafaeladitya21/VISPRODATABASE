<?php
/**
 * Impor daftar alat sewaan Outline Rent (price list update Januari 2026) ke Pengaturan › Rekanan Rental "Outline" (bukan Inventaris).
 * Semua harga di price list = 24 jam.
 * Aturan impor: tools/import-rental-lib.php (harga dalam ribuan; alat yang sudah ada diperbarui, aman dijalankan ulang).
 *   C:\xampp\php\php.exe tools\import-outline.php           → pratinjau saja (tidak menyimpan)
 *   C:\xampp\php\php.exe tools\import-outline.php --simpan  → simpan ke database
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require_once __DIR__ . '/import-rental-lib.php';

const PEMILIK = 'Outline';
const BODY = 'fullframe, body only · termasuk baterai + memory · belum termasuk lensa';
const AF = 'lensa fullframe Sony · AF';
const MF = 'lensa fullframe Sony · manual focus';

// [nama, kategori, 8 jam, 12 jam, 24 jam, catatan] — harga dalam ribuan, null = tidak tersedia
$alat = [
    // Kamera mirrorless Sony fullframe
    ['SONY A7 mk II (Body Only)',   'Kamera', null, null, 185, BODY],
    ['SONY A7 mk III (Body Only)',  'Kamera', null, null, 245, BODY],
    ['SONY A7s mk II (Body Only)',  'Kamera', null, null, 285, BODY],
    ['BATERAI SONY FZ-100',         'Lainnya', null, null, 20, 'extra baterai untuk Sony A7 mk III series'],

    // Lensa Sony
    ['SONY 28-70mm F3.5-5.6',              'Lensa', null, null, 50,  AF . ' · wide zoom'],
    ['SONY 28mm F2',                       'Lensa', null, null, 75,  AF . ' · fix'],
    ['SONY 50mm F1.8',                     'Lensa', null, null, 60,  AF . ' · fix'],
    ['SONY 85mm F1.8',                     'Lensa', null, null, 75,  AF . ' · fix'],
    ['SONY G 70-200mm F4',                 'Lensa', null, null, 125, AF . ' · tele zoom'],
    ['SONY ZEISS 35mm F2.8',               'Lensa', null, null, 100, AF . ' · fix'],
    ['SONY ZEISS 16-35mm F4',              'Lensa', null, null, 125, AF . ' · ultra wide zoom'],
    ['SONY ZEISS 24-70mm F4',              'Lensa', null, null, 125, AF . ' · wide zoom'],
    ['SONY 100mm F2.8 Macro (+ Adaptor Sony for Mirrorless)', 'Lensa', null, null, 125, AF . ' · fix'],
    ['SONY GM 24-70mm F2.8 Mark II',       'Lensa', null, null, 275, AF],
    ['SONY GM 70-200mm F2.8 Mark II',      'Lensa', null, null, 345, AF . ' · tele zoom'],

    // Lensa Samyang
    ['SAMYANG AF 35mm F2.8',               'Lensa', null, null, 75,  AF . ' · fix'],
    ['SAMYANG AF 35mm F1.4',               'Lensa', null, null, 100, AF . ' · fix'],
    ['SAMYANG AF 50mm F1.4',               'Lensa', null, null, 100, AF . ' · fix'],
    ['SAMYANG AF 85mm F1.4',               'Lensa', null, null, 100, AF . ' · fix'],
    ['SAMYANG CINELENS 14mm T3.1',         'Lensa', null, null, 100, MF . ' · cinema'],
    ['SAMYANG CINELENS 24mm T1.5',         'Lensa', null, null, 100, MF . ' · cinema'],
    ['SAMYANG CINELENS 35mm T1.5',         'Lensa', null, null, 100, MF . ' · cinema'],
    ['SAMYANG CINELENS 50mm T1.5',         'Lensa', null, null, 100, MF . ' · cinema'],
    ['SAMYANG CINELENS 85mm T1.5',         'Lensa', null, null, 100, MF . ' · cinema'],

    // Lensa Tamron
    ['TAMRON 17-28mm F2.8',                'Lensa', null, null, 110, AF . ' · ultra wide zoom'],
    ['TAMRON 28-75mm F2.8',                'Lensa', null, null, 110, AF . ' · wide zoom'],
    ['TAMRON 20-40mm F2.8',                'Lensa', null, null, 125, AF . ' · wide zoom'],
    ['TAMRON 28-200mm F2.8-5.6',           'Lensa', null, null, 125, AF . ' · wide zoom'],
    ['TAMRON 70-300mm F4.5-6.3',           'Lensa', null, null, 75,  AF . ' · tele zoom'],

    // Lensa Sigma
    ['SIGMA C 28-70mm F2.8',               'Lensa', null, null, 145, AF],
    ['SIGMA ART 24-70mm F2.8',             'Lensa', null, null, 155, AF],
    ['SIGMA ART 24-70mm F2.8 Mark II',     'Lensa', null, null, 215, AF],
    ['SIGMA ART 70-200mm F2.8 Mark II',    'Lensa', null, null, 295, AF],
    ['SIGMA ART 35mm F1.4',                'Lensa', null, null, 100, AF . ' · fix'],
    ['SIGMA ART 35mm F1.4 Mark II',        'Lensa', null, null, 125, AF . ' · fix'],
    ['SIGMA ART 50mm F1.4',                'Lensa', null, null, 100, AF . ' · fix'],
    ['SIGMA ART 50mm F1.4 Mark II',        'Lensa', null, null, 125, AF . ' · fix'],

    // Lensa Meike & TTArtisan
    ['MEIKE AF 35mm F1.8 PRO Series',      'Lensa', null, null, 75,  AF . ' · fix'],
    ['MEIKE AF 55mm F1.8 PRO Series',      'Lensa', null, null, 75,  AF . ' · fix'],
    ['TTARTISAN 11mm F2.8 Fisheye',        'Lensa', null, null, 65,  AF . ' · fix'],
];

import_rental(PEMILIK, $alat, $argv);
