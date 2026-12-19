<?php
/**
 * Database Web sudah digabung ke Leads (tab "Pesan Web", 2026-12-19). Halaman ini tinggal mengalihkan supaya
 * tautan / bookmark lama tetap jalan. Data: api/leadsweb.php (dipakai assets/js/leads.js).
 */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
header('Location: leads.php?tab=web', true, 302);
exit;
