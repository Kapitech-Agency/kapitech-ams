# Kapitech AMS — Panduan UAT stakeholder
**Lingkungan:** kandidat pengujian terisolasi (data sintetis). Belum production/GOLIVE. Jangan memasukkan transaksi, kredensial, atau dokumen perusahaan yang sebenarnya selama rehearsal teknis.

## Tujuan penerimaan
AMS harus mengarahkan kerja karyawan melalui satu alur terpandu, mengurangi input ganda, memprioritaskan tindakan, serta memperbarui data otomatis sesuai hak akses. Penilaian bukan hanya tampilan: setiap tindakan harus berdampak pada catatan yang benar dan tidak dapat dilakukan oleh akun yang tidak berwenang.

## Checklist per stakeholder
| Stakeholder | Skenario kerja | Hasil yang diharapkan |
|---|---|---|
| Fikri / CEO | Overview, Approval Center, tolak dan setujui pengajuan sintetis Rahayu, periksa evidence | Semua pengajuan yang berhak tampil; alasan dan versi terekam. Tidak dapat menyetujui transaksi sendiri. Tidak ada pembayaran bank otomatis. |
| AMS Administration | Add Account, pilih Access Level dan Business Role, review hak akses, suspend akun sintetis | Tidak ada label Tier; akses sesuai profil. Approval Finance khusus owner tidak muncul dan API menolak akses. |
| Ibrahim / Executive Project | Sales inquiry assignment → client → SOW → Add Project → alokasi oleh Akell → task/review → closure | Satu sumber data canonical; tidak mengulang input yang sudah tercatat. Dapat memantau Finance tetapi tidak mencatat/menyetujui transaksi. |
| Reynaldo / CTO | Overview IT Development, monitoring proyek, Clients/operasional sesuai kewenangan, Finance read-only | Fokus pekerjaan IT/operasional, data Finance terlihat read-only, kontrol sensitif dan approval tidak tersedia. |
| Rahayu / Head of Finance | Draft invoice dan pengeluaran, submit, lihat hasil Approval Center, koreksi, catat bukti receipt/settlement, cek proyek/CMS/Documents tertaut | Draft tidak dianggap transaksi terposting; outcome terlihat. Tidak bisa approval sendiri. Tidak perlu input ulang master; pencatatan manual tetap berlaku sebelum Kopra aktif. |
| Akell / Chief People Officer | Team Directory, menerima directive Ibrahim, alokasikan personel, periksa konflik kapasitas | Directive masuk Overview; alokasi tercatat satu kali. Tidak mendapat akses Finance atau data HR sensitif yang belum diotorisasi. |
| Alexander / Sales Officer | Lead milik sendiri, follow-up, pipeline, quotation beberapa item, draft, submit review, catat pengiriman/hasil yang benar | Tidak melihat inquiry milik Sales lain, Finance, atau approval. Target dihitung dari sumber yang tercatat, tidak ada metrik fiktif. |
| Creative Staff (role tersedia, belum ada akun riil) | Task assigned, prioritas, review dan pencatatan waktu, defer lalu isi, deliverable | Hanya proyek/task/dokumen yang diizinkan. Pengingat pencatatan waktu otomatis. |
| IT Development Staff (role tersedia, belum ada akun riil) | Task assigned, prioritas, review, pencatatan waktu dan penyelesaian | Hanya pekerjaan sendiri; tidak melihat data Finance. Heatmap ala GitHub/KPI terintegrasi merupakan rancangan fase selanjutnya. |
| Systems Engineer | Baca diagnostics yang diizinkan | Tidak ada akses operasi/Finance yang tidak relevan; perubahan keamanan sensitif dibatasi. |

## Skenario lintas modul (jalankan setiap peran yang berwenang)
1. Simpan draft setengah lengkap, lanjutkan setelah keluar drawer, lalu ajukan. Coba dua kali submit dan ubah data dari sesi lain. Harus hanya ada satu record canonical, versi lama ditolak, draft yang belum valid tidak terposting.
2. Buat satu alur Sales → Clients → Projects → Tasks/Allocation → Review/Deliverable → Invoice/Expense → Approval → Settlement/Journal → laporan. Pastikan identitas dan evidence tertaut, saldo/angka hanya bersumber dari data sah.
3. Buka dua akun browser berbeda. Buat assignment sintetis; notifikasi dan Overview akun penerima harus berubah otomatis, akun lain tidak menerima data pribadi. Klik notifikasi untuk membuka record.
4. Putuskan koneksi, buat perubahan di sesi lain, sambungkan kembali. Status offline/connecting terlihat; data tersinkron otomatis. Form yang belum disimpan tidak hilang atau tertimpa.
5. Desktop light/dark pada 1440 dan 1280 px: kartu Portfolio/deadline selaras, dropdown tidak berubah lebar, IDR/USD tidak terpotong, badge semantik dan Avatar Group jelas, satu scrollbar utama, drawer/sidebar motion halus, tanpa glow dekoratif/double outline.
6. Cek keamanan: tolak URL/API yang tidak berhak, akun suspend/expired tidak dapat lanjut, approval version conflict dan self-approval ditolak; tidak membuka CV, payroll, data Finance sensitif atau akun administrasi untuk role lain.
7. Cek draft CMS terkait project; konten belum lengkap tidak boleh dipublish, persetujuan editorial independen dibutuhkan. Upload dokumen sintetis ke proyek yang diizinkan; akses dari role lain harus sesuai ACL.
8. Cek error source: tidak dianggap angka nol yang valid; AMS menampilkan pesan ketersediaan yang benar dan memulihkan koneksi secara otomatis.

## Penerimaan dan gerbang production
- [ ] Semua stakeholder menerima pengalaman dan tanggung jawab role yang sudah disepakati.
- [ ] Pemilik menyetujui kebijakan Finance/akuntansi dan output laporan dari sampel transaksi UAT.
- [ ] Backup provider produksi/PITR, offsite restore dan RPO/RTO benar-benar dibuktikan; review retensi dokumen serta bukti pemulihan. Cadangan source testing bukan backup database produksi.
- [ ] Seluruh migrasi dan ketidaksesuaian checksum historis (046) direkonsiliasi dengan rencana yang disetujui, tanpa menulis ulang bukti migrasi lama.
- [ ] TLS, penyimpanan terenkripsi, MFA, isolasi Data API/RLS, runtime dan log Hostinger, monitoring, provider serta kredensial produksi diverifikasi.
- [ ] Website/CMS public source, cache dan SEO diuji pada lingkungan yang disetujui; tidak ada konten test dipublikasikan.
- [ ] Kopra H2H tetap disabled hingga persetujuan dan sandbox bank, kunci dan signoff yang sah. Pencatatan manual tetap berlangsung; tidak ada transfer bank dari AMS.
- [ ] Persetujuan UAT dan go-live eksplisit dari owner; jadwal cutover dan rollback disepakati.

**NO-GO hingga semua gate relevan di atas dikonfirmasi.** Client Portal, KPI/heatmap masa depan, Telegram, Gemini dan integrasi bank aktif tidak termasuk implementasi tahap ini.
