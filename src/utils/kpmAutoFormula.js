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
      const label = cleanKpmHeader(match[2]).toUpperCase();
      if (!label) continue;
      counts.set(label, (counts.get(label) || 0) + (Number.isFinite(qty) && qty > 0 ? qty : 1));
    } else {
      const label = item.toUpperCase();
      counts.set(label, (counts.get(label) || 0) + 1);
    }
  }

  return Array.from(counts.entries()).map(([label, qty]) =>
    qty > 1 ? `${qty} ${label}` : label
  );
}

export function getChecklistItemCount(checklistArr, opt) {
  const target = cleanKpmHeader(opt).toUpperCase();
  if (!target) return 0;
  let total = 0;
  for (const item of checklistArr || []) {
    const s = cleanKpmHeader(item);
    const m = s.match(/^(\d+)\s+(.+)$/i);
    if (m) {
      const qty = Number(m[1]);
      const label = cleanKpmHeader(m[2]).toUpperCase();
      if (label === target) total += Number.isFinite(qty) && qty > 0 ? qty : 1;
    } else if (s.toUpperCase() === target) {
      total += 1;
    }
  }
  return total;
}

export function setChecklistItemCount(checklistArr, opt, nextCount) {
  const target = cleanKpmHeader(opt).toUpperCase();
  const kept = (checklistArr || []).filter((item) => {
    const s = cleanKpmHeader(item);
    const m = s.match(/^(\d+)\s+(.+)$/i);
    const label = cleanKpmHeader(m ? m[2] : s).toUpperCase();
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
  return String(key || "item").replace(/[.#$/[\]]/g, "_");
}

export function getRowNik(row) {
  return digitsOnly(getKpmCellValue(row, "NIK") || row?.nik);
}

export function getRowNoKk(row) {
  return digitsOnly(getKpmCellValue(row, "NO KK") || row?.noKK);
}

export function getRowCandidateNames(row) {
  const rawNames = [
    getKpmCellValue(row, "NAMA"),
    getKpmCellValue(row, "NAMA KEPALA KELUARGA"),
    getKpmCellValue(row, "ISTRI"),
    getKpmCellValue(row, "NAMA PENGURUS"),
    row?.nama,
    row?.kepalaKeluarga,
  ];
  return Array.from(new Set(rawNames.map(normalizePersonName).filter(Boolean)));
}

export function buildKkNameKeys(row) {
  const kk = getRowNoKk(row);
  if (!kk) return [];
  return getRowCandidateNames(row).map((name) => `${kk}__${name}`);
}

export function buildKpmDedupKey(row, fallbackIdx = 0) {
  const nik = getRowNik(row);
  if (nik.length >= 8) return `nik_${nik}`;

  const kk = getRowNoKk(row);
  const names = getRowCandidateNames(row);
  const nama = names[0] || "";
  const desa = normalizePersonName(getKpmDesaValue(row) || "");

  if (kk && nama) return `kk_${kk}_${nama.replace(/\s+/g, "_")}`;
  if (kk && desa) return `kk_${kk}_${desa.replace(/\s+/g, "_")}`;
  if (kk) return `kk_${kk}`;
  if (nama) return `nama_${nama.replace(/\s+/g, "_")}`;
  return `row_${fallbackIdx}`;
}

export function detectDuplicateRows(rows = []) {
  const list = Array.isArray(rows) ? rows : [];
  const nikGroups = new Map();
  const kkNameGroups = new Map();

  list.forEach((row, idx) => {
    const id = String(row?.id ?? idx);
    const nik = getRowNik(row);
    if (nik.length >= 8) {
      if (!nikGroups.has(nik)) nikGroups.set(nik, []);
      nikGroups.get(nik).push({ idx, id, row });
    } else {
      const kkKeys = buildKkNameKeys(row);
      if (kkKeys.length > 0) {
        const primaryKey = kkKeys[0];
        if (!kkNameGroups.has(primaryKey)) kkNameGroups.set(primaryKey, []);
        kkNameGroups.get(primaryKey).push({ idx, id, row });
      }
    }
  });

  const duplicateIds = new Set();
  const duplicateReasons = new Map();
  const removeDuplicateIds = [];

  for (const [nik, group] of nikGroups.entries()) {
    if (group.length > 1) {
      group.forEach((item, i) => {
        duplicateIds.add(item.id);
        duplicateReasons.set(item.id, `NIK sama (${nik})`);
        if (i > 0) removeDuplicateIds.push(item.id);
      });
    }
  }

  for (const [kkKey, group] of kkNameGroups.entries()) {
    if (group.length > 1) {
      group.forEach((item, i) => {
        duplicateIds.add(item.id);
        duplicateReasons.set(item.id, `NO KK + Nama sama (${kkKey.replace("__", " · ")})`);
        if (i > 0) removeDuplicateIds.push(item.id);
      });
    }
  }

  const uniqueRows = list.filter((row, idx) => {
    const id = String(row?.id ?? idx);
    return !removeDuplicateIds.includes(id);
  });

  return {
    duplicateIds,
    duplicateReasons,
    duplicateCount: duplicateIds.size,
    removableCount: removeDuplicateIds.length,
    removeDuplicateIds,
    uniqueRows,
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
  if (m < birthMonth0 || (m === birthMonth0 && d < birthDay)) {
    age -= 1;
  }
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
  if (!parsed) {
    parsed = parseBirthDateFromNik(getCellValue(row, "NIK") || row?.nik || "");
  }
  if (!parsed) return { ageNumber: null, ageText: "" };
  const age = calcAgeFromBirthDate(parsed.year, parsed.month, parsed.day);
  if (age === null) return { ageNumber: null, ageText: "" };
  return { ageNumber: age, ageText: `${age} THN` };
}

export function calculateMasaKepesertaan(row, getCellValue = getKpmCellValue) {
  const kohorRaw = String(getCellValue(row, "KOHOR") || "").trim();
  const matchYear = kohorRaw.match(/\b(20\d{2}|19\d{2})\b/);
  if (!matchYear) return { years: null, text: "" };
  const diff = getCurrentYearWita() - Number(matchYear[1]);
  if (diff < 0 || diff > 50) return { years: null, text: "" };
  return { years: diff, text: `${diff} TAHUN` };
}

export function calculateKetGraduasi(row, getCellValue = getKpmCellValue, masaTahun) {
  const komponen = String(getCellValue(row, "KOMPONEN") || "").toUpperCase();
  const ketEkonomi = String(getCellValue(row, "KET EKONOMI") || "").toUpperCase();

  const hasLansia = komponen.includes("LANSIA");
  const hasDisabilitas =
    komponen.includes("DISABILITAS") ||
    komponen.includes("DISABILI") ||
    komponen.includes("CACAT");

  if (hasLansia || hasDisabilitas) return "TIDAK BISA DI GRADUASI";

  const isMampu =
    ketEkonomi.includes("MAMPU") &&
    !ketEkonomi.includes("TIDAK MAMPU") &&
    !ketEkonomi.includes("BELUM MAMPU") &&
    !ketEkonomi.includes("KURANG MAMPU");

  if (isMampu) return "BISA DI GRADUASI (MAMPU)";
  if (masaTahun !== null && masaTahun > 5) return "BISA DI GRADUASI (> 5 TAHUN)";
  return "BELUM BISA DI GRADUASI";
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
  if (colSet.has("MASA KEPESERTAAN") && masa.text) {
    next["MASA KEPESERTAAN"] = masa.text;
  }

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
  const rawKet = String(getCellValue(row, "KET GRADUASI") || "").toUpperCase();
  return isGraduasiTextEligible(autoKet) || isGraduasiTextEligible(rawKet);
}

export function processExcelUploadWithRules(existingRows = [], incomingRows = [], activeColumns = []) {
  const baseRows = (Array.isArray(existingRows) ? existingRows : []).map((r, i) => {
    const norm = normalizeKpmRow(r);
    return { ...norm, id: sanitizeKpmKey(norm.id || buildKpmDedupKey(norm, i)) };
  });

  const nikSet = new Set();
  const kkNameSet = new Set();

  baseRows.forEach((row) => {
    const nik = getRowNik(row);
    if (nik.length >= 8) nikSet.add(nik);
    buildKkNameKeys(row).forEach((k) => kkNameSet.add(k));
  });

  const nextRows = [...baseRows];
  let insertedCount = 0;
  let rejectedNikCount = 0;
  let rejectedKkNamaCount = 0;
  const rejectedSamples = [];

  (Array.isArray(incomingRows) ? incomingRows : []).forEach((raw, i) => {
    const norm = normalizeKpmRow(raw);
    const nik = getRowNik(norm);
    const kk = getRowNoKk(norm);
    const names = getRowCandidateNames(norm);
    const kkKeys = buildKkNameKeys(norm);

    if (nik.length >= 8) {
      if (nikSet.has(nik)) {
        rejectedNikCount += 1;
        if (rejectedSamples.length < 5) {
          rejectedSamples.push(`NIK ${nik} (${names[0] || "-"})`);
        }
        return;
      }
    } else if (kkKeys.length > 0) {
      const matchedKkName = kkKeys.some((k) => kkNameSet.has(k));
      if (matchedKkName) {
        rejectedKkNamaCount += 1;
        if (rejectedSamples.length < 5) {
          rejectedSamples.push(`NO KK ${kk} + ${names[0] || "-"}`);
        }
        return;
      }
    }

    const dedupKey = sanitizeKpmKey(buildKpmDedupKey(norm, nextRows.length + i));
    const finalRow = applyAutoFormulasToRow(
      { ...norm, id: dedupKey },
      activeColumns,
      getKpmCellValue
    );
    nextRows.push(finalRow);
    insertedCount += 1;

    if (nik.length >= 8) nikSet.add(nik);
    kkKeys.forEach((k) => kkNameSet.add(k));
  });

  return {
    rows: nextRows,
    insertedCount,
    rejectedNikCount,
    rejectedKkNamaCount,
    rejectedSamples,
  };
}
