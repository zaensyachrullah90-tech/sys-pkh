import React, { useEffect, useMemo, useRef, useState } from "react";
import { ref, update, remove, onValue, set } from "firebase/database";
import * as XLSX from "xlsx";
import { db } from "../config/firebase";
import {
  BASE_KPM_COLUMNS,
  normalizeKey,
  parseExcelSmart,
  exportRowsToExcel,
  exportRowsToCSV,
  getWitaNow,
  sanitizeFirebaseObject,
} from "../services/excelService";
import {
  computeAutoFormulaValue,
  applyAutoFormulasToRow,
  formatChecklistDisplay,
} from "../utils/kpmAutoFormula";
import {
  Upload,
  Search,
  Plus,
  Pencil,
  Trash2,
  Download,
  Columns,
  X,
  CheckCircle2,
  AlertTriangle,
  Printer,
  RotateCcw,
  Layers,
  Wand2,
  CheckSquare,
  Square,
  ShieldCheck,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Lock,
  Unlock,
  Pin,
  PinOff,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  SlidersHorizontal,
  Sparkles,
  KeyRound,
} from "lucide-react";

const PREFERRED_ORDER = [
  "NO KK",
  "NIK",
  "NAMA",
  "KABUPATEN",
  "KECAMATAN",
  "DESA/KELURAHAN",
  "NAMA KEPALA KELUARGA",
  "NIK PENGURUS PKH",
  "NAMA PENGURUS",
  "ISTRI",
  "TANGGAL LAHIR",
  "UMUR",
  "TTL",
  "ALAMAT",
  "RT RW",
  "RT",
  "RW",
  "DESIL",
  "KOHOR",
  "MASA KEPESERTAAN",
  "NO REK",
  "BANK",
  "KOMPONEN",
  "BANTUAN",
  "USAHA",
  "MINAT BAKAT",
  "GRADUASI",
  "KET EKONOMI",
  "KET GRADUASI",
  "STATUS PERLINSOS",
  "STATUS",
  "NO.TELPOM",
  "NO HP",
  "UPDATE_WITA",
];

const HEADER_ALIASES = {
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
    "desa",
    "kelurahan",
    "desa kelurahan",
    "nama desa",
    "nama kelurahan",
    "kampung",
    "desakelurahan",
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
  "KET GRADUASI": ["ket graduasi", "ket. graduasi", "keterangan graduasi", "catatan graduasi"],
  "STATUS PERLINSOS": ["status perlinsos", "perlinsos", "status bansos"],
  STATUS: ["status", "status kpm", "status bantuan", "keterangan"],
  UPDATE_WITA: ["update_wita", "update wita", "updated_at", "tanggal update"],
};

const DROPDOWN_PRESETS = {
  DESIL: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"],
  BANK: ["BRI", "BNI", "MANDIRI", "BTN", "BANK KALSEL", "BSI"],
  GRADUASI: ["BELUM", "PROSES", "MANDIRI", "SEJAHTERA", "ALAMI"],
  STATUS: ["AKTIF", "TIDAK AKTIF", "MENINGGAL", "PINDAH", "GRADUASI"],
  "STATUS PERLINSOS": ["AKTIF", "NONAKTIF", "TERVERIFIKASI", "SUSPEND"],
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

const HIDDEN_DISPLAY_HEADERS = new Set(["NO", "ID", "UPDATEDAT", "CREATEDAT"]);
const CRUD_UNLOCK_CODE = "123456";
const PAGE_SIZE_OPTIONS = [25, 50, 100, "ALL"];
const CHECKBOX_COL_WIDTH = 44;
const NO_COL_WIDTH = 52;

function safeGetStorage(key, fallback = null) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
}

function safeSetStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // abaikan error kuota/storage
  }
}

function safeRemoveStorage(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // abaikan error storage
  }
}

function encodeFbKey(rawKey) {
  return String(rawKey ?? "")
    .replace(/%/g, "%25")
    .replace(/\//g, "__SLASH__")
    .replace(/\./g, "__DOT__")
    .replace(/#/g, "__HASH__")
    .replace(/\$/g, "__DOLLAR__")
    .replace(/\[/g, "__LBRACKET__")
    .replace(/\]/g, "__RBRACKET__");
}

function decodeFbKey(encodedKey) {
  return String(encodedKey ?? "")
    .replace(/__SLASH__/g, "/")
    .replace(/__DOT__/g, ".")
    .replace(/__HASH__/g, "#")
    .replace(/__DOLLAR__/g, "$")
    .replace(/__LBRACKET__/g, "[")
    .replace(/__RBRACKET__/g, "]")
    .replace(/%25/g, "%");
}

function flattenAndDecodeFirebaseRow(obj = {}, prefix = "") {
  const result = {};
  if (!obj || typeof obj !== "object") return result;

  for (const [rawKey, value] of Object.entries(obj)) {
    const decodedKey = decodeFbKey(rawKey);
    const fullKey = prefix ? `${prefix}/${decodedKey}` : decodedKey;

    if (
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).length > 0
    ) {
      Object.assign(result, flattenAndDecodeFirebaseRow(value, fullKey));
    } else {
      result[fullKey] = value === null || value === undefined ? "" : value;
    }
  }
  return result;
}

function prepareRowForFirebase(row = {}) {
  const cleaned = sanitizeFirebaseObject ? sanitizeFirebaseObject(row) : { ...row };
  const safeObj = {};
  for (const [k, v] of Object.entries(cleaned)) {
    if (v === undefined || k === "NO") continue;
    safeObj[encodeFbKey(k)] = v === null ? "" : v;
  }
  return safeObj;
}

function cleanHeaderLabel(raw) {
  return String(raw ?? "")
    .replace(/\u00A0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function compactKey(raw) {
  return cleanHeaderLabel(raw)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function canonicalHeader(rawKey) {
  const cleaned = cleanHeaderLabel(rawKey);
  if (!cleaned) return "";
  const lower = cleaned.toLowerCase();
  const compact = compactKey(cleaned);

  for (const [target, aliases] of Object.entries(HEADER_ALIASES)) {
    if (
      lower === target.toLowerCase() ||
      compact === compactKey(target) ||
      aliases.some((a) => lower === a || compact === compactKey(a))
    ) {
      return target;
    }
  }
  return cleaned.toUpperCase();
}

function getCellValue(row, col) {
  if (!row || typeof row !== "object") return "";
  if (row[col] !== undefined && row[col] !== null && String(row[col]).trim() !== "") {
    return row[col];
  }
  const targetCompact = compactKey(col);
  const aliases = HEADER_ALIASES[col] || [];
  const candidateCompacts = new Set([targetCompact, ...aliases.map((a) => compactKey(a))]);

  for (const [k, v] of Object.entries(row)) {
    if (SYSTEM_META_KEYS.has(k)) continue;
    if (v === undefined || v === null || String(v).trim() === "") continue;
    const kc = compactKey(k);
    if (candidateCompacts.has(kc) || kc === compactKey(normalizeKey(col))) {
      return v;
    }
  }
  return "";
}

function parseChecklistValues(rawVal) {
  const formatted = formatChecklistDisplay(rawVal);
  if (Array.isArray(formatted) && formatted.length > 0) return formatted;
  if (Array.isArray(rawVal)) {
    return Array.from(new Set(rawVal.map((x) => cleanHeaderLabel(x)).filter(Boolean)));
  }
  const s = String(rawVal ?? "").trim();
  if (!s) return [];
  return Array.from(
    new Set(
      s
        .split(/[;,|]+/)
        .map((x) => cleanHeaderLabel(x))
        .filter(Boolean)
    )
  );
}

function getChecklistItemCount(checklistArr, opt) {
  const target = String(opt || "").trim().toUpperCase();
  if (!target) return 0;
  let total = 0;
  for (const item of checklistArr || []) {
    const s = String(item || "").trim();
    const m = s.match(/^(\d+)\s+(.+)$/i);
    if (m) {
      const qty = Number(m[1]);
      const label = m[2].trim().toUpperCase();
      if (label === target) total += Number.isFinite(qty) && qty > 0 ? qty : 1;
    } else if (s.toUpperCase() === target) {
      total += 1;
    }
  }
  return total;
}

function setChecklistItemCount(checklistArr, opt, nextCount) {
  const target = String(opt || "").trim().toUpperCase();
  const kept = (checklistArr || []).filter((item) => {
    const s = String(item || "").trim();
    const m = s.match(/^(\d+)\s+(.+)$/i);
    const label = (m ? m[2] : s).trim().toUpperCase();
    return label !== target;
  });
  const count = Math.max(0, Number(nextCount) || 0);
  if (count === 1) kept.push(target);
  else if (count > 1) kept.push(`${count} ${target}`);
  return kept;
}

function isRowGraduasiEligible(row) {
  const autoKet = computeAutoFormulaValue(row, "KET GRADUASI", getCellValue);
  const rawKet = String(getCellValue(row, "KET GRADUASI") || "").toUpperCase();
  const combined = `${String(autoKet || "").toUpperCase()} ${rawKet}`.trim();
  if (!combined) return false;
  if (
    combined.includes("TIDAK BISA DI GRADUASI") ||
    combined.includes("BELUM BISA DI GRADUASI") ||
    combined.includes("TIDAK BISA GRADUASI")
  ) {
    return false;
  }
  return (
    combined.includes("BISA DI GRADUASI") ||
    combined.includes("BISA GRADUASI") ||
    combined.includes("SIAP GRADUASI")
  );
}

function digitsOnly(val) {
  return String(val ?? "").replace(/\D+/g, "").trim();
}

function formatRupiah(val) {
  const num = Number(String(val ?? "").replace(/[^\d.-]+/g, ""));
  if (Number.isNaN(num) || String(val ?? "").trim() === "") return String(val ?? "");
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

function normalizeNameKey(val) {
  return String(val ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildDedupKey(row, fallbackIdx = 0) {
  const nik = digitsOnly(getCellValue(row, "NIK") || row?.nik);
  if (nik.length >= 8) return `nik_${nik}`;

  const kk = digitsOnly(getCellValue(row, "NO KK") || row?.noKK);
  const nama = normalizeNameKey(
    getCellValue(row, "NAMA") ||
      getCellValue(row, "NAMA KEPALA KELUARGA") ||
      getCellValue(row, "NAMA PENGURUS") ||
      row?.nama ||
      row?.kepalaKeluarga
  );
  const desa = normalizeNameKey(getCellValue(row, "DESA/KELURAHAN") || "");

  if (kk && nama) return `kk_${kk}_${nama.replace(/\s+/g, "_")}`;
  if (kk && desa) return `kk_${kk}_${desa.replace(/\s+/g, "_")}`;
  if (kk) return `kk_${kk}`;
  if (nama) return `nama_${nama.replace(/\s+/g, "_")}`;
  return `row_${fallbackIdx}`;
}

function sanitizeFirebaseKey(key) {
  return String(key || "item").replace(/[.#$/[\]]/g, "_");
}

function smartNormalizeRow(row = {}) {
  const out = {};
  for (const [k, v] of Object.entries(row || {})) {
    if (k === "NO") continue;
    if (SYSTEM_META_KEYS.has(k)) {
      out[k] = v;
      continue;
    }
    const label = canonicalHeader(k) || cleanHeaderLabel(k);
    if (!label || label === "NO") continue;
    const hasVal = v !== undefined && v !== null && String(v).trim() !== "";
    if (hasVal || !(label in out)) {
      out[label] = hasVal ? v : out[label] ?? "";
    }
  }
  for (const target of Object.keys(HEADER_ALIASES)) {
    const val = getCellValue(out, target);
    if (val !== "" && (out[target] === undefined || String(out[target]).trim() === "")) {
      out[target] = val;
    }
  }
  const namaVal = String(getCellValue(out, "NAMA") || "").trim();
  const kkNamaVal = String(getCellValue(out, "NAMA KEPALA KELUARGA") || "").trim();
  if (namaVal && !kkNamaVal) out["NAMA KEPALA KELUARGA"] = namaVal;
  if (kkNamaVal && !namaVal) out["NAMA"] = kkNamaVal;
  return out;
}

function mergeTwoRows(existing, incoming) {
  const base = smartNormalizeRow(existing || {});
  const next = smartNormalizeRow(incoming || {});
  const merged = { ...base };

  for (const [k, v] of Object.entries(next)) {
    if (SYSTEM_META_KEYS.has(k)) {
      if (k !== "id") merged[k] = v;
      continue;
    }
    const strV = String(v ?? "").trim();
    if (strV !== "" && strV !== "-") {
      merged[k] = v;
    } else if (!(k in merged)) {
      merged[k] = "";
    }
  }
  merged.id = base.id || next.id;
  return smartNormalizeRow(merged);
}

function deduplicateKpmRows(rows = []) {
  const map = new Map();
  const duplicateIds = [];

  rows.forEach((raw, idx) => {
    const norm = smartNormalizeRow(raw);
    const dedupKey = sanitizeFirebaseKey(buildDedupKey(norm, idx));
    const currentId = norm.id ? sanitizeFirebaseKey(norm.id) : dedupKey;

    if (!map.has(dedupKey)) {
      map.set(dedupKey, { ...norm, id: dedupKey });
      if (currentId !== dedupKey && norm.id) {
        duplicateIds.push(String(norm.id));
      }
    } else {
      const prev = map.get(dedupKey);
      map.set(dedupKey, { ...mergeTwoRows(prev, norm), id: dedupKey });
      if (norm.id && String(norm.id) !== dedupKey) {
        duplicateIds.push(String(norm.id));
      }
    }
  });

  return {
    uniqueRows: Array.from(map.values()),
    duplicateIds: Array.from(new Set(duplicateIds)),
  };
}

function detectBestHeaderRowIndex(matrix = []) {
  const knownTokens = new Set([
    "no",
    "nik",
    "nokk",
    "kk",
    "nama",
    "ttl",
    "desa",
    "kelurahan",
    "desakelurahan",
    "kecamatan",
    "kabupaten",
    "alamat",
    "komponen",
    "bank",
    "rek",
    "norek",
    "hp",
    "telp",
    "kohor",
    "status",
    "istri",
    "pengurus",
    "desil",
    "bantuan",
    "rt",
    "rw",
  ]);

  let bestIdx = 0;
  let bestScore = -1;
  const maxScan = Math.min(matrix.length, 15);

  for (let i = 0; i < maxScan; i++) {
    const row = matrix[i];
    if (!Array.isArray(row)) continue;

    let nonEmptyCount = 0;
    let keywordHits = 0;

    row.forEach((cell) => {
      const cleaned = cleanHeaderLabel(cell);
      if (!cleaned) return;
      nonEmptyCount += 1;
      const ck = compactKey(cleaned);
      if (knownTokens.has(ck) || Array.from(knownTokens).some((tk) => ck.includes(tk))) {
        keywordHits += 1;
      }
    });

    const score = keywordHits * 10 + nonEmptyCount;
    if (nonEmptyCount > 0 && score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function matrixToObjects(matrix = []) {
  if (!Array.isArray(matrix) || matrix.length === 0) return { headers: [], rows: [] };

  const headerRowIdx = detectBestHeaderRowIndex(matrix);
  const headerLine = matrix[headerRowIdx];
  if (!Array.isArray(headerLine)) return { headers: [], rows: [] };

  let maxCols = headerLine.length;
  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    if (Array.isArray(matrix[r]) && matrix[r].length > maxCols) {
      maxCols = matrix[r].length;
    }
  }

  const usedCounts = {};
  const rawHeaders = [];
  for (let i = 0; i < maxCols; i++) {
    const cleaned = cleanHeaderLabel(headerLine[i]);
    let baseHeader = cleaned ? canonicalHeader(cleaned) : `KOLOM_${i + 1}`;
    if (usedCounts[baseHeader]) {
      usedCounts[baseHeader] += 1;
      baseHeader = `${baseHeader}_${usedCounts[baseHeader]}`;
    } else {
      usedCounts[baseHeader] = 1;
    }
    rawHeaders.push(baseHeader);
  }

  const headers = Array.from(new Set(rawHeaders.filter((h) => !HIDDEN_DISPLAY_HEADERS.has(h))));
  const rows = [];

  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const line = matrix[r];
    if (!Array.isArray(line) || line.every((c) => cleanHeaderLabel(c) === "")) continue;
    const obj = {};
    rawHeaders.forEach((h, idx) => {
      if (HIDDEN_DISPLAY_HEADERS.has(h)) return;
      obj[h] = line[idx] ?? "";
    });
    rows.push(smartNormalizeRow(obj));
  }
  return { headers, rows };
}

async function readAllHeadersAndRowsFromFile(file) {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array", raw: false });

  const allHeaders = new Set();
  const allRows = [];

  for (const sheetName of wb.SheetNames || []) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;

    const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
    const { headers, rows } = matrixToObjects(matrix);
    headers.forEach((h) => allHeaders.add(h));

    const sheetDesa = cleanHeaderLabel(sheetName).toUpperCase();

    rows.forEach((r) => {
      const normalized = smartNormalizeRow(r);
      const existingDesa = String(getCellValue(normalized, "DESA/KELURAHAN") || "").trim();
      if (!existingDesa && sheetDesa) {
        normalized["DESA/KELURAHAN"] = sheetDesa;
      }

      const rtVal = String(getCellValue(normalized, "RT") || "").trim();
      const rwVal = String(getCellValue(normalized, "RW") || "").trim();
      const rtrwVal = String(getCellValue(normalized, "RT RW") || "").trim();
      if (!rtrwVal && (rtVal || rwVal)) {
        normalized["RT RW"] = `${rtVal || "00"}/${rwVal || "00"}`;
      }

      allRows.push(normalized);
    });
  }

  if (allRows.length > 0) {
    allHeaders.add("DESA/KELURAHAN");
  }

  return {
    headers: Array.from(allHeaders),
    rows: allRows,
  };
}

function parseDateSortable(raw) {
  if (!raw) return 0;
  const s = String(raw).trim();
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) return parsed;
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    const t = Date.parse(`${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`);
    if (!Number.isNaN(t)) return t;
  }
  return 0;
}

function toTitleCase(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function escapeHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function chunkArray(arr, size = 300) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) chunks.push(arr.slice(i, i + size));
  return chunks;
}

function getColumnWidth(col) {
  const c = String(col || "").toUpperCase();
  if (c === "NAMA" || c === "NAMA KEPALA KELUARGA" || c === "ALAMAT") return 210;
  if (c === "NO KK" || c === "NIK" || c === "NIK PENGURUS PKH" || c === "NO REK") return 165;
  if (c === "DESA/KELURAHAN" || c === "KECAMATAN" || c === "KABUPATEN") return 155;
  if (c === "RT" || c === "RW" || c === "DESIL" || c === "RT RW") return 85;
  return 140;
}

export default function DataKPM({ kpmList = [], extraColumns = [], onLocalSync, onNotify }) {
  const [isCrudUnlocked, setIsCrudUnlocked] = useState(false);

  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminPinInput, setAdminPinInput] = useState("");
  const [adminShowPin, setAdminShowPin] = useState(false);
  const [adminErrorShake, setAdminErrorShake] = useState(false);
  const [adminErrorText, setAdminErrorText] = useState("");
  const pendingAdminActionRef = useRef(null);

  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== "undefined" ? window.innerWidth : 1280,
    height: typeof window !== "undefined" ? window.innerHeight : 800,
  }));

  useEffect(() => {
    const onResize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    };
  }, []);

  const isMobilePortrait = viewport.width < 640;
  const isMobileLandscape =
    viewport.width >= 640 && viewport.width < 1024 && viewport.height < 520;
  const isCompactViewport = viewport.width < 768;

  const [pageSize, setPageSize] = useState(() => {
    const saved = safeGetStorage("ebukbes_kpm_pagesize", "25");
    if (saved === "ALL") return "ALL";
    const n = Number(saved);
    return [25, 50, 100].includes(n) ? n : 25;
  });
  const [currentPage, setCurrentPage] = useState(() => {
    const saved = Number(safeGetStorage("ebukbes_kpm_page", "1"));
    return Number.isFinite(saved) && saved >= 1 ? saved : 1;
  });

  useEffect(() => {
    safeSetStorage("ebukbes_kpm_active_tab", "kpm");
    if (typeof window !== "undefined" && window.location.hash !== "#kpm") {
      try {
        window.history.replaceState(null, "", "#kpm");
      } catch {
        // abaikan jika dibatasi browser
      }
    }
  }, []);

  useEffect(() => {
    safeSetStorage("ebukbes_kpm_page", String(currentPage));
  }, [currentPage]);

  const [search, setSearch] = useState("");
  const [filterDesa, setFilterDesa] = useState("SEMUA");
  const [filterKec, setFilterKec] = useState("SEMUA");
  const [filterKab, setFilterKab] = useState("SEMUA");

  const [sortBy, setSortBy] = useState("DEFAULT");
  const [sortDir, setSortDir] = useState("asc");

  const [selectedIds, setSelectedIds] = useState([]);

  const [showColsPanel, setShowColsPanel] = useState(false);
  const [newColName, setNewColName] = useState("");
  const [renameTarget, setRenameTarget] = useState("");
  const [renameValue, setRenameValue] = useState("");
  const [dragCol, setDragCol] = useState(null);

  const [customColumnOrder, setCustomColumnOrder] = useState(() => {
    try {
      const saved = JSON.parse(safeGetStorage("ebukbes_col_order", "[]"));
      return Array.isArray(saved) ? saved.map(canonicalHeader).filter(Boolean) : [];
    } catch {
      return [];
    }
  });

  const [frozenColumns, setFrozenColumns] = useState(() => {
    try {
      const saved = JSON.parse(safeGetStorage("ebukbes_frozen_cols", "null"));
      if (Array.isArray(saved) && saved.length > 0) {
        return saved.map(canonicalHeader).filter(Boolean);
      }
    } catch {
      // abaikan
    }
    return ["NAMA"];
  });

  const [hiddenHeaders, setHiddenHeaders] = useState(() => {
    try {
      const saved = JSON.parse(safeGetStorage("ebukbes_hidden_cols", "[]"));
      return Array.isArray(saved) ? saved.map(canonicalHeader).filter(Boolean) : [];
    } catch {
      return [];
    }
  });

  const [deletedHeaders, setDeletedHeaders] = useState(() => {
    try {
      const saved = JSON.parse(safeGetStorage("ebukbes_deleted_cols", "[]"));
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });

  const [fieldConfigs, setFieldConfigs] = useState(() => {
    try {
      const saved = JSON.parse(safeGetStorage("ebukbes_field_configs", "{}"));
      return saved && typeof saved === "object" ? saved : {};
    } catch {
      return {};
    }
  });
  const [showFieldConfig, setShowFieldConfig] = useState(false);
  const [configTargetCol, setConfigTargetCol] = useState("STATUS");
  const [configType, setConfigType] = useState("text");
  const [configOptionsText, setConfigOptionsText] = useState("");
  const [configStrictSelect, setConfigStrictSelect] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState({});
  const [customSelectFields, setCustomSelectFields] = useState({});

  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkScope, setBulkScope] = useState("SELECTED");
  const [bulkField, setBulkField] = useState("KECAMATAN");
  const [bulkValue, setBulkValue] = useState("");
  const [bulkReplaceFrom, setBulkReplaceFrom] = useState("");
  const [bulkMode, setBulkMode] = useState("SET");

  const [formatModalOpen, setFormatModalOpen] = useState(false);
  const [formatScope, setFormatScope] = useState("ALL");
  const [textCaseMode, setTextCaseMode] = useState("UPPER");
  const [trimSpaces, setTrimSpaces] = useState(true);
  const [cleanDigitsId, setCleanDigitsId] = useState(true);
  const [presetKab, setPresetKab] = useState("");
  const [presetKec, setPresetKec] = useState("");
  const [presetDesa, setPresetDesa] = useState("");
  const [presetStatus, setPresetStatus] = useState("");

  const [toasts, setToasts] = useState([]);
  const [loadingDb, setLoadingDb] = useState(true);
  const [importing, setImporting] = useState(false);
  const [busySync, setBusySync] = useState(false);

  const tableScrollRef = useRef(null);
  const clearedByUserRef = useRef(false);
  const toastTimerRef = useRef({});
  const remoteViewApplyRef = useRef(false);
  const viewSyncTimerRef = useRef(null);
  const lastViewTsRef = useRef(0);
  const firstFilterMountRef = useRef(true);

  const pushToast = (title, message, variant = "success") => {
    const duration = 5000;
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, message, variant, duration }]);
    try {
      onNotify?.(title, message);
    } catch {
      // abaikan jika parent notify error
    }

    toastTimerRef.current[id] = window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
      delete toastTimerRef.current[id];
    }, duration);
  };

  useEffect(() => {
    return () => {
      Object.values(toastTimerRef.current).forEach((timerId) => window.clearTimeout(timerId));
      if (viewSyncTimerRef.current) window.clearTimeout(viewSyncTimerRef.current);
    };
  }, []);

  const deletedHeadersSet = useMemo(
    () => new Set(deletedHeaders.map((h) => canonicalHeader(h))),
    [deletedHeaders]
  );
  const hiddenHeadersSet = useMemo(
    () => new Set(hiddenHeaders.map((h) => canonicalHeader(h))),
    [hiddenHeaders]
  );

  const requireCrudAccess = (actionLabel = "melakukan perubahan", afterUnlock = null) => {
    if (isCrudUnlocked) return true;
    pendingAdminActionRef.current = typeof afterUnlock === "function" ? afterUnlock : null;
    pushToast("Mode View (Terkunci)", `Masukkan kode Admin untuk ${actionLabel}.`, "info");
    setAdminErrorText("");
    setAdminPinInput("");
    setAdminModalOpen(true);
    return false;
  };

  const handleToggleLock = () => {
    if (isCrudUnlocked) {
      setIsCrudUnlocked(false);
      setShowFieldConfig(false);
      setShowColsPanel(false);
      setBulkModalOpen(false);
      setFormatModalOpen(false);
      setSelectedIds([]);
      pendingAdminActionRef.current = null;
      pushToast(
        "Mode View Aktif",
        "Aksi massal, hapus & kolom dikunci. Klik nama tetap bisa edit.",
        "info"
      );
      return;
    }
    pendingAdminActionRef.current = null;
    setAdminErrorText("");
    setAdminPinInput("");
    setAdminModalOpen(true);
  };

  const handleSubmitAdminPin = (e) => {
    e.preventDefault();
    if (String(adminPinInput).trim() === CRUD_UNLOCK_CODE) {
      setIsCrudUnlocked(true);
      setAdminModalOpen(false);
      setAdminPinInput("");
      setAdminErrorText("");
      pushToast(
        "Admin Terbuka",
        "Ceklis, tambah, edit massal, format, kolom & hapus aktif.",
        "success"
      );
      const cb = pendingAdminActionRef.current;
      pendingAdminActionRef.current = null;
      if (cb) {
        window.setTimeout(() => cb(), 40);
      }
    } else {
      setAdminErrorText("Kode Admin salah. Coba lagi.");
      setAdminErrorShake(true);
      window.setTimeout(() => setAdminErrorShake(false), 450);
    }
  };

  const publishViewSettingsToFirebase = (override = {}) => {
    if (remoteViewApplyRef.current) return;
    const nowTs = Date.now();
    lastViewTsRef.current = nowTs;

    const payload = {
      updatedAtMs: nowTs,
      updatedAtWita: getWitaNow(),
      customColumnOrder: override.customColumnOrder ?? customColumnOrder,
      frozenColumns: override.frozenColumns ?? frozenColumns,
      hiddenHeaders: override.hiddenHeaders ?? hiddenHeaders,
      deletedHeaders: override.deletedHeaders ?? deletedHeaders,
      fieldConfigs: override.fieldConfigs ?? fieldConfigs,
      pageSize: override.pageSize ?? pageSize,
    };

    if (viewSyncTimerRef.current) window.clearTimeout(viewSyncTimerRef.current);
    viewSyncTimerRef.current = window.setTimeout(() => {
      set(ref(db, "schema/kpmViewSettings"), payload).catch(() => {});
    }, 180);
  };

  useEffect(() => {
    setLoadingDb(true);

    const kpmRef = ref(db, "kpm");
    const schemaRef = ref(db, "schema/kpmColumns");
    const viewSettingsRef = ref(db, "schema/kpmViewSettings");

    const unsubKpm = onValue(
      kpmRef,
      (snapshot) => {
        const val = snapshot.val();
        const rawList =
          val && typeof val === "object"
            ? Object.entries(val).map(([id, item]) => {
                const decodedItem =
                  item && typeof item === "object" ? flattenAndDecodeFirebaseRow(item) : {};
                return { id, ...decodedItem };
              })
            : [];

        if (rawList.length === 0 && clearedByUserRef.current) {
          clearedByUserRef.current = false;
          safeSetStorage("ebukbes_kpm", JSON.stringify([]));
          onLocalSync?.({ kpmList: [] });
          setLoadingDb(false);
          return;
        }

        const { uniqueRows } = deduplicateKpmRows(rawList);
        safeSetStorage("ebukbes_kpm", JSON.stringify(uniqueRows));
        onLocalSync?.({ kpmList: uniqueRows });
        setLoadingDb(false);
      },
      (err) => {
        setLoadingDb(false);
        pushToast("Gagal Baca Database", `Gagal membaca database (kpm): ${err.message}`, "error");
      }
    );

    const unsubSchema = onValue(
      schemaRef,
      (snapshot) => {
        const val = snapshot.val();
        if (Array.isArray(val)) {
          const mappedCols = Array.from(
            new Set(
              val
                .map((c) => canonicalHeader(decodeFbKey(c)))
                .filter((c) => c && !HIDDEN_DISPLAY_HEADERS.has(c))
            )
          );
          safeSetStorage("ebukbes_cols", JSON.stringify(mappedCols));
          onLocalSync?.({ extraColumns: mappedCols });
        }
      },
      (err) => {
        pushToast("Gagal Baca Schema", `Gagal membaca schema kolom: ${err.message}`, "error");
      }
    );

    const unsubView = onValue(
      viewSettingsRef,
      (snapshot) => {
        const cfg = snapshot.val();
        if (!cfg || typeof cfg !== "object") return;
        const remoteTs = Number(cfg.updatedAtMs || 0);
        if (remoteTs && remoteTs <= lastViewTsRef.current) return;
        lastViewTsRef.current = remoteTs || Date.now();

        remoteViewApplyRef.current = true;
        try {
          if (Array.isArray(cfg.customColumnOrder)) {
            const nextOrder = cfg.customColumnOrder.map(canonicalHeader).filter(Boolean);
            setCustomColumnOrder(nextOrder);
            safeSetStorage("ebukbes_col_order", JSON.stringify(nextOrder));
          }
          if (Array.isArray(cfg.frozenColumns)) {
            const nextFrozen = cfg.frozenColumns.map(canonicalHeader).filter(Boolean);
            setFrozenColumns(nextFrozen);
            safeSetStorage("ebukbes_frozen_cols", JSON.stringify(nextFrozen));
          }
          if (Array.isArray(cfg.hiddenHeaders)) {
            const nextHidden = cfg.hiddenHeaders.map(canonicalHeader).filter(Boolean);
            setHiddenHeaders(nextHidden);
            safeSetStorage("ebukbes_hidden_cols", JSON.stringify(nextHidden));
          }
          if (Array.isArray(cfg.deletedHeaders)) {
            const nextDeleted = cfg.deletedHeaders.map(canonicalHeader).filter(Boolean);
            setDeletedHeaders(nextDeleted);
            safeSetStorage("ebukbes_deleted_cols", JSON.stringify(nextDeleted));
          }
          if (cfg.fieldConfigs && typeof cfg.fieldConfigs === "object") {
            setFieldConfigs(cfg.fieldConfigs);
            safeSetStorage("ebukbes_field_configs", JSON.stringify(cfg.fieldConfigs));
          }
          if (cfg.pageSize !== undefined) {
            const ps =
              cfg.pageSize === "ALL"
                ? "ALL"
                : [25, 50, 100].includes(Number(cfg.pageSize))
                ? Number(cfg.pageSize)
                : 25;
            setPageSize(ps);
            safeSetStorage("ebukbes_kpm_pagesize", String(ps));
          }
        } finally {
          window.setTimeout(() => {
            remoteViewApplyRef.current = false;
          }, 80);
        }
      },
      () => {}
    );

    return () => {
      unsubKpm();
      unsubSchema();
      unsubView();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const normalizedKpmList = useMemo(
    () => deduplicateKpmRows(Array.isArray(kpmList) ? kpmList : []).uniqueRows,
    [kpmList]
  );

  const columns = useMemo(() => {
    const allFound = new Set(
      (BASE_KPM_COLUMNS || [])
        .map(canonicalHeader)
        .filter((c) => c && !HIDDEN_DISPLAY_HEADERS.has(c) && !deletedHeadersSet.has(c))
    );
    (extraColumns || []).forEach((c) => {
      const h = canonicalHeader(c);
      if (h && !HIDDEN_DISPLAY_HEADERS.has(h) && !deletedHeadersSet.has(h)) allFound.add(h);
    });
    normalizedKpmList.forEach((row) => {
      Object.keys(row || {}).forEach((k) => {
        if (SYSTEM_META_KEYS.has(k)) return;
        const h = canonicalHeader(k);
        if (h && !HIDDEN_DISPLAY_HEADERS.has(h) && !deletedHeadersSet.has(h)) allFound.add(h);
      });
    });

    const ordered = [];
    customColumnOrder.forEach((h) => {
      if (allFound.has(h)) {
        ordered.push(h);
        allFound.delete(h);
      }
    });
    PREFERRED_ORDER.forEach((h) => {
      if (allFound.has(h)) {
        ordered.push(h);
        allFound.delete(h);
      }
    });
    const remaining = Array.from(allFound).sort((a, b) => a.localeCompare(b, "id"));
    return [...ordered, ...remaining];
  }, [extraColumns, normalizedKpmList, deletedHeadersSet, customColumnOrder]);

  const frozenSet = useMemo(() => new Set(frozenColumns), [frozenColumns]);

  const getResponsiveColWidth = (col) => {
    const base = getColumnWidth(col);
    if (isMobilePortrait) return Math.min(base, 148);
    if (isMobileLandscape) return Math.min(base, 165);
    return base;
  };

  const effectiveDisplayColumns = useMemo(() => {
    const visible = columns.filter((c) => !hiddenHeadersSet.has(c));
    const frozen = visible.filter((c) => frozenSet.has(c));
    const normal = visible.filter((c) => !frozenSet.has(c));
    return [...frozen, ...normal];
  }, [columns, hiddenHeadersSet, frozenSet]);

  const effectiveFrozenLeftMap = useMemo(() => {
    const map = {};
    const baseOffset = (isCrudUnlocked ? CHECKBOX_COL_WIDTH : 0) + NO_COL_WIDTH;
    let currentLeft = baseOffset;
    effectiveDisplayColumns.forEach((col) => {
      if (frozenSet.has(col)) {
        map[col] = currentLeft;
        currentLeft += getResponsiveColWidth(col);
      }
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveDisplayColumns, frozenSet, isCrudUnlocked, viewport.width, viewport.height]);

  const kabOptions = useMemo(() => {
    const s = new Set(
      normalizedKpmList
        .map((r) => String(getCellValue(r, "KABUPATEN") || "").trim())
        .filter(Boolean)
    );
    return ["SEMUA", ...Array.from(s).sort((a, b) => a.localeCompare(b, "id"))];
  }, [normalizedKpmList]);

  const kecOptions = useMemo(() => {
    const s = new Set(
      normalizedKpmList
        .map((r) => String(getCellValue(r, "KECAMATAN") || "").trim())
        .filter(Boolean)
    );
    return ["SEMUA", ...Array.from(s).sort((a, b) => a.localeCompare(b, "id"))];
  }, [normalizedKpmList]);

  const desaOptions = useMemo(() => {
    const s = new Set(
      normalizedKpmList
        .map((r) => String(getCellValue(r, "DESA/KELURAHAN") || "").trim())
        .filter(Boolean)
    );
    return ["SEMUA", ...Array.from(s).sort((a, b) => a.localeCompare(b, "id"))];
  }, [normalizedKpmList]);

  const openFieldConfigFor = (col) => {
    const target = canonicalHeader(col);
    const existing = fieldConfigs[target] || {};
    const defaultOpts = DROPDOWN_PRESETS[target] || [];
    const mergedOpts = Array.isArray(existing.options) ? existing.options : defaultOpts;

    setConfigTargetCol(target);
    setConfigType(existing.type || (defaultOpts.length > 0 ? "select" : "text"));
    setConfigOptionsText(mergedOpts.join(", "));
    setConfigStrictSelect(Boolean(existing.strictSelect));
    setShowFieldConfig(true);
  };

  const handleSaveFieldConfig = (e) => {
    e.preventDefault();
    const target = canonicalHeader(configTargetCol);
    if (!target) return;

    const parsedOptions = Array.from(
      new Set(
        configOptionsText
          .split(",")
          .map((s) => cleanHeaderLabel(s))
          .filter(Boolean)
      )
    );

    const nextConfigs = {
      ...fieldConfigs,
      [target]: {
        type: configType,
        options: parsedOptions,
        strictSelect:
          configType === "select" || configType === "checkbox" ? configStrictSelect : false,
      },
    };

    setFieldConfigs(nextConfigs);
    safeSetStorage("ebukbes_field_configs", JSON.stringify(nextConfigs));
    publishViewSettingsToFirebase({ fieldConfigs: nextConfigs });
    setCustomSelectFields((prev) => ({ ...prev, [target]: false }));
    pushToast(
      "Aturan Field Tersimpan",
      `Tipe field "${target}" diset ke ${configType.toUpperCase()} (sinkron semua device).`,
      "success"
    );
  };

  const toggleFreezeColumn = (col) => {
    const target = canonicalHeader(col);
    if (!target) return;
    const exists = frozenColumns.includes(target);
    const next = exists
      ? frozenColumns.filter((c) => c !== target)
      : [...frozenColumns, target];
    setFrozenColumns(next);
    safeSetStorage("ebukbes_frozen_cols", JSON.stringify(next));
    publishViewSettingsToFirebase({ frozenColumns: next });
    pushToast(
      exists ? "Freeze Dilepas" : "Kolom Dibekukan",
      exists
        ? `Freeze "${target}" dilepas (sinkron semua device).`
        : `Kolom "${target}" dikunci di kiri (sinkron semua device).`,
      "info"
    );
  };

  const toggleHideColumn = (col) => {
    if (!requireCrudAccess("menyembunyikan header")) return;
    const target = canonicalHeader(col);
    if (!target) return;
    const exists = hiddenHeaders.includes(target);
    const next = exists ? hiddenHeaders.filter((c) => c !== target) : [...hiddenHeaders, target];
    setHiddenHeaders(next);
    safeSetStorage("ebukbes_hidden_cols", JSON.stringify(next));
    publishViewSettingsToFirebase({ hiddenHeaders: next });
    pushToast(
      exists ? "Header Ditampilkan" : "Header Disembunyikan",
      exists ? `Header "${target}" dimunculkan.` : `Header "${target}" disembunyikan.`,
      "info"
    );
  };

  const moveColumnOrder = (col, delta) => {
    if (!requireCrudAccess("menggeser header")) return;
    const idx = columns.indexOf(col);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= columns.length) return;
    const next = [...columns];
    const [picked] = next.splice(idx, 1);
    next.splice(targetIdx, 0, picked);
    setCustomColumnOrder(next);
    safeSetStorage("ebukbes_col_order", JSON.stringify(next));
    publishViewSettingsToFirebase({ customColumnOrder: next });
    pushToast("Urutan Diperbarui", `Header "${col}" digeser ke posisi ${targetIdx + 1}.`, "info");
  };

  const handleDropColumn = (targetCol) => {
    if (!isCrudUnlocked || !dragCol || dragCol === targetCol) {
      setDragCol(null);
      return;
    }
    const fromIdx = columns.indexOf(dragCol);
    const toIdx = columns.indexOf(targetCol);
    if (fromIdx < 0 || toIdx < 0) {
      setDragCol(null);
      return;
    }
    const next = [...columns];
    const [picked] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, picked);
    setCustomColumnOrder(next);
    safeSetStorage("ebukbes_col_order", JSON.stringify(next));
    publishViewSettingsToFirebase({ customColumnOrder: next });
    pushToast("Urutan Diperbarui", `Header "${dragCol}" dipindahkan ke "${targetCol}".`, "info");
    setDragCol(null);
  };

  const resetColumnOrder = () => {
    setCustomColumnOrder([]);
    safeRemoveStorage("ebukbes_col_order");
    publishViewSettingsToFirebase({ customColumnOrder: [] });
    pushToast("Urutan Direset", "Urutan header dikembalikan ke default.", "info");
  };

  useEffect(() => {
    if (columns.length > 0 && !columns.includes(bulkField)) {
      setBulkField(columns.includes("KECAMATAN") ? "KECAMATAN" : columns[0]);
    }
    if (!renameTarget && columns.length > 0) {
      const defaultTarget = columns.includes("NAMA") ? "NAMA" : columns[0];
      setRenameTarget(defaultTarget);
      setRenameValue(defaultTarget);
    }
  }, [columns, bulkField, renameTarget]);

  const getRowNameForSort = (row) =>
    String(
      getCellValue(row, "NAMA") ||
        getCellValue(row, "NAMA KEPALA KELUARGA") ||
        getCellValue(row, "NAMA PENGURUS") ||
        ""
    ).trim();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = normalizedKpmList.filter((row) => {
      const kabVal = String(getCellValue(row, "KABUPATEN") || "").trim();
      const kecVal = String(getCellValue(row, "KECAMATAN") || "").trim();
      const desaVal = String(getCellValue(row, "DESA/KELURAHAN") || "").trim();
      const okKab = filterKab === "SEMUA" || kabVal === filterKab;
      const okKec = filterKec === "SEMUA" || kecVal === filterKec;
      const okDesa = filterDesa === "SEMUA" || desaVal === filterDesa;

      const haystack = columns
        .map((c) => String(getCellValue(row, c) || "").toLowerCase())
        .join(" ");

      const okSearch = !q || haystack.includes(q);
      return okKab && okKec && okDesa && okSearch;
    });

    if (sortBy === "DEFAULT") return base;

    const dir = sortDir === "desc" ? -1 : 1;
    return [...base].sort((a, b) => {
      if (sortBy === "DATE") {
        const da = parseDateSortable(getCellValue(a, "UPDATE_WITA") || a.updatedAt);
        const dbVal = parseDateSortable(getCellValue(b, "UPDATE_WITA") || b.updatedAt);
        return (da - dbVal) * dir;
      }
      if (sortBy === "KECAMATAN") {
        const ka = String(getCellValue(a, "KECAMATAN") || "").trim();
        const kb = String(getCellValue(b, "KECAMATAN") || "").trim();
        const kecCmp = ka.localeCompare(kb, "id", { sensitivity: "base" }) * dir;
        if (kecCmp !== 0) return kecCmp;
        return getRowNameForSort(a).localeCompare(getRowNameForSort(b), "id", {
          sensitivity: "base",
        });
      }
      const va = String(getCellValue(a, sortBy) || "").trim();
      const vb = String(getCellValue(b, sortBy) || "").trim();
      const na = Number(va.replace(/\s+/g, ""));
      const nb = Number(vb.replace(/\s+/g, ""));
      if (va !== "" && vb !== "" && !Number.isNaN(na) && !Number.isNaN(nb)) {
        return (na - nb) * dir;
      }
      return va.localeCompare(vb, "id", { sensitivity: "base" }) * dir;
    });
  }, [normalizedKpmList, search, filterKab, filterKec, filterDesa, columns, sortBy, sortDir]);

  const totalPages = useMemo(() => {
    if (pageSize === "ALL") return 1;
    return Math.max(1, Math.ceil(filtered.length / pageSize));
  }, [filtered.length, pageSize]);

  useEffect(() => {
    if (firstFilterMountRef.current) {
      firstFilterMountRef.current = false;
      return;
    }
    setCurrentPage(1);
  }, [search, filterKab, filterKec, filterDesa, sortBy, sortDir, pageSize]);

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  const paginatedRows = useMemo(() => {
    if (pageSize === "ALL") return filtered;
    const start = (currentPage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, pageSize, currentPage]);

  const handleHeaderSort = (col) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir("asc");
    }
  };

  useEffect(() => {
    const existing = new Set(normalizedKpmList.map((r) => String(r.id)));
    setSelectedIds((prev) => prev.filter((id) => existing.has(String(id))));
  }, [normalizedKpmList]);

  const selectedSet = useMemo(() => new Set(selectedIds.map(String)), [selectedIds]);
  const allFilteredSelected =
    filtered.length > 0 && filtered.every((r) => selectedSet.has(String(r.id)));

  const toggleSelectRow = (id) => {
    if (!requireCrudAccess("menceklis data")) return;
    const key = String(id);
    setSelectedIds((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
    );
  };

  const toggleSelectAllFiltered = () => {
    if (!requireCrudAccess("menceklis semua data")) return;
    if (allFilteredSelected) {
      const removeSet = new Set(filtered.map((r) => String(r.id)));
      setSelectedIds((prev) => prev.filter((id) => !removeSet.has(String(id))));
    } else {
      const merged = new Set([...selectedIds, ...filtered.map((r) => String(r.id))]);
      setSelectedIds(Array.from(merged));
    }
  };

  const syncRowsToFirebase = async (rows, extraCols, deleteIds = [], extraPatch = {}) => {
    setBusySync(true);
    try {
      if (Array.isArray(extraCols)) {
        await set(ref(db, "schema/kpmColumns"), extraCols);
      }
      if (Array.isArray(deleteIds) && deleteIds.length > 0) {
        for (const batch of chunkArray(deleteIds, 300)) {
          const delPatch = {};
          batch.forEach((id) => {
            delPatch[`kpm/${id}`] = null;
          });
          await update(ref(db), delPatch);
        }
      }
      if (extraPatch && Object.keys(extraPatch).length > 0) {
        const entries = Object.entries(extraPatch);
        for (const batch of chunkArray(entries, 300)) {
          await update(ref(db), Object.fromEntries(batch));
        }
      }
      if (Array.isArray(rows) && rows.length > 0) {
        for (const batch of chunkArray(rows, 300)) {
          const patch = {};
          batch.forEach((r) => {
            patch[`kpm/${r.id}`] = prepareRowForFirebase(r);
          });
          await update(ref(db), patch);
        }
      }
    } finally {
      setBusySync(false);
    }
  };

  const openCreate = () => {
    if (!requireCrudAccess("menambah data KPM", () => openCreate())) return;
    setEditingId(null);
    const empty = {};
    columns.forEach((c) => (empty[c] = ""));
    setFormData(empty);
    setCustomSelectFields({});
    setShowFieldConfig(false);
    setModalOpen(true);
  };

  const openEdit = (row) => {
    if (!row) return;
    setEditingId(row.id);
    const copy = {};
    columns.forEach((c) => (copy[c] = getCellValue(row, c) ?? ""));
    setFormData(copy);
    setCustomSelectFields({});
    setShowFieldConfig(false);
    setModalOpen(true);
  };

  const saveRecord = async (e) => {
    e.preventDefault();
    const witaNow = getWitaNow();
    const candidate = smartNormalizeRow({
      ...formData,
      UPDATE_WITA: formData.UPDATE_WITA || witaNow,
      id: editingId || "",
      updatedAt: witaNow,
    });
    const candidateWithFormula = applyAutoFormulasToRow(candidate, columns, getCellValue);
    const dedupKey = sanitizeFirebaseKey(buildDedupKey(candidateWithFormula, Date.now()));
    const record = { ...candidateWithFormula, id: dedupKey };

    const deleteIds = editingId && editingId !== dedupKey ? [editingId] : [];
    const withoutOld = normalizedKpmList.filter((k) => k.id !== editingId && k.id !== dedupKey);
    const nextList = [...withoutOld, record];

    safeSetStorage("ebukbes_kpm", JSON.stringify(nextList));
    onLocalSync?.({ kpmList: nextList });

    try {
      await syncRowsToFirebase([record], null, deleteIds);
      pushToast(
        editingId ? "Update Tersimpan" : "Data Tersimpan",
        `"${getRowNameForSort(record) || dedupKey}" berhasil disimpan & disinkronkan.`,
        "success"
      );
    } catch (err) {
      pushToast(
        "Sync Tertunda",
        `Tersimpan lokal, tapi gagal sync Firebase: ${err.message}`,
        "error"
      );
    }
    setModalOpen(false);
  };

  const deleteRecord = async (id) => {
    if (!requireCrudAccess("menghapus data KPM")) return;
    if (!window.confirm("Hapus baris KPM ini?")) return;
    const nextList = normalizedKpmList.filter((k) => k.id !== id);
    safeSetStorage("ebukbes_kpm", JSON.stringify(nextList));
    onLocalSync?.({ kpmList: nextList });
    setSelectedIds((prev) => prev.filter((x) => x !== String(id)));
    try {
      await remove(ref(db, `kpm/${id}`));
      pushToast("Hapus Sukses", "Data KPM berhasil dihapus.", "success");
    } catch (err) {
      pushToast(
        "Sync Gagal",
        `Terhapus lokal, tapi gagal hapus di Firebase: ${err.message}`,
        "error"
      );
    }
  };

  const handleDeleteSelected = async () => {
    if (!requireCrudAccess("menghapus data terpilih")) return;
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Hapus ${selectedIds.length} data KPM yang diceklis?`)) return;
    const targetSet = new Set(selectedIds.map(String));
    const nextList = normalizedKpmList.filter((k) => !targetSet.has(String(k.id)));
    safeSetStorage("ebukbes_kpm", JSON.stringify(nextList));
    onLocalSync?.({ kpmList: nextList });

    try {
      await syncRowsToFirebase([], null, Array.from(targetSet));
      setSelectedIds([]);
      pushToast("Hapus Massal Sukses", `${targetSet.size} baris KPM dihapus.`, "success");
    } catch (err) {
      pushToast(
        "Sync Gagal",
        `Terhapus lokal, tapi gagal sync Firebase: ${err.message}`,
        "error"
      );
    }
  };

  const handleDeleteAll = async () => {
    if (!requireCrudAccess("menghapus semua data")) return;
    if (normalizedKpmList.length === 0) return;
    const total = normalizedKpmList.length;
    if (!window.confirm(`PERINGATAN: Hapus SEMUA (${total}) data KPM di lokal & Firebase?`))
      return;
    const typed = window.prompt('Ketik "HAPUS SEMUA" untuk mengonfirmasi:');
    if (typed !== "HAPUS SEMUA") return;

    clearedByUserRef.current = true;
    safeSetStorage("ebukbes_kpm", JSON.stringify([]));
    onLocalSync?.({ kpmList: [] });
    setSelectedIds([]);

    try {
      setBusySync(true);
      await remove(ref(db, "kpm"));
      pushToast("Database Dikosongkan", `${total} baris KPM berhasil dihapus.`, "success");
    } catch (err) {
      clearedByUserRef.current = false;
      pushToast(
        "Sync Gagal",
        `Dikosongkan lokal, tapi gagal hapus di Firebase: ${err.message}`,
        "error"
      );
    } finally {
      setBusySync(false);
    }
  };

  const handleDeduplicateNow = async () => {
    if (!requireCrudAccess("menjalankan cek anti-ganda")) return;
    const { uniqueRows, duplicateIds } = deduplicateKpmRows(normalizedKpmList);
    const noPatch = {};
    uniqueRows.forEach((r) => {
      noPatch[`kpm/${r.id}/${encodeFbKey("NO")}`] = null;
    });
    safeSetStorage("ebukbes_kpm", JSON.stringify(uniqueRows));
    onLocalSync?.({ kpmList: uniqueRows });
    try {
      await syncRowsToFirebase(uniqueRows, null, duplicateIds, noPatch);
      pushToast(
        "Anti-Ganda Selesai",
        `${uniqueRows.length} data unik, ${duplicateIds.length} duplikat dibersihkan.`,
        "success"
      );
    } catch (err) {
      pushToast("Sync Gagal", `Gagal sync deduplikasi: ${err.message}`, "error");
    }
  };

  const addColumnToSystem = async (e) => {
    e.preventDefault();
    if (!requireCrudAccess("menambah header")) return;
    const key = canonicalHeader(newColName);
    if (!key || HIDDEN_DISPLAY_HEADERS.has(key)) return;

    const nextDeleted = deletedHeaders.filter((h) => canonicalHeader(h) !== key);
    setDeletedHeaders(nextDeleted);
    safeSetStorage("ebukbes_deleted_cols", JSON.stringify(nextDeleted));
    publishViewSettingsToFirebase({ deletedHeaders: nextDeleted });

    const nextExtra = Array.from(
      new Set([...columns.filter((c) => !BASE_KPM_COLUMNS.includes(c)), key])
    );
    safeSetStorage("ebukbes_cols", JSON.stringify(nextExtra));
    onLocalSync?.({ extraColumns: nextExtra });
    try {
      await set(ref(db, "schema/kpmColumns"), nextExtra);
      pushToast("Header Ditambahkan", `Kolom "${key}" aktif & tersimpan.`, "success");
    } catch (err) {
      pushToast(
        "Sync Tertunda",
        `Kolom aktif lokal, tapi gagal sync Firebase: ${err.message}`,
        "error"
      );
    }
    setNewColName("");
  };

  const handleRenameColumn = async (e) => {
    e.preventDefault();
    if (!requireCrudAccess("mengedit header")) return;
    const oldKey = canonicalHeader(renameTarget);
    const newKey = canonicalHeader(renameValue);
    if (!oldKey || !newKey || oldKey === newKey || HIDDEN_DISPLAY_HEADERS.has(newKey)) return;

    const deleteFieldPatch = {};
    const nextList = normalizedKpmList.map((row) => {
      const copy = { ...row };
      const val = getCellValue(copy, oldKey);
      if (val !== "" && (copy[newKey] === undefined || String(copy[newKey]).trim() === "")) {
        copy[newKey] = val;
      }
      delete copy[oldKey];
      deleteFieldPatch[`kpm/${copy.id}/${encodeFbKey(oldKey)}`] = null;
      return copy;
    });

    const nextDeleted = Array.from(
      new Set([...deletedHeaders.filter((h) => canonicalHeader(h) !== newKey), oldKey])
    );
    setDeletedHeaders(nextDeleted);
    safeSetStorage("ebukbes_deleted_cols", JSON.stringify(nextDeleted));

    const nextOrder = customColumnOrder.map((c) => (c === oldKey ? newKey : c));
    setCustomColumnOrder(nextOrder);
    safeSetStorage("ebukbes_col_order", JSON.stringify(nextOrder));

    const nextFrozen = frozenColumns.map((c) => (c === oldKey ? newKey : c));
    setFrozenColumns(nextFrozen);
    safeSetStorage("ebukbes_frozen_cols", JSON.stringify(nextFrozen));

    const nextHidden = hiddenHeaders.map((c) => (c === oldKey ? newKey : c));
    setHiddenHeaders(nextHidden);
    safeSetStorage("ebukbes_hidden_cols", JSON.stringify(nextHidden));

    let nextConfigs = fieldConfigs;
    if (fieldConfigs[oldKey]) {
      nextConfigs = { ...fieldConfigs, [newKey]: fieldConfigs[oldKey] };
      delete nextConfigs[oldKey];
      setFieldConfigs(nextConfigs);
      safeSetStorage("ebukbes_field_configs", JSON.stringify(nextConfigs));
    }

    publishViewSettingsToFirebase({
      deletedHeaders: nextDeleted,
      customColumnOrder: nextOrder,
      frozenColumns: nextFrozen,
      hiddenHeaders: nextHidden,
      fieldConfigs: nextConfigs,
    });

    const nextExtra = Array.from(
      new Set(
        columns
          .filter((c) => !BASE_KPM_COLUMNS.includes(c) && c !== oldKey)
          .concat(BASE_KPM_COLUMNS.includes(oldKey) ? [] : [newKey])
          .concat(newKey)
      )
    );

    safeSetStorage("ebukbes_kpm", JSON.stringify(nextList));
    safeSetStorage("ebukbes_cols", JSON.stringify(nextExtra));
    onLocalSync?.({ kpmList: nextList, extraColumns: nextExtra });

    try {
      await syncRowsToFirebase(nextList, nextExtra, [], deleteFieldPatch);
      setRenameTarget(newKey);
      setRenameValue(newKey);
      if (sortBy === oldKey) setSortBy(newKey);
      pushToast("Header Diperbarui", `${oldKey} → ${newKey} tersimpan.`, "success");
    } catch (err) {
      pushToast(
        "Sync Tertunda",
        `Header diubah lokal, tapi gagal sync Firebase: ${err.message}`,
        "error"
      );
    }
  };

  const handleDeleteHeader = async (colKey) => {
    if (!requireCrudAccess("menghapus header")) return;
    const target = canonicalHeader(colKey);
    if (!target) return;
    if (!window.confirm(`Hapus header "${target}" dari tabel & seluruh data KPM?`)) return;

    const nextDeleted = Array.from(new Set([...deletedHeaders, target]));
    setDeletedHeaders(nextDeleted);
    safeSetStorage("ebukbes_deleted_cols", JSON.stringify(nextDeleted));

    const nextOrder = customColumnOrder.filter((c) => c !== target);
    setCustomColumnOrder(nextOrder);
    safeSetStorage("ebukbes_col_order", JSON.stringify(nextOrder));

    const nextFrozen = frozenColumns.filter((c) => c !== target);
    setFrozenColumns(nextFrozen);
    safeSetStorage("ebukbes_frozen_cols", JSON.stringify(nextFrozen));

    const nextHidden = hiddenHeaders.filter((c) => c !== target);
    setHiddenHeaders(nextHidden);
    safeSetStorage("ebukbes_hidden_cols", JSON.stringify(nextHidden));

    let nextConfigs = fieldConfigs;
    if (fieldConfigs[target]) {
      nextConfigs = { ...fieldConfigs };
      delete nextConfigs[target];
      setFieldConfigs(nextConfigs);
      safeSetStorage("ebukbes_field_configs", JSON.stringify(nextConfigs));
    }

    publishViewSettingsToFirebase({
      deletedHeaders: nextDeleted,
      customColumnOrder: nextOrder,
      frozenColumns: nextFrozen,
      hiddenHeaders: nextHidden,
      fieldConfigs: nextConfigs,
    });

    const deleteFieldPatch = {};
    const nextList = normalizedKpmList.map((row) => {
      const copy = { ...row };
      delete copy[target];
      deleteFieldPatch[`kpm/${copy.id}/${encodeFbKey(target)}`] = null;
      return copy;
    });

    const nextExtra = columns.filter((c) => !BASE_KPM_COLUMNS.includes(c) && c !== target);
    safeSetStorage("ebukbes_kpm", JSON.stringify(nextList));
    safeSetStorage("ebukbes_cols", JSON.stringify(nextExtra));
    onLocalSync?.({ kpmList: nextList, extraColumns: nextExtra });

    if (sortBy === target) {
      setSortBy("DEFAULT");
      setSortDir("asc");
    }

    try {
      await syncRowsToFirebase([], nextExtra, [], deleteFieldPatch);
      pushToast("Header Dihapus", `Header "${target}" dihapus dari skema & database.`, "success");
    } catch (err) {
      pushToast("Sync Gagal", `Gagal sync hapus header: ${err.message}`, "error");
    }
  };

  const resolveScopeRows = (scope) => {
    if (scope === "SELECTED") return normalizedKpmList.filter((r) => selectedSet.has(String(r.id)));
    if (scope === "FILTERED") return filtered;
    return normalizedKpmList;
  };

  const applyBulkEdit = async (e) => {
    e.preventDefault();
    if (!requireCrudAccess("edit massal")) return;
    const targetRows = resolveScopeRows(bulkScope);
    if (targetRows.length === 0) {
      pushToast("Cakupan Kosong", "Tidak ada baris pada cakupan edit massal yang dipilih.", "error");
      return;
    }

    const witaNow = getWitaNow();
    const targetIds = new Set(targetRows.map((r) => String(r.id)));
    const updatedRows = normalizedKpmList.map((row) => {
      if (!targetIds.has(String(row.id))) return row;
      const prevVal = String(getCellValue(row, bulkField) ?? "");
      let nextVal = prevVal;
      if (bulkMode === "SET") nextVal = bulkValue;
      else if (bulkMode === "PREFIX") nextVal = `${bulkValue}${prevVal}`;
      else if (bulkMode === "SUFFIX") nextVal = `${prevVal}${bulkValue}`;
      else if (bulkMode === "REPLACE") {
        nextVal = bulkReplaceFrom
          ? prevVal.split(bulkReplaceFrom).join(bulkValue)
          : prevVal;
      } else if (bulkMode === "CLEAR") nextVal = "";
      return smartNormalizeRow({
        ...row,
        [bulkField]: nextVal,
        UPDATE_WITA: witaNow,
        updatedAt: witaNow,
      });
    });

    const { uniqueRows, duplicateIds } = deduplicateKpmRows(updatedRows);
    safeSetStorage("ebukbes_kpm", JSON.stringify(uniqueRows));
    onLocalSync?.({ kpmList: uniqueRows });

    try {
      await syncRowsToFirebase(uniqueRows, null, duplicateIds);
      pushToast(
        "Edit Massal Sukses",
        `${targetIds.size} baris "${bulkField}" diperbarui.`,
        "success"
      );
      setBulkModalOpen(false);
    } catch (err) {
      pushToast(
        "Sync Tertunda",
        `Perubahan tersimpan lokal, tapi gagal sync Firebase: ${err.message}`,
        "error"
      );
    }
  };

  const applyMassFormat = async (e) => {
    e.preventDefault();
    if (!requireCrudAccess("format massal")) return;
    const targetRows = resolveScopeRows(formatScope);
    if (targetRows.length === 0) {
      pushToast("Cakupan Kosong", "Tidak ada baris yang diformat.", "error");
      return;
    }

    const witaNow = getWitaNow();
    const targetIds = new Set(targetRows.map((r) => String(r.id)));
    const allSystemHeaders = Array.from(
      new Set([
        ...PREFERRED_ORDER,
        ...columns,
        ...(extraColumns || []).map(canonicalHeader).filter(Boolean),
      ])
    ).filter((h) => !HIDDEN_DISPLAY_HEADERS.has(h));

    const updatedRows = normalizedKpmList.map((row) => {
      if (!targetIds.has(String(row.id))) return row;
      const next = smartNormalizeRow({ ...row });

      for (const col of allSystemHeaders) {
        const raw = getCellValue(next, col);
        if (raw === undefined || raw === null || raw === "") continue;
        let val = String(raw);
        if (trimSpaces) val = val.replace(/\s+/g, " ").trim();

        if (col === "NIK" || col === "NO KK" || col === "NO REK" || col === "NIK PENGURUS PKH") {
          if (cleanDigitsId) val = val.replace(/\D+/g, "");
        } else if (col === "UPDATE_WITA") {
          val = witaNow;
        } else if (textCaseMode === "UPPER") val = val.toUpperCase();
        else if (textCaseMode === "TITLE") val = toTitleCase(val);
        else if (textCaseMode === "LOWER") val = val.toLowerCase();
        next[col] = val;
      }

      if (presetKab.trim()) {
        next["KABUPATEN"] =
          textCaseMode === "TITLE"
            ? toTitleCase(presetKab.trim())
            : presetKab.trim().toUpperCase();
      }
      if (presetKec.trim()) {
        next["KECAMATAN"] =
          textCaseMode === "TITLE"
            ? toTitleCase(presetKec.trim())
            : presetKec.trim().toUpperCase();
      }
      if (presetDesa.trim()) {
        next["DESA/KELURAHAN"] =
          textCaseMode === "TITLE"
            ? toTitleCase(presetDesa.trim())
            : presetDesa.trim().toUpperCase();
      }
      if (presetStatus.trim()) next["STATUS"] = presetStatus.trim();

      next["UPDATE_WITA"] = witaNow;
      next.updatedAt = witaNow;
      return smartNormalizeRow(next);
    });

    const { uniqueRows, duplicateIds } = deduplicateKpmRows(updatedRows);
    const nextExtra = Array.from(
      new Set([
        ...allSystemHeaders.filter((c) => !BASE_KPM_COLUMNS.includes(c)),
        ...(presetKab.trim() ? ["KABUPATEN"] : []),
      ])
    );

    safeSetStorage("ebukbes_kpm", JSON.stringify(uniqueRows));
    safeSetStorage("ebukbes_cols", JSON.stringify(nextExtra));
    onLocalSync?.({ kpmList: uniqueRows, extraColumns: nextExtra });

    try {
      await syncRowsToFirebase(uniqueRows, nextExtra, duplicateIds);
      pushToast(
        "Format Massal Sukses",
        `${uniqueRows.length} baris tersinkron (${duplicateIds.length} duplikat dibersihkan).`,
        "success"
      );
      setFormatModalOpen(false);
    } catch (err) {
      pushToast(
        "Sync Tertunda",
        `Format tersimpan lokal, tapi gagal sync Firebase: ${err.message}`,
        "error"
      );
    }
  };

  const handleExcelUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!requireCrudAccess("mengupload file Excel")) {
      e.target.value = "";
      return;
    }
    setImporting(true);
    try {
      const direct = await readAllHeadersAndRowsFromFile(file);
      let rawHeaders = direct.headers;
      let rawRows = direct.rows;

      if (!rawRows || rawRows.length === 0) {
        const parsed = await parseExcelSmart(
          file,
          columns.filter((c) => !BASE_KPM_COLUMNS.includes(c))
        );
        rawRows = (parsed.rows || []).map(smartNormalizeRow);
        rawHeaders = parsed.extraColumns || [];
      }

      const combined = [...normalizedKpmList, ...rawRows];
      const { uniqueRows, duplicateIds } = deduplicateKpmRows(combined);

      const existingSystemHeaders = new Set([
        ...(BASE_KPM_COLUMNS || []).map(canonicalHeader),
        ...(extraColumns || []).map(canonicalHeader),
        ...columns.map(canonicalHeader),
      ]);

      const allImportedHeaders = new Set((rawHeaders || []).map(canonicalHeader).filter(Boolean));
      rawRows.forEach((r) => {
        Object.keys(r).forEach((k) => {
          if (!SYSTEM_META_KEYS.has(k)) {
            const h = canonicalHeader(k);
            if (h && !HIDDEN_DISPLAY_HEADERS.has(h)) allImportedHeaders.add(h);
          }
        });
      });

      const uploadedHeaders = Array.from(allImportedHeaders).filter(
        (h) => h && !HIDDEN_DISPLAY_HEADERS.has(h)
      );

      const newlyAddedHeaders = uploadedHeaders.filter((h) => !existingSystemHeaders.has(h));

      let nextDeleted = deletedHeaders;
      if (uploadedHeaders.length > 0) {
        const uploadedSet = new Set(uploadedHeaders);
        nextDeleted = deletedHeaders.filter((h) => !uploadedSet.has(canonicalHeader(h)));
        setDeletedHeaders(nextDeleted);
        safeSetStorage("ebukbes_deleted_cols", JSON.stringify(nextDeleted));
      }

      const mergedExtra = Array.from(
        new Set([
          ...(extraColumns || []).map(canonicalHeader).filter(Boolean),
          ...columns.filter((c) => !BASE_KPM_COLUMNS.includes(c)),
          ...uploadedHeaders.filter((c) => !BASE_KPM_COLUMNS.includes(c)),
        ])
      );

      const alignedOrder = Array.from(new Set([...PREFERRED_ORDER, ...uploadedHeaders]));
      setCustomColumnOrder(alignedOrder);
      safeSetStorage("ebukbes_col_order", JSON.stringify(alignedOrder));
      publishViewSettingsToFirebase({
        deletedHeaders: nextDeleted,
        customColumnOrder: alignedOrder,
      });

      safeSetStorage("ebukbes_kpm", JSON.stringify(uniqueRows));
      safeSetStorage("ebukbes_cols", JSON.stringify(mergedExtra));
      onLocalSync?.({ kpmList: uniqueRows, extraColumns: mergedExtra });

      try {
        await syncRowsToFirebase(uniqueRows, mergedExtra, duplicateIds);
        const addedInfo =
          newlyAddedHeaders.length > 0 ? ` · Header baru: ${newlyAddedHeaders.join(", ")}` : "";
        pushToast(
          "Import Excel Sukses",
          `${uniqueRows.length} data unik (${duplicateIds.length} duplikat dibersihkan)${addedInfo}.`,
          "success"
        );
      } catch (err) {
        pushToast(
          "Sync Tertunda",
          `Data terimpor lokal, tapi gagal sync Firebase: ${err.message}`,
          "error"
        );
      }
    } catch (err) {
      pushToast("Gagal Impor", `Gagal impor: ${err.message}`, "error");
    } finally {
      setImporting(false);
      e.target.value = "";
    }
  };

  const handleExportPDF = () => {
    const printCols = effectiveDisplayColumns.slice(0, 12);
    const win = window.open("", "_blank", "width=1200,height=800");
    if (!win) {
      pushToast(
        "Export Diblokir",
        "Pop-up diblokir browser. Izinkan pop-up untuk export PDF.",
        "error"
      );
      return;
    }

    const headHtml = `<th>NO</th>${printCols.map((c) => `<th>${escapeHtml(c)}</th>`).join("")}`;
    const bodyHtml = filtered
      .map(
        (row, idx) => `
          <tr>
            <td>${idx + 1}</td>
            ${printCols.map((c) => `<td>${escapeHtml(getCellValue(row, c) || "-")}</td>`).join("")}
          </tr>
        `
      )
      .join("");

    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Database KPM - Export PDF</title>
          <style>
            @page { size: landscape; margin: 10mm; }
            body { font-family: Arial, sans-serif; color: #0f172a; font-size: 9px; }
            h2 { margin: 0 0 4px; font-size: 14px; }
            p { margin: 0 0 8px; color: #475569; font-size: 9px; }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #cbd5e1; padding: 4px 5px; text-align: left; vertical-align: top; }
            th { background: #0f294a; color: #fff; font-size: 8px; text-transform: uppercase; }
            tr:nth-child(even) { background: #f8fafc; }
          </style>
        </head>
        <body>
          <h2>Database KPM (${filtered.length} Data)</h2>
          <p>Kabupaten: ${escapeHtml(filterKab)} · Kecamatan: ${escapeHtml(filterKec)} · Desa: ${escapeHtml(filterDesa)} · Dicetak: ${escapeHtml(getWitaNow())}</p>
          <table>
            <thead><tr>${headHtml}</tr></thead>
            <tbody>${bodyHtml || `<tr><td colspan="${printCols.length + 1}">Tidak ada data</td></tr>`}</tbody>
          </table>
          <script>window.onload = () => { window.print(); };</script>
        </body>
      </html>
    `);
    win.document.close();
    pushToast("Export PDF", `Menyiapkan ${filtered.length} baris untuk cetak PDF.`, "info");
  };

  const resetFilters = () => {
    setSearch("");
    setFilterKab("SEMUA");
    setFilterKec("SEMUA");
    setFilterDesa("SEMUA");
    setSortBy("DEFAULT");
    setSortDir("asc");
  };

  const pageStartIdx = pageSize === "ALL" ? 0 : (currentPage - 1) * pageSize;

  return (
    <div id="kpm" className="space-y-4">
      <style>{`
        @keyframes toast3dIn {
          0% { opacity: 0; transform: translate3d(28px, -18px, -48px) rotateX(14deg) scale(0.92); }
          100% { opacity: 1; transform: translate3d(0, 0, 0) rotateX(0deg) scale(1); }
        }
        @keyframes toastProgress {
          0% { transform: scaleX(1); }
          100% { transform: scaleX(0); }
        }
        @keyframes adminModalPop {
          0% { opacity: 0; transform: translateY(18px) scale(0.94); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes adminShake {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-8px); }
          40% { transform: translateX(8px); }
          60% { transform: translateX(-6px); }
          80% { transform: translateX(6px); }
        }
        .toast-3d {
          animation: toast3dIn 0.3s cubic-bezier(0.22, 1, 0.36, 1) both;
          box-shadow: 0 22px 50px -12px rgba(2, 6, 23, 0.9), 0 0 0 1px rgba(255,255,255,0.1) inset, 0 8px 0 -4px rgba(15, 23, 42, 0.75);
        }
        .toast-bar {
          transform-origin: left center;
          animation: toastProgress var(--toast-ms, 5000ms) linear forwards;
        }
        .admin-modal-anim {
          animation: adminModalPop 0.28s cubic-bezier(0.16, 1, 0.3, 1) both;
        }
        .admin-shake {
          animation: adminShake 0.42s ease-in-out;
        }
        .kpm-scroll-box {
          -webkit-overflow-scrolling: touch;
          overscroll-behavior-x: contain;
          overscroll-behavior-y: auto;
          touch-action: pan-x pan-y;
        }
        .kpm-sticky-cell {
          touch-action: pan-x pan-y;
        }
      `}</style>

      {adminModalOpen && (
        <div className="fixed inset-0 z-[130] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
          <div
            className={`admin-modal-anim ${
              adminErrorShake ? "admin-shake" : ""
            } glass-blue w-full max-w-sm rounded-3xl p-6 border border-amber-400/40 shadow-[0_28px_70px_rgba(2,6,23,0.9)] space-y-4`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-400/25 to-orange-500/20 border border-amber-300/50 flex items-center justify-center text-amber-300 shadow-inner">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white tracking-wide">
                    Masuk Mode Admin
                  </h3>
                  <p className="text-[11px] text-blue-200/80">
                    Buka ceklis, tambah, edit massal, kolom & hapus
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup modal Admin"
                onClick={() => {
                  pendingAdminActionRef.current = null;
                  setAdminModalOpen(false);
                }}
                className="p-1 rounded-lg text-blue-200 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitAdminPin} className="space-y-3">
              <div className="relative">
                <input
                  type={adminShowPin ? "text" : "password"}
                  inputMode="numeric"
                  autoFocus
                  maxLength={12}
                  value={adminPinInput}
                  onChange={(e) => {
                    setAdminPinInput(e.target.value);
                    if (adminErrorText) setAdminErrorText("");
                  }}
                  placeholder="Masukkan kode akses Admin..."
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-slate-950/85 border border-amber-300/35 text-sm text-white tracking-widest focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={() => setAdminShowPin((v) => !v)}
                  className="absolute right-2.5 top-2.5 text-blue-200/75 hover:text-white"
                  title={adminShowPin ? "Sembunyikan kode" : "Lihat kode"}
                >
                  {adminShowPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {adminErrorText && (
                <div className="px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400/45 text-rose-200 text-[11px] flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{adminErrorText}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    pendingAdminActionRef.current = null;
                    setAdminModalOpen(false);
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-xs text-slate-200"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn-orange-gloss px-5 py-2 rounded-xl text-xs font-bold text-white inline-flex items-center gap-1.5 shadow-lg"
                >
                  <Unlock className="w-3.5 h-3.5" /> Buka Admin
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toasts.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 right-4 z-[140] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)] pointer-events-none [perspective:900px]"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              style={{ "--toast-ms": `${t.duration || 5000}ms` }}
              className={`toast-3d relative overflow-hidden pointer-events-auto p-3.5 rounded-2xl border backdrop-blur-xl flex items-start gap-2.5 text-xs ${
                t.variant === "error"
                  ? "bg-gradient-to-br from-rose-950/95 to-red-900/90 border-rose-400/60 text-rose-100"
                  : t.variant === "info"
                  ? "bg-gradient-to-br from-cyan-950/95 to-sky-900/90 border-cyan-400/60 text-cyan-100"
                  : "bg-gradient-to-br from-emerald-950/95 to-teal-900/90 border-emerald-400/60 text-emerald-100"
              }`}
            >
              {t.variant === "error" ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" />
              )}
              <div className="flex-1 min-w-0">
                <div className="font-extrabold tracking-wide flex items-center gap-1">
                  <Sparkles className="w-3 h-3 opacity-80" /> {t.title}
                </div>
                <div className="opacity-90 break-words mt-0.5">{t.message}</div>
              </div>
              <button
                type="button"
                aria-label="Tutup notifikasi"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="opacity-70 hover:opacity-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
              <span
                className={`toast-bar absolute bottom-0 left-0 right-0 h-[3px] ${
                  t.variant === "error"
                    ? "bg-rose-400/80"
                    : t.variant === "info"
                    ? "bg-cyan-300/80"
                    : "bg-emerald-300/80"
                }`}
              />
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex flex-wrap items-center gap-2">
            <span>
              Database KPM ({filtered.length} / {normalizedKpmList.length})
            </span>
            <button
              type="button"
              onClick={handleToggleLock}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 border transition-all duration-300 shadow-md ${
                isCrudUnlocked
                  ? "bg-emerald-500/20 text-emerald-200 border-emerald-400/45 hover:bg-emerald-500/30 ring-2 ring-emerald-400/25"
                  : "bg-slate-900/90 text-amber-300 border-amber-400/45 hover:bg-slate-800 hover:scale-[1.02]"
              }`}
              title={
                isCrudUnlocked ? "Klik untuk mengunci aksi Admin" : "Klik untuk membuka aksi Admin"
              }
            >
              {isCrudUnlocked ? (
                <Unlock className="w-3.5 h-3.5 animate-pulse" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )}
              {isCrudUnlocked ? "Admin Aktif" : "Mode View"}
            </button>
            {(loadingDb || busySync) && (
              <span className="text-xs text-cyan-300 font-normal"> · Sinkronisasi...</span>
            )}
          </h2>
          <p className="text-xs text-blue-200/80">
            {effectiveDisplayColumns.length} Tampil · {hiddenHeaders.length} Hidden ·{" "}
            {frozenColumns.length} Freeze ({frozenColumns.join(", ") || "tidak ada"}) · Klik nama
            untuk edit langsung ·{" "}
            {isCrudUnlocked ? "Mode Admin Penuh" : "Aksi Massal & Hapus Terkunci"}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {isCrudUnlocked && (
            <>
              <button
                type="button"
                onClick={openCreate}
                className="btn-orange-gloss px-3.5 py-2 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Tambah KPM
              </button>
              <button
                type="button"
                onClick={handleDeduplicateNow}
                className="px-3.5 py-2 rounded-xl bg-teal-600/85 hover:bg-teal-500 border border-teal-300/30 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <ShieldCheck className="w-4 h-4" /> Cek Anti-Ganda
              </button>
              <button
                type="button"
                onClick={() => {
                  setBulkScope(selectedIds.length > 0 ? "SELECTED" : "FILTERED");
                  setBulkModalOpen(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-indigo-600/85 hover:bg-indigo-500 border border-indigo-300/30 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Layers className="w-4 h-4" /> Edit Massal
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormatScope(selectedIds.length > 0 ? "SELECTED" : "ALL");
                  setFormatModalOpen(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-amber-500/90 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Wand2 className="w-4 h-4" /> Format Data
              </button>
              <button
                type="button"
                onClick={() => setShowColsPanel((v) => !v)}
                className="glass-blue px-3.5 py-2 rounded-xl text-blue-100 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Columns className="w-4 h-4 text-orange-400" /> Kolom & Freeze
              </button>
              <label className="px-3.5 py-2 rounded-xl bg-blue-600/80 hover:bg-blue-500 border border-blue-300/30 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-4 h-4" />
                {importing ? "Mapping..." : "Upload Excel"}
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleExcelUpload}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={handleDeleteAll}
                disabled={normalizedKpmList.length === 0}
                className="px-3 py-2 rounded-xl bg-red-900/70 hover:bg-red-800 disabled:opacity-40 border border-red-400/30 text-red-100 text-xs font-semibold"
              >
                Hapus Semua
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleExportPDF}
            className="px-3 py-2 rounded-xl bg-rose-600/90 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1"
          >
            <Printer className="w-3.5 h-3.5" /> PDF
          </button>
          <button
            type="button"
            onClick={() => {
              exportRowsToExcel(filtered, effectiveDisplayColumns);
              pushToast("Export XLSX", `${filtered.length} baris diekspor ke Excel.`, "success");
            }}
            className="px-3 py-2 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" /> XLSX
          </button>
          <button
            type="button"
            onClick={() => {
              exportRowsToCSV(filtered, effectiveDisplayColumns);
              pushToast("Export CSV", `${filtered.length} baris diekspor ke CSV.`, "success");
            }}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-blue-300/20 text-blue-100 text-xs font-semibold"
          >
            CSV
          </button>
        </div>
      </div>

      {isCrudUnlocked && selectedIds.length > 0 && (
        <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-400/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="font-semibold text-amber-200">{selectedIds.length} baris KPM diceklis</div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setBulkScope("SELECTED");
                setBulkModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold"
            >
              Edit Baris Terpilih
            </button>
            <button
              type="button"
              onClick={() => {
                setFormatScope("SELECTED");
                setFormatModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-bold"
            >
              Format Baris Terpilih
            </button>
            <button
              type="button"
              onClick={handleDeleteSelected}
              className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold"
            >
              Hapus Terpilih ({selectedIds.length})
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200"
            >
              Batal Ceklis
            </button>
          </div>
        </div>
      )}

      {isCrudUnlocked && showColsPanel && (
        <div className="glass-blue p-4 rounded-2xl space-y-4">
          <form onSubmit={addColumnToSystem} className="flex flex-col sm:flex-row gap-2">
            <input
              required
              value={newColName}
              onChange={(e) => setNewColName(e.target.value)}
              placeholder="Tambah header baru (Admin)..."
              className="flex-1 px-3 py-2 rounded-xl bg-slate-950/70 border border-blue-300/25 text-xs text-white"
            />
            <button
              type="submit"
              className="btn-orange-gloss px-4 py-2 rounded-xl text-xs font-semibold text-white"
            >
              + Tambah Header
            </button>
          </form>

          <form onSubmit={handleRenameColumn} className="flex flex-col sm:flex-row gap-2">
            <select
              value={renameTarget}
              onChange={(e) => {
                setRenameTarget(e.target.value);
                setRenameValue(e.target.value);
              }}
              className="px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-xs text-white"
            >
              {columns.map((c) => (
                <option key={c} value={c}>
                  Edit Header: {c}
                </option>
              ))}
            </select>
            <input
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              placeholder="Nama header baru (Admin)..."
              className="flex-1 px-3 py-2 rounded-xl bg-slate-950/70 border border-blue-300/25 text-xs text-white"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-blue-600 text-xs font-semibold text-white"
            >
              Simpan Edit Header
            </button>
          </form>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-blue-200">
              <span>
                Urutan, Freeze & Hide Header:{" "}
                <Pin className="w-3 h-3 inline text-amber-300" /> Freeze ·{" "}
                <Eye className="w-3 h-3 inline text-sky-300" /> Hide/Show · &lt; &gt; Geser
              </span>
              <div className="flex flex-wrap gap-1.5">
                {hiddenHeaders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setHiddenHeaders([]);
                      safeRemoveStorage("ebukbes_hidden_cols");
                      publishViewSettingsToFirebase({ hiddenHeaders: [] });
                      pushToast(
                        "Header Ditampilkan",
                        "Semua header yang di-hide dimunculkan kembali.",
                        "success"
                      );
                    }}
                    className="px-2.5 py-1 rounded-lg bg-sky-500/20 border border-sky-400/30 text-sky-200 hover:bg-sky-500/30"
                  >
                    Tampilkan Semua ({hiddenHeaders.length})
                  </button>
                )}
                {frozenColumns.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setFrozenColumns([]);
                      safeRemoveStorage("ebukbes_frozen_cols");
                      publishViewSettingsToFirebase({ frozenColumns: [] });
                      pushToast("Freeze Dilepas", "Semua Freeze kolom dilepas.", "info");
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/30 text-amber-200 hover:bg-amber-500/30"
                  >
                    Lepas Semua Freeze
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetColumnOrder}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 border border-white/15 hover:bg-slate-800"
                >
                  Reset Urutan
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {columns.map((c, idx) => {
                const isFrozen = frozenSet.has(c);
                const isHidden = hiddenHeadersSet.has(c);
                return (
                  <span
                    key={c}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] ${
                      isHidden
                        ? "bg-slate-900/60 border-slate-600/40 text-slate-400 line-through"
                        : isFrozen
                        ? "bg-amber-500/20 border-amber-400/50 text-amber-100"
                        : "bg-slate-950/80 border-white/10 text-blue-100"
                    }`}
                  >
                    <span className="text-orange-300 font-semibold no-underline">{idx + 1}.</span>
                    <span>{c}</span>
                    <button
                      type="button"
                      onClick={() => toggleFreezeColumn(c)}
                      className={
                        isFrozen
                          ? "text-amber-300 hover:text-white"
                          : "text-slate-400 hover:text-amber-300"
                      }
                      title={isFrozen ? `Lepas Freeze ${c}` : `Freeze ${c}`}
                    >
                      {isFrozen ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleHideColumn(c)}
                      className={
                        isHidden
                          ? "text-sky-300 hover:text-white"
                          : "text-slate-400 hover:text-sky-300"
                      }
                      title={isHidden ? `Munculkan ${c}` : `Sembunyikan ${c}`}
                    >
                      {isHidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveColumnOrder(c, -1)}
                      className="disabled:opacity-30 hover:text-amber-300"
                      title="Geser ke kiri"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === columns.length - 1}
                      onClick={() => moveColumnOrder(c, 1)}
                      className="disabled:opacity-30 hover:text-amber-300"
                      title="Geser ke kanan"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteHeader(c)}
                      className="text-red-300 hover:text-red-200"
                      title={`Hapus header ${c}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-blue-200/70 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari semua kolom (NO KK, NIK, NAMA, KABUPATEN, KECAMATAN, DESA/KELURAHAN)..."
            className="w-full pl-9 pr-3 py-2 rounded-xl glass-blue text-xs text-white focus:outline-none focus:border-cyan-400"
          />
        </div>
        <select
          value={`${sortBy}:${sortDir}`}
          onChange={(e) => {
            const [by, dir] = e.target.value.split(":");
            setSortBy(by);
            setSortDir(dir || "asc");
          }}
          className="px-3 py-2 rounded-xl bg-[#0B2246] border border-blue-300/25 text-xs text-white"
        >
          <option value="DEFAULT:asc">Sort: Urutan Asli</option>
          <option value="KECAMATAN:asc">Sort: Kecamatan + Nama (A → Z)</option>
          <option value="KECAMATAN:desc">Sort: Kecamatan + Nama (Z → A)</option>
          <option value="NAMA:asc">Sort: Abjad Nama (A → Z)</option>
          <option value="NAMA:desc">Sort: Abjad Nama (Z → A)</option>
          <option value="DATE:desc">Sort: Tanggal Terbaru</option>
          <option value="DATE:asc">Sort: Tanggal Terlama</option>
          <option value="DESA/KELURAHAN:asc">Sort: Desa/Kelurahan (A → Z)</option>
        </select>
        <select
          value={filterKab}
          onChange={(e) => setFilterKab(e.target.value)}
          className="px-3 py-2 rounded-xl bg-[#0B2246] border border-blue-300/25 text-xs text-white"
        >
          {kabOptions.map((k) => (
            <option key={k} value={k}>
              {k === "SEMUA" ? "Semua Kabupaten" : k}
            </option>
          ))}
        </select>
        <select
          value={filterKec}
          onChange={(e) => setFilterKec(e.target.value)}
          className="px-3 py-2 rounded-xl bg-[#0B2246] border border-blue-300/25 text-xs text-white"
        >
          {kecOptions.map((k) => (
            <option key={k} value={k}>
              {k === "SEMUA" ? "Semua Kecamatan" : k}
            </option>
          ))}
        </select>
        <select
          value={filterDesa}
          onChange={(e) => setFilterDesa(e.target.value)}
          className="px-3 py-2 rounded-xl bg-[#0B2246] border border-blue-300/25 text-xs text-white"
        >
          {desaOptions.map((d) => (
            <option key={d} value={d}>
              {d === "SEMUA" ? "Semua Desa/Kelurahan" : d}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1 bg-[#0B2246] border border-cyan-400/25 rounded-xl p-1">
          {PAGE_SIZE_OPTIONS.map((opt) => (
            <button
              key={String(opt)}
              type="button"
              onClick={() => {
                setPageSize(opt);
                safeSetStorage("ebukbes_kpm_pagesize", String(opt));
                publishViewSettingsToFirebase({ pageSize: opt });
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                pageSize === opt
                  ? "bg-cyan-400 text-slate-950 shadow"
                  : "text-blue-200 hover:bg-white/10"
              }`}
            >
              {opt === "ALL" ? "Semua" : opt}
            </button>
          ))}
        </div>
        {(search ||
          sortBy !== "DEFAULT" ||
          filterKab !== "SEMUA" ||
          filterKec !== "SEMUA" ||
          filterDesa !== "SEMUA") && (
          <button
            type="button"
            onClick={resetFilters}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-xs text-slate-200 inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
        )}
      </div>

      <div className="glass-blue rounded-2xl border border-cyan-400/20 shadow-2xl">
        <div ref={tableScrollRef} className="kpm-scroll-box w-full overflow-x-auto overflow-y-visible">
          <table className="w-full text-left text-xs border-collapse min-w-[680px]">
            <thead className="bg-[#0A244D] text-orange-200 uppercase text-[10px] tracking-wider">
              <tr>
                {isCrudUnlocked && (
                  <th
                    style={{ width: CHECKBOX_COL_WIDTH, minWidth: CHECKBOX_COL_WIDTH, left: 0 }}
                    className="kpm-sticky-cell p-2.5 sm:p-3 border-b border-r border-blue-300/15 sticky z-30 bg-[#0A244D]"
                  >
                    <button
                      type="button"
                      onClick={toggleSelectAllFiltered}
                      className="text-orange-200 hover:text-white"
                      title="Pilih semua hasil filter"
                    >
                      {allFilteredSelected ? (
                        <CheckSquare className="w-4 h-4" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  </th>
                )}
                <th
                  style={{
                    width: NO_COL_WIDTH,
                    minWidth: NO_COL_WIDTH,
                    left: isCrudUnlocked ? CHECKBOX_COL_WIDTH : 0,
                  }}
                  className="kpm-sticky-cell p-2.5 sm:p-3 border-b border-r border-blue-300/15 sticky z-30 bg-[#0A244D]"
                >
                  NO
                </th>
                {effectiveDisplayColumns.map((col) => {
                  const isSorted = sortBy === col;
                  const isFrozen = frozenSet.has(col);
                  const colW = getResponsiveColWidth(col);
                  const origIdx = columns.indexOf(col);
                  return (
                    <th
                      key={col}
                      draggable={isCrudUnlocked && !isCompactViewport}
                      onDragStart={() => setDragCol(col)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleDropColumn(col)}
                      style={{
                        width: colW,
                        minWidth: colW,
                        ...(isFrozen ? { left: effectiveFrozenLeftMap[col] } : {}),
                      }}
                      className={`kpm-sticky-cell p-2.5 sm:p-3 border-b border-blue-300/20 whitespace-nowrap group ${
                        isCrudUnlocked && !isCompactViewport
                          ? "cursor-grab active:cursor-grabbing"
                          : ""
                      } ${
                        isFrozen
                          ? "sticky z-30 bg-[#0F2F63] border-r border-amber-400/45 shadow-[2px_0_8px_rgba(2,6,23,0.55)]"
                          : "bg-[#0A244D]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleHeaderSort(col)}
                          className="inline-flex items-center gap-1 hover:text-white truncate"
                          title={
                            col === "KECAMATAN"
                              ? "Urutkan Kecamatan lalu Nama sesuai abjad"
                              : `Urutkan berdasarkan ${col}`
                          }
                        >
                          <span>{col}</span>
                          {isSorted ? (
                            sortDir === "asc" ? (
                              <ArrowUp className="w-3 h-3 text-amber-300 shrink-0" />
                            ) : (
                              <ArrowDown className="w-3 h-3 text-amber-300 shrink-0" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-50 group-hover:opacity-100 shrink-0" />
                          )}
                        </button>

                        <div className="inline-flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => toggleFreezeColumn(col)}
                            className={`p-0.5 rounded transition ${
                              isFrozen
                                ? "text-amber-300 hover:text-white"
                                : "opacity-65 hover:opacity-100 text-blue-200"
                            }`}
                            title={isFrozen ? `Lepas Freeze ${col}` : `Bekukan ${col}`}
                          >
                            {isFrozen ? (
                              <PinOff className="w-3 h-3" />
                            ) : (
                              <Pin className="w-3 h-3" />
                            )}
                          </button>
                          {isCrudUnlocked && (
                            <>
                              <button
                                type="button"
                                onClick={() => toggleHideColumn(col)}
                                className="p-0.5 rounded opacity-50 hover:opacity-100 text-sky-200"
                                title={`Sembunyikan ${col}`}
                              >
                                <EyeOff className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={origIdx === 0}
                                onClick={() => moveColumnOrder(col, -1)}
                                className="opacity-60 hover:opacity-100 disabled:opacity-20 text-blue-200"
                                title="Geser kiri"
                              >
                                <ChevronLeft className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={origIdx === columns.length - 1}
                                onClick={() => moveColumnOrder(col, 1)}
                                className="opacity-60 hover:opacity-100 disabled:opacity-20 text-blue-200"
                                title="Geser kanan"
                              >
                                <ChevronRight className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRenameTarget(col);
                                  setRenameValue(col);
                                  setShowColsPanel(true);
                                }}
                                className="opacity-60 hover:opacity-100 text-blue-200"
                                title={`Edit nama header ${col}`}
                              >
                                <Pencil className="w-2.5 h-2.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteHeader(col)}
                                className="opacity-60 hover:opacity-100 text-rose-300"
                                title={`Hapus header ${col}`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </th>
                  );
                })}
                {isCrudUnlocked && (
                  <th
                    className={`p-2.5 sm:p-3 border-b border-l border-blue-300/20 bg-[#0A244D] ${
                      isCompactViewport ? "" : "sticky right-0 z-30"
                    }`}
                  >
                    AKSI
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-blue-200/10">
              {paginatedRows.map((row, idx) => {
                const checked = isCrudUnlocked && selectedSet.has(String(row.id));
                const isGraduasiRed = isRowGraduasiEligible(row);
                const rowBg = isGraduasiRed
                  ? checked
                    ? "bg-[#6B1824]"
                    : "bg-[#53111C]"
                  : checked
                  ? "bg-[#2C2A18]"
                  : "bg-[#091D3D]";
                const stickyFrozenBg = isGraduasiRed
                  ? checked
                    ? "bg-[#7A1C2A]"
                    : "bg-[#631422]"
                  : checked
                  ? "bg-[#2C2A18]"
                  : "bg-[#0C254F]";
                return (
                  <tr
                    key={row.id}
                    className={`transition ${
                      isGraduasiRed
                        ? "bg-rose-900/65 hover:bg-rose-800/75"
                        : checked
                        ? "bg-amber-500/15"
                        : "hover:bg-blue-500/15"
                    }`}
                  >
                    {isCrudUnlocked && (
                      <td
                        style={{ width: CHECKBOX_COL_WIDTH, minWidth: CHECKBOX_COL_WIDTH, left: 0 }}
                        className={`kpm-sticky-cell p-2.5 sm:p-3 sticky z-20 border-r ${
                          isGraduasiRed ? "border-rose-400/35" : "border-blue-300/10"
                        } ${rowBg}`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSelectRow(row.id)}
                          className="text-blue-200 hover:text-amber-300"
                        >
                          {checked ? (
                            <CheckSquare className="w-4 h-4 text-amber-300" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                      </td>
                    )}
                    <td
                      style={{
                        width: NO_COL_WIDTH,
                        minWidth: NO_COL_WIDTH,
                        left: isCrudUnlocked ? CHECKBOX_COL_WIDTH : 0,
                      }}
                      className={`kpm-sticky-cell p-2.5 sm:p-3 sticky z-20 border-r ${
                        isGraduasiRed
                          ? "border-rose-400/35 text-rose-100 font-semibold"
                          : "border-blue-300/10 text-blue-200/70"
                      } ${rowBg}`}
                    >
                      {pageStartIdx + idx + 1}
                    </td>
                    {effectiveDisplayColumns.map((col) => {
                      const autoVal = computeAutoFormulaValue(row, col, getCellValue);
                      const rawVal =
                        autoVal !== null && autoVal !== "" ? autoVal : getCellValue(row, col);
                      const cfg = fieldConfigs[col] || {};
                      const displayVal =
                        rawVal === ""
                          ? "-"
                          : cfg.type === "currency"
                          ? formatRupiah(rawVal)
                          : cfg.type === "checkbox" || col === "KOMPONEN"
                          ? parseChecklistValues(rawVal).join(", ") || "-"
                          : String(rawVal);
                      const isFrozen = frozenSet.has(col);
                      const colW = getResponsiveColWidth(col);
                      const isEditableName = col === "NAMA" || col === "NAMA KEPALA KELUARGA";
                      return (
                        <td
                          key={col}
                          style={{
                            width: colW,
                            minWidth: colW,
                            ...(isFrozen ? { left: effectiveFrozenLeftMap[col] } : {}),
                          }}
                          className={`kpm-sticky-cell p-2.5 sm:p-3 whitespace-nowrap ${
                            isFrozen
                              ? `sticky z-20 border-r shadow-[2px_0_8px_rgba(2,6,23,0.5)] ${
                                  isGraduasiRed ? "border-rose-300/45" : "border-amber-400/35"
                                } ${stickyFrozenBg}`
                              : ""
                          } ${
                            isGraduasiRed
                              ? "text-rose-50 font-medium"
                              : isEditableName
                              ? "font-semibold text-white"
                              : "text-blue-50/90"
                          }`}
                        >
                          {isEditableName ? (
                            <button
                              type="button"
                              onClick={() => openEdit(row)}
                              className={`text-left font-semibold underline underline-offset-4 transition ${
                                isGraduasiRed
                                  ? "text-white hover:text-rose-200 decoration-rose-200/70"
                                  : "text-white hover:text-amber-300 decoration-amber-400/40"
                              }`}
                              title="Klik nama untuk edit / isi data KPM"
                            >
                              {displayVal}
                            </button>
                          ) : (
                            displayVal
                          )}
                        </td>
                      );
                    })}
                    {isCrudUnlocked && (
                      <td
                        className={`p-2.5 sm:p-3 border-l whitespace-nowrap ${
                          isGraduasiRed ? "border-rose-400/35" : "border-blue-300/15"
                        } ${rowBg} ${isCompactViewport ? "" : "sticky right-0 z-20"}`}
                      >
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(row)}
                            className="p-1.5 rounded-lg bg-blue-500/30 hover:bg-blue-500/50 text-blue-100"
                            title="Edit Data KPM"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteRecord(row.id)}
                            className="p-1.5 rounded-lg bg-orange-500/20 hover:bg-orange-500/35 text-orange-300"
                            title="Hapus"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
              {loadingDb && paginatedRows.length === 0 && (
                <tr>
                  <td
                    colSpan={effectiveDisplayColumns.length + (isCrudUnlocked ? 3 : 1)}
                    className="p-6 text-center text-cyan-300"
                  >
                    Memuat data KPM dari Firebase...
                  </td>
                </tr>
              )}
              {!loadingDb && paginatedRows.length === 0 && (
                <tr>
                  <td
                    colSpan={effectiveDisplayColumns.length + (isCrudUnlocked ? 3 : 1)}
                    className="p-6 text-center text-blue-200/70"
                  >
                    Belum ada data KPM. Buka Mode Admin (<b>{CRUD_UNLOCK_CODE}</b>) lalu klik{" "}
                    <b>Upload Excel</b> atau <b>Tambah KPM</b>.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="px-4 py-2.5 bg-[#071936] border-t border-cyan-400/20 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-200">
          <div>
            Menampilkan{" "}
            <b className="text-white">
              {filtered.length === 0
                ? 0
                : `${pageStartIdx + 1}–${
                    pageSize === "ALL"
                      ? filtered.length
                      : Math.min(filtered.length, pageStartIdx + pageSize)
                  }`}
            </b>{" "}
            dari <b className="text-cyan-300">{filtered.length}</b> data
          </div>
          {pageSize !== "ALL" && totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => {
                  setCurrentPage((p) => Math.max(1, p - 1));
                  tableScrollRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>
              <span className="px-2 font-semibold text-white tabular-nums">
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => {
                  setCurrentPage((p) => Math.min(totalPages, p + 1));
                  tableScrollRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 inline-flex items-center gap-1"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-blue w-full max-w-4xl max-h-[88vh] overflow-y-auto rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-white">
                {editingId ? "Edit / Lengkapi Data KPM" : "Tambah Data KPM"}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    openFieldConfigFor(configTargetCol || effectiveDisplayColumns[0] || "STATUS")
                  }
                  className="px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-semibold hover:bg-amber-500/30 inline-flex items-center gap-1.5"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" /> Atur Field
                </button>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="text-blue-200 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {showFieldConfig && (
              <form
                onSubmit={handleSaveFieldConfig}
                className="p-3.5 rounded-2xl bg-slate-950/85 border border-amber-400/35 space-y-3 text-xs"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-amber-200 mb-1">Field Target</label>
                    <select
                      value={configTargetCol}
                      onChange={(e) => openFieldConfigFor(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                    >
                      {columns.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-amber-200 mb-1">Tipe Input</label>
                    <select
                      value={configType}
                      onChange={(e) => setConfigType(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                    >
                      <option value="text">Teks (Input)</option>
                      <option value="date">Tanggal (Date Picker)</option>
                      <option value="currency">Rupiah (Rp)</option>
                      <option value="number">Angka (Number)</option>
                      <option value="select">Dropdown (Pilihan)</option>
                      <option value="checkbox">Ceklist (Multi Pilihan + Jumlah)</option>
                      <option value="tel">Telepon / HP</option>
                      <option value="textarea">Paragraf / Catatan</option>
                    </select>
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="inline-flex items-center gap-2 text-blue-100">
                      <input
                        type="checkbox"
                        disabled={configType !== "select" && configType !== "checkbox"}
                        checked={
                          (configType === "select" || configType === "checkbox") && configStrictSelect
                        }
                        onChange={(e) => setConfigStrictSelect(e.target.checked)}
                      />
                      Kunci pilihan (tanpa ketik manual)
                    </label>
                  </div>
                </div>
                {(configType === "select" || configType === "checkbox") && (
                  <div>
                    <label className="block text-[10px] text-amber-200 mb-1">
                      Opsi {configType === "checkbox" ? "Ceklist" : "Dropdown"} (pisahkan dengan
                      koma)
                    </label>
                    <input
                      value={configOptionsText}
                      onChange={(e) => setConfigOptionsText(e.target.value)}
                      placeholder={
                        configType === "checkbox"
                          ? "Contoh: BALITA, IBU HAMIL, ANAK SD, LANSIA, DISABILITAS"
                          : "Contoh: AKTIF, NONAKTIF, MENINGGAL, PINDAH"
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                    />
                  </div>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFieldConfig(false)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200"
                  >
                    Tutup
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-bold"
                  >
                    Simpan Aturan Field
                  </button>
                </div>
              </form>
            )}

            <form
              onSubmit={saveRecord}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
            >
              {effectiveDisplayColumns.map((col) => {
                const cfg = fieldConfigs[col] || {};
                const hasPreset = Array.isArray(DROPDOWN_PRESETS[col]);
                const fieldType =
                  cfg.type || (col === "KOMPONEN" ? "checkbox" : hasPreset ? "select" : "text");
                const baseOpts = Array.isArray(cfg.options)
                  ? cfg.options
                  : col === "KOMPONEN"
                  ? ["LANSIA", "DISABILITAS", "BALITA", "IBU HAMIL", "ANAK SD", "ANAK SMP", "ANAK SMA"]
                  : DROPDOWN_PRESETS[col] || [];
                const dynamicOpts =
                  col === "KABUPATEN"
                    ? kabOptions.filter((x) => x !== "SEMUA")
                    : col === "KECAMATAN"
                    ? kecOptions.filter((x) => x !== "SEMUA")
                    : col === "DESA/KELURAHAN"
                    ? desaOptions.filter((x) => x !== "SEMUA")
                    : [];
                const options = Array.from(new Set([...baseOpts, ...dynamicOpts]));
                const currentVal = formData[col] ?? "";
                const isStrict =
                  (fieldType === "select" || fieldType === "checkbox") && Boolean(cfg.strictSelect);
                const allowManualToggle =
                  (fieldType === "select" || fieldType === "checkbox") &&
                  (!isStrict || isCrudUnlocked);
                const isCustomMode = allowManualToggle && Boolean(customSelectFields[col]);
                const isOutside = currentVal !== "" && !options.includes(String(currentVal));
                const checkedChecklist = parseChecklistValues(currentVal);

                return (
                  <div key={col} className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <label className="block text-[10px] font-semibold text-orange-200">
                        {col}
                      </label>
                      <div className="flex items-center gap-2">
                        {allowManualToggle && (
                          <button
                            type="button"
                            onClick={() => setCustomSelectFields((p) => ({ ...p, [col]: !p[col] }))}
                            className="text-[10px] text-sky-300 hover:underline"
                          >
                            {isCustomMode
                              ? fieldType === "checkbox"
                                ? "Ceklist"
                                : "Dropdown"
                              : "Ketik Manual"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openFieldConfigFor(col)}
                          className="text-[10px] text-amber-300 hover:underline"
                        >
                          Atur
                        </button>
                      </div>
                    </div>

                    {fieldType === "checkbox" && !isCustomMode ? (
                      <div className="p-2.5 rounded-xl bg-slate-950/85 border border-blue-300/25 flex flex-wrap gap-2 max-h-36 overflow-y-auto">
                        {options.length > 0 ? (
                          options.map((opt) => {
                            const count = getChecklistItemCount(checkedChecklist, opt);
                            const active = count > 0;
                            return (
                              <div
                                key={opt}
                                className={`px-2 py-1 rounded-lg text-[11px] border inline-flex items-center gap-1 transition ${
                                  active
                                    ? "bg-emerald-500/25 border-emerald-400/60 text-emerald-100 font-semibold"
                                    : "bg-slate-900 border-white/10 text-blue-200 hover:border-amber-400/50"
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextCount = active ? 0 : 1;
                                    const next = setChecklistItemCount(
                                      checkedChecklist,
                                      opt,
                                      nextCount
                                    );
                                    setFormData({ ...formData, [col]: next.join(", ") });
                                  }}
                                  className="inline-flex items-center gap-1"
                                  title={`Toggle ${opt}`}
                                >
                                  {active ? (
                                    <CheckSquare className="w-3.5 h-3.5 text-emerald-300" />
                                  ) : (
                                    <Square className="w-3.5 h-3.5 text-slate-400" />
                                  )}
                                  <span>{count > 1 ? `${count} ${opt}` : opt}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = setChecklistItemCount(
                                      checkedChecklist,
                                      opt,
                                      count + 1
                                    );
                                    setFormData({ ...formData, [col]: next.join(", ") });
                                  }}
                                  className="ml-0.5 px-1 rounded bg-emerald-400/25 hover:bg-emerald-400/45 text-emerald-100 font-bold"
                                  title={`Tambah 1 ${opt}`}
                                >
                                  +
                                </button>
                                {active && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const next = setChecklistItemCount(
                                        checkedChecklist,
                                        opt,
                                        count - 1
                                      );
                                      setFormData({ ...formData, [col]: next.join(", ") });
                                    }}
                                    className="px-1 rounded bg-rose-500/25 hover:bg-rose-500/45 text-rose-100 font-bold"
                                    title={`Kurangi 1 ${opt}`}
                                  >
                                    -
                                  </button>
                                )}
                              </div>
                            );
                          })
                        ) : (
                          <span className="text-[11px] text-blue-200/70">
                            Belum ada opsi ceklist. Klik <b>Atur</b> untuk menambah opsi.
                          </span>
                        )}
                      </div>
                    ) : fieldType === "select" && !isCustomMode ? (
                      <select
                        value={currentVal}
                        onChange={(e) => setFormData({ ...formData, [col]: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950/85 border border-blue-300/25 text-xs text-white focus:outline-none focus:border-orange-400"
                      >
                        <option value="">-- Pilih {col} --</option>
                        {isOutside && <option value={currentVal}>{currentVal}</option>}
                        {options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : fieldType === "textarea" ? (
                      <textarea
                        rows={2}
                        value={currentVal}
                        onChange={(e) => setFormData({ ...formData, [col]: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950/70 border border-blue-300/25 text-xs text-white focus:outline-none focus:border-orange-400"
                      />
                    ) : fieldType === "currency" ? (
                      <div className="relative">
                        <span className="text-[10px] text-amber-300 font-semibold absolute left-3 top-2.5">
                          Rp
                        </span>
                        <input
                          type="number"
                          value={String(currentVal).replace(/[^\d.-]+/g, "")}
                          onChange={(e) => setFormData({ ...formData, [col]: e.target.value })}
                          className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950/70 border border-blue-300/25 text-xs text-white focus:outline-none focus:border-orange-400"
                        />
                      </div>
                    ) : (
                      <input
                        type={
                          fieldType === "date" || fieldType === "number" || fieldType === "tel"
                            ? fieldType
                            : "text"
                        }
                        value={currentVal}
                        placeholder={currentVal === "" ? "Kosong — klik untuk isi" : undefined}
                        onChange={(e) => setFormData({ ...formData, [col]: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950/70 border border-blue-300/25 text-xs text-white focus:outline-none focus:border-orange-400"
                      />
                    )}
                  </div>
                );
              })}
              <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-xs text-slate-200"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn-orange-gloss px-5 py-2 rounded-xl text-xs font-semibold text-white"
                >
                  Simpan Data
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {bulkModalOpen && isCrudUnlocked && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-blue w-full max-w-lg rounded-2xl p-5 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-base font-bold text-white">Edit Massal Kolom KPM</h3>
              <button
                type="button"
                onClick={() => setBulkModalOpen(false)}
                className="text-blue-200 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={applyBulkEdit} className="space-y-3 text-xs">
              <div>
                <label className="block text-[10px] text-orange-200 mb-1">Cakupan Data</label>
                <select
                  value={bulkScope}
                  onChange={(e) => setBulkScope(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                >
                  <option value="SELECTED">Baris Terceklis ({selectedIds.length})</option>
                  <option value="FILTERED">Hasil Filter Saat Ini ({filtered.length})</option>
                  <option value="ALL">Seluruh Database KPM ({normalizedKpmList.length})</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-orange-200 mb-1">Kolom</label>
                  <select
                    value={bulkField}
                    onChange={(e) => setBulkField(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                  >
                    {columns.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-orange-200 mb-1">Mode</label>
                  <select
                    value={bulkMode}
                    onChange={(e) => setBulkMode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                  >
                    <option value="SET">Timpa / Isi Nilai</option>
                    <option value="PREFIX">Tambah di Depan</option>
                    <option value="SUFFIX">Tambah di Belakang</option>
                    <option value="REPLACE">Cari & Ganti</option>
                    <option value="CLEAR">Kosongkan</option>
                  </select>
                </div>
              </div>
              {bulkMode === "REPLACE" && (
                <div>
                  <label className="block text-[10px] text-orange-200 mb-1">Teks yang Dicari</label>
                  <input
                    value={bulkReplaceFrom}
                    onChange={(e) => setBulkReplaceFrom(e.target.value)}
                    placeholder="Contoh: KAB. TAPIN"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                  />
                </div>
              )}
              {bulkMode !== "CLEAR" && (
                <div>
                  <label className="block text-[10px] text-orange-200 mb-1">Nilai Baru</label>
                  <input
                    value={bulkValue}
                    onChange={(e) => setBulkValue(e.target.value)}
                    placeholder="Contoh: RANGDA MALINGKUNG / TAPIN UTARA / AKTIF"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBulkModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn-orange-gloss px-4 py-2 rounded-xl font-semibold text-white"
                >
                  Terapkan Edit Massal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {formatModalOpen && isCrudUnlocked && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-blue w-full max-w-xl rounded-2xl p-5 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-base font-bold text-white">Format Keseluruhan Data KPM</h3>
              <button
                type="button"
                onClick={() => setFormatModalOpen(false)}
                className="text-blue-200 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={applyMassFormat} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] text-orange-200 mb-1">Cakupan</label>
                  <select
                    value={formatScope}
                    onChange={(e) => setFormatScope(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                  >
                    <option value="ALL">Seluruh Data ({normalizedKpmList.length})</option>
                    <option value="FILTERED">Hasil Filter ({filtered.length})</option>
                    <option value="SELECTED">Baris Terceklis ({selectedIds.length})</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-orange-200 mb-1">Format Huruf</label>
                  <select
                    value={textCaseMode}
                    onChange={(e) => setTextCaseMode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                  >
                    <option value="UPPER">HURUF BESAR (UPPERCASE)</option>
                    <option value="TITLE">Awal Kata Kapital (Title Case)</option>
                    <option value="LOWER">huruf kecil (lowercase)</option>
                    <option value="KEEP">Biarkan</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-blue-100">
                  <input
                    type="checkbox"
                    checked={trimSpaces}
                    onChange={(e) => setTrimSpaces(e.target.checked)}
                  />
                  Rapikan spasi ganda & ujung
                </label>
                <label className="inline-flex items-center gap-2 text-blue-100">
                  <input
                    type="checkbox"
                    checked={cleanDigitsId}
                    onChange={(e) => setCleanDigitsId(e.target.checked)}
                  />
                  NIK, No. KK & No. Rek khusus angka
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="block text-[10px] text-orange-200 mb-1">
                    Samakan Kabupaten (opsional)
                  </label>
                  <input
                    value={presetKab}
                    onChange={(e) => setPresetKab(e.target.value)}
                    placeholder="mis. KAB. TAPIN"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-orange-200 mb-1">
                    Samakan Kecamatan (opsional)
                  </label>
                  <input
                    value={presetKec}
                    onChange={(e) => setPresetKec(e.target.value)}
                    placeholder="mis. TAPIN UTARA"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-orange-200 mb-1">
                    Samakan Desa/Kelurahan (opsional)
                  </label>
                  <input
                    value={presetDesa}
                    onChange={(e) => setPresetDesa(e.target.value)}
                    placeholder="mis. RANGDA MALINGKUNG"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-orange-200 mb-1">
                    Samakan Status (opsional)
                  </label>
                  <input
                    value={presetStatus}
                    onChange={(e) => setPresetStatus(e.target.value)}
                    placeholder="mis. Aktif"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFormatModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold"
                >
                  Jalankan Format Data
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
