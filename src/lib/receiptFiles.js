// Receipt photos and PDFs, kept in a private folder only this account can open. The trip holds the
// list ({ id, path, type, name }); the files themselves are here.
import { supabase } from "./supabaseClient";
import { isOffline } from "./offline";

const MAX_SIDE = 2000; // sharp enough to read fine print, a fraction of a phone photo's size
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PAGES = 10;
const box = () => supabase.storage.from("receipts");

// A plain, smaller JPEG. Redrawing it also leaves out where the photo was taken.
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const pen = canvas.getContext("2d");
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.82));
    if (!blob) throw new Error("no picture");
    return blob;
  } catch {
    throw new Error("That file couldn't be read as a picture. Try a photo, a screenshot or a PDF.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function uploadReceipt(file) {
  if (isOffline()) throw new Error("You're offline. Add the receipt once you're connected.");
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (isPdf && file.size > MAX_BYTES) throw new Error("That PDF is over 10 MB. Try a screenshot of it instead.");
  const body = isPdf ? new Blob([file], { type: "application/pdf" }) : await shrink(file);
  const { data } = await supabase.auth.getSession();
  const userId = data?.session?.user?.id;
  if (!userId) throw new Error("Sign in again to add a receipt.");
  const id = crypto.randomUUID();
  const path = `${userId}/${id}.${isPdf ? "pdf" : "jpg"}`;
  const { error } = await box().upload(path, body, { contentType: body.type });
  if (error) throw new Error("The receipt didn't upload. Check your connection and try again.");
  return { id, path, type: isPdf ? "pdf" : "image", name: file.name.slice(0, 80), at: new Date().toISOString() };
}
export async function deleteReceipts(receipts) {
  receipts.forEach((r) => {
    files.delete(r.path);
    pictures.delete(r.path);
  });
  if (receipts.length) await box().remove(receipts.map((r) => r.path));
}

// Each file is fetched once per visit. A failed one is forgotten, so opening it again retries.
const files = new Map();
const pictures = new Map();
const once = (cache, key, start) => {
  if (!cache.has(key)) {
    const work = start();
    cache.set(key, work);
    work.catch(() => cache.delete(key));
  }
  return cache.get(key);
};
export const receiptFile = (receipt) =>
  once(files, receipt.path, async () => {
    const { data, error } = await box().download(receipt.path);
    if (error || !data) throw new Error("not loaded");
    return data;
  });

async function drawPdf(blob) {
  const [pdfjs, worker] = await Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: await blob.arrayBuffer(), isEvalSupported: false });
  try {
    const pdf = await task.promise;
    const urls = [];
    for (let i = 1; i <= Math.min(pdf.numPages, MAX_PAGES); i++) {
      const page = await pdf.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(3, 1500 / base.width) });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
      const drawn = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.85));
      urls.push(URL.createObjectURL(drawn));
    }
    return { urls, more: Math.max(0, pdf.numPages - MAX_PAGES) };
  } finally {
    task.destroy();
  }
}
// What to show for a receipt: { urls: one per page, more: pages left out }.
export const receiptPictures = (receipt) =>
  once(pictures, receipt.path, async () => {
    const blob = await receiptFile(receipt);
    return receipt.type === "pdf" ? drawPdf(blob) : { urls: [URL.createObjectURL(blob)], more: 0 };
  });
