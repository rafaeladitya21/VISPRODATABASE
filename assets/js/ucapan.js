/* =========================================================
   Kalimat → pengingat. "ingatkan aku besok jam 3 sore telepon SMAN 5"
     → { isi: 'Telepon SMAN 5', tanggal: '2027-01-02', jam: '15:00', berulang: false }
   tanggal / jam = '' bila tidak disebut. Dipakai pengingat.js; dites tools/test-ucapan.js (node).
   Waktu dihitung sebagai jam WIB yang disimpan di bagian UTC sebuah Date (lihat wib()).
   ========================================================= */
(function (root) {
  'use strict';
  var SATUAN = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
  var ANGKA = {};
  (function () {
    for (var i = 0; i < 60; i++) {
      var p = Math.floor(i / 10), s = i % 10;
      ANGKA[i < 12 ? SATUAN[i] : i < 20 ? SATUAN[s] + ' belas' : SATUAN[p] + ' puluh' + (s ? ' ' + SATUAN[s] : '')] = i;
    }
  })();
  var N = '(\\d{1,2}|' + Object.keys(ANGKA).sort(function (a, b) { return b.length - a.length; }).join('|').replace(/ /g, '\\s+') + ')';
  var HARI = { minggu: 0, ahad: 0, senin: 1, selasa: 2, rabu: 3, kamis: 4, jumat: 5, "jum'at": 5, sabtu: 6 };
  var BULAN = ['januari', 'februari', 'maret', 'april', 'mei', 'juni', 'juli', 'agustus', 'september', 'oktober', 'november', 'desember'];
  var MASA = 'pagi|siang|sore|malam|malem|subuh|dini\\s+hari';
  var MASA_JAM = { pagi: '08:00', subuh: '04:30', siang: '12:00', sore: '16:00', malam: '19:00', dini: '03:00' };
  var HARI_MS = 86400000;

  function angka(s) { return /^\d/.test(s) ? +s : ANGKA[s.toLowerCase().replace(/\s+/g, ' ')]; }
  function re(s) { return new RegExp('(^|[^\\w])' + s + '(?![\\w])', 'i'); }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function awal(d) { return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); }
  function tgl(ms) { return new Date(ms).toISOString().slice(0, 10); }
  function jamTeks(m) { return p2(Math.floor(m / 60)) + ':' + p2(m % 60); }
  function wib() { return new Date(Date.now() + 7 * 3600000); }

  function baca(teks, kini) {
    kini = kini || wib();
    var s = ' ' + String(teks || '').replace(/\s+/g, ' ').trim() + ' ', m;
    var hari0 = awal(kini), menitKini = kini.getUTCHours() * 60 + kini.getUTCMinutes();
    var hari = null, sebutHari = null, menit = null, masa = null, pas = false, lewat = 0;

    // Ambil potongan yang cocok lalu buang dari kalimat
    function ambil(pola) {
      var x = re(pola).exec(s);
      if (x) s = s.slice(0, x.index) + x[1] + ' ' + s.slice(x.index + x[0].length);
      return x;
    }
    function setMasa(v) { masa = v.toLowerCase().replace('malem', 'malam').split(/\s/)[0]; }

    var berulang = !!ambil('(?:setiap|tiap)(?:\\s*-?\\s*tiap)?(?:\\s+hari(?!\\s+(?:' + Object.keys(HARI).join('|') + ')))?');

    /* "30 menit lagi", "sejam lagi", "satu setengah jam lagi", "3 hari lagi" */
    var ns = '(?:(se)|' + N + '\\s*)(setengah\\s+)?(jam|menit)(\\s+setengah)?(?:\\s+' + N + '\\s+menit)?';
    if ((m = ambil('(?:dalam\\s+)?' + ns + '\\s+lagi') || ambil('dalam\\s+' + ns))) {
      var satu = m[2] ? 1 : angka(m[3]);
      lewat = m[5].toLowerCase() === 'jam' ? satu * 60 + (m[4] || m[6] ? 30 : 0) + (m[7] ? angka(m[7]) : 0) : satu;
    } else if ((m = ambil('(?:dalam\\s+)?(setengah|seperempat)\\s+jam\\s+lagi') || ambil('dalam\\s+(setengah|seperempat)\\s+jam'))) {
      lewat = /seperempat/i.test(m[2]) ? 15 : 30;
    } else if ((m = ambil('(?:(se)|' + N + '\\s*)(hari|minggu)\\s+lagi'))) {
      sebutHari = hari0 + (m[2] ? 1 : angka(m[3])) * (m[4].toLowerCase() === 'hari' ? 1 : 7) * HARI_MS;
    }
    if (lewat) {
      var t = new Date(kini.getTime() + lewat * 60000);
      return { isi: rapikan(s), tanggal: tgl(awal(t)), jam: jamTeks(t.getUTCHours() * 60 + t.getUTCMinutes()), berulang: berulang };
    }

    /* Jam */
    var ekor = '(?:\\s+(?:tepat|wib|(' + MASA + ')))?';
    if ((m = ambil('(?:jam|pukul|pkl\\.?)\\s+setengah\\s+' + N + ekor))) {
      menit = angka(m[2]) * 60 - 30;
      if (menit < 60) menit += 720;             // setengah satu = 12.30
      if (m[3]) setMasa(m[3]);
    } else if ((m = ambil('(?:jam|pukul|pkl\\.?)\\s+' + N + '(?:\\s*[.:]\\s*(\\d{2})|\\s+([0-5]\\d))?(?:\\s+(lewat|lebih|kurang)\\s+(?:(seperempat)|' + N + ')(?:\\s+menit)?)?' + ekor)) ||
               (m = ambil('(\\d{1,2})[.:](\\d{2})' + ekor.replace('(' + MASA, '()()()()(' + MASA)))) {
      var j = angka(m[2]), mm = +(m[3] || m[4] || 0);
      if (j <= 24 && mm < 60) {
        var geser = m[6] ? 15 : m[7] ? angka(m[7]) : 0;
        menit = (j % 24) * 60 + mm + (/kurang/i.test(m[5] || '') ? -geser : geser);
        if (menit < 0) menit += 1440;
        pas = j > 12 || j === 0 || /^0\d$/.test(m[2]);
      }
      if (m[8]) setMasa(m[8]);
    }
    /* "nanti sore", "besok pagi", "malam ini", "hari Senin pagi" */
    if ((m = re('(nanti|besok|lusa|' + Object.keys(HARI).join('|') + ')\\s+(' + MASA + ')').exec(s))) {
      if (!masa) setMasa(m[3]);
      s = s.slice(0, m.index) + m[1] + m[2] + ' ' + s.slice(m.index + m[0].length);
    } else if ((m = ambil('(' + MASA + ')\\s+ini'))) {
      if (!masa) setMasa(m[2]);
      sebutHari = hari0;
    }

    /* Hari / tanggal */
    var bln = BULAN.join('|');
    if ((m = ambil('(?:tanggal|tgl\\.?)\\s+' + N + '(?:\\s+(' + bln + '|bulan\\s+(?:depan|ini))(?:\\s+(20\\d\\d))?)?')) ||
        (m = ambil(N + '\\s+(' + bln + ')(?:\\s+(20\\d\\d))?'))) {
      var hr = angka(m[2]), b = m[3] ? BULAN.indexOf(m[3].toLowerCase()) : -1;
      var th = m[4] ? +m[4] : kini.getUTCFullYear(), bl = b >= 0 ? b : kini.getUTCMonth() + (/depan/i.test(m[3] || '') ? 1 : 0);
      var c = Date.UTC(th, bl, hr);
      if (!m[4] && c < hari0) c = b >= 0 ? Date.UTC(th + 1, bl, hr) : Date.UTC(th, bl + 1, hr);
      if (hr >= 1 && new Date(c).getUTCDate() === hr) sebutHari = c;
    }
    if (ambil('(?:besok\\s+lusa|lusa)')) sebutHari = sebutHari === null ? hari0 + 2 * HARI_MS : sebutHari;
    if (ambil('besok')) sebutHari = sebutHari === null ? hari0 + HARI_MS : sebutHari;
    if (ambil('hari\\s+ini')) sebutHari = sebutHari === null ? hari0 : sebutHari;
    var hariMinggu = null;
    if ((m = ambil("(?:hari\\s+(minggu|ahad)|(?:hari\\s+)?(senin|selasa|rabu|kamis|jumat|jum'at|sabtu))(?:\\s+(?:depan|ini|besok))?"))) {
      hariMinggu = HARI[(m[2] || m[3]).toLowerCase()];
    } else if (ambil('minggu\\s+depan')) {
      sebutHari = sebutHari === null ? hari0 + 7 * HARI_MS : sebutHari;
    }

    /* Pagi atau sore? */
    var dasar = null;                            // menit sejak 00.00 hari itu (boleh ≥ 1440 = lewat tengah malam)
    if (menit !== null) {
      var h = Math.floor(menit / 60);
      dasar = menit;
      if (!pas && masa) {
        if (masa === 'siang' && h >= 1 && h <= 5) dasar += 720;
        else if (masa === 'sore' && h >= 1 && h <= 7) dasar += 720;
        else if (masa === 'malam') dasar += h >= 5 && h < 12 ? 720 : h === 12 ? 720 : h < 5 ? 1440 : 0;
        else if ((masa === 'pagi' || masa === 'dini') && h === 12) dasar -= 720;
      } else if (!pas) {
        var biasa = h >= 1 && h <= 5 ? menit + 720 : menit;   // "jam 3" = sore, "jam 8" = pagi
        var hariIni = sebutHari === hari0 || (sebutHari === null && (hariMinggu === null || hariMinggu === kini.getUTCDay()));
        dasar = biasa;
        if (hariIni) {
          var pilihan = (h === 12 ? [menit] : [menit, menit + 720]).filter(function (x) { return x > menitKini; });
          if (pilihan.length) dasar = pilihan[0];
        }
      }
    } else if (masa) {
      dasar = +MASA_JAM[masa].slice(0, 2) * 60 + +MASA_JAM[masa].slice(3);
    }

    hari = sebutHari;
    if (hari === null && hariMinggu !== null) {
      var maju = (hariMinggu - kini.getUTCDay() + 7) % 7;
      if (maju === 0 && (dasar === null || dasar <= menitKini)) maju = 7;
      hari = hari0 + maju * HARI_MS;
    }
    if (hari === null && dasar !== null) {
      hari = hari0;
      if (dasar >= 1440 && dasar - 1440 > menitKini) dasar -= 1440;   // dibilang setelah tengah malam: "jam 1 malam" = sebentar lagi
      if (dasar <= menitKini) hari += HARI_MS;
    }
    if (hari !== null && dasar !== null && dasar >= 1440) { hari += HARI_MS; dasar -= 1440; }
    return { isi: rapikan(s), tanggal: hari === null ? '' : tgl(hari), jam: dasar === null ? '' : jamTeks(dasar), berulang: berulang };
  }

  /* Buang "tolong ingatkan aku untuk …", sisa kata sambung, lalu huruf besar di depan */
  function rapikan(s) {
    var lama;
    s = s.replace(/\s+/g, ' ').replace(/\s+([,.!?])/g, '$1').trim();
    do {
      lama = s;
      s = s.replace(/^[\s,.!?-]+|[\s,.-]+$/g, '')
        .replace(/^(?:halo|hai|hei|eh|oke|ok|tolong|coba|dong|ya|nanti|pada|di|untuk|buat|supaya|agar|kalau|kalo|bahwa|soal)(?=\s|,|$)/i, '')
        .replace(/^(?:di)?(?:ingatkan|ingetkan|ingatin|ingetin|ingat|inget)(?:\s*(?:aku|saya|gue|gua|kami|kita|ke aku))?(?=\s|,|$)/i, '')
        .replace(/(?:^|\s)(?:ya|dong|nanti|pada|di|tolong|(?:tolong\s+)?(?:ingatkan|ingetin|ingatin)(?:\s+(?:aku|saya))?)$/i, '');
    } while (s !== lama);
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  }

  var api = { baca: baca, wib: wib };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MHUcapan = api;
})(this);
