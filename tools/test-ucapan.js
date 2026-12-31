// Tes pembaca kalimat pengingat: node tools/test-ucapan.js
const { baca } = require('../assets/js/ucapan.js');
const T = (s) => new Date(s + 'Z');            // jam WIB
const K = T('2026-12-31T10:00:00');            // Kamis 10.00
const uji = [
  ['ingatkan aku besok jam 3 sore telepon SMAN 5', '2027-01-01', '15:00', 'Telepon SMAN 5'],
  ['tolong ingatkan aku jam 3 telepon klien', '2026-12-31', '15:00', 'Telepon klien'],
  ['ingatkan aku jam 8 cek kamera', '2026-12-31', '20:00', 'Cek kamera'],
  ['ingatkan aku besok jam 8 cek kamera', '2027-01-01', '08:00', 'Cek kamera'],
  ['ingetin aku jam setengah 4 sore jemput alat ya', '2026-12-31', '15:30', 'Jemput alat'],
  ['Ingatkan saya jam setengah satu siang makan', '2026-12-31', '12:30', 'Makan'],
  ['ingatkan aku 30 menit lagi matikan charger', '2026-12-31', '10:30', 'Matikan charger'],
  ['ingatkan aku setengah jam lagi matikan charger', '2026-12-31', '10:30', 'Matikan charger'],
  ['sejam lagi ingatkan aku balas WA', '2026-12-31', '11:00', 'Balas WA'],
  ['ingatkan aku satu setengah jam lagi rapat', '2026-12-31', '11:30', 'Rapat'],
  ['dua jam lagi ingatkan aku rapat', '2026-12-31', '12:00', 'Rapat'],
  ['ingatkan aku lusa jam 09.00 kirim invoice', '2027-01-02', '09:00', 'Kirim invoice'],
  ['ingatkan aku hari Senin jam 10 pagi ketemu waka kesiswaan', '2027-01-04', '10:00', 'Ketemu waka kesiswaan'],
  ['ingatkan aku hari Minggu jam 7 malam packing', '2027-01-03', '19:00', 'Packing'],
  ['ingatkan aku minggu depan jam 9 pagi bayar sewa', '2027-01-07', '09:00', 'Bayar sewa'],
  ['ingatkan aku tanggal 5 Januari jam 14.30 meeting', '2027-01-05', '14:30', 'Meeting'],
  ['ingatkan aku tanggal 6 jam 8 pagi anak magang masuk', '2027-01-06', '08:00', 'Anak magang masuk'],
  ['ingatkan aku tanggal lima bulan depan jam delapan pagi gajian', '2027-01-05', '08:00', 'Gajian'],
  ['nanti malam jam 7 ingatkan aku render', '2026-12-31', '19:00', 'Render'],
  ['ingatkan aku nanti sore angkat jemuran', '2026-12-31', '16:00', 'Angkat jemuran'],
  ['ingatkan aku besok pagi jam 6 berangkat', '2027-01-01', '06:00', 'Berangkat'],
  ['ingatkan aku besok pagi berangkat', '2027-01-01', '08:00', 'Berangkat'],
  ['ingatkan aku jam 12 malam ucapan tahun baru', '2027-01-01', '00:00', 'Ucapan tahun baru'],
  ['ingatkan aku besok jam 12 siang makan', '2027-01-01', '12:00', 'Makan'],
  ['ingatkan aku jam 9 pagi cek email', '2027-01-01', '09:00', 'Cek email'],
  ['ingatkan aku jam tiga lewat lima belas sore telepon', '2026-12-31', '15:15', 'Telepon'],
  ['ingatkan aku jam 4 kurang 10 sore telepon', '2026-12-31', '15:50', 'Telepon'],
  ['ingatkan aku jam 19:45 nonton', '2026-12-31', '19:45', 'Nonton'],
  ['ingatkan aku pesan makan malam jam 5 sore', '2026-12-31', '17:00', 'Pesan makan malam'],
  ['ingatkan aku besok jam 10 bawa 3 kamera', '2027-01-01', '10:00', 'Bawa 3 kamera'],
  ['ingatkan aku 3 hari lagi jam 10 kirim video', '2027-01-03', '10:00', 'Kirim video'],
  ['ingatkan aku besok telepon SMKN 4', '2027-01-01', '', 'Telepon SMKN 4'],
  ['ingatkan aku telepon SMKN 4', '', '', 'Telepon SMKN 4'],
  ['ingatkan aku jam 3 sore', '2026-12-31', '15:00', ''],
  ['ingatkan aku malam ini jam 8 live', '2026-12-31', '20:00', 'Live'],
  ['ingatkan aku nanti jam 1 malam cek render', '2027-01-01', '01:00', 'Cek render'],
  ['', '', '', ''],
  ['ingatkan aku jam 7 berangkat', '2027-01-01', '07:00', 'Berangkat', '2026-12-31T22:00:00'],
  ['ingatkan aku jam 1 malam cek render', '2027-01-01', '01:00', 'Cek render', '2027-01-01T00:20:00'],
  ['ingatkan aku 15 menit lagi cek', '2027-01-01', '00:05', 'Cek', '2026-12-31T23:50:00'],
  ['ingatkan aku setiap hari jam 8 pagi absen', '2027-01-01', '08:00', 'Absen'],
  ['ingatkan aku setiap hari Senin jam 8 pagi rapat', '2027-01-04', '08:00', 'Rapat'],
  ['ingatkan aku hari Kamis jam 9 pagi rapat', '2027-01-07', '09:00', 'Rapat'],
];
let gagal = 0;
for (const [k, t, j, i, w] of uji) {
  const h = baca(k, w ? T(w) : K);
  if (h.tanggal !== t || h.jam !== j || h.isi !== i) { gagal++; console.log('GAGAL', JSON.stringify(k), '\n  dapat', h, '\n  harus', t, j, i); }
}
if (!baca('ingatkan aku setiap hari jam 8 absen', K).berulang) { gagal++; console.log('GAGAL berulang'); }
console.log(gagal ? gagal + ' gagal' : uji.length + 1 + ' kalimat, semua benar');
process.exit(gagal ? 1 : 0);
