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
  MapPin,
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

    const kecamatan = String(item.KECAMATAN || item.kecamatan || "").trim().toUpperCase();
    const kabupaten = String(item.KABUPATEN || item.kabupaten || "").trim().toUpperCase();
    const nik = String(item.NIK || item.nik || "").trim();
    const noKK = String(item["NO KK"] || item.noKK || item.no_kk || "").trim();
    const alamat = String(item.ALAMAT || item.alamat || "").trim().toUpperCase();
    const rtRw = formatRtRw(item);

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
        alamat,
        rtRw,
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
    const alamat = k.alamat || prev?.alamat || "";
    const rtRw = k.rtRw || prev?.rtRw || "";

    if (mapped) {
      return {
        kpmId: k.id,
        nama: k.nama,
        nik: k.nik || prev?.nik || "",
        desa: k.desa,
        alamat,
        rtRw,
        status: mapped.hadir ? "Hadir" : "Tidak Hadir",
        keterangan: mapped.hadir ? "-" : mapped.keterangan || "Alfa",
      };
    }
    return {
      kpmId: k.id,
      nama: k.nama,
      nik: k.nik || prev?.nik || "",
      desa: k.desa,
      alamat,
      rtRw,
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
  const [rekapMode, setRekapMode] = useState("PENERIMA"); // "PENERIMA" | "BULANAN"
  const [rekapSearch, setRekapSearch] = useState("");
  const [rekapDesaFilter, setRekapDesaFilter] = useState("SEMUA");
  const [onlyAbsentInRekap, setOnlyAbsentInRekap] = useState(false);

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
        k.noKK.toLowerCase().includes(q) ||
        k.alamat.toLowerCase().includes(q) ||
        k.rtRw.toLowerCase().includes(q)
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
        const okTahun =
          filterTahun === "SEMUA" ||
          tgl.startsWith(`${filterTahun}-`) ||
          bln.startsWith(`${filterTahun}-`);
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
      .sort((a, b) =>
        `${b.tanggal || ""} ${b.jam || ""}`.localeCompare(`${a.tanggal || ""} ${a.jam || ""}`)
      );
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
        alamat: k.alamat || prev?.alamat || "",
        rtRw: k.rtRw || prev?.rtRw || "",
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
          keterangan:
            nextHadir ? "-" : d.keterangan && d.keterangan !== "-" ? d.keterangan : "Alfa",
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
        return { ...d, status: "Tidak Hadir", keterangan };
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
                <td><strong>${escapeHtml(d.nama || "-")}</strong></td>
                <td>${escapeHtml(d.nik || "-")}</td>
                <td>${escapeHtml(formatAlamatLengkap(d.alamat, d.rtRw))}</td>
                <td style="text-align:center;">${escapeHtml(d.status || "Hadir")}</td>
                <td style="text-align:center;">${escapeHtml(d.keterangan || "-")}</td>
                <td style="text-align:center;">${d.status === "Hadir" ? "✓" : ""}</td>
              </tr>`
            )
            .join("")
        : `<tr><td colspan="7" style="text-align:center;">Belum ada daftar KPM.</td></tr>`;

    const win = window.open("", "_blank", "width=1020,height=800");
    if (!win) return;
    win.document.write(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Laporan Resmi Kegiatan KPM</title>
  <style>
    @page { size: A4 portrait; margin: 14mm 12mm; }
    body { font-family: "Times New Roman", Times, serif; color: #111827; font-size: 11.5px; line-height: 1.45; }
    .kop { text-align: center; border-bottom: 3px solid #111827; padding-bottom: 8px; margin-bottom: 12px; }
    .kop h1 { font-size: 15.5px; margin: 0; text-transform: uppercase; }
    .kop h2 { font-size: 12.5px; margin: 2px 0 0; text-transform: uppercase; }
    .judul { text-align: center; font-size: 13.5px; font-weight: 700; text-decoration: underline; margin: 10px 0 12px; text-transform: uppercase; }
    .meta { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 11.5px; }
    .meta td { padding: 2px 4px; vertical-align: top; }
    .meta td.lbl { width: 155px; font-weight: 700; }
    .rekap { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0 10px; font-size: 11px; }
    .rekap div { border: 1px solid #374151; padding: 3px 8px; }
    table.data { width: 100%; border-collapse: collapse; font-size: 10.5px; }
    table.data th, table.data td { border: 1px solid #111827; padding: 4px 5px; }
    table.data th { background: #f3f4f6; text-align: center; }
    .ttd-wrap { display: flex; justify-content: flex-end; margin-top: 24px; }
    .ttd-box { width: 265px; text-align: center; font-size: 11.5px; }
    .ttd-space { height: 58px; }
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
        <th style="width:36px;">No</th>
        <th>Nama KPM</th>
        <th style="width:120px;">NIK</th>
        <th>Alamat &amp; RT/RW</th>
        <th style="width:76px;">Status</th>
        <th style="width:74px;">Ket.</th>
        <th style="width:48px;">Paraf</th>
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

  // Rekap Tahunan: Per Nama Penerima + Per Bulan
  const rekapTahunan = useMemo(() => {
    const targetYear = filterTahun === "SEMUA" ? witaNow.year : filterTahun;
    const monthLabelMap = new Map(MONTHS.map((m) => [m.key, m.label]));

    const monthlyMap = new Map();
    MONTHS.forEach((m) => {
      monthlyMap.set(m.key, {
        monthKey: m.key,
        label: m.label,
        kegiatan: 0,
        hadir: 0,
        izin: 0,
        sakit: 0,
        alfa: 0,
        tidakHadirCount: 0,
        tidakHadirNames: new Set(),
      });
    });

    const recipientMap = new Map();
    const yearItems = kegiatanList.filter((item) => {
      const tgl = String(item.tanggal || "");
      const bln = String(item.bulan || tgl.slice(0, 7));
      return bln.startsWith(`${targetYear}-`);
    });

    // Seed dari dataKpm agar penerima yang belum pernah ikut juga terlihat bila dibutuhkan
    dataKpm.forEach((k) => {
      const key = k.nik ? `NIK:${k.nik}` : `NAME:${k.nama}|DESA:${k.desa}`;
      if (!recipientMap.has(key)) {
        const months = {};
        MONTHS.forEach((m) => {
          months[m.key] = null; // null = belum ada catatan kegiatan di bulan itu
        });
        recipientMap.set(key, {
          key,
          nama: k.nama,
          nik: k.nik || "",
          desa: k.desa,
          alamat: k.alamat || "",
          rtRw: k.rtRw || "",
          months,
          hadir: 0,
          izin: 0,
          sakit: 0,
          alfa: 0,
          tidakHadir: 0,
          absentMonths: [],
        });
      }
    });

    yearItems.forEach((item) => {
      const tgl = String(item.tanggal || "");
      const bln = String(item.bulan || tgl.slice(0, 7));
      const mKey = bln.slice(5, 7);
      const mLabel = monthLabelMap.get(mKey) || mKey;
      const desa = String(item.desa || item.lokasi || "TANPA DESA").toUpperCase();
      const daftar = Array.isArray(item.daftarHadir) ? item.daftarHadir : [];

      const mSummary = monthlyMap.get(mKey);
      if (mSummary) {
        mSummary.kegiatan += 1;
      }

      daftar.forEach((d) => {
        const nama = String(d.nama || "").trim().toUpperCase();
        if (!nama) return;
        const nik = String(d.nik || "").trim();
        const key = nik ? `NIK:${nik}` : `NAME:${nama}|DESA:${desa}`;

        if (!recipientMap.has(key)) {
          const months = {};
          MONTHS.forEach((m) => {
            months[m.key] = null;
          });
          recipientMap.set(key, {
            key,
            nama,
            nik,
            desa: String(d.desa || desa).toUpperCase(),
            alamat: d.alamat || "",
            rtRw: d.rtRw || "",
            months,
            hadir: 0,
            izin: 0,
            sakit: 0,
            alfa: 0,
            tidakHadir: 0,
            absentMonths: [],
          });
        }

        const rec = recipientMap.get(key);
        if (!rec.alamat && d.alamat) rec.alamat = d.alamat;
        if (!rec.rtRw && d.rtRw) rec.rtRw = d.rtRw;

        const isHadir = d.status === "Hadir";
        const ket = isHadir ? "Hadir" : d.keterangan || "Alfa";

        if (isHadir) {
          rec.hadir += 1;
          if (mSummary) mSummary.hadir += 1;
        } else if (ket === "Izin") {
          rec.izin += 1;
          rec.tidakHadir += 1;
          if (mSummary) {
            mSummary.izin += 1;
            mSummary.tidakHadirCount += 1;
            mSummary.tidakHadirNames.add(nama);
          }
        } else if (ket === "Sakit") {
          rec.sakit += 1;
          rec.tidakHadir += 1;
          if (mSummary) {
            mSummary.sakit += 1;
            mSummary.tidakHadirCount += 1;
            mSummary.tidakHadirNames.add(nama);
          }
        } else {
          rec.alfa += 1;
          rec.tidakHadir += 1;
          if (mSummary) {
            mSummary.alfa += 1;
            mSummary.tidakHadirCount += 1;
            mSummary.tidakHadirNames.add(nama);
          }
        }

        if (rec.months) {
          // Prioritaskan status tidak hadir jika ada >1 kegiatan di bulan sama
          const prevStatus = rec.months[mKey];
          if (!isHadir) {
            rec.months[mKey] = ket;
          } else if (!prevStatus) {
            rec.months[mKey] = "Hadir";
          }
        }

        if (!isHadir) {
          rec.absentMonths.push(`${mLabel} (${ket})`);
        }
      });
    });

    const recipients = Array.from(recipientMap.values())
      .map((r) => ({
        ...r,
        absentMonthsText:
          r.absentMonths.length > 0 ? Array.from(new Set(r.absentMonths)).join(", ") : "-",
      }))
      .sort((a, b) => b.tidakHadir - a.tidakHadir || a.nama.localeCompare(b.nama, "id"));

    const monthlyRows = Array.from(monthlyMap.values()).map((m) => ({
      ...m,
      tidakHadirNamesList: Array.from(m.tidakHadirNames),
    }));

    const totalKegiatan = monthlyRows.reduce((s, m) => s + m.kegiatan, 0);
    const totalTidakHadir = recipients.reduce((s, r) => s + r.tidakHadir, 0);
    const penerimaTerdampak = recipients.filter((r) => r.tidakHadir > 0).length;

    return {
      year: targetYear,
      recipients,
      monthlyRows,
      totalKegiatan,
      totalTidakHadir,
      penerimaTerdampak,
    };
  }, [kegiatanList, dataKpm, filterTahun, witaNow.year]);

  const filteredRecipients = useMemo(() => {
    const q = rekapSearch.trim().toLowerCase();
    return rekapTahunan.recipients.filter((r) => {
      const okDesa = rekapDesaFilter === "SEMUA" || r.desa === rekapDesaFilter;
      const okAbsent = !onlyAbsentInRekap || r.tidakHadir > 0;
      const hay = [r.nama, r.nik, r.desa, r.alamat, r.rtRw, r.absentMonthsText]
        .join(" ")
        .toLowerCase();
      return okDesa && okAbsent && (!q || hay.includes(q));
    });
  }, [rekapTahunan.recipients, rekapDesaFilter, onlyAbsentInRekap, rekapSearch]);

  const handleExportRekapCsv = () => {
    if (rekapMode === "PENERIMA") {
      const headers = [
        "NAMA_PENERIMA",
        "NIK",
        "DESA_KELURAHAN",
        "ALAMAT_RT_RW",
        "TOTAL_TIDAK_HADIR",
        "BULAN_TIDAK_HADIR",
        "HADIR",
        "IZIN",
        "SAKIT",
        "ALFA",
      ];
      const lines = [
        headers.join(","),
        ...filteredRecipients.map((r) =>
          [
            `"${r.nama}"`,
            `"${r.nik}"`,
            `"${r.desa}"`,
            `"${formatAlamatLengkap(r.alamat, r.rtRw)}"`,
            r.tidakHadir,
            `"${r.absentMonthsText}"`,
            r.hadir,
            r.izin,
            r.sakit,
            r.alfa,
          ].join(",")
        ),
      ];
      const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Rekap_Penerima_Tidak_Hadir_${rekapTahunan.year}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    const headers = [
      "BULAN",
      "JUMLAH_KEGIATAN",
      "HADIR",
      "IZIN",
      "SAKIT",
      "ALFA",
      "TOTAL_TIDAK_HADIR",
      "NAMA_TIDAK_HADIR",
    ];
    const lines = [
      headers.join(","),
      ...rekapTahunan.monthlyRows.map((m) =>
        [
          m.label,
          m.kegiatan,
          m.hadir,
          m.izin,
          m.sakit,
          m.alfa,
          m.tidakHadirCount,
          `"${m.tidakHadirNamesList.join("; ")}"`,
        ].join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Rekap_Bulanan_Kegiatan_${rekapTahunan.year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintRekap = () => {
    const now = getWitaNowParts();

    const bodyHtml =
      rekapMode === "PENERIMA"
        ? `
        <h3>Rekap Ketidakhadiran per Nama Penerima KPM (${escapeHtml(rekapTahunan.year)})</h3>
        <table>
          <thead>
            <tr>
              <th style="width:36px;">No</th>
              <th>Nama Penerima</th>
              <th>Desa / Alamat &amp; RT/RW</th>
              <th style="width:72px;">Tdk Hadir</th>
              <th>Bulan Tidak Hadir</th>
              <th style="width:52px;">Hadir</th>
              <th style="width:52px;">Izin</th>
              <th style="width:52px;">Sakit</th>
              <th style="width:52px;">Alfa</th>
            </tr>
          </thead>
          <tbody>
            ${filteredRecipients
              .map(
                (r, idx) => `
              <tr>
                <td style="text-align:center;">${idx + 1}</td>
                <td><strong>${escapeHtml(r.nama)}</strong></td>
                <td>${escapeHtml(r.desa)} — ${escapeHtml(formatAlamatLengkap(r.alamat, r.rtRw))}</td>
                <td style="text-align:center;"><strong>${r.tidakHadir}x</strong></td>
                <td>${escapeHtml(r.absentMonthsText)}</td>
                <td style="text-align:center;">${r.hadir}</td>
                <td style="text-align:center;">${r.izin}</td>
                <td style="text-align:center;">${r.sakit}</td>
                <td style="text-align:center;">${r.alfa}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>`
        : `
        <h3>Rekap Bulanan Kegiatan &amp; Ketidakhadiran KPM (${escapeHtml(rekapTahunan.year)})</h3>
        <table>
          <thead>
            <tr>
              <th>Bulan</th>
              <th>Kegiatan</th>
              <th>Hadir</th>
              <th>Izin</th>
              <th>Sakit</th>
              <th>Alfa</th>
              <th>Tdk Hadir</th>
              <th>Nama Tidak Hadir</th>
            </tr>
          </thead>
          <tbody>
            ${rekapTahunan.monthlyRows
              .map(
                (m) => `
              <tr>
                <td><strong>${escapeHtml(m.label)}</strong></td>
                <td style="text-align:center;">${m.kegiatan}</td>
                <td style="text-align:center;">${m.hadir}</td>
                <td style="text-align:center;">${m.izin}</td>
                <td style="text-align:center;">${m.sakit}</td>
                <td style="text-align:center;">${m.alfa}</td>
                <td style="text-align:center;"><strong>${m.tidakHadirCount}</strong></td>
                <td>${escapeHtml(m.tidakHadirNamesList.join(", ") || "-")}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>`;

    const win = window.open("", "_blank", "width=1180,height=800");
    if (!win) return;
    win.document.write(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Rekap Kegiatan ${escapeHtml(rekapTahunan.year)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    body { font-family: "Times New Roman", Times, serif; color: #111827; font-size: 11px; }
    .kop { text-align: center; border-bottom: 2px solid #111827; padding-bottom: 6px; margin-bottom: 10px; }
    .kop h1 { font-size: 15px; margin: 0; text-transform: uppercase; }
    .kop h2 { font-size: 12px; margin: 2px 0 0; text-transform: uppercase; }
    h3 { text-align: center; text-transform: uppercase; text-decoration: underline; margin: 8px 0 10px; }
    table { width: 100%; border-collapse: collapse; font-size: 10px; }
    th, td { border: 1px solid #111827; padding: 4px 5px; }
    th { background: #f3f4f6; text-align: center; }
    .foot { margin-top: 10px; font-size: 10px; text-align: right; }
  </style>
</head>
<body>
  <div class="kop">
    <h1>${escapeHtml(instansiHeader)}</h1>
    <h2>${escapeHtml(subInstansiHeader)}</h2>
  </div>
  ${bodyHtml}
  <div class="foot">Dicetak: ${escapeHtml(now.stamp)}</div>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
    win.document.close();
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* Header & Sub Menu */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-[#0B2246] to-slate-950 border border-cyan-400/25 p-4 space-y-3 shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
              Kegiatan &amp; Daftar Hadir KPM
            </h2>
            <p className="text-xs text-cyan-300 mt-0.5">
              {dataKpm.length} KPM · {desaOptions.length} Desa/Kelurahan
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex gap-2">
            <button
              type="button"
              onClick={() => setActiveSubMenu("KEGIATAN")}
              className={`min-h-[44px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 border transition ${
                activeSubMenu === "KEGIATAN"
                  ? "bg-amber-400 text-slate-950 border-amber-300 shadow"
                  : "bg-slate-950/70 text-blue-100 border-white/15 hover:bg-slate-800"
              }`}
            >
              <ListChecks className="w-4 h-4 shrink-0" /> Kegiatan
            </button>
            <button
              type="button"
              onClick={() => setActiveSubMenu("REKAP_TAHUNAN")}
              className={`min-h-[44px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 border transition ${
                activeSubMenu === "REKAP_TAHUNAN"
                  ? "bg-cyan-400 text-slate-950 border-cyan-300 shadow"
                  : "bg-slate-950/70 text-blue-100 border-white/15 hover:bg-slate-800"
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" /> Rekap
            </button>
          </div>
        </div>
      </div>

      {activeSubMenu === "KEGIATAN" ? (
        <>
          {/* Form Pembuatan / Edit Kegiatan */}
          <form
            onSubmit={handleSubmit}
            className="p-4 sm:p-5 rounded-2xl bg-slate-900/90 border border-cyan-400/20 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs sm:text-sm font-extrabold text-amber-300 uppercase tracking-wide">
                {editingId ? "Edit Kegiatan & Absensi" : "Buat Kegiatan Baru"}
              </div>
              {editingId && (
                <button
                  type="button"
                  onClick={() => resetForm(true)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <X className="w-4 h-4" /> Batal Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                required
                placeholder="Nama Pendamping"
                value={form.namaPendamping}
                onChange={(e) => setForm({ ...form, namaPendamping: e.target.value })}
                className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
              />
              <input
                placeholder="NIP Pendamping"
                value={form.nip}
                onChange={(e) => setForm({ ...form, nip: e.target.value })}
                className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
              />
              <select
                required
                value={form.desa}
                onChange={(e) => handleSelectDesa(e.target.value)}
                className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-slate-950 border border-cyan-400/35 text-sm text-white"
              >
                <option value="">-- Pilih Desa / Kelurahan --</option>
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
                className="sm:col-span-2 min-h-[46px] px-3.5 py-2.5 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
              />
              <input
                type="date"
                required
                value={form.tanggal}
                onChange={(e) => setForm({ ...form, tanggal: e.target.value })}
                className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
              />
              <input
                type="time"
                required
                value={form.jam}
                onChange={(e) => setForm({ ...form, jam: e.target.value })}
                className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
              />
            </div>

            <input
              required
              placeholder="Materi Kegiatan"
              value={form.materi}
              onChange={(e) => setForm({ ...form, materi: e.target.value })}
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
            />

            {form.desa && (
              <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-white/10 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 text-sm text-white font-bold">
                    <Users className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>
                      {form.desa} ({formRekap.total} KPM)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:flex gap-2 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => {
                        const next = {};
                        kpmByDesa.forEach((k) => {
                          next[k.id] = { hadir: true, keterangan: "" };
                        });
                        setAbsensiMap(next);
                      }}
                      className="min-h-[42px] px-3 py-2 rounded-xl bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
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
                      className="min-h-[42px] px-3 py-2 rounded-xl bg-rose-500/20 text-rose-200 border border-rose-400/40 inline-flex items-center justify-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Reset Alfa
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-1.5 text-center text-xs font-bold">
                  <span className="py-1.5 rounded-xl bg-emerald-500/20 text-emerald-300">
                    Hadir {formRekap.hadir}
                  </span>
                  <span className="py-1.5 rounded-xl bg-sky-500/20 text-sky-300">
                    Izin {formRekap.izin}
                  </span>
                  <span className="py-1.5 rounded-xl bg-amber-500/20 text-amber-300">
                    Sakit {formRekap.sakit}
                  </span>
                  <span className="py-1.5 rounded-xl bg-rose-500/20 text-rose-300">
                    Alfa {formRekap.alfa}
                  </span>
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    placeholder="Cari nama, NIK, alamat, atau RT/RW..."
                    value={searchNama}
                    onChange={(e) => setSearchNama(e.target.value)}
                    className="w-full min-h-[46px] pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/15 text-sm text-white"
                  />
                </div>

                <div className="max-h-80 overflow-y-auto space-y-2 pr-0.5">
                  {filteredFormKpm.length === 0 ? (
                    <p className="p-4 text-sm text-slate-400 text-center">
                      Tidak ada data KPM yang cocok.
                    </p>
                  ) : (
                    filteredFormKpm.map((kpm, idx) => {
                      const st = absensiMap[kpm.id] || { hadir: true, keterangan: "" };
                      const alamatText = formatAlamatLengkap(kpm.alamat, kpm.rtRw);
                      return (
                        <div
                          key={kpm.id}
                          className="p-3 rounded-xl bg-slate-900/90 border border-white/10 space-y-2"
                        >
                          <label className="flex items-start gap-3 cursor-pointer min-h-[44px]">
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
                              className="w-5 h-5 mt-0.5 accent-emerald-400 rounded shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-extrabold text-white leading-snug">
                                {idx + 1}. {kpm.nama}
                              </div>
                              <div className="text-xs text-cyan-200/90 mt-0.5 flex items-start gap-1">
                                <MapPin className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                                <span className="break-words">{alamatText}</span>
                              </div>
                              {kpm.nik && (
                                <div className="text-[11px] text-slate-400 mt-0.5">
                                  NIK: {kpm.nik}
                                </div>
                              )}
                            </div>
                          </label>

                          <div className="flex items-center justify-between gap-2 pl-8">
                            {st.hadir ? (
                              <span className="px-3 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 text-xs font-bold inline-flex items-center gap-1">
                                <CheckSquare className="w-3.5 h-3.5" /> Hadir
                              </span>
                            ) : (
                              <select
                                value={st.keterangan || "Alfa"}
                                onChange={(e) =>
                                  setAbsensiMap((prev) => ({
                                    ...prev,
                                    [kpm.id]: { hadir: false, keterangan: e.target.value },
                                  }))
                                }
                                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-950 border border-rose-400/50 text-xs font-bold text-rose-200"
                              >
                                <option value="Izin">Tidak Hadir — Izin</option>
                                <option value="Sakit">Tidak Hadir — Sakit</option>
                                <option value="Alfa">Tidak Hadir — Alfa</option>
                              </select>
                            )}
                          </div>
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
                className="sm:col-span-2 min-h-[46px] px-3.5 py-2.5 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
              />
              <button
                disabled={saving || !form.desa}
                className="min-h-[48px] py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2"
              >
                {editingId ? <Save className="w-4 h-4" /> : <CalendarPlus className="w-4 h-4" />}
                {saving ? "Menyimpan..." : editingId ? "Update Kegiatan" : "Simpan Kegiatan"}
              </button>
            </div>
          </form>

          {/* Filter Card Kegiatan */}
          <div className="p-3.5 rounded-2xl bg-slate-900/80 border border-white/10 grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              value={searchKegiatan}
              onChange={(e) => setSearchKegiatan(e.target.value)}
              placeholder="Cari kegiatan, materi, pendamping..."
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
            />
            <select
              value={filterTahun}
              onChange={(e) => setFilterTahun(e.target.value)}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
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
              className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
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

          {/* Card Kegiatan */}
          <div className="space-y-3.5">
            {filteredKegiatan.length === 0 ? (
              <div className="p-6 rounded-2xl bg-white/5 border border-white/10 text-center text-sm text-slate-300">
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
                        String(d.nik || "").toLowerCase().includes(qCard) ||
                        String(d.alamat || "").toLowerCase().includes(qCard) ||
                        String(d.rtRw || "").toLowerCase().includes(qCard)
                    )
                  : daftar;

                return (
                  <div
                    key={item.id}
                    className="p-4 sm:p-5 rounded-2xl bg-slate-900/90 border border-cyan-400/25 space-y-3.5 shadow-md"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-extrabold text-white">{item.judul}</h3>
                        <span className="px-3 py-1 rounded-full bg-cyan-500/20 text-cyan-200 text-xs font-bold">
                          {item.desa || item.lokasi}
                        </span>
                        <span className="px-2.5 py-1 rounded-full bg-white/10 text-slate-200 text-xs font-semibold">
                          {item.bulan || String(item.tanggal || "").slice(0, 7)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-blue-100">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-4 h-4 text-amber-300 shrink-0" />
                          {item.tanggal || "-"}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="w-4 h-4 text-cyan-300 shrink-0" />
                          {item.jam || "-"} WITA
                        </span>
                      </div>

                      <div className="text-sm text-blue-100 flex items-start gap-1.5">
                        <UserCheck className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                        <span className="break-words">
                          {item.namaPendamping || "-"}
                          {item.nip ? ` (NIP: ${item.nip})` : ""}
                        </span>
                      </div>

                      {item.materi && (
                        <div className="text-sm text-amber-200 flex items-start gap-1.5">
                          <BookOpen className="w-4 h-4 mt-0.5 shrink-0 text-amber-300" />
                          <span className="break-words">
                            <b>Materi:</b> {item.materi}
                          </span>
                        </div>
                      )}
                      {item.keterangan && (
                        <p className="text-xs text-slate-300 break-words">
                          Catatan: {item.keterangan}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveAbsenCardId(isOpen ? null : item.id)}
                        className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        <CheckSquare className="w-4 h-4 shrink-0" />
                        <span>{isOpen ? "Tutup Absen" : `Absen (${rk.hadir}/${rk.total})`}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEditKegiatan(item)}
                        className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        <Pencil className="w-4 h-4 shrink-0" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePrintLaporanResmi(item)}
                        className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        <Printer className="w-4 h-4 shrink-0" /> Print Laporan
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm("Hapus kegiatan ini?")) {
                            remove(ref(db, `kegiatan/${item.id}`));
                          }
                        }}
                        className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        <Trash2 className="w-4 h-4 shrink-0" /> Hapus
                      </button>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5 text-center text-xs font-bold">
                      <span className="py-1.5 rounded-xl bg-emerald-500/20 text-emerald-300">
                        Hadir {rk.hadir}
                      </span>
                      <span className="py-1.5 rounded-xl bg-sky-500/20 text-sky-300">
                        Izin {rk.izin}
                      </span>
                      <span className="py-1.5 rounded-xl bg-amber-500/20 text-amber-300">
                        Sakit {rk.sakit}
                      </span>
                      <span className="py-1.5 rounded-xl bg-rose-500/20 text-rose-300">
                        Alfa {rk.alfa}
                      </span>
                    </div>

                    {isOpen && (
                      <div className="p-3 sm:p-4 rounded-2xl bg-slate-950/90 border border-white/10 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <input
                            value={cardSearchMap[item.id] || ""}
                            onChange={(e) =>
                              setCardSearchMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            placeholder="Cari nama, alamat, atau RT/RW..."
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900 border border-white/15 text-sm text-white w-full sm:w-72"
                          />
                          <div className="grid grid-cols-2 sm:flex gap-2 text-xs font-bold">
                            {savingCardId === item.id && (
                              <span className="text-cyan-300 self-center">Menyimpan...</span>
                            )}
                            <button
                              type="button"
                              onClick={() => setAllCardAttendees(item, true)}
                              className="min-h-[42px] px-3 py-2 rounded-xl bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
                            >
                              Semua Hadir
                            </button>
                            <button
                              type="button"
                              onClick={() => setAllCardAttendees(item, false)}
                              className="min-h-[42px] px-3 py-2 rounded-xl bg-rose-500/20 text-rose-200 border border-rose-400/40"
                            >
                              Semua Alfa
                            </button>
                          </div>
                        </div>

                        <div className="max-h-[420px] overflow-y-auto space-y-2 pr-0.5">
                          {visibleDaftar.map((d, idx) => {
                            const isHadir = d.status === "Hadir";
                            const alamatText = formatAlamatLengkap(d.alamat, d.rtRw);
                            return (
                              <div
                                key={`${d.kpmId || d.nama}_${idx}`}
                                className="p-3 rounded-xl bg-slate-900/90 border border-white/10 space-y-2"
                              >
                                <label className="flex items-start gap-3 cursor-pointer min-h-[44px]">
                                  <input
                                    type="checkbox"
                                    checked={isHadir}
                                    onChange={() =>
                                      toggleCardAttendeeStatus(item, d.kpmId, d.nama)
                                    }
                                    className="w-5 h-5 mt-0.5 accent-emerald-400 rounded shrink-0"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="text-sm font-extrabold text-white leading-snug">
                                      {idx + 1}. {d.nama}
                                    </div>
                                    <div className="text-xs text-cyan-200/90 mt-0.5 flex items-start gap-1">
                                      <MapPin className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                                      <span className="break-words">{alamatText}</span>
                                    </div>
                                    {d.nik && (
                                      <div className="text-[11px] text-slate-400 mt-0.5">
                                        NIK: {d.nik}
                                      </div>
                                    )}
                                  </div>
                                </label>

                                <div className="flex items-center justify-between gap-2 pl-8">
                                  {isHadir ? (
                                    <span className="px-3 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 text-xs font-bold">
                                      Hadir
                                    </span>
                                  ) : (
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
                                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-950 border border-rose-400/50 text-xs font-bold text-rose-200"
                                    >
                                      <option value="Izin">Tidak Hadir — Izin</option>
                                      <option value="Sakit">Tidak Hadir — Sakit</option>
                                      <option value="Alfa">Tidak Hadir — Alfa</option>
                                    </select>
                                  )}
                                </div>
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
        /* Sub Menu Rekap: Per Nama Penerima & Rekap Bulanan */
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-cyan-400/25 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="grid grid-cols-2 sm:flex gap-2">
              <button
                type="button"
                onClick={() => setRekapMode("PENERIMA")}
                className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border ${
                  rekapMode === "PENERIMA"
                    ? "bg-amber-400 text-slate-950 border-amber-300"
                    : "bg-slate-950 text-blue-100 border-white/15"
                }`}
              >
                Per Nama Penerima
              </button>
              <button
                type="button"
                onClick={() => setRekapMode("BULANAN")}
                className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border ${
                  rekapMode === "BULANAN"
                    ? "bg-emerald-400 text-slate-950 border-emerald-300"
                    : "bg-slate-950 text-blue-100 border-white/15"
                }`}
              >
                Rekap Bulanan
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={rekapTahunan.year}
                onChange={(e) => setFilterTahun(e.target.value)}
                className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    Tahun {y}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleExportRekapCsv}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" /> CSV
              </button>
              <button
                type="button"
                onClick={handlePrintRekap}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" /> Print
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center text-xs font-bold">
            <div className="p-2.5 rounded-xl bg-slate-950 border border-white/10">
              <div className="text-slate-400 text-[11px]">Kegiatan</div>
              <div className="text-white text-base">{rekapTahunan.totalKegiatan}x</div>
            </div>
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-400/30">
              <div className="text-rose-200 text-[11px]">Penerima Tdk Hadir</div>
              <div className="text-rose-300 text-base">{rekapTahunan.penerimaTerdampak} org</div>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/30">
              <div className="text-amber-200 text-[11px]">Total Absen Tdk Hadir</div>
              <div className="text-amber-300 text-base">{rekapTahunan.totalTidakHadir}x</div>
            </div>
          </div>

          {rekapMode === "PENERIMA" ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  value={rekapSearch}
                  onChange={(e) => setRekapSearch(e.target.value)}
                  placeholder="Cari nama penerima (mis: ZAEN), alamat, bulan..."
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
                />
                <select
                  value={rekapDesaFilter}
                  onChange={(e) => setRekapDesaFilter(e.target.value)}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
                >
                  <option value="SEMUA">Semua Desa/Kelurahan</option>
                  {desaOptions.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <label className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-white/15 text-sm text-rose-200 flex items-center gap-2 cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={onlyAbsentInRekap}
                    onChange={(e) => setOnlyAbsentInRekap(e.target.checked)}
                    className="w-4 h-4 accent-rose-400"
                  />
                  Hanya yg pernah tidak hadir
                </label>
              </div>

              <div className="space-y-2.5">
                {filteredRecipients.length === 0 ? (
                  <div className="p-6 rounded-xl bg-slate-950 text-center text-sm text-slate-400">
                    Tidak ada data rekap penerima yang cocok.
                  </div>
                ) : (
                  filteredRecipients.map((r, idx) => (
                    <div
                      key={r.key}
                      className={`p-3.5 rounded-xl border space-y-2 ${
                        r.tidakHadir > 0
                          ? "bg-rose-950/25 border-rose-400/35"
                          : "bg-slate-950/80 border-white/10"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm sm:text-base font-extrabold text-white">
                            {idx + 1}. {r.nama}
                          </div>
                          <div className="text-xs text-cyan-200/90 flex items-start gap-1 mt-0.5">
                            <MapPin className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                            <span>
                              {r.desa} · {formatAlamatLengkap(r.alamat, r.rtRw)}
                            </span>
                          </div>
                        </div>

                        <span
                          className={`px-3 py-1 rounded-full text-xs font-extrabold ${
                            r.tidakHadir > 0
                              ? "bg-rose-500/25 text-rose-200 border border-rose-400/40"
                              : "bg-emerald-500/20 text-emerald-300"
                          }`}
                        >
                          Tidak Hadir: {r.tidakHadir}x
                        </span>
                      </div>

                      <div className="text-xs text-amber-200 bg-slate-900/90 px-3 py-2 rounded-lg border border-white/10">
                        <b>Bulan Tidak Hadir:</b> {r.absentMonthsText}
                      </div>

                      <div className="grid grid-cols-4 gap-1.5 text-center text-xs font-bold">
                        <span className="py-1 rounded-lg bg-emerald-500/15 text-emerald-300">
                          Hadir {r.hadir}
                        </span>
                        <span className="py-1 rounded-lg bg-sky-500/15 text-sky-300">
                          Izin {r.izin}
                        </span>
                        <span className="py-1 rounded-lg bg-amber-500/15 text-amber-300">
                          Sakit {r.sakit}
                        </span>
                        <span className="py-1 rounded-lg bg-rose-500/15 text-rose-300">
                          Alfa {r.alfa}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : (
            <div className="space-y-2.5">
              {rekapTahunan.monthlyRows.map((m) => (
                <div
                  key={m.monthKey}
                  className="p-3.5 rounded-xl bg-slate-950/85 border border-white/10 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-extrabold text-white">
                      Bulan {m.label} {rekapTahunan.year}
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-xs font-bold">
                      <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-200">
                        {m.kegiatan} Kegiatan
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-200">
                        Tidak Hadir: {m.tidakHadirCount}x
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5 text-center text-xs font-bold">
                    <span className="py-1 rounded-lg bg-emerald-500/15 text-emerald-300">
                      Hadir {m.hadir}
                    </span>
                    <span className="py-1 rounded-lg bg-sky-500/15 text-sky-300">
                      Izin {m.izin}
                    </span>
                    <span className="py-1 rounded-lg bg-amber-500/15 text-amber-300">
                      Sakit {m.sakit}
                    </span>
                    <span className="py-1 rounded-lg bg-rose-500/15 text-rose-300">
                      Alfa {m.alfa}
                    </span>
                  </div>

                  <div className="text-xs text-slate-300">
                    <b className="text-amber-300">Nama Tidak Hadir:</b>{" "}
                    {m.tidakHadirNamesList.length > 0
                      ? m.tidakHadirNamesList.join(", ")
                      : "-"}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
