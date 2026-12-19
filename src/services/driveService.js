export const GAS_URL = localStorage.getItem("GAS_DRIVE_URL") || "";

export const uploadToGoogleDrive = async (file, namaKPM, kategori, customUrl) => {
  const endpoint = (customUrl || localStorage.getItem("GAS_DRIVE_URL") || GAS_URL).trim();
  if (!endpoint) {
    throw new Error("URL Google Apps Script belum diisi di menu Berkas.");
  }

  const base64Data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = () => reject(new Error("Gagal membaca berkas."));
    reader.readAsDataURL(file);
  });

  const response = await fetch(endpoint, {
    method: "POST",
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      base64Data,
      namaKPM,
      kategori,
    }),
  });

  const result = await response.json();
  if (result.status !== "success") {
    throw new Error(result.message || "Upload ke Google Drive gagal.");
  }
  return result;
};
