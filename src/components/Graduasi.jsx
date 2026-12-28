import React, { useEffect, useMemo, useState } from "react";
import { ref, onValue, update } from "firebase/database";
import { db } from "../config/firebase";
import {
  GraduationCap,
  Search,
  Download,
  Printer,
  Award,
  Sparkles,
  Leaf,
  Layers,
  Check,
  Loader2,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  GripVertical,
  SlidersHorizontal,
  RotateCcw,
  AlertTriangle,
} from "lucide-react";
import { exportRowsToExcel, exportRowsToCSV } from "../services/excelService";
import {
  calculateKetGraduasi,
  calculateMasaKepesertaan,
  getKpmCellValue,
  getKpmDesaValue,
  isGraduasiTextEligible,
} from "../utils/kpmAutoFormula";

const NOTES_CACHE_KEY = "ebukbes_graduasi_notes_v1";
const SIKSNG_CACHE_KEY = "ebukbes_graduasi_siksng_v1";
const COL_ORDER_CACHE_KEY = "ebukbes_graduasi_col_order_v1";
const COL_VIS_CACHE_KEY = "ebukbes_graduasi_col_vis_v1";
const EXTRA_COLS_CACHE_KEY = "ebukbes_cols";

const DEFAULT_COLUMNS = [
  { id: "no", label: "NO", sortKey: null, minW: "56px" },
  { id: "noKK", label: "NO KK", sortKey: "noKK" },
  { id: "nik", label: "NIK", sortKey: "nik" },
  { id: "nama", label: "NAMA KEPALA KELUARGA", sortKey: "nama" },
  { id: "istri", label: "ISTRI", sortKey: "istri" },
  { id: "pengurus", label: "PENGURUS", sortKey: "pengurus" },
  { id: "desa", label: "DESA/KELURAHAN", sortKey: "desa" },
  { id: "graduasi", label: "GRADUASI", sortKey: "graduasi" },
  { id: "kategori", label: "KATEGORI", sortKey: "kategori" },
  { id: "ketGraduasi", label: "KET GRADUASI", sortKey: "ketGraduasi" },
  { id: "siksng", label: "SIKSNG", sortKey: "siksng" },
  { id: "ketSiksng", label: "KET SIKSNG", sortKey: "ketSiksng" },
  { id: "status", label: "STATUS", sortKey: "status" },
  { id: "catatan", label: "CATATAN (MANUAL)", sortKey: "catatan", minW: "260px" },
];

function normalizeKey(str = "") {
  return String(str).toLowerCase().replace(/[^a-z0-9]/g, "");
}

function getField(row, keys = []) {
  if (!row || typeof row !== "object") return "";
  for (const key of keys) {
    const val = row[key];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      return String(val).trim();
    }
  }
  const lowerMap = {};
  Object.entries(row).forEach(([k, v]) => {
    const nk = normalizeKey(k);
    if (nk && (lowerMap[nk] === undefined || lowerMap[nk] === "")) {
      lowerMap[nk] = v;
    }
  });
  for (const key of keys) {
    const ck = normalizeKey(key);
    const val = lowerMap[ck];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      return String(val).trim();
    }
  }
  return "";
}

function readRowValueLoose(row, targetHeader) {
  if (!row || typeof row !== "object") return "";
  const targetNorm = normalizeKey(targetHeader);
  if (!targetNorm) return "";

  for (const [k, v] of Object.entries(row)) {
    if (k.startsWith("_")) continue;
    if (
      normalizeKey(k) === targetNorm &&
      v !== undefined &&
      v !== null &&
      String(v).trim() !== ""
    ) {
      return String(v).trim();
    }
  }

  const containers = [
    row.extraData,
    row.customFields,
    row.fields,
    row.kolomTambahan,
    row.data,
  ];
  for (const box of containers) {
    if (!box || typeof box !== "object") continue;
    for (const [k, v] of Object.entries(box)) {
      if (
        normalizeKey(k) === targetNorm &&
        v !== undefined &&
        v !== null &&
        String(v).trim() !== ""
      ) {
        return String(v).trim();
      }
    }
  }
  return "";
}

function resolveDesaGraduasi(row) {
  const fromUtil = getKpmDesaValue(row);
  if (fromUtil) return String(fromUtil).trim().toUpperCase();

  const direct = getField(row, [
    "DESA/KELURAHAN",
    "KELURAHAN/DESA",
    "DESA",
    "KELURAHAN",
    "NAMA DESA",
    "NAMA KELURAHAN",
    "KAMPUNG",
    "desa",
    "kelurahan",
    "namaDesa",
  ]);
  if (direct) return direct.toUpperCase();

  for (const [k, v] of Object.entries(row || {})) {
    if (v === undefined || v === null || String(v).trim() === "") continue;
    const nk = normalizeKey(k);
    if (nk.includes("desa") || nk.includes("kelurahan") || nk.includes("kampung")) {
      return String(v).trim().toUpperCase();
    }
  }
  return "-";
}

function isValidKetGraduasiString(val) {
  const s = String(val ?? "").trim();
  if (!s || s === "-") return false;
  if (/^(19|20)\d{2}$/.test(s)) return false;
  const u = s.toUpperCase();
  return (
    u.includes("GRADUASI") ||
    u.includes("MAMPU") ||
    u.includes("TAHUN") ||
    u.includes("LANSIA") ||
    u.includes("DISABIL") ||
    u.includes("PPSE") ||
    u.includes("MANDIRI") ||
    u.includes("ALAMI") ||
    u.includes("SYARAT")
  );
}

function resolveKetGraduasi(row) {
  if (row && typeof row._ketGraduasi === "string" && row._ketGraduasi.trim()) {
    return row._ketGraduasi.trim();
  }
  const { years } = calculateMasaKepesertaan(row, getKpmCellValue);
  const computed = calculateKetGraduasi(row, getKpmCellValue, years);

  const direct = getField(row, [
    "KET GRADUASI",
    "KET. GRADUASI",
    "KETERANGAN GRADUASI",
    "CATATAN GRADUASI",
    "ketGraduasi",
  ]);
  if (isValidKetGraduasiString(direct)) {
    return String(direct).trim();
  }

  const fromKpm = getKpmCellValue(row, "KET GRADUASI");
  if (isValidKetGraduasiString(fromKpm)) {
    return String(fromKpm).trim();
  }

  return computed ? String(computed).trim() : "-";
}

function normalizeSiksngStatus(raw) {
  const u = String(raw || "").trim().toUpperCase();
  if (u === "SUDAH" || u === "YA" || u === "TRUE" || u === "1" || u === "CEKLIS") {
    return "SUDAH";
  }
  return "BELUM";
}

function normalizeKetSiksng(raw) {
  const u = String(raw || "").trim().toUpperCase();
  if (u === "HILANG" || u === "TIDAK ADA" || u === "KOSONG") {
    return "HILANG";
  }
  if (u === "ADA") {
    return "ADA";
  }
  return "";
}

function computeAutoStatusKpm(siksng, ketSiksng, existingStatus = "") {
  const s = normalizeSiksngStatus(siksng);
  const k = normalizeKetSiksng(ketSiksng);
  if (s === "SUDAH" && k === "ADA") {
    return "NON AKTIF";
  }
  const cur = String(existingStatus || "").trim().toUpperCase();
  if (cur === "NON AKTIF" && !(s === "SUDAH" && k === "ADA")) {
    return "AKTIF";
  }
  return existingStatus || "AKTIF";
}

function isGraduasiRelatedHeader(header = "") {
  const nk = normalizeKey(header);
  if (!nk) return false;
  return nk.includes("graduasi") || nk.includes("graduas") || nk.includes("ppse");
}

function isBaseGraduasiHeader(header = "") {
  const nk = normalizeKey(header);
  return (
    nk === "graduasi" ||
    nk === "statusgraduasi" ||
    nk === "graduasistatus" ||
    nk === "kategorigraduasi" ||
    nk === "ketgraduasi" ||
    nk === "keterangangraduasi"
  );
}

export function collectKpmGraduasiEkonomiHeaders(rows = [], extraColumns = []) {
  const ordered = [];
  const seen = new Set();

  const pushHeader = (rawKey) => {
    const key = String(rawKey || "").trim();
    if (!key || key === "id" || key.startsWith("_")) return;
    if (!isGraduasiRelatedHeader(key)) return;
    const norm = normalizeKey(key);
    if (!norm || seen.has(norm)) return;
    seen.add(norm);
    ordered.push(key);
  };

  if (Array.isArray(extraColumns)) {
    extraColumns.forEach((col) => {
      if (typeof col === "string") pushHeader(col);
      else if (col && typeof col === "object") {
        pushHeader(col.name || col.label || col.key || col.header);
      }
    });
  }

  rows.forEach((row) => {
    if (!row || typeof row !== "object") return;
    Object.keys(row).forEach(pushHeader);
    const containers = [
      row.extraData,
      row.customFields,
      row.fields,
      row.kolomTambahan,
      row.data,
    ];
    containers.forEach((box) => {
      if (box && typeof box === "object") {
        Object.keys(box).forEach(pushHeader);
      }
    });
  });

  if (ordered.length === 0) ordered.push("GRADUASI");
  return ordered;
}

function getRowStorageKey(row, index = 0) {
  const rawId =
    getField(row, ["id", "kpmId", "NIK", "nik", "NO KK", "noKK"]) || `idx_${index}`;
  return String(rawId).replace(/[.#$[\]/]/g, "_");
}

function getKpmFirebaseKey(row, fallbackKey = "") {
  const rawId = row?.id || row?.kpmId || fallbackKey;
  return String(rawId || "").replace(/[.#$[\]/]/g, "_");
}

function readCachedNotes() {
  try {
    const raw = JSON.parse(localStorage.getItem(NOTES_CACHE_KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function readCachedSiksng() {
  try {
    const raw = JSON.parse(localStorage.getItem(SIKSNG_CACHE_KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function readCachedOrder() {
  try {
    const raw = JSON.parse(localStorage.getItem(COL_ORDER_CACHE_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function readCachedVisibility() {
  try {
    const raw = JSON.parse(localStorage.getItem(COL_VIS_CACHE_KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function readCachedExtraCols() {
  try {
    const raw = JSON.parse(localStorage.getItem(EXTRA_COLS_CACHE_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function classifyGraduasiRow(row) {
  const raw = getField(row, [
    "GRADUASI",
    "graduasi",
    "STATUS GRADUASI",
    "graduasiStatus",
  ])
    .toUpperCase()
    .trim();

  if (
    !raw ||
    raw === "-" ||
    raw === "BELUM" ||
    raw === "BELUM GRADUASI" ||
    raw === "TIDAK" ||
    raw === "NON GRADUASI" ||
    raw === "KOSONG" ||
    raw === "NULL"
  ) {
    return null;
  }

  if (raw.includes("PPSE")) return "PPSE";
  if (raw.includes("MANDIRI") || raw.includes("SEJAHTERA")) return "MANDIRI";
  if (raw.includes("ALAMI")) return "ALAMI";
  return "LAINNYA";
}

export function summarizeGraduasiRows(rows = []) {
  let ppse = 0;
  let mandiri = 0;
  let alami = 0;
  let lainnya = 0;
  let bisaGraduasi = 0;

  const list = rows
    .map((row) => {
      const ketGraduasi = resolveKetGraduasi(row);
      const isMerah = isGraduasiTextEligible(ketGraduasi);
      const classified = classifyGraduasiRow(row);

      if (!classified && !isMerah) return null;

      const kategori = classified || "BISA GRADUASI";
      if (isMerah) bisaGraduasi += 1;
      if (kategori === "PPSE") ppse += 1;
      else if (kategori === "MANDIRI") mandiri += 1;
      else if (kategori === "ALAMI") alami += 1;
      else lainnya += 1;

      return {
        ...row,
        kategoriGraduasi: kategori,
        _isBisaGraduasiMerah: isMerah,
      };
    })
    .filter(Boolean);

  const total = list.length;
  const pct = (n) => (total > 0 ? Math.round((n / total) * 100) : 0);

  return {
    list,
    total,
    ppse,
    mandiri,
    alami,
    lainnya,
    bisaGraduasi,
    pctPpse: pct(ppse),
    pctMandiri: pct(mandiri),
    pctAlami: pct(alami),
    pctLainnya: pct(lainnya),
    pctBisaGraduasi: pct(bisaGraduasi),
  };
}

function compareText(aVal, bVal, dir = "asc") {
  const a = String(aVal ?? "").trim();
  const b = String(bVal ?? "").trim();
  const aEmpty = !a || a === "-";
  const bEmpty = !b || b === "-";
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1;
  if (bEmpty) return -1;
  const cmp = a.localeCompare(b, "id", { sensitivity: "base", numeric: true });
  return dir === "asc" ? cmp : -cmp;
}

export default function Graduasi({
  kpmList = [],
  extraColumns = [],
  anggotaList = [],
  graduasiList = [],
  onNotify,
}) {
  const [search, setSearch] = useState("");
  const [kategoriFilter, setKategoriFilter] = useState("SEMUA");
  const [wilayahFilter, setWilayahFilter] = useState("SEMUA");
  const [extraColFilter, setExtraColFilter] = useState("SEMUA");
  const [sortBy, setSortBy] = useState("desa");
  const [sortDir, setSortDir] = useState("asc");

  const [showColumnManager, setShowColumnManager] = useState(false);
  const [columnOrder, setColumnOrder] = useState(() => readCachedOrder());
  const [columnVisibility, setColumnVisibility] = useState(() =>
    readCachedVisibility()
  );
  const [draggedColId, setDraggedColId] = useState(null);
  const [dragOverColId, setDragOverColId] = useState(null);

  const [schemaCols, setSchemaCols] = useState(() => readCachedExtraCols());
  const [notesMap, setNotesMap] = useState(() => readCachedNotes());
  const [siksngMap, setSiksngMap] = useState(() => readCachedSiksng());
  const [draftNotes, setDraftNotes] = useState({});
  const [savingKey, setSavingKey] = useState(null);
  const [savedKey, setSavedKey] = useState(null);
  const [syncingKey, setSyncingKey] = useState(null);

  useEffect(() => {
    const schemaRef = ref(db, "schema/kpmColumns");
    const unsubSchema = onValue(schemaRef, (snap) => {
      const val = snap.val();
      const arr = Array.isArray(val)
        ? val
        : val && typeof val === "object"
        ? Object.values(val)
        : [];
      if (arr.length > 0) {
        setSchemaCols(arr);
        try {
          localStorage.setItem(EXTRA_COLS_CACHE_KEY, JSON.stringify(arr));
        } catch {
          // abaikan error storage
        }
      }
    });
    return () => unsubSchema();
  }, []);

  useEffect(() => {
    const notesRef = ref(db, "graduasi");
    const unsub = onValue(notesRef, (snap) => {
      const val = snap.val();
      if (!val || typeof val !== "object") return;
      const nextNotes = {};
      const nextSiksng = {};
      Object.entries(val).forEach(([key, item]) => {
        if (item && typeof item === "object") {
          if (item.keterangan !== undefined) {
            nextNotes[key] = String(item.keterangan ?? "");
          }
          if (
            item.siksng !== undefined ||
            item.ketSiksng !== undefined ||
            item.status !== undefined
          ) {
            nextSiksng[key] = {
              siksng: normalizeSiksngStatus(item.siksng),
              ketSiksng: normalizeKetSiksng(item.ketSiksng),
              status: item.status ? String(item.status).toUpperCase() : "",
            };
          }
        } else if (typeof item === "string") {
          nextNotes[key] = item;
        }
      });

      setNotesMap((prev) => {
        const merged = { ...prev, ...nextNotes };
        try {
          localStorage.setItem(NOTES_CACHE_KEY, JSON.stringify(merged));
        } catch {
          // abaikan error storage
        }
        return merged;
      });

      if (Object.keys(nextSiksng).length > 0) {
        setSiksngMap((prev) => {
          const merged = { ...prev, ...nextSiksng };
          try {
            localStorage.setItem(SIKSNG_CACHE_KEY, JSON.stringify(merged));
          } catch {
            // abaikan error storage
          }
          return merged;
        });
      }
    });
    return () => unsub();
  }, []);

  const enrichedSourceRows = useMemo(() => {
    const baseRows = Array.isArray(kpmList) ? kpmList : [];
    return baseRows.map((row, idx) => {
      const rowKey = getRowStorageKey(row, idx);
      const kpmKey = getKpmFirebaseKey(row, rowKey);
      const kk = getField(row, ["NO KK", "noKK"]);
      const nik = getField(row, ["NIK", "nik"]);
      const kepalaKeluarga =
        getField(row, [
          "NAMA KEPALA KELUARGA",
          "kepalaKeluarga",
          "NAMA",
          "nama",
        ]) || "-";

      const istriFromRow = getField(row, ["ISTRI", "NAMA ISTRI", "istri"]);
      const istriFromArt = anggotaList.find((a) => {
        const rel = getField(a, [
          "HUBUNGAN",
          "SHDK",
          "STATUS HUBUNGAN",
          "hubungan",
        ]).toUpperCase();
        const sameParent =
          (a.kpmId && row.id && String(a.kpmId) === String(row.id)) ||
          (kk && getField(a, ["NO KK", "noKK"]) === kk);
        return sameParent && (rel.includes("ISTRI") || rel.includes("PASANGAN"));
      });
      const istri =
        istriFromRow || getField(istriFromArt, ["NAMA", "nama"]) || "-";

      const pengurus =
        getField(row, [
          "NAMA PENGURUS",
          "PENGURUS",
          "pengurus",
          "namaPengurus",
          "NAMA KETUA",
          "KETUA KELOMPOK",
        ]) || "-";

      const desa = resolveDesaGraduasi(row);

      const gradMatch = (Array.isArray(graduasiList) ? graduasiList : []).find(
        (g) => {
          const gKey = getRowStorageKey(g, -1);
          return (
            gKey === rowKey ||
            (row.id && g.kpmId && String(g.kpmId) === String(row.id)) ||
            (nik && getField(g, ["NIK", "nik"]) === nik)
          );
        }
      );

      const graduasiVal = getField(row, [
        "GRADUASI",
        "graduasi",
        "STATUS GRADUASI",
        "graduasiStatus",
      ]);

      const ketGraduasi = resolveKetGraduasi(row);

      const cachedSiksng = siksngMap[rowKey] || siksngMap[kpmKey] || {};
      const rowSiksngRaw = getField(row, ["SIKSNG", "siksng"]);
      const rowKetSiksngRaw = getField(row, [
        "KET SIKSNG",
        "KET. SIKSNG",
        "ketSiksng",
      ]);
      const rowStatusRaw = getField(row, ["STATUS", "status", "STATUS KPM"]);

      const siksng = normalizeSiksngStatus(
        cachedSiksng.siksng ||
          rowSiksngRaw ||
          (gradMatch ? getField(gradMatch, ["SIKSNG", "siksng"]) : "")
      );
      const ketSiksng = normalizeKetSiksng(
        cachedSiksng.ketSiksng ||
          rowKetSiksngRaw ||
          (gradMatch ? getField(gradMatch, ["KET SIKSNG", "ketSiksng"]) : "")
      );
      const status = computeAutoStatusKpm(
        siksng,
        ketSiksng,
        cachedSiksng.status || rowStatusRaw
      );

      return {
        ...row,
        _gradMatchKeterangan: gradMatch
          ? getField(gradMatch, ["KETERANGAN", "keterangan"])
          : "",
        _rowKey: rowKey,
        _kpmKey: kpmKey,
        _noKK: kk || "-",
        _nik: nik || "-",
        _kepalaKeluarga: kepalaKeluarga,
        _istri: istri,
        _pengurus: pengurus,
        _desa: desa,
        _graduasi: graduasiVal,
        _ketGraduasi: ketGraduasi,
        _siksng: siksng,
        _ketSiksng: ketSiksng,
        _status: status,
      };
    });
  }, [kpmList, graduasiList, anggotaList, siksngMap]);

  const mergedExtraColumns = useMemo(() => {
    const a = Array.isArray(extraColumns) ? extraColumns : [];
    const b = Array.isArray(schemaCols) ? schemaCols : [];
    return [...a, ...b];
  }, [extraColumns, schemaCols]);

  const dynamicKpmHeaders = useMemo(
    () =>
      collectKpmGraduasiEkonomiHeaders(enrichedSourceRows, mergedExtraColumns),
    [enrichedSourceRows, mergedExtraColumns]
  );

  const extraGraduasiColumns = useMemo(() => {
    return dynamicKpmHeaders
      .filter((h) => !isBaseGraduasiHeader(h))
      .map((headerName) => ({
        id: `dyn_${normalizeKey(headerName)}`,
        label: headerName.toUpperCase(),
        fieldKey: headerName,
        sortKey: `dyn_${normalizeKey(headerName)}`,
        isDynamic: true,
      }));
  }, [dynamicKpmHeaders]);

  const allColumns = useMemo(() => {
    const base = [...DEFAULT_COLUMNS, ...extraGraduasiColumns];
    const byId = new Map(base.map((c) => [c.id, c]));
    const ordered = [];

    columnOrder.forEach((id) => {
      if (byId.has(id)) {
        ordered.push(byId.get(id));
        byId.delete(id);
      }
    });
    byId.forEach((col) => ordered.push(col));
    return ordered;
  }, [extraGraduasiColumns, columnOrder]);

  const visibleColumns = useMemo(() => {
    return allColumns.filter((col) => columnVisibility[col.id] !== false);
  }, [allColumns, columnVisibility]);

  const summary = useMemo(
    () => summarizeGraduasiRows(enrichedSourceRows),
    [enrichedSourceRows]
  );

  const wilayahOptions = useMemo(() => {
    const setW = new Set(
      summary.list.map((r) =>
        (r._desa && r._desa !== "-" ? r._desa : "LAINNYA").toUpperCase()
      )
    );
    return [
      "SEMUA",
      ...Array.from(setW).sort((a, b) => a.localeCompare(b, "id")),
    ];
  }, [summary.list]);

  const extraColFilterOptions = useMemo(() => {
    const vals = new Set();
    summary.list.forEach((r) => {
      extraGraduasiColumns.forEach((col) => {
        const v = readRowValueLoose(r, col.fieldKey);
        if (v && v !== "-") vals.add(v.toUpperCase());
      });
    });
    return [
      "SEMUA",
      ...Array.from(vals).sort((a, b) => a.localeCompare(b, "id")),
    ];
  }, [summary.list, extraGraduasiColumns]);

  const getKeteranganValue = (row) => {
    const key = row._rowKey;
    if (Object.prototype.hasOwnProperty.call(draftNotes, key)) {
      return draftNotes[key];
    }
    if (Object.prototype.hasOwnProperty.call(notesMap, key)) {
      return notesMap[key];
    }
    return (
      row._gradMatchKeterangan || getField(row, ["KETERANGAN", "keterangan"])
    );
  };

  const handleSort = (columnKey) => {
    if (!columnKey) return;
    if (sortBy === columnKey) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(columnKey);
      setSortDir("asc");
    }
  };

  const renderSortIcon = (columnKey) => {
    if (!columnKey) return null;
    if (sortBy !== columnKey) {
      return <ArrowUpDown className="w-3 h-3 opacity-45 shrink-0" />;
    }
    return sortDir === "asc" ? (
      <ArrowUp className="w-3 h-3 text-amber-300 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-amber-300 shrink-0" />
    );
  };

  const handleColumnDrop = (targetId) => {
    if (!draggedColId || draggedColId === targetId) {
      setDraggedColId(null);
      setDragOverColId(null);
      return;
    }
    const ids = allColumns.map((c) => c.id);
    const fromIdx = ids.indexOf(draggedColId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;

    ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, draggedColId);

    setColumnOrder(ids);
    try {
      localStorage.setItem(COL_ORDER_CACHE_KEY, JSON.stringify(ids));
    } catch {
      // abaikan error storage
    }
    setDraggedColId(null);
    setDragOverColId(null);
  };

  const toggleColumnVisibility = (colId) => {
    setColumnVisibility((prev) => {
      const next = { ...prev, [colId]: prev[colId] === false ? true : false };
      try {
        localStorage.setItem(COL_VIS_CACHE_KEY, JSON.stringify(next));
      } catch {
        // abaikan error storage
      }
      return next;
    });
  };

  const resetColumnsLayout = () => {
    setColumnOrder([]);
    setColumnVisibility({});
    try {
      localStorage.removeItem(COL_ORDER_CACHE_KEY);
      localStorage.removeItem(COL_VIS_CACHE_KEY);
    } catch {
      // abaikan error storage
    }
    onNotify?.(
      "Layout Direset",
      "Urutan & visibilitas header graduasi dikembalikan ke default."
    );
  };

  const syncSiksngAndStatusToKpm = async (row, nextSiksng, nextKetSiksng) => {
    const key = row._rowKey;
    const kpmKey = row._kpmKey || key;
    const normSiksng = normalizeSiksngStatus(nextSiksng);
    const normKet = normalizeKetSiksng(nextKetSiksng);
    const nextStatus = computeAutoStatusKpm(normSiksng, normKet, row._status);
    const isNonAktif = normSiksng === "SUDAH" && normKet === "ADA";

    const nextCache = {
      ...siksngMap,
      [key]: { siksng: normSiksng, ketSiksng: normKet, status: nextStatus },
    };
    setSiksngMap(nextCache);
    try {
      localStorage.setItem(SIKSNG_CACHE_KEY, JSON.stringify(nextCache));
    } catch {
      // abaikan error storage
    }

    setSyncingKey(key);
    const nowIso = new Date().toISOString();

    try {
      await update(ref(db, `graduasi/${key}`), {
        kpmId: kpmKey,
        nik: row._nik,
        noKK: row._noKK,
        namaKepalaKeluarga: row._kepalaKeluarga,
        desa: row._desa,
        graduasi: row._graduasi,
        ketGraduasi: row._ketGraduasi,
        kategoriGraduasi: row.kategoriGraduasi,
        siksng: normSiksng,
        ketSiksng: normKet,
        status: nextStatus,
        updatedAt: nowIso,
      });

      if (kpmKey) {
        const kpmPayload = {
          SIKSNG: normSiksng,
          "KET SIKSNG": normKet,
          updatedAt: nowIso,
        };
        if (isNonAktif) {
          kpmPayload.STATUS = "NON AKTIF";
          kpmPayload.status = "NON AKTIF";
        }
        await update(ref(db, `kpm/${kpmKey}`), kpmPayload);
      }

      if (isNonAktif) {
        onNotify?.(
          "Status Otomatis NON AKTIF",
          `${row._kepalaKeluarga}: SIKSNG SUDAH & KET SIKSNG ADA → STATUS NON AKTIF terupdate di Data KPM.`
        );
      } else {
        onNotify?.(
          "SIKSNG Tersimpan",
          `${row._kepalaKeluarga}: SIKSNG ${normSiksng}${normKet ? ` (${normKet})` : ""}.`
        );
      }
    } catch {
      onNotify?.(
        "Cache Lokal",
        "Perubahan SIKSNG disimpan lokal; akan sinkron saat koneksi pulih."
      );
    } finally {
      setSyncingKey(null);
    }
  };

  const handleSaveKeterangan = async (row) => {
    const key = row._rowKey;
    const kpmKey = row._kpmKey || key;
    const value = String(getKeteranganValue(row) ?? "").trim();

    setSavingKey(key);
    const nextNotes = { ...notesMap, [key]: value };
    setNotesMap(nextNotes);
    try {
      localStorage.setItem(NOTES_CACHE_KEY, JSON.stringify(nextNotes));
    } catch {
      // abaikan error storage
    }

    try {
      await update(ref(db, `graduasi/${key}`), {
        kpmId: kpmKey,
        nik: row._nik,
        noKK: row._noKK,
        namaKepalaKeluarga: row._kepalaKeluarga,
        desa: row._desa,
        graduasi: row._graduasi,
        ketGraduasi: row._ketGraduasi,
        kategoriGraduasi: row.kategoriGraduasi,
        siksng: row._siksng,
        ketSiksng: row._ketSiksng,
        status: row._status,
        keterangan: value,
        updatedAt: new Date().toISOString(),
      });
      setDraftNotes((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      setSavedKey(key);
      window.setTimeout(() => {
        setSavedKey((cur) => (cur === key ? null : cur));
      }, 1800);
      onNotify?.(
        "Catatan Tersimpan",
        `Catatan ${row._kepalaKeluarga} diperbarui.`
      );
    } catch {
      onNotify?.(
        "Cache Lokal",
        "Catatan disimpan lokal; akan sinkron saat koneksi pulih."
      );
    } finally {
      setSavingKey(null);
    }
  };

  const toggleCardFilter = (nextKat) => {
    setKategoriFilter((prev) => (prev === nextKat ? "SEMUA" : nextKat));
  };

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = summary.list.filter((r) => {
      const okKat =
        kategoriFilter === "SEMUA"
          ? true
          : kategoriFilter === "MERAH"
          ? Boolean(r._isBisaGraduasiMerah)
          : r.kategoriGraduasi === kategoriFilter;
      const wil = (r._desa && r._desa !== "-" ? r._desa : "LAINNYA").toUpperCase();
      const okWil = wilayahFilter === "SEMUA" || wil === wilayahFilter;

      const okExtra =
        extraColFilter === "SEMUA" ||
        extraGraduasiColumns.some(
          (col) =>
            readRowValueLoose(r, col.fieldKey).toUpperCase() === extraColFilter
        );

      const ket = getKeteranganValue(r);
      const dynText = extraGraduasiColumns
        .map((col) => readRowValueLoose(r, col.fieldKey))
        .join(" ");
      const hay = [
        r._noKK,
        r._nik,
        r._kepalaKeluarga,
        r._istri,
        r._pengurus,
        r._desa,
        r._graduasi,
        r._ketGraduasi,
        r._siksng,
        r._ketSiksng,
        r._status,
        r.kategoriGraduasi,
        ket,
        dynText,
      ]
        .join(" ")
        .toLowerCase();
      return okKat && okWil && okExtra && (!q || hay.includes(q));
    });

    const getSortValue = (row, key) => {
      if (key && key.startsWith("dyn_")) {
        const matchCol = extraGraduasiColumns.find((c) => c.sortKey === key);
        return matchCol ? readRowValueLoose(row, matchCol.fieldKey) : "";
      }
      switch (key) {
        case "noKK":
          return row._noKK;
        case "nik":
          return row._nik;
        case "nama":
          return row._kepalaKeluarga;
        case "istri":
          return row._istri;
        case "pengurus":
          return row._pengurus;
        case "desa":
          return row._desa;
        case "graduasi":
          return row._graduasi;
        case "kategori":
          return row.kategoriGraduasi;
        case "ketGraduasi":
          return row._ketGraduasi;
        case "siksng":
          return row._siksng;
        case "ketSiksng":
          return row._ketSiksng;
        case "status":
          return row._status;
        case "catatan":
          return getKeteranganValue(row);
        default:
          return row._desa;
      }
    };

    return [...filtered].sort((a, b) => {
      const primary = compareText(
        getSortValue(a, sortBy),
        getSortValue(b, sortBy),
        sortDir
      );
      if (primary !== 0) return primary;

      if (sortBy !== "nama") {
        const byNama = compareText(a._kepalaKeluarga, b._kepalaKeluarga, "asc");
        if (byNama !== 0) return byNama;
      }

      if (sortBy !== "desa") {
        const byDesa = compareText(a._desa, b._desa, "asc");
        if (byDesa !== 0) return byDesa;
      }

      return compareText(a._istri, b._istri, "asc");
    });
  }, [
    summary.list,
    kategoriFilter,
    wilayahFilter,
    extraColFilter,
    extraGraduasiColumns,
    search,
    draftNotes,
    notesMap,
    sortBy,
    sortDir,
  ]);

  const exportColumns = useMemo(() => {
    const dynLabels = extraGraduasiColumns.map((c) => c.label);
    return [
      "NO KK",
      "NIK",
      "NAMA KEPALA KELUARGA",
      "ISTRI",
      "PENGURUS",
      "DESA/KELURAHAN",
      "GRADUASI",
      "KATEGORI GRADUASI",
      "KET GRADUASI",
      ...dynLabels,
      "SIKSNG",
      "KET SIKSNG",
      "STATUS",
      "CATATAN MANUAL",
    ];
  }, [extraGraduasiColumns]);

  const mappedExportRows = useMemo(
    () =>
      filteredRows.map((r) => {
        const base = {
          "NO KK": r._noKK,
          NIK: r._nik,
          "NAMA KEPALA KELUARGA": r._kepalaKeluarga,
          ISTRI: r._istri,
          PENGURUS: r._pengurus,
          "DESA/KELURAHAN": r._desa,
          GRADUASI: r._graduasi || "-",
          "KATEGORI GRADUASI": r.kategoriGraduasi,
          "KET GRADUASI": r._ketGraduasi || "-",
        };
        extraGraduasiColumns.forEach((col) => {
          base[col.label] = readRowValueLoose(r, col.fieldKey) || "-";
        });
        base.SIKSNG = r._siksng;
        base["KET SIKSNG"] = r._ketSiksng || "-";
        base.STATUS = r._status || "AKTIF";
        base["CATATAN MANUAL"] = getKeteranganValue(r);
        return base;
      }),
    [filteredRows, extraGraduasiColumns, draftNotes, notesMap]
  );

  const handlePrintPdf = () => {
    const win = window.open("", "_blank", "width=1200,height=760");
    if (!win) return;
    const headersHtml = ["NO", ...exportColumns]
      .map((h) => `<th>${h}</th>`)
      .join("");
    const rowsHtml = filteredRows
      .map((r, i) => {
        const rowObj = mappedExportRows[i] || {};
        const cells = [i + 1, ...exportColumns.map((h) => rowObj[h] ?? "-")]
          .map((v) => `<td>${v}</td>`)
          .join("");
        return `<tr>${cells}</tr>`;
      })
      .join("");
    win.document.write(`
      <html><head><title>Laporan Graduasi KPM</title>
      <style>body{font-family:Arial,sans-serif;font-size:11px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cbd5e1;padding:5px;text-align:left;white-space:nowrap}th{background:#0f294a;color:#fff}</style>
      </head><body>
      <h3>Rekap KPM Graduasi (${filteredRows.length} Data)</h3>
      <p>Total: ${summary.total} | Bisa Graduasi (Merah): ${summary.bisaGraduasi} | PPSE: ${summary.ppse} | Mandiri: ${summary.mandiri} | Alami: ${summary.alami} | Lainnya: ${summary.lainnya}</p>
      <table><thead><tr>${headersHtml}</tr></thead><tbody>${rowsHtml}</tbody></table>
      <script>window.onload=()=>window.print();</script></body></html>
    `);
    win.document.close();
  };

  const badgeTone = (kategori) => {
    if (kategori === "PPSE")
      return "bg-purple-500/20 text-purple-200 border-purple-400/35";
    if (kategori === "MANDIRI")
      return "bg-emerald-500/20 text-emerald-200 border-emerald-400/35";
    if (kategori === "ALAMI")
      return "bg-sky-500/20 text-sky-200 border-sky-400/35";
    if (kategori === "BISA GRADUASI")
      return "bg-rose-500/25 text-rose-200 border-rose-400/40";
    return "bg-amber-400/20 text-amber-200 border-amber-400/35";
  };

  const ketGraduasiTone = (ket) => {
    if (isGraduasiTextEligible(ket)) {
      return "bg-red-600/90 text-white border-red-300/60 font-bold";
    }
    return "bg-slate-800/80 text-blue-100/90 border-white/15";
  };

  const statusTone = (status) => {
    const u = String(status || "").toUpperCase();
    if (u === "NON AKTIF" || u === "NONAKTIF") {
      return "bg-rose-600/90 text-white border-rose-300/60 font-bold";
    }
    return "bg-emerald-600/80 text-white border-emerald-300/50 font-semibold";
  };

  const cardRing = (kat) =>
    kategoriFilter === kat
      ? "ring-2 ring-amber-300 scale-[1.01]"
      : "hover:brightness-110";

  const renderCell = (col, row, idx) => {
    const key = row._rowKey;
    const ketVal = getKeteranganValue(row);
    const isSaving = savingKey === key;
    const isSaved = savedKey === key;
    const isSyncing = syncingKey === key;
    const isSiksngSudah = row._siksng === "SUDAH";

    switch (col.id) {
      case "no":
        return <td className="px-3 py-2 text-blue-200/70">{idx + 1}</td>;
      case "noKK":
        return <td className="px-3 py-2 font-mono text-[11px]">{row._noKK}</td>;
      case "nik":
        return <td className="px-3 py-2 font-mono text-[11px]">{row._nik}</td>;
      case "nama":
        return (
          <td
            className="px-3 py-2 font-semibold text-white max-w-[220px] truncate"
            title={row._kepalaKeluarga}
          >
            {row._kepalaKeluarga}
          </td>
        );
      case "istri":
        return (
          <td
            className="px-3 py-2 text-blue-100/90 max-w-[180px] truncate"
            title={row._istri}
          >
            {row._istri}
          </td>
        );
      case "pengurus":
        return (
          <td
            className="px-3 py-2 text-blue-100/90 max-w-[180px] truncate"
            title={row._pengurus}
          >
            {row._pengurus}
          </td>
        );
      case "desa":
        return (
          <td
            className="px-3 py-2 font-medium text-cyan-200 max-w-[190px] truncate"
            title={row._desa}
          >
            {row._desa}
          </td>
        );
      case "graduasi":
        return (
          <td
            className="px-3 py-2 text-blue-100/90 max-w-[180px] truncate"
            title={row._graduasi}
          >
            {row._graduasi || "-"}
          </td>
        );
      case "kategori":
        return (
          <td className="px-3 py-2">
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeTone(
                row.kategoriGraduasi
              )}`}
            >
              {row.kategoriGraduasi}
            </span>
          </td>
        );
      case "ketGraduasi":
        return (
          <td className="px-3 py-2">
            <span
              className={`px-2 py-0.5 rounded-lg text-[10px] border inline-block ${ketGraduasiTone(
                row._ketGraduasi
              )}`}
              title={row._ketGraduasi}
            >
              {row._ketGraduasi || "-"}
            </span>
          </td>
        );
      case "siksng":
        return (
          <td className="px-3 py-2">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none px-2 py-1 rounded-lg bg-[#071936] border border-cyan-400/30">
              <input
                type="checkbox"
                checked={isSiksngSudah}
                disabled={isSyncing}
                onChange={(e) => {
                  const nextSiksng = e.target.checked ? "SUDAH" : "BELUM";
                  syncSiksngAndStatusToKpm(row, nextSiksng, row._ketSiksng);
                }}
                className="accent-amber-400 w-3.5 h-3.5 cursor-pointer"
              />
              <span
                className={`text-[10px] font-bold ${
                  isSiksngSudah ? "text-emerald-300" : "text-blue-200/75"
                }`}
              >
                {row._siksng}
              </span>
            </label>
          </td>
        );
      case "ketSiksng":
        return (
          <td className="px-3 py-2">
            <select
              value={row._ketSiksng}
              disabled={isSyncing}
              onChange={(e) =>
                syncSiksngAndStatusToKpm(row, row._siksng, e.target.value)
              }
              className="px-2 py-1 rounded-lg bg-[#071936] border border-cyan-400/30 text-[11px] text-white focus:outline-none focus:border-amber-400"
            >
              <option value="">Pilih</option>
              <option value="ADA">ADA</option>
              <option value="HILANG">HILANG</option>
            </select>
          </td>
        );
      case "status":
        return (
          <td className="px-3 py-2">
            <span
              className={`px-2 py-0.5 rounded-lg text-[10px] border inline-flex items-center gap-1 ${statusTone(
                row._status
              )}`}
            >
              {isSyncing && <Loader2 className="w-3 h-3 animate-spin" />}
              {row._status || "AKTIF"}
            </span>
          </td>
        );
      case "catatan":
        return (
          <td className="px-3 py-2">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={ketVal}
                onChange={(e) =>
                  setDraftNotes((prev) => ({ ...prev, [key]: e.target.value }))
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSaveKeterangan(row);
                }}
                placeholder="Isi catatan..."
                className="w-48 px-2.5 py-1.5 rounded-lg bg-[#071936] border border-cyan-400/30 text-xs text-white focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleSaveKeterangan(row)}
                className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : isSaved ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  "Simpan"
                )}
              </button>
            </div>
          </td>
        );
      default: {
        const display = readRowValueLoose(row, col.fieldKey) || "-";
        return (
          <td
            className="px-3 py-2 text-cyan-100 max-w-[200px] truncate"
            title={display}
          >
            {display}
          </td>
        );
      }
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-amber-400" />
            Graduasi KPM
          </h2>
          <p className="text-xs text-blue-200/80">
            Mengambil data KPM yang sudah graduasi maupun yang <b>bisa digraduasi (merah)</b>, serta kolom dinamis ({dynamicKpmHeaders.join(", ")}). Drag header untuk menggeser urutan kolom.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowColumnManager((prev) => !prev)}
            className="px-3 py-2 rounded-xl bg-cyan-600/90 hover:bg-cyan-500 text-white text-xs font-semibold inline-flex items-center gap-1"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> Atur Header (
            {visibleColumns.length})
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            className="px-3 py-2 rounded-xl bg-rose-600/90 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1"
          >
            <Printer className="w-3.5 h-3.5" /> PDF
          </button>
          <button
            type="button"
            onClick={() => {
              exportRowsToExcel(mappedExportRows, exportColumns);
              onNotify?.(
                "Export XLSX",
                `${mappedExportRows.length} data graduasi diekspor.`
              );
            }}
            className="px-3 py-2 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" /> XLSX
          </button>
          <button
            type="button"
            onClick={() => {
              exportRowsToCSV(mappedExportRows, exportColumns);
              onNotify?.(
                "Export CSV",
                `${mappedExportRows.length} data graduasi diekspor.`
              );
            }}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-blue-100 text-xs font-semibold"
          >
            CSV
          </button>
        </div>
      </div>

      {/* Panel Atur Kolom & Urutan Header */}
      {showColumnManager && (
        <div className="p-4 rounded-2xl bg-[#0B2246] border border-cyan-400/30 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-cyan-200">
              Atur Kolom Graduasi (Centang untuk tampilkan/sembunyikan · Drag
              chip untuk geser urutan)
            </div>
            <button
              type="button"
              onClick={resetColumnsLayout}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-200 text-xs font-semibold inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Layout
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {allColumns.map((col) => {
              const checked = columnVisibility[col.id] !== false;
              return (
                <div
                  key={col.id}
                  draggable
                  onDragStart={() => setDraggedColId(col.id)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverColId(col.id);
                  }}
                  onDrop={() => handleColumnDrop(col.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs cursor-grab ${
                    dragOverColId === col.id
                      ? "border-amber-300 bg-amber-500/20"
                      : checked
                      ? "border-cyan-400/40 bg-slate-900/90 text-white"
                      : "border-white/10 bg-slate-950/60 text-slate-400"
                  }`}
                >
                  <GripVertical className="w-3.5 h-3.5 text-cyan-300" />
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleColumnVisibility(col.id)}
                      className="accent-amber-400"
                    />
                    <span className="font-semibold">{col.label}</span>
                  </label>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Kartu Ringkasan (Klik untuk Filter) */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={() => setKategoriFilter("SEMUA")}
          className={`text-left p-4 rounded-2xl bg-gradient-to-br from-amber-400/20 to-orange-500/10 border border-amber-400/30 transition ${
            kategoriFilter === "SEMUA"
              ? "ring-2 ring-amber-300"
              : "hover:brightness-110"
          }`}
        >
          <div className="flex items-center justify-between text-[11px] text-amber-200">
            <span>Total Graduasi</span>
            <GraduationCap className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-white mt-1 tabular-nums">
            {summary.total}
          </div>
          <div className="text-[10px] text-amber-200/75">
            Klik: Tampilkan semua
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleCardFilter("MERAH")}
          className={`text-left p-4 rounded-2xl bg-gradient-to-br from-rose-500/25 to-red-600/10 border border-rose-400/35 transition ${cardRing(
            "MERAH"
          )}`}
        >
          <div className="flex items-center justify-between text-[11px] text-rose-200">
            <span>Bisa Graduasi</span>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-rose-200 mt-1 tabular-nums">
            {summary.bisaGraduasi}
          </div>
          <div className="text-[10px] text-rose-200/75">
            {summary.pctBisaGraduasi}% · Merah
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleCardFilter("PPSE")}
          className={`text-left p-4 rounded-2xl bg-gradient-to-br from-purple-400/20 to-indigo-500/10 border border-purple-400/30 transition ${cardRing(
            "PPSE"
          )}`}
        >
          <div className="flex items-center justify-between text-[11px] text-purple-200">
            <span>PPSE</span>
            <Layers className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-purple-200 mt-1 tabular-nums">
            {summary.ppse}
          </div>
          <div className="text-[10px] text-purple-200/75">
            {summary.pctPpse}% · Klik filter
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleCardFilter("MANDIRI")}
          className={`text-left p-4 rounded-2xl bg-gradient-to-br from-emerald-400/20 to-teal-500/10 border border-emerald-400/30 transition ${cardRing(
            "MANDIRI"
          )}`}
        >
          <div className="flex items-center justify-between text-[11px] text-emerald-200">
            <span>Mandiri</span>
            <Award className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-200 mt-1 tabular-nums">
            {summary.mandiri}
          </div>
          <div className="text-[10px] text-emerald-200/75">
            {summary.pctMandiri}% · Klik filter
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleCardFilter("ALAMI")}
          className={`text-left p-4 rounded-2xl bg-gradient-to-br from-sky-400/20 to-cyan-500/10 border border-sky-400/30 transition ${cardRing(
            "ALAMI"
          )}`}
        >
          <div className="flex items-center justify-between text-[11px] text-sky-200">
            <span>Alami</span>
            <Leaf className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-sky-200 mt-1 tabular-nums">
            {summary.alami}
          </div>
          <div className="text-[10px] text-sky-200/75">
            {summary.pctAlami}% · Klik filter
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleCardFilter("LAINNYA")}
          className={`text-left p-4 rounded-2xl bg-gradient-to-br from-slate-300/15 to-slate-500/10 border border-white/15 transition ${cardRing(
            "LAINNYA"
          )}`}
        >
          <div className="flex items-center justify-between text-[11px] text-slate-200">
            <span>Lainnya / Proses</span>
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-white mt-1 tabular-nums">
            {summary.lainnya}
          </div>
          <div className="text-[10px] text-slate-300/75">
            {summary.pctLainnya}% · Klik filter
          </div>
        </button>
      </div>

      {/* Filter Pencarian, Wilayah, Kolom Graduasi & Urutan */}
      <div className="flex flex-col sm:flex-row flex-wrap gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-blue-200/70 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari NO KK, NIK, kepala keluarga, desa, graduasi, kolom graduasi, SIKSNG, atau catatan..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0B2246] border border-blue-300/25 text-xs text-white"
          />
        </div>
        <select
          value={kategoriFilter}
          onChange={(e) => setKategoriFilter(e.target.value)}
          className="px-3 py-2 rounded-xl bg-[#0B2246] border border-blue-300/25 text-xs text-white"
        >
          <option value="SEMUA">Semua Kategori</option>
          <option value="MERAH">Bisa Graduasi (Merah)</option>
          <option value="PPSE">PPSE</option>
          <option value="MANDIRI">MANDIRI</option>
          <option value="ALAMI">ALAMI</option>
          <option value="BISA GRADUASI">BISA GRADUASI</option>
          <option value="LAINNYA">LAINNYA</option>
        </select>
        <select
          value={wilayahFilter}
          onChange={(e) => setWilayahFilter(e.target.value)}
          className="px-3 py-2 rounded-xl bg-[#0B2246] border border-blue-300/25 text-xs text-white"
        >
          {wilayahOptions.map((w) => (
            <option key={w} value={w}>
              {w === "SEMUA" ? "Semua Desa/Kelurahan" : w}
            </option>
          ))}
        </select>
        {extraColFilterOptions.length > 1 && (
          <select
            value={extraColFilter}
            onChange={(e) => setExtraColFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[#0B2246] border border-cyan-400/35 text-xs text-cyan-200"
          >
            {extraColFilterOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt === "SEMUA" ? "Semua Kolom Graduasi KPM" : opt}
              </option>
            ))}
          </select>
        )}
        <div className="flex items-center gap-1.5">
          <select
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value);
              setSortDir("asc");
            }}
            className="px-3 py-2 rounded-xl bg-[#0B2246] border border-cyan-400/35 text-xs text-amber-200 font-semibold"
          >
            <option value="desa">Urut: Desa → Nama</option>
            <option value="nama">Urut: Nama Kepala Keluarga</option>
            <option value="istri">Urut: Nama Istri</option>
            <option value="pengurus">Urut: Nama Pengurus</option>
            <option value="noKK">Urut: NO KK</option>
            <option value="nik">Urut: NIK</option>
            <option value="graduasi">Urut: Graduasi</option>
            <option value="kategori">Urut: Kategori</option>
            <option value="ketGraduasi">Urut: Ket Graduasi</option>
            {extraGraduasiColumns.map((col) => (
              <option key={col.sortKey} value={col.sortKey}>
                Urut: {col.label}
              </option>
            ))}
            <option value="siksng">Urut: SIKSNG</option>
            <option value="ketSiksng">Urut: Ket SIKSNG</option>
            <option value="status">Urut: Status</option>
            <option value="catatan">Urut: Catatan Manual</option>
          </select>
          <button
            type="button"
            onClick={() =>
              setSortDir((prev) => (prev === "asc" ? "desc" : "asc"))
            }
            className="px-3 py-2 rounded-xl bg-[#0B2246] hover:bg-blue-900/60 border border-cyan-400/35 text-xs text-white font-semibold inline-flex items-center gap-1 shrink-0"
          >
            {sortDir === "asc" ? (
              <>
                <ArrowUp className="w-3.5 h-3.5 text-amber-300" /> A–Z
              </>
            ) : (
              <>
                <ArrowDown className="w-3.5 h-3.5 text-amber-300" /> Z–A
              </>
            )}
          </button>
        </div>
      </div>

      {/* Tabel Rapi dengan Header Drag-and-Drop */}
      <div className="rounded-2xl border border-cyan-400/20 overflow-x-auto bg-[#091D3D]">
        <table className="w-full text-left text-xs border-collapse whitespace-nowrap">
          <thead className="bg-[#0A244D] text-amber-200 uppercase text-[10px]">
            <tr>
              {visibleColumns.map((col) => (
                <th
                  key={col.id}
                  draggable
                  onDragStart={() => setDraggedColId(col.id)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverColId(col.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverColId === col.id) setDragOverColId(null);
                  }}
                  onDrop={() => handleColumnDrop(col.id)}
                  onClick={() => handleSort(col.sortKey)}
                  style={col.minW ? { minWidth: col.minW } : undefined}
                  className={`px-3 py-2.5 border-b border-blue-300/15 select-none transition ${
                    col.sortKey
                      ? "cursor-pointer hover:bg-blue-900/40"
                      : "cursor-grab"
                  } ${
                    dragOverColId === col.id
                      ? "bg-amber-500/25 outline outline-1 outline-amber-300"
                      : ""
                  }`}
                  title="Drag untuk geser header · Klik untuk urutkan"
                >
                  <span className="inline-flex items-center gap-1">
                    <GripVertical className="w-3 h-3 text-cyan-300/70 shrink-0" />
                    {col.label}
                    {renderSortIcon(col.sortKey)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-blue-200/10">
            {filteredRows.map((row, idx) => (
              <tr
                key={row._rowKey || idx}
                className="hover:bg-blue-500/10 align-middle"
              >
                {visibleColumns.map((col) => (
                  <React.Fragment key={col.id}>
                    {renderCell(col, row, idx)}
                  </React.Fragment>
                ))}
              </tr>
            ))}
            {filteredRows.length === 0 && (
              <tr>
                <td
                  colSpan={visibleColumns.length || 1}
                  className="px-4 py-6 text-center text-blue-200/70"
                >
                  Belum ada data KPM yang memenuhi kriteria graduasi / bisa digraduasi.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
