/* Pengaturan › Akses Admin (khusus Super Admin): simpan fitur yang dimatikan per Admin → api/aksesadmin.php */
(function () {
  'use strict';
  var forms = document.querySelectorAll('.ax-admin');
  if (!forms.length) return;

  function boxes(f) { return Array.prototype.slice.call(f.querySelectorAll('input[name="fitur"]')); }
  function count(f) {
    var b = boxes(f), on = b.filter(function (x) { return x.checked; }).length;
    f.querySelector('[data-count]').textContent = on + '/' + b.length + ' fitur aktif';
  }

  Array.prototype.forEach.call(forms, function (f) {
    f.addEventListener('change', function () { count(f); });
    f.querySelector('[data-all]').addEventListener('click', function () {
      boxes(f).forEach(function (x) { x.checked = true; });
      count(f);
    });
    // Ganti kata sandi Admin ini → sandi baru langsung tampil
    var np = f.querySelector('[data-newpass]'), sp = f.querySelector('[data-setpass]');
    np.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); sp.click(); } });
    sp.addEventListener('click', function () {
      var pass = np.value;
      if (pass.length < 8) { MH.toast('Kata sandi minimal 8 karakter'); np.focus(); return; }
      sp.disabled = true; sp.classList.add('is-loading');
      MH.api('api/aksesadmin.php', { method: 'PUT', body: { user_id: Number(f.dataset.id), password: pass } })
        .then(function (d) {
          var old = f.querySelector('[data-sandi]'), code = document.createElement('code');
          code.setAttribute('data-sandi', ''); code.textContent = d.sandi;
          old.replaceWith(code);
          np.value = '';
          MH.toast('Sandi ' + f.querySelector('strong').textContent + ' diganti');
        })
        .catch(function (er) { MH.toast(er.message); })
        .then(function () { sp.disabled = false; sp.classList.remove('is-loading'); });
    });

    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = f.querySelector('[type="submit"]');
      var off = boxes(f).filter(function (x) { return !x.checked; }).map(function (x) { return x.value; });
      btn.disabled = true; btn.classList.add('is-loading');
      MH.api('api/aksesadmin.php', { method: 'PUT', body: { user_id: Number(f.dataset.id), fitur_off: off } })
        .then(function () { MH.toast('Akses ' + f.querySelector('strong').textContent + ' tersimpan'); })
        .catch(function (er) { MH.toast(er.message); })
        .then(function () { btn.disabled = false; btn.classList.remove('is-loading'); });
    });
  });
})();
