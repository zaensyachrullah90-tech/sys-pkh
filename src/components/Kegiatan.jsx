import React, { useEffect, useMemo, useState } from "react";
import { ref, push, remove, onValue } from "firebase/database";
import { db } from "../config/firebase";
import {
  CalendarPlus,
  Trash2,
  Users,
  CheckSquare,
  Search,
  Printer,
  RotateCcw,
} from "lucide-react";

const getLocalDateWITA = () => {
  const now = new Date(Date.now() + 8 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
};

const getWitaTimestampText = () => {
  const now = new Date(Date.now() + 8 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(now.getUTCDate())}/${pad(now.getUTCMonth() + 1)}/${now.getUTCFullYear()} ${pad(
    now.getUTCHours()
  )}:${pad(now.getUTCMinutes())} WITA`;
};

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

const escapeHtml = (val) =>
  String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const normalizeKpm = (rawEntries) => {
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
        item.nama ||
        item.namaKpm ||
        item.nama_kpm ||
        item.kepalaKeluarga ||
        ""
    )
      .trim()
      .toUpperCase();

    const desa = String(
      item["DESA/KELURAHAN"] ||
        item["DESA / KELURAHAN"] ||
        item.desa ||
        item.kelurahan ||
        item.namaDesa ||
        item.wilayah ||
        ""
    )
      .trim()
      .toUpperCase();

    const kecamatan = String(item.KECAMATAN || item.kecamatan || "")
      .trim()
      .toUpperCase();
    const kabupaten = String(item.KABUPATEN || item.kabupaten || "")
      .trim()
      .toUpperCase();
    const nik = String(item.NIK || item.nik || "").trim();
    const noKK = String(item["NO KK"] || item.noKK || item.no_kk || "").trim();

    if (!nama || !desa) continue;

    const dedupKey = nik ? `NIK:${nik}` : `ID:${item.id}`;
    if (!seen.has(dedupKey)) {
      seen.set(dedupKey, {
        id: String(item.id),
        nama,
        desa,
        kecamatan,
        kabupaten,
        nik,
        noKK,
      });
    }
  }

  return Array.from(seen.values());
};

export default function Kegiatan({
  kegiatanList = [],
  kpmList = null,
  instansiHeader = "PROGRAM KELUARGA HARAPAN (PKH)",
  subInstansiHeader = "DINAS SOSIAL KABUPATEN TAPIN — KALIMANTAN SELATAN",
  penandatangan = "Ketua Tim / Pendamping Sosial PKH",
}) {
  const [internalKpm, setInternalKpm] = useState([]);
  const [searchNama, setSearchNama] = useState("");
  const [saving, setSaving] = useState(false);

  const today = getLocalDateWITA();
  const [form, setForm] = useState({
    judul: "",
    tanggal: today,
    bulan: today.slice(0, 7),
    desa: "",
    keterangan: "",
  });

  // { [kpmId]: { hadir: boolean, keterangan: "" | "Izin" | "Sakit" | "Alfa" } }
  const [absensiMap, setAbsensiMap] = useState({});

  useEffect(() => {
    const kpmRef = ref(db, "kpm");
    const unsub = onValue(kpmRef, (snap) => {
      setInternalKpm(normalizeKpm(snap.val()));
    });
    return () => unsub();
  }, []);

  const dataKpm = useMemo(() => {
    if (Array.isArray(kpmList) && kpmList.length > 0) {
      return normalizeKpm(kpmList);
    }
    return internalKpm;
  }, [kpmList, internalKpm]);

  const desaOptions = useMemo(() => {
    const setDesa = new Set(dataKpm.map((k) => k.desa));
    return Array.from(setDesa).sort((a, b) => a.localeCompare(b, "id"));
  }, [dataKpm]);

  const kpmByDesa = useMemo(() => {
    if (!form.desa) return [];
    return dataKpm
      .filter((k) => k.desa === form.desa)
      .sort((a, b) => a.nama.localeCompare(b.nama, "id"));
  }, [dataKpm, form.desa]);

  // Sinkronkan otomatis saat ada penambahan/perubahan KPM di desa terpilih
  useEffect(() => {
    if (!form.desa) return;
    setAbsensiMap((prev) => {
      const next = {};
      let changed = false;
      const currentIds = new Set(kpmByDesa.map((k) => k.id));

      kpmByDesa.forEach((k) => {
        if (prev[k.id]) {
          next[k.id] = prev[k.id];
        } else {
          next[k.id] = { hadir: true, keterangan: "" };
          changed = true;
        }
      });

      Object.keys(prev).forEach((id) => {
        if (!currentIds.has(id)) changed = true;
      });

      return changed ? next : prev;
    });
  }, [form.desa, kpmByDesa]);

  const filteredKpm = useMemo(() => {
    const q = searchNama.trim().toLowerCase();
    if (!q) return kpmByDesa;
    return kpmByDesa.filter(
      (k) =>
        k.nama.toLowerCase().includes(q) ||
        k.nik.toLowerCase().includes(q) ||
        k.noKK.toLowerCase().includes(q)
    );
  }, [kpmByDesa, searchNama]);

  const handleSelectDesa = (desa) => {
    setForm((prev) => ({ ...prev, desa }));
    setSearchNama("");
  };

  const toggleHadir = (kpmId) => {
    setAbsensiMap((prev) => {
      const current = prev[kpmId] || { hadir: true, keterangan: "" };
      const nextHadir = !current.hadir;
      return {
        ...prev,
        [kpmId]: {
          hadir: nextHadir,
          keterangan: nextHadir ? "" : current.keterangan || "Alfa",
        },
      };
    });
  };

  const setAlasanTidakHadir = (kpmId, keterangan) => {
    setAbsensiMap((prev) => ({
      ...prev,
      [kpmId]: { hadir: false, keterangan },
    }));
  };

  const setSemuaHadir = (hadir) => {
    const next = {};
    kpmByDesa.forEach((k) => {
      next[k.id] = hadir
        ? { hadir: true, keterangan: "" }
        : { hadir: false, keterangan: "Alfa" };
    });
    setAbsensiMap(next);
  };

  const rekap = useMemo(() => {
    let hadir = 0;
    let izin = 0;
    let sakit = 0;
    let alfa = 0;

    kpmByDesa.forEach((k) => {
      const st = absensiMap[k.id] || { hadir: true, keterangan: "" };
      if (st.hadir) hadir += 1;
      else if (st.keterangan === "Izin") izin += 1;
      else if (st.keterangan === "Sakit") sakit += 1;
      else alfa += 1;
    });

    return { hadir, izin, sakit, alfa, total: kpmByDesa.length };
  }, [kpmByDesa, absensiMap]);

  const handlePrintLaporanResmi = (item) => {
    const daftar = Array.isArray(item.daftarHadir) ? item.daftarHadir : [];
    const rk = item.rekapAbsensi || {
      hadir: daftar.filter((d) => d.status === "Hadir").length,
      izin: daftar.filter((d) => d.keterangan === "Izin").length,
      sakit: daftar.filter((d) => d.keterangan === "Sakit").length,
      alfa: daftar.filter((d) => d.status !== "Hadir" && d.keterangan !== "Izin" && d.keterangan !== "Sakit").length,
      total: daftar.length,
    };

    const rowsHtml =
      daftar.length > 0
        ? daftar
            .map(
              (d, idx) => `
              <tr>
                <td style="text-align:center;">${idx + 1}</td>
                <td>${escapeHtml(d.nama || "-")}</td>
                <td>${escapeHtml(d.nik || "-")}</td>
                <td style="text-align:center;">${escapeHtml(d.status || "Hadir")}</td>
                <td style="text-align:center;">${escapeHtml(d.keterangan || "-")}</td>
                <td style="text-align:center;">${d.status === "Hadir" ? "✓" : ""}</td>
              </tr>`
            )
            .join("")
        : `<tr><td colspan="6" style="text-align:center;">Tidak ada rincian daftar hadir.</td></tr>`;

    const win = window.open("", "_blank", "width=960,height=760");
    if (!win) return;

    win.document.write(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Laporan Resmi Kegiatan & Daftar Hadir KPM</title>
  <style>
    @page { size: A4 portrait; margin: 16mm 14mm; }
    * { box-sizing: border-box; }
    body { font-family: "Times New Roman", Times, serif; color: #111827; font-size: 12px; line-height: 1.45; }
    .kop { text-align: center; border-bottom: 3px solid #111827; padding-bottom: 8px; margin-bottom: 14px; }
    .kop h1 { font-size: 16px; margin: 0; letter-spacing: 0.5px; text-transform: uppercase; }
    .kop h2 { font-size: 13px; margin: 2px 0 0; font-weight: 700; text-transform: uppercase; }
    .kop p { font-size: 11px; margin: 2px 0 0; }
    .judul-lap { text-align: center; font-size: 14px; font-weight: 700; text-decoration: underline; margin: 10px 0 12px; text-transform: uppercase; }
    .meta { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 12px; }
    .meta td { padding: 2px 4px; vertical-align: top; }
    .meta td.lbl { width: 150px; font-weight: 700; }
    .rekap { display: flex; gap: 12px; margin: 8px 0 12px; font-size: 11.5px; }
    .rekap div { border: 1px solid #374151; padding: 4px 8px; border-radius: 2px; }
    table.data { width: 100%; border-collapse: collapse; font-size: 11px; }
    table.data th, table.data td { border: 1px solid #111827; padding: 5px 6px; }
    table.data th { background: #f3f4f6; text-align: center; font-weight: 700; }
    .ttd-wrap { display: flex; justify-content: flex-end; margin-top: 28px; }
    .ttd-box { width: 250px; text-align: center; font-size: 12px; }
    .ttd-space { height: 64px; }
    .footer-note { margin-top: 16px; font-size: 10px; color: #4b5563; border-top: 1px dashed #9ca3af; padding-top: 6px; }
  </style>
</head>
<body>
  <div class="kop">
    <h1>${escapeHtml(instansiHeader)}</h1>
    <h2>${escapeHtml(subInstansiHeader)}</h2>
    <p>Berita Acara &amp; Daftar Hadir Keluarga Penerima Manfaat (KPM)</p>
  </div>

  <div class="judul-lap">Laporan Kegiatan &amp; Daftar Hadir KPM</div>

  <table class="meta">
    <tr><td class="lbl">Nama Kegiatan</td><td>: ${escapeHtml(item.judul || "-")}</td></tr>
    <tr><td class="lbl">Hari / Tanggal</td><td>: ${escapeHtml(item.tanggal || "-")} (Periode: ${escapeHtml(item.bulan || "-")})</td></tr>
    <tr><td class="lbl">Desa / Kelurahan</td><td>: ${escapeHtml(item.desa || item.lokasi || "-")}</td></tr>
    <tr><td class="lbl">Catatan / Output</td><td>: ${escapeHtml(item.keterangan || "-")}</td></tr>
  </table>

  <div class="rekap">
    <div><strong>Total KPM:</strong> ${rk.total ?? daftar.length}</div>
    <div><strong>Hadir:</strong> ${rk.hadir ?? 0}</div>
    <div><strong>Izin:</strong> ${rk.izin ?? 0}</div>
    <div><strong>Sakit:</strong> ${rk.sakit ?? 0}</div>
    <div><strong>Alfa:</strong> ${rk.alfa ?? 0}</div>
  </div>

  <table class="data">
    <thead>
      <tr>
        <th style="width:42px;">No</th>
        <th>Nama KPM</th>
        <th style="width:140px;">NIK</th>
        <th style="width:95px;">Status</th>
        <th style="width:85px;">Keterangan</th>
        <th style="width:65px;">Paraf</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div class="ttd-wrap">
    <div class="ttd-box">
      <div>Dicetak: ${escapeHtml(getWitaTimestampText())}</div>
      <div>Mengetahui / Pelaksana,</div>
      <div class="ttd-space"></div>
      <div style="font-weight:700; text-decoration:underline;">${escapeHtml(penandatangan)}</div>
    </div>
  </div>

  <div class="footer-note">
    Dokumen resmi dihasilkan dari sistem pendampingan KPM berdasarkan data Desa/Kelurahan tersinkronisasi.
  </div>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
    win.document.close();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.desa) return;

    setSaving(true);
    try {
      const daftarHadir = kpmByDesa.map((k) => {
        const st = absensiMap[k.id] || { hadir: true, keterangan: "" };
        return {
          kpmId: k.id,
          nama: k.nama,
          nik: k.nik || "",
          desa: k.desa,
          status: st.hadir ? "Hadir" : "Tidak Hadir",
          keterangan: st.hadir ? "-" : st.keterangan || "Alfa",
        };
      });

      await push(ref(db, "kegiatan"), {
        judul: form.judul.trim(),
        tanggal: form.tanggal,
        bulan: form.bulan,
        lokasi: form.desa,
        desa: form.desa,
        kecamatan: kpmByDesa[0]?.kecamatan || "",
        kabupaten: kpmByDesa[0]?.kabupaten || "",
        jumlahHadir: rekap.hadir,
        rekapAbsensi: rekap,
        daftarHadir,
        keterangan: form.keterangan.trim(),
        createdAt: Date.now(),
      });

      setForm((prev) => ({ ...prev, judul: "", keterangan: "" }));
      handleSelectDesa(form.desa);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-white">Log Kegiatan &amp; Daftar Hadir KPM</h2>
        <span className="text-[11px] text-cyan-300">
          Sumber KPM: {dataKpm.length} data · {desaOptions.length} Desa/Kelurahan
        </span>
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-4 rounded-xl bg-white/10 border border-white/10 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            required
            placeholder="Nama Kegiatan (mis: P2K2 / Verkom)"
            value={form.judul}
            onChange={(e) => setForm({ ...form, judul: e.target.value })}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white"
          />
          <input
            type="date"
            required
            value={form.tanggal}
            onChange={(e) =>
              setForm({
                ...form,
                tanggal: e.target.value,
                bulan: e.target.value.slice(0, 7),
              })
            }
            className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white"
          />
          <select
            required
            value={form.desa}
            onChange={(e) => handleSelectDesa(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white"
          >
            <option value="">-- Pilih Desa / Kelurahan (Otomatis) --</option>
            {desaOptions.map((desa) => (
              <option key={desa} value={desa}>
                {desa}
              </option>
            ))}
          </select>
        </div>

        {form.desa && (
          <div className="p-3 rounded-xl bg-slate-950/60 border border-white/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-white font-semibold">
                <Users className="w-4 h-4 text-amber-400" />
                Daftar KPM Desa/Kelurahan {form.desa} ({rekap.total} orang)
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setSemuaHadir(true)}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                >
                  Semua Hadir
                </button>
                <button
                  type="button"
                  onClick={() => setSemuaHadir(false)}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-400/30 inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" /> Reset Tidak Hadir
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300">
                Hadir: {rekap.hadir}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-300">
                Izin: {rekap.izin}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300">
                Sakit: {rekap.sakit}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-300">
                Alfa: {rekap.alfa}
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Cari nama, NIK, atau NO KK..."
                value={searchNama}
                onChange={(e) => setSearchNama(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-xs text-white"
              />
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-white/10 rounded-lg border border-white/10">
              {filteredKpm.length === 0 ? (
                <p className="p-3 text-xs text-slate-400">Tidak ada data KPM yang cocok.</p>
              ) : (
                filteredKpm.map((kpm, idx) => {
                  const st = absensiMap[kpm.id] || { hadir: true, keterangan: "" };
                  return (
                    <div
                      key={kpm.id}
                      className="p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-900/60"
                    >
                      <label className="flex items-center gap-2.5 cursor-pointer text-xs text-white">
                        <input
                          type="checkbox"
                          checked={st.hadir}
                          onChange={() => toggleHadir(kpm.id)}
                          className="w-4 h-4 accent-emerald-400 rounded"
                        />
                        <CheckSquare className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="font-medium">
                          {idx + 1}. {kpm.nama}
                        </span>
                        {kpm.nik && (
                          <span className="text-[10px] text-slate-400">({kpm.nik})</span>
                        )}
                      </label>

                      {!st.hadir ? (
                        <div className="flex items-center gap-2 pl-6 sm:pl-0">
                          <span className="text-[11px] text-rose-300">Tidak Hadir:</span>
                          <select
                            value={st.keterangan || "Alfa"}
                            onChange={(e) => setAlasanTidakHadir(kpm.id, e.target.value)}
                            className="px-2.5 py-1 rounded-lg bg-slate-950 border border-rose-400/40 text-xs text-white"
                          >
                            <option value="Izin">Izin</option>
                            <option value="Sakit">Sakit</option>
                            <option value="Alfa">Alfa</option>
                          </select>
                        </div>
                      ) : (
                        <span className="text-[11px] text-emerald-300 pl-6 sm:pl-0">Hadir</span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            placeholder="Catatan / Output kegiatan"
            value={form.keterangan}
            onChange={(e) => setForm({ ...form, keterangan: e.target.value })}
            className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white"
          />
          <button
            disabled={saving || !form.desa}
            className="py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5"
          >
            <CalendarPlus className="w-4 h-4" />
            {saving ? "Menyimpan..." : "Simpan Kegiatan & Absen"}
          </button>
        </div>
      </form>

      <div className="space-y-2">
        {kegiatanList.map((item) => (
          <div
            key={item.id}
            className="p-3.5 rounded-xl bg-white/5 border border-white/10 flex flex-wrap justify-between items-start gap-2"
          >
            <div className="space-y-1 min-w-0">
              <p className="text-sm font-semibold text-white">{item.judul}</p>
              <p className="text-[11px] text-slate-300">
                {item.tanggal} · {item.desa || item.lokasi} · Hadir: {item.jumlahHadir || 0} org
                {item.rekapAbsensi && (
                  <>
                    {" "}
                    (Izin: {item.rekapAbsensi.izin || 0}, Sakit: {item.rekapAbsensi.sakit || 0},
                    Alfa: {item.rekapAbsensi.alfa || 0})
                  </>
                )}
              </p>
              {item.keterangan && (
                <p className="text-[11px] text-amber-300">{item.keterangan}</p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handlePrintLaporanResmi(item)}
                className="px-2.5 py-1 rounded-lg bg-emerald-600/85 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                title="Cetak laporan resmi"
              >
                <Printer className="w-3.5 h-3.5" /> Print Laporan
              </button>
              <span className="text-[10px] px-2.5 py-1 rounded-full bg-white/10 text-slate-300">
                {item.bulan}
              </span>
              <button
                type="button"
                onClick={() => remove(ref(db, `kegiatan/${item.id}`))}
                className="text-red-300 p-1"
                title="Hapus kegiatan"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
