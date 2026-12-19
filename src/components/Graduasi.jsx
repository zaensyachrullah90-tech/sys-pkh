import React, { useMemo, useState } from "react";
import {
  GraduationCap,
  Search,
  Download,
  Printer,
  Award,
  Sparkles,
  Leaf,
  Layers,
} from "lucide-react";
import { exportRowsToExcel, exportRowsToCSV } from "../services/excelService";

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
    lowerMap[String(k).toLowerCase().replace(/[^a-z0-9]/g, "")] = v;
  });
  for (const key of keys) {
    const ck = String(key).toLowerCase().replace(/[^a-z0-9]/g, "");
    const val = lowerMap[ck];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      return String(val).trim();
    }
  }
  return "";
}

export function classifyGraduasiRow(row) {
  const raw = getField(row, [
    "kategoriGraduasi",
    "GRADUASI",
    "graduasi",
    "graduasiStatus",
    "STATUS GRADUASI",
    "KET GRADUASI",
  ]).toUpperCase();

  if (
    !raw ||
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

export default function Graduasi({ kpmList = [], graduasiList = [], onNotify }) {
  const [search, setSearch] = useState("");
  const [kategoriFilter, setKategoriFilter] = useState("SEMUA");
  const [wilayahFilter, setWilayahFilter] = useState("SEMUA");

  const summary = useMemo(() => {
    const source = graduasiList.length > 0 ? graduasiList : kpmList;
    return summarizeGraduasiRows(source);
  }, [graduasiList, kpmList]);

  const wilayahOptions = useMemo(() => {
    const setW = new Set(
      summary.list.map(
        (r) => getField(r, ["DESA/KELURAHAN", "desa", "KECAMATAN"]) || "LAINNYA"
      )
    );
    return ["SEMUA", ...Array.from(setW).sort((a, b) => a.localeCompare(b, "id"))];
  }, [summary.list]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summary.list.filter((r) => {
      const okKat = kategoriFilter === "SEMUA" || r.kategoriGraduasi === kategoriFilter;
      const wil = getField(r, ["DESA/KELURAHAN", "desa", "KECAMATAN"]) || "LAINNYA";
      const okWil = wilayahFilter === "SEMUA" || wil === wilayahFilter;
      const hay = [
        getField(r, ["NO KK", "noKK"]),
        getField(r, ["NIK", "nik"]),
        getField(r, ["NAMA", "kepalaKeluarga", "nama"]),
        getField(r, ["KECAMATAN"]),
        wil,
        getField(r, ["GRADUASI", "KET GRADUASI"]),
        r.kategoriGraduasi,
      ]
        .join(" ")
        .toLowerCase();
      return okKat && okWil && (!q || hay.includes(q));
    });
  }, [summary.list, search, kategoriFilter, wilayahFilter]);

  const exportColumns = [
    "NO KK",
    "NIK",
    "NAMA",
    "KECAMATAN",
    "DESA/KELURAHAN",
    "KATEGORI GRADUASI",
    "GRADUASI",
    "KET GRADUASI",
    "STATUS",
  ];

  const mappedExportRows = useMemo(
    () =>
      filteredRows.map((r) => ({
        "NO KK": getField(r, ["NO KK", "noKK"]),
        NIK: getField(r, ["NIK", "nik"]),
        NAMA: getField(r, ["NAMA", "kepalaKeluarga", "nama"]),
        KECAMATAN: getField(r, ["KECAMATAN"]),
        "DESA/KELURAHAN": getField(r, ["DESA/KELURAHAN", "desa"]),
        "KATEGORI GRADUASI": r.kategoriGraduasi,
        GRADUASI: getField(r, ["GRADUASI", "graduasiStatus"]),
        "KET GRADUASI": getField(r, ["KET GRADUASI"]),
        STATUS: getField(r, ["STATUS", "status"]),
      })),
    [filteredRows]
  );

  const handlePrintPdf = () => {
    const win = window.open("", "_blank", "width=1100,height=760");
    if (!win) return;
    const rowsHtml = filteredRows
      .map(
        (r, i) => `
          <tr>
            <td>${i + 1}</td>
            <td>${getField(r, ["NO KK", "noKK"]) || "-"}</td>
            <td>${getField(r, ["NIK", "nik"]) || "-"}</td>
            <td>${getField(r, ["NAMA", "kepalaKeluarga", "nama"]) || "-"}</td>
            <td>${getField(r, ["DESA/KELURAHAN", "desa"]) || "-"}</td>
            <td>${r.kategoriGraduasi}</td>
            <td>${getField(r, ["KET GRADUASI", "GRADUASI"]) || "-"}</td>
          </tr>`
      )
      .join("");
    win.document.write(`
      <html><head><title>Laporan Graduasi KPM</title>
      <style>body{font-family:Arial,sans-serif;font-size:11px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cbd5e1;padding:5px;text-align:left}th{background:#0f294a;color:#fff}</style>
      </head><body>
      <h3>Rekap KPM Graduasi (${filteredRows.length} Data)</h3>
      <p>Total: ${summary.total} | PPSE: ${summary.ppse} | Mandiri: ${summary.mandiri} | Alami: ${summary.alami} | Lainnya: ${summary.lainnya}</p>
      <table><thead><tr><th>NO</th><th>NO KK</th><th>NIK</th><th>NAMA</th><th>DESA/KELURAHAN</th><th>KATEGORI</th><th>KET GRADUASI</th></tr></thead><tbody>${rowsHtml}</tbody></table>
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
            Otomatis tersinkron dari kolom/form <b>GRADUASI</b> pada Data KPM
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
            placeholder="Cari nama, NIK, NO KK, desa, atau keterangan graduasi..."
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
        <table className="w-full text-left text-xs border-collapse min-w-[720px]">
          <thead className="bg-[#0A244D] text-amber-200 uppercase text-[10px]">
            <tr>
              <th className="p-3 border-b border-blue-300/15">NO</th>
              <th className="p-3 border-b border-blue-300/15">NO KK</th>
              <th className="p-3 border-b border-blue-300/15">NIK</th>
              <th className="p-3 border-b border-blue-300/15">NAMA</th>
              <th className="p-3 border-b border-blue-300/15">DESA/KELURAHAN</th>
              <th className="p-3 border-b border-blue-300/15">KATEGORI</th>
              <th className="p-3 border-b border-blue-300/15">KET GRADUASI</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-blue-200/10">
            {filteredRows.map((row, idx) => (
              <tr key={row.id || idx} className="hover:bg-blue-500/10">
                <td className="p-3 text-blue-200/70">{idx + 1}</td>
                <td className="p-3">{getField(row, ["NO KK", "noKK"]) || "-"}</td>
                <td className="p-3">{getField(row, ["NIK", "nik"]) || "-"}</td>
                <td className="p-3 font-semibold text-white">
                  {getField(row, ["NAMA", "kepalaKeluarga", "nama"]) || "-"}
                </td>
                <td className="p-3">{getField(row, ["DESA/KELURAHAN", "desa"]) || "-"}</td>
                <td className="p-3">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeTone(
                      row.kategoriGraduasi
                    )}`}
                  >
                    {row.kategoriGraduasi}
                  </span>
                </td>
                <td className="p-3 text-blue-100/85">
                  {getField(row, ["KET GRADUASI", "GRADUASI"]) || "-"}
                </td>
              </tr>
            ))}
            {filteredRows.length === 0 && (
              <tr>
                <td colSpan={7} className="p-6 text-center text-blue-200/70">
                  Belum ada KPM dengan status <b>GRADUASI</b> pada Data KPM.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
