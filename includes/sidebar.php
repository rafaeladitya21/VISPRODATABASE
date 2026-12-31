<?php
/** Sidebar hitam: logo, menu (sesuai role), kartu akun + tombol keluar. */
declare(strict_types=1);

const SIDEBAR_ICONS = [
    'grid'     => '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    'funnel'   => '<path d="M3.5 4.5h17l-6.5 8v6l-4 2v-8z"/>',
    'doc'      => '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
    'calendar' => '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M7.5 14h2M11 14h2M14.5 14h2M7.5 17.5h2M11 17.5h2"/>',
    'users'    => '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c2 .7 3.1 2.4 3.5 5.2"/>',
    'camera'   => '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7l1.5-3h5L16 7"/><circle cx="12" cy="13.5" r="3.5"/>',
    'box'      => '<path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9M7.8 5.2l8.5 4.6"/>',
    'cctv'     => '<path d="M3 6.5 16.5 3l2 7L5 13.5z"/><path d="m18 8.2 3-.7M10 12.3V17H3.5M3.5 14v6.5"/>',
    'bell'     => '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 21h4M12 5V3"/>',
    'map'      => '<path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    'chart'    => '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    'home'     => '<path d="M3.5 10.5 12 4l8.5 6.5V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z"/>',
    'wallet'   => '<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><rect x="4" y="8" width="16.5" height="12" rx="2"/><path d="M16 14h.01"/>',
    'badge'    => '<rect x="4" y="3.5" width="16" height="17" rx="2"/><circle cx="12" cy="10" r="2.8"/><path d="M7.5 17c.8-2 2.4-3 4.5-3s3.7 1 4.5 3"/>',
    'receipt'  => '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    'sliders'  => '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    'clock'    => '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    'flow'     => '<rect x="8" y="2.5" width="8" height="5" rx="1.5"/><path d="M12 7.5v3.2M12 10.7l3.8 3.8L12 18.3l-3.8-3.8z"/><path d="M15.8 14.5H19v4"/><rect x="16" y="18.5" width="6" height="3" rx="1"/>',
    'globe'    => '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.3 2.4 3.5 5.2 3.5 8.5s-1.2 6.1-3.5 8.5c-2.3-2.4-3.5-5.2-3.5-8.5s1.2-6.1 3.5-8.5z"/>',
    'book'     => '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5A2.5 2.5 0 0 1 4 20.5zM9 7.5h7M9 11h5"/>',
];
/** Menu per area (admin / karyawan / magang). key => [label, href|null, ikon]; section label => item */
function sidebar_menu(string $area): array
{
    if ($area === 'magang') {
        return ['MENU' => [
            'm-beranda' => ['Beranda & Absen', 'magang/beranda', 'clock'],
            'm-jurnal'  => ['Jurnal & Tugas',  'magang/jurnal',  'book'],
            'm-jadwal'  => ['Jadwal Saya',     'magang/jadwal',  'calendar'],
        ]];
    }
    if ($area === 'guru') {
        return ['MENU' => [
            'g-siswa' => ['Siswa Magang',    'guru/siswa', 'users'],
            'g-rekap' => ['Rekap & Laporan', 'guru/rekap', 'doc'],
        ]];
    }
    if ($area === 'karyawan') {
        return ['MENU' => [
            'k-beranda' => ['Beranda',     'karyawan/beranda', 'home'],
            'k-jadwal'  => ['Jadwal Saya', 'karyawan/jadwal',  'calendar'],
            'k-slip'    => ['Slip Gaji',   'karyawan/slip',    'wallet'],
        ]];
    }
    return [
        'MENU' => [
            'ringkasan'  => ['Dashboard',  'dashboard.php',  'grid'],
            'pengingat'  => ['Pengingat',  'pengingat.php',  'bell'],
            'laporan'    => ['Laporan',    'laporan.php',    'chart'],
            'transaksi'  => ['Production Plan',  'transaksi.php',  'doc'],
            'leads'    => ['Leads',      'leads.php',      'funnel'],
            'mapping'    => ['Mapping Sekolah', 'mapping.php', 'map'],
            'jadwal'     => ['Jadwal & Timeline Crew', 'jadwal.php',     'calendar'],
            'customer'   => ['Customer',   'customer.php',   'users'],
            'inventaris' => ['Inventaris', 'inventaris.php', 'box'],
            'cctv'       => ['CCTV',       'cctv.php',       'cctv'],
        ],
        'KARYAWAN' => [
            'akun-karyawan' => ['Akun Karyawan', 'akun-karyawan.php', 'badge'],
            'slip-gaji'     => ['Slip Gaji',     'slip-gaji.php',     'receipt'],
            'intern'        => ['Intern',        'intern.php',        'clock'],
            'jurnal-harian' => ['Jurnal Harian', 'jurnal-harian.php', 'book'],
        ],
    ];
}

/**
 * Logo sekolah untuk sidebar intern: diambil dari akun guru pendamping (users.guru_id) — logo yang sama
 * dengan banner halaman guru (upload Admin, atau logo bawaan sekolah). null = tanpa guru / guru tanpa logo.
 */
function sidebar_logo_sekolah(int $internId): ?array
{
    require_once __DIR__ . '/guru.php';
    try {
        $st = db()->prepare("SELECT g.sekolah, g.logo_sekolah FROM users i
                             JOIN users g ON g.id = i.guru_id AND g.role = 'karyawan' AND g.tipe = 'guru'
                             WHERE i.id = ?");
        $st->execute([$internId]);
        $g = $st->fetch();
    } catch (PDOException $e) {
        error_log('[sidebar] ' . $e->getMessage());
        return null;
    }
    $logo = $g ? logo_sekolah_url($g) : null;
    return $logo ? ['logo' => $logo, 'nama' => trim((string)$g['sekolah']) ?: 'Logo sekolah'] : null;
}

function render_sidebar(string $active, array $user): void
{
    $area = user_area($user);
    $isKaryawan = $area !== 'admin';
    $roleLabel = match ($area) {
        'magang'   => (trim((string)($user['divisi'] ?? '')) !== '' ? $user['divisi'] . ' · ' : '') . 'Intern',
        'guru'     => 'Guru Pendamping',
        'karyawan' => (trim((string)($user['jabatan'] ?? '')) !== '' ? $user['jabatan'] . ' · ' : '') . tipe_label($user['tipe'] ?? null),
        default    => is_super_admin($user) ? 'Super Admin' : 'Admin',
    };
    ?>
    <aside class="sidebar" id="sidebar" aria-label="Navigasi utama">
      <button type="button" class="sidebar__close" aria-label="Tutup menu" data-nav-close>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
      <?php $sekolah = $area === 'magang' ? sidebar_logo_sekolah((int)$user['id']) : null; ?>
      <a class="sidebar__logo<?= $sekolah ? ' sidebar__logo--duo' : '' ?>" href="<?= e(home_path($user)) ?>">
        <img src="assets/img/logo/<?= $sekolah ? 'logo-mark.png' : 'logo.png' ?>" alt="Visual Production">
        <?php if ($sekolah): ?>
        <span class="sidebar__sep" aria-hidden="true"></span>
        <span class="sidebar__school"><img src="<?= e($sekolah['logo']) ?>" alt="<?= e($sekolah['nama']) ?>"></span>
        <?php endif; ?>
      </a>

      <nav class="sidebar__nav">
        <?php
        $menu = sidebar_menu($area);
        // Admin biasa (bukan Super Admin, mis. Irfani): Laporan · Transaksi · Leads (termasuk Pesan Web) paling atas
        if ($area === 'admin' && !is_super_admin($user)) {
            $atas = array_intersect_key(array_flip(['laporan', 'transaksi', 'leads']), $menu['MENU']);
            $menu['MENU'] = array_replace($atas, $menu['MENU']);
        }
        foreach ($menu as $section => $items):
            // Admin: menu fitur yang dimatikan Super Admin disembunyikan (includes/fitur.php)
            // Transaksi tinggal Input Transaksi Customer → disembunyikan bagi Admin tanpa fitur itu
            $items = array_filter($items, fn($k) => fitur_on($user, (string)$k) && ($k !== 'transaksi' || fitur_on($user, 'transaksi-client')), ARRAY_FILTER_USE_KEY);
            if (!$items) continue; ?>
        <p class="sidebar__label"><?= e($section) ?></p>
        <ul class="sidebar__list">
          <?php foreach ($items as $key => [$label, $href, $icon]): ?>
            <li>
              <?php if ($href === null): ?>
              <a class="sidebar__link is-disabled" aria-disabled="true">
              <?php else: ?>
              <a class="sidebar__link<?= $key === $active ? ' is-active' : '' ?>" href="<?= e($href) ?>"
                 <?= $key === $active ? 'aria-current="page"' : '' ?>>
              <?php endif; ?>
                <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><?= SIDEBAR_ICONS[$icon] ?></svg>
                <span><?= e($label) ?></span>
              </a>
            </li>
          <?php endforeach; ?>
        </ul>
        <?php endforeach; ?>
      </nav>

      <div class="sidebar__account">
      <?php /* Mode gelap, Alur Kerja & Keluar ada di header kanan atas (includes/layout.php → .topbar);
               gerigi Pengaturan (Admin) di kartu akun bawah */ ?>
      <?php ob_start(); ?>
      <a class="sidebar__gear<?= $active === 'pengaturan' ? ' is-active' : '' ?>" href="pengaturan.php" title="Pengaturan" aria-label="Pengaturan"<?= $active === 'pengaturan' ? ' aria-current="page"' : '' ?>>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
      </a>
      <?php $noGear = $isKaryawan || !fitur_on($user, 'pengaturan');
            $gear = $noGear ? '' : ob_get_clean(); if ($noGear) ob_end_clean(); ?>

      <?php if ($isKaryawan): ?>
      <div class="sidebar__info">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/></svg>
        <?php if ($area === 'guru'): ?>
        <p><strong>Akses pantau.</strong> Anda hanya melihat siswa bimbingan Anda.</p>
        <?php elseif ($area === 'magang'): ?>
        <p><strong>Akses magang.</strong> Anda hanya melihat absen, jurnal &amp; jadwal milik Anda sendiri.</p>
        <?php else: ?>
        <p><strong>Akses karyawan.</strong> Anda hanya melihat jadwal &amp; gaji milik Anda sendiri.</p>
        <?php endif; ?>
      </div>
      <?php endif; ?>

      <div class="sidebar__user">
        <button class="avatar avatar--btn<?= !empty($user['foto']) ? ' has-foto' : '' ?>" type="button" id="pf-open"
                aria-label="Foto profil" title="Ganti foto profil" data-inisial="<?= e(initials($user['name'])) ?>">
          <?php if (!empty($user['foto'])): ?><img src="<?= e($user['foto']) ?>" alt=""><?php else: ?><?= e(initials($user['name'])) ?><?php endif; ?>
          <span class="avatar__cam" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.2"/></svg></span>
        </button>
        <span class="sidebar__who">
          <strong><?= e($user['name']) ?></strong>
          <small><?= e($roleLabel) ?></small>
        </span>
        <?= $gear ?>
      </div>
      </div>
    </aside>

    <!-- Foto profil sendiri (assets/js/app.js → profil foto, api/foto.php) -->
    <dialog class="modal pf-modal" id="pf-modal" aria-labelledby="pf-title">
      <div class="pf">
        <button class="mform__close pf__close" type="button" data-close aria-label="Tutup">
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
        <div class="pf__ava<?= !empty($user['foto']) ? ' has-foto' : '' ?>" id="pf-preview">
          <?php if (!empty($user['foto'])): ?><img src="<?= e($user['foto']) ?>" alt=""><?php endif; ?>
          <span><?= e(initials($user['name'])) ?></span>
        </div>
        <h2 class="pf__name" id="pf-title"><?= e($user['name']) ?></h2>
        <p class="pf__role"><?= e($roleLabel) ?></p>
        <input type="file" id="pf-file" accept="image/jpeg,image/png,image/webp" hidden>
        <div class="pf__actions">
          <button class="btn btn--primary btn--block" type="button" id="pf-pick"><span class="spinner btn__spinner" aria-hidden="true"></span><span id="pf-pick-lbl"><?= !empty($user['foto']) ? 'Ganti foto' : 'Pasang foto' ?></span></button>
          <button class="btn btn--secondary btn--block" type="button" id="pf-del"<?= empty($user['foto']) ? ' hidden' : '' ?>>Hapus foto</button>
        </div>
        <p class="pf__hint">JPG, PNG, atau WebP. Foto otomatis dipotong kotak &amp; diperkecil.</p>
        <div id="pf-error" hidden></div>
      </div>
    </dialog>
    <?php
}
