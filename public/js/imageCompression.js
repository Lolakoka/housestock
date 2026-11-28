export async function compress(file) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error("Завантажте JPEG, PNG або WebP");
  if (file.size > 25 * 1024 * 1024)
    throw new Error("Початкове фото має бути меншим за 25 МБ");
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let data = canvas.toDataURL("image/webp", 0.75);
    if (!data.startsWith("data:image/webp"))
      data = canvas.toDataURL("image/jpeg", 0.75);
    if (data.length > 900000) throw new Error("Фото завелике після стиснення");
    return data;
  } finally {
    bitmap.close();
  }
}

