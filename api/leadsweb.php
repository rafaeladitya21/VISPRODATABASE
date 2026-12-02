<?php
/**
 * API Database Web — isi form "Let's talk" dari visualproduction.id (tabel leads_web).
 * Wajib login + token CSRF untuk semua request selain GET.
 *   GET    [?q=&status=]        → daftar + jumlah per status
 *   PUT    {id, status}          → ganti status (baru / dihubungi / selesai)
 *   POST   ?action=convert {id}  → salin ke Leads (CRM) sebagai lead baru, status jadi "jadi lead"
 *   DELETE ?id= {pin}            → hapus, wajib kode sandi (sama seperti hapus lead)
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/pin.php';
require_once __DIR__ . '/../includes/leads.php';

csrf_require();

const LEADS_WEB_STATUS = ['baru', 'dihubungi', 'selesai', 'jadi lead'];

$method = $_SERVER['REQUEST_METHOD'];
$uid = (int)$user['id'];
$pdo = db();

function leads_web_get(int $id): array
{
    $st = db()->prepare('SELECT * FROM leads_web WHERE id = ?');
    $st->execute([$id]);
    $row = $st->fetch();
    if (!$row) json_error('Data tidak ditemukan.', 404);
    return $row;
}

try {
    if ($method === 'GET') {
        $where = [];
        $args = [];
        $q = trim((string)($_GET['q'] ?? ''));
        if ($q !== '') {
            $where[] = '(full_name ILIKE ? OR vendor ILIKE ? OR whatsapp ILIKE ? OR message ILIKE ?)';
            $like = '%' . $q . '%';
            array_push($args, $like, $like, $like, $like);
        }
        $status = (string)($_GET['status'] ?? '');
        if ($status !== '' && in_array($status, LEADS_WEB_STATUS, true)) {
            $where[] = 'status = ?';
            $args[] = $status;
        }
        $st = $pdo->prepare('SELECT * FROM leads_web' . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
                            . ' ORDER BY created_at DESC, id DESC LIMIT 500');
        $st->execute($args);
        $rows = $st->fetchAll();

        $counts = array_fill_keys(LEADS_WEB_STATUS, 0);
        foreach ($pdo->query('SELECT status, COUNT(*) AS n FROM leads_web GROUP BY status') as $r) {
            $counts[$r['status']] = (int)$r['n'];
        }
        $month = (int)$pdo->query("SELECT COUNT(*) FROM leads_web
                                   WHERE created_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta'")->fetchColumn();

        json_response(['ok' => true, 'rows' => $rows, 'counts' => $counts,
                       'total' => array_sum($counts), 'month' => $month, 'statuses' => LEADS_WEB_STATUS]);
    }

    if ($method === 'PUT') {
        $in = read_json();
        $id = (int)($in['id'] ?? 0);
        $status = (string)($in['status'] ?? '');
        if (!in_array($status, LEADS_WEB_STATUS, true)) json_error('Status tidak valid.', 422);
        leads_web_get($id);
        $pdo->prepare('UPDATE leads_web SET status = ? WHERE id = ?')->execute([$status, $id]);
        json_response(['ok' => true, 'row' => leads_web_get($id)]);
    }

    if ($method === 'POST' && ($_GET['action'] ?? '') === 'convert') {
        $row = leads_web_get((int)(read_json()['id'] ?? 0));
        if ($row['status'] === 'jadi lead') json_error('Data ini sudah dijadikan lead.', 409);

        $pdo->beginTransaction();
        $pdo->prepare('INSERT INTO leads (client_name, company, whatsapp, lead_date, notes, source)
                       VALUES (?, ?, ?, ?, ?, ?)')
            ->execute([
                mb_substr($row['full_name'], 0, 150),
                mb_substr($row['vendor'], 0, 150) ?: null,
                lead_parse_wa($row['whatsapp']),
                (new DateTimeImmutable($row['created_at']))->setTimezone(new DateTimeZone('Asia/Jakarta'))->format('Y-m-d'),
                mb_substr('[Website] ' . $row['message'], 0, 255),
                'Lainnya',
            ]);
        $leadId = (int)$pdo->lastInsertId();
        lead_log($leadId, 'create', 'Dari Database Web (form website #' . $row['id'] . ')', $uid);
        $pdo->prepare("UPDATE leads_web SET status = 'jadi lead' WHERE id = ?")->execute([$row['id']]);
        $pdo->commit();

        json_response(['ok' => true, 'lead_id' => $leadId, 'row' => leads_web_get((int)$row['id'])], 201);
    }

    if ($method === 'DELETE') {
        require_pin('delete_lead', DELETE_CUSTOMER_PIN_HASH, read_json()['pin'] ?? null);
        $id = (int)($_GET['id'] ?? 0);
        $st = $pdo->prepare('DELETE FROM leads_web WHERE id = ?');
        $st->execute([$id]);
        if ($st->rowCount() === 0) json_error('Data tidak ditemukan.', 404);
        json_response(['ok' => true]);
    }

    json_error('Metode tidak didukung.', 405);
} catch (PDOException $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    error_log('[leadsweb] ' . $e->getMessage());
    json_error('Gagal memproses data. Coba lagi.', 500);
}
