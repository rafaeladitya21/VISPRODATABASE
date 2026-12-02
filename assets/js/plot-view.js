/* Plotting Kamera lihat-saja (karyawan/plot, magang/plot): isi denah dari data server, pilih kamera milik operator */
(function () {
  'use strict';
  if (!MH.plotKamera) return;
  var D = window.MH_DATA || {};
  MH.plotKamera.set(D.plot);
  var cams = (D.plot && D.plot.cams) || [];
  var mine = D.mine || [];
  for (var i = 0; i < cams.length; i++) {
    if (mine.indexOf(cams[i].label) >= 0) { MH.plotKamera.select(i); break; }
  }
})();
