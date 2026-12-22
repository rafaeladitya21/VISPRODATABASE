# Peta Database Management Hub

Supabase menampilkan semua tabel dalam satu daftar urut abjad, jadi terlihat acak. Peta ini mengelompokkannya per fitur.
Dokumen ini hanya keterangan: tidak ada tabel atau data yang diubah.

**Diperiksa 22 Desember 2026** dari salinan data produksi: 60 tabel + 1 view (`kas_laporan`).

## Mulai dari sini

Hampir semuanya bertumpu pada 3 tabel:

| Tabel | Isi |
|---|---|
| `users` | Semua akun: Admin, karyawan, freelance, magang, guru |
| `transactions` | Semua event / job / invoice |
| `customers` | Semua klien |

```
customers ──> transactions ──> crew, alat, transport, tugas
                   │
users ─────────────┴──> absensi, jurnal, slip gaji, notifikasi, chat
```

## 1. Event & transaksi

| Tabel | Isi |
|---|---|
| `transactions` | Event / job, nomor invoice, status |
| `customers` | Data klien |
| `transaction_crew` | Crew yang ditugaskan per event |
| `transaction_equipment` | Alat sewa per event |
| `transaction_inventory` | Alat milik sendiri yang dipakai per event |
| `transaction_transport` | Biaya transport per event |
| `tugas` | Tugas setelah event (editing, kirim file, dll.) |
| `crew_checkin` | Check-in GPS crew di lokasi event |

## 2. Leads (calon klien)

| Tabel | Isi |
|---|---|
| `leads` | Calon klien yang sedang diproses |
| `lead_logs` | Riwayat tiap lead |
| `leads_web` | Isian form "Let's talk" dari visualproduction.id |

## 3. Keuangan

| Tabel | Isi |
|---|---|
| `kas` | Catatan uang masuk & keluar yang diketik manual |
| `kas_laporan` | View: tampilan baca dari `kas` + nama pencatat. Bukan data dobel |
| `kas_project` | Nama project untuk mengelompokkan kas |
| `kas_buku` | Tanggal mulai buku kas (tutup buku) |
| `biaya_tetap` | Biaya rutin bulanan (sewa, internet, dll.) |
| `tabungan` | Pos tabungan |
| `tabungan_baris` | Setor / tarik tiap pos tabungan |

## 4. Gaji

| Tabel | Isi |
|---|---|
| `slip` | Slip gaji per orang per bulan |
| `slip_item` | Rincian pekerjaan di dalam slip |
| `slip_bukti` | Bukti transfer |
| `tarif_output` | Daftar tarif pekerjaan |
| `tarif_khusus` | Tarif pilihan per freelancer |

## 5. Alat: tiga daftar yang berbeda

Bagian ini paling sering membingungkan karena namanya mirip.

| Tabel | Isi |
|---|---|
| `equipment` | **Daftar harga sewa** alat Omah Visual |
| `rental_rekanan` | Nama rental rekanan |
| `rental_alat` | **Daftar harga** alat milik rekanan |
| `inventory_items` | **Barang fisik** milik sendiri |
| `inventory_units` | Tiap unit barang + kode label QR |
| `inventory_checkouts` | Barang keluar / kembali |
| `inventory_service` | Barang yang diservis |
| `inventory_logs` | Riwayat perubahan inventaris |

## 6. Absensi & magang

| Tabel | Isi |
|---|---|
| `absensi` | Absen masuk / pulang |
| `absen_ditolak` | Percobaan absen yang ditolak |
| `lokasi_absen` | Titik kantor untuk absen |
| `jurnal` | Jurnal harian magang |
| `jurnal_komentar` | Komentar di jurnal |
| `guru_siswa` | Guru pendamping tambahan per siswa |
| `sekolah_logo` | Logo sekolah |

## 7. Akun & keamanan login

| Tabel | Isi |
|---|---|
| `users` | Semua akun |
| `user_foto` | Foto profil |
| `password_history` | Riwayat kata sandi (rahasia) |
| `login_log` | Riwayat login |
| `admin_aktif` | Lama Admin aktif per hari |
| `log_aktivitas` | Catatan siapa mengubah apa |

## 8. Chat & notifikasi

| Tabel | Isi |
|---|---|
| `chat_pesan` | Pesan grup tim |
| `chat_baca` | Sudah dibaca sampai mana + status online |
| `notifikasi` | Isi lonceng notifikasi |
| `push_langganan` | HP / browser yang mengaktifkan notifikasi |

## 9. Sistem: jangan disentuh

| Tabel | Isi |
|---|---|
| `sessions` | Sesi login. Barisnya banyak, itu normal |
| `schema_migrations` | Penanda versi database |
| `pengaturan` | Pengaturan aplikasi |
| `pin_attempts` | Pembatas salah PIN |
| `security_devices` | Perangkat CCTV |
| `security_events` | Kejadian dari CCTV |

## 10. Arsip: tidak dipakai aplikasi lagi

Tidak ditemukan kode aplikasi yang memakainya, tetapi sebagian masih berisi data lama. Jangan dihapus tanpa backup.

| Tabel | Dulu untuk | Baris |
|---|---|---|
| `pengadaan` | Pengajuan pembelian barang | 4 |
| `pengumuman` | Info dari Admin | 2 |
| `crew_nilai` | Penilaian crew freelance | 3 |
| `kas_patokan` | Patokan saldo, diganti `kas_buku` | 1 |
| `tugas_reminder` | Pengingat tugas lewat WhatsApp | 15 |
| `sosmed_akun` | Akun media sosial yang dipantau | 1 |
| `sosmed_data` | Angka harian media sosial | 0 |

## Hasil pemeriksaan

| Yang dicek | Hasil |
|---|---|
| Tabel tanpa kunci utama | Tidak ada |
| Indeks ganda | Tidak ada |
| Perlindungan akses publik (RLS) | Aktif di semua 60 tabel |

## Supaya aman di Supabase

- Melihat data di Table Editor aman. Mengetik di dalam sel **langsung mengubah data asli**.
- Jangan menghapus atau mengganti nama tabel / kolom. Aplikasi memanggilnya dengan nama persis itu.
- Jangan mematikan RLS.
- Untuk mengubah data, pakai aplikasi, bukan Supabase.
