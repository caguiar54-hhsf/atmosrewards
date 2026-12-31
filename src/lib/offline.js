// Keeps a copy of your data on this device, so trips still open without internet. Reading works
// offline; saving doesn't, so nothing here can overwrite something newer in your account.
const LAST_USER = "atmos-last-user";
const PREFIX = "atmos-saved:";
const TIMEOUT = 5000;

const store = {
  get(key) {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // full or private browsing: the app just won't open offline
    }
  },
};

export const lastUser = () => store.get(LAST_USER);
export const rememberUser = ({ id, email, user_metadata }) => store.set(LAST_USER, { id, email, user_metadata });
export function forgetAll() {
  try {
    Object.keys(localStorage)
      .filter((k) => k === LAST_USER || k.startsWith(PREFIX))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    // nothing was kept
  }
}
// Supabase keeps its own sign-in on the device and removes it when you sign out.
export function hasSignIn() {
  try {
    return Object.keys(localStorage).some((k) => /^sb-.*-auth-token$/.test(k));
  } catch {
    return false;
  }
}

const slot = (userId, key) => `${PREFIX}${userId}:${key}`;
// { v: the value, or null when the account has none, at: when it was last read from the account }
export const savedCopy = (userId, key) => store.get(slot(userId, key));
export const keepCopy = (userId, key, v) => store.set(slot(userId, key), { v, at: Date.now() });

export const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;
// Plane and hotel Wi-Fi can look connected and never answer.
// `start` gets a signal, so a request that's given up on is really dropped and doesn't hold up the
// next ones. Right after one goes unanswered, the others don't wait as long.
let lastSilence = 0;
export const within = (start) =>
  new Promise((resolve, reject) => {
    const stop = new AbortController();
    const timer = setTimeout(
      () => {
        lastSilence = Date.now();
        stop.abort();
        reject(new Error("No answer"));
      },
      Date.now() - lastSilence < 15000 ? 1500 : TIMEOUT
    );
    start(stop.signal).then(resolve, reject).finally(() => clearTimeout(timer));
  });

// Which keys are showing a saved copy right now, and how old the oldest one is.
const stale = new Map();
const announce = (name) => window.dispatchEvent(new Event(name));
export const staleSince = () => (stale.size ? stale.get("atmos-transactions") || Math.min(...stale.values()) : null);
export const staleKeys = () => [...stale.keys()];
export const isStale = (key) => stale.has(key);
export function markStale(key, at) {
  const first = !stale.size;
  stale.set(key, at);
  if (first) announce("atmos-connection");
}
export function markFresh(key) {
  if (stale.delete(key) && !stale.size) announce("atmos-connection");
}
// A moment later, so it comes after any "Saved" message.
export const saveFailed = () => setTimeout(() => announce("atmos-not-saved"), 50);
