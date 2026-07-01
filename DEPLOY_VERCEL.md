# Panduan Deploy LiteraGo AI ke GitHub dan Vercel

## 1. Upload ke GitHub

Jalankan dari folder project:

```bash
git init
git add .
git commit -m "add literago hybrid ai recommendation"
git branch -M main
git remote add origin https://github.com/USERNAME/NAMA-REPO.git
git push -u origin main
```

Jangan push `.env.local`, `node_modules`, `.next`, atau `.vercel`.

## 2. Buat project Vercel

1. Masuk ke Vercel.
2. Pilih **Add New Project**.
3. Import repository GitHub.
4. Framework akan otomatis terbaca sebagai **Next.js**.
5. Build command biarkan default:

```bash
npm run build
```

## 3. Environment Variables

Tambahkan environment variables berikut di Vercel:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
OPENROUTER_API_KEY=your-openrouter-api-key
OPENROUTER_MODEL=google/gemini-2.0-flash-001
OPENROUTER_SITE_URL=https://your-vercel-domain.vercel.app
```

Catatan penting:

- `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` boleh dibaca frontend.
- `OPENROUTER_API_KEY` harus server-side. Jangan pakai prefix `NEXT_PUBLIC_`.
- Jika `OPENROUTER_API_KEY` belum diisi, halaman `/ai` tetap berjalan dengan recommendation engine lokal, tetapi penjelasan LLM akan memakai fallback lokal.

## 4. Database Supabase

Jalankan SQL berikut melalui Supabase SQL Editor:

```txt
database/literago.sql
```

File ini sudah berisi tabel utama LiteraGo, termasuk:

- `books`
- `libraries`
- `library_books`
- `profiles`
- `wishlist`
- `cart_items`
- `borrowings`
- `notifications`
- `checkout_sessions`
- `ai_interactions`
- RLS policies
- seed data koleksi dan perpustakaan

## 5. Redirect URL Supabase

Tambahkan URL berikut di Supabase Auth Redirect URLs:

```txt
https://domain-vercel-kamu.vercel.app/auth/callback
https://domain-vercel-kamu.vercel.app/reset-password
https://domain-vercel-kamu.vercel.app/**
```

Untuk lokal:

```txt
http://localhost:3000/auth/callback
http://localhost:3000/reset-password
http://localhost:3000/**
```

## 6. Cek setelah deploy

Buka route berikut:

```txt
/
/home
/ai
/kategori
/cart
```

Di `/ai`, klik **Buat Rekomendasi AI**. Hasil yang benar:

1. Buku muncul berdasarkan ranking recommendation engine.
2. Ringkasan AI dan alasan personal muncul jika `OPENROUTER_API_KEY` aktif.
3. Wishlist dan keranjang tetap terhubung dengan sistem LiteraGo lama.

## 7. Klaim akademik yang aman

LiteraGo menggunakan pendekatan hybrid:

```txt
Recommendation Engine + LLM Explanation Layer
```

Recommendation engine tetap memilih dan meranking buku dari data katalog, input pengguna, stok, dan histori interaksi. LLM hanya digunakan untuk menghasilkan penjelasan personal dan strategi membaca. Dengan begitu, fitur AI tidak sekadar menempel API, tetapi tetap memiliki sistem rekomendasi buatan sendiri.


## Jika koleksi masih tampil 70

Itu berarti Supabase masih memakai seed database lama. Jalankan `database/extend_books_200.sql` di Supabase SQL Editor. File ini aman untuk database yang sudah digunakan karena hanya menambahkan koleksi baru dan stok, tanpa menghapus data user, wishlist, cart, atau peminjaman.
