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

function collectMatchingHeaders(rows = [], keywords = ["graduasi", "ekonomi"]) {
  const found = [];
  const seen = new Set();
  const kws = keywords.map((k) => k.toLowerCase());

  rows.forEach((row) => {
    if (!row || typeof row !== "object") return;
    Object.entries(row).forEach(([key, val]) => {
      if (key === "id" || key.startsWith("_")) return;
      const lower = String(key).toLowerCase();
      if (!kws.some((kw) => lower.includes(kw))) return;
      const norm = normalizeKey(key);
      if (seen.has(norm)) return;
      if (val !== undefined && val !== null && String(val).trim() !== "") {
        seen.add(norm);
        found.push(String(key).trim());
      }
    });
  });

  return found;
}

function extractGraduasiEkonomiText(row, dynamicKeys = []) {
  const baseKeys = [
    "kategoriGraduasi",
    "GRADUASI",
    "graduasi",
    "graduasiStatus",
    "STATUS GRADUASI",
    "KET GRADUASI",
    "EKONOMI",
    "STATUS EKONOMI",
    "KONDISI EKONOMI",
    "PENDAPATAN",
    "USAHA",
  ];
  const merged = Array.from(new Set([...baseKeys, ...dynamicKeys]));
  const parts = [];
  const seenVals = new Set();

  merged.forEach((k) => {
    const v = getField(row, [k]);
    if (!v) return;
    const normV = v.toUpperCase();
    if (!seenVals.has(normV)) {
      seenVals.add(normV);
      parts.push(`${k}: ${v}`);
    }
  });

  return {
    primary: getField(row, merged),
    summaryText: parts.join(" | "),
  };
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

export function classifyGraduasiRow(row, dynamicKeys = []) {
  const { primary, summaryText } = extractGraduasiEkonomiText(row, dynamicKeys);
  const raw = `${primary} ${summaryText}`.toUpperCase();

  if (
    !raw.trim() ||
    raw === "-" ||
    raw === "BELUM" ||
    raw === "BELUM GRADUASI" ||
    raw === "TIDAK" ||
    raw === "NON GRADUASI"
  ) {
    return null;
  }
  if (raw.includes("PPSE")) return "PPSE";
  if (raw.includes("MANDIRI") || raw.includes("SEJAHTERA")) return "MANDIRI";
  if (raw.includes("ALAMI")) return "ALAMI";
  return "LAINNYA";
}

export function summarizeGraduasiRows(rows = [], dynamicKeys = []) {
  let ppse = 0;
  let mandiri = 0;
  let alami = 0;
  let lainnya = 0;

  const list = rows
    .map((row) => {
      const kategori = classifyGraduasiRow(row, dynamicKeys);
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
  anggotaList = [],
  pengurusList = [],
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

  // Sinkronisasi catatan manual KETERANGAN ke Firebase Realtime Database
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

  // Gabungkan KPM dengan relasi Istri (dari anggotaList/KPM) & Pengurus (dari pengurusList/KPM)
  const enrichedSourceRows = useMemo(() => {
    const baseRows = kpmList.length > 0 ? kpmList : graduasiList;
    const extraGradRows =
      kpmList.length > 0 && graduasiList.length > 0
        ? graduasiList.filter((g) => {
            const gId = String(g.id || "");
            const gNik = getField(g, ["NIK", "nik"]);
            const gKk = getField(g, ["NO KK", "noKK"]);
            return !baseRows.some(
              (k) =>
                (gId && String(k.id) === gId) ||
                (gNik && getField(k, ["NIK", "nik"]) === gNik) ||
                (gKk && getField(k, ["NO KK", "noKK"]) === gKk)
            );
          })
        : [];

    return [...baseRows, ...extraGradRows].map((row, idx) => {
      const rowKey = getRowStorageKey(row, idx);
      const kk = getField(row, ["NO KK", "noKK"]);
      const nik = getField(row, ["NIK", "nik"]);
      const nama = getField(row, ["NAMA", "nama"]);
      const kepalaKeluarga =
        getField(row, ["KEPALA KELUARGA", "kepalaKeluarga", "NAMA KEPALA KELUARGA"]) || nama;

      const istriFromRow = getField(row, ["ISTRI", "NAMA ISTRI", "istri"]);
      const istriFromArt = anggotaList.find((a) => {
        const rel = getField(a, ["HUBUNGAN", "SHDK", "STATUS HUBUNGAN", "hubungan"]).toUpperCase();
        const sameParent =
          (a.kpmId && row.id && String(a.kpmId) === String(row.id)) ||
          (kk && getField(a, ["NO KK", "noKK"]) === kk);
        return sameParent && (rel.includes("ISTRI") || rel.includes("PASANGAN"));
      });
      const istri = istriFromRow || getField(istriFromArt, ["NAMA", "nama"]) || "-";

      const pengurusFromRow = getField(row, ["PENGURUS", "NAMA PENGURUS", "pengurus"]);
      const pengurusFromList = pengurusList.find(
        (p) =>
          (p.kpmId && row.id && String(p.kpmId) === String(row.id)) ||
          (nik && getField(p, ["NIK", "nik"]) === nik) ||
          (kepalaKeluarga &&
            getField(p, ["nama", "NAMA"]).toLowerCase() === kepalaKeluarga.toLowerCase())
      );
      const pengurus =
        pengurusFromRow || getField(pengurusFromList, ["nama", "NAMA"]) || kepalaKeluarga || "-";

      const gradMatch = graduasiList.find((g) => {
        const gKey = getRowStorageKey(g, -1);
        return (
          gKey === rowKey ||
          (row.id && g.kpmId && String(g.kpmId) === String(row.id)) ||
          (nik && getField(g, ["NIK", "nik"]) === nik)
        );
      });

      const mergedRow = {
        ...(gradMatch || {}),
        ...row,
        _rowKey: rowKey,
        _nama: nama || kepalaKeluarga || "-",
        _kepalaKeluarga: kepalaKeluarga || "-",
        _istri: istri,
        _pengurus: pengurus,
      };

      const dynamicHeaders = collectMatchingHeaders(
        [mergedRow],
        ["graduasi", "ekonomi"]
      );
      const { primary, summaryText } = extractGraduasiEkonomiText(
        mergedRow,
        dynamicHeaders
      );

      return {
        ...mergedRow,
        _dynamicHeaders: dynamicHeaders,
        _graduasiEkonomiText: summaryText || primary || "-",
      };
    });
  }, [kpmList, graduasiList, anggotaList, pengurusList]);

  const allDynamicHeaders = useMemo(
    () => collectMatchingHeaders(enrichedSourceRows, ["graduasi", "ekonomi"]),
    [enrichedSourceRows]
  );

  const summary = useMemo(
    () => summarizeGraduasiRows(enrichedSourceRows, allDynamicHeaders),
    [enrichedSourceRows, allDynamicHeaders]
  );

  const wilayahOptions = useMemo(() => {
    const setW = new Set(
      summary.list.map(
        (r) => getField(r, ["DESA/KELURAHAN", "desa", "KECAMATAN"]) || "LAINNYA"
      )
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
    return getField(row, ["KETERANGAN", "keterangan", "KET GRADUASI"]);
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
        nik: getField(row, ["NIK", "nik"]),
        nama: row._nama,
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
      onNotify?.("Keterangan Tersimpan", `Catatan graduasi ${row._nama} diperbarui.`);
    } catch {
      onNotify?.("Cache Lokal", "Keterangan disimpan lokal; akan sinkron saat koneksi pulih.");
    } finally {
      setSavingKey(null);
    }
  };

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summary.list.filter((r) => {
      const okKat = kategoriFilter === "SEMUA" || r.kategoriGraduasi === kategoriFilter;
      const wil = getField(r, ["DESA/KELURAHAN", "desa", "KECAMATAN"]) || "LAINNYA";
      const okWil = wilayahFilter === "SEMUA" || wil === wilayahFilter;
      const ket = getKeteranganValue(r);
      const hay = [
        getField(r, ["NO KK", "noKK"]),
        getField(r, ["NIK", "nik"]),
        r._nama,
        r._kepalaKeluarga,
        r._istri,
        r._pengurus,
        getField(r, ["KECAMATAN"]),
        wil,
        r._graduasiEkonomiText,
        r.kategoriGraduasi,
        ket,
      ]
        .join(" ")
        .toLowerCase();
      return okKat && okWil && (!q || hay.includes(q));
    });
  }, [summary.list, search, kategoriFilter, wilayahFilter, draftNotes, notesMap]);

  const exportColumns = [
    "NO KK",
    "NIK",
    "NAMA",
    "KEPALA KELUARGA",
    "ISTRI",
    "PENGURUS",
    "DESA/KELURAHAN",
    "KATEGORI GRADUASI",
    "GRADUASI & EKONOMI",
    "KETERANGAN",
  ];

  const mappedExportRows = useMemo(
    () =>
      filteredRows.map((r) => ({
        "NO KK": getField(r, ["NO KK", "noKK"]),
        NIK: getField(r, ["NIK", "nik"]),
        NAMA: r._nama,
        "KEPALA KELUARGA": r._kepalaKeluarga,
        ISTRI: r._istri,
        PENGURUS: r._pengurus,
        "DESA/KELURAHAN": getField(r, ["DESA/KELURAHAN", "desa"]),
        "KATEGORI GRADUASI": r.kategoriGraduasi,
        "GRADUASI & EKONOMI": r._graduasiEkonomiText,
        KETERANGAN: getKeteranganValue(r),
      })),
    [filteredRows, draftNotes, notesMap]
  );

  const handlePrintPdf = () => {
    const win = window.open("", "_blank", "width=1180,height=760");
    if (!win) return;
    const rowsHtml = filteredRows
      .map(
        (r, i) => `
          <tr>
            <td>${i + 1}</td>
            <td>${getField(r, ["NIK", "nik"]) || "-"}</td>
            <td>${r._nama || "-"}</td>
            <td>${r._kepalaKeluarga || "-"}</td>
            <td>${r._istri || "-"}</td>
            <td>${r._pengurus || "-"}</td>
            <td>${getField(r, ["DESA/KELURAHAN", "desa"]) || "-"}</td>
            <td>${r.kategoriGraduasi}</td>
            <td>${r._graduasiEkonomiText || "-"}</td>
            <td>${getKeteranganValue(r) || "-"}</td>
          </tr>`
      )
      .join("");
    win.document.write(`
      <html><head><title>Laporan Graduasi KPM</title>
      <style>body{font-family:Arial,sans-serif;font-size:11px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cbd5e1;padding:5px;text-align:left}th{background:#0f294a;color:#fff}</style>
      </head><body>
      <h3>Rekap KPM Graduasi (${filteredRows.length} Data)</h3>
      <p>Total: ${summary.total} | PPSE: ${summary.ppse} | Mandiri: ${summary.mandiri} | Alami: ${summary.alami} | Lainnya: ${summary.lainnya}</p>
      <table><thead><tr><th>NO</th><th>NIK</th><th>NAMA</th><th>KEPALA KELUARGA</th><th>ISTRI</th><th>PENGURUS</th><th>DESA/KELURAHAN</th><th>KATEGORI</th><th>GRADUASI & EKONOMI</th><th>KETERANGAN</th></tr></thead><tbody>${rowsHtml}</tbody></table>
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

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-amber-400" />
            Graduasi KPM
          </h2>
          <p className="text-xs text-blue-200/80">
            Data otomatis dari <b>Data KPM</b> (NIK, Nama, Kepala Keluarga, Istri, Pengurus, serta header graduasi &amp; ekonomi). Hanya <b>KETERANGAN</b> yang dapat diisi manual.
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

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-400/20 to-orange-500/10 border border-amber-400/30">
          <div className="flex items-center justify-between text-[11px] text-amber-200">
            <span>Total Graduasi</span>
            <GraduationCap className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-white mt-1 tabular-nums">{summary.total}</div>
        </div>
        <div className="p-4 rounded-2xl bg-gradient-to-br from-purple-400/20 to-indigo-500/10 border border-purple-400/30">
          <div className="flex items-center justify-between text-[11px] text-purple-200">
            <span>PPSE</span>
            <Layers className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-purple-200 mt-1 tabular-nums">{summary.ppse}</div>
          <div className="text-[10px] text-purple-200/75">{summary.pctPpse}%</div>
        </div>
        <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-400/20 to-teal-500/10 border border-emerald-400/30">
          <div className="flex items-center justify-between text-[11px] text-emerald-200">
            <span>Mandiri</span>
            <Award className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-200 mt-1 tabular-nums">{summary.mandiri}</div>
          <div className="text-[10px] text-emerald-200/75">{summary.pctMandiri}%</div>
        </div>
        <div className="p-4 rounded-2xl bg-gradient-to-br from-sky-400/20 to-cyan-500/10 border border-sky-400/30">
          <div className="flex items-center justify-between text-[11px] text-sky-200">
            <span>Alami</span>
            <Leaf className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-sky-200 mt-1 tabular-nums">{summary.alami}</div>
          <div className="text-[10px] text-sky-200/75">{summary.pctAlami}%</div>
        </div>
        <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-300/15 to-slate-500/10 border border-white/15">
          <div className="flex items-center justify-between text-[11px] text-slate-200">
            <span>Lainnya / Proses</span>
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-white mt-1 tabular-nums">{summary.lainnya}</div>
          <div className="text-[10px] text-slate-300/75">{summary.pctLainnya}%</div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-blue-200/70 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari NIK, nama, kepala keluarga, istri, pengurus, ekonomi, atau keterangan..."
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
              {w === "SEMUA" ? "Semua Wilayah" : w}
            </option>
          ))}
        </select>
      </div>

      <div className="rounded-2xl border border-cyan-400/20 overflow-x-auto bg-[#091D3D]">
        <table className="w-full text-left text-xs border-collapse min-w-[1040px]">
          <thead className="bg-[#0A244D] text-amber-200 uppercase text-[10px]">
            <tr>
              <th className="p-3 border-b border-blue-300/15">NO</th>
              <th className="p-3 border-b border-blue-300/15">NIK</th>
              <th className="p-3 border-b border-blue-300/15">NAMA</th>
              <th className="p-3 border-b border-blue-300/15">KEPALA KELUARGA</th>
              <th className="p-3 border-b border-blue-300/15">ISTRI</th>
              <th className="p-3 border-b border-blue-300/15">PENGURUS</th>
              <th className="p-3 border-b border-blue-300/15">DESA/KELURAHAN</th>
              <th className="p-3 border-b border-blue-300/15">KATEGORI</th>
              <th className="p-3 border-b border-blue-300/15">GRADUASI &amp; EKONOMI</th>
              <th className="p-3 border-b border-blue-300/15 min-w-[240px]">KETERANGAN (MANUAL)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-blue-200/10">
            {filteredRows.map((row, idx) => {
              const key = row._rowKey;
              const ketVal = getKeteranganValue(row);
              const isSaving = savingKey === key;
              const isSaved = savedKey === key;

              return (
                <tr key={key || idx} className="hover:bg-blue-500/10 align-top">
                  <td className="p-3 text-blue-200/70">{idx + 1}</td>
                  <td className="p-3 whitespace-nowrap">{getField(row, ["NIK", "nik"]) || "-"}</td>
                  <td className="p-3 font-semibold text-white">{row._nama}</td>
                  <td className="p-3 text-blue-100/90">{row._kepalaKeluarga}</td>
                  <td className="p-3 text-blue-100/90">{row._istri}</td>
                  <td className="p-3 text-blue-100/90">{row._pengurus}</td>
                  <td className="p-3">{getField(row, ["DESA/KELURAHAN", "desa"]) || "-"}</td>
                  <td className="p-3 whitespace-nowrap">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeTone(
                        row.kategoriGraduasi
                      )}`}
                    >
                      {row.kategoriGraduasi}
                    </span>
                  </td>
                  <td className="p-3 text-blue-100/85 max-w-[260px]">
                    {row._graduasiEkonomiText || "-"}
                  </td>
                  <td className="p-3">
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
                        placeholder="Isi keterangan manual..."
                        className="flex-1 min-w-[150px] px-2.5 py-1.5 rounded-lg bg-[#071936] border border-cyan-400/30 text-xs text-white focus:outline-none focus:border-amber-400"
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
                <td colSpan={10} className="p-6 text-center text-blue-200/70">
                  Belum ada KPM dengan status <b>GRADUASI</b> atau data <b>EKONOMI</b> pada Data KPM.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
