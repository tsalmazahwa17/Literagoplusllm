# LiteraGo AI Buku - Recommendation Engine + LLM Explanation Layer

Dokumen ini menjelaskan fitur AI Buku pada LiteraGo setelah revisi. Fitur ini dirancang sebagai sistem rekomendasi hybrid, bukan sekadar filter katalog dan bukan sekadar menempel jawaban LLM.

## Posisi fitur

Fitur utama berada di route:

```txt
/ai
```

Konsep utamanya:

```txt
Input user
→ recommendation engine LiteraGo
→ kandidat buku teratas
→ LLM explanation layer
→ alasan rekomendasi + strategi membaca
→ BookCard + wishlist + keranjang
```

## 1. Recommendation Engine

File utama:

```txt
lib/ai-engine.js
```

Recommendation engine bertugas memilih buku dari database LiteraGo. Sistem menggunakan:

- input topik dan kebutuhan bacaan pengguna;
- tujuan membaca;
- level pengguna;
- gaya bacaan;
- kategori dan tipe koleksi;
- metadata buku;
- stok perpustakaan aktif;
- histori interaksi pengguna seperti view, click, wishlist, cart, borrow, dan ai_recommend.

Data tersebut diubah menjadi vektor fitur, lalu diproses dengan neural scoring sederhana berbasis JavaScript. Output tahap ini adalah ranking kandidat buku.

## 2. LLM Explanation Layer

File utama:

```txt
app/api/literago-llm-recommend/route.js
```

LLM tidak menggantikan recommendation engine. LLM hanya membaca kandidat buku yang sudah dipilih oleh sistem lokal dan menghasilkan:

- ringkasan kebutuhan pengguna;
- alasan personal mengapa buku cocok;
- strategi membaca;
- saran langkah berikutnya.

Dengan desain ini, LLM berfungsi sebagai lapisan generatif untuk penjelasan rekomendasi. Sistem tetap melarang LLM merekomendasikan buku di luar kandidat dari database.

## 3. Kenapa ini masuk Generative AI

LiteraGo tidak diklaim sebagai Generative AI murni untuk proses ranking. Yang termasuk Generative AI adalah lapisan penjelasannya, karena LLM menghasilkan konten baru berupa alasan rekomendasi, strategi membaca, dan ringkasan personal berdasarkan input user dan kandidat buku.

Klaim akademik yang tepat:

> LiteraGo mengimplementasikan sistem rekomendasi hybrid yang menggabungkan recommendation engine berbasis input pengguna dan histori interaksi dengan LLM explanation layer. Recommendation engine bertugas memilih dan meranking kandidat buku, sedangkan LLM digunakan untuk menghasilkan penjelasan rekomendasi secara generatif agar hasil lebih mudah dipahami pengguna.

## 4. Dataset dan feedback loop

Dataset rekomendasi berasal dari:

1. Katalog buku LiteraGo.
2. Histori interaksi lokal browser.
3. Tabel Supabase `ai_interactions`.
4. Cold-start controlled dataset dari katalog agar rekomendasi tetap bisa berjalan pada pengguna baru.

Interaksi lokal disimpan melalui:

```txt
lib/ai-interactions.js
```

Interaksi database disimpan ke:

```txt
public.ai_interactions
```

## 5. API dan environment variable

LLM memakai API route server-side:

```txt
/api/literago-llm-recommend
```

Environment variable yang dibutuhkan:

```env
OPENROUTER_API_KEY=your-openrouter-api-key
OPENROUTER_MODEL=google/gemini-2.0-flash-001
OPENROUTER_SITE_URL=https://your-vercel-domain.vercel.app
```

Jangan memakai `NEXT_PUBLIC_OPENROUTER_API_KEY`, karena itu akan membocorkan API key ke browser.

## 6. Integrasi ke sistem LiteraGo lama

Hasil rekomendasi tetap memakai komponen dan alur lama:

- data buku dari Supabase;
- perpustakaan aktif;
- stok buku;
- BookCard;
- wishlist;
- keranjang;
- halaman kategori;
- histori interaksi pengguna.

## 7. Batasan sistem

- Sistem ini belum melatih LLM sendiri dari nol.
- LLM digunakan sebagai explanation layer, bukan ranking utama.
- Recommendation engine lokal sudah memilih kandidat buku sebelum dikirim ke LLM.
- Jika API key belum aktif, sistem tetap berjalan dengan fallback penjelasan lokal.
