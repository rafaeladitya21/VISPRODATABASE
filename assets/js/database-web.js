/**
 * Database Web (database-web.php) — daftar isi form "Let's talk" website (api/leadsweb.php).
 */
(function () {
  'use strict';
  var esc = MH.esc;
  var API = 'api/leadsweb.php';
  var STATUS_LABEL = { 'baru': 'Baru', 'dihubungi': 'Dihubungi', 'selesai': 'Selesai', 'jadi lead': 'Jadi lead' };
  var state = { q: '', status: '', rows: [] };

  var $ = function (id) { return document.getElementById(id); };
  var rowsEl = $('dw-rows');
  var errorEl = $('dw-error');

  function showError(msg) {
    errorEl.hidden = !msg;
    errorEl.innerHTML = msg ? MH.errorHtml(msg) : '';
  }

  function waLink(number) {
    var d = String(number || '').replace(/\D/g, '');
    if (d.indexOf('0') === 0) d = '62' + d.slice(1);
    else if (d.indexOf('8') === 0) d = '62' + d;
    return d ? 'https://wa.me/' + d : null;
  }

  function when(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) +
      ' · ' + d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  }

  function renderChips(counts) {
    var total = Object.keys(counts).reduce(function (s, k) { return s + counts[k]; }, 0);
    var items = [['', 'Semua', total]].concat(Object.keys(STATUS_LABEL).map(function (k) { return [k, STATUS_LABEL[k], counts[k] || 0]; }));
    $('dw-status').innerHTML = items.map(function (it) {
      var on = it[0] === state.status;
      return '<button type="button" class="seg__btn' + (on ? ' is-active' : '') + '" data-status="' + esc(it[0]) +
        '" aria-pressed="' + on + '">' + esc(it[1]) + ' <span class="num muted">' + it[2] + '</span></button>';
    }).join('');
  }

  function statusSelect(row) {
    if (row.status === 'jadi lead') return '<span class="badge badge--solid">Jadi lead</span>';
    return '<select class="input dw-status-sel" data-id="' + row.id + '" aria-label="Status ' + esc(row.full_name) + '">' +
      ['baru', 'dihubungi', 'selesai'].map(function (k) {
        return '<option value="' + k + '"' + (k === row.status ? ' selected' : '') + '>' + STATUS_LABEL[k] + '</option>';
      }).join('') + '</select>';
  }

  function renderRows() {
    if (!state.rows.length) {
      rowsEl.innerHTML = '<tr><td colspan="7" class="c muted">' +
        (state.q || state.status ? 'Tidak ada data yang cocok.' : 'Belum ada pesan dari website.') + '</td></tr>';
      return;
    }
    rowsEl.innerHTML = state.rows.map(function (r) {
      var wa = waLink(r.whatsapp);
      return '<tr data-id="' + r.id + '">' +
        '<td class="nw muted">' + esc(when(r.created_at)) + '</td>' +
        '<td><strong>' + esc(r.full_name) + '</strong></td>' +
        '<td class="nw">' + (wa ? '<a href="' + wa + '" target="_blank" rel="noopener">' + esc(r.whatsapp) + '</a>' : esc(r.whatsapp)) + '</td>' +
        '<td>' + esc(r.vendor) + '</td>' +
        '<td class="dw-msg">' + esc(r.message) + '</td>' +
        '<td class="nw">' + statusSelect(r) + '</td>' +
        '<td class="r nw">' +
          (r.status !== 'jadi lead' ? '<button type="button" class="btn btn--secondary dw-btn" data-convert="' + r.id + '">Jadikan Lead</button> ' : '') +
          '<button type="button" class="btn-icon" data-delete="' + r.id + '" aria-label="Hapus ' + esc(r.full_name) + '" title="Hapus">' +
            '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>' +
        '</td></tr>';
    }).join('');
  }

  function load() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.status) params.set('status', state.status);
    return MH.api(API + (params.toString() ? '?' + params : '')).then(function (d) {
      showError('');
      state.rows = d.rows;
      $('dw-total').textContent = MH.num(d.total);
      $('dw-month').textContent = d.month + ' masuk bulan ini';
      $('dw-new').textContent = MH.num(d.counts['baru'] || 0);
      $('dw-contacted').textContent = MH.num(d.counts['dihubungi'] || 0);
      $('dw-converted').textContent = MH.num(d.counts['jadi lead'] || 0);
      renderChips(d.counts);
      renderRows();
    }).catch(function (e) { showError(e.message); });
  }

  $('dw-status').addEventListener('click', function (e) {
    var b = e.target.closest('[data-status]');
    if (!b) return;
    state.status = b.getAttribute('data-status');
    load();
  });

  $('dw-search').addEventListener('input', MH.debounce(function (e) {
    state.q = e.target.value.trim();
    load();
  }, 250));

  rowsEl.addEventListener('change', function (e) {
    var sel = e.target.closest('.dw-status-sel');
    if (!sel) return;
    sel.disabled = true;
    MH.api(API, { method: 'PUT', body: { id: Number(sel.getAttribute('data-id')), status: sel.value } })
      .then(function () { MH.toast('Status diperbarui'); return load(); })
      .catch(function (err) { showError(err.message); sel.disabled = false; });
  });

  rowsEl.addEventListener('click', function (e) {
    var conv = e.target.closest('[data-convert]');
    if (conv) {
      conv.disabled = true;
      MH.api(API + '?action=convert', { method: 'POST', body: { id: Number(conv.getAttribute('data-convert')) } })
        .then(function (d) { MH.toast('Masuk ke Leads'); load(); return d; })
        .catch(function (err) { showError(err.message); conv.disabled = false; });
      return;
    }
    var del = e.target.closest('[data-delete]');
    if (del) {
      var id = Number(del.getAttribute('data-delete'));
      var row = state.rows.find(function (r) { return Number(r.id) === id; }) || {};
      MH.confirmDelete({
        window: 'Hapus Pesan Website',
        name: row.full_name || 'pesan ini',
        meta: [row.vendor, row.whatsapp],
        desc: 'Pesan dari website ini akan dihapus permanen.',
        toast: 'Pesan dihapus',
        action: function (pin) { return MH.api(API + '?id=' + id, { method: 'DELETE', body: { pin: pin } }); },
        done: load
      });
    }
  });

  load();
})();
