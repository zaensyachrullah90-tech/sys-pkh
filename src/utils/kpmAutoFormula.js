// src/utils/kpmAutoFormula.js

export const KPM_HEADER_ALIASES = {
  "NO KK": [
    "no kk",
    "nomor kk",
    "no_kk",
    "nokk",
    "kk",
    "no. kk",
    "no. kartu keluarga",
    "nomor kartu keluarga",
  ],
  NIK: ["nik", "no nik", "nomor nik", "no_nik", "nik kpm"],
  NAMA: [
    "nama",
    "nama kpm",
    "nama lengkap",
    "nama penerima",
    "kepala keluarga",
    "nama kepala keluarga",
  ],
  KABUPATEN: ["kabupaten", "kab", "kab.", "kabupaten/kota", "kota", "daerah"],
  KECAMATAN: ["kecamatan", "kec", "kec.", "nama kecamatan"],
  "DESA/KELURAHAN": [
    "desa/kelurahan",
    "kelurahan/desa",
    "desa",
    "kelurahan",
    "desa kelurahan",
    "kelurahan desa",
    "nama desa",
    "nama kelurahan",
    "kampung",
    "desakelurahan",
    "kelurahandesa",
  ],
  "NAMA KEPALA KELUARGA": [
    "nama kepala keluarga",
    "kepala keluarga",
    "nama",
    "nama kpm",
    "kk nama",
    "nama kk",
  ],
  "NIK PENGURUS PKH": [
    "nik pengurus pkh",
    "nik pengurus",
    "nik pkh",
    "no nik pengurus",
  ],
  "NAMA PENGURUS": [
    "nama pengurus",
    "pengurus pkh",
    "pengurus",
    "nama pendamping",
  ],
  "TANGGAL LAHIR": ["tanggal lahir", "tgl lahir", "tgl. lahir"],
  UMUR: ["umur", "usia"],
  TTL: ["ttl", "tempat tanggal lahir", "tempat/tanggal lahir", "tgl lahir"],
  ALAMAT: ["alamat", "alamat lengkap", "alamat rumah", "dusun"],
  "RT RW": ["rt rw", "rt/rw", "rt_rw", "rtrw"],
  RT: ["rt"],
  RW: ["rw"],
  DESIL: ["desil"],
  KOHOR: ["kohor", "kohort", "no kohor"],
  "MASA KEPESERTAAN": ["masa kepesertaan", "lama kepesertaan", "lama pkh"],
  "NO REK": ["no rek", "no. rek", "nomor rekening", "no rekening", "rekening"],
  BANK: ["bank", "nama bank"],
  KOMPONEN: ["komponen", "komponen pkh", "jenis komponen"],
  BANTUAN: ["bantuan", "jenis bantuan"],
  USAHA: ["usaha", "jenis usaha", "usaha kpm"],
  "MINAT BAKAT": ["minat bakat", "minat/bakat", "bakat"],
  GRADUASI: ["graduasi", "status graduasi"],
  "KET EKONOMI": ["ket ekonomi", "keterangan ekonomi"],
  "NO.TELPOM": [
    "no.telpom",
    "no telpon",
    "no. telpon",
    "no hp",
    "no. hp",
    "hp",
    "wa",
    "no wa",
    "telepon",
    "telp",
    "kontak",
  ],
  "NO HP": [
    "no hp",
    "no. hp",
    "no.telpom",
    "no telpon",
    "hp",
    "wa",
    "no wa",
    "telepon",
    "telp",
    "kontak",
  ],
  ISTRI: ["istri", "pasangan", "nama istri", "suami/istri"],
  "KET GRADUASI": [
    "ket graduasi",
    "ket. graduasi",
    "keterangan graduasi",
    "catatan graduasi",
  ],
  "STATUS PERLINSOS": ["status perlinsos", "perlinsos", "status bansos"],
  STATUS: ["status", "status kpm", "status bantuan", "keterangan"],
  UPDATE_WITA: ["update_wita", "update wita", "updated_at", "tanggal update"],
};

const SYSTEM_META_KEYS = new Set([
  "id",
  "updatedAt",
  "createdAt",
  "kepalaKeluarga",
  "noKK",
  "nik",
  "desa",
]);

export function cleanKpmHeader(raw) {
  return String(raw ?? "")
    .replace(/\u00A0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function compactKpmKey(raw) {
  return cleanKpmHeader(raw)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

export function canonicalKpmHeader(rawKey) {
  const cleaned = cleanKpmHeader(rawKey);
  if (!cleaned) return "";
  const lower = cleaned.toLowerCase();
  const compact = compactKpmKey(cleaned);

  for (const [target, aliases] of Object.entries(KPM_HEADER_ALIASES)) {
    if (
      lower === target.toLowerCase() ||
      compact === compactKpmKey(target) ||
      aliases.some((a) => lower === a || compact === compactKpmKey(a))
    ) {
      return target;
    }
  }
  return cleaned.toUpperCase();
}

export function getKpmCellValue(row, col) {
  if (!row || typeof row !== "object") return "";
  if (row[col] !== undefined && row[col] !== null && String(row[col]).trim() !== "") {
    return row[col];
  }
  const canonicalCol = canonicalKpmHeader(col);
  if (
    canonicalCol &&
    row[canonicalCol] !== undefined &&
    row[canonicalCol] !== null &&
    String(row[canonicalCol]).trim() !== ""
  ) {
    return row[canonicalCol];
  }

  const targetCompact = compactKpmKey(canonicalCol || col);
  const aliases = KPM_HEADER_ALIASES[canonicalCol] || [];
  const candidates = new Set([targetCompact, ...aliases.map((a) => compactKpmKey(a))]);

  for (const [k, v] of Object.entries(row)) {
    if (SYSTEM_META_KEYS.has(k)) continue;
    if (v === undefined || v === null || String(v).trim() === "") continue;
    if (candidates.has(compactKpmKey(k))) return v;
  }

  if (canonicalCol === "DESA/KELURAHAN" && row.desa !== undefined && row.desa !== null) {
    return row.desa;
  }
  return "";
}

export function getKpmDesaValue(row) {
  if (!row || typeof row !== "object") return "";
  const direct = getKpmCellValue(row, "DESA/KELURAHAN");
  if (String(direct ?? "").trim()) return cleanKpmHeader(direct).toUpperCase();

  for (const [k, v] of Object.entries(row)) {
    if (v === undefined || v === null) continue;
    const ck = compactKpmKey(k);
    if (
      ck.includes("desa") ||
      ck.includes("kelurahan") ||
      ck.includes("kampung") ||
      k === "desa"
    ) {
      const cleaned = cleanKpmHeader(v).toUpperCase();
      if (cleaned) return cleaned;
    }
  }
  return "";
}

export function normalizeKpmRow(row = {}) {
  const out = {};
  for (const [k, v] of Object.entries(row || {})) {
    if (k === "NO") continue;
    if (SYSTEM_META_KEYS.has(k)) {
      out[k] = v;
      continue;
    }
    const label = canonicalKpmHeader(k) || cleanKpmHeader(k);
    if (!label || label === "NO") continue;
    const hasVal = v !== undefined && v !== null && String(v).trim() !== "";
    if (hasVal || !(label in out)) {
      out[label] = hasVal ? v : out[label] ?? "";
    }
  }

  for (const target of Object.keys(KPM_HEADER_ALIASES)) {
    const val = getKpmCellValue(out, target);
    if (val !== "" && (out[target] === undefined || String(out[target]).trim() === "")) {
      out[target] = val;
    }
  }

  const desaResolved = getKpmDesaValue(out);
  if (desaResolved) out["DESA/KELURAHAN"] = desaResolved;

  const namaVal = String(getKpmCellValue(out, "NAMA") || "").trim();
  const kkNamaVal = String(getKpmCellValue(out, "NAMA KEPALA KELUARGA") || "").trim();
  if (namaVal && !kkNamaVal) out["NAMA KEPALA KELUARGA"] = namaVal;
  if (kkNamaVal && !namaVal) out["NAMA"] = kkNamaVal;
  return out;
}

function normalizeKomponenLabel(rawLabel) {
  const label = cleanKpmHeader(rawLabel).toUpperCase();
  if (!label) return "";
  if (
    label === "LANISA" ||
    label === "LANSYA" ||
    label === "LANSIA" ||
    label.startsWith("LANSIA") ||
    label.startsWith("LANISA")
  ) {
    return "LANSIA";
  }
  if (
    label.includes("DISABIL") ||
    label.includes("DISABL") ||
    label.includes("DIFABEL") ||
    label.includes("CACAT")
  ) {
    return "DISABILITAS";
  }
  return label;
}

export function formatChecklistDisplay(rawVal) {
  const parts = Array.isArray(rawVal)
    ? rawVal
    : String(rawVal ?? "")
        .split(/[;,|]+/)
        .map((x) => cleanKpmHeader(x))
        .filter(Boolean);

  const counts = new Map();
  for (const item of parts) {
    const match = item.match(/^(\d+)\s+(.+)$/i);
    if (match) {
      const qty = Number(match[1]);
      const label = normalizeKomponenLabel(match[2]);
      if (!label) continue;
      counts.set(label, (counts.get(label) || 0) + (Number.isFinite(qty) && qty > 0 ? qty : 1));
    } else {
      const label = normalizeKomponenLabel(item);
      if (!label) continue;
      counts.set(label, (counts.get(label) || 0) + 1);
    }
  }

  return Array.from(counts.entries()).map(([label, qty]) =>
    qty > 1 ? `${qty} ${label}` : label
  );
}

export function getChecklistItemCount(checklistArr, opt) {
  const target = normalizeKomponenLabel(opt);
  if (!target) return 0;
  let total = 0;
  for (const item of checklistArr || []) {
    const s = cleanKpmHeader(item);
    const m = s.match(/^(\d+)\s+(.+)$/i);
    if (m) {
      const qty = Number(m[1]);
      const label = normalizeKomponenLabel(m[2]);
      if (label === target) total += Number.isFinite(qty) && qty > 0 ? qty : 1;
    } else if (normalizeKomponenLabel(s) === target) {
      total += 1;
    }
  }
  return total;
}

export function setChecklistItemCount(checklistArr, opt, nextCount) {
  const target = normalizeKomponenLabel(opt);
  const kept = (checklistArr || []).filter((item) => {
    const s = cleanKpmHeader(item);
    const m = s.match(/^(\d+)\s+(.+)$/i);
    const label = normalizeKomponenLabel(m ? m[2] : s);
    return label !== target;
  });
  const count = Math.max(0, Number(nextCount) || 0);
  if (count === 1) kept.push(target);
  else if (count > 1) kept.push(`${count} ${target}`);
  return kept;
}

export function digitsOnly(val) {
  return String(val ?? "").replace(/\D+/g, "").trim();
}

export function normalizePersonName(val) {
  return String(val ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function sanitizeKpmKey(key) {
  return String(key || "item")
    .replace(/[.#$/[\]]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 140);
}

export function getRowNik(row) {
  return digitsOnly(getKpmCellValue(row, "NIK") || row?.nik);
}

export function getRowNoKk(row) {
  return digitsOnly(getKpmCellValue(row, "NO KK") || row?.noKK);
}

export function getRowNama(row) {
  return normalizePersonName(
    getKpmCellValue(row, "NAMA") ||
      getKpmCellValue(row, "NAMA KEPALA KELUARGA") ||
      row?.nama ||
      row?.kepalaKeluarga ||
      ""
  );
}

export function getRowIstri(row) {
  return normalizePersonName(getKpmCellValue(row, "ISTRI") || "");
}

export function getRowPengurus(row) {
  return normalizePersonName(getKpmCellValue(row, "NAMA PENGURUS") || "");
}

export function getRowIdentityKeys(row, fallbackIdx = 0) {
  const keys = [];
  const nik = getRowNik(row);
  const kk = getRowNoKk(row);
  const nama = getRowNama(row);
  const istri = getRowIstri(row);
  const pengurus = getRowPengurus(row);

  if (nik.length >= 8) keys.push(`nik_${nik}`);
  if (kk && nama) keys.push(`kk_nama_${kk}_${nama.replace(/\s+/g, "_")}`);
  if (!nik && kk && istri) keys.push(`kk_istri_${kk}_${istri.replace(/\s+/g, "_")}`);
  if (!nik && kk && pengurus) keys.push(`kk_pengurus_${kk}_${pengurus.replace(/\s+/g, "_")}`);

  if (keys.length === 0) {
    if (kk) keys.push(`kk_${kk}`);
    else if (nama) keys.push(`nama_${nama.replace(/\s+/g, "_")}`);
    else keys.push(`row_${fallbackIdx}`);
  }
  return keys;
}

export function buildStrictDuplicateKey(row, fallbackIdx = 0) {
  const keys = getRowIdentityKeys(row, fallbackIdx);
  return { key: keys[0], reason: keys[0], allKeys: keys };
}

export function buildKpmDedupKey(row, fallbackIdx = 0) {
  return getRowIdentityKeys(row, fallbackIdx)[0];
}

function mergeEmptyFields(primary, secondary) {
  const merged = { ...primary };
  for (const [k, v] of Object.entries(secondary || {})) {
    if (k === "id") continue;
    const hasPrimary =
      merged[k] !== undefined && merged[k] !== null && String(merged[k]).trim() !== "";
    const hasSecondary = v !== undefined && v !== null && String(v).trim() !== "";
    if (!hasPrimary && hasSecondary) {
      merged[k] = v;
    }
  }
  return merged;
}

export function deduplicateRowsAuto(rows = [], activeColumns = []) {
  const list = Array.isArray(rows) ? rows : [];
  const keyToIndex = new Map();
  const uniqueRows = [];
  const removedIds = [];
  const removedReasons = [];

  list.forEach((rawRow, idx) => {
    const norm = normalizeKpmRow(rawRow);
    const rawId = String(norm.id || `row_${idx}`);
    const idKeys = getRowIdentityKeys(norm, idx);
    const primaryKey = idKeys[0];

    let matchedIdx = -1;
    let matchedReason = "";
    for (const k of idKeys) {
      if (keyToIndex.has(k)) {
        matchedIdx = keyToIndex.get(k);
        matchedReason = k;
        break;
      }
    }

    if (matchedIdx !== -1) {
      uniqueRows[matchedIdx] = mergeEmptyFields(uniqueRows[matchedIdx], norm);
      removedIds.push(rawId);
      removedReasons.push(matchedReason);
      return;
    }

    const canonicalId = sanitizeKpmKey(primaryKey);
    const finalRow = applyAutoFormulasToRow(
      { ...norm, id: canonicalId },
      activeColumns,
      getKpmCellValue
    );
    const newIdx = uniqueRows.length;
    uniqueRows.push(finalRow);

    idKeys.forEach((k) => {
      if (!keyToIndex.has(k)) keyToIndex.set(k, newIdx);
    });
  });

  return {
    uniqueRows,
    removedIds,
    removedCount: removedIds.length,
    removedReasons,
  };
}

export function detectDuplicateRows(rows = []) {
  const res = deduplicateRowsAuto(rows);
  return {
    duplicateIds: new Set(res.removedIds),
    duplicateReasons: new Map(),
    duplicateCount: res.removedCount,
    removableCount: res.removedCount,
    removeDuplicateIds: res.removedIds,
    uniqueRows: res.uniqueRows,
  };
}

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

function calcAgeFromBirthDate(birthYear, birthMonth0, birthDay) {
  const { y, m, d } = getTodayWita();
  let age = y - birthYear;
  if (m < birthMonth0 || (m === birthMonth0 && d < birthDay)) age -= 1;
  return age >= 0 && age <= 130 ? age : null;
}

function parseBirthDateString(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;

  const iso = s.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]) - 1;
    const day = Number(iso[3]);
    if (
      year >= 1900 &&
      year <= getCurrentYearWita() &&
      month >= 0 &&
      month <= 11 &&
      day >= 1 &&
      day <= 31
    ) {
      return { year, month, day };
    }
  }

  const dmy = s.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]) - 1;
    const year = Number(dmy[3]);
    if (
      year >= 1900 &&
      year <= getCurrentYearWita() &&
      month >= 0 &&
      month <= 11 &&
      day >= 1 &&
      day <= 31
    ) {
      return { year, month, day };
    }
  }
  return null;
}

function parseBirthDateFromNik(rawNik) {
  const nik = digitsOnly(rawNik);
  if (nik.length < 12) return null;
  let day = Number(nik.slice(6, 8));
  const month = Number(nik.slice(8, 10)) - 1;
  const yy = Number(nik.slice(10, 12));
  if (day > 40) day -= 40;
  const currentYY = getCurrentYearWita() % 100;
  const year = yy <= currentYY ? 2000 + yy : 1900 + yy;
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export function calculateAutoAge(row, getCellValue = getKpmCellValue) {
  const tglLahirRaw = getCellValue(row, "TANGGAL LAHIR") || getCellValue(row, "TTL") || "";
  let parsed = parseBirthDateString(tglLahirRaw);
  if (!parsed) parsed = parseBirthDateFromNik(getCellValue(row, "NIK") || row?.nik || "");
  if (!parsed) return { ageNumber: null, ageText: "" };
  const age = calcAgeFromBirthDate(parsed.year, parsed.month, parsed.day);
  if (age === null) return { ageNumber: null, ageText: "" };
  return { ageNumber: age, ageText: `${age} THN` };
}

export function calculateMasaKepesertaan(row, getCellValue = getKpmCellValue) {
  const directRaw = String(getCellValue(row, "MASA KEPESERTAAN") || "").trim();
  const directMatch = directRaw.match(/(\d+(?:[.,]\d+)?)/);
  if (directMatch) {
    const years = Number(directMatch[1].replace(",", "."));
    if (Number.isFinite(years) && years >= 0 && years <= 50) {
      return { years, text: `${years} TAHUN` };
    }
  }

  const kohorRaw = String(getCellValue(row, "KOHOR") || "").trim();
  const matchYear = kohorRaw.match(/\b(20\d{2}|19\d{2})\b/);
  if (!matchYear) return { years: null, text: "" };
  const diff = getCurrentYearWita() - Number(matchYear[1]);
  if (diff < 0 || diff > 50) return { years: null, text: "" };
  return { years: diff, text: `${diff} TAHUN` };
}

function hasRestrictedComponent(komponenText) {
  const k = String(komponenText || "").toUpperCase();
  return (
    k.includes("LANSIA") ||
    k.includes("LANISA") ||
    k.includes("LANSYA") ||
    k.includes("DISABILITAS") ||
    k.includes("DISABIL") ||
    k.includes("DISABL") ||
    k.includes("DIFABEL") ||
    k.includes("CACAT")
  );
}

export function calculateKetGraduasi(row, getCellValue = getKpmCellValue, masaTahun) {
  const komponen = String(getCellValue(row, "KOMPONEN") || "").toUpperCase();
  const ketEkonomi = String(getCellValue(row, "KET EKONOMI") || "").toUpperCase();
  const graduasiHeader = String(getCellValue(row, "GRADUASI") || "").toUpperCase().trim();

  const isEkonomiMampu =
    ketEkonomi.includes("MAMPU") &&
    !ketEkonomi.includes("TIDAK MAMPU") &&
    !ketEkonomi.includes("BELUM MAMPU") &&
    !ketEkonomi.includes("KURANG MAMPU");

  const restricted = hasRestrictedComponent(komponen);

  const parsedMasa =
    typeof masaTahun === "number" && Number.isFinite(masaTahun)
      ? masaTahun
      : calculateMasaKepesertaan(row, getCellValue).years;

  // 1. Jika status ekonomi MAMPU -> BISA DI GRADUASI (meskipun lansia/disabilitas atau <= 5 tahun)
  if (isEkonomiMampu) {
    if (parsedMasa !== null && parsedMasa <= 5 && restricted) {
      return "BISA DI GRADUASI (EKONOMI MAMPU, <= 5 TAHUN & LANSIA/DISABILITAS)";
    }
    if (parsedMasa !== null && parsedMasa <= 5) {
      return "BISA DI GRADUASI (EKONOMI MAMPU, <= 5 TAHUN)";
    }
    if (restricted) {
      return "BISA DI GRADUASI (EKONOMI MAMPU, LANSIA/DISABILITAS)";
    }
    return "BISA DI GRADUASI (EKONOMI MAMPU)";
  }

  // 2. Prioritas komponen LANSIA / DISABIL / DISABILITAS (termasuk typo LANISA):
  //    Jika ada komponen lansia/disabilitas dan ekonomi tidak MAMPU -> TIDAK BISA DI GRADUASI
  if (restricted) {
    if (parsedMasa !== null && parsedMasa > 5) {
      return "TIDAK BISA DI GRADUASI (> 5 TAHUN, ADA KOMPONEN LANSIA/DISABILITAS)";
    }
    if (parsedMasa !== null) {
      return "TIDAK BISA DI GRADUASI (ADA KOMPONEN LANSIA/DISABILITAS, <= 5 TAHUN)";
    }
    return "TIDAK BISA DI GRADUASI (ADA KOMPONEN LANSIA/DISABILITAS)";
  }

  // 3. Jika tidak ada komponen lansia/disabilitas dan masa kepesertaan ada:
  //    - > 5 tahun => BISA DI GRADUASI
  //    - <= 5 tahun => BELUM BISA DI GRADUASI
  if (parsedMasa !== null) {
    if (parsedMasa > 5) {
      return "BISA DI GRADUASI (> 5 TAHUN)";
    }
    return "BELUM BISA DI GRADUASI (<= 5 TAHUN)";
  }

  // 4. Jika tahun kepesertaan belum ada -> cek header GRADUASI (kosong abaikan; PPSE/MANDIRI/ALAMI)
  if (!graduasiHeader) {
    return "BELUM BISA DI GRADUASI (MASA KEPESERTAAN & GRADUASI KOSONG)";
  }

  const hasGraduasiKeyword =
    graduasiHeader.includes("PPSE") ||
    graduasiHeader.includes("MANDIRI") ||
    graduasiHeader.includes("ALAMI");

  if (hasGraduasiKeyword) {
    return `BISA DI GRADUASI (GRADUASI ${graduasiHeader})`;
  }

  return "BELUM BISA DI GRADUASI (BELUM MEMENUHI SYARAT)";
}

export function computeAutoFormulaValue(row, col, getCellValue = getKpmCellValue) {
  const upperCol = String(col || "").trim().toUpperCase();
  if (upperCol === "UMUR") return calculateAutoAge(row, getCellValue).ageText;
  if (upperCol === "MASA KEPESERTAAN") return calculateMasaKepesertaan(row, getCellValue).text;
  if (upperCol === "KET GRADUASI" || upperCol === "KET. GRADUASI") {
    const { years } = calculateMasaKepesertaan(row, getCellValue);
    return calculateKetGraduasi(row, getCellValue, years);
  }
  return null;
}

export function applyAutoFormulasToRow(row, activeColumns = [], getCellValue = getKpmCellValue) {
  const next = { ...row };
  const colSet = new Set(activeColumns.map((c) => canonicalKpmHeader(c)));

  if (colSet.has("UMUR")) {
    const { ageText } = calculateAutoAge(next, getCellValue);
    if (ageText) next["UMUR"] = ageText;
  }

  const masa = calculateMasaKepesertaan(next, getCellValue);
  if (colSet.has("MASA KEPESERTAAN") && masa.text) next["MASA KEPESERTAAN"] = masa.text;

  if (colSet.has("KET GRADUASI") || colSet.has("KET. GRADUASI")) {
    next["KET GRADUASI"] = calculateKetGraduasi(next, getCellValue, masa.years);
  }
  return next;
}

export function isGraduasiTextEligible(text) {
  const combined = String(text || "").toUpperCase().trim();
  if (!combined) return false;
  if (
    combined.includes("TIDAK BISA DI GRADUASI") ||
    combined.includes("BELUM BISA DI GRADUASI") ||
    combined.includes("TIDAK BISA GRADUASI")
  ) {
    return false;
  }
  return (
    combined.includes("BISA GRADUASI") ||
    combined.includes("BISA DI GRADUASI") ||
    combined.includes("SIAP GRADUASI")
  );
}

export function isGraduasiRowEligible(row, getCellValue = getKpmCellValue) {
  const autoKet = computeAutoFormulaValue(row, "KET GRADUASI", getCellValue);
  if (autoKet) {
    return isGraduasiTextEligible(autoKet);
  }
  const rawKet = String(getCellValue(row, "KET GRADUASI") || "").toUpperCase();
  return isGraduasiTextEligible(rawKet);
}

export function processExcelUploadWithRules(
  existingRows = [],
  incomingRows = [],
  activeColumns = []
) {
  const beforeCount = Array.isArray(existingRows) ? existingRows.length : 0;
  const combined = [
    ...(Array.isArray(existingRows) ? existingRows : []),
    ...(Array.isArray(incomingRows) ? incomingRows : []),
  ];
  const dedup = deduplicateRowsAuto(combined, activeColumns);
  const insertedCount = Math.max(
    0,
    dedup.uniqueRows.length - Math.min(beforeCount, dedup.uniqueRows.length)
  );
  const totalIncoming = Array.isArray(incomingRows) ? incomingRows.length : 0;
  const rejectedCount = Math.max(0, totalIncoming - insertedCount);

  return {
    rows: dedup.uniqueRows,
    insertedCount,
    rejectedNikCount: rejectedCount,
    rejectedKkNamaCount: 0,
    rejectedSamples: [],
  };
}
