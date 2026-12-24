/* Tema Natal: salju (di belakang kartu + di sapaan Beranda) dan tombol "Buka kado". Lihat includes/tema.php */
(function () {
  var diam = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function salju(kanvas, jumlah, warna) {
    var g = kanvas.getContext('2d'), W = 0, H = 0, butir = [], terakhir = 0;
    function baru(y) { return { x: Math.random() * W, y: y, r: 1 + Math.random() * 2.2, v: 14 + Math.random() * 26, f: Math.random() * 6.3 }; }
    function ukur() {
      var d = Math.min(2, window.devicePixelRatio || 1);
      W = kanvas.clientWidth; H = kanvas.clientHeight;
      kanvas.width = W * d; kanvas.height = H * d; g.setTransform(d, 0, 0, d, 0, 0);
      butir = []; for (var i = 0; i < jumlah; i++) butir.push(baru(Math.random() * H));
      if (diam) gambar(0);
    }
    function gambar(dt) {
      g.clearRect(0, 0, W, H); g.fillStyle = warna(); g.beginPath();
      butir = butir.filter(function (b) {
        b.y += b.v * dt; b.f += dt; b.x += Math.sin(b.f) * 10 * dt;
        if (b.y > H + 4) { if (b.sekali) return false; b.y = -4; b.x = Math.random() * W; }
        g.moveTo(b.x + b.r, b.y); g.arc(b.x, b.y, b.r, 0, 6.3);
        return true;
      });
      g.fill();
    }
    function jalan(t) {
      // 30 gambar per detik sudah halus dan hemat baterai HP
      if (t - terakhir > 32) { gambar(Math.min(.1, (t - terakhir) / 1000)); terakhir = t; }
      requestAnimationFrame(jalan);
    }
    ukur();
    if (window.ResizeObserver) new ResizeObserver(function () { if (kanvas.clientWidth !== W || kanvas.clientHeight !== H) ukur(); }).observe(kanvas);
    if (!diam) requestAnimationFrame(jalan);
    return function lebat() {
      if (diam) return;
      for (var i = 0; i < 90; i++) { var b = baru(-Math.random() * H); b.v *= 3; b.sekali = true; butir.push(b); }
    };
  }

  var latar = document.createElement('canvas');
  latar.className = 'nl-salju'; latar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(latar);
  salju(latar, innerWidth < 640 ? 30 : 60, function () {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'rgba(255,255,255,.35)' : '#FFFFFF';
  });

  // Sidebar: salju + hiasan gantung yang berayun di ruang kosong bawah menu
  var sisi = document.querySelector('.tema-natal .sidebar'), nav = sisi && sisi.querySelector('.sidebar__nav');
  if (nav) {
    var ks = document.createElement('canvas');
    ks.className = 'nl-salju-sisi'; ks.setAttribute('aria-hidden', 'true');
    sisi.appendChild(ks);
    salju(ks, 38, function () { return 'rgba(255,255,255,.5)'; });
    var gantung = document.createElement('div');
    gantung.className = 'nl-gantung'; gantung.setAttribute('aria-hidden', 'true');
    // [gambar, posisi kiri %, panjang tali %, lebar px, lama ayunan dtk]
    [['bola', 16, 38, 36, 3.4], ['salju', 38, 66, 44, 4.3], ['bola', 62, 24, 28, 2.9], ['salju', 84, 48, 34, 3.8]].forEach(function (h, i) {
      var tali = document.createElement('span'), img = new Image();
      tali.style.cssText = 'left:' + h[1] + '%;height:' + h[2] + '%;--lama:' + h[4] + 's;--mulai:-' + (i * 1.3) + 's';
      img.src = 'assets/img/natal/hias-' + h[0] + '.webp'; img.alt = ''; img.width = h[3];
      tali.appendChild(img); gantung.appendChild(tali);
    });
    nav.appendChild(gantung);
  }

  var hero = document.querySelector('.tema-natal .kb-hello');
  if (!hero) return;
  var k = document.createElement('canvas');
  k.className = 'nl-salju-hero'; k.setAttribute('aria-hidden', 'true');
  hero.appendChild(k);
  var lebat = salju(k, innerWidth < 640 ? 35 : 80, function () { return 'rgba(255,255,255,.85)'; });

  var kado = document.getElementById('nl-kado'), pesan = document.getElementById('nl-pesan');
  if (kado && pesan) kado.addEventListener('click', function () {
    kado.hidden = true; pesan.hidden = false; pesan.focus(); lebat();
  });
})();

/* Cemara hidup: bergoyang tertiup angin + tiap lampu berkelip sendiri (WebGL2, dikerjakan kartu grafis).
   Tanpa WebGL2 / pengguna mematikan animasi → tetap gambar diam dari CSS. */
(function () {
  var wadah = document.querySelector('.nl-cemara');
  if (!wadah || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  var kanvas = document.createElement('canvas');
  var gl = kanvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return;

  var VS = '#version 300 es\nin vec2 p;out vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
  var FS = '#version 300 es\nprecision highp float;in vec2 v;out vec4 o;uniform sampler2D daun,lampu;uniform float t,ubin;' +
    'float acak(vec2 c){return fract(sin(dot(c,vec2(127.1,311.7)))*43758.5453);}' +
    // kerlip halus: tiap petak kecil punya irama sendiri, tepinya dicampur supaya tidak kotak-kotak
    'float irama(vec2 c){float a=acak(c);return .5+.5*sin(t*(1.6+2.6*a)+a*43.);}' +
    'float kerlip(vec2 q){vec2 i=floor(q),f=smoothstep(0.,1.,fract(q));return mix(mix(irama(i),irama(i+vec2(1,0)),f.x),mix(irama(i+vec2(0,1)),irama(i+vec2(1,1)),f.x),f.y);}' +
    'void main(){vec2 q=vec2((v.x-.5)*ubin+.5,v.y);' +
    // pangkal (atas) diam, ujung ranting & bola paling bawah berayun paling jauh; hembusan berjalan dari kiri ke kanan
    'float l=v.y*v.y,hembus=.65+.35*sin(t*.45-q.x*.9);' +
    'q.x+=l*hembus*(.044*sin(t*1.5-q.x*2.4)+.016*sin(t*2.7+q.x*7.));' +
    'q.y+=l*.022*sin(t*1.9+q.x*5.);' +
    'vec4 d=texture(daun,q);float k=kerlip(q*vec2(17.,7.));vec3 c=texture(lampu,q).rgb;' +
    'float s=texture(daun,q-vec2(.004,.045)).a*.25;' +
    'float m=clamp(c.r*1.3,0.,1.);vec3 w=d.rgb*mix(1.,.45+.75*k,m)+c*k*.95*max(d.a,.55);' +
    'float a=clamp(d.a+(1.-d.a)*max(s,c.r*k*.35),0.,1.);' +
    'float atas=1.-smoothstep(.93,1.,v.y);o=vec4(min(w,vec3(1.)),a)*atas;}';
  function shader(j, s) { var x = gl.createShader(j); gl.shaderSource(x, s); gl.compileShader(x); return x; }
  var pr = gl.createProgram();
  gl.attachShader(pr, shader(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, shader(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var p = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  var uT = gl.getUniformLocation(pr, 't'), uU = gl.getUniformLocation(pr, 'ubin');

  function muat(url) { return new Promise(function (ok, gagal) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = gagal; i.src = url; }); }
  function tekstur(n, img, nama) {
    gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(pr, nama), n);
  }
  Promise.all([muat(wadah.dataset.daun), muat(wadah.dataset.lampu)]).then(function (g) {
    tekstur(0, g[0], 'daun'); tekstur(1, g[1], 'lampu');
    var rasio = g[0].width / g[0].height, W = 0, H = 0, tampak = true, akhir = 0, jalan = 0;
    function gambar(ms) {
      jalan = 0;
      if (!tampak) return;
      if (ms - akhir > 30) {   // ±30 gambar per detik: halus dan hemat baterai
        akhir = ms;
        var d = Math.min(2, window.devicePixelRatio || 1), w = Math.round(wadah.clientWidth * d), h = Math.round(wadah.clientHeight * d);
        if (w !== W || h !== H) { W = kanvas.width = w; H = kanvas.height = h; gl.viewport(0, 0, w, h); gl.uniform1f(uU, w / (h * rasio)); }
        gl.uniform1f(uT, ms / 1000); gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      lanjut();
    }
    function lanjut() { if (!jalan) jalan = requestAnimationFrame(gambar); }
    kanvas.addEventListener('webglcontextlost', function () { tampak = false; wadah.classList.remove('is-hidup'); kanvas.remove(); });
    wadah.appendChild(kanvas); wadah.classList.add('is-hidup'); lanjut();
    if (window.IntersectionObserver) new IntersectionObserver(function (e) {   // digulir lewat → berhenti menggambar
      if (!kanvas.isConnected) return;
      tampak = e[e.length - 1].isIntersecting; if (tampak) lanjut();
    }).observe(wadah);
  }).catch(function () { /* gambar gagal dimuat → tetap versi diam */ });
})();
