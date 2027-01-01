import { supabase } from "./supabaseClient";
import { forgetAll, isOffline } from "./offline";

const FAILED = "Your account couldn't be deleted. Check your connection and try again.";

// Files go first: once the sign-in is gone, nobody is allowed to remove them.
async function emptyFolder(userId) {
  const box = supabase.storage.from("receipts");
  for (;;) {
    const { data, error } = await box.list(userId, { limit: 100 });
    if (error) throw new Error(FAILED);
    if (!data.length) return;
    const { data: gone, error: failed } = await box.remove(data.map((f) => `${userId}/${f.name}`));
    if (failed || !gone?.length) throw new Error(FAILED);
  }
}

export async function deleteAccount() {
  if (isOffline()) throw new Error("You're offline. Connect to the internet to delete your account.");
  let userId;
  try {
    const { data } = await supabase.auth.getSession();
    userId = data?.session?.user?.id;
    if (!userId) throw new Error(FAILED);
    await emptyFolder(userId);
    // Removes the sign-in, and everything saved under it goes too. See supabase/schema.sql.
    const { error } = await supabase.rpc("delete_my_account");
    if (error) throw new Error(FAILED);
  } catch {
    throw new Error(FAILED);
  }
  forgetAll();
  await supabase.auth.signOut({ scope: "local" }).catch(() => {});
}
