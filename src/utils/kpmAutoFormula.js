// src/utils/kpmAutoFormula.js

/**
 * Ambil tahun berjalan sesuai zona waktu WITA (UTC+8)
 */
export function getCurrentYearWita() {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Makassar",
      year: "numeric",
    }).formatToParts(new Date());
    const y = Number(parts.find((p) => p.type === "year")?.value);
    return Number.isFinite(y) && y > 2000 ? y : new Date().getFullYear();
  } catch {
    return new Date().getFullYear();
  }
}

/**
 * Ambil tanggal hari ini (year, month 0-11, day 1-31) dalam WITA
 */
function getTodayWita() {
  try {
    const str = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Makassar",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const [y, m, d] = str.split("-").map(Number);
    return { y, m: m - 1, d };
  } catch {
    const now = new Date();
    return { y: now.getFullYear(), m: now.getMonth(), d: now.getDate() };
  }
}

/**
 * Hitung umur penuh (tahun) dari Date object
 */
function calcAgeFromBirthDate(birthYear, birthMonth0, birthDay) {
  const { y, m, d } = getTodayWita();
  let age = y - birthYear;
  if (m < birthMonth0 || (m === birthMonth0 && d < birthDay)) {
    age -= 1;
  }
  return age >= 0 && age <= 130 ? age : null;
}

/**
 * Parse tanggal lahir dari string (TANGGAL LAHIR atau TTL)
 * Mendukung: YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY, atau teks seperti "RANTAU, 12-05-1985"
 */
function parseBirthDateString(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;

  // Format YYYY-MM-DD atau YYYY/MM/DD
  const iso = s.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]) - 1;
    const day = Number(iso[3]);
    if (year >= 1900 && year <= getCurrentYearWita() && month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      return { year, month, day };
    }
  }

  // Format DD-MM-YYYY atau DD/MM/YYYY
  const dmy = s.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]) - 1;
    const year = Number(dmy[3]);
    if (year >= 1900 && year <= getCurrentYearWita() && month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      return { year, month, day };
    }
  }

  return null;
}

/**
 * Ekstrak tanggal lahir dari 16 digit NIK Indonesia
 * Digit 7-8 = DD (+40 jika perempuan), 9-10 = MM, 11-12 = YY
 */
function parseBirthDateFromNik(rawNik) {
  const nik = String(rawNik ?? "").replace(/\D+/g, "");
  if (nik.length < 12) return null;

  let day = Number(nik.slice(6, 8));
  const month = Number(nik.slice(8, 10)) - 1;
  const yy = Number(nik.slice(10, 12));

  if (day > 40) day -= 40; // Koreksi kode tanggal perempuan pada NIK

  const currentYY = getCurrentYearWita() % 100;
  const year = yy <= currentYY ? 2000 + yy : 1900 + yy;

  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  return { year, month, day };
}

/**
 * 1. Hitung UMUR otomatis:
 * Prioritas: header "TANGGAL LAHIR" -> "TTL" -> "NIK"
 */
export function calculateAutoAge(row, getCellValue) {
  const tglLahirRaw =
    getCellValue(row, "TANGGAL LAHIR") ||
    getCellValue(row, "TTL") ||
    "";

  let parsed = parseBirthDateString(tglLahirRaw);
  if (!parsed) {
    const nikRaw = getCellValue(row, "NIK") || row?.nik || "";
    parsed = parseBirthDateFromNik(nikRaw);
  }

  if (!parsed) return { ageNumber: null, ageText: "" };
  const age = calcAgeFromBirthDate(parsed.year, parsed.month, parsed.day);
  if (age === null) return { ageNumber: null, ageText: "" };

  return { ageNumber: age, ageText: `${age} THN` };
}

/**
 * 2. Hitung MASA KEPESERTAAN otomatis dari KOHOR
 * Misal KOHOR 2018 & tahun berjalan 2026 => 8 TAHUN
 */
export function calculateMasaKepesertaan(row, getCellValue) {
  const kohorRaw = String(getCellValue(row, "KOHOR") || "").trim();
  const matchYear = kohorRaw.match(/\b(20\d{2}|19\d{2})\b/);
  if (!matchYear) return { years: null, text: "" };

  const kohorYear = Number(matchYear[1]);
  const currentYear = getCurrentYearWita();
  const diff = currentYear - kohorYear;

  if (diff < 0 || diff > 50) return { years: null, text: "" };
  return { years: diff, text: `${diff} TAHUN` };
}

/**
 * 3. Hitung KET. GRADUASI otomatis:
 * - Ada komponen LANSIA atau DISABILITAS => "TIDAK BISA DI GRADUASI"
 * - Tidak ada Lansia/Disabilitas:
 *   - Masa kepesertaan > 5 tahun => "BISA DI GRADUASI (> 5 TAHUN)"
 *   - ATAU Ket Ekonomi mengandung "MAMPU" (meski <= 5 tahun) => "BISA DI GRADUASI (MAMPU)"
 *   - Selain itu => "BELUM BISA DI GRADUASI"
 */
export function calculateKetGraduasi(row, getCellValue, masaTahun) {
  const komponen = String(getCellValue(row, "KOMPONEN") || "").toUpperCase();
  const ketEkonomi = String(getCellValue(row, "KET EKONOMI") || "").toUpperCase();

  const hasLansia = komponen.includes("LANSIA");
  const hasDisabilitas =
    komponen.includes("DISABILITAS") ||
    komponen.includes("DISABILI") ||
    komponen.includes("CACAT");

  if (hasLansia || hasDisabilitas) {
    return "TIDAK BISA DI GRADUASI";
  }

  // Pastikan kata "MAMPU" bukan "TIDAK MAMPU" / "BELUM MAMPU" / "KURANG MAMPU"
  const isMampu =
    ketEkonomi.includes("MAMPU") &&
    !ketEkonomi.includes("TIDAK MAMPU") &&
    !ketEkonomi.includes("BELUM MAMPU") &&
    !ketEkonomi.includes("KURANG MAMPU");

  if (isMampu) {
    return "BISA DI GRADUASI (MAMPU)";
  }

  if (masaTahun !== null && masaTahun > 5) {
    return "BISA DI GRADUASI (> 5 TAHUN)";
  }

  return "BELUM BISA DI GRADUASI";
}

/**
 * Fungsi utama: terapkan semua rumus otomatis ke 1 baris KPM
 * Mengembalikan string nilai untuk ditampilkan pada sel tabel/form
 */
export function computeAutoFormulaValue(row, col, getCellValue) {
  const upperCol = String(col || "").trim().toUpperCase();

  if (upperCol === "UMUR" || upperCol === "TANGGAL LAHIR") {
    // Jika kolomnya memang "UMUR", selalu hitung otomatis
    if (upperCol === "UMUR") {
      return calculateAutoAge(row, getCellValue).ageText;
    }
    return null;
  }

  if (upperCol === "MASA KEPESERTAAN") {
    return calculateMasaKepesertaan(row, getCellValue).text;
  }

  if (upperCol === "KET GRADUASI" || upperCol === "KET. GRADUASI") {
    const { years } = calculateMasaKepesertaan(row, getCellValue);
    return calculateKetGraduasi(row, getCellValue, years);
  }

  return null;
}

/**
 * Menerapkan hasil rumus ke object baris (dipakai saat Simpan / Upload Excel)
 * Hanya mengisi kolom jika header tersebut ada di daftar kolom aktif
 */
export function applyAutoFormulasToRow(row, activeColumns = [], getCellValue) {
  const next = { ...row };
  const colSet = new Set(activeColumns.map((c) => String(c || "").toUpperCase()));

  if (colSet.has("UMUR")) {
    const { ageText } = calculateAutoAge(next, getCellValue);
    if (ageText) next["UMUR"] = ageText;
  }

  const masa = calculateMasaKepesertaan(next, getCellValue);
  if (colSet.has("MASA KEPESERTAAN") && masa.text) {
    next["MASA KEPESERTAAN"] = masa.text;
  }

  if (colSet.has("KET GRADUASI") || colSet.has("KET. GRADUASI")) {
    const ket = calculateKetGraduasi(next, getCellValue, masa.years);
    if (colSet.has("KET. GRADUASI")) next["KET. GRADUASI"] = ket;
    else next["KET GRADUASI"] = ket;
  }

  return next;
}
