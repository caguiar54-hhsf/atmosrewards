import { supabase } from "./supabaseClient";
import { hasSignIn, isOffline, isStale, keepCopy, lastUser, markFresh, markStale, savedCopy, saveFailed, within } from "./offline";

// Re-implements the same window.storage.get/set/delete/list API that the app was
// originally written against (Claude's artifact storage), backed by a single
// Supabase table instead. This means AtmosTracker.jsx needs no changes at all —
// it just calls window.storage exactly like before.
//
// Table shape (see supabase/schema.sql):
//   kv_store(user_id uuid, key text, value jsonb, updated_at timestamptz)
//   unique(user_id, key)
//   RLS: only the owning user can read/write their own rows.
//
// This app never uses the "shared" (cross-user) mode, so `shared` is accepted
// for interface compatibility but always treated as false/private.

async function currentUserId() {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return session?.user?.id ?? null;
}
// Looks only aren't worth interrupting anyone over.
const COSMETIC = new Set(["atmos-theme", "atmos-palette"]);

export function installStorageShim() {
  const read = async (key, signal) => {
    const userId = await currentUserId();
    if (!userId) throw new Error("Not signed in");
    let query = supabase.from("kv_store").select("value").eq("user_id", userId).eq("key", key);
    if (signal) query = query.abortSignal(signal);
    const { data, error } = await query.maybeSingle();
    if (error) throw new Error(error.message);
    const value = data ? data.value : null;
    keepCopy(userId, key, value);
    return value;
  };

  window.storage = {
    // Returns null only when the key really isn't there. If the account can't be reached, the copy
    // saved on this device is used and marked as old. With no copy it throws, so a dropped
    // connection is never mistaken for an account with no data.
    async get(key) {
      const who = hasSignIn() || isOffline() ? lastUser() : null;
      const copy = who && savedCopy(who.id, key);
      let value;
      try {
        if (copy && isOffline()) throw new Error("Offline");
        value = await (copy ? within((signal) => read(key, signal)) : read(key));
        markFresh(key);
      } catch (e) {
        if (!copy) throw e;
        markStale(key, copy.at);
        value = copy.v;
      }
      return value === null ? null : { key, value, shared: false };
    },

    async set(key, value) {
      const fail = () => {
        if (!COSMETIC.has(key)) saveFailed();
        return null;
      };
      // Never save over the account from an old copy: something newer could be there.
      if (isOffline() || isStale(key)) return fail();
      let userId;
      let error;
      try {
        userId = await currentUserId();
        if (!userId) return fail();
        ({ error } = await supabase
          .from("kv_store")
          .upsert(
            { user_id: userId, key, value, updated_at: new Date().toISOString() },
            { onConflict: "user_id,key" }
          ));
      } catch (e) {
        error = e;
      }
      if (error) {
        // eslint-disable-next-line no-console
        console.warn("storage.set failed:", error.message);
        return fail();
      }
      keepCopy(userId, key, value);
      return { key, value, shared: false };
    },

    async delete(key) {
      if (isOffline()) {
        saveFailed();
        return null;
      }
      const userId = await currentUserId();
      if (!userId) return null;
      const { error } = await supabase.from("kv_store").delete().eq("user_id", userId).eq("key", key);
      if (error) return null;
      return { key, deleted: true, shared: false };
    },

    async list(prefix = "") {
      if (isOffline()) return null;
      const userId = await currentUserId();
      if (!userId) return null;
      const { data, error } = await supabase
        .from("kv_store")
        .select("key")
        .eq("user_id", userId)
        .ilike("key", `${prefix}%`);
      if (error) return null;
      return { keys: data.map((row) => row.key), prefix, shared: false };
    },
  };
}
