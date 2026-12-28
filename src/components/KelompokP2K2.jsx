import React, { useEffect, useMemo, useState } from "react";
import { ref, push, update, remove, onValue } from "firebase/database";
import * as XLSX from "xlsx";
import { db } from "../config/firebase";
import {
  Users,
  Plus,
  Trash2,
  Download,
  Printer,
  Search,
  CheckSquare,
  Square,
  MapPin,
  FolderPlus,
  X,
} from "lucide-react";

const decodeFbKey = (encodedKey = "") =>
  String(encodedKey)
    .replace(/__SLASH__/g, "/")
    .replace(/__DOT__/g, ".")
    .replace(/__HASH__/g, "#")
    .replace(/__DOLLAR__/g, "$")
    .replace(/__LBRACKET__/g, "[")
    .replace(/__RBRACKET__/g, "]")
    .replace(/%25/g, "%");

const flattenRow = (obj = {}, prefix = "") => {
  const out = {};
  if (!obj || typeof obj !== "object") return out;
  for (const [k, v] of Object.entries(obj)) {
    const dk = decodeFbKey(k);
    const key = prefix ? `${prefix}/${dk}` : dk;
    if (v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length > 0) {
      Object.assign(out, flattenRow(v, key));
    } else {
      out[key] = v ?? "";
    }
  }
  return out;
};

const formatRtRw = (item = {}) => {
  const direct = String(item["RT RW"] || item["RT/RW"] || item.rtRw || "").trim();
  if (direct) return direct.toUpperCase();
  const rt = String(item.RT || item.rt || "").trim();
  const rw = String(item.RW || item.rw || "").trim();
  if (rt || rw) return `RT ${rt || "00"} / RW ${rw || "00"}`;
  return "";
};

const formatAlamatLengkap = (alamat, rtRw) => {
  const a = String(alamat || "").trim().toUpperCase();
  const r = String(rtRw || "").trim().toUpperCase();
  if (!a && !r) return "-";
  if (a && r && !a.includes("RT")) return `${a} (${r})`;
  return a || r;
};

const normalizeKpmRows = (rawEntries) => {
  if (!rawEntries) return [];
  const list = Array.isArray(rawEntries)
    ? rawEntries.map((item, idx) => ({ id: item?.id ?? String(idx), ...flattenRow(item) }))
    : Object.entries(rawEntries).map(([id, item]) => ({ id, ...flattenRow(item) }));

  const seen = new Map();
  for (const item of list) {
    const nama = String(
      item.NAMA ||
        item["NAMA KEPALA KELUARGA"] ||
        item["NAMA PENGURUS"] ||
        item.kepalaKeluarga ||
        item.nama ||
        ""
    )
      .trim()
      .toUpperCase();
    const desa = String(
      item["DESA/KELURAHAN"] ||
        item["DESA / KELURAHAN"] ||
        item.desa ||
        item.kelurahan ||
        ""
    )
      .trim()
      .toUpperCase();
    const kecamatan = String(item.KECAMATAN || item.kecamatan || "").trim().toUpperCase();
    const nik = String(item.NIK || item.nik || "").trim();
    const alamat = String(item.ALAMAT || item.alamat || "").trim().toUpperCase();
    const rtRw = formatRtRw(item);

    if (!nama) continue;
    const key = nik ? `NIK:${nik}` : `ID:${item.id}`;
    if (!seen.has(key)) {
      seen.set(key, {
        id: String(item.id),
        nama,
        nik,
        desa,
        kecamatan,
        alamat,
        rtRw,
      });
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.nama.localeCompare(b.nama, "id"));
};

const escapeHtml = (val) =>
  String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export default function KelompokP2K2({ kpmList = [], onNotify }) {
  const [internalKpm, setInternalKpm] = useState([]);
  const [kelompokList, setKelompokList] = useState([]);
  const [selectedKelompokId, setSelectedKelompokId] = useState("");

  const [newKelompok, setNewKelompok] = useState({
    namaKelompok: "",
    kecamatan: "",
    desa: "",
    materi: "",
    tanggal: "",
  });

  const [searchMember, setSearchMember] = useState("");
  const [filterDesaMember, setFilterDesaMember] = useState("SEMUA");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const kpmRef = ref(db, "kpm");
    const unsubKpm = onValue(kpmRef, (snap) => {
      setInternalKpm(normalizeKpmRows(snap.val()));
    });

    const kelRef = ref(db, "kelompok_p2k2");
    const unsubKel = onValue(kelRef, (snap) => {
      const val = snap.val() || {};
      const arr = Object.entries(val).map(([id, v]) => ({
        id,
        ...(v && typeof v === "object" ? v : {}),
        memberIds: Array.isArray(v?.memberIds) ? v.memberIds.map(String) : [],
      }));
      arr.sort((a, b) => String(a.namaKelompok || "").localeCompare(String(b.namaKelompok || ""), "id"));
      setKelompokList(arr);
      setSelectedKelompokId((prev) => {
        if (prev && arr.some((x) => x.id === prev)) return prev;
        return arr[0]?.id || "";
      });
    });

    return () => {
      unsubKpm();
      unsubKel();
    };
  }, []);

  const dataKpm = useMemo(() => {
    if (Array.isArray(kpmList) && kpmList.length > 0) {
      return normalizeKpmRows(kpmList);
    }
    return internalKpm;
  }, [kpmList, internalKpm]);

  const desaOptions = useMemo(() => {
    const setD = new Set(dataKpm.map((k) => k.desa).filter(Boolean));
    return Array.from(setD).sort((a, b) => a.localeCompare(b, "id"));
  }, [dataKpm]);

  const activeKelompok = useMemo(
    () => kelompokList.find((k) => k.id === selectedKelompokId) || null,
    [kelompokList, selectedKelompokId]
  );

  const memberSet = useMemo(
    () => new Set((activeKelompok?.memberIds || []).map(String)),
    [activeKelompok]
  );

  const membersInActive = useMemo(
    () => dataKpm.filter((k) => memberSet.has(String(k.id))),
    [dataKpm, memberSet]
  );

  const filteredCandidates = useMemo(() => {
    const q = searchMember.trim().toLowerCase();
    return dataKpm.filter((k) => {
      const okDesa = filterDesaMember === "SEMUA" || k.desa === filterDesaMember;
      const hay = `${k.nama} ${k.nik} ${k.desa} ${k.kecamatan} ${k.alamat} ${k.rtRw}`.toLowerCase();
      return okDesa && (!q || hay.includes(q));
    });
  }, [dataKpm, filterDesaMember, searchMember]);

  const handleCreateKelompok = async (e) => {
    e.preventDefault();
    const namaKelompok = newKelompok.namaKelompok.trim().toUpperCase();
    if (!namaKelompok) return;

    const desa = (newKelompok.desa || filterDesaMember || "").trim().toUpperCase();
    const kec =
      (newKelompok.kecamatan ||
        dataKpm.find((k) => k.desa === desa)?.kecamatan ||
        "")
        .trim()
        .toUpperCase();

    setSaving(true);
    try {
      const created = await push(ref(db, "kelompok_p2k2"), {
        namaKelompok,
        kecamatan: kec,
        desa: desa === "SEMUA" ? "" : desa,
        materi: newKelompok.materi.trim(),
        tanggal: newKelompok.tanggal.trim(),
        memberIds: [],
        createdAt: Date.now(),
      });
      setSelectedKelompokId(created.key);
      setNewKelompok((prev) => ({ ...prev, namaKelompok: "", materi: "" }));
      onNotify?.("Kelompok Dibuat", `Kelompok P2K2 "${namaKelompok}" berhasil ditambahkan.`);
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateMeta = async (field, value) => {
    if (!activeKelompok) return;
    await update(ref(db, `kelompok_p2k2/${activeKelompok.id}`), {
      [field]: value,
      updatedAt: Date.now(),
    });
  };

  const toggleMember = async (kpmId) => {
    if (!activeKelompok) return;
    const idStr = String(kpmId);
    const nextSet = new Set(memberSet);
    if (nextSet.has(idStr)) nextSet.delete(idStr);
    else nextSet.add(idStr);

    await update(ref(db, `kelompok_p2k2/${activeKelompok.id}`), {
      memberIds: Array.from(nextSet),
      updatedAt: Date.now(),
    });
  };

  const handleAddFilteredToKelompok = async () => {
    if (!activeKelompok) return;
    const nextSet = new Set(memberSet);
    filteredCandidates.forEach((k) => nextSet.add(String(k.id)));
    await update(ref(db, `kelompok_p2k2/${activeKelompok.id}`), {
      memberIds: Array.from(nextSet),
      updatedAt: Date.now(),
    });
    onNotify?.("Anggota Ditambahkan", `${filteredCandidates.length} KPM dimasukkan ke ${activeKelompok.namaKelompok}.`);
  };

  const handleDeleteKelompok = async (id, nama) => {
    if (!window.confirm(`Hapus kelompok P2K2 "${nama}"?`)) return;
    await remove(ref(db, `kelompok_p2k2/${id}`));
    onNotify?.("Kelompok Dihapus", `Kelompok "${nama}" dihapus.`);
  };

  // Export Excel (.xlsx) sesuai format template P2K2 (zigzag TTD 1 - 2 - 3)
  const handleDownloadExcel = () => {
    if (!activeKelompok) return;
    const tahun = String(activeKelompok.tanggal || new Date().getFullYear()).slice(0, 4);
    const kec = activeKelompok.kecamatan || membersInActive[0]?.kecamatan || "";
    const desa = activeKelompok.desa || membersInActive[0]?.desa || "";

    const sheetRows = [
      [`DAFTAR HADIR PERTEMUAN PENINGKATAN KEMAMPUAN KELUARGA (P2K2) TAHUN ${tahun}`],
      ["KECAMATAN", ":", kec],
      ["KELOMPOK", ":", activeKelompok.namaKelompok],
      ["DESA/KELURAHAN", ":", desa],
      ["MATERI", ":", activeKelompok.materi || ""],
      ["TANGGAL", ":", activeKelompok.tanggal || ""],
      [],
      ["NO", "NAMA PENGURUS", "NIK_KTP", "ALAMAT", "TTD", ""],
    ];

    membersInActive.forEach((m, idx) => {
      const no = idx + 1;
      const isOdd = no % 2 === 1;
      sheetRows.push([
        no,
        m.nama,
        m.nik || "-",
        formatAlamatLengkap(m.alamat, m.rtRw),
        isOdd ? no : "",
        isOdd ? "" : no,
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(sheetRows);
    ws["!cols"] = [
      { wch: 6 },
      { wch: 30 },
      { wch: 20 },
      { wch: 36 },
      { wch: 10 },
      { wch: 10 },
    ];
    ws["!merges"] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 5 } },
      { s: { r: 7, c: 4 }, e: { r: 7, c: 5 } },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, activeKelompok.namaKelompok.slice(0, 31) || "P2K2");
    const safeName = activeKelompok.namaKelompok.replace(/[^A-Za-z0-9_-]+/g, "_");
    XLSX.writeFile(wb, `Daftar_Hadir_P2K2_${safeName}.xlsx`);
  };

  const handlePrintFormat = () => {
    if (!activeKelompok) return;
    const tahun = String(activeKelompok.tanggal || new Date().getFullYear()).slice(0, 4);
    const kec = activeKelompok.kecamatan || membersInActive[0]?.kecamatan || "-";
    const desa = activeKelompok.desa || membersInActive[0]?.desa || "-";

    const bodyHtml =
      membersInActive.length > 0
        ? membersInActive
            .map((m, idx) => {
              const no = idx + 1;
              const isOdd = no % 2 === 1;
              return `
              <tr>
                <td style="text-align:center;">${no}</td>
                <td>${escapeHtml(m.nama)}</td>
                <td>${escapeHtml(m.nik || "-")}</td>
                <td>${escapeHtml(formatAlamatLengkap(m.alamat, m.rtRw))}</td>
                <td style="text-align:left;width:52px;">${isOdd ? no : ""}</td>
                <td style="text-align:right;width:52px;">${isOdd ? "" : no}</td>
              </tr>`;
            })
            .join("")
        : `<tr><td colspan="6" style="text-align:center;">Belum ada anggota di kelompok ini.</td></tr>`;

    const win = window.open("", "_blank", "width=980,height=780");
    if (!win) return;
    win.document.write(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Daftar Hadir P2K2 - ${escapeHtml(activeKelompok.namaKelompok)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm 12mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111827; font-size: 11.5px; }
    h2 { font-size: 14px; font-weight: 800; margin: 0 0 10px; text-transform: uppercase; }
    table.meta { border-collapse: collapse; margin-bottom: 12px; font-size: 12px; font-weight: 700; }
    table.meta td { padding: 2px 6px 2px 0; }
    table.grid { width: 100%; border-collapse: collapse; font-size: 11px; }
    table.grid th, table.grid td { border: 1px solid #111827; padding: 6px 7px; }
    table.grid th { background: #f3f4f6; text-align: center; }
  </style>
</head>
<body>
  <h2>DAFTAR HADIR PERTEMUAN PENINGKATAN KEMAMPUAN KELUARGA (P2K2) TAHUN ${escapeHtml(tahun)}</h2>
  <table class="meta">
    <tr><td>KECAMATAN</td><td>:</td><td>${escapeHtml(kec)}</td></tr>
    <tr><td>KELOMPOK</td><td>:</td><td>${escapeHtml(activeKelompok.namaKelompok)}</td></tr>
    <tr><td>DESA/KELURAHAN</td><td>:</td><td>${escapeHtml(desa)}</td></tr>
    <tr><td>MATERI</td><td>:</td><td>${escapeHtml(activeKelompok.materi || "-")}</td></tr>
    <tr><td>TANGGAL</td><td>:</td><td>${escapeHtml(activeKelompok.tanggal || "-")}</td></tr>
  </table>
  <table class="grid">
    <thead>
      <tr>
        <th style="width:45px;">NO</th>
        <th>NAMA PENGURUS</th>
        <th style="width:155px;">NIK_KTP</th>
        <th>ALAMAT</th>
        <th colspan="2" style="width:104px;">TTD</th>
      </tr>
    </thead>
    <tbody>${bodyHtml}</tbody>
  </table>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
    win.document.close();
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* Header & Buat Kelompok */}
      <form
        onSubmit={handleCreateKelompok}
        className="p-4 sm:p-5 rounded-2xl bg-slate-900/90 border border-cyan-400/25 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-white">Kelompok P2K2</h2>
            <p className="text-xs text-cyan-300">
              Sumber data: {dataKpm.length} KPM · {kelompokList.length} Kelompok
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
          <input
            required
            placeholder="Nama Kelompok (mis: KUPANG 1)"
            value={newKelompok.namaKelompok}
            onChange={(e) => setNewKelompok({ ...newKelompok, namaKelompok: e.target.value })}
            className="min-h-[46px] px-3.5 py-2 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
          />
          <input
            placeholder="Kecamatan"
            value={newKelompok.kecamatan}
            onChange={(e) => setNewKelompok({ ...newKelompok, kecamatan: e.target.value })}
            className="min-h-[46px] px-3.5 py-2 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
          />
          <select
            value={newKelompok.desa}
            onChange={(e) => setNewKelompok({ ...newKelompok, desa: e.target.value })}
            className="min-h-[46px] px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
          >
            <option value="">-- Desa/Kelurahan --</option>
            {desaOptions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <input
            placeholder="Materi (opsional)"
            value={newKelompok.materi}
            onChange={(e) => setNewKelompok({ ...newKelompok, materi: e.target.value })}
            className="min-h-[46px] px-3.5 py-2 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
          />
          <button
            disabled={saving}
            className="min-h-[46px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-1.5"
          >
            <FolderPlus className="w-4 h-4" /> Tambah Kelompok
          </button>
        </div>
      </form>

      {/* Daftar Chip Kelompok */}
      <div className="flex flex-wrap gap-2">
        {kelompokList.map((k) => {
          const active = k.id === selectedKelompokId;
          return (
            <div
              key={k.id}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs sm:text-sm font-bold ${
                active
                  ? "bg-cyan-400 text-slate-950 border-cyan-300"
                  : "bg-slate-900 text-blue-100 border-white/15"
              }`}
            >
              <button
                type="button"
                onClick={() => setSelectedKelompokId(k.id)}
                className="inline-flex items-center gap-1.5"
              >
                <Users className="w-4 h-4" />
                <span>{k.namaKelompok}</span>
                <span className="opacity-75">({k.memberIds?.length || 0})</span>
              </button>
              <button
                type="button"
                onClick={() => handleDeleteKelompok(k.id, k.namaKelompok)}
                className="ml-1 opacity-75 hover:opacity-100"
                title="Hapus kelompok"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Editor & Download Format P2K2 */}
      {activeKelompok && (
        <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/90 border border-cyan-400/25 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-white">
                {activeKelompok.namaKelompok} ({membersInActive.length} Anggota)
              </h3>
              <p className="text-xs text-slate-300">
                Format Excel &amp; Print: KECAMATAN · KELOMPOK · DESA/KELURAHAN · MATERI · TANGGAL · TTD Zigzag
              </p>
            </div>

            <div className="grid grid-cols-2 sm:flex gap-2">
              <button
                type="button"
                onClick={handleDownloadExcel}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" /> Download Excel
              </button>
              <button
                type="button"
                onClick={handlePrintFormat}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Printer className="w-4 h-4" /> Print
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              placeholder="KECAMATAN"
              value={activeKelompok.kecamatan || ""}
              onChange={(e) => handleUpdateMeta("kecamatan", e.target.value.toUpperCase())}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
            />
            <input
              placeholder="DESA/KELURAHAN"
              value={activeKelompok.desa || ""}
              onChange={(e) => handleUpdateMeta("desa", e.target.value.toUpperCase())}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
            />
            <input
              placeholder="MATERI"
              value={activeKelompok.materi || ""}
              onChange={(e) => handleUpdateMeta("materi", e.target.value)}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
            />
            <input
              type="date"
              value={activeKelompok.tanggal || ""}
              onChange={(e) => handleUpdateMeta("tanggal", e.target.value)}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="relative sm:col-span-2">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                value={searchMember}
                onChange={(e) => setSearchMember(e.target.value)}
                placeholder="Cari nama pengurus, NIK, alamat, atau RT/RW di Data KPM..."
                className="w-full min-h-[44px] pl-10 pr-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
              />
            </div>
            <select
              value={filterDesaMember}
              onChange={(e) => setFilterDesaMember(e.target.value)}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
            >
              <option value="SEMUA">Semua Desa/Kelurahan</option>
              {desaOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleAddFilteredToKelompok}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Masukkan Hasil Filter ({filteredCandidates.length})
            </button>
          </div>

          <div className="max-h-[440px] overflow-y-auto space-y-2 pr-0.5">
            {filteredCandidates.map((k, idx) => {
              const checked = memberSet.has(String(k.id));
              return (
                <label
                  key={k.id}
                  className={`p-3 rounded-xl border flex items-start gap-3 cursor-pointer min-h-[54px] ${
                    checked
                      ? "bg-emerald-950/35 border-emerald-400/50"
                      : "bg-slate-950/80 border-white/10"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleMember(k.id)}
                    className="w-5 h-5 mt-0.5 accent-emerald-400 rounded shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-white">
                        {idx + 1}. {k.nama}
                      </span>
                      {checked && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold inline-flex items-center gap-1">
                          <CheckSquare className="w-3 h-3" /> Terdaftar
                        </span>
                      )}
                      {!checked && <Square className="w-3.5 h-3.5 text-slate-500" />}
                    </div>
                    <div className="text-xs text-cyan-200/90 mt-0.5 flex items-start gap-1">
                      <MapPin className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                      <span>
                        {k.desa || "-"} · {formatAlamatLengkap(k.alamat, k.rtRw)}
                      </span>
                    </div>
                    {k.nik && <div className="text-[11px] text-slate-400">NIK: {k.nik}</div>}
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
