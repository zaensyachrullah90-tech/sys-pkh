import React, { useEffect, useMemo, useRef, useState } from "react";
import { ref, update, remove, onValue, set } from "firebase/database";
import * as XLSX from "xlsx";
import { db } from "../config/firebase";
import {
  BASE_KPM_COLUMNS,
  parseExcelSmart,
  exportRowsToExcel,
  exportRowsToCSV,
  getWitaNow,
  sanitizeFirebaseObject,
} from "../services/excelService";
import {
  cleanKpmHeader,
  canonicalKpmHeader,
  getKpmCellValue,
  getKpmDesaValue,
  normalizeKpmRow,
  formatChecklistDisplay,
  getChecklistItemCount,
  setChecklistItemCount,
  sanitizeKpmKey,
  buildStrictDuplicateKey,
  deduplicateRowsAuto,
  computeAutoFormulaValue,
  applyAutoFormulasToRow,
  isGraduasiTextEligible,
  processExcelUploadWithRules,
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
    "kelurahandesa",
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
      const cleaned = cleanKpmHeader(cell);
      if (!cleaned) return;
      nonEmptyCount += 1;
      const ck = cleaned.toLowerCase().replace(/[^a-z0-9]+/g, "");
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
    if (Array.isArray(matrix[r]) && matrix[r].length > maxCols) maxCols = matrix[r].length;
  }

  const usedCounts = {};
  const rawHeaders = [];
  for (let i = 0; i < maxCols; i++) {
    const cleaned = cleanKpmHeader(headerLine[i]);
    let baseHeader = cleaned ? canonicalKpmHeader(cleaned) : `KOLOM_${i + 1}`;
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
    if (!Array.isArray(line) || line.every((c) => cleanKpmHeader(c) === "")) continue;
    const obj = {};
    rawHeaders.forEach((h, idx) => {
      if (HIDDEN_DISPLAY_HEADERS.has(h)) return;
      obj[h] = line[idx] ?? "";
    });
    rows.push(normalizeKpmRow(obj));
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
    const sheetDesa = cleanKpmHeader(sheetName).toUpperCase();

    rows.forEach((r) => {
      const normalized = normalizeKpmRow(r);
      const existingDesa = getKpmDesaValue(normalized);
      if (!existingDesa && sheetDesa) normalized["DESA/KELURAHAN"] = sheetDesa;

      const rtVal = String(getKpmCellValue(normalized, "RT") || "").trim();
      const rwVal = String(getKpmCellValue(normalized, "RW") || "").trim();
      const rtrwVal = String(getKpmCellValue(normalized, "RT RW") || "").trim();
      if (!rtrwVal && (rtVal || rwVal)) {
        normalized["RT RW"] = `${rtVal || "00"}/${rwVal || "00"}`;
      }
      allRows.push(normalized);
    });
  }

  if (allRows.length > 0) allHeaders.add("DESA/KELURAHAN");
  return { headers: Array.from(allHeaders), rows: allRows };
}

function parseChecklistValues(rawVal) {
  const formatted = formatChecklistDisplay(rawVal);
  if (Array.isArray(formatted) && formatted.length > 0) return formatted;
  if (Array.isArray(rawVal)) {
    return Array.from(new Set(rawVal.map((x) => cleanKpmHeader(x)).filter(Boolean)));
  }
  const s = String(rawVal ?? "").trim();
  if (!s) return [];
  return Array.from(
    new Set(
      s
        .split(/[;,|]+/)
        .map((x) => cleanKpmHeader(x))
        .filter(Boolean)
    )
  );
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
        // abaikan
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
      return Array.isArray(saved) ? saved.map(canonicalKpmHeader).filter(Boolean) : [];
    } catch {
      return [];
    }
  });

  const [frozenColumns, setFrozenColumns] = useState(() => {
    try {
      const saved = JSON.parse(safeGetStorage("ebukbes_frozen_cols", "null"));
      if (Array.isArray(saved) && saved.length > 0) {
        return saved.map(canonicalKpmHeader).filter(Boolean);
      }
    } catch {
      // abaikan
    }
    return ["NAMA"];
  });

  const [hiddenHeaders, setHiddenHeaders] = useState(() => {
    try {
      const saved = JSON.parse(safeGetStorage("ebukbes_hidden_cols", "[]"));
      return Array.isArray(saved) ? saved.map(canonicalKpmHeader).filter(Boolean) : [];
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
  const autoCleanRunningRef = useRef(false);

  const pushToast = (title, message, variant = "success") => {
    const duration = 5000;
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, message, variant, duration }]);
    try {
      onNotify?.(title, message);
    } catch {
      // abaikan
    }
    toastTimerRef.current[id] = window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
      delete toastTimerRef.current[id];
    }, duration);
  };

  useEffect(() => {
    return () => {
      Object.values(toastTimerRef.current).forEach((t) => window.clearTimeout(t));
      if (viewSyncTimerRef.current) window.clearTimeout(viewSyncTimerRef.current);
    };
  }, []);

  const deletedHeadersSet = useMemo(
    () => new Set(deletedHeaders.map((h) => canonicalKpmHeader(h))),
    [deletedHeaders]
  );
  const hiddenHeadersSet = useMemo(
    () => new Set(hiddenHeaders.map((h) => canonicalKpmHeader(h))),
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
      pushToast("Admin Terbuka", "Ceklis, tambah, edit massal, format, kolom & hapus aktif.", "success");
      const cb = pendingAdminActionRef.current;
      pendingAdminActionRef.current = null;
      if (cb) window.setTimeout(() => cb(), 40);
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

  const syncRowsToFirebase = async (rows, extraCols, deleteIds = [], extraPatch = {}) => {
    setBusySync(true);
    try {
      if (Array.isArray(extraCols)) await set(ref(db, "schema/kpmColumns"), extraCols);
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
        for (const batch of chunkArray(Object.entries(extraPatch), 300)) {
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
            ? Object.entries(val).map(([id, item]) => ({
                id,
                ...(item && typeof item === "object" ? flattenAndDecodeFirebaseRow(item) : {}),
              }))
            : [];

        if (rawList.length === 0 && clearedByUserRef.current) {
          clearedByUserRef.current = false;
          safeSetStorage("ebukbes_kpm", JSON.stringify([]));
          onLocalSync?.({ kpmList: [] });
          setLoadingDb(false);
          return;
        }

        const dedup = deduplicateRowsAuto(rawList);
        const uniqueIds = new Set(dedup.uniqueRows.map((u) => String(u.id)));
        const staleFirebaseKeys = rawList
          .map((r) => String(r.id))
          .filter((id) => !uniqueIds.has(id));

        safeSetStorage("ebukbes_kpm", JSON.stringify(dedup.uniqueRows));
        onLocalSync?.({ kpmList: dedup.uniqueRows });
        setLoadingDb(false);

        if (staleFirebaseKeys.length > 0 && !autoCleanRunningRef.current) {
          autoCleanRunningRef.current = true;
          syncRowsToFirebase(dedup.uniqueRows, null, staleFirebaseKeys)
            .then(() => {
              pushToast(
                "Auto Anti-Ganda",
                `${staleFirebaseKeys.length} data ganda dihapus otomatis di database.`,
                "info"
              );
            })
            .catch(() => {})
            .finally(() => {
              autoCleanRunningRef.current = false;
            });
        }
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
                .map((c) => canonicalKpmHeader(decodeFbKey(c)))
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
            const nextOrder = cfg.customColumnOrder.map(canonicalKpmHeader).filter(Boolean);
            setCustomColumnOrder(nextOrder);
            safeSetStorage("ebukbes_col_order", JSON.stringify(nextOrder));
          }
          if (Array.isArray(cfg.frozenColumns)) {
            const nextFrozen = cfg.frozenColumns.map(canonicalKpmHeader).filter(Boolean);
            setFrozenColumns(nextFrozen);
            safeSetStorage("ebukbes_frozen_cols", JSON.stringify(nextFrozen));
          }
          if (Array.isArray(cfg.hiddenHeaders)) {
            const nextHidden = cfg.hiddenHeaders.map(canonicalKpmHeader).filter(Boolean);
            setHiddenHeaders(nextHidden);
            safeSetStorage("ebukbes_hidden_cols", JSON.stringify(nextHidden));
          }
          if (Array.isArray(cfg.deletedHeaders)) {
            const nextDeleted = cfg.deletedHeaders.map(canonicalKpmHeader).filter(Boolean);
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
    () => deduplicateRowsAuto(Array.isArray(kpmList) ? kpmList : []).uniqueRows,
    [kpmList]
  );

  const columns = useMemo(() => {
    const allFound = new Set(
      (BASE_KPM_COLUMNS || [])
        .map(canonicalKpmHeader)
        .filter((c) => c && !HIDDEN_DISPLAY_HEADERS.has(c) && !deletedHeadersSet.has(c))
    );
    (extraColumns || []).forEach((c) => {
      const h = canonicalKpmHeader(c);
      if (h && !HIDDEN_DISPLAY_HEADERS.has(h) && !deletedHeadersSet.has(h)) allFound.add(h);
    });
    normalizedKpmList.forEach((row) => {
      Object.keys(row || {}).forEach((k) => {
        if (SYSTEM_META_KEYS.has(k)) return;
        const h = canonicalKpmHeader(k);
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
        .map((r) => cleanKpmHeader(getKpmCellValue(r, "KABUPATEN")).toUpperCase())
        .filter(Boolean)
    );
    return ["SEMUA", ...Array.from(s).sort((a, b) => a.localeCompare(b, "id"))];
  }, [normalizedKpmList]);

  const kecOptions = useMemo(() => {
    const s = new Set(
      normalizedKpmList
        .map((r) => cleanKpmHeader(getKpmCellValue(r, "KECAMATAN")).toUpperCase())
        .filter(Boolean)
    );
    return ["SEMUA", ...Array.from(s).sort((a, b) => a.localeCompare(b, "id"))];
  }, [normalizedKpmList]);

  const desaOptions = useMemo(() => {
    const s = new Set();
    normalizedKpmList.forEach((r) => {
      const desaVal = getKpmDesaValue(r);
      if (desaVal) s.add(desaVal);
    });
    return ["SEMUA", ...Array.from(s).sort((a, b) => a.localeCompare(b, "id"))];
  }, [normalizedKpmList]);

  const openFieldConfigFor = (col) => {
    const target = canonicalKpmHeader(col);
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
    const target = canonicalKpmHeader(configTargetCol);
    if (!target) return;
    const parsedOptions = Array.from(
      new Set(configOptionsText.split(",").map((s) => cleanKpmHeader(s)).filter(Boolean))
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
    pushToast("Aturan Field Tersimpan", `Tipe field "${target}" diset ke ${configType.toUpperCase()}.`, "success");
  };

  const toggleFreezeColumn = (col) => {
    const target = canonicalKpmHeader(col);
    if (!target) return;
    const exists = frozenColumns.includes(target);
    const next = exists ? frozenColumns.filter((c) => c !== target) : [...frozenColumns, target];
    setFrozenColumns(next);
    safeSetStorage("ebukbes_frozen_cols", JSON.stringify(next));
    publishViewSettingsToFirebase({ frozenColumns: next });
    pushToast(exists ? "Freeze Dilepas" : "Kolom Dibekukan", `Kolom "${target}" diperbarui.`, "info");
  };

  const toggleHideColumn = (col) => {
    if (!requireCrudAccess("menyembunyikan header")) return;
    const target = canonicalKpmHeader(col);
    if (!target) return;
    const exists = hiddenHeaders.includes(target);
    const next = exists ? hiddenHeaders.filter((c) => c !== target) : [...hiddenHeaders, target];
    setHiddenHeaders(next);
    safeSetStorage("ebukbes_hidden_cols", JSON.stringify(next));
    publishViewSettingsToFirebase({ hiddenHeaders: next });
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
    setDragCol(null);
  };

  const resetColumnOrder = () => {
    setCustomColumnOrder([]);
    safeRemoveStorage("ebukbes_col_order");
    publishViewSettingsToFirebase({ customColumnOrder: [] });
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
      getKpmCellValue(row, "NAMA") ||
        getKpmCellValue(row, "NAMA KEPALA KELUARGA") ||
        getKpmCellValue(row, "NAMA PENGURUS") ||
        ""
    ).trim();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = normalizedKpmList.filter((row) => {
      const kabVal = cleanKpmHeader(getKpmCellValue(row, "KABUPATEN")).toUpperCase();
      const kecVal = cleanKpmHeader(getKpmCellValue(row, "KECAMATAN")).toUpperCase();
      const desaVal = getKpmDesaValue(row);
      const okKab = filterKab === "SEMUA" || kabVal === filterKab;
      const okKec = filterKec === "SEMUA" || kecVal === filterKec;
      const okDesa = filterDesa === "SEMUA" || desaVal === filterDesa;
      const haystack = [
        ...columns.map((c) => String(getKpmCellValue(row, c) || "").toLowerCase()),
        desaVal.toLowerCase(),
      ].join(" ");
      return okKab && okKec && okDesa && (!q || haystack.includes(q));
    });

    if (sortBy === "DEFAULT") return base;
    const dir = sortDir === "desc" ? -1 : 1;
    return [...base].sort((a, b) => {
      if (sortBy === "DATE") {
        return (
          (parseDateSortable(getKpmCellValue(a, "UPDATE_WITA") || a.updatedAt) -
            parseDateSortable(getKpmCellValue(b, "UPDATE_WITA") || b.updatedAt)) *
          dir
        );
      }
      if (sortBy === "KECAMATAN") {
        const ka = String(getKpmCellValue(a, "KECAMATAN") || "").trim();
        const kb = String(getKpmCellValue(b, "KECAMATAN") || "").trim();
        const cmp = ka.localeCompare(kb, "id", { sensitivity: "base" }) * dir;
        if (cmp !== 0) return cmp;
        return getRowNameForSort(a).localeCompare(getRowNameForSort(b), "id", { sensitivity: "base" });
      }
      const va = String(getKpmCellValue(a, sortBy) || "").trim();
      const vb = String(getKpmCellValue(b, sortBy) || "").trim();
      const na = Number(va.replace(/\s+/g, ""));
      const nb = Number(vb.replace(/\s+/g, ""));
      if (va !== "" && vb !== "" && !Number.isNaN(na) && !Number.isNaN(nb)) return (na - nb) * dir;
      return va.localeCompare(vb, "id", { sensitivity: "base" }) * dir;
    });
  }, [normalizedKpmList, search, filterKab, filterKec, filterDesa, columns, sortBy, sortDir]);

  const totalPages = useMemo(
    () => (pageSize === "ALL" ? 1 : Math.max(1, Math.ceil(filtered.length / pageSize))),
    [filtered.length, pageSize]
  );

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
    if (sortBy === col) setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    else {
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
    setSelectedIds((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]));
  };

  const toggleSelectAllFiltered = () => {
    if (!requireCrudAccess("menceklis semua data")) return;
    if (allFilteredSelected) {
      const removeSet = new Set(filtered.map((r) => String(r.id)));
      setSelectedIds((prev) => prev.filter((id) => !removeSet.has(String(id))));
    } else {
      setSelectedIds(Array.from(new Set([...selectedIds, ...filtered.map((r) => String(r.id))])));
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
    columns.forEach((c) => (copy[c] = getKpmCellValue(row, c) ?? ""));
    setFormData(copy);
    setCustomSelectFields({});
    setShowFieldConfig(false);
    setModalOpen(true);
  };

  const saveRecord = async (e) => {
    e.preventDefault();
    const witaNow = getWitaNow();
    const candidate = normalizeKpmRow({
      ...formData,
      UPDATE_WITA: formData.UPDATE_WITA || witaNow,
      id: editingId || "",
      updatedAt: witaNow,
    });

    const withFormula = applyAutoFormulasToRow(candidate, columns, getKpmCellValue);
    const { key } = buildStrictDuplicateKey(withFormula, Date.now());
    const dedupKey = sanitizeKpmKey(key);
    const record = { ...withFormula, id: dedupKey };

    const withoutOld = normalizedKpmList.filter(
      (r) => String(r.id) !== String(editingId || "") && String(r.id) !== dedupKey
    );
    const dedup = deduplicateRowsAuto([...withoutOld, record], columns);

    const deleteIds = [];
    if (editingId && editingId !== dedupKey) deleteIds.push(editingId);
    dedup.removedIds.forEach((id) => deleteIds.push(id));

    safeSetStorage("ebukbes_kpm", JSON.stringify(dedup.uniqueRows));
    onLocalSync?.({ kpmList: dedup.uniqueRows });

    try {
      await syncRowsToFirebase([record], null, deleteIds);
      pushToast(
        editingId ? "Update Tersimpan" : "Data Tersimpan",
        `"${getRowNameForSort(record) || dedupKey}" tersimpan (anti-ganda aktif).`,
        "success"
      );
    } catch (err) {
      pushToast("Sync Tertunda", `Tersimpan lokal, gagal sync Firebase: ${err.message}`, "error");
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
      pushToast("Sync Gagal", err.message, "error");
    }
  };

  const handleDeleteSelected = async () => {
    if (!requireCrudAccess("menghapus data terpilih")) return;
    if (selectedIds.length === 0 || !window.confirm(`Hapus ${selectedIds.length} data KPM?`)) return;
    const targetSet = new Set(selectedIds.map(String));
    const nextList = normalizedKpmList.filter((k) => !targetSet.has(String(k.id)));
    safeSetStorage("ebukbes_kpm", JSON.stringify(nextList));
    onLocalSync?.({ kpmList: nextList });
    try {
      await syncRowsToFirebase([], null, Array.from(targetSet));
      setSelectedIds([]);
      pushToast("Hapus Massal Sukses", `${targetSet.size} baris dihapus.`, "success");
    } catch (err) {
      pushToast("Sync Gagal", err.message, "error");
    }
  };

  const handleDeleteAll = async () => {
    if (!requireCrudAccess("menghapus semua data")) return;
    if (normalizedKpmList.length === 0) return;
    const total = normalizedKpmList.length;
    if (!window.confirm(`Hapus SEMUA (${total}) data KPM?`)) return;
    if (window.prompt('Ketik "HAPUS SEMUA" untuk konfirmasi:') !== "HAPUS SEMUA") return;
    clearedByUserRef.current = true;
    safeSetStorage("ebukbes_kpm", JSON.stringify([]));
    onLocalSync?.({ kpmList: [] });
    setSelectedIds([]);
    try {
      setBusySync(true);
      await remove(ref(db, "kpm"));
      pushToast("Database Dikosongkan", `${total} baris dihapus.`, "success");
    } finally {
      setBusySync(false);
    }
  };

  const handleDeduplicateNow = async () => {
    if (!requireCrudAccess("menjalankan cek anti-ganda")) return;
    const dedup = deduplicateRowsAuto(normalizedKpmList, columns);
    safeSetStorage("ebukbes_kpm", JSON.stringify(dedup.uniqueRows));
    onLocalSync?.({ kpmList: dedup.uniqueRows });
    await syncRowsToFirebase(dedup.uniqueRows, null, dedup.removedIds);
    pushToast(
      "Anti-Ganda Otomatis Selesai",
      `${dedup.removedCount} data ganda dihapus · ${dedup.uniqueRows.length} data unik.`,
      "success"
    );
  };

  const addColumnToSystem = async (e) => {
    e.preventDefault();
    if (!requireCrudAccess("menambah header")) return;
    const key = canonicalKpmHeader(newColName);
    if (!key || HIDDEN_DISPLAY_HEADERS.has(key)) return;
    const nextDeleted = deletedHeaders.filter((h) => canonicalKpmHeader(h) !== key);
    setDeletedHeaders(nextDeleted);
    safeSetStorage("ebukbes_deleted_cols", JSON.stringify(nextDeleted));
    publishViewSettingsToFirebase({ deletedHeaders: nextDeleted });
    const nextExtra = Array.from(
      new Set([...columns.filter((c) => !BASE_KPM_COLUMNS.includes(c)), key])
    );
    safeSetStorage("ebukbes_cols", JSON.stringify(nextExtra));
    onLocalSync?.({ extraColumns: nextExtra });
    await set(ref(db, "schema/kpmColumns"), nextExtra);
    setNewColName("");
    pushToast("Header Ditambahkan", `Kolom "${key}" aktif.`, "success");
  };

  const handleRenameColumn = async (e) => {
    e.preventDefault();
    if (!requireCrudAccess("mengedit header")) return;
    const oldKey = canonicalKpmHeader(renameTarget);
    const newKey = canonicalKpmHeader(renameValue);
    if (!oldKey || !newKey || oldKey === newKey) return;
    const deleteFieldPatch = {};
    const nextList = normalizedKpmList.map((row) => {
      const copy = { ...row };
      const val = getKpmCellValue(copy, oldKey);
      if (val !== "" && !String(copy[newKey] ?? "").trim()) copy[newKey] = val;
      delete copy[oldKey];
      deleteFieldPatch[`kpm/${copy.id}/${encodeFbKey(oldKey)}`] = null;
      return copy;
    });
    const nextExtra = Array.from(
      new Set([...columns.filter((c) => !BASE_KPM_COLUMNS.includes(c) && c !== oldKey), newKey])
    );
    safeSetStorage("ebukbes_kpm", JSON.stringify(nextList));
    safeSetStorage("ebukbes_cols", JSON.stringify(nextExtra));
    onLocalSync?.({ kpmList: nextList, extraColumns: nextExtra });
    await syncRowsToFirebase(nextList, nextExtra, [], deleteFieldPatch);
    pushToast("Header Diperbarui", `${oldKey} → ${newKey}`, "success");
  };

  const handleDeleteHeader = async (colKey) => {
    if (!requireCrudAccess("menghapus header")) return;
    const target = canonicalKpmHeader(colKey);
    if (!target || !window.confirm(`Hapus header "${target}"?`)) return;
    const nextDeleted = Array.from(new Set([...deletedHeaders, target]));
    setDeletedHeaders(nextDeleted);
    safeSetStorage("ebukbes_deleted_cols", JSON.stringify(nextDeleted));
    publishViewSettingsToFirebase({ deletedHeaders: nextDeleted });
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
    await syncRowsToFirebase([], nextExtra, [], deleteFieldPatch);
    pushToast("Header Dihapus", `Header "${target}" dihapus.`, "success");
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
    if (targetRows.length === 0) return;
    const witaNow = getWitaNow();
    const targetIds = new Set(targetRows.map((r) => String(r.id)));
    const updatedRows = normalizedKpmList.map((row) => {
      if (!targetIds.has(String(row.id))) return row;
      const prevVal = String(getKpmCellValue(row, bulkField) ?? "");
      let nextVal = prevVal;
      if (bulkMode === "SET") nextVal = bulkValue;
      else if (bulkMode === "PREFIX") nextVal = `${bulkValue}${prevVal}`;
      else if (bulkMode === "SUFFIX") nextVal = `${prevVal}${bulkValue}`;
      else if (bulkMode === "REPLACE")
        nextVal = bulkReplaceFrom ? prevVal.split(bulkReplaceFrom).join(bulkValue) : prevVal;
      else if (bulkMode === "CLEAR") nextVal = "";
      return normalizeKpmRow({
        ...row,
        [bulkField]: nextVal,
        UPDATE_WITA: witaNow,
        updatedAt: witaNow,
      });
    });
    const dedup = deduplicateRowsAuto(updatedRows, columns);
    safeSetStorage("ebukbes_kpm", JSON.stringify(dedup.uniqueRows));
    onLocalSync?.({ kpmList: dedup.uniqueRows });
    await syncRowsToFirebase(dedup.uniqueRows, null, dedup.removedIds);
    setBulkModalOpen(false);
    pushToast(
      "Edit Massal Sukses",
      `${targetIds.size} baris diperbarui · ${dedup.removedCount} ganda dihapus.`,
      "success"
    );
  };

  const applyMassFormat = async (e) => {
    e.preventDefault();
    if (!requireCrudAccess("format massal")) return;
    const targetRows = resolveScopeRows(formatScope);
    if (targetRows.length === 0) return;
    const witaNow = getWitaNow();
    const targetIds = new Set(targetRows.map((r) => String(r.id)));
    const allHeaders = Array.from(new Set([...PREFERRED_ORDER, ...columns])).filter(
      (h) => !HIDDEN_DISPLAY_HEADERS.has(h)
    );
    const updatedRows = normalizedKpmList.map((row) => {
      if (!targetIds.has(String(row.id))) return row;
      const next = normalizeKpmRow({ ...row });
      for (const col of allHeaders) {
        const raw = getKpmCellValue(next, col);
        if (raw === undefined || raw === null || raw === "") continue;
        let val = String(raw);
        if (trimSpaces) val = val.replace(/\s+/g, " ").trim();
        if (["NIK", "NO KK", "NO REK", "NIK PENGURUS PKH"].includes(col)) {
          if (cleanDigitsId) val = val.replace(/\D+/g, "");
        } else if (col === "UPDATE_WITA") val = witaNow;
        else if (textCaseMode === "UPPER") val = val.toUpperCase();
        else if (textCaseMode === "TITLE") val = toTitleCase(val);
        else if (textCaseMode === "LOWER") val = val.toLowerCase();
        next[col] = val;
      }
      if (presetKab.trim())
        next["KABUPATEN"] =
          textCaseMode === "TITLE" ? toTitleCase(presetKab.trim()) : presetKab.trim().toUpperCase();
      if (presetKec.trim())
        next["KECAMATAN"] =
          textCaseMode === "TITLE" ? toTitleCase(presetKec.trim()) : presetKec.trim().toUpperCase();
      if (presetDesa.trim())
        next["DESA/KELURAHAN"] =
          textCaseMode === "TITLE" ? toTitleCase(presetDesa.trim()) : presetDesa.trim().toUpperCase();
      if (presetStatus.trim()) next["STATUS"] = presetStatus.trim();
      next["UPDATE_WITA"] = witaNow;
      next.updatedAt = witaNow;
      return normalizeKpmRow(next);
    });
    const dedup = deduplicateRowsAuto(updatedRows, columns);
    safeSetStorage("ebukbes_kpm", JSON.stringify(dedup.uniqueRows));
    onLocalSync?.({ kpmList: dedup.uniqueRows });
    await syncRowsToFirebase(dedup.uniqueRows, null, dedup.removedIds);
    setFormatModalOpen(false);
    pushToast(
      "Format Massal Sukses",
      `${targetIds.size} baris diformat · ${dedup.removedCount} ganda dihapus.`,
      "success"
    );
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
        rawRows = (parsed.rows || []).map(normalizeKpmRow);
        rawHeaders = parsed.extraColumns || [];
      }

      const uploadedHeaders = Array.from(
        new Set(
          (rawHeaders || [])
            .map(canonicalKpmHeader)
            .filter((h) => h && !HIDDEN_DISPLAY_HEADERS.has(h))
        )
      );

      const uploadResult = processExcelUploadWithRules(
        normalizedKpmList,
        rawRows,
        Array.from(new Set([...columns, ...uploadedHeaders]))
      );

      const mergedExtra = Array.from(
        new Set([
          ...(extraColumns || []).map(canonicalKpmHeader).filter(Boolean),
          ...columns.filter((c) => !BASE_KPM_COLUMNS.includes(c)),
          ...uploadedHeaders.filter((c) => !BASE_KPM_COLUMNS.includes(c)),
        ])
      );

      safeSetStorage("ebukbes_kpm", JSON.stringify(uploadResult.rows));
      safeSetStorage("ebukbes_cols", JSON.stringify(mergedExtra));
      onLocalSync?.({ kpmList: uploadResult.rows, extraColumns: mergedExtra });

      await syncRowsToFirebase(uploadResult.rows, mergedExtra, []);

      pushToast(
        "Import Excel Selesai",
        `${uploadResult.insertedCount} masuk · ${uploadResult.rejectedNikCount} ganda dihapus otomatis.`,
        "success"
      );
    } catch (err) {
      pushToast("Gagal Impor", err.message, "error");
    } finally {
      setImporting(false);
      e.target.value = "";
    }
  };

  const handleExportPDF = () => {
    const printCols = effectiveDisplayColumns.slice(0, 12);
    const win = window.open("", "_blank", "width=1200,height=800");
    if (!win) return;
    const headHtml = `<th>NO</th>${printCols.map((c) => `<th>${escapeHtml(c)}</th>`).join("")}`;
    const bodyHtml = filtered
      .map(
        (row, idx) =>
          `<tr><td>${idx + 1}</td>${printCols
            .map((c) => `<td>${escapeHtml(getKpmCellValue(row, c) || "-")}</td>`)
            .join("")}</tr>`
      )
      .join("");
    win.document.write(
      `<!doctype html><html><head><title>Rekap KPM</title><style>@page{size:landscape;margin:10mm}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cbd5e1;padding:4px;font-size:9px}</style></head><body><h3>Database KPM (${filtered.length} Data)</h3><table><thead><tr>${headHtml}</tr></thead><tbody>${bodyHtml}</tbody></table><script>window.onload=()=>window.print()</script></body></html>`
    );
    win.document.close();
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
    <div id="kpm" className="space-y-4 w-full min-w-0">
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
          25% { transform: translateX(-8px); }
          75% { transform: translateX(8px); }
        }
        .toast-3d { animation: toast3dIn 0.3s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .toast-bar { transform-origin: left center; animation: toastProgress var(--toast-ms, 5000ms) linear forwards; }
        .admin-modal-anim { animation: adminModalPop 0.28s cubic-bezier(0.16, 1, 0.3, 1) both; }
        .admin-shake { animation: adminShake 0.42s ease-in-out; }
        .kpm-scroll-box { -webkit-overflow-scrolling: touch; overscroll-behavior-x: contain; touch-action: pan-x pan-y; }
      `}</style>

      {adminModalOpen && (
        <div className="fixed inset-0 z-[130] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
          <div
            className={`admin-modal-anim ${
              adminErrorShake ? "admin-shake" : ""
            } glass-blue w-full max-w-sm rounded-3xl p-6 border border-amber-400/40 space-y-4`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-amber-400/20 border border-amber-300/50 flex items-center justify-center text-amber-300">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white">Masuk Mode Admin</h3>
                  <p className="text-[11px] text-blue-200/80">Buka ceklis, tambah, upload & hapus</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAdminModalOpen(false)}
                className="p-1 text-blue-200 hover:text-white"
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
                  value={adminPinInput}
                  onChange={(e) => {
                    setAdminPinInput(e.target.value);
                    if (adminErrorText) setAdminErrorText("");
                  }}
                  placeholder="Masukkan kode Admin..."
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-slate-950/85 border border-amber-300/35 text-sm text-white"
                />
                <button
                  type="button"
                  onClick={() => setAdminShowPin((v) => !v)}
                  className="absolute right-2.5 top-2.5 text-blue-200/75 hover:text-white"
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
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdminModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-xs text-slate-200"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn-orange-gloss px-5 py-2 rounded-xl text-xs font-bold text-white inline-flex items-center gap-1.5"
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
          className="fixed top-4 right-4 z-[140] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              style={{ "--toast-ms": `${t.duration || 5000}ms` }}
              className={`toast-3d relative overflow-hidden pointer-events-auto p-3.5 rounded-2xl border backdrop-blur-xl flex items-start gap-2.5 text-xs ${
                t.variant === "error"
                  ? "bg-rose-950/95 border-rose-400/60 text-rose-100"
                  : t.variant === "info"
                  ? "bg-cyan-950/95 border-cyan-400/60 text-cyan-100"
                  : "bg-emerald-950/95 border-emerald-400/60 text-emerald-100"
              }`}
            >
              {t.variant === "error" ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" />
              )}
              <div className="flex-1 min-w-0">
                <div className="font-extrabold flex items-center gap-1">
                  <Sparkles className="w-3 h-3 opacity-80" /> {t.title}
                </div>
                <div className="opacity-90 break-words mt-0.5">{t.message}</div>
              </div>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="opacity-70 hover:opacity-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
              <span className="toast-bar absolute bottom-0 left-0 right-0 h-[3px] bg-white/40" />
            </div>
          ))}
        </div>
      )}

      {/* Header Card */}
      <div className="glass-blue rounded-2xl p-4 border border-cyan-400/20 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-white whitespace-nowrap">
              Database KPM ({filtered.length} / {normalizedKpmList.length})
            </h2>
            <button
              type="button"
              onClick={handleToggleLock}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 border whitespace-nowrap shrink-0 ${
                isCrudUnlocked
                  ? "bg-emerald-500/20 text-emerald-200 border-emerald-400/45"
                  : "bg-slate-900/90 text-amber-300 border-amber-400/45"
              }`}
            >
              {isCrudUnlocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              {isCrudUnlocked ? "Admin Aktif" : "Mode View"}
            </button>
            {(loadingDb || busySync) && (
              <span className="text-xs text-cyan-300 font-normal whitespace-nowrap">
                · Sinkronisasi...
              </span>
            )}
          </div>

          <p className="text-[11px] sm:text-xs text-blue-200/80">
            {effectiveDisplayColumns.length} Tampil · {hiddenHeaders.length} Hidden ·{" "}
            {frozenColumns.length} Freeze ({frozenColumns.join(", ") || "tidak ada"})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {isCrudUnlocked && (
            <>
              <button
                type="button"
                onClick={openCreate}
                className="btn-orange-gloss px-3 py-2 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" /> Tambah KPM
              </button>
              <button
                type="button"
                onClick={handleDeduplicateNow}
                className="px-3 py-2 rounded-xl bg-teal-600/85 hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-4 h-4" /> Bersihkan Ganda
              </button>
              <button
                type="button"
                onClick={() => {
                  setBulkScope(selectedIds.length > 0 ? "SELECTED" : "FILTERED");
                  setBulkModalOpen(true);
                }}
                className="px-3 py-2 rounded-xl bg-indigo-600/85 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Layers className="w-4 h-4" /> Edit Massal
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormatScope(selectedIds.length > 0 ? "SELECTED" : "ALL");
                  setFormatModalOpen(true);
                }}
                className="px-3 py-2 rounded-xl bg-amber-500/90 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Wand2 className="w-4 h-4" /> Format Data
              </button>
              <button
                type="button"
                onClick={() => setShowColsPanel((v) => !v)}
                className="glass-blue px-3 py-2 rounded-xl text-blue-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Columns className="w-4 h-4 text-orange-400" /> Kolom & Freeze
              </button>
              <label className="px-3 py-2 rounded-xl bg-blue-600/80 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
                <Upload className="w-4 h-4" /> {importing ? "Mapping..." : "Upload Excel"}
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
                className="px-3 py-2 rounded-xl bg-red-900/70 hover:bg-red-800 disabled:opacity-40 text-red-100 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Hapus Semua
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleExportPDF}
            className="px-3 py-2 rounded-xl bg-rose-600/90 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" /> PDF
          </button>
          <button
            type="button"
            onClick={() => {
              exportRowsToExcel(filtered, effectiveDisplayColumns);
              pushToast("Export XLSX", `${filtered.length} baris diekspor.`, "success");
            }}
            className="px-3 py-2 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" /> XLSX
          </button>
          <button
            type="button"
            onClick={() => {
              exportRowsToCSV(filtered, effectiveDisplayColumns);
              pushToast("Export CSV", `${filtered.length} baris diekspor.`, "success");
            }}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-blue-100 text-xs font-semibold whitespace-nowrap shrink-0"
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
              Edit Terpilih
            </button>
            <button
              type="button"
              onClick={() => {
                setFormatScope("SELECTED");
                setFormatModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-bold"
            >
              Format Terpilih
            </button>
            <button
              type="button"
              onClick={handleDeleteSelected}
              className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold"
            >
              Hapus ({selectedIds.length})
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200"
            >
              Batal
            </button>
          </div>
        </div>
      )}

      {isCrudUnlocked && showColsPanel && (
        <div className="glass-blue p-4 rounded-2xl space-y-3 border border-cyan-400/20">
          <form onSubmit={addColumnToSystem} className="flex flex-col sm:flex-row gap-2">
            <input
              required
              value={newColName}
              onChange={(e) => setNewColName(e.target.value)}
              placeholder="Tambah header baru..."
              className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-950/70 border border-blue-300/25 text-xs text-white"
            />
            <button
              type="submit"
              className="btn-orange-gloss px-4 py-2 rounded-xl text-xs font-semibold text-white shrink-0"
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
              placeholder="Nama header baru..."
              className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-950/70 border border-blue-300/25 text-xs text-white"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-blue-600 text-xs font-semibold text-white shrink-0"
            >
              Simpan Edit
            </button>
          </form>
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
                    className={isFrozen ? "text-amber-300" : "text-slate-400 hover:text-amber-300"}
                  >
                    {isFrozen ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleHideColumn(c)}
                    className={isHidden ? "text-sky-300" : "text-slate-400 hover:text-sky-300"}
                  >
                    {isHidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveColumnOrder(c, -1)}
                    className="disabled:opacity-30"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === columns.length - 1}
                    onClick={() => moveColumnOrder(c, 1)}
                    className="disabled:opacity-30"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteHeader(c)}
                    className="text-red-300 hover:text-red-200"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              );
            })}
            {hiddenHeaders.length > 0 && (
              <button
                type="button"
                onClick={resetColumnOrder}
                className="px-2.5 py-1 rounded-lg bg-slate-900 border border-white/15 text-[11px]"
              >
                Reset Urutan
              </button>
            )}
          </div>
        </div>
      )}

      {/* Search & Filter Card */}
      <div className="glass-blue rounded-2xl p-3.5 border border-cyan-400/20 space-y-3">
        <div className="relative w-full">
          <Search className="w-4 h-4 text-cyan-300 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari NO KK, NIK, NAMA, KABUPATEN, KECAMATAN, DESA/KELURAHAN..."
            className="w-full pl-10 pr-10 py-3 rounded-xl bg-slate-950/80 border border-cyan-400/30 text-xs sm:text-sm text-white focus:outline-none focus:border-cyan-400"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-blue-200/70 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          <select
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [by, dir] = e.target.value.split(":");
              setSortBy(by);
              setSortDir(dir || "asc");
            }}
            className="w-full min-w-0 px-3 py-2 rounded-xl bg-[#0B2246] border border-blue-300/25 text-xs text-white"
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
            className="w-full min-w-0 px-3 py-2 rounded-xl bg-[#0B2246] border border-blue-300/25 text-xs text-white"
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
            className="w-full min-w-0 px-3 py-2 rounded-xl bg-[#0B2246] border border-blue-300/25 text-xs text-white"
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
            className="w-full min-w-0 px-3 py-2 rounded-xl bg-[#0B2246] border border-blue-300/25 text-xs text-white"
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
                className={`flex-1 px-2 py-1 rounded-lg text-[11px] font-bold ${
                  pageSize === opt
                    ? "bg-cyan-400 text-slate-950"
                    : "text-blue-200 hover:bg-white/10"
                }`}
              >
                {opt === "ALL" ? "Semua" : opt}
              </button>
            ))}
          </div>
        </div>

        {(search ||
          sortBy !== "DEFAULT" ||
          filterKab !== "SEMUA" ||
          filterKec !== "SEMUA" ||
          filterDesa !== "SEMUA") && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={resetFilters}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-xs text-slate-200 inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Filter
            </button>
          </div>
        )}
      </div>

      {/* Table Card */}
      <div className="glass-blue rounded-2xl border border-cyan-400/20 shadow-2xl overflow-hidden">
        <div ref={tableScrollRef} className="kpm-scroll-box w-full overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[680px]">
            <thead className="bg-[#0A244D] text-orange-200 uppercase text-[10px] tracking-wider">
              <tr>
                {isCrudUnlocked && (
                  <th
                    style={{ width: CHECKBOX_COL_WIDTH, minWidth: CHECKBOX_COL_WIDTH, left: 0 }}
                    className="p-2.5 border-b border-r border-blue-300/15 sticky z-30 bg-[#0A244D]"
                  >
                    <button type="button" onClick={toggleSelectAllFiltered}>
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
                  className="p-2.5 border-b border-r border-blue-300/15 sticky z-30 bg-[#0A244D]"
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
                      className={`p-2.5 border-b border-blue-300/20 whitespace-nowrap group ${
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
                            className={
                              isFrozen
                                ? "text-amber-300"
                                : "opacity-65 hover:opacity-100 text-blue-200"
                            }
                          >
                            {isFrozen ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                          </button>
                          {isCrudUnlocked && (
                            <>
                              <button
                                type="button"
                                onClick={() => toggleHideColumn(col)}
                                className="opacity-50 hover:opacity-100 text-sky-200"
                              >
                                <EyeOff className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={origIdx === 0}
                                onClick={() => moveColumnOrder(col, -1)}
                                className="opacity-60 disabled:opacity-20"
                              >
                                <ChevronLeft className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={origIdx === columns.length - 1}
                                onClick={() => moveColumnOrder(col, 1)}
                                className="opacity-60 disabled:opacity-20"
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
                                className="opacity-60 hover:opacity-100"
                              >
                                <Pencil className="w-2.5 h-2.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteHeader(col)}
                                className="opacity-60 hover:opacity-100 text-rose-300"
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
                    className={`p-2.5 border-b border-l border-blue-300/20 bg-[#0A244D] ${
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
                const isRowGraduasiMerah = isGraduasiRowEligible(row, getKpmCellValue);

                const rowBg = isRowGraduasiMerah
                  ? checked
                    ? "bg-red-800"
                    : "bg-red-600"
                  : checked
                  ? "bg-[#2C2A18]"
                  : "bg-[#091D3D]";

                const stickyFrozenBg = isRowGraduasiMerah
                  ? checked
                    ? "bg-red-800"
                    : "bg-red-600"
                  : checked
                  ? "bg-[#2C2A18]"
                  : "bg-[#0C254F]";

                return (
                  <tr
                    key={row.id}
                    className={`transition ${
                      isRowGraduasiMerah
                        ? "bg-red-600 text-white hover:bg-red-700"
                        : checked
                        ? "bg-amber-500/15"
                        : "hover:bg-blue-500/15"
                    }`}
                  >
                    {isCrudUnlocked && (
                      <td
                        style={{ width: CHECKBOX_COL_WIDTH, minWidth: CHECKBOX_COL_WIDTH, left: 0 }}
                        className={`p-2.5 sticky z-20 border-r ${
                          isRowGraduasiMerah
                            ? "border-red-300/50 text-white"
                            : "border-blue-300/10"
                        } ${rowBg}`}
                      >
                        <button type="button" onClick={() => toggleSelectRow(row.id)}>
                          {checked ? (
                            <CheckSquare
                              className={`w-4 h-4 ${
                                isRowGraduasiMerah ? "text-white" : "text-amber-300"
                              }`}
                            />
                          ) : (
                            <Square
                              className={`w-4 h-4 ${
                                isRowGraduasiMerah ? "text-red-100" : "text-blue-200"
                              }`}
                            />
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
                      className={`p-2.5 sticky z-20 border-r ${
                        isRowGraduasiMerah
                          ? "border-red-300/50 text-white font-semibold"
                          : "border-blue-300/10 text-blue-200/70"
                      } ${rowBg}`}
                    >
                      {pageStartIdx + idx + 1}
                    </td>
                    {effectiveDisplayColumns.map((col) => {
                      const autoVal = computeAutoFormulaValue(row, col, getKpmCellValue);
                      const rawVal =
                        autoVal !== null && autoVal !== ""
                          ? autoVal
                          : getKpmCellValue(row, col);
                      const cfg = fieldConfigs[col] || {};
                      const displayVal =
                        rawVal === ""
                          ? "-"
                          : cfg.type === "currency"
                          ? formatRupiah(rawVal)
                          : cfg.type === "checkbox" || col === "KOMPONEN"
                          ? parseChecklistValues(rawVal).join(", ") || "-"
                          : String(rawVal);

                      const isGraduasiCol = col === "KET GRADUASI" || col === "KET. GRADUASI";
                      const isGraduasiRedCell =
                        isRowGraduasiMerah ||
                        (isGraduasiCol && isGraduasiTextEligible(displayVal));
                      const isFrozen = frozenSet.has(col);
                      const colW = getResponsiveColWidth(col);
                      const isEditableName = col === "NAMA" || col === "NAMA KEPALA KELUARGA";

                      const cellColorClass = isRowGraduasiMerah
                        ? isGraduasiCol
                          ? "text-white font-extrabold"
                          : "text-white font-medium"
                        : isGraduasiRedCell
                        ? "bg-red-600 text-white font-extrabold border-red-300/70"
                        : isEditableName
                        ? "font-semibold text-white"
                        : "text-blue-50/90";

                      return (
                        <td
                          key={col}
                          style={{
                            width: colW,
                            minWidth: colW,
                            ...(isFrozen ? { left: effectiveFrozenLeftMap[col] } : {}),
                          }}
                          className={`p-2.5 whitespace-nowrap ${
                            isFrozen
                              ? `sticky z-20 border-r shadow-[2px_0_8px_rgba(2,6,23,0.5)] ${
                                  isRowGraduasiMerah
                                    ? `border-red-300/60 ${stickyFrozenBg}`
                                    : isGraduasiRedCell
                                    ? "border-red-300/70 bg-red-600"
                                    : `border-amber-400/35 ${stickyFrozenBg}`
                                }`
                              : isRowGraduasiMerah
                              ? `border-r border-red-300/35 ${rowBg}`
                              : ""
                          } ${cellColorClass}`}
                        >
                          {isEditableName ? (
                            <button
                              type="button"
                              onClick={() => openEdit(row)}
                              className={`text-left font-semibold underline underline-offset-4 ${
                                isRowGraduasiMerah
                                  ? "text-white hover:text-amber-100"
                                  : "hover:text-amber-300 text-white"
                              }`}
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
                        className={`p-2.5 border-l whitespace-nowrap ${
                          isRowGraduasiMerah ? "border-red-300/50" : "border-blue-300/15"
                        } ${rowBg} ${isCompactViewport ? "" : "sticky right-0 z-20"}`}
                      >
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(row)}
                            className={`p-1.5 rounded-lg ${
                              isRowGraduasiMerah
                                ? "bg-white/20 hover:bg-white/30 text-white"
                                : "bg-blue-500/30 hover:bg-blue-500/50 text-blue-100"
                            }`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteRecord(row.id)}
                            className={`p-1.5 rounded-lg ${
                              isRowGraduasiMerah
                                ? "bg-black/25 hover:bg-black/40 text-white"
                                : "bg-orange-500/20 hover:bg-orange-500/35 text-orange-300"
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
                    {isCrudUnlocked && (
                      <td
                        className={`p-2.5 border-l border-blue-300/15 whitespace-nowrap ${rowBg} ${
                          isCompactViewport ? "" : "sticky right-0 z-20"
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(row)}
                            className="p-1.5 rounded-lg bg-blue-500/30 hover:bg-blue-500/50 text-blue-100"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteRecord(row.id)}
                            className="p-1.5 rounded-lg bg-orange-500/20 hover:bg-orange-500/35 text-orange-300"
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
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded-lg bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>
              <span className="px-2 font-semibold text-white tabular-nums">
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded-lg bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Modal Edit / Tambah */}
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
                  className="px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5"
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
                  <select
                    value={configTargetCol}
                    onChange={(e) => openFieldConfigFor(e.target.value)}
                    className="px-2.5 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                  >
                    {columns.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    value={configType}
                    onChange={(e) => setConfigType(e.target.value)}
                    className="px-2.5 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                  >
                    <option value="text">Teks</option>
                    <option value="date">Tanggal</option>
                    <option value="currency">Rupiah (Rp)</option>
                    <option value="number">Angka</option>
                    <option value="select">Dropdown</option>
                    <option value="checkbox">Ceklist (+ Jumlah)</option>
                    <option value="tel">Telepon / HP</option>
                    <option value="textarea">Catatan</option>
                  </select>
                  <label className="inline-flex items-center gap-2 text-blue-100">
                    <input
                      type="checkbox"
                      disabled={configType !== "select" && configType !== "checkbox"}
                      checked={
                        (configType === "select" || configType === "checkbox") && configStrictSelect
                      }
                      onChange={(e) => setConfigStrictSelect(e.target.checked)}
                    />
                    Kunci pilihan
                  </label>
                </div>
                {(configType === "select" || configType === "checkbox") && (
                  <input
                    value={configOptionsText}
                    onChange={(e) => setConfigOptionsText(e.target.value)}
                    placeholder="Opsi (pisahkan koma)"
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                  />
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
                    Simpan Aturan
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
                  ? [
                      "LANSIA",
                      "DISABILITAS",
                      "BALITA",
                      "IBU HAMIL",
                      "ANAK SD",
                      "ANAK SMP",
                      "ANAK SMA",
                    ]
                  : DROPDOWN_PRESETS[col] || [];
                const options = Array.from(new Set(baseOpts));
                const currentVal = formData[col] ?? "";
                const isCustomMode = Boolean(customSelectFields[col]);
                const checkedChecklist = parseChecklistValues(currentVal);

                return (
                  <div key={col} className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <label className="text-[10px] font-semibold text-orange-200">{col}</label>
                      {(fieldType === "select" || fieldType === "checkbox") && (
                        <button
                          type="button"
                          onClick={() =>
                            setCustomSelectFields((p) => ({ ...p, [col]: !p[col] }))
                          }
                          className="text-[10px] text-sky-300 hover:underline"
                        >
                          {isCustomMode ? "Pilihan" : "Manual"}
                        </button>
                      )}
                    </div>

                    {fieldType === "checkbox" && !isCustomMode ? (
                      <div className="p-2.5 rounded-xl bg-slate-950/85 border border-blue-300/25 flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                        {options.map((opt) => {
                          const count = getChecklistItemCount(checkedChecklist, opt);
                          const active = count > 0;
                          return (
                            <div
                              key={opt}
                              className={`px-2 py-1 rounded-lg text-[11px] border inline-flex items-center gap-1 ${
                                active
                                  ? "bg-emerald-500/25 border-emerald-400/60 text-emerald-100 font-semibold"
                                  : "bg-slate-900 border-white/10 text-blue-200"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setFormData({
                                    ...formData,
                                    [col]: setChecklistItemCount(
                                      checkedChecklist,
                                      opt,
                                      active ? 0 : 1
                                    ).join(", "),
                                  })
                                }
                                className="inline-flex items-center gap-1"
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
                                onClick={() =>
                                  setFormData({
                                    ...formData,
                                    [col]: setChecklistItemCount(
                                      checkedChecklist,
                                      opt,
                                      count + 1
                                    ).join(", "),
                                  })
                                }
                                className="px-1 rounded bg-emerald-400/25 font-bold"
                              >
                                +
                              </button>
                              {active && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFormData({
                                      ...formData,
                                      [col]: setChecklistItemCount(
                                        checkedChecklist,
                                        opt,
                                        count - 1
                                      ).join(", "),
                                    })
                                  }
                                  className="px-1 rounded bg-rose-500/25 font-bold"
                                >
                                  -
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : fieldType === "select" && !isCustomMode ? (
                      <select
                        value={currentVal}
                        onChange={(e) => setFormData({ ...formData, [col]: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950/85 border border-blue-300/25 text-xs text-white"
                      >
                        <option value="">-- Pilih {col} --</option>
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
                        className="w-full px-3 py-2 rounded-xl bg-slate-950/70 border border-blue-300/25 text-xs text-white"
                      />
                    ) : (
                      <input
                        type={
                          fieldType === "date" || fieldType === "number" || fieldType === "tel"
                            ? fieldType
                            : "text"
                        }
                        value={currentVal}
                        onChange={(e) => setFormData({ ...formData, [col]: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950/70 border border-blue-300/25 text-xs text-white"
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

      {/* Modal Edit Massal */}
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
              <select
                value={bulkScope}
                onChange={(e) => setBulkScope(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
              >
                <option value="SELECTED">Terceklis ({selectedIds.length})</option>
                <option value="FILTERED">Hasil Filter ({filtered.length})</option>
                <option value="ALL">Semua ({normalizedKpmList.length})</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={bulkField}
                  onChange={(e) => setBulkField(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                >
                  {columns.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  value={bulkMode}
                  onChange={(e) => setBulkMode(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                >
                  <option value="SET">Timpa / Isi</option>
                  <option value="PREFIX">Awalan</option>
                  <option value="SUFFIX">Akhiran</option>
                  <option value="REPLACE">Cari & Ganti</option>
                  <option value="CLEAR">Kosongkan</option>
                </select>
              </div>
              {bulkMode === "REPLACE" && (
                <input
                  value={bulkReplaceFrom}
                  onChange={(e) => setBulkReplaceFrom(e.target.value)}
                  placeholder="Teks dicari..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                />
              )}
              {bulkMode !== "CLEAR" && (
                <input
                  value={bulkValue}
                  onChange={(e) => setBulkValue(e.target.value)}
                  placeholder="Nilai baru..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                />
              )}
              <div className="flex justify-end gap-2">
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
                  Terapkan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Format Massal */}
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
                <select
                  value={formatScope}
                  onChange={(e) => setFormatScope(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                >
                  <option value="ALL">Semua ({normalizedKpmList.length})</option>
                  <option value="FILTERED">Hasil Filter ({filtered.length})</option>
                  <option value="SELECTED">Terceklis ({selectedIds.length})</option>
                </select>
                <select
                  value={textCaseMode}
                  onChange={(e) => setTextCaseMode(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                >
                  <option value="UPPER">HURUF BESAR</option>
                  <option value="TITLE">Title Case</option>
                  <option value="LOWER">huruf kecil</option>
                  <option value="KEEP">Biarkan</option>
                </select>
              </div>
              <div className="flex flex-wrap gap-4">
                <label className="inline-flex items-center gap-2 text-blue-100">
                  <input
                    type="checkbox"
                    checked={trimSpaces}
                    onChange={(e) => setTrimSpaces(e.target.checked)}
                  />{" "}
                  Rapikan spasi
                </label>
                <label className="inline-flex items-center gap-2 text-blue-100">
                  <input
                    type="checkbox"
                    checked={cleanDigitsId}
                    onChange={(e) => setCleanDigitsId(e.target.checked)}
                  />{" "}
                  NIK/KK/Rek angka saja
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  value={presetKab}
                  onChange={(e) => setPresetKab(e.target.value)}
                  placeholder="Samakan Kabupaten"
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                />
                <input
                  value={presetKec}
                  onChange={(e) => setPresetKec(e.target.value)}
                  placeholder="Samakan Kecamatan"
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                />
                <input
                  value={presetDesa}
                  onChange={(e) => setPresetDesa(e.target.value)}
                  placeholder="Samakan Desa/Kelurahan"
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                />
                <input
                  value={presetStatus}
                  onChange={(e) => setPresetStatus(e.target.value)}
                  placeholder="Samakan Status"
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-white"
                />
              </div>
              <div className="flex justify-end gap-2">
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
                  Jalankan Format
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
