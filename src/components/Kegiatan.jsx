import React, { useEffect, useMemo, useState } from "react";
import { ref, push, update, remove, onValue } from "firebase/database";
import { db } from "../config/firebase";
import {
  CalendarPlus,
  Trash2,
  Pencil,
  Users,
  CheckSquare,
  Search,
  Printer,
  RotateCcw,
  Clock,
  Calendar,
  BookOpen,
  UserCheck,
  BarChart3,
  ListChecks,
  X,
  Save,
  Download,
} from "lucide-react";

const MONTHS = [
  { key: "01", label: "Jan" },
  { key: "02", label: "Feb" },
  { key: "03", label: "Mar" },
  { key: "04", label: "Apr" },
  { key: "05", label: "Mei" },
  { key: "06", label: "Jun" },
  { key: "07", label: "Jul" },
  { key: "08", label: "Agu" },
  { key: "09", label: "Sep" },
  { key: "10", label: "Okt" },
  { key: "11", label: "Nov" },
  { key: "12", label: "Des" },
];

const getWitaNowParts = () => {
  const now = new Date(Date.now() + 8 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  const date = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(
    now.getUTCDate()
  )}`;
  const time = `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}`;
  const stamp = `${pad(now.getUTCDate())}/${pad(now.getUTCMonth() + 1)}/${now.getUTCFullYear()} ${time} WITA`;
  return { date, time, stamp, year: String(now.getUTCFullYear()) };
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

const computeRekapFromDaftar = (daftar = []) => {
  let hadir = 0;
  let izin = 0;
  let sakit = 0;
  let alfa = 0;
  daftar.forEach((d) => {
    if (d.status === "Hadir") hadir += 1;
    else if (d.keterangan === "Izin") izin += 1;
    else if (d.keterangan === "Sakit") sakit += 1;
    else alfa += 1;
  });
  return { hadir, izin, sakit, alfa, total: daftar.length };
};

const buildDaftarFromKpmAndMap = (kpmRows, absensiMap, existingDaftar = []) => {
  const existingById = new Map(existingDaftar.map((d) => [String(d.kpmId), d]));
  const existingByName = new Map(existingDaftar.map((d) => [String(d.nama).toUpperCase(), d]));

  return kpmRows.map((k) => {
    const mapped = absensiMap[k.id];
    const prev = existingById.get(String(k.id)) || existingByName.get(k.nama);
    if (mapped) {
      return {
        kpmId: k.id,
        nama: k.nama,
        nik: k.nik || prev?.nik || "",
        desa: k.desa,
        status: mapped.hadir ? "Hadir" : "Tidak Hadir",
        keterangan: mapped.hadir ? "-" : mapped.keterangan || "Alfa",
      };
    }
    return {
      kpmId: k.id,
      nama: k.nama,
      nik: k.nik || prev?.nik || "",
      desa: k.desa,
      status: prev?.status || "Hadir",
      keterangan: prev?.status === "Hadir" || !prev ? "-" : prev.keterangan || "Alfa",
    };
  });
};

export default function Kegiatan({
  kegiatanList = [],
  kpmList = null,
  instansiHeader = "PROGRAM KELUARGA HARAPAN (PKH)",
  subInstansiHeader = "DINAS SOSIAL KABUPATEN TAPIN — KALIMANTAN SELATAN",
}) {
  const witaNow = getWitaNowParts();

  const [activeSubMenu, setActiveSubMenu] = useState("KEGIATAN"); // "KEGIATAN" | "REKAP_TAHUNAN"
  const [internalKpm, setInternalKpm] = useState([]);
  const [searchNama, setSearchNama] = useState("");
  const [searchKegiatan, setSearchKegiatan] = useState("");
  const [filterTahun, setFilterTahun] = useState(witaNow.year);
  const [filterBulan, setFilterBulan] = useState("SEMUA");
  const [filterDesaList, setFilterDesaList] = useState("SEMUA");

  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [activeAbsenCardId, setActiveAbsenCardId] = useState(null);
  const [cardSearchMap, setCardSearchMap] = useState({});
  const [savingCardId, setSavingCardId] = useState(null);

  const [form, setForm] = useState({
    namaPendamping: "",
    nip: "",
    desa: "",
    judul: "",
    tanggal: witaNow.date,
    jam: witaNow.time,
    materi: "",
    keterangan: "",
  });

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

  // Sinkron otomatis jika ada KPM baru ditambahkan di Desa/Kelurahan terpilih
  useEffect(() => {
    if (!form.desa) return;
    setAbsensiMap((prev) => {
      const next = {};
      let changed = false;
      const validIds = new Set(kpmByDesa.map((k) => k.id));

      kpmByDesa.forEach((k) => {
        if (prev[k.id]) next[k.id] = prev[k.id];
        else {
          next[k.id] = { hadir: true, keterangan: "" };
          changed = true;
        }
      });
      Object.keys(prev).forEach((id) => {
        if (!validIds.has(id)) changed = true;
      });
      return changed ? next : prev;
    });
  }, [form.desa, kpmByDesa]);

  const filteredFormKpm = useMemo(() => {
    const q = searchNama.trim().toLowerCase();
    if (!q) return kpmByDesa;
    return kpmByDesa.filter(
      (k) =>
        k.nama.toLowerCase().includes(q) ||
        k.nik.toLowerCase().includes(q) ||
        k.noKK.toLowerCase().includes(q)
    );
  }, [kpmByDesa, searchNama]);

  const yearOptions = useMemo(() => {
    const years = new Set([witaNow.year]);
    kegiatanList.forEach((item) => {
      const y = String(item.tanggal || item.bulan || "").slice(0, 4);
      if (/^\d{4}$/.test(y)) years.add(y);
    });
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [kegiatanList, witaNow.year]);

  const filteredKegiatan = useMemo(() => {
    const q = searchKegiatan.trim().toLowerCase();
    return [...kegiatanList]
      .filter((item) => {
        const tgl = String(item.tanggal || "");
        const bln = String(item.bulan || tgl.slice(0, 7));
        const desa = String(item.desa || item.lokasi || "").toUpperCase();
        const okTahun = filterTahun === "SEMUA" || tgl.startsWith(`${filterTahun}-`) || bln.startsWith(`${filterTahun}-`);
        const okBulan = filterBulan === "SEMUA" || bln.endsWith(`-${filterBulan}`);
        const okDesa = filterDesaList === "SEMUA" || desa === filterDesaList;
        const hay = [
          item.judul,
          item.materi,
          item.namaPendamping,
          item.nip,
          item.desa,
          item.lokasi,
          item.keterangan,
        ]
          .join(" ")
          .toLowerCase();
        return okTahun && okBulan && okDesa && (!q || hay.includes(q));
      })
      .sort((a, b) => {
        const da = `${a.tanggal || ""} ${a.jam || ""}`;
        const dbVal = `${b.tanggal || ""} ${b.jam || ""}`;
        return dbVal.localeCompare(da);
      });
  }, [kegiatanList, filterTahun, filterBulan, filterDesaList, searchKegiatan]);

  const formRekap = useMemo(() => {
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

  const resetForm = (keepPendamping = true) => {
    const now = getWitaNowParts();
    setEditingId(null);
    setSearchNama("");
    setForm((prev) => ({
      namaPendamping: keepPendamping ? prev.namaPendamping : "",
      nip: keepPendamping ? prev.nip : "",
      desa: "",
      judul: "",
      tanggal: now.date,
      jam: now.time,
      materi: "",
      keterangan: "",
    }));
    setAbsensiMap({});
  };

  const handleSelectDesa = (desa) => {
    const upperDesa = String(desa || "").toUpperCase();
    setForm((prev) => ({ ...prev, desa: upperDesa }));
    setSearchNama("");
    const next = {};
    dataKpm
      .filter((k) => k.desa === upperDesa)
      .forEach((k) => {
        next[k.id] = { hadir: true, keterangan: "" };
      });
    setAbsensiMap(next);
  };

  const handleEditKegiatan = (item) => {
    const desa = String(item.desa || item.lokasi || "").toUpperCase();
    setEditingId(item.id);
    setActiveSubMenu("KEGIATAN");
    setForm({
      namaPendamping: item.namaPendamping || "",
      nip: item.nip || "",
      desa,
      judul: item.judul || "",
      tanggal: item.tanggal || witaNow.date,
      jam: item.jam || witaNow.time,
      materi: item.materi || "",
      keterangan: item.keterangan || "",
    });

    const daftar = Array.isArray(item.daftarHadir) ? item.daftarHadir : [];
    const byId = new Map(daftar.map((d) => [String(d.kpmId), d]));
    const byName = new Map(daftar.map((d) => [String(d.nama).toUpperCase(), d]));
    const nextMap = {};

    dataKpm
      .filter((k) => k.desa === desa)
      .forEach((k) => {
        const found = byId.get(k.id) || byName.get(k.nama);
        if (found) {
          const isHadir = found.status === "Hadir";
          nextMap[k.id] = {
            hadir: isHadir,
            keterangan: isHadir ? "" : found.keterangan || "Alfa",
          };
        } else {
          nextMap[k.id] = { hadir: true, keterangan: "" };
        }
      });
    setAbsensiMap(nextMap);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.desa) return;
    setSaving(true);
    try {
      const bulan = String(form.tanggal || witaNow.date).slice(0, 7);
      const daftarHadir = buildDaftarFromKpmAndMap(kpmByDesa, absensiMap);
      const rekap = computeRekapFromDaftar(daftarHadir);

      const payload = {
        namaPendamping: form.namaPendamping.trim(),
        nip: form.nip.trim(),
        desa: form.desa,
        lokasi: form.desa,
        kecamatan: kpmByDesa[0]?.kecamatan || "",
        kabupaten: kpmByDesa[0]?.kabupaten || "",
        judul: form.judul.trim(),
        tanggal: form.tanggal,
        jam: form.jam || witaNow.time,
        bulan,
        materi: form.materi.trim(),
        keterangan: form.keterangan.trim(),
        jumlahHadir: rekap.hadir,
        rekapAbsensi: rekap,
        daftarHadir,
        updatedAt: Date.now(),
      };

      if (editingId) {
        await update(ref(db, `kegiatan/${editingId}`), payload);
      } else {
        await push(ref(db, "kegiatan"), {
          ...payload,
          createdAt: Date.now(),
        });
      }
      resetForm(true);
    } finally {
      setSaving(false);
    }
  };

  // Checklist & CRUD absensi langsung di dalam Card Kegiatan
  const getCardDaftar = (item) => {
    const desa = String(item.desa || item.lokasi || "").toUpperCase();
    const kpmDesa = dataKpm
      .filter((k) => k.desa === desa)
      .sort((a, b) => a.nama.localeCompare(b.nama, "id"));
    const existing = Array.isArray(item.daftarHadir) ? item.daftarHadir : [];

    if (kpmDesa.length === 0) return existing;
    const byId = new Map(existing.map((d) => [String(d.kpmId), d]));
    const byName = new Map(existing.map((d) => [String(d.nama).toUpperCase(), d]));

    return kpmDesa.map((k) => {
      const prev = byId.get(k.id) || byName.get(k.nama);
      return {
        kpmId: k.id,
        nama: k.nama,
        nik: k.nik || prev?.nik || "",
        desa,
        status: prev?.status || "Hadir",
        keterangan: prev?.status === "Hadir" || !prev ? "-" : prev.keterangan || "Alfa",
      };
    });
  };

  const toggleCardAttendeeStatus = async (item, kpmId, nama) => {
    setSavingCardId(item.id);
    try {
      const daftar = getCardDaftar(item).map((d) => {
        const match = String(d.kpmId) === String(kpmId) || d.nama === nama;
        if (!match) return d;
        const nextHadir = d.status !== "Hadir";
        return {
          ...d,
          status: nextHadir ? "Hadir" : "Tidak Hadir",
          keterangan: nextHadir ? "-" : d.keterangan && d.keterangan !== "-" ? d.keterangan : "Alfa",
        };
      });
      const rekap = computeRekapFromDaftar(daftar);
      await update(ref(db, `kegiatan/${item.id}`), {
        daftarHadir: daftar,
        rekapAbsensi: rekap,
        jumlahHadir: rekap.hadir,
        updatedAt: Date.now(),
      });
    } finally {
      setSavingCardId(null);
    }
  };

  const changeCardAttendeeReason = async (item, kpmId, nama, keterangan) => {
    setSavingCardId(item.id);
    try {
      const daftar = getCardDaftar(item).map((d) => {
        const match = String(d.kpmId) === String(kpmId) || d.nama === nama;
        if (!match) return d;
        return {
          ...d,
          status: "Tidak Hadir",
          keterangan,
        };
      });
      const rekap = computeRekapFromDaftar(daftar);
      await update(ref(db, `kegiatan/${item.id}`), {
        daftarHadir: daftar,
        rekapAbsensi: rekap,
        jumlahHadir: rekap.hadir,
        updatedAt: Date.now(),
      });
    } finally {
      setSavingCardId(null);
    }
  };

  const setAllCardAttendees = async (item, hadir) => {
    setSavingCardId(item.id);
    try {
      const daftar = getCardDaftar(item).map((d) => ({
        ...d,
        status: hadir ? "Hadir" : "Tidak Hadir",
        keterangan: hadir ? "-" : "Alfa",
      }));
      const rekap = computeRekapFromDaftar(daftar);
      await update(ref(db, `kegiatan/${item.id}`), {
        daftarHadir: daftar,
        rekapAbsensi: rekap,
        jumlahHadir: rekap.hadir,
        updatedAt: Date.now(),
      });
    } finally {
      setSavingCardId(null);
    }
  };

  const handlePrintLaporanResmi = (item) => {
    const daftar = getCardDaftar(item);
    const rk = computeRekapFromDaftar(daftar);
    const now = getWitaNowParts();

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
        : `<tr><td colspan="6" style="text-align:center;">Belum ada daftar KPM.</td></tr>`;

    const win = window.open("", "_blank", "width=980,height=780");
    if (!win) return;
    win.document.write(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Laporan Resmi Kegiatan KPM</title>
  <style>
    @page { size: A4 portrait; margin: 15mm 13mm; }
    body { font-family: "Times New Roman", Times, serif; color: #111827; font-size: 12px; line-height: 1.45; }
    .kop { text-align: center; border-bottom: 3px solid #111827; padding-bottom: 8px; margin-bottom: 12px; }
    .kop h1 { font-size: 16px; margin: 0; text-transform: uppercase; }
    .kop h2 { font-size: 13px; margin: 2px 0 0; text-transform: uppercase; }
    .judul { text-align: center; font-size: 14px; font-weight: 700; text-decoration: underline; margin: 10px 0 12px; text-transform: uppercase; }
    .meta { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 12px; }
    .meta td { padding: 2px 4px; vertical-align: top; }
    .meta td.lbl { width: 165px; font-weight: 700; }
    .rekap { display: flex; gap: 10px; margin: 8px 0 12px; font-size: 11.5px; }
    .rekap div { border: 1px solid #374151; padding: 4px 8px; }
    table.data { width: 100%; border-collapse: collapse; font-size: 11px; }
    table.data th, table.data td { border: 1px solid #111827; padding: 5px 6px; }
    table.data th { background: #f3f4f6; text-align: center; }
    .ttd-wrap { display: flex; justify-content: flex-end; margin-top: 26px; }
    .ttd-box { width: 270px; text-align: center; font-size: 12px; }
    .ttd-space { height: 60px; }
  </style>
</head>
<body>
  <div class="kop">
    <h1>${escapeHtml(instansiHeader)}</h1>
    <h2>${escapeHtml(subInstansiHeader)}</h2>
  </div>
  <div class="judul">Laporan Kegiatan &amp; Daftar Hadir KPM</div>
  <table class="meta">
    <tr><td class="lbl">Nama Kegiatan</td><td>: ${escapeHtml(item.judul || "-")}</td></tr>
    <tr><td class="lbl">Tanggal / Jam</td><td>: ${escapeHtml(item.tanggal || "-")} · Pukul ${escapeHtml(item.jam || "-")} WITA</td></tr>
    <tr><td class="lbl">Desa / Kelurahan</td><td>: ${escapeHtml(item.desa || item.lokasi || "-")}</td></tr>
    <tr><td class="lbl">Materi Kegiatan</td><td>: ${escapeHtml(item.materi || "-")}</td></tr>
    <tr><td class="lbl">Nama Pendamping</td><td>: ${escapeHtml(item.namaPendamping || "-")}</td></tr>
    <tr><td class="lbl">NIP</td><td>: ${escapeHtml(item.nip || "-")}</td></tr>
    <tr><td class="lbl">Catatan / Output</td><td>: ${escapeHtml(item.keterangan || "-")}</td></tr>
  </table>
  <div class="rekap">
    <div><strong>Total:</strong> ${rk.total}</div>
    <div><strong>Hadir:</strong> ${rk.hadir}</div>
    <div><strong>Izin:</strong> ${rk.izin}</div>
    <div><strong>Sakit:</strong> ${rk.sakit}</div>
    <div><strong>Alfa:</strong> ${rk.alfa}</div>
  </div>
  <table class="data">
    <thead>
      <tr>
        <th style="width:42px;">No</th>
        <th>Nama KPM</th>
        <th style="width:135px;">NIK</th>
        <th style="width:95px;">Status</th>
        <th style="width:85px;">Keterangan</th>
        <th style="width:60px;">Paraf</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="ttd-wrap">
    <div class="ttd-box">
      <div>Dicetak: ${escapeHtml(now.stamp)}</div>
      <div>Pendamping Sosial PKH,</div>
      <div class="ttd-space"></div>
      <div style="font-weight:700; text-decoration:underline;">${escapeHtml(item.namaPendamping || ".........................")}</div>
      <div>NIP. ${escapeHtml(item.nip || "-")}</div>
    </div>
  </div>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
    win.document.close();
  };

  // Rekap Tahunan (12 Bulan)
  const rekapTahunan = useMemo(() => {
    const targetYear = filterTahun === "SEMUA" ? witaNow.year : filterTahun;
    const byDesa = new Map();

    kegiatanList.forEach((item) => {
      const tgl = String(item.tanggal || "");
      const bln = String(item.bulan || tgl.slice(0, 7));
      if (!bln.startsWith(`${targetYear}-`)) return;
      const monthKey = bln.slice(5, 7);
      const desa = String(item.desa || item.lokasi || "TANPA DESA").toUpperCase();
      const daftar = Array.isArray(item.daftarHadir) ? item.daftarHadir : [];
      const rk = daftar.length > 0 ? computeRekapFromDaftar(daftar) : item.rekapAbsensi || {
        hadir: Number(item.jumlahHadir || 0),
        izin: 0,
        sakit: 0,
        alfa: 0,
        total: Number(item.jumlahHadir || 0),
      };

      if (!byDesa.has(desa)) {
        const months = {};
        MONTHS.forEach((m) => {
          months[m.key] = { kegiatan: 0, hadir: 0, izin: 0, sakit: 0, alfa: 0 };
        });
        byDesa.set(desa, {
          desa,
          pendamping: item.namaPendamping || "-",
          nip: item.nip || "-",
          months,
          totalKegiatan: 0,
          totalHadir: 0,
          totalIzin: 0,
          totalSakit: 0,
          totalAlfa: 0,
        });
      }

      const row = byDesa.get(desa);
      if (item.namaPendamping) row.pendamping = item.namaPendamping;
      if (item.nip) row.nip = item.nip;

      if (row.months[monthKey]) {
        row.months[monthKey].kegiatan += 1;
        row.months[monthKey].hadir += Number(rk.hadir || 0);
        row.months[monthKey].izin += Number(rk.izin || 0);
        row.months[monthKey].sakit += Number(rk.sakit || 0);
        row.months[monthKey].alfa += Number(rk.alfa || 0);
      }

      row.totalKegiatan += 1;
      row.totalHadir += Number(rk.hadir || 0);
      row.totalIzin += Number(rk.izin || 0);
      row.totalSakit += Number(rk.sakit || 0);
      row.totalAlfa += Number(rk.alfa || 0);
    });

    const rows = Array.from(byDesa.values()).sort((a, b) => a.desa.localeCompare(b.desa, "id"));
    const summary = rows.reduce(
      (acc, r) => {
        acc.kegiatan += r.totalKegiatan;
        acc.hadir += r.totalHadir;
        acc.izin += r.totalIzin;
        acc.sakit += r.totalSakit;
        acc.alfa += r.totalAlfa;
        return acc;
      },
      { kegiatan: 0, hadir: 0, izin: 0, sakit: 0, alfa: 0 }
    );

    return { year: targetYear, rows, summary };
  }, [kegiatanList, filterTahun, witaNow.year]);

  const handleExportRekapCsv = () => {
    const headers = [
      "DESA/KELURAHAN",
      "PENDAMPING",
      "NIP",
      ...MONTHS.map((m) => `${m.label}_KEGIATAN`),
      ...MONTHS.map((m) => `${m.label}_HADIR`),
      "TOTAL_KEGIATAN",
      "TOTAL_HADIR",
      "TOTAL_IZIN",
      "TOTAL_SAKIT",
      "TOTAL_ALFA",
    ];
    const lines = [
      headers.join(","),
      ...rekapTahunan.rows.map((r) =>
        [
          `"${r.desa}"`,
          `"${r.pendamping}"`,
          `"${r.nip}"`,
          ...MONTHS.map((m) => r.months[m.key].kegiatan),
          ...MONTHS.map((m) => r.months[m.key].hadir),
          r.totalKegiatan,
          r.totalHadir,
          r.totalIzin,
          r.totalSakit,
          r.totalAlfa,
        ].join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Rekap_Kegiatan_Tahunan_${rekapTahunan.year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintRekapTahunan = () => {
    const now = getWitaNowParts();
    const rowsHtml =
      rekapTahunan.rows.length > 0
        ? rekapTahunan.rows
            .map(
              (r) => `
              <tr>
                <td>${escapeHtml(r.desa)}</td>
                <td>${escapeHtml(r.pendamping)}</td>
                <td>${escapeHtml(r.nip)}</td>
                ${MONTHS.map(
                  (m) =>
                    `<td style="text-align:center;">${r.months[m.key].kegiatan}x / ${r.months[m.key].hadir}h</td>`
                ).join("")}
                <td style="text-align:center;"><strong>${r.totalKegiatan}</strong></td>
                <td style="text-align:center;"><strong>${r.totalHadir}</strong></td>
              </tr>`
            )
            .join("")
        : `<tr><td colspan="17" style="text-align:center;">Belum ada data kegiatan di tahun ${escapeHtml(rekapTahunan.year)}.</td></tr>`;

    const win = window.open("", "_blank", "width=1200,height=800");
    if (!win) return;
    win.document.write(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Rekap Kegiatan Tahunan ${escapeHtml(rekapTahunan.year)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    body { font-family: "Times New Roman", Times, serif; color: #111827; font-size: 11px; }
    .kop { text-align: center; border-bottom: 2px solid #111827; padding-bottom: 6px; margin-bottom: 10px; }
    .kop h1 { font-size: 15px; margin: 0; text-transform: uppercase; }
    .kop h2 { font-size: 12px; margin: 2px 0 0; text-transform: uppercase; }
    h3 { text-align: center; text-transform: uppercase; text-decoration: underline; margin: 8px 0; }
    table { width: 100%; border-collapse: collapse; font-size: 9.5px; }
    th, td { border: 1px solid #111827; padding: 4px; }
    th { background: #f3f4f6; text-align: center; }
    .foot { margin-top: 10px; font-size: 10px; text-align: right; }
  </style>
</head>
<body>
  <div class="kop">
    <h1>${escapeHtml(instansiHeader)}</h1>
    <h2>${escapeHtml(subInstansiHeader)}</h2>
  </div>
  <h3>Rekapitulasi Kegiatan Bulanan KPM Tahun ${escapeHtml(rekapTahunan.year)}</h3>
  <table>
    <thead>
      <tr>
        <th>Desa/Kelurahan</th>
        <th>Pendamping</th>
        <th>NIP</th>
        ${MONTHS.map((m) => `<th>${m.label} (Keg/Hdr)</th>`).join("")}
        <th>Total Keg</th>
        <th>Total Hdr</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="foot">Dicetak: ${escapeHtml(now.stamp)} · Total Kegiatan: ${rekapTahunan.summary.kegiatan} · Total Hadir: ${rekapTahunan.summary.hadir}</div>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
    win.document.close();
  };

  return (
    <div className="space-y-4">
      {/* Header & Sub Menu */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Kegiatan &amp; Daftar Hadir KPM</h2>
          <p className="text-[11px] text-cyan-300">
            Sumber KPM: {dataKpm.length} data · {desaOptions.length} Desa/Kelurahan
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSubMenu("KEGIATAN")}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border ${
              activeSubMenu === "KEGIATAN"
                ? "bg-amber-400 text-slate-950 border-amber-300"
                : "bg-slate-900 text-blue-100 border-white/15 hover:bg-slate-800"
            }`}
          >
            <ListChecks className="w-4 h-4" /> Kegiatan &amp; Absen
          </button>
          <button
            type="button"
            onClick={() => setActiveSubMenu("REKAP_TAHUNAN")}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border ${
              activeSubMenu === "REKAP_TAHUNAN"
                ? "bg-cyan-400 text-slate-950 border-cyan-300"
                : "bg-slate-900 text-blue-100 border-white/15 hover:bg-slate-800"
            }`}
          >
            <BarChart3 className="w-4 h-4" /> Rekap Kegiatan Tahunan
          </button>
        </div>
      </div>

      {activeSubMenu === "KEGIATAN" ? (
        <>
          {/* Form Pembuatan / Edit Kegiatan */}
          <form
            onSubmit={handleSubmit}
            className="p-4 rounded-2xl bg-white/10 border border-white/10 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-amber-300 uppercase tracking-wide">
                {editingId ? "Edit Kegiatan & Absensi" : "Buat Kegiatan Baru"}
              </div>
              {editingId && (
                <button
                  type="button"
                  onClick={() => resetForm(true)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 text-[11px] inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" /> Batal Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                required
                placeholder="Nama Pendamping"
                value={form.namaPendamping}
                onChange={(e) => setForm({ ...form, namaPendamping: e.target.value })}
                className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white"
              />
              <input
                placeholder="NIP Pendamping"
                value={form.nip}
                onChange={(e) => setForm({ ...form, nip: e.target.value })}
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

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                required
                placeholder="Nama Kegiatan (mis: P2K2 / Verkom)"
                value={form.judul}
                onChange={(e) => setForm({ ...form, judul: e.target.value })}
                className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white"
              />
              <input
                type="date"
                required
                value={form.tanggal}
                onChange={(e) => setForm({ ...form, tanggal: e.target.value })}
                className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white"
              />
              <input
                type="time"
                required
                value={form.jam}
                onChange={(e) => setForm({ ...form, jam: e.target.value })}
                className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white"
              />
            </div>

            <input
              required
              placeholder="Materi Kegiatan (topik / bahasan pertemuan)"
              value={form.materi}
              onChange={(e) => setForm({ ...form, materi: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white"
            />

            {form.desa && (
              <div className="p-3 rounded-xl bg-slate-950/60 border border-white/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-white font-semibold">
                    <Users className="w-4 h-4 text-amber-400" />
                    Daftar KPM Desa/Kelurahan {form.desa} ({formRekap.total} orang)
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        const next = {};
                        kpmByDesa.forEach((k) => {
                          next[k.id] = { hadir: true, keterangan: "" };
                        });
                        setAbsensiMap(next);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                    >
                      Semua Hadir
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = {};
                        kpmByDesa.forEach((k) => {
                          next[k.id] = { hadir: false, keterangan: "Alfa" };
                        });
                        setAbsensiMap(next);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-400/30 inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" /> Reset Tidak Hadir
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 text-[11px]">
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300">
                    Hadir: {formRekap.hadir}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-300">
                    Izin: {formRekap.izin}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300">
                    Sakit: {formRekap.sakit}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-300">
                    Alfa: {formRekap.alfa}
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

                <div className="max-h-64 overflow-y-auto divide-y divide-white/10 rounded-lg border border-white/10">
                  {filteredFormKpm.length === 0 ? (
                    <p className="p-3 text-xs text-slate-400">Tidak ada data KPM yang cocok.</p>
                  ) : (
                    filteredFormKpm.map((kpm, idx) => {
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
                              onChange={() =>
                                setAbsensiMap((prev) => {
                                  const cur = prev[kpm.id] || { hadir: true, keterangan: "" };
                                  const nextHadir = !cur.hadir;
                                  return {
                                    ...prev,
                                    [kpm.id]: {
                                      hadir: nextHadir,
                                      keterangan: nextHadir ? "" : cur.keterangan || "Alfa",
                                    },
                                  };
                                })
                              }
                              className="w-4 h-4 accent-emerald-400 rounded"
                            />
                            <CheckSquare className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span>
                              {idx + 1}. {kpm.nama}
                            </span>
                            {kpm.nik && (
                              <span className="text-[10px] text-slate-400">({kpm.nik})</span>
                            )}
                          </label>

                          {!st.hadir ? (
                            <div className="flex items-center gap-2 pl-6 sm:pl-0">
                              <select
                                value={st.keterangan || "Alfa"}
                                onChange={(e) =>
                                  setAbsensiMap((prev) => ({
                                    ...prev,
                                    [kpm.id]: { hadir: false, keterangan: e.target.value },
                                  }))
                                }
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
                {editingId ? <Save className="w-4 h-4" /> : <CalendarPlus className="w-4 h-4" />}
                {saving
                  ? "Menyimpan..."
                  : editingId
                  ? "Update Kegiatan & Absen"
                  : "Simpan Kegiatan & Absen"}
              </button>
            </div>
          </form>

          {/* Filter Card Kegiatan */}
          <div className="p-3 rounded-2xl bg-slate-900/70 border border-white/10 grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              value={searchKegiatan}
              onChange={(e) => setSearchKegiatan(e.target.value)}
              placeholder="Cari kegiatan, materi, pendamping..."
              className="px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
            />
            <select
              value={filterTahun}
              onChange={(e) => setFilterTahun(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
            >
              <option value="SEMUA">Semua Tahun</option>
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  Tahun {y}
                </option>
              ))}
            </select>
            <select
              value={filterBulan}
              onChange={(e) => setFilterBulan(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
            >
              <option value="SEMUA">Semua Bulan</option>
              {MONTHS.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
            <select
              value={filterDesaList}
              onChange={(e) => setFilterDesaList(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
            >
              <option value="SEMUA">Semua Desa/Kelurahan</option>
              {desaOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {/* Card Kegiatan */}
          <div className="grid grid-cols-1 gap-3">
            {filteredKegiatan.length === 0 ? (
              <div className="p-6 rounded-2xl bg-white/5 border border-white/10 text-center text-xs text-slate-300">
                Belum ada card kegiatan yang sesuai filter.
              </div>
            ) : (
              filteredKegiatan.map((item) => {
                const daftar = getCardDaftar(item);
                const rk = computeRekapFromDaftar(daftar);
                const isOpen = activeAbsenCardId === item.id;
                const qCard = String(cardSearchMap[item.id] || "").toLowerCase().trim();
                const visibleDaftar = qCard
                  ? daftar.filter(
                      (d) =>
                        String(d.nama).toLowerCase().includes(qCard) ||
                        String(d.nik || "").toLowerCase().includes(qCard)
                    )
                  : daftar;

                return (
                  <div
                    key={item.id}
                    className="p-4 rounded-2xl bg-slate-900/80 border border-cyan-400/20 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-white">{item.judul}</h3>
                          <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-200 text-[11px] font-semibold">
                            {item.desa || item.lokasi}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-slate-200 text-[11px]">
                            {item.bulan || String(item.tanggal || "").slice(0, 7)}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-blue-100">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-amber-300" />
                            {item.tanggal || "-"}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-cyan-300" />
                            {item.jam || "-"} WITA
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <UserCheck className="w-3.5 h-3.5 text-emerald-300" />
                            {item.namaPendamping || "-"}
                            {item.nip ? ` (NIP: ${item.nip})` : ""}
                          </span>
                        </div>

                        {item.materi && (
                          <div className="text-xs text-amber-200 inline-flex items-start gap-1.5">
                            <BookOpen className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-300" />
                            <span>
                              <b>Materi:</b> {item.materi}
                            </span>
                          </div>
                        )}
                        {item.keterangan && (
                          <p className="text-[11px] text-slate-300">Catatan: {item.keterangan}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setActiveAbsenCardId(isOpen ? null : item.id)}
                          className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <CheckSquare className="w-3.5 h-3.5" />
                          {isOpen ? "Tutup Absen" : `Ceklis Absen (${rk.hadir}/${rk.total})`}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditKegiatan(item)}
                          className="px-2.5 py-1.5 rounded-xl bg-blue-600/80 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3.5 h-3.5" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePrintLaporanResmi(item)}
                          className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Printer className="w-3.5 h-3.5" /> Print Laporan
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm("Hapus kegiatan ini?")) {
                              remove(ref(db, `kegiatan/${item.id}`));
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-rose-600/80 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Hapus
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 text-[11px]">
                      <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300">
                        Hadir: {rk.hadir}
                      </span>
                      <span className="px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-300">
                        Izin: {rk.izin}
                      </span>
                      <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300">
                        Sakit: {rk.sakit}
                      </span>
                      <span className="px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-300">
                        Alfa: {rk.alfa}
                      </span>
                    </div>

                    {isOpen && (
                      <div className="p-3 rounded-xl bg-slate-950/80 border border-white/10 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <input
                            value={cardSearchMap[item.id] || ""}
                            onChange={(e) =>
                              setCardSearchMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            placeholder="Cari nama KPM di absen kegiatan ini..."
                            className="px-3 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-xs text-white w-full sm:w-64"
                          />
                          <div className="flex items-center gap-2 text-[11px]">
                            {savingCardId === item.id && (
                              <span className="text-cyan-300">Menyimpan...</span>
                            )}
                            <button
                              type="button"
                              onClick={() => setAllCardAttendees(item, true)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                            >
                              Semua Hadir
                            </button>
                            <button
                              type="button"
                              onClick={() => setAllCardAttendees(item, false)}
                              className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-400/30"
                            >
                              Semua Alfa
                            </button>
                          </div>
                        </div>

                        <div className="max-h-64 overflow-y-auto divide-y divide-white/10 rounded-lg border border-white/10">
                          {visibleDaftar.map((d, idx) => {
                            const isHadir = d.status === "Hadir";
                            return (
                              <div
                                key={`${d.kpmId || d.nama}_${idx}`}
                                className="p-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-900/60"
                              >
                                <label className="flex items-center gap-2.5 cursor-pointer text-xs text-white">
                                  <input
                                    type="checkbox"
                                    checked={isHadir}
                                    onChange={() =>
                                      toggleCardAttendeeStatus(item, d.kpmId, d.nama)
                                    }
                                    className="w-4 h-4 accent-emerald-400 rounded"
                                  />
                                  <span>
                                    {idx + 1}. {d.nama}
                                  </span>
                                  {d.nik && (
                                    <span className="text-[10px] text-slate-400">({d.nik})</span>
                                  )}
                                </label>

                                {!isHadir ? (
                                  <select
                                    value={d.keterangan || "Alfa"}
                                    onChange={(e) =>
                                      changeCardAttendeeReason(
                                        item,
                                        d.kpmId,
                                        d.nama,
                                        e.target.value
                                      )
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-slate-950 border border-rose-400/40 text-xs text-white"
                                  >
                                    <option value="Izin">Izin</option>
                                    <option value="Sakit">Sakit</option>
                                    <option value="Alfa">Alfa</option>
                                  </select>
                                ) : (
                                  <span className="text-[11px] text-emerald-300">Hadir</span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </>
      ) : (
        /* Sub Menu Rekap Kegiatan Tahunan */
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-cyan-400/25 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <select
                value={rekapTahunan.year}
                onChange={(e) => setFilterTahun(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    Tahun {y}
                  </option>
                ))}
              </select>
              <span className="text-xs text-blue-200">
                Total Kegiatan: <b className="text-white">{rekapTahunan.summary.kegiatan}</b> · Total
                Hadir: <b className="text-emerald-300">{rekapTahunan.summary.hadir}</b>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportRekapCsv}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> CSV
              </button>
              <button
                type="button"
                onClick={handlePrintRekapTahunan}
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" /> Print Rekap Tahunan
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full text-left text-xs border-collapse min-w-[980px]">
              <thead className="bg-slate-950 text-cyan-200 uppercase text-[10px]">
                <tr>
                  <th className="p-2.5 border-b border-r border-white/10">Desa/Kelurahan</th>
                  <th className="p-2.5 border-b border-r border-white/10">Pendamping</th>
                  <th className="p-2.5 border-b border-r border-white/10">NIP</th>
                  {MONTHS.map((m) => (
                    <th key={m.key} className="p-2 border-b border-r border-white/10 text-center">
                      {m.label}
                    </th>
                  ))}
                  <th className="p-2.5 border-b border-r border-white/10 text-center">Keg</th>
                  <th className="p-2.5 border-b border-white/10 text-center">Hadir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {rekapTahunan.rows.length === 0 ? (
                  <tr>
                    <td colSpan={17} className="p-5 text-center text-slate-400">
                      Belum ada data kegiatan pada tahun {rekapTahunan.year}.
                    </td>
                  </tr>
                ) : (
                  rekapTahunan.rows.map((r) => (
                    <tr key={r.desa} className="hover:bg-white/5">
                      <td className="p-2.5 font-semibold text-white border-r border-white/10">
                        {r.desa}
                      </td>
                      <td className="p-2.5 text-blue-100 border-r border-white/10">
                        {r.pendamping}
                      </td>
                      <td className="p-2.5 text-slate-300 border-r border-white/10">{r.nip}</td>
                      {MONTHS.map((m) => {
                        const cell = r.months[m.key];
                        return (
                          <td
                            key={m.key}
                            className="p-2 text-center border-r border-white/10 whitespace-nowrap"
                          >
                            <span className="text-amber-300 font-semibold">{cell.kegiatan}x</span>{" "}
                            <span className="text-emerald-300">({cell.hadir})</span>
                          </td>
                        );
                      })}
                      <td className="p-2.5 text-center font-bold text-amber-300 border-r border-white/10">
                        {r.totalKegiatan}
                      </td>
                      <td className="p-2.5 text-center font-bold text-emerald-300">
                        {r.totalHadir}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
