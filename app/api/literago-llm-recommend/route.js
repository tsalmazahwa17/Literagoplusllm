import { NextResponse } from "next/server";

function cleanText(value = "") {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function safeBookPayload(book = {}) {
  return {
    id: String(book.id || ""),
    title: cleanText(book.title),
    author: cleanText(book.author),
    category: cleanText(book.category),
    type: cleanText(book.type),
    section: cleanText(book.section),
    description: cleanText(book.description || book.synopsis).slice(0, 420),
    localScore: Number(book.localScore || book.score || 0),
    localReason: cleanText(book.localReason || book.reason).slice(0, 260)
  };
}

function extractJson(content = "") {
  const raw = String(content || "").trim();
  if (!raw) return null;

  const withoutFence = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();

  try {
    return JSON.parse(withoutFence);
  } catch {
    const first = withoutFence.indexOf("{");
    const last = withoutFence.lastIndexOf("}");
    if (first >= 0 && last > first) {
      try {
        return JSON.parse(withoutFence.slice(first, last + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function normalizeLlmResult(parsed, candidateBooks) {
  const allowed = new Map(candidateBooks.map((book) => [String(book.id), book]));
  const rawItems = Array.isArray(parsed?.recommendations) ? parsed.recommendations : [];
  const recommendations = rawItems
    .map((item, index) => {
      const bookId = String(item.book_id || item.bookId || item.id || "");
      const book = allowed.get(bookId);
      if (!book) return null;
      return {
        bookId,
        priority: Number(item.priority || index + 1),
        title: cleanText(item.title || book.title),
        reason: cleanText(item.reason || book.localReason || "Buku ini relevan dengan kebutuhan bacaan pengguna."),
        readingStrategy: cleanText(item.reading_strategy || item.readingStrategy || "Baca bagian pengantar terlebih dahulu, lalu lanjutkan ke bagian yang sesuai dengan tujuan belajar."),
        confidenceNote: cleanText(item.confidence_note || item.confidenceNote || "Rekomendasi dipilih dari kandidat yang sudah diranking oleh mesin rekomendasi LiteraGo.")
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.priority - b.priority);

  return {
    summary: cleanText(parsed?.summary || "AI menganalisis kebutuhan bacaan pengguna dan kandidat buku dari LiteraGo."),
    recommendations,
    nextStep: cleanText(parsed?.next_step || parsed?.nextStep || "Pilih satu buku dengan prioritas tertinggi, lalu simpan ke wishlist atau keranjang."),
    generated: recommendations.length > 0
  };
}

function localFallback(candidateBooks, message = "LLM belum aktif. Isi OPENROUTER_API_KEY di Vercel untuk mengaktifkan penjelasan generatif.") {
  return {
    success: true,
    llmEnabled: false,
    message,
    result: {
      summary: "Rekomendasi ditampilkan dari ranking lokal LiteraGo. Lapisan LLM belum aktif pada deployment ini.",
      recommendations: candidateBooks.slice(0, 6).map((book, index) => ({
        bookId: String(book.id),
        priority: index + 1,
        title: book.title,
        reason: book.localReason || "Buku ini memiliki kecocokan paling tinggi dengan kebutuhan bacaan yang diinputkan.",
        readingStrategy: "Mulai dari bagian awal untuk memahami konteks, lalu tandai bagian yang paling relevan dengan tujuan membaca.",
        confidenceNote: "Berdasarkan ranking recommendation engine LiteraGo."
      })),
      nextStep: "Tambahkan buku yang paling relevan ke wishlist atau keranjang.",
      generated: false
    }
  };
}

export async function POST(req) {
  try {
    const apiKey = process.env.OPENROUTER_API_KEY;
    const model = process.env.OPENROUTER_MODEL || "google/gemini-2.0-flash-001";
    const body = await req.json();
    const userInput = body?.userInput || {};
    const userHistory = Array.isArray(body?.userHistory) ? body.userHistory.slice(-20) : [];
    const candidateBooks = Array.isArray(body?.candidateBooks)
      ? body.candidateBooks.map(safeBookPayload).filter((book) => book.id && book.title).slice(0, 8)
      : [];

    if (!candidateBooks.length) {
      return NextResponse.json({ success: false, error: "Kandidat buku tidak tersedia." }, { status: 400 });
    }

    if (!apiKey) {
      return NextResponse.json(localFallback(candidateBooks));
    }

    const prompt = `
Kamu adalah AI pustakawan digital pada aplikasi LiteraGo.

Konteks sistem:
- Recommendation engine LiteraGo sudah memilih kandidat buku berdasarkan input pengguna, metadata buku, stok, dan histori interaksi.
- Tugas LLM hanya sebagai explanation layer: membuat alasan personal, strategi membaca, dan ringkasan kebutuhan.
- Jangan menambahkan judul buku di luar daftar kandidat.
- Jangan menyebut skor neural, training log, API, atau detail teknis internal kepada pengguna.
- Gunakan bahasa Indonesia yang jelas, natural, dan singkat.

Input pengguna:
${JSON.stringify(userInput, null, 2)}

Ringkasan histori interaksi:
${JSON.stringify(userHistory, null, 2)}

Kandidat buku dari recommendation engine:
${JSON.stringify(candidateBooks, null, 2)}

Keluarkan JSON valid saja dengan struktur berikut:
{
  "summary": "ringkasan kebutuhan pengguna dalam 1 kalimat",
  "recommendations": [
    {
      "book_id": "id buku dari kandidat",
      "title": "judul buku",
      "priority": 1,
      "reason": "alasan personal 1-2 kalimat",
      "reading_strategy": "cara membaca yang disarankan 1 kalimat",
      "confidence_note": "catatan singkat berbasis kecocokan kebutuhan"
    }
  ],
  "next_step": "saran langkah berikutnya"
}`;

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.OPENROUTER_SITE_URL || process.env.VERCEL_URL || "https://literago.vercel.app",
        "X-Title": "LiteraGo AI Recommendation"
      },
      body: JSON.stringify({
        model,
        temperature: 0.35,
        messages: [
          {
            role: "system",
            content: "Kamu adalah AI pustakawan digital. Jawab hanya dalam JSON valid dan jangan menambah buku di luar kandidat."
          },
          { role: "user", content: prompt }
        ]
      })
    });

    const data = await response.json();
    if (!response.ok) {
      return NextResponse.json(localFallback(candidateBooks, data?.error?.message || "LLM belum dapat diakses."));
    }

    const content = data?.choices?.[0]?.message?.content || "";
    const parsed = extractJson(content);
    if (!parsed) {
      return NextResponse.json(localFallback(candidateBooks, "Output LLM tidak berbentuk JSON valid, sehingga sistem memakai penjelasan lokal."));
    }

    return NextResponse.json({
      success: true,
      llmEnabled: true,
      model,
      result: normalizeLlmResult(parsed, candidateBooks)
    });
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message || "Terjadi kesalahan pada LLM explanation layer." }, { status: 500 });
  }
}
