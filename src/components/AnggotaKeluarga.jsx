import React, { useMemo, useState } from "react";
import { syncSet, syncUpdate, syncRemove } from "../services/syncService";
import {
  getWitaNow,
  normalizeKey,
  encodeFirebaseKey,
  sanitizeFirebaseObject,
  exportRowsToExcel,
  exportRowsToCSV,
} from "../services/excelService";
import {
  UserPlus,
  Pencil,
  Trash2,
  Columns,
  Download,
  CheckCircle2,
  X,
  Search,
  Plus,
  CheckSquare,
  Square,
  SlidersHorizontal,
  Lock,
  Unlock,
  Printer,
  FileSpreadsheet,
} from "lucide-react";

const ADMIN_UNLOCK_CODE = "123456";

const PRIORITY_HEADERS = ["NO KK", "NIK", "NAMA"];

const BASE_ART_COLUMNS = [
  "NO KK",
  "NIK",
  "NAMA",
  "NAMA ANGGOTA",
  "HUBUNGAN",
  "KOMPONEN",
  "STATUS",
];

const SYSTEM_META_KEYS = new Set(["id", "updatedAt", "createdAt", "NO", "ID"]);

function orderHeadersNoKkNikNama(headers = []) {
  const cleaned = Array.from(
    new Set(
      (headers || [])
        .map((h) => String(h || "").trim().toUpperCase())
        .filter((h) => h && !SYSTEM_META_KEYS.has(h))
    )
  );
  const head = PRIORITY_HEADERS.filter((h) => cleaned.includes(h));
  const rest = cleaned.filter((h) => !PRIORITY_HEADERS.includes(h));
  return [...head, ...rest];
}

function getKpmField(row, candidates = []) {
  if (!row || typeof row !== "object") return "";
  for (const key of candidates) {
    if (row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== "") {
      return String(row[key]).trim();
    }
  }
  const lowerMap = {};
  Object.entries(row).forEach(([k, v]) => {
    lowerMap[String(k).toLowerCase().replace(/[^a-z0-9]/g, "")] = v;
  });
  for (const key of candidates) {
    const ck = String(key).toLowerCase().replace(/[^a-z0-9]/g, "");
    if (lowerMap[ck] !== undefined && lowerMap[ck] !== null && String(lowerMap[ck]).trim() !== "") {
      return String(lowerMap[ck]).trim();
    }
  }
  return "";
}

function escapeHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export default function AnggotaKeluarga({
  kpmList = [],
  anggotaList = [],
  extraColumns = [],
  onLocalSync,
  onNotify,
}) {
  // Mode Admin (default terkunci -> hanya view & export)
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(false);

  const [showColMgr, setShowColMgr] = useState(false);
  const [newCol, setNewCol] = useState("");
  const [renameTarget, setRenameTarget] = useState("");
  const [renameVal, setRenameVal] = useState("");

  const [tableSearch, setTableSearch] = useState("");

  // Header dinamis dari Data KPM (selalu diawali NO KK, NIK, NAMA)
  const kpmHeaders = useMemo(() => {
    const set = new Set(PRIORITY_HEADERS);
    (kpmList || []).forEach((row) => {
      Object.keys(row || {}).forEach((k) => {
        if (SYSTEM_META_KEYS.has(k)) return;
        const clean = String(k).trim().toUpperCase();
        if (clean) set.add(clean);
      });
    });
    return orderHeadersNoKkNikNama(Array.from(set));
  }, [kpmList]);

  // Ceklis header Data KPM yang ingin ditampilkan di dropdown (tersimpan di localStorage)
  const [selectedDropdownHeaders, setSelectedDropdownHeaders] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("ebukbes_art_dd_headers") || "null");
      if (Array.isArray(saved) && saved.length > 0) {
        return orderHeadersNoKkNikNama(saved);
      }
    } catch {
      // abaikan error parse
    }
    return ["NO KK", "NIK", "NAMA"];
  });
  const [showDropdownConfig, setShowDropdownConfig] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState({});
  const [batchRows, setBatchRows] = useState([]);
  const [selectedKpmMeta, setSelectedKpmMeta] = useState({ noKK: "", nik: "", nama: "" });
  const [kpmSearchQuery, setKpmSearchQuery] = useState("");

  const requireAdmin = (actionLabel = "melakukan perubahan") => {
    if (isAdminUnlocked) return true;
    onNotify?.(
      "Mode View (Terkunci)",
      `Klik ikon gembok Admin (kode ${ADMIN_UNLOCK_CODE}) untuk ${actionLabel}.`
    );
    return false;
  };

  const handleToggleAdminLock = () => {
    if (isAdminUnlocked) {
      setIsAdminUnlocked(false);
      setShowDropdownConfig(false);
      onNotify?.("Mode Admin Dikunci", "Sekarang hanya mode View & Export.");
      return;
    }
    const input = window.prompt("Masukkan kode akses Admin (6 digit):");
    if (input === null) return;
    if (String(input).trim() === ADMIN_UNLOCK_CODE) {
      setIsAdminUnlocked(true);
      onNotify?.("Admin Aktif", "Akses tambah, edit, hapus & kelola header terbuka.");
    } else {
      onNotify?.("Akses Ditolak", "Kode Admin salah.");
    }
  };

  const toggleDropdownHeader = (header) => {
    if (!requireAdmin("mengubah ceklis dropdown")) return;
    setSelectedDropdownHeaders((prev) => {
      const exists = prev.includes(header);
      const next = exists ? prev.filter((h) => h !== header) : [...prev, header];
      const ordered = orderHeadersNoKkNikNama(next);
      localStorage.setItem("ebukbes_art_dd_headers", JSON.stringify(ordered));
      return ordered;
    });
  };

  const extraClean = useMemo(() => {
    const raw = (extraColumns || [])
      .map(normalizeKey)
      .filter((c) => c && !BASE_ART_COLUMNS.includes(c));
    return Array.from(new Set(raw));
  }, [extraColumns]);

  const columns = useMemo(
    () => orderHeadersNoKkNikNama([...BASE_ART_COLUMNS, ...extraClean]),
    [extraClean]
  );

  // Daftar semua header unik (termasuk data row) untuk export lengkap
  const allExportColumns = useMemo(() => {
    const set = new Set(columns);
    (anggotaList || []).forEach((row) => {
      Object.keys(row || {}).forEach((k) => {
        if (!SYSTEM_META_KEYS.has(k)) set.add(String(k).trim().toUpperCase());
      });
    });
    return orderHeadersNoKkNikNama(Array.from(set));
  }, [columns, anggotaList]);

  const makeEmptyRow = (noKK = "", nik = "", nama = "") => {
    const empty = {};
    columns.forEach((c) => {
      if (c === "STATUS") empty[c] = "Aktif";
      else if (c === "NO KK") empty[c] = noKK;
      else if (c === "NIK") empty[c] = nik;
      else if (c === "NAMA") empty[c] = nama;
      else empty[c] = "";
    });
    return empty;
  };

  const kpmOptions = useMemo(() => {
    const activeHeaders = orderHeadersNoKkNikNama(
      selectedDropdownHeaders.filter((h) => kpmHeaders.includes(h))
    );

    return (kpmList || [])
      .map((k) => {
        const noKK = getKpmField(k, ["NO KK", "noKK", "NO_KK", "NOMOR KK", "KK"]);
        const nik = getKpmField(k, ["NIK", "nik", "NO NIK", "NIK KPM"]);
        const nama = getKpmField(k, [
          "NAMA",
          "NAMA KEPALA KELUARGA",
          "kepalaKeluarga",
          "NAMA PENGURUS",
        ]);

        const labelParts = [];
        const headersToUse = activeHeaders.length > 0 ? activeHeaders : PRIORITY_HEADERS;
        headersToUse.forEach((h) => {
          const val = getKpmField(k, [h]);
          if (val) labelParts.push(`${h}: ${val}`);
        });

        const label =
          labelParts.length > 0
            ? labelParts.join(" | ")
            : [noKK ? `NO KK: ${noKK}` : "", nik ? `NIK: ${nik}` : "", nama || "-"]
                .filter(Boolean)
                .join(" | ");

        const searchHaystack = Object.values(k || {})
          .map((v) => String(v ?? "").toLowerCase())
          .join(" ");

        return {
          id: `kpm_${k.id || `${noKK}_${nik}_${nama}`}`,
          noKK,
          nik,
          nama,
          label,
          searchHaystack,
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label, "id"));
  }, [kpmList, kpmHeaders, selectedDropdownHeaders]);

  const filteredKpmOptions = useMemo(() => {
    const q = kpmSearchQuery.trim().toLowerCase();
    if (!q) return kpmOptions;
    return kpmOptions.filter((opt) => opt.searchHaystack.includes(q));
  }, [kpmOptions, kpmSearchQuery]);

  const filteredAnggotaList = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    if (!q) return anggotaList;
    return anggotaList.filter(
      (row) =>
        allExportColumns.some((col) => String(row[col] || "").toLowerCase().includes(q)) ||
        String(row.NIK || row.nik || "").toLowerCase().includes(q)
    );
  }, [anggotaList, tableSearch, allExportColumns]);

  const handleSelectKpm = (selectedId) => {
    const found = kpmOptions.find((o) => String(o.id) === String(selectedId));
    const noKK = found ? found.noKK : "";
    const nik = found ? found.nik : "";
    const nama = found ? found.nama : "";
    setSelectedKpmMeta({ noKK, nik, nama });

    if (editingId) {
      setFormData((prev) => ({
        ...prev,
        "NO KK": noKK,
        NIK: nik,
        NAMA: nama,
      }));
    } else {
      setBatchRows((prev) =>
        prev.map((row) => ({
          ...row,
          "NO KK": noKK,
          NIK: nik,
          NAMA: nama,
        }))
      );
    }
  };

  const addHeader = async (e) => {
    e.preventDefault();
    if (!requireAdmin("menambah header")) return;
    const key = normalizeKey(newCol);
    if (!key || BASE_ART_COLUMNS.includes(key)) return;
    const nextExtra = [...new Set([...extraClean, key])];
    localStorage.setItem("ebukbes_art_cols", JSON.stringify(nextExtra));
    onLocalSync?.({ artExtraColumns: nextExtra });
    await syncSet("schema/anggotaColumns", nextExtra);
    setNewCol("");
    onNotify?.("Header Anggota Ditambah", `Kolom "${key}" aktif di Anggota Keluarga.`);
  };

  const renameHeader = async (oldCol, targetNewName) => {
    if (!requireAdmin("mengedit header")) return;
    const nextCol = normalizeKey(targetNewName ?? renameVal);
    if (!nextCol || nextCol === oldCol) return;

    const isBase = BASE_ART_COLUMNS.includes(oldCol);
    const nextExtra = isBase
      ? Array.from(new Set([...extraClean, nextCol]))
      : extraClean.map((c) => (c === oldCol ? nextCol : c));

    const updates = { "schema/anggotaColumns": nextExtra };
    const nextList = anggotaList.map((row) => {
      const copy = { ...row };
      const val = copy[oldCol] ?? "";
      if (!isBase) {
        delete copy[oldCol];
        updates[`anggota/${row.id}/${encodeFirebaseKey(oldCol)}`] = null;
      }
      if (!copy[nextCol]) copy[nextCol] = val;
      updates[`anggota/${row.id}/${encodeFirebaseKey(nextCol)}`] = copy[nextCol];
      return copy;
    });

    localStorage.setItem("ebukbes_art_cols", JSON.stringify(nextExtra));
    localStorage.setItem("ebukbes_anggota", JSON.stringify(nextList));
    onLocalSync?.({ artExtraColumns: nextExtra, anggotaList: nextList });
    await syncUpdate(updates);
    setRenameTarget("");
    setRenameVal("");
    onNotify?.("Header Diubah", `"${oldCol}" → "${nextCol}".`);
  };

  const deleteHeader = async (col) => {
    if (!requireAdmin("menghapus header")) return;
    if (PRIORITY_HEADERS.includes(col)) {
      onNotify?.("Header Utama", `Header "${col}" wajib dipertahankan.`);
      return;
    }
    if (!confirm(`Hapus header "${col}" di Anggota Keluarga?`)) return;
    const nextExtra = extraClean.filter((c) => c !== col);
    const updates = { "schema/anggotaColumns": nextExtra };
    const nextList = anggotaList.map((row) => {
      const copy = { ...row };
      delete copy[col];
      updates[`anggota/${row.id}/${encodeFirebaseKey(col)}`] = null;
      return copy;
    });
    localStorage.setItem("ebukbes_art_cols", JSON.stringify(nextExtra));
    localStorage.setItem("ebukbes_anggota", JSON.stringify(nextList));
    onLocalSync?.({ artExtraColumns: nextExtra, anggotaList: nextList });
    await syncUpdate(updates);
    onNotify?.("Header Dihapus", `Kolom "${col}" dihapus.`);
  };

  const openCreate = () => {
    if (!requireAdmin("menambah anggota keluarga")) return;
    setEditingId(null);
    setSelectedKpmMeta({ noKK: "", nik: "", nama: "" });
    setBatchRows([makeEmptyRow("", "", "")]);
    setKpmSearchQuery("");
    setModalOpen(true);
  };

  const openEdit = (row) => {
    if (!requireAdmin("mengedit anggota keluarga")) return;
    setEditingId(row.id);
    const copy = {};
    columns.forEach((c) => (copy[c] = row[c] ?? ""));
    setFormData(copy);
    setSelectedKpmMeta({
      noKK: row["NO KK"] || "",
      nik: row["NIK"] || "",
      nama: row["NAMA"] || row["NAMA KPM"] || "",
    });
    setKpmSearchQuery("");
    setModalOpen(true);
  };

  const addBatchRow = () => {
    setBatchRows((prev) => [
      ...prev,
      makeEmptyRow(selectedKpmMeta.noKK, selectedKpmMeta.nik, selectedKpmMeta.nama),
    ]);
  };

  const removeBatchRow = (idx) => {
    setBatchRows((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const updateBatchField = (idx, col, val) => {
    setBatchRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [col]: val } : row))
    );
  };

  const saveRow = async (e) => {
    e.preventDefault();
    if (!requireAdmin("menyimpan data anggota")) return;
    const now = getWitaNow();

    if (editingId) {
      const record = { ...formData, id: editingId, updatedAt: now };
      const mapById = Object.fromEntries(anggotaList.map((a) => [a.id, a]));
      mapById[editingId] = record;
      const nextList = Object.values(mapById);
      localStorage.setItem("ebukbes_anggota", JSON.stringify(nextList));
      onLocalSync?.({ anggotaList: nextList });
      await syncSet(`anggota/${editingId}`, sanitizeFirebaseObject(record));
      setModalOpen(false);
      onNotify?.("Update Sukses", `Anggota "${record["NAMA ANGGOTA"] || editingId}" diperbarui.`);
      return;
    }

    const validRows = batchRows.filter((r) =>
      Object.entries(r).some(([k, v]) => k !== "STATUS" && String(v || "").trim() !== "")
    );
    if (validRows.length === 0) {
      onNotify?.("Data Kosong", "Isi minimal satu data anggota keluarga sebelum menyimpan.");
      return;
    }

    const baseTs = Date.now();
    const updates = {};
    const newRecords = validRows.map((row, idx) => {
      const id = `art_${baseTs}_${idx}`;
      const rec = { ...row, id, updatedAt: now };
      updates[`anggota/${id}`] = sanitizeFirebaseObject(rec);
      return rec;
    });

    const nextList = [...anggotaList, ...newRecords];
    localStorage.setItem("ebukbes_anggota", JSON.stringify(nextList));
    onLocalSync?.({ anggotaList: nextList });
    await syncUpdate(updates);
    setModalOpen(false);
    onNotify?.(
      "Simpan Sukses",
      `${newRecords.length} anggota keluarga berhasil ditambahkan sekaligus.`
    );
  };

  const deleteRow = async (id) => {
    if (!requireAdmin("menghapus anggota keluarga")) return;
    if (!confirm("Hapus anggota keluarga ini?")) return;
    const nextList = anggotaList.filter((a) => a.id !== id);
    localStorage.setItem("ebukbes_anggota", JSON.stringify(nextList));
    onLocalSync?.({ anggotaList: nextList });
    await syncRemove(`anggota/${id}`);
    onNotify?.("Hapus Sukses", "Anggota keluarga dihapus.");
  };

  const handleExportCompleteXLSX = () => {
    exportRowsToExcel(filteredAnggotaList, allExportColumns, "ANGGOTA-KELUARGA-LENGKAP.xlsx");
    onNotify?.("Export XLSX Lengkap", `${filteredAnggotaList.length} baris (${allExportColumns.length} kolom) diekspor.`);
  };

  const handleExportCompleteCSV = () => {
    exportRowsToCSV(filteredAnggotaList, allExportColumns, "ANGGOTA-KELUARGA-LENGKAP.csv");
    onNotify?.("Export CSV Lengkap", `${filteredAnggotaList.length} baris (${allExportColumns.length} kolom) diekspor.`);
  };

  const handleExportCompletePDF = () => {
    const win = window.open("", "_blank", "width=1280,height=820");
    if (!win) {
      onNotify?.("Export Diblokir", "Izinkan pop-up browser untuk export PDF.");
      return;
    }
    const headHtml = `<th>NO</th>${allExportColumns.map((c) => `<th>${escapeHtml(c)}</th>`).join("")}`;
    const bodyHtml = filteredAnggotaList
      .map(
        (row, idx) => `
          <tr>
            <td>${idx + 1}</td>
            ${allExportColumns.map((c) => `<td>${escapeHtml(row[c] ?? "-")}</td>`).join("")}
          </tr>
        `
      )
      .join("");
    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Anggota Keluarga - Export Lengkap</title>
          <style>
            @page { size: landscape; margin: 8mm; }
            body { font-family: Arial, sans-serif; color: #0f172a; font-size: 8px; }
            h2 { margin: 0 0 3px; font-size: 13px; }
            p { margin: 0 0 8px; color: #475569; font-size: 8px; }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #cbd5e1; padding: 3px 4px; text-align: left; vertical-align: top; }
            th { background: #0f294a; color: #fff; text-transform: uppercase; }
            tr:nth-child(even) { background: #f8fafc; }
          </style>
        </head>
        <body>
          <h2>Data Anggota Keluarga (Export Lengkap: ${filteredAnggotaList.length} Data · ${allExportColumns.length} Kolom)</h2>
          <p>Dicetak: ${escapeHtml(getWitaNow())}</p>
          <table>
            <thead><tr>${headHtml}</tr></thead>
            <tbody>${bodyHtml || `<tr><td colspan="${allExportColumns.length + 1}">Tidak ada data</td></tr>`}</tbody>
          </table>
          <script>window.onload = () => { window.print(); };</script>
        </body>
      </html>
    `);
    win.document.close();
    onNotify?.("Export PDF Lengkap", `Menyiapkan ${filteredAnggotaList.length} baris untuk cetak PDF.`);
  };

  const editableFields = columns.filter(
    (c) => c !== "NO KK" && c !== "NIK" && c !== "NAMA"
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex flex-wrap items-center gap-2">
            <span>
              Data Anggota Keluarga ({filteredAnggotaList.length} / {anggotaList.length})
            </span>
            <button
              type="button"
              onClick={handleToggleAdminLock}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 border transition ${
                isAdminUnlocked
                  ? "bg-emerald-500/20 text-emerald-200 border-emerald-400/40 hover:bg-emerald-500/30"
                  : "bg-slate-900/80 text-amber-300 border-amber-400/40 hover:bg-slate-800"
              }`}
              title={
                isAdminUnlocked
                  ? "Klik untuk mengunci Admin"
                  : `Klik untuk buka Admin (kode ${ADMIN_UNLOCK_CODE})`
              }
            >
              {isAdminUnlocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              {isAdminUnlocked ? "Admin Aktif" : "Mode View (Admin)"}
            </button>
          </h2>
          <p className="text-xs text-blue-200/80">
            Urutan header: NO KK → NIK → NAMA · Dropdown dinamis dari ceklis header Data KPM · Export lengkap
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={openCreate}
            disabled={!isAdminUnlocked}
            className="btn-orange-gloss disabled:opacity-40 px-3.5 py-2 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <UserPlus className="w-4 h-4" /> Tambah Anggota
          </button>
          <button
            onClick={() => {
              if (!requireAdmin("mengatur ceklis dropdown")) return;
              setShowDropdownConfig((v) => !v);
            }}
            disabled={!isAdminUnlocked}
            className="glass-blue disabled:opacity-40 px-3.5 py-2 rounded-xl text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <SlidersHorizontal className="w-4 h-4 text-amber-300" /> Pilih Header Dropdown
          </button>
          <button
            onClick={() => setShowColMgr((v) => !v)}
            className="glass-blue px-3.5 py-2 rounded-xl text-blue-100 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Columns className="w-4 h-4 text-orange-400" /> Kelola Header
          </button>
          <button
            onClick={handleExportCompleteXLSX}
            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1"
            title="Export XLSX lengkap semua kolom"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> XLSX Lengkap
          </button>
          <button
            onClick={handleExportCompleteCSV}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-blue-300/20 text-blue-100 text-xs font-semibold inline-flex items-center gap-1"
            title="Export CSV lengkap semua kolom"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            onClick={handleExportCompletePDF}
            className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1"
            title="Export PDF lengkap semua kolom"
          >
            <Printer className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {/* Panel Ceklis Dinamis dari Header Data KPM */}
      {isAdminUnlocked && showDropdownConfig && (
        <div className="glass-blue p-3.5 rounded-2xl border border-amber-400/30 space-y-2">
          <div className="text-[11px] font-semibold text-amber-200">
            Ceklis header dari Data KPM untuk dropdown ({selectedDropdownHeaders.length} dipilih):
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
            {kpmHeaders.map((header) => {
              const active = selectedDropdownHeaders.includes(header);
              return (
                <button
                  key={header}
                  type="button"
                  onClick={() => toggleDropdownHeader(header)}
                  className={`px-2.5 py-1 rounded-xl text-[11px] border inline-flex items-center gap-1.5 transition ${
                    active
                      ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-100 font-semibold"
                      : "bg-slate-950/60 border-white/15 text-blue-200 hover:border-amber-400/40"
                  }`}
                >
                  {active ? (
                    <CheckSquare className="w-3.5 h-3.5 text-emerald-300" />
                  ) : (
                    <Square className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  <span>{header}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Pencarian Tabel Utama */}
      <div className="relative">
        <Search className="w-4 h-4 text-blue-200/70 absolute left-3 top-2.5" />
        <input
          value={tableSearch}
          onChange={(e) => setTableSearch(e.target.value)}
          placeholder="Cari anggota berdasarkan NO KK, NIK, NAMA, Nama Anggota, atau Komponen..."
          className="w-full pl-9 pr-3 py-2 rounded-xl glass-blue text-xs text-white focus:outline-none focus:border-orange-400"
        />
      </div>

      {/* Panel Kelola Header (Tambah, Edit/Rename, Hapus) */}
      {showColMgr && (
        <div className="glass-blue p-4 rounded-2xl space-y-3">
          <form onSubmit={addHeader} className="flex flex-col sm:flex-row gap-2">
            <input
              required
              disabled={!isAdminUnlocked}
              value={newCol}
              onChange={(e) => setNewCol(e.target.value)}
              placeholder="Tambah header baru (Admin)..."
              className="flex-1 px-3 py-2 rounded-xl bg-slate-950/70 border border-blue-300/25 text-xs text-white disabled:opacity-50"
            />
            <button
              disabled={!isAdminUnlocked}
              className="btn-orange-gloss disabled:opacity-40 px-4 py-2 rounded-xl text-xs font-semibold text-white"
            >
              Tambah Header
            </button>
          </form>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!renameTarget) return;
              renameHeader(renameTarget, renameVal);
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <select
              disabled={!isAdminUnlocked}
              value={renameTarget}
              onChange={(e) => {
                setRenameTarget(e.target.value);
                setRenameVal(e.target.value);
              }}
              className="px-3 py-2 rounded-xl bg-slate-950 border border-blue-300/25 text-xs text-white disabled:opacity-50"
            >
              <option value="">-- Pilih Header untuk Diedit --</option>
              {columns.map((c) => (
                <option key={c} value={c}>
                  Edit Header: {c}
                </option>
              ))}
            </select>
            <input
              disabled={!isAdminUnlocked || !renameTarget}
              value={renameVal}
              onChange={(e) => setRenameVal(e.target.value)}
              placeholder="Nama header baru..."
              className="flex-1 px-3 py-2 rounded-xl bg-slate-950/70 border border-blue-300/25 text-xs text-white disabled:opacity-50"
            />
            <button
              disabled={!isAdminUnlocked || !renameTarget}
              className="px-4 py-2 rounded-xl bg-blue-600 disabled:opacity-40 text-xs font-semibold text-white"
            >
              Simpan Edit Header
            </button>
          </form>

          <div className="flex flex-wrap gap-2">
            {columns.map((col) => (
              <div
                key={col}
                className="px-3 py-1.5 rounded-xl bg-slate-950/70 border border-blue-300/20 flex items-center gap-2 text-xs"
              >
                <span className="font-semibold text-orange-200">{col}</span>
                {isAdminUnlocked && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setRenameTarget(col);
                        setRenameVal(col);
                      }}
                      className="text-sky-300 hover:text-white"
                      title={`Edit header ${col}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {!PRIORITY_HEADERS.includes(col) && (
                      <button
                        type="button"
                        onClick={() => deleteHeader(col)}
                        className="text-rose-300 hover:text-white"
                        title={`Hapus header ${col}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tabel Utama */}
      <div className="glass-blue rounded-2xl overflow-hidden">
        <div className="overflow-x-auto max-h-[65vh]">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="sticky top-0 bg-[#0A244D] text-orange-200 uppercase text-[10px]">
              <tr>
                <th className="p-3 border-b border-blue-300/20">NO</th>
                {columns.map((col) => (
                  <th key={col} className="p-3 border-b border-blue-300/20 whitespace-nowrap">
                    {col}
                  </th>
                ))}
                <th className="p-3 border-b border-blue-300/20 sticky right-0 bg-[#0A244D]">
                  AKSI
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-blue-200/10">
              {filteredAnggotaList.map((row, i) => (
                <tr key={row.id} className="hover:bg-blue-500/15">
                  <td className="p-3 text-blue-200/70">{i + 1}</td>
                  {columns.map((col) => (
                    <td key={col} className="p-3 whitespace-nowrap text-blue-50/90">
                      {row[col] || "-"}
                    </td>
                  ))}
                  <td className="p-3 sticky right-0 bg-[#091D3D]/95 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => openEdit(row)}
                        disabled={!isAdminUnlocked}
                        className="p-1.5 rounded-lg bg-blue-500/25 hover:bg-blue-500/40 disabled:opacity-35 text-blue-200"
                        title={isAdminUnlocked ? "Edit" : "Terkunci (Mode View)"}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => deleteRow(row.id)}
                        disabled={!isAdminUnlocked}
                        className="p-1.5 rounded-lg bg-orange-500/20 hover:bg-orange-500/35 disabled:opacity-35 text-orange-300"
                        title={isAdminUnlocked ? "Hapus" : "Terkunci (Mode View)"}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredAnggotaList.length === 0 && (
                <tr>
                  <td colSpan={columns.length + 2} className="p-6 text-center text-blue-200/70">
                    {anggotaList.length === 0
                      ? "Belum ada data anggota keluarga."
                      : "Tidak ada data anggota yang cocok dengan pencarian."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Tambah (Batch) / Edit Anggota */}
      {modalOpen && isAdminUnlocked && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-blue w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl p-5 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-base font-bold text-white">
                {editingId
                  ? "Edit Anggota Keluarga"
                  : `Tambah Anggota Keluarga (${batchRows.length} baris)`}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-blue-200 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={saveRow} className="space-y-4">
              {/* Dropdown Dinamis Berdasarkan Ceklis Header Data KPM */}
              <div className="p-3.5 rounded-2xl bg-slate-950/60 border border-amber-400/30 space-y-2.5">
                <label className="block text-[10px] font-bold text-amber-300 uppercase tracking-wider">
                  Ceklis Header Data KPM untuk Tampilan Dropdown (NO KK → NIK → NAMA):
                </label>

                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pb-1">
                  {kpmHeaders.map((header) => {
                    const active = selectedDropdownHeaders.includes(header);
                    return (
                      <button
                        key={header}
                        type="button"
                        onClick={() => toggleDropdownHeader(header)}
                        className={`px-2 py-0.5 rounded-lg text-[10px] border inline-flex items-center gap-1 ${
                          active
                            ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200 font-semibold"
                            : "bg-slate-900 border-white/10 text-slate-300"
                        }`}
                      >
                        {active ? (
                          <CheckSquare className="w-3 h-3 text-emerald-300" />
                        ) : (
                          <Square className="w-3 h-3 text-slate-500" />
                        )}
                        <span>{header}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-blue-200/70 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={kpmSearchQuery}
                    onChange={(e) => setKpmSearchQuery(e.target.value)}
                    placeholder="Cari berdasarkan isi header apa saja di Data KPM (NO KK, NIK, Nama, dll.)..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-900 border border-blue-300/25 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <select
                  value={
                    kpmOptions.find(
                      (o) =>
                        o.nama === selectedKpmMeta.nama &&
                        (!selectedKpmMeta.noKK || o.noKK === selectedKpmMeta.noKK)
                    )?.id || ""
                  }
                  onChange={(e) => handleSelectKpm(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-blue-300/25 text-xs text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="">
                    -- Pilih Data ({filteredKpmOptions.length} hasil) --
                  </option>
                  {filteredKpmOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {editingId ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {columns.map((col) => (
                    <div key={col}>
                      <label className="block text-[10px] font-semibold text-orange-200 mb-1">
                        {col}
                      </label>
                      <input
                        value={formData[col] ?? ""}
                        onChange={(e) => setFormData({ ...formData, [col]: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950/70 border border-blue-300/25 text-xs text-white"
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-3">
                  {batchRows.map((row, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-2xl bg-slate-950/50 border border-white/10 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-sky-300">
                          Anggota #{idx + 1}
                          {selectedKpmMeta.noKK ? ` · KK: ${selectedKpmMeta.noKK}` : ""}
                          {selectedKpmMeta.nik ? ` · NIK: ${selectedKpmMeta.nik}` : ""}
                          {selectedKpmMeta.nama ? ` · ${selectedKpmMeta.nama}` : ""}
                        </span>
                        {batchRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeBatchRow(idx)}
                            className="text-[11px] text-rose-300 hover:text-rose-200 inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Hapus Baris
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {editableFields.map((col) => (
                          <div key={col}>
                            <label className="block text-[10px] font-semibold text-orange-200 mb-1">
                              {col}
                            </label>
                            <input
                              value={row[col] ?? ""}
                              onChange={(e) => updateBatchField(idx, col, e.target.value)}
                              className="w-full px-3 py-2 rounded-xl bg-slate-950/70 border border-blue-300/25 text-xs text-white"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={addBatchRow}
                    className="w-full py-2.5 rounded-xl border border-dashed border-sky-400/50 bg-sky-500/10 hover:bg-sky-500/20 text-sky-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" /> Tambah Baris Anggota Lainnya
                  </button>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-xs text-slate-200"
                >
                  Batal
                </button>
                <button className="btn-orange-gloss px-5 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  {editingId ? "Simpan Perubahan" : `Simpan ${batchRows.length} Anggota`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
