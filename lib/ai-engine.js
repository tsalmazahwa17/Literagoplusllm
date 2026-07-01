const STOP_WORDS = new Set([
  "dan", "atau", "yang", "untuk", "dengan", "dari", "pada", "dalam", "ke", "di", "ini", "itu", "buku", "item",
  "the", "and", "for", "with", "from", "this", "that", "book", "learn", "study"
]);

const EVENT_WEIGHTS = {
  view: 0.35,
  click: 0.55,
  ai_open: 0.6,
  ai_recommend: 0.75,
  wishlist: 0.85,
  cart: 1,
  borrow: 1
};

const PERSONAS = [
  {
    id: "data-science",
    topic: "data sains artificial intelligence machine learning deep learning statistik python analisis data generative ai",
    goal: "Kuliah / Tugas",
    level: "Menengah",
    style: "Teknis dan aplikatif",
    categoryBoost: ["Teknologi", "Komputer", "Sains", "Pendidikan"],
    keywordBoost: ["data", "ai", "machine", "learning", "python", "statistik", "algoritma", "digital"]
  },
  {
    id: "research",
    topic: "metodologi penelitian jurnal skripsi akademik referensi ilmiah literatur teori",
    goal: "Riset / Skripsi",
    level: "Lanjut",
    style: "Akademik dan mendalam",
    categoryBoost: ["Pendidikan", "Sosial", "Sains", "Referensi"],
    keywordBoost: ["penelitian", "metode", "jurnal", "teori", "ilmiah", "analisis"]
  },
  {
    id: "career-skill",
    topic: "karier bisnis komunikasi kepemimpinan produktivitas manajemen entrepreneurship",
    goal: "Upgrade Skill",
    level: "Menengah",
    style: "Praktis dan ringkas",
    categoryBoost: ["Bisnis", "Manajemen", "Komunikasi", "Pengembangan Diri"],
    keywordBoost: ["bisnis", "manajemen", "komunikasi", "karier", "skill", "usaha"]
  },
  {
    id: "light-reading",
    topic: "novel cerita fiksi komik hiburan inspiratif ringan populer",
    goal: "Hiburan",
    level: "Pemula",
    style: "Ringan dan cepat dibaca",
    categoryBoost: ["Novel", "Komik", "Fiksi", "Sastra"],
    keywordBoost: ["novel", "cerita", "komik", "fiksi", "kisah", "cinta"]
  },
  {
    id: "school-learning",
    topic: "pelajaran sekolah dasar menengah ensiklopedia pengetahuan umum anak remaja",
    goal: "Belajar Dasar",
    level: "Pemula",
    style: "Bertahap dan mudah",
    categoryBoost: ["Pendidikan", "Anak", "Ensiklopedia", "Umum"],
    keywordBoost: ["belajar", "sekolah", "dasar", "anak", "pengetahuan", "ensiklopedia"]
  }
];

function seededRandom(seed) {
  let value = seed % 2147483647;
  if (value <= 0) value += 2147483646;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

function sigmoid(value) {
  if (value < -30) return 0;
  if (value > 30) return 1;
  return 1 / (1 + Math.exp(-value));
}

function relu(value) {
  return value > 0 ? value : 0;
}

function reluDerivative(value) {
  return value > 0 ? 1 : 0;
}

function clamp(value, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value));
}

export function tokenize(value = "") {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9\u00C0-\u024F\u1E00-\u1EFF\s-]/gi, " ")
    .split(/\s+/)
    .map((word) => word.trim())
    .filter((word) => word.length > 2 && !STOP_WORDS.has(word));
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function numberOrZero(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function normalizeText(value = "") {
  return String(value || "").toLowerCase();
}

function safeBookText(book) {
  return [
    book.title,
    book.author,
    book.publisher,
    book.category,
    book.type,
    book.section,
    book.description,
    book.synopsis,
    ...(Array.isArray(book.tags) ? book.tags : [])
  ].join(" ");
}

export function createAiContext({ topic, goal, level, style, type, category, notes }) {
  const text = [topic, goal, level, style, type, category, notes].join(" ");
  return {
    topic: topic?.trim() || "rekomendasi bacaan",
    goal: goal || "Kuliah / Tugas",
    level: level || "Menengah",
    style: style || "Teknis dan aplikatif",
    type: type || "Semua",
    category: category || "Semua",
    notes: notes?.trim() || "",
    tokens: tokenize(text)
  };
}

export function buildFeatureSpace(books = [], contexts = []) {
  const tokenCount = new Map();
  books.forEach((book) => {
    tokenize(safeBookText(book)).forEach((token) => tokenCount.set(token, (tokenCount.get(token) || 0) + 1));
  });
  contexts.forEach((context) => {
    tokenize([context.topic, context.notes, context.goal, context.level, context.style].join(" ")).forEach((token) => {
      tokenCount.set(token, (tokenCount.get(token) || 0) + 4);
    });
  });

  const vocabulary = [...tokenCount.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 96)
    .map(([token]) => token);

  const categories = unique(books.map((book) => book.category)).slice(0, 32);
  const types = unique(books.map((book) => book.type)).slice(0, 8);
  const sections = unique(books.map((book) => book.section)).slice(0, 20);

  return { vocabulary, categories, types, sections };
}

function binaryVector(keys, activeValue) {
  const normalized = normalizeText(activeValue);
  return keys.map((item) => (normalizeText(item) === normalized ? 1 : 0));
}

function tokenVector(vocabulary, tokens) {
  const tokenSet = new Set(tokens);
  return vocabulary.map((token) => (tokenSet.has(token) ? 1 : 0));
}

function countBookStock(book, libraryId) {
  if (!book) return 0;
  if (libraryId && book.libraryStocks && book.libraryStocks[libraryId] !== undefined) {
    return numberOrZero(book.libraryStocks[libraryId]);
  }
  const stockValues = Object.values(book.libraryStocks || {});
  if (stockValues.length) return stockValues.reduce((total, value) => total + numberOrZero(value), 0);
  return numberOrZero(book.stock);
}

export function vectorizeContext(context, space) {
  const tokens = context.tokens || tokenize([context.topic, context.notes, context.goal, context.level, context.style].join(" "));
  const goals = ["Kuliah / Tugas", "Riset / Skripsi", "Upgrade Skill", "Hiburan", "Belajar Dasar"];
  const levels = ["Pemula", "Menengah", "Lanjut"];
  const styles = ["Ringan dan cepat dibaca", "Teknis dan aplikatif", "Akademik dan mendalam", "Praktis dan ringkas"];

  return [
    ...tokenVector(space.vocabulary, tokens),
    ...binaryVector(goals, context.goal),
    ...binaryVector(levels, context.level),
    ...binaryVector(styles, context.style),
    context.type && context.type !== "Semua" ? 1 : 0,
    context.category && context.category !== "Semua" ? 1 : 0,
    clamp(tokens.length / 24)
  ];
}

export function vectorizeBook(book, space, libraryId) {
  const tokens = tokenize(safeBookText(book));
  const stock = countBookStock(book, libraryId);
  const year = numberOrZero(book.year);
  const currentYear = new Date().getFullYear();
  const recency = year ? clamp((year - 1980) / Math.max(currentYear - 1980, 1)) : 0.35;
  const pages = numberOrZero(book.pages);
  const price = numberOrZero(book.price);

  return [
    ...tokenVector(space.vocabulary, tokens),
    ...binaryVector(space.categories, book.category),
    ...binaryVector(space.types, book.type),
    ...binaryVector(space.sections, book.section),
    clamp(stock / 10),
    stock > 0 ? 1 : 0,
    recency,
    clamp(pages / 800),
    clamp(price / 50000)
  ];
}

function cosineSimilarity(a, b) {
  const length = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < length; index += 1) {
    dot += a[index] * b[index];
    normA += a[index] * a[index];
    normB += b[index] * b[index];
  }
  if (!normA || !normB) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function scoreSemanticFit(context, book, space, libraryId) {
  const contextTokens = context.tokens || tokenize(context.topic);
  const bookTokens = tokenize(safeBookText(book));
  const contextSet = new Set(contextTokens);
  const bookSet = new Set(bookTokens);
  const overlap = [...contextSet].filter((token) => bookSet.has(token)).length;
  const overlapScore = contextSet.size ? overlap / contextSet.size : 0;

  const contextVector = tokenVector(space.vocabulary, contextTokens);
  const bookVector = tokenVector(space.vocabulary, bookTokens);
  let score = cosineSimilarity(contextVector, bookVector) * 0.45 + overlapScore * 0.35;

  if (context.type !== "Semua" && normalizeText(context.type) === normalizeText(book.type)) score += 0.12;
  if (context.category !== "Semua" && normalizeText(context.category) === normalizeText(book.category)) score += 0.16;
  if (countBookStock(book, libraryId) > 0) score += 0.08;

  return clamp(score);
}

function personaToContext(persona) {
  return createAiContext({
    topic: persona.topic,
    goal: persona.goal,
    level: persona.level,
    style: persona.style,
    type: "Semua",
    category: "Semua",
    notes: persona.keywordBoost.join(" ")
  });
}

function labelFromPersona(persona, book, space, libraryId) {
  const context = personaToContext(persona);
  const text = normalizeText(safeBookText(book));
  let score = scoreSemanticFit(context, book, space, libraryId);

  if (persona.categoryBoost.some((category) => normalizeText(category) === normalizeText(book.category))) score += 0.24;
  persona.keywordBoost.forEach((keyword) => {
    if (text.includes(normalizeText(keyword))) score += 0.07;
  });

  if (persona.goal === "Hiburan" && ["Novel", "Komik", "Fiksi", "Sastra"].some((word) => normalizeText(book.category).includes(normalizeText(word)))) score += 0.18;
  if (persona.goal === "Kuliah / Tugas" && ["Teknologi", "Pendidikan", "Sains", "Komputer"].some((word) => normalizeText(book.category).includes(normalizeText(word)))) score += 0.18;
  if (countBookStock(book, libraryId) <= 0) score -= 0.08;

  return clamp(score);
}

function interactionScore(book, interactions = []) {
  const related = interactions.filter((item) => String(item.bookId) === String(book.id));
  if (!related.length) return 0;
  const score = related.reduce((total, item) => total + (EVENT_WEIGHTS[item.eventType] || 0.3), 0);
  return clamp(score / Math.max(related.length, 1));
}

function makeInput(context, book, space, libraryId) {
  return [...vectorizeContext(context, space), ...vectorizeBook(book, space, libraryId)];
}

function makeNetwork(inputSize, hiddenSize, seed = 142857) {
  const random = seededRandom(seed);
  const w1 = Array.from({ length: hiddenSize }, () => Array.from({ length: inputSize }, () => (random() - 0.5) * 0.22));
  const b1 = Array.from({ length: hiddenSize }, () => 0);
  const w2 = Array.from({ length: hiddenSize }, () => (random() - 0.5) * 0.22);
  let b2 = 0;

  return { inputSize, hiddenSize, w1, b1, w2, b2 };
}

function forward(model, input) {
  const z1 = Array.from({ length: model.hiddenSize }, (_, hiddenIndex) => {
    let sum = model.b1[hiddenIndex];
    for (let inputIndex = 0; inputIndex < model.inputSize; inputIndex += 1) {
      sum += model.w1[hiddenIndex][inputIndex] * input[inputIndex];
    }
    return sum;
  });
  const h1 = z1.map(relu);
  let z2 = model.b2;
  for (let hiddenIndex = 0; hiddenIndex < model.hiddenSize; hiddenIndex += 1) {
    z2 += model.w2[hiddenIndex] * h1[hiddenIndex];
  }
  const output = sigmoid(z2);
  return { z1, h1, output };
}

function trainNetwork(samples, options = {}) {
  const inputSize = samples[0]?.input?.length || 1;
  const epochs = options.epochs || 70;
  const learningRate = options.learningRate || 0.028;
  const hiddenSize = Math.max(12, Math.min(48, Math.floor(inputSize * 0.32)));
  const model = makeNetwork(inputSize, hiddenSize, options.seed || 142857);
  const history = [];

  for (let epoch = 0; epoch < epochs; epoch += 1) {
    let loss = 0;
    let correct = 0;
    for (const sample of samples) {
      const input = sample.input;
      const target = sample.label;
      const result = forward(model, input);
      const prediction = result.output;
      loss += -(target * Math.log(prediction + 1e-9) + (1 - target) * Math.log(1 - prediction + 1e-9));
      if ((prediction >= 0.5 && target >= 0.5) || (prediction < 0.5 && target < 0.5)) correct += 1;

      const dz2 = prediction - target;
      const oldW2 = [...model.w2];
      for (let hiddenIndex = 0; hiddenIndex < model.hiddenSize; hiddenIndex += 1) {
        model.w2[hiddenIndex] -= learningRate * dz2 * result.h1[hiddenIndex];
      }
      model.b2 -= learningRate * dz2;

      for (let hiddenIndex = 0; hiddenIndex < model.hiddenSize; hiddenIndex += 1) {
        const dz1 = dz2 * oldW2[hiddenIndex] * reluDerivative(result.z1[hiddenIndex]);
        for (let inputIndex = 0; inputIndex < model.inputSize; inputIndex += 1) {
          model.w1[hiddenIndex][inputIndex] -= learningRate * dz1 * input[inputIndex];
        }
        model.b1[hiddenIndex] -= learningRate * dz1;
      }
    }

    if (epoch === 0 || epoch === epochs - 1 || (epoch + 1) % 10 === 0) {
      history.push({
        epoch: epoch + 1,
        loss: Number((loss / samples.length).toFixed(4)),
        accuracy: Number((correct / samples.length).toFixed(4))
      });
    }
  }

  return { model, history };
}

function createNegativeContext(persona) {
  const alternatives = PERSONAS.filter((item) => item.id !== persona.id);
  return personaToContext(alternatives[Math.abs(persona.id.length * 7) % alternatives.length]);
}

function buildTrainingSamples({ books, context, space, interactions = [], libraryId }) {
  const samples = [];

  for (const book of books) {
    const fit = scoreSemanticFit(context, book, space, libraryId);
    const behavior = interactionScore(book, interactions);
    const label = clamp(fit * 0.72 + behavior * 0.28);
    samples.push({ input: makeInput(context, book, space, libraryId), label: label >= 0.5 ? 1 : 0 });

    PERSONAS.forEach((persona) => {
      const personaContext = personaToContext(persona);
      const personaLabel = labelFromPersona(persona, book, space, libraryId);
      samples.push({ input: makeInput(personaContext, book, space, libraryId), label: personaLabel >= 0.52 ? 1 : 0 });

      const negativeContext = createNegativeContext(persona);
      samples.push({ input: makeInput(negativeContext, book, space, libraryId), label: personaLabel < 0.38 ? 1 : 0 });
    });
  }

  interactions.forEach((event) => {
    const book = books.find((item) => String(item.id) === String(event.bookId));
    if (!book) return;
    const eventContext = createAiContext({
      topic: event.context?.topic || context.topic,
      goal: event.context?.goal || context.goal,
      level: event.context?.level || context.level,
      style: event.context?.style || context.style,
      type: event.context?.type || context.type,
      category: event.context?.category || context.category,
      notes: event.context?.notes || context.notes
    });
    const weight = EVENT_WEIGHTS[event.eventType] || 0.4;
    samples.push({ input: makeInput(eventContext, book, space, libraryId), label: weight >= 0.55 ? 1 : 0 });
  });

  return samples;
}

function topMatchingTokens(context, book) {
  const contextSet = new Set(context.tokens || tokenize(context.topic));
  const bookSet = new Set(tokenize(safeBookText(book)));
  return [...contextSet].filter((token) => bookSet.has(token)).slice(0, 4);
}

function buildReason({ context, book, neuralScore, semanticScore, behaviorScore, libraryId }) {
  const reasons = [];
  const matches = topMatchingTokens(context, book);
  if (matches.length) reasons.push(`cocok dengan kata kunci: ${matches.join(", ")}`);
  if (context.category !== "Semua" && normalizeText(context.category) === normalizeText(book.category)) reasons.push(`kategori sesuai: ${book.category}`);
  if (context.type !== "Semua" && normalizeText(context.type) === normalizeText(book.type)) reasons.push(`tipe koleksi sesuai: ${book.type}`);
  if (semanticScore >= 0.42) reasons.push("kedekatan semantik tinggi terhadap kebutuhan pengguna");
  if (behaviorScore >= 0.55) reasons.push("diperkuat dari histori interaksi pengguna");
  if (countBookStock(book, libraryId) > 0) reasons.push("stok tersedia di perpustakaan aktif");
  if (reasons.length === 0) reasons.push("dipilih karena profil fiturnya paling dekat dibanding koleksi lain");

  return `Cocok karena ${reasons.slice(0, 3).join("; ")}.`;
}

export function runDeepLearningRecommendation({ books = [], form = {}, interactions = [], libraryId = null, limit = 12 }) {
  if (!books.length) {
    return {
      recommendations: [],
      metrics: { sampleCount: 0, interactionCount: interactions.length, finalLoss: 0, finalAccuracy: 0, epochs: 0, inputFeatures: 0 },
      trainingHistory: [],
      datasetPreview: []
    };
  }

  const context = createAiContext(form);
  const personaContexts = PERSONAS.map(personaToContext);
  const space = buildFeatureSpace(books, [context, ...personaContexts]);
  const samples = buildTrainingSamples({ books, context, space, interactions, libraryId });
  const { model, history } = trainNetwork(samples, { epochs: 70, learningRate: 0.028 });
  const final = history[history.length - 1] || { loss: 0, accuracy: 0 };

  const recommendations = books
    .map((book) => {
      const input = makeInput(context, book, space, libraryId);
      const neuralScore = forward(model, input).output;
      const semanticScore = scoreSemanticFit(context, book, space, libraryId);
      const behaviorScore = interactionScore(book, interactions);
      const availabilityBoost = countBookStock(book, libraryId) > 0 ? 0.05 : -0.08;
      const finalScore = clamp(neuralScore * 0.72 + semanticScore * 0.2 + behaviorScore * 0.08 + availabilityBoost);
      return {
        book,
        score: finalScore,
        neuralScore,
        semanticScore,
        behaviorScore,
        reason: buildReason({ context, book, neuralScore: finalScore, semanticScore, behaviorScore, libraryId })
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return {
    recommendations,
    metrics: {
      sampleCount: samples.length,
      interactionCount: interactions.length,
      finalLoss: final.loss,
      finalAccuracy: final.accuracy,
      epochs: 70,
      inputFeatures: samples[0]?.input?.length || 0,
      vocabularySize: space.vocabulary.length,
      bookCount: books.length
    },
    trainingHistory: history,
    datasetPreview: samples.slice(0, 8).map((sample, index) => ({
      no: index + 1,
      label: sample.label,
      featureLength: sample.input.length,
      activeFeatures: sample.input.filter((value) => value > 0).length
    })),
    featureSpace: space
  };
}

export function generateSyntheticInteractions(books = [], count = 1200) {
  if (!books.length) return [];
  const interactions = [];
  const eventTypes = ["view", "click", "ai_open", "wishlist", "cart"];
  const personas = PERSONAS.map(personaToContext);
  const space = buildFeatureSpace(books, personas);
  const random = seededRandom(7312026);

  for (let index = 0; index < count; index += 1) {
    const persona = personas[Math.floor(random() * personas.length)];
    const candidates = books
      .map((book) => ({ book, score: scoreSemanticFit(persona, book, space, null) + random() * 0.28 }))
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.max(3, Math.ceil(books.length * 0.25)));
    const selected = candidates[Math.floor(random() * candidates.length)]?.book || books[Math.floor(random() * books.length)];
    const weightedIndex = Math.min(eventTypes.length - 1, Math.floor(Math.pow(random(), 0.72) * eventTypes.length));
    interactions.push({
      id: `synthetic-${index}`,
      bookId: selected.id,
      eventType: eventTypes[weightedIndex],
      context: persona,
      createdAt: Date.now() - index * 930000
    });
  }

  return interactions;
}
