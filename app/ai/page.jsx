"use client";

import { useEffect, useMemo, useState } from "react";
import BookCard from "@/components/BookCard";
import EmptyState from "@/components/EmptyState";
import Icon from "@/components/Icon";
import PageShell from "@/components/PageShell";
import SkeletonGrid from "@/components/SkeletonGrid";
import Toast from "@/components/Toast";
import {
  fetchAiInteractionsDb,
  fetchBooks,
  fetchLibraries,
  fetchWishlistIds,
  getBookStock,
  getSelectedLibraryDb,
  logAiInteractionDb
} from "@/lib/supabase-store";
import {
  clearLocalAiInteractions,
  getAiDeviceId,
  getLocalAiInteractions,
  recordLocalAiInteraction
} from "@/lib/ai-interactions";
import { generateSyntheticInteractions, runDeepLearningRecommendation } from "@/lib/ai-engine";

const initialForm = {
  topic: "generative ai untuk belajar data sains",
  goal: "Kuliah / Tugas",
  level: "Menengah",
  style: "Teknis dan aplikatif",
  type: "Semua",
  category: "Semua",
  notes: "Saya butuh buku yang membantu memahami AI, data, pemrograman, dan penerapannya."
};

const goals = ["Kuliah / Tugas", "Riset / Skripsi", "Upgrade Skill", "Hiburan", "Belajar Dasar"];
const levels = ["Pemula", "Menengah", "Lanjut"];
const styles = ["Ringan dan cepat dibaca", "Teknis dan aplikatif", "Akademik dan mendalam", "Praktis dan ringkas"];

function unique(values) {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function mergeInteractions(localEvents, dbEvents, syntheticEvents, useSynthetic) {
  const events = [...localEvents, ...dbEvents, ...(useSynthetic ? syntheticEvents : [])];
  const seen = new Set();
  return events.filter((event) => {
    const key = event.id || `${event.bookId}-${event.eventType}-${event.createdAt}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return Boolean(event.bookId);
  });
}

function formatCandidate(item, library) {
  const book = item.book;
  return {
    id: book.id,
    title: book.title,
    author: book.author,
    category: book.category,
    type: book.type,
    section: book.section,
    description: book.description || book.synopsis || "",
    localScore: Number(item.score.toFixed(4)),
    localReason: item.reason,
    stock: getBookStock(book, library?.id)
  };
}

function explanationFor(bookId, llmResult) {
  return llmResult?.recommendations?.find((item) => String(item.bookId) === String(bookId)) || null;
}

export default function AiRecommendationPage() {
  const [books, setBooks] = useState([]);
  const [library, setLibrary] = useState(null);
  const [libraries, setLibraries] = useState([]);
  const [wishlistIds, setWishlistIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [toast, setToast] = useState("");
  const [form, setForm] = useState(initialForm);
  const [localEvents, setLocalEvents] = useState([]);
  const [dbEvents, setDbEvents] = useState([]);
  const [useSynthetic, setUseSynthetic] = useState(true);
  const [result, setResult] = useState(null);
  const [llmResult, setLlmResult] = useState(null);
  const [llmEnabled, setLlmEnabled] = useState(null);

  useEffect(() => {
    let mounted = true;

    async function loadPage() {
      const [bookRows, selectedLibrary, libraryRows, wishlistRows, dbInteractionRows] = await Promise.all([
        fetchBooks(),
        getSelectedLibraryDb(),
        fetchLibraries(),
        fetchWishlistIds(),
        fetchAiInteractionsDb()
      ]);

      if (!mounted) return;
      setBooks(bookRows);
      setLibrary(selectedLibrary || libraryRows[0] || null);
      setLibraries(libraryRows);
      setWishlistIds(wishlistRows);
      setDbEvents(dbInteractionRows);
      setLocalEvents(getLocalAiInteractions());
      setLoading(false);
    }

    loadPage();
    function refreshLocalEvents() {
      setLocalEvents(getLocalAiInteractions());
    }
    window.addEventListener("literago:ai-interaction", refreshLocalEvents);
    return () => {
      mounted = false;
      window.removeEventListener("literago:ai-interaction", refreshLocalEvents);
    };
  }, []);

  const categories = useMemo(() => unique(books.map((book) => book.category)), [books]);
  const types = useMemo(() => unique(books.map((book) => book.type)), [books]);
  const syntheticEvents = useMemo(() => generateSyntheticInteractions(books, 1200), [books]);
  const activeEvents = useMemo(
    () => mergeInteractions(localEvents, dbEvents, syntheticEvents, useSynthetic),
    [localEvents, dbEvents, syntheticEvents, useSynthetic]
  );

  function updateForm(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function showToast(message) {
    setToast(message);
    setTimeout(() => setToast(""), 2600);
  }

  async function requestLlmExplanation(output) {
    const candidateBooks = output.recommendations.slice(0, 8).map((item) => formatCandidate(item, library));
    const userHistory = activeEvents.slice(-20).map((event) => ({
      bookId: event.bookId,
      eventType: event.eventType,
      context: event.context ? {
        topic: event.context.topic,
        goal: event.context.goal,
        level: event.context.level,
        style: event.context.style,
        category: event.context.category
      } : null
    }));

    const response = await fetch("/api/literago-llm-recommend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userInput: form, candidateBooks, userHistory })
    });
    const payload = await response.json();
    if (!payload.success) throw new Error(payload.error || "LLM explanation layer belum dapat digunakan.");
    setLlmEnabled(Boolean(payload.llmEnabled));
    setLlmResult(payload.result || null);
    return payload;
  }

  async function handleRecommend(event) {
    event.preventDefault();
    if (!books.length) {
      showToast("Data buku belum tersedia. Pastikan database Supabase sudah terisi.");
      return;
    }

    setProcessing(true);
    setLlmResult(null);
    setLlmEnabled(null);
    await new Promise((resolve) => setTimeout(resolve, 30));

    const output = runDeepLearningRecommendation({
      books,
      form,
      interactions: activeEvents,
      libraryId: library?.id || null,
      limit: 12
    });
    setResult(output);

    output.recommendations.slice(0, 6).forEach((item) => {
      recordLocalAiInteraction({ bookId: item.book.id, eventType: "ai_recommend", context: form, source: "ai-page" });
      logAiInteractionDb({ bookId: item.book.id, eventType: "ai_recommend", context: form, anonymousId: getAiDeviceId() });
    });
    setLocalEvents(getLocalAiInteractions());

    try {
      const payload = await requestLlmExplanation(output);
      showToast(payload.llmEnabled ? "Rekomendasi personal berhasil dibuat." : "Rekomendasi dibuat. Aktifkan OPENROUTER_API_KEY untuk penjelasan LLM.");
    } catch (error) {
      setLlmEnabled(false);
      showToast(error.message || "Rekomendasi dibuat dengan penjelasan lokal.");
    } finally {
      setProcessing(false);
    }
  }

  function handleResetEvents() {
    clearLocalAiInteractions();
    setLocalEvents([]);
    setResult(null);
    setLlmResult(null);
    setLlmEnabled(null);
    showToast("Histori interaksi lokal dihapus.");
  }

  if (loading) {
    return (
      <PageShell>
        <SkeletonGrid title="Menyiapkan AI Buku" count={6} />
      </PageShell>
    );
  }

  return (
    <PageShell>
      <section className="ai-hero">
        <div>
          <span className="kicker">Recommendation Engine + LLM Explanation Layer</span>
          <h1>AI Buku LiteraGo</h1>
          <p>
            Masukkan kebutuhan bacaan kamu. LiteraGo akan memilih kandidat buku dari katalog, lalu AI pustakawan membuat alasan rekomendasi dan strategi membaca yang lebih personal.
          </p>
        </div>
        <div className="ai-hero-card ai-llm-card">
          <strong>AI Pustakawan</strong>
          <span>Ranking buku dihitung oleh mesin rekomendasi LiteraGo. LLM digunakan untuk menjelaskan alasan dan langkah membaca, bukan mengganti sistem ranking utama.</span>
          <small>{llmEnabled === true ? "LLM aktif" : llmEnabled === false ? "Mode rekomendasi lokal" : "Siap membuat rekomendasi"}</small>
        </div>
      </section>

      <section className="ai-grid-layout">
        <form className="ai-panel" onSubmit={handleRecommend}>
          <div className="section-header ai-panel-head">
            <h2>Input Kebutuhan Bacaan</h2>
            <span>personalized recommendation</span>
          </div>

          <label className="form-label">
            Topik / kebutuhan bacaan
            <input
              className="input"
              value={form.topic}
              onChange={(event) => updateForm("topic", event.target.value)}
              placeholder="Contoh: generative AI untuk data sains"
            />
          </label>

          <div className="ai-form-grid">
            <label className="form-label">
              Tujuan
              <select className="input" value={form.goal} onChange={(event) => updateForm("goal", event.target.value)}>
                {goals.map((goal) => <option key={goal}>{goal}</option>)}
              </select>
            </label>
            <label className="form-label">
              Level
              <select className="input" value={form.level} onChange={(event) => updateForm("level", event.target.value)}>
                {levels.map((level) => <option key={level}>{level}</option>)}
              </select>
            </label>
            <label className="form-label">
              Gaya bacaan
              <select className="input" value={form.style} onChange={(event) => updateForm("style", event.target.value)}>
                {styles.map((style) => <option key={style}>{style}</option>)}
              </select>
            </label>
            <label className="form-label">
              Tipe koleksi
              <select className="input" value={form.type} onChange={(event) => updateForm("type", event.target.value)}>
                <option>Semua</option>
                {types.map((type) => <option key={type}>{type}</option>)}
              </select>
            </label>
            <label className="form-label">
              Kategori
              <select className="input" value={form.category} onChange={(event) => updateForm("category", event.target.value)}>
                <option>Semua</option>
                {categories.map((category) => <option key={category}>{category}</option>)}
              </select>
            </label>
          </div>

          <label className="form-label">
            Catatan tambahan
            <textarea
              className="input ai-textarea"
              value={form.notes}
              onChange={(event) => updateForm("notes", event.target.value)}
              placeholder="Contoh: saya butuh buku yang aplikatif, tidak terlalu berat, dan relevan untuk tugas kuliah."
            />
          </label>

          <label className="ai-check-row">
            <input type="checkbox" checked={useSynthetic} onChange={(event) => setUseSynthetic(event.target.checked)} />
            <span>Gunakan data cold-start dari katalog agar rekomendasi tetap relevan ketika histori pengguna belum banyak.</span>
          </label>

          <div className="hero-actions">
            <button className="primary-btn" type="submit" disabled={processing}>
              <Icon name="sparkles" size={16} /> {processing ? "Membuat rekomendasi..." : "Buat Rekomendasi AI"}
            </button>
            <button className="secondary-btn" type="button" onClick={handleResetEvents}>Reset Histori Lokal</button>
          </div>
        </form>

        <aside className="ai-panel ai-metrics-panel">
          <div className="section-header ai-panel-head">
            <h2>Alur AI</h2>
            <span>hybrid system</span>
          </div>
          <div className="ai-step-list">
            <div><strong>1</strong><span>Input kebutuhan pengguna dibaca sebagai profil minat.</span></div>
            <div><strong>2</strong><span>Katalog buku dan histori interaksi dihitung oleh recommendation engine.</span></div>
            <div><strong>3</strong><span>LLM membuat alasan rekomendasi dan strategi membaca.</span></div>
          </div>
          <div className="ai-metric-grid ai-compact-metrics">
            <div className="stat-card"><strong>{books.length}</strong><span>Total koleksi</span></div>
            <div className="stat-card"><strong>{activeEvents.length}</strong><span>Data interaksi</span></div>
            <div className="stat-card"><strong>{result?.recommendations?.length || 0}</strong><span>Kandidat</span></div>
            <div className="stat-card"><strong>{llmEnabled === true ? "Aktif" : llmEnabled === false ? "Lokal" : "-"}</strong><span>LLM layer</span></div>
          </div>
          {llmResult?.summary ? (
            <div className="ai-summary-box">
              <strong>Ringkasan AI</strong>
              <p>{llmResult.summary}</p>
            </div>
          ) : (
            <p className="ai-note">Hasil personal akan muncul setelah rekomendasi dibuat.</p>
          )}
        </aside>
      </section>

      <section className="section-block">
        <div className="section-header">
          <h2>Rekomendasi Buku</h2>
          <span>{result?.recommendations?.length || 0} item</span>
        </div>

        {llmResult?.nextStep ? (
          <div className="ai-next-step">
            <strong>Langkah berikutnya</strong>
            <span>{llmResult.nextStep}</span>
          </div>
        ) : null}

        {result?.recommendations?.length ? (
          <div className="book-grid">
            {result.recommendations.map((item) => {
              const llmItem = explanationFor(item.book.id, llmResult);
              return (
                <div className="ai-result-card" key={item.book.id}>
                  <div className="ai-score-row ai-reason-card">
                    <strong>{llmItem?.title || item.book.title}</strong>
                    <span>{llmItem?.reason || item.reason}</span>
                    {llmItem?.readingStrategy ? <em>{llmItem.readingStrategy}</em> : null}
                  </div>
                  <BookCard
                    book={item.book}
                    library={library}
                    liked={wishlistIds.includes(item.book.id)}
                    onWishlistChange={setWishlistIds}
                    onToast={showToast}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            icon={<Icon name="sparkles" size={24} />}
            title="Belum ada rekomendasi"
            description="Isi kebutuhan bacaan, lalu klik tombol rekomendasi. Buku yang cocok akan muncul bersama alasan personal dari AI pustakawan."
            actionHref="/kategori"
            actionLabel="Lihat koleksi dulu"
          />
        )}
      </section>

      <Toast message={toast} />
    </PageShell>
  );
}
