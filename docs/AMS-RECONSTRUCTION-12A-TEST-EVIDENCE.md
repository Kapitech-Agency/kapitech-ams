# Kapitech AMS — Rekonstruksi dan Stage 12A

**Status:** Kandidat pengujian terisolasi. Bukan persetujuan go-live.

## Batas pekerjaan dan identitas sumber

- Baseline AMS: `b550a24e3583e9f4888f80332e8d41a125a2117f` (55 migrasi).
- Kode kandidat yang dijalankan pada rehearsal browser dan regresi: `dac7f4b564b2b29a1bb7e5d24df86171e0164e93`.
- Kandidat public site pendamping: `800e1a110e3c571b6dac3ed9323f58e95104d3c2`.
- Lingkungan: Node 22, PostgreSQL 17 baru pada loopback, data sintetis, private vault lokal, Chromium 158 (Playwright). Browser menggunakan frontend AMS dan public site dalam runtime pengujian, bukan situs production. Permintaan browser keluar loopback diblokir; aset eksternal seperti logo/font dapat tidak muncul pada bukti gambar.
- Tidak ada push ke main/remote, deployment, konfigurasi/akses data perusahaan di database production, transaksi bank, atau pengiriman Telegram/email/Gemini eksternal. Kebijakan bisnis RBAC tidak diubah.

## Rekonstruksi Stage 7A–11B

| Tahap | Kontrol yang diuji ulang |
|---|---|
| 7 — Foundation & Security | MFA atomik, audit chain, akses data/objek privat, RLS, migrasi, kesehatan backup, encrypted vault dan pemulihan sintetis. |
| 8 — Operational workflows | Inquiry, client canonical, follow-up, qualification, quotation, SOW, onboarding, project/tasks, delivery/QA, retainer/SLA, CMS editorial, People Operations, timesheets/capacity, vendor/freelancer, training dan performance review. |
| 9 — Finance | Issued invoice, receivables/payment replay, expense/vendor bill, opening/reconciliation, petty cash, budget/team fee, project finance, exact source journals, reversal, reporting dan month-end lock. |
| 10 — Integrations | Diagnostics, Notification Center internal, bounded retry, public intake attachment binding, CMS publication/withdrawal, shared display FX reference reviewed by operator. |
| 11 — Security/Reliability | 180 private HTTP route methods menolak anonim; session expiry/revocation; concurrency credential/MFA; audit URL tersanitasi; admission, DB queue, bounded search dan simulasi outage/recovery. |

Backup kode kumulatif dibuat pada setiap batch, diunggah dan dipulihkan kembali dari salinan yang tersimpan. Ini adalah bukti pemulihan **kode**, bukan backup data production.

## Matriks verifikasi teknis

| Tes | Bukti |
|---|---|
| Fresh PostgreSQL | 81 migrasi berhasil; 78/78 tes integrasi/repository lulus, 0 gagal. |
| Upgrade dari 55 ke 81 | Fixture baseline dipertahankan, 55 → 81 migrasi, 78/78 tes lulus, 0 gagal. |
| General regression | 1.183 lulus; 58 opt-in database dilewati dalam run tanpa DB, lalu dijalankan terpisah; 0 gagal. |
| Lint / shared UI inventory / Docs / production build | Lulus (`npm run lint`, `npm run docs:check`, `npm run build`). Build bukan deployment. |
| Public site | TypeScript lint; dua build sintetis CMS published lalu empty; sitemap dan SEO prerender tidak menghidupkan kembali konten yang ditarik. |
| Dependency audit | `npm audit --json` pada kandidat: 0 kerentanan dilaporkan pada waktu pemeriksaan. Bukan jaminan keamanan selamanya. |
| Reliability | 1.500 inquiry sintetis dan 10 pencarian bersamaan (41 ms fresh, 42 ms upgrade pada fixture lokal; bukan SLA production), tiap hasil maksimum 20, scope privasi terjaga. Database sungguhan dimatikan dan dinyalakan: liveness 200, readiness dan auth 503, kemudian pulih ke 200 tanpa restart proses AMS. |
| Synthetic restore | 59 tabel, 191 baris, 81 migrasi, 2 versi objek dokumen immutable; row parity, audit chain, RLS, integrity dan sesi lama dicabut. Hanya bukti rehearsal sintetis. |
| Historical migration 046 | 81 migrasi, parity konten 6 artikel, 4 identitas berbeda dipertahankan; checksum historis tidak ditulis ulang. |
| Browser/API E2E | 21 checkpoint lulus menggunakan Chromium, 1440×1000, 14 screenshot; tambahan smoke dashboard 390×844 dengan document width 390 dan keyboard focus pada button. |

Run tanpa database: `npm test`.

Run database: `node --import tsx --test --test-concurrency=1 tests/reconstruction-stage*-integration.test.ts` ditambah repository integration suites untuk client, CRM, auth, project/task/timelog/vendor, invoice/expense dan PostgreSQL integration. Historical migration review dan encrypted synthetic recovery menggunakan database test tersendiri supaya tidak menyalin fixture lain. Semua DB URL yang digunakan berada pada loopback dan nama berakhiran `_test`.

Rehearsal browser: `scripts/reconstruction-stage12a-browser.py` membangun cluster sintetis baru dan menjalankan AMS serta public site lokal, memakai Playwright dan Chromium terisolasi. Variabel `PG_TEST_BIN_DIR`, `KAPITECH_PUBLIC_SITE_TEST_ROOT`, `CHROMIUM_TEST_EXECUTABLE`, dan `KAPITECH_E2E_EVIDENCE_DIR` harus menunjuk perangkat pengujian. Tidak menerima URL DB yang ada. Rehearsal outage: `scripts/reconstruction-reliability-rehearsal.mjs`.

## Bukti E2E yang terhubung

Satu inquiry sungguhan dari form browser public site dengan brief PDF sintetis diterima AMS melalui CORS dan terlihat di Inbox. Browser melakukan login password + MFA recovery untuk tiga akun sintetis. API dipanggil memakai konteks sesi browser yang sah untuk rangkaian berikut:

1. Inquiry qualification dan canonical client conversion, replay tidak membuat klien ganda.
2. Quotation draft, submit, reviewer independen, bukti pengiriman/acceptance. Persetujuan oleh pembuat ditolak.
3. SOW terkait quotation, upload file privat dengan version check, penandatangan independen, onboarding lalu handoff menjadi satu planning project.
4. Draft invoice terhubung quotation/project/client; issued invoice; pembayaran tercatat satu kali walaupun request diulang.
5. Opening balance 100, receipt sintetis 1.100, tiga journal draft sumber, persetujuan independen, saldo kas/bank 1.200 direkonsiliasi dan bulan historis sintetis ditutup dengan sebelas checklist.
6. Query DB membuktikan 1 lead, 1 client, 1 quotation, 1 SOW sign-off, 1 project, 1 invoice, 1 payment, 3 posted journals, 1 closed period.
7. Dashboard, Inbox, Projects, Clients, Finance, Team & Resources, Documents, Website CMS, Settings tampil dalam browser tanpa page exception pada pemeriksaan rute.
8. Import XML reference sintetis via Settings UI tersimpan server dan dibaca akun lain; tidak mengubah pembukuan. Public careers browser tidak menampilkan draft, menampilkan publikasi yang disetujui, lalu menghilangkan kembali posisi yang ditarik. Pembuatan draft pertama tidak mengaktifkan posisi default lain.
9. Akses Finance langsung pada browser akun restricted tidak merender workspace; data privat terblokir. Provider Telegram/email/Gemini tetap off, Kopra belum terhubung.

Koreksi selama pengujian: server tidak lagi melakukan fallback ke daftar karier hardcoded ketika penyimpanan career kosong atau pembuat membuat draft pertama. Sebelumnya, first-write dapat mempersist posisi default sebagai published; sekarang authoritative empty tetap empty. Regression editorial memeriksa seluruh daftar publik, bukan hanya ID draft yang dibuat.

## Persiapan UAT staf dan BOD (lingkungan pengujian)

Gunakan akun & role yang disepakati setelah rapat RBAC, dan jangan masukkan data perusahaan yang sensitif sebelum persetujuan. Untuk setiap kasus catat role, hasil, screenshot/bukti, hambatan berikut langkah perbaikan.

| Penguji | Skenario acceptance | Hasil yang harus tampak |
|---|---|---|
| Management / Sales | Inquiry → qualify → company/contact → quotation | Satu sumber inquiry, client tidak duplikat, quotation hanya setelah qualification, approver terpisah. |
| Client Services / PM | Signed SOW → onboarding → project → task, QA, client acceptance | Bukti sah/versi dokumen immutable, satu proyek, owner/tim benar, dependensi & closure tidak bisa dilompati. |
| Client Services | Retainer, SLA dan renewal | Periode, layanan, pemilik dan evidence konsisten; tidak ada penagihan otomatis yang belum disetujui. |
| Finance maker/checker | Invoice, receipt, expense/supplier bill, banking/petty cash | Nominal native dan evidence, tidak duplikat, approval independen, transaksi aktual bukan estimasi. |
| Finance reviewer | Budget, margin, journal, reversal, saldo, laporan, month-end | Forecast tidak dianggap keuntungan realisasi; ledger debit/kredit seimbang; rekonsiliasi dan periode tertutup. |
| HR / PM | People, timesheets, capacity, leave, vendors/freelancers | Hak akses sempit, history, approval dan konflik alokasi berlaku; data kompensasi tetap privat. |
| CMS editor/reviewer | Draft → independent review → publish → withdraw, public inquiry dan applicant | Public site tidak menampilkan draft/withdrawn, file privat terikat, pelamar tidak bocor. |
| Technical administrator | Settings, Notification Center, security & audit, failure/recovery | Kurs yang kedaluwarsa ditolak; provider eksternal off; error tidak membocorkan kredensial; recovery terverifikasi. |

## Gate yang belum boleh dinyatakan selesai

- **UAT bisnis nyata dan persetujuan RBAC** oleh pemilik dan staf (maker/checker, peran Finance/HR/PM, aturan akses lintas modul). Akun sintetis bukan final policy.
- Audit accounting policy Indonesia, pajak, COA, settlement, kurs pembukuan, opening balances dan pengisian data aktual oleh Finance. Display FX hanya referensi operator-reviewed, bukan live authenticated feed atau kurs settlement.
- Kopra Mandiri belum terhubung, external Telegram/email/Gemini tidak diaktifkan, istilah Supplier→Vendor menunggu keputusan. Production Firebase/access provider dan durable object storage memerlukan validasi terpisah.
- Tidak ada klaim semua prototype Settings sudah mempunyai backend, atau seluruh tab/role/mobile/accessibility sudah disertifikasi. Browser smoke mencakup sembilan entry surface, perjalanan di atas, satu narrow viewport dan satu keyboard-focus check; review semua flow staf, mobile, keyboard dan WCAG menyeluruh tetap diperlukan.
- Stage 13 production backup/restore + data migration/reconciliation proof, Stage 14 production-readiness gate + go/no-go, Stage 15 deployment & smoke sesuai roadmap belum dikerjakan pada production. Tunggu keputusan pemilik terlebih dahulu.

**Keputusan saat ini:** kandidat dapat digunakan untuk UAT dan review teknis, tidak boleh langsung dipush atau dideploy ke production.
