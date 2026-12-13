# Keeps & Kids AI Animation Studio

Sebuah studio web interaktif ramah anak (8–14 tahun) untuk workshop "Belajar Animasi dengan AI", dilengkapi 5-Step Wizard kreatif, proteksi Passcode Instruktur, backend proxy serverless aman untuk Gemini API, serta ekspor video `.webm` instan.

## User Review & Critical Decisions

> [!IMPORTANT]
> Ringkasan keputusan penting yang telah dikonfirmasi dan disesuaikan dengan kebutuhan workshop:

- **Confirmed Decision 1: Arsitektur Aplikasi**: Aplikasi utama berjalan interaktif secara full-stack (React + Express proxy pada port 3000) di dalam AI Studio, sekaligus menyediakan file ekspor mandiri (`api/generate.js`, `vercel.json`, dan single standalone `index.html`) yang siap di-deploy langsung ke Vercel.
- **Confirmed Decision 2: Sumber Visual Lengkap**: Step 2 (Studio Visual) menyediakan 3 opsi per adegan:
  1. *Canvas Menggambar*: Kuas, penghapus, palet warna cerah anak, ukuran brush, dan stiker emoji interaktif.
  2. *Upload Gambar*: Unggah karya gambar tangan atau foto karya anak (.png/.jpg).
  3. *AI Image Generator*: Tombol 1-klik untuk menghasilkan visual adegan otomatis dengan Gemini/AI Image.
- **Confirmed Decision 3: Passcode Gate Instruktur**: Passcode default disetel ke `kelasAI` (sesuai pilihan pengguna). Status verifikasi disimpan di `sessionStorage`, dan backend memvalidasi header `x-passcode`.

---

## 1. Overview & Core Concept

- **Apa Fungsinya**: Platform web studio animasi 5 langkah yang memandu anak-anak menciptakan cerita animasi 3 babak (awal, konflik/tengah, resolusi/akhir), menggambar atau membuat ilustrasinya dengan AI, memberi efek gerakan kinetik, merekam suara narasi (TTS) + efek suara (SFX) + musik latar (BGM), lalu memutarnya di layar bioskop TV mini dan mengunduh video animasi `.webm`.
- **Target Pengguna**: Anak-anak usia 8–14 tahun (SD & SMP) serta Tentor / Instruktur workshop.
- **Nilai Utama**: Memperkenalkan konsep AI generatif, storytelling terstruktur, prinsip animasi gerak, dan sintesis audio secara aman, terarah, menyenangkan, tanpa risiko mengekspos API Key ke browser.

---

## 2. User Experience & Visual Design

### A. Alur 5-Step Wizard

```
  ┌─────────────────┐     ┌──────────────────┐     ┌──────────────────┐
  │  1. Ide Cerita  │ ──> │ 2. Studio Visual │ ──> │ 3. Gerakan (Motion)│
  │ (Prompt + AI)   │     │ (Draw/Upload/AI) │     │  (6 Presets 60FPS)│
  └─────────────────┘     └──────────────────┘     └──────────────────┘
                                                            │
  ┌─────────────────┐     ┌──────────────────┐             │
  │   5. Bioskop &  │ <── │ 4. Suara & Musik │ <───────────┘
  │   Ekspor Video  │     │ (TTS + SFX + BGM)│
  └─────────────────┘     └──────────────────┘
```

1. **Gate Masuk Instruktur (Passcode Modal)**:
   - Muncul saat pertama dibuka jika belum terverifikasi.
   - Input Passcode Master (`kelasAI`).
   - Menyimpan token sesi di browser, dengan indikator status ramah anak ("Studio Terbuka! 🚀").
2. **Step 1: Ide Cerita (Story Generator)**:
   - Input ide cerita anak dalam Bahasa Indonesia.
   - 4 Tombol Ide Lucu ("Kucing Oranye Astronot", "Robot Pembuat Es Krim", "Naga Takut Gelap", "Pahlawan Sepeda Terbang").
   - Tombol "Bikin Cerita dengan AI!" dengan animasi loading roket/bintang.
   - Menampilkan 3 kartu adegan terstruktur (Adegan 1, 2, dan 3) dengan judul, narasi, dan prompt visual yang dapat diedit langsung oleh anak.
3. **Step 2: Studio Visual (Canvas, Upload & AI)**:
   - Tab navigasi untuk 3 adegan.
   - Mode Gambar Canvas: Drawing board HTML5 Canvas dengan pensil warna-warni, undo, clear, size slider, penghapus, dan penempel stiker lucu (⭐ Bintang, 👑 Mahkota, 🐱 Kucing, 🔥 Api, 🚀 Roket, 🌈 Pelangi).
   - Mode Upload: Drag & drop atau pemilih file lokal.
   - Mode AI Generator: Tombol "Hasilkan Gambar dengan AI ✨" yang menghasilkan ilustrasi visual ramah anak sesuai prompt adegan.
4. **Step 3: Studio Gerakan (Motion Engine)**:
   - 6 Preset Gerakan Kinetik:
     - 🦘 **Bounce**: Melompat naik turun ceria.
     - 🌊 **Float**: Melayang lembut meliuk-liuk.
     - 🔍 **Zoom In**: Membesar dramatis ke arah penonton.
     - 📳 **Shake**: Bergetar kaget/heboh.
     - ⬅️ **Slide**: Meluncur dari kanan ke tengah layar.
     - 🔄 **Spin**: Berputar melingkar.
   - Preview kanvas animasi 60 FPS langsung di layar saat preset dipilih.
5. **Step 4: Suara & Suasana (Audio & TTS Engine)**:
   - Text-to-Speech (Web Speech API) Bahasa Indonesia untuk narasi setiap adegan.
   - Preset Karakter Suara: Normal, Robot (pitch rendah & robotik), Kartun (pitch tinggi ceria).
   - Efek Suara (Web Audio API Synthesizer): Pop, Boing, Cheer, Magic Wand, Laugh, Whoosh dengan tombol uji suara instan.
   - Musik Latar (Synthesized BGM Generator): Musik chiptune/synth ceria yang dapat di-toggle on/off dengan slider volume.
6. **Step 5: Bioskop & Ekspor Video**:
   - Frame Bioskop TV retro-kartun dengan tombol "Putar Film!".
   - Memutar adegan 1 -> 2 -> 3 secara berkesinambungan dengan sinkronisasi gambar beranimasi, voiceover TTS, efek suara adegan, dan musik latar.
   - Efek Confetti selebrasi saat film selesai diputar.
   - Tombol "Unduh Video Saya (.webm)": Merekam canvas stream + audio stream via MediaRecorder API menjadi file video yang dapat disimpan anak ke laptop/komputer.
7. **Panel Deliverable Files**:
   - Tombol "Lihat File Proyek Workshop" di navbar untuk membuka modal kode `api/generate.js`, `vercel.json`, dan `index.html` siap salin/unduh untuk pengajaran Vercel deployment.

### B. Visual Identity & Design System

- **Tema & Suasana**: Studio kreatif ceria anak, bergaya modern dan rapi (anti-slop, font Nunito/Fredoka berkarakter, tombol tactile dengan border lembut dan bayangan halus, ikon Lucide).
- **Palet Warna**:
  - Background: Krem bersih / Putih lembut (`#FAF9F6` & `#FFFFFF`).
  - Aksen Utama: Kuning Cerah Amber (`#F59E0B`), Biru Langit Ceria (`#0284C7`), Indigo Studio (`#4F46E5`), dan Coral Ceria (`#F43F5E`).
  - Text & Border: Slate gelap (`#1E293B`) dengan kontras tinggi (WCAG AA).
- **Responsif & Aman**: Layout desktop lebar 1440px ramah layar lab komputer sekolah / laptop anak, dengan navigasi langkah yang jelas.

---

## 3. Key Product Decisions & Trade-Offs

- **Backend Express + Serverless Proxy**:
  - *Keputusan*: Server Express di `server.ts` meng-handle endpoint `/api/generate` dan `/api/generate-image`, memverifikasi header `x-passcode === process.env.MASTER_PASSCODE || "kelasAI"`, dan menggunakan `@google/genai` dengan model `gemini-3.8-flash`.
  - *Keuntungan*: API Key sepenuhnya aman di sisi server. Format rute backend dibuat kompatibel dengan `api/generate.js` standar Vercel serverless functions.
- **Sintesis Audio Murni di Browser**:
  - *Keputusan*: Menggunakan Web Speech API untuk TTS Bahasa Indonesia dan Web Audio API AudioContext Oscillator/Gain untuk efek suara & BGM.
  - *Keuntungan*: Zero latency, tidak butuh kuota API tambahan, bekerja offline untuk audio, dan dapat dihubungkan langsung ke `MediaStreamAudioDestinationNode` untuk digabungkan ke MediaRecorder video stream.
- **Canvas Stream + Audio Destination Recording**:
  - *Keputusan*: `canvas.captureStream(30)` digabungkan dengan `audioDestination.stream` menjadi satu `MediaStream` untuk `MediaRecorder(combinedStream, { mimeType: 'video/webm' })`.
  - *Keuntungan*: Hasil rekaman video mencakup visual yang bergerak sekaligus narasi TTS dan musik/SFX secara sinkron dalam format `.webm` standar.

---

## 4. Technical Architecture & Data Strategy

### System Architecture Diagram

```
┌────────────────────────────────────────────────────────────────────────┐
│                        BROWSER CLIENT (React 19)                       │
│                                                                        │
│  ┌───────────────────────┐         ┌────────────────────────────────┐  │
│  │ Passcode Gate Modal   │         │ 5-Step Animation Wizard State  │  │
│  │ (sessionStorage)      │         │ - Story & Scenes (1, 2, 3)     │  │
│  └──────────┬────────────┘         │ - Canvas & Visual Assets       │  │
│             │                      │ - Motion Presets (Bounce, etc) │  │
│             ▼                      │ - TTS Pitch/Rate & SFX Presets │  │
│  ┌───────────────────────┐         └────────────────┬───────────────┘  │
│  │ HTTP Client (Fetch)   │                          │                  │
│  │ Header: x-passcode    │                          ▼                  │
│  └──────────┬────────────┘         ┌────────────────────────────────┐  │
│             │                      │ Cinema Player & Video Pipeline │  │
│             │                      │ - HTML5 Canvas (60 FPS Motion) │  │
│             │                      │ - Web Speech API (TTS ID)      │  │
│             │                      │ - Web Audio API (SFX + BGM)    │  │
│             │                      │ - MediaRecorder (.webm export) │  │
│             │                      └────────────────────────────────┘  │
└─────────────┼──────────────────────────────────────────────────────────┘
              │ POST /api/generate & /api/generate-image
              │ x-passcode: kelasAI
              ▼
┌────────────────────────────────────────────────────────────────────────┐
│                      BACKEND SERVER (Node.js/Express)                  │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │ Security Gate: Verify x-passcode === MASTER_PASSCODE ("kelasAI") │  │
│  └──────────────────────────────────┬───────────────────────────────┘  │
│                                     ▼                                  │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │ Google GenAI SDK (@google/genai)                                 │  │
│  │ - Story Generation: gemini-3.8-flash with Type.OBJECT schema     │  │
│  │ - Visual Generation: Gemini AI Image / Styled Visuals            │  │
│  └──────────────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────┘
```

### Standalone Export Deliverables (Tersedia untuk Pengajaran Workshop):
1. `api/generate.js`: File serverless proxy murni Vercel dengan handler `req, res`, verifikasi `x-passcode`, dan pemanggilan Gemini API JSON schema.
2. `vercel.json`: Konfigurasi routes dan headers Vercel.
3. `index.html`: Versi standalone single-file mandiri dengan Tailwind CSS CDN, Canvas engine, Web Speech, Web Audio, dan Wizard lengkap.

---

## Rencana Implementasi Bertahap

1. **Konfigurasi Backend & Server Proxy**:
   - Buat server Express `server.ts` dengan endpoint `/api/generate` dan `/api/generate-image`, validasi header `x-passcode`, integrasi `@google/genai` dengan JSON schema untuk 3 adegan anak.
   - Buat file mandiri `api/generate.js` dan `vercel.json` untuk deliverable workshop.
2. **Setup Global Styling & Entry Points**:
   - Konfigurasi `index.html`, `metadata.json`, dan font Google Nunito/Fredoka.
3. **Komponen Inti Studio**:
   - `PasscodeModal`: Gerbang instruktur dengan status session storage.
   - `Step1Story`: Generator cerita AI dengan 4 preset ide lucu, input kustom, dan editor 3 kartu adegan.
   - `Step2Visual`: Studio visual dengan drawing canvas (pensil, kuas, penghapus, stiker emoji), file uploader, dan 1-klik AI image generator.
   - `Step3Motion`: 6 motion presets dengan live preview canvas 60 FPS loop.
   - `Step4Audio`: Web Speech TTS selector, SFX synthesizer, dan BGM synth player.
   - `Step5Cinema`: TV frame cinema player, orchestrator pemutaran adegan 1->2->3, confetti celebration, dan MediaRecorder `.webm` video exporter.
   - `DeliverablesModal`: Penampil file `api/generate.js`, `vercel.json`, dan `index.html` untuk bahan ajar workshop.
4. **Verifikasi & Build**:
   - `compile_applet` dan `lint_applet` untuk memastikan semua modul bebas error dan dev server berjalan lancar pada port 3000.
