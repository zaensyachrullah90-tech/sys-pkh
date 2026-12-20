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
} from "lucide-react";
import { exportRowsToExcel, exportRowsToCSV } from "../services/excelService";
import {
  calculateKetGraduasi,
  calculateMasaKepesertaan,
  getKpmCellValue,
  getKpmDesaValue,
} from "../utils/kpmAutoFormula";

const NOTES_CACHE_KEY = "ebukbes_graduasi_notes_v1";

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

function resolveKetGraduasi(row) {
  const direct = getField(row, [
    "KET GRADUASI",
    "KET. GRADUASI",
    "KETERANGAN GRADUASI",
    "CATATAN GRADUASI",
    "ketGraduasi",
  ]);
  if (direct) return direct.toUpperCase();

  const fromKpm = getKpmCellValue(row, "KET GRADUASI");
  if (fromKpm !== undefined && fromKpm !== null && String(fromKpm).trim() !== "") {
    return String(fromKpm).trim().toUpperCase();
  }

  const { years } = calculateMasaKepesertaan(row, getKpmCellValue);
  const computed = calculateKetGraduasi(row, getKpmCellValue, years);
  return computed ? String(computed).trim().toUpperCase() : "-";
}

function isGraduasiHeader(header = "") {
  const nk = normalizeKey(header);
  return nk === "graduasi" || nk === "statusgraduasi" || nk === "graduasistatus";
}

export function collectKpmGraduasiEkonomiHeaders(rows = [], extraColumns = []) {
  const ordered = [];
  const seen = new Set();

  const pushHeader = (rawKey) => {
    const key = String(rawKey || "").trim();
    if (!key || key === "id" || key.startsWith("_")) return;
    if (!isGraduasiHeader(key)) return;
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
  });

  if (ordered.length === 0) ordered.push("GRADUASI");
  return ordered;
}

function getRowStorageKey(row, index = 0) {
  const rawId =
    getField(row, ["id", "kpmId", "NIK", "nik", "NO KK", "noKK"]) || `idx_${index}`;
  return String(rawId).replace(/[.#$[\]/]/g, "_");
}

function readCachedNotes() {
  try {
    const raw = JSON.parse(localStorage.getItem(NOTES_CACHE_KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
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

  const list = rows
    .map((row) => {
      const kategori = classifyGraduasiRow(row);
      if (!kategori) return null;
      if (kategori === "PPSE") ppse += 1;
      else if (kategori === "MANDIRI") mandiri += 1;
      else if (kategori === "ALAMI") alami += 1;
      else lainnya += 1;
      return { ...row, kategoriGraduasi: kategori };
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
    pctPpse: pct(ppse),
    pctMandiri: pct(mandiri),
    pctAlami: pct(alami),
    pctLainnya: pct(lainnya),
  };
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
  const [notesMap, setNotesMap] = useState(() => readCachedNotes());
  const [draftNotes, setDraftNotes] = useState({});
  const [savingKey, setSavingKey] = useState(null);
  const [savedKey, setSavedKey] = useState(null);

  useEffect(() => {
    const notesRef = ref(db, "graduasi");
    const unsub = onValue(notesRef, (snap) => {
      const val = snap.val();
      if (!val || typeof val !== "object") return;
      const next = {};
      Object.entries(val).forEach(([key, item]) => {
        if (item && typeof item === "object" && item.keterangan !== undefined) {
          next[key] = String(item.keterangan ?? "");
        } else if (typeof item === "string") {
          next[key] = item;
        }
      });
      setNotesMap((prev) => {
        const merged = { ...prev, ...next };
        try {
          localStorage.setItem(NOTES_CACHE_KEY, JSON.stringify(merged));
        } catch {
          // abaikan error storage
        }
        return merged;
      });
    });
    return () => unsub();
  }, []);

  const enrichedSourceRows = useMemo(() => {
    const baseRows = Array.isArray(kpmList) ? kpmList : [];
    return baseRows.map((row, idx) => {
      const rowKey = getRowStorageKey(row, idx);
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
      const istri = istriFromRow || getField(istriFromArt, ["NAMA", "nama"]) || "-";

      const desa = resolveDesaGraduasi(row);

      const gradMatch = (Array.isArray(graduasiList) ? graduasiList : []).find((g) => {
        const gKey = getRowStorageKey(g, -1);
        return (
          gKey === rowKey ||
          (row.id && g.kpmId && String(g.kpmId) === String(row.id)) ||
          (nik && getField(g, ["NIK", "nik"]) === nik)
        );
      });

      const graduasiVal = getField(row, [
        "GRADUASI",
        "graduasi",
        "STATUS GRADUASI",
        "graduasiStatus",
      ]);

      const ketGraduasi = resolveKetGraduasi(row);

      return {
        ...row,
        _gradMatchKeterangan: gradMatch ? getField(gradMatch, ["KETERANGAN", "keterangan"]) : "",
        _rowKey: rowKey,
        _noKK: kk || "-",
        _nik: nik || "-",
        _kepalaKeluarga: kepalaKeluarga,
        _istri: istri,
        _desa: desa,
        _graduasi: graduasiVal,
        _ketGraduasi: ketGraduasi,
      };
    });
  }, [kpmList, graduasiList, anggotaList]);

  const dynamicKpmHeaders = useMemo(
    () => collectKpmGraduasiEkonomiHeaders(enrichedSourceRows, extraColumns),
    [enrichedSourceRows, extraColumns]
  );

  const summary = useMemo(
    () => summarizeGraduasiRows(enrichedSourceRows),
    [enrichedSourceRows]
  );

  const wilayahOptions = useMemo(() => {
    const setW = new Set(
      summary.list.map((r) => (r._desa && r._desa !== "-" ? r._desa : "LAINNYA").toUpperCase())
    );
    return ["SEMUA", ...Array.from(setW).sort((a, b) => a.localeCompare(b, "id"))];
  }, [summary.list]);

  const getKeteranganValue = (row) => {
    const key = row._rowKey;
    if (Object.prototype.hasOwnProperty.call(draftNotes, key)) {
      return draftNotes[key];
    }
    if (Object.prototype.hasOwnProperty.call(notesMap, key)) {
      return notesMap[key];
    }
    return row._gradMatchKeterangan || getField(row, ["KETERANGAN", "keterangan"]);
  };

  const handleSaveKeterangan = async (row) => {
    const key = row._rowKey;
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
        kpmId: row.id || key,
        nik: row._nik,
        noKK: row._noKK,
        namaKepalaKeluarga: row._kepalaKeluarga,
        desa: row._desa,
        graduasi: row._graduasi,
        ketGraduasi: row._ketGraduasi,
        kategoriGraduasi: row.kategoriGraduasi,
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
    return summary.list.filter((r) => {
      const okKat =
        kategoriFilter === "SEMUA" || r.kategoriGraduasi === kategoriFilter;
      const wil = (r._desa && r._desa !== "-" ? r._desa : "LAINNYA").toUpperCase();
      const okWil = wilayahFilter === "SEMUA" || wil === wilayahFilter;
      const ket = getKeteranganValue(r);
      const hay = [
        r._noKK,
        r._nik,
        r._kepalaKeluarga,
        r._istri,
        r._desa,
        r._graduasi,
        r._ketGraduasi,
        r.kategoriGraduasi,
        ket,
      ]
        .join(" ")
        .toLowerCase();
      return okKat && okWil && (!q || hay.includes(q));
    });
  }, [
    summary.list,
    kategoriFilter,
    wilayahFilter,
    search,
    draftNotes,
    notesMap,
  ]);

  const exportColumns = useMemo(
    () => [
      "NO KK",
      "NIK",
      "NAMA KEPALA KELUARGA",
      "ISTRI",
      "DESA/KELURAHAN",
      "GRADUASI",
      "KATEGORI GRADUASI",
      "KET GRADUASI",
      "CATATAN MANUAL",
    ],
    []
  );

  const mappedExportRows = useMemo(
    () =>
      filteredRows.map((r) => ({
        "NO KK": r._noKK,
        NIK: r._nik,
        "NAMA KEPALA KELUARGA": r._kepalaKeluarga,
        ISTRI: r._istri,
        "DESA/KELURAHAN": r._desa,
        GRADUASI: r._graduasi || "-",
        "KATEGORI GRADUASI": r.kategoriGraduasi,
        "KET GRADUASI": r._ketGraduasi || "-",
        "CATATAN MANUAL": getKeteranganValue(r),
      })),
    [filteredRows, draftNotes, notesMap]
  );

  const handlePrintPdf = () => {
    const win = window.open("", "_blank", "width=1200,height=760");
    if (!win) return;
    const rowsHtml = filteredRows
      .map(
        (r, i) => `
          <tr>
            <td>${i + 1}</td>
            <td>${r._noKK}</td>
            <td>${r._nik}</td>
            <td>${r._kepalaKeluarga}</td>
            <td>${r._istri}</td>
            <td>${r._desa}</td>
            <td>${r._graduasi || "-"}</td>
            <td>${r.kategoriGraduasi}</td>
            <td>${r._ketGraduasi || "-"}</td>
            <td>${getKeteranganValue(r) || "-"}</td>
          </tr>`
      )
      .join("");
    win.document.write(`
      <html><head><title>Laporan Graduasi KPM</title>
      <style>body{font-family:Arial,sans-serif;font-size:11px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cbd5e1;padding:5px;text-align:left;white-space:nowrap}th{background:#0f294a;color:#fff}</style>
      </head><body>
      <h3>Rekap KPM Graduasi (${filteredRows.length} Data)</h3>
      <p>Total: ${summary.total} | PPSE: ${summary.ppse} | Mandiri: ${summary.mandiri} | Alami: ${summary.alami} | Lainnya: ${summary.lainnya}</p>
      <table><thead><tr><th>NO</th><th>NO KK</th><th>NIK</th><th>NAMA KEPALA KELUARGA</th><th>ISTRI</th><th>DESA/KELURAHAN</th><th>GRADUASI</th><th>KATEGORI</th><th>KET GRADUASI</th><th>CATATAN MANUAL</th></tr></thead><tbody>${rowsHtml}</tbody></table>
      <script>window.onload=()=>window.print();</script></body></html>
    `);
    win.document.close();
  };

  const badgeTone = (kategori) => {
    if (kategori === "PPSE") return "bg-purple-500/20 text-purple-200 border-purple-400/35";
    if (kategori === "MANDIRI") return "bg-emerald-500/20 text-emerald-200 border-emerald-400/35";
    if (kategori === "ALAMI") return "bg-sky-500/20 text-sky-200 border-sky-400/35";
    return "bg-amber-400/20 text-amber-200 border-amber-400/35";
  };

  const ketGraduasiTone = (ket) => {
    const u = String(ket || "").toUpperCase();
    if (u.startsWith("BISA DI GRADUASI") || u.startsWith("BISA GRADUASI")) {
      return "bg-red-600/90 text-white border-red-300/60 font-bold";
    }
    return "bg-slate-800/80 text-blue-100/90 border-white/15";
  };

  const cardRing = (kat) =>
    kategoriFilter === kat ? "ring-2 ring-amber-300 scale-[1.01]" : "hover:brightness-110";

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-amber-400" />
            Graduasi KPM
          </h2>
          <p className="text-xs text-blue-200/80">
            Mengambil <b>DESA/KELURAHAN</b>, <b>GRADUASI</b>, dan <b>KET GRADUASI</b> dari Data KPM (kosong tidak diambil). Kolom kanan untuk catatan manual.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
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
              onNotify?.("Export XLSX", `${mappedExportRows.length} data graduasi diekspor.`);
            }}
            className="px-3 py-2 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" /> XLSX
          </button>
          <button
            type="button"
            onClick={() => {
              exportRowsToCSV(mappedExportRows, exportColumns);
              onNotify?.("Export CSV", `${mappedExportRows.length} data graduasi diekspor.`);
            }}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-blue-100 text-xs font-semibold"
          >
            CSV
          </button>
        </div>
      </div>

      {/* Kartu Ringkasan (Klik untuk Filter) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => setKategoriFilter("SEMUA")}
          className={`text-left p-4 rounded-2xl bg-gradient-to-br from-amber-400/20 to-orange-500/10 border border-amber-400/30 transition ${
            kategoriFilter === "SEMUA" ? "ring-2 ring-amber-300" : "hover:brightness-110"
          }`}
        >
          <div className="flex items-center justify-between text-[11px] text-amber-200">
            <span>Total Graduasi</span>
            <GraduationCap className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-white mt-1 tabular-nums">{summary.total}</div>
          <div className="text-[10px] text-amber-200/75">Klik: Tampilkan semua</div>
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
          <div className="text-2xl font-extrabold text-purple-200 mt-1 tabular-nums">{summary.ppse}</div>
          <div className="text-[10px] text-purple-200/75">{summary.pctPpse}% · Klik filter</div>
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
          <div className="text-2xl font-extrabold text-emerald-200 mt-1 tabular-nums">{summary.mandiri}</div>
          <div className="text-[10px] text-emerald-200/75">{summary.pctMandiri}% · Klik filter</div>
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
          <div className="text-2xl font-extrabold text-sky-200 mt-1 tabular-nums">{summary.alami}</div>
          <div className="text-[10px] text-sky-200/75">{summary.pctAlami}% · Klik filter</div>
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
          <div className="text-2xl font-extrabold text-white mt-1 tabular-nums">{summary.lainnya}</div>
          <div className="text-[10px] text-slate-300/75">{summary.pctLainnya}% · Klik filter</div>
        </button>
      </div>

      {/* Filter Pencarian & Wilayah */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-blue-200/70 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari NO KK, NIK, kepala keluarga, istri, desa, graduasi, ket graduasi, atau catatan..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0B2246] border border-blue-300/25 text-xs text-white"
          />
        </div>
        <select
          value={kategoriFilter}
          onChange={(e) => setKategoriFilter(e.target.value)}
          className="px-3 py-2 rounded-xl bg-[#0B2246] border border-blue-300/25 text-xs text-white"
        >
          <option value="SEMUA">Semua Kategori</option>
          <option value="PPSE">PPSE</option>
          <option value="MANDIRI">MANDIRI</option>
          <option value="ALAMI">ALAMI</option>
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
      </div>

      {/* Tabel Rapi */}
      <div className="rounded-2xl border border-cyan-400/20 overflow-x-auto bg-[#091D3D]">
        <table className="w-full text-left text-xs border-collapse whitespace-nowrap">
          <thead className="bg-[#0A244D] text-amber-200 uppercase text-[10px]">
            <tr>
              <th className="px-3 py-2.5 border-b border-blue-300/15">NO</th>
              <th className="px-3 py-2.5 border-b border-blue-300/15">NO KK</th>
              <th className="px-3 py-2.5 border-b border-blue-300/15">NIK</th>
              <th className="px-3 py-2.5 border-b border-blue-300/15">NAMA KEPALA KELUARGA</th>
              <th className="px-3 py-2.5 border-b border-blue-300/15">ISTRI</th>
              <th className="px-3 py-2.5 border-b border-blue-300/15">DESA/KELURAHAN</th>
              <th className="px-3 py-2.5 border-b border-blue-300/15">GRADUASI</th>
              <th className="px-3 py-2.5 border-b border-blue-300/15">KATEGORI</th>
              <th className="px-3 py-2.5 border-b border-blue-300/15">KET GRADUASI</th>
              <th className="px-3 py-2.5 border-b border-blue-300/15 min-w-[260px]">
                CATATAN (MANUAL)
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-blue-200/10">
            {filteredRows.map((row, idx) => {
              const key = row._rowKey;
              const ketVal = getKeteranganValue(row);
              const isSaving = savingKey === key;
              const isSaved = savedKey === key;

              return (
                <tr key={key || idx} className="hover:bg-blue-500/10 align-middle">
                  <td className="px-3 py-2 text-blue-200/70">{idx + 1}</td>
                  <td className="px-3 py-2 font-mono text-[11px]">{row._noKK}</td>
                  <td className="px-3 py-2 font-mono text-[11px]">{row._nik}</td>
                  <td className="px-3 py-2 font-semibold text-white max-w-[220px] truncate" title={row._kepalaKeluarga}>
                    {row._kepalaKeluarga}
                  </td>
                  <td className="px-3 py-2 text-blue-100/90 max-w-[180px] truncate" title={row._istri}>
                    {row._istri}
                  </td>
                  <td className="px-3 py-2 font-medium text-cyan-200 max-w-[190px] truncate" title={row._desa}>
                    {row._desa}
                  </td>
                  <td className="px-3 py-2 text-blue-100/90 max-w-[180px] truncate" title={row._graduasi}>
                    {row._graduasi || "-"}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeTone(
                        row.kategoriGraduasi
                      )}`}
                    >
                      {row.kategoriGraduasi}
                    </span>
                  </td>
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
                </tr>
              );
            })}
            {filteredRows.length === 0 && (
              <tr>
                <td
                  colSpan={10}
                  className="px-4 py-6 text-center text-blue-200/70"
                >
                  Belum ada data KPM yang memiliki isi pada header GRADUASI.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
