const STORAGE_KEY = "literago_ai_interactions_v1";
const DEVICE_KEY = "literago_ai_device_id";

function canUseStorage() {
  return typeof window !== "undefined" && Boolean(window.localStorage);
}

export function getAiDeviceId() {
  if (!canUseStorage()) return "server";
  let id = window.localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = `device-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    window.localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

export function getLocalAiInteractions() {
  if (!canUseStorage()) return [];
  try {
    const data = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export function saveLocalAiInteractions(events = []) {
  if (!canUseStorage()) return [];
  const limited = events
    .filter((event) => event && event.bookId)
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
    .slice(0, 2000);
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(limited));
  return limited;
}

export function recordLocalAiInteraction({ bookId, eventType = "view", context = null, source = "app" }) {
  if (!bookId || !canUseStorage()) return null;
  const event = {
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    deviceId: getAiDeviceId(),
    bookId,
    eventType,
    source,
    context,
    createdAt: Date.now()
  };
  const current = getLocalAiInteractions();
  saveLocalAiInteractions([event, ...current]);
  window.dispatchEvent(new Event("literago:ai-interaction"));
  return event;
}

export function clearLocalAiInteractions() {
  if (!canUseStorage()) return;
  window.localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event("literago:ai-interaction"));
}
