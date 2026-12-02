<?php
/**
 * Impor daftar alat sewaan Kamera Malang (dari price list) ke Pengaturan › Rekanan Rental "Kamera Malang" (bukan Inventaris).
 * Aturan impor: tools/import-rental-lib.php (harga dalam ribuan; alat yang sudah ada diperbarui, aman dijalankan ulang).
 *   C:\xampp\php\php.exe tools\import-kamera-malang.php           → pratinjau saja (tidak menyimpan)
 *   C:\xampp\php\php.exe tools\import-kamera-malang.php --simpan  → simpan ke database
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require_once __DIR__ . '/import-rental-lib.php';

const PEMILIK = 'Kamera Malang';

// [nama, kategori, 8 jam (tidak dipakai — selalu null), 12 jam, 24 jam] — harga dalam ribuan, null = tidak tersedia
$alat = [
    // Kamera Sony
    ['SONY FX3 + CAGE TILTA',          'Kamera', null, null, 600],
    ['SONY A7III + Kit 28-70mm',       'Kamera', null, 225, 275],
    ['SONY A7III Body Only',           'Kamera', null, 200, 250],
    ['SONY A7II + 28-70mm',            'Kamera', null, 185, 225],
    ['SONY A7II Body Only',            'Kamera', null, 160, 200],
    ['SONY A6300 + Kit 16-55mm',       'Kamera', null, 125, 145],
    ['SONY A6300 Body Only',           'Kamera', null, 100, 120],
    ['SONY A6000 + Kit 16-55mm',       'Kamera', null, 100, 125],
    ['SONY A6000 Body Only',           'Kamera', null, 75, 100],

    // Lensa mount Sony
    ['SONY 16-50mm',                       'Lensa', null, 35, 50],
    ['SONY 35mm F/1.8 APSC',               'Lensa', null, 40, 60],
    ['SONY 18-105mm F/4 OSS G APSC',       'Lensa', null, 70, 90],
    ['SONY 50mm F/1.8 APSC',               'Lensa', null, 35, 55],
    ['MEIKE 35mm APSC',                    'Lensa', null, 30, 50],
    ['SIGMA DC 16mm F/1.4',                'Lensa', null, 50, 70],
    ['SIGMA DC 30mm F/1.4',                'Lensa', null, 50, 70],
    ['SIGMA DC 56mm F/1.4',                'Lensa', null, 50, 70],
    ['SONY 24-70mm F/4 ZEISS FE',          'Lensa', null, 100, 120],
    ['SONY 16-35mm F/4 ZEISS FE',          'Lensa', null, 100, 120],
    ['SONY 35mm GM F/1.4 FE',              'Lensa', null, 160, 200],
    ['SONY 24-70mm GM F/2.8 FE',           'Lensa', null, 200, 250],
    ['SIGMA ART 24-70mm DG DN F/2.8 FE',   'Lensa', null, 120, 140],
    ['SONY 55mm F/1.8 ZEISS FE',           'Lensa', null, 80, 100],
    ['SONY 50mm F/1.8 FE',                 'Lensa', null, 40, 60],
    ['SONY 28-70mm F/3.5 FE',              'Lensa', null, 55, 75],
    ['SONY 85mm F/1.8 FE',                 'Lensa', null, 50, 70],
    ['SONY 28mm F/2.0 FE',                 'Lensa', null, 55, 75],
    ['SONY 35mm F/1.4 ZEISS FE',           'Lensa', null, 100, 140],
    ['SIGMA ART 35mm F/1.4 FE',            'Lensa', null, 90, 110],
    ['TAMRON 28-75mm F/2.8 FE',            'Lensa', null, 100, 125],
    ['SAMYANG 24mm F/2.8 FE',              'Lensa', null, 55, 75],
    ['SAMYANG 35mm F/1.4 mark II',         'Lensa', null, 75, 100],
    ['SAMYANG 50mm F/1.4 FE',              'Lensa', null, 75, 100],
    ['SONY 70-200mm F/4 OSS FE',           'Lensa', null, 125, 150],
    ['SAMYANG VDSLR 14mm T/3.1 mark II',   'Lensa', null, 100, 120],
    ['SAMYANG VDSLR 35mm T/1.5 mark II',   'Lensa', null, 100, 120],
    ['SAMYANG VDSLR 50mm T/1.5 mark II',   'Lensa', null, 100, 120],
    ['SAMYANG VDSLR 85mm T/1.5 mark II',   'Lensa', null, 100, 120],
    ['PACKAGE SAMYANG VDSLR (14mm, 35mm, 50mm, 85mm)', 'Lensa', null, null, 400],

    // Lensa mount Canon
    ['CANON 18-55mm F/3.5',                'Lensa', null, 40, 50],
    ['CANON 18-135mm F/3.5',               'Lensa', null, 45, 55],
    ['CANON 18-200mm F/3.5',               'Lensa', null, 60, 80],
    ['CANON 10-18mm F/3.5 SUPERWIDE',      'Lensa', null, 40, 60],
    ['CANON 55-250mm F/4',                 'Lensa', null, 40, 60],
    ['TAMRON 17-50mm F/2.8',               'Lensa', null, 50, 70],
    ['TOKINA 11-16mm F/2.8',               'Lensa', null, 60, 80],
    ['CANON 16-35mm L F/2.8',              'Lensa', null, 125, 150],
    ['CANON 17-40mm L F/4',                'Lensa', null, 80, 100],
    ['CANON 24-70mm L F/2.8',              'Lensa', null, 125, 150],
    ['CANON 24-105mm L F/4',               'Lensa', null, 75, 100],
    ['CANON 70-200mm L EF F/2.8',          'Lensa', null, 125, 150],
    ['CANON 70-200mm L EF IS USM F/2.8',   'Lensa', null, 150, 175],
    ['CANON 100mm L F/2.8 MACRO',          'Lensa', null, 85, 110],
    ['CANON 135mm L F/2',                  'Lensa', null, 85, 110],
    ['CANON 35mm L F/1.4',                 'Lensa', null, 110, 140],
    ['CANON 50mm F/1.8',                   'Lensa', null, 30, 40],
    ['CANON 50mm F/1.8 STM',               'Lensa', null, 35, 50],
    ['CANON 50mm F/1.4 USM',               'Lensa', null, 50, 70],
    ['CANON 85mm F/1.8 USM',               'Lensa', null, 60, 75],
    ['SIGMA ART 18-35mm F/1.8 APSC',       'Lensa', null, 100, 125],
    ['SIGMA ART 24mm F/1.4',               'Lensa', null, 100, 120],
    ['SIGMA ART 24-35mm F/2',              'Lensa', null, 120, 140],
    ['SIGMA ART 35mm F/1.4',               'Lensa', null, 110, 140],
    ['SIGMA ART 85mm F/1.4',               'Lensa', null, 140, 170],
    ['SAMYANG 8mm F/3.5 FISHEYE',          'Lensa', null, 35, 50],

    // Monitor & wireless
    ['MONITOR SEETEC P173',                'Monitor', null, null, 175],
    ['MONITOR FEELWORLD F6',               'Monitor', null, null, 50],
    ['MONITOR FEELWORLD 7 INCH',           'Monitor', null, null, 50],
    ['MONITOR ATOMOS NINJA V',             'Monitor', null, null, 150],
    ['MONITOR GODOX GM55',                 'Monitor', null, null, 50],
    ['DIRECTOR CAGE MONITOR',              'Monitor', null, null, 50],
    ['HOLLYLAND MARS 400S PRO',            'Wireless & Intercom', null, null, 150],

    // Tripod
    ['DIGIPOD',                            'Tripod', null, null, 30],
    ['TRIPOD FOTO BALLHEAD',               'Tripod', null, null, 20],
    ['TRIPOD FOTO',                        'Tripod', null, null, 20],
    ['TRIPOD VIDEO',                       'Tripod', null, null, 30],
    ['TRIPOD E-IMAGE GH 04',               'Tripod', null, null, 50],
    ['TRIPOD E-IMAGE GH 10L',              'Tripod', null, null, 150],
    ['BABYPOD E-IMAGE EL 7501',            'Tripod', null, null, 100],
    ['HIHAT E-IMAGE EL 7500',              'Tripod', null, null, 75],

    // Slider, dolly & stabilizer
    ['SLIDER LITE 60cm PAN HEAD',          'Stabilizer', null, null, 50],
    ['SLIDER LITE 80cm PAN HEAD',          'Stabilizer', null, null, 50],
    ['SLIDER CARBON 80cm PAN HEAD',        'Stabilizer', null, null, 60],
    ['DINKY DOLLY FULLSET (3 Straight Track, 2 Curved Track)', 'Stabilizer', null, null, 300],

    // Rig & aksesoris kamera
    ['MINI RIG (DSLR / MIRRORLESS)',       'Rig & Aksesoris', null, null, 40],
    ['DSLR RIG SUNRISE',                   'Rig & Aksesoris', null, null, 100],
    ['CAGE TILTA (TANPA MATTEBOX)',        'Rig & Aksesoris', null, null, 150],
    ['RIG CAGE SONY SEVENOAK (Cage, Top Handle, Base Plate)', 'Rig & Aksesoris', null, null, 75],
    ['V-MOUNT PLATE SMALLRIG (Extender D-Tap)', 'Rig & Aksesoris', null, null, 50],
    ['V-MOUNT PLATE TILTA (Extender D-Tap)', 'Rig & Aksesoris', null, null, 50],
    ['MATTE BOX TILTA CARBON 4X4 MB-T03 (Foldable Top Flag, Foldable Side Flag)', 'Rig & Aksesoris', null, null, 175],
    ['MATTE BOX SMALLRIG 2660 (Ring Adaptor Ø82 Ø72 Ø77 Ø67)', 'Rig & Aksesoris', null, null, 50],
    ['FOLLOW FOCUS AOKA (Ring Focus)',     'Rig & Aksesoris', null, null, 50],
    ['FOLLOW FOCUS SMALLRIG',              'Rig & Aksesoris', null, null, 50],
    ['NUCLEUS NANO',                       'Rig & Aksesoris', null, null, 100],
    ['DUAL HANDLE SMALLRIG',               'Rig & Aksesoris', null, null, 30],
    ['MAGIC ARM 5"',                       'Rig & Aksesoris', null, null, 10],
    ['MAGIC ARM 8"',                       'Rig & Aksesoris', null, null, 10],
    ['MAGIC ARM 11"',                      'Rig & Aksesoris', null, null, 15],

    // Filter
    ['FILTER ND COKIN',                    'Filter', null, null, 50],
    ['FILTER H&Y (67mm-82mm)',             'Filter', null, null, 75],
    ['FILTER TIFFEN (2 unit: 0.3 & 0.6)',  'Filter', null, null, 60],

    // Kabel
    ['HDMI to HDMI',                       'Kabel', null, null, 15],
    ['MICRO HDMI',                         'Kabel', null, null, 15],

    // Lainnya
    ['CLAPPER BOARD S',                    'Lainnya', null, null, 5],
    ['CLAPPER BOARD M',                    'Lainnya', null, null, 5],
    ['CLAPPER BOARD L',                    'Lainnya', null, null, 5],
    ['CLAPPER BOARD SOCCA',                'Lainnya', null, null, 15],
    ['SADDLE BAG',                         'Lainnya', null, null, 15],
];

import_rental(PEMILIK, $alat, $argv);
