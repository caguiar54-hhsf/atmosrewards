import { supabase } from "./supabaseClient";

// The display name lives in Supabase Auth's user metadata, so no separate table is needed.

export function deriveUser(session) {
  if (!session?.user) return null;
  const u = session.user;
  return {
    id: u.id,
    email: u.email,
    fullName: u.user_metadata?.full_name || "",
  };
}

export async function updateProfile({ fullName }) {
  const { error } = await supabase.auth.updateUser({
    data: { full_name: fullName },
  });
  if (error) throw error;
}

export async function changePassword(newPassword) {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

// The photo is a small square kept with the rest of the account's data, so it's private, opens
// offline and goes when the account does.
const PHOTO = "atmos-photo";
const SIDE = 256;
export async function squarePhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIDE;
    const pen = canvas.getContext("2d");
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, SIDE, SIDE);
    pen.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, SIDE, SIDE);
    return canvas.toDataURL("image/jpeg", 0.85);
  } catch {
    throw new Error("That file couldn't be read as a picture. Try another photo or a screenshot of it.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function loadPhoto() {
  try {
    const saved = JSON.parse((await window.storage.get(PHOTO))?.value || "null");
    return /^data:image\/jpeg;base64,/.test(saved) ? saved : null;
  } catch {
    return null;
  }
}
export async function savePhoto(photo) {
  const done = photo ? await window.storage.set(PHOTO, JSON.stringify(photo)) : await window.storage.delete(PHOTO);
  if (!done) throw new Error("Not saved");
}
