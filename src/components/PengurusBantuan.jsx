import React, { useEffect, useMemo, useState } from "react";
import { ref, push, update, remove } from "firebase/database";
import { db } from "../config/firebase";
import {
  UserCheck,
  Trash2,
  Pencil,
  Plus,
  X,
  Search,
  Users,
  Layers,
  GraduationCap,
  Phone,
  MapPin,
  Camera,
  CheckCircle2,
  AlertTriangle,
  Award,
  ChevronLeft,
  ChevronRight,
  UserSquare2,
  IdCard,
  CreditCard,
  FileText,
  Images,
  Maximize2,
  FolderOpen,
  CalendarCheck,
  Sparkles,
  ExternalLink,
  Compass,
} from "lucide-react";

const EMPTY_MEMBER = {
  nama: "",
  nik: "",
  hubungan: "Istri/Suami",
  umur: "",
  pekerjaan: "",
  keterangan: "",
  foto: "",
};

const EMPTY_COMPONENT = { jenis: "PKH", detail: "", nominal: "", status: "Aktif" };

const PHOTO_FIELDS = [
  { key: "fotoProfil", label: "Foto Orang / Profil", group: "Profil" },
  { key: "fotoRumah", label: "Foto Rumah", group: "Rumah & Usaha" },
  { key: "fotoUsaha", label: "Foto Usaha", group: "Rumah & Usaha" },
  { key: "fotoKtp", label: "Foto KTP", group: "Berkas Identitas" },
  { key: "fotoKk", label: "Foto KK", group: "Berkas Identitas" },
  { key: "fotoKks", label: "Foto KKS", group: "Berkas Identitas" },
  { key: "fotoLainnya", label: "Foto Lainnya", group: "Berkas Identitas" },
];

const EMPTY_FORM = {
  kpmId: "",
  nama: "",
  noKK: "",
  nik: "",
  nipOrId: "",
  jabatan: "Pendamping Sosial PKH",
  wilayah: "Kabupaten Tapin",
  desaKelurahan: "",
  kontak: "",
  email: "",
  status: "Aktif",
  graduasiStatus: "Belum Graduasi",
  graduasiTahun: "",
  graduasiCatatan: "",
  ringkasanCv: "",
  fotoProfil: "",
  fotoRumah: "",
  fotoUsaha: "",
  fotoKtp: "",
  fotoKk: "",
  fotoKks: "",
  fotoLainnya: "",
  anggotaKeluarga: [],
  komponen: [],
};

function pickField(obj, keys = []) {
  if (!obj || typeof obj !== "object") return "";
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && String(obj[k]).trim() !== "") {
      return String(obj[k]).trim();
    }
  }
  return "";
}

function getNoKK(obj) {
  return pickField(obj, ["noKK", "NO KK", "no_kk", "kk", "NOMOR KK"]);
}

function getNIK(obj) {
  return pickField(obj, ["nik", "NIK", "nikKpm", "NO NIK"]);
}

function getDesaKelurahan(obj) {
  return pickField(obj, [
    "desaKelurahan",
    "DESA/KELURAHAN",
    "desa",
    "kelurahan",
    "DESA",
    "KELURAHAN",
    "wilayah",
  ]);
}

function compressImageToDataUrl(file, maxWidth = 820, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Format gambar tidak valid."));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function sanitizePayload(form) {
  const desaVal = getDesaKelurahan(form);
  return {
    kpmId: String(form.kpmId || "").trim(),
    nama: String(form.nama || "").trim(),
    noKK: getNoKK(form),
    nik: getNIK(form),
    nipOrId: String(form.nipOrId || "").trim(),
    jabatan: String(form.jabatan || "").trim(),
    wilayah: String(form.wilayah || desaVal || "Kabupaten Tapin").trim(),
    desaKelurahan: desaVal,
    kontak: String(form.kontak || "").trim(),
    email: String(form.email || "").trim(),
    status: form.status || "Aktif",
    graduasiStatus: form.graduasiStatus || "Belum Graduasi",
    graduasiTahun: String(form.graduasiTahun || "").trim(),
    graduasiCatatan: String(form.graduasiCatatan || "").trim(),
    ringkasanCv: String(form.ringkasanCv || "").trim(),
    fotoProfil: form.fotoProfil || "",
    fotoRumah: form.fotoRumah || "",
    fotoUsaha: form.fotoUsaha || "",
    fotoKtp: form.fotoKtp || "",
    fotoKk: form.fotoKk || "",
    fotoKks: form.fotoKks || "",
    fotoLainnya: form.fotoLainnya || "",
    anggotaKeluarga: Array.isArray(form.anggotaKeluarga) ? form.anggotaKeluarga : [],
    komponen: Array.isArray(form.komponen) ? form.komponen : [],
    updatedAt: new Date().toISOString(),
  };
}

export default function PengurusBantuan({
  pengurusList = [],
  kpmList = [],
  anggotaList = [],
  berkasList = [],
  geotagList = [],
  kegiatanList = [],
  onNotify,
}) {
  const safeList = Array.isArray(pengurusList) ? pengurusList : [];
  const safeKpm = Array.isArray(kpmList) ? kpmList : [];
  const safeAnggota = Array.isArray(anggotaList) ? anggotaList : [];
  const safeBerkas = Array.isArray(berkasList) ? berkasList : [];
  const safeGeotag = Array.isArray(geotagList) ? geotagList : [];
  const safeKegiatan = Array.isArray(kegiatanList) ? kegiatanList : [];

  const [searchNoKK, setSearchNoKK] = useState("");
  const [searchNama, setSearchNama] = useState("");
  const [searchDesa, setSearchDesa] = useState("");
  const [filterGraduasi, setFilterGraduasi] = useState("SEMUA");
  const [selectedId, setSelectedId] = useState("");
  const [showPhotoGallery, setShowPhotoGallery] = useState(true);
  const [photoFilter, setPhotoFilter] = useState("SEMUA");
  const [lightbox, setLightbox] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [memberDraft, setMemberDraft] = useState(EMPTY_MEMBER);
  const [compDraft, setCompDraft] = useState(EMPTY_COMPONENT);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Gabungkan profil pengurus dengan data KPM terkait (NO KK, NIK, DESA/KELURAHAN)
  const normalizedList = useMemo(() => {
    const kpmById = new Map(safeKpm.map((k) => [String(k.id), k]));
    const base = safeList.map((p) => {
      const parent = p.kpmId ? kpmById.get(String(p.kpmId)) : null;
      const desaVal = getDesaKelurahan(p) || getDesaKelurahan(parent);
      return {
        ...p,
        noKK: getNoKK(p) || getNoKK(parent),
        nik: getNIK(p) || getNIK(parent),
        desaKelurahan: desaVal,
        wilayah: p.wilayah || desaVal || "Kabupaten Tapin",
      };
    });

    const knownKeys = new Set(
      base.map((p) => `${getNoKK(p)}|${getNIK(p)}|${String(p.nama || "").toLowerCase()}`)
    );

    // Sertakan KPM yang belum punya entri di pengurusList agar tetap bisa ditelusuri
    const kpmEntries = safeKpm
      .map((k) => {
        const noKK = getNoKK(k);
        const nik = getNIK(k);
        const nama = pickField(k, ["nama", "NAMA", "NAMA KEPALA KELUARGA", "kepalaKeluarga"]);
        const key = `${noKK}|${nik}|${nama.toLowerCase()}`;
        if (!nama && !noKK) return null;
        if (knownKeys.has(key)) return null;
        knownKeys.add(key);
        const desaVal = getDesaKelurahan(k);
        return {
          id: `kpm_${k.id}`,
          kpmId: k.id,
          _fromKpm: true,
          nama: nama || "Tanpa Nama",
          noKK,
          nik,
          desaKelurahan: desaVal,
          wilayah: desaVal || "Kabupaten Tapin",
          jabatan: "Keluarga Penerima Manfaat (KPM)",
          kontak: pickField(k, ["NO.TELPOM", "NO HP", "kontak", "hp"]),
          status: pickField(k, ["STATUS", "status"]) || "Aktif",
          graduasiStatus: pickField(k, ["GRADUASI", "graduasiStatus"]) || "Belum Graduasi",
          fotoProfil: pickField(k, ["fotoProfil", "foto", "photoURL"]),
          fotoRumah: pickField(k, ["fotoRumah"]),
          fotoUsaha: pickField(k, ["fotoUsaha"]),
          fotoKtp: pickField(k, ["fotoKtp"]),
          fotoKk: pickField(k, ["fotoKk"]),
          fotoKks: pickField(k, ["fotoKks"]),
          fotoLainnya: pickField(k, ["fotoLainnya"]),
          anggotaKeluarga: [],
          komponen: [],
        };
      })
      .filter(Boolean);

    return [...base, ...kpmEntries];
  }, [safeList, safeKpm]);

  const desaSuggestions = useMemo(() => {
    const s = new Set(
      normalizedList.map((p) => getDesaKelurahan(p)).filter(Boolean)
    );
    return Array.from(s).sort((a, b) => a.localeCompare(b, "id"));
  }, [normalizedList]);

  const filtered = useMemo(() => {
    const qKK = searchNoKK.trim().toLowerCase();
    const qNama = searchNama.trim().toLowerCase();
    const qDesa = searchDesa.trim().toLowerCase();

    return normalizedList.filter((p) => {
      const okGrad =
        filterGraduasi === "SEMUA" ||
        (p.graduasiStatus || "Belum Graduasi") === filterGraduasi;
      const kk = getNoKK(p).toLowerCase();
      const nama = String(p.nama || "").toLowerCase();
      const desa = getDesaKelurahan(p).toLowerCase();

      const okKK = !qKK || kk.includes(qKK);
      const okNama = !qNama || nama.includes(qNama);
      const okDesa = !qDesa || desa.includes(qDesa);

      return okGrad && okKK && okNama && okDesa;
    });
  }, [normalizedList, searchNoKK, searchNama, searchDesa, filterGraduasi]);

  useEffect(() => {
    if (filtered.length === 0) {
      setSelectedId("");
      return;
    }
    if (!filtered.some((item) => String(item.id) === String(selectedId))) {
      setSelectedId(String(filtered[0].id));
    }
  }, [filtered, selectedId]);

  const activeIndex = useMemo(
    () => filtered.findIndex((item) => String(item.id) === String(selectedId)),
    [filtered, selectedId]
  );

  const activeProfile = activeIndex >= 0 ? filtered[activeIndex] : null;

  const activeMembers = useMemo(() => {
    if (!activeProfile) return [];
    const embedded = Array.isArray(activeProfile.anggotaKeluarga)
      ? activeProfile.anggotaKeluarga
      : [];
    const activeKK = getNoKK(activeProfile);
    const activeNIK = getNIK(activeProfile);

    const related = safeAnggota.filter(
      (a) =>
        (activeProfile.kpmId && String(a.kpmId) === String(activeProfile.kpmId)) ||
        (activeKK && getNoKK(a) === activeKK) ||
        (activeNIK && getNIK(a) === activeNIK) ||
        (activeProfile.nama &&
          String(a.kepalaKeluarga || a["NAMA KPM"] || "").toLowerCase() ===
            String(activeProfile.nama).toLowerCase())
    );

    const combined = [...embedded, ...related];
    const seen = new Set();
    return combined.filter((m, idx) => {
      const key = `${String(m.nik || m.NIK || "")}|${String(
        m.nama || m["NAMA ANGGOTA"] || idx
      ).toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [activeProfile, safeAnggota]);

  const activeComponents = useMemo(
    () => (Array.isArray(activeProfile?.komponen) ? activeProfile.komponen : []),
    [activeProfile]
  );

  // Relasi menu lain: Berkas Drive, Titik Geotag, Kegiatan
  const relatedBerkas = useMemo(() => {
    if (!activeProfile) return [];
    const kk = getNoKK(activeProfile);
    const nama = String(activeProfile.nama || "").toLowerCase();
    const desa = getDesaKelurahan(activeProfile).toLowerCase();
    const matches = safeBerkas.filter((b) => {
      const blob = JSON.stringify(b).toLowerCase();
      return (kk && blob.includes(kk)) || (nama && blob.includes(nama)) || (desa && blob.includes(desa));
    });
    return matches.length > 0 ? matches : safeBerkas.slice(0, 4);
  }, [activeProfile, safeBerkas]);

  const relatedGeotag = useMemo(() => {
    if (!activeProfile) return [];
    const kk = getNoKK(activeProfile);
    const nama = String(activeProfile.nama || "").toLowerCase();
    const desa = getDesaKelurahan(activeProfile).toLowerCase();
    const matches = safeGeotag.filter((g) => {
      const blob = JSON.stringify(g).toLowerCase();
      return (kk && blob.includes(kk)) || (nama && blob.includes(nama)) || (desa && blob.includes(desa));
    });
    return matches.length > 0 ? matches : safeGeotag.slice(0, 4);
  }, [activeProfile, safeGeotag]);

  const relatedKegiatan = useMemo(() => {
    if (!activeProfile) return [];
    const desa = getDesaKelurahan(activeProfile).toLowerCase();
    const matches = safeKegiatan.filter((k) => {
      const blob = JSON.stringify(k).toLowerCase();
      return desa && blob.includes(desa);
    });
    return matches.length > 0 ? matches : safeKegiatan.slice(0, 4);
  }, [activeProfile, safeKegiatan]);

  const allPhotos = useMemo(() => {
    if (!activeProfile) return [];
    const items = [];

    const pushPhoto = (id, category, label, src, meta) => {
      if (src) items.push({ id, category, label, src, meta });
    };

    pushPhoto("fotoProfil", "PROFIL", "Foto Orang / Profil", activeProfile.fotoProfil, activeProfile.nama);
    pushPhoto("fotoRumah", "RUMAH", "Foto Rumah", activeProfile.fotoRumah, getDesaKelurahan(activeProfile) || "Rumah KPM");
    pushPhoto("fotoUsaha", "USAHA", "Foto Usaha", activeProfile.fotoUsaha, "Dokumentasi Usaha");
    pushPhoto("fotoKtp", "DOKUMEN", "Foto KTP", activeProfile.fotoKtp, `NIK: ${getNIK(activeProfile) || "-"}`);
    pushPhoto("fotoKk", "DOKUMEN", "Foto KK", activeProfile.fotoKk, `No. KK: ${getNoKK(activeProfile) || "-"}`);
    pushPhoto("fotoKks", "DOKUMEN", "Foto KKS", activeProfile.fotoKks, "Kartu Keluarga Sejahtera");
    pushPhoto("fotoLainnya", "DOKUMEN", "Foto Lainnya", activeProfile.fotoLainnya, "Lampiran Tambahan");

    activeMembers.forEach((m, idx) => {
      const mFoto = m.foto || m.fotoProfil || m.photoURL || "";
      const mNama = m.nama || m["NAMA ANGGOTA"] || `Anggota ${idx + 1}`;
      pushPhoto(
        `member_${m.id || idx}`,
        "KELUARGA",
        `Foto Anggota: ${mNama}`,
        mFoto,
        `${m.hubungan || m.HUBUNGAN || "Keluarga"} · NIK: ${getNIK(m) || "-"}`
      );
    });

    safeGeotag.forEach((g, idx) => {
      const gFoto = g.foto || g.photoURL || g.imageUrl || "";
      pushPhoto(
        `geo_${g.id || idx}`,
        "GEOTAG",
        `Geotag: ${g.judul || g.nama || `Titik ${idx + 1}`}`,
        gFoto,
        g.alamat || g.desa || "Lokasi Geotag"
      );
    });

    return items;
  }, [activeProfile, activeMembers, safeGeotag]);

  const filteredPhotos = useMemo(() => {
    if (photoFilter === "SEMUA") return allPhotos;
    return allPhotos.filter((item) => item.category === photoFilter);
  }, [allPhotos, photoFilter]);

  const stats = useMemo(() => {
    const total = normalizedList.length;
    const graduasi = normalizedList.filter(
      (p) =>
        (p.graduasiStatus || "").toLowerCase().includes("graduasi") &&
        !String(p.graduasiStatus).startsWith("Belum")
    ).length;
    const totalArt = safeAnggota.length;
    const totalKomp = normalizedList.reduce(
      (acc, p) => acc + (Array.isArray(p.komponen) ? p.komponen.length : 0),
      0
    );
    return { total, graduasi, totalArt, totalKomp };
  }, [normalizedList, safeAnggota]);

  const goPrev = () => {
    if (filtered.length === 0) return;
    const nextIdx = activeIndex <= 0 ? filtered.length - 1 : activeIndex - 1;
    setSelectedId(String(filtered[nextIdx].id));
  };

  const goNext = () => {
    if (filtered.length === 0) return;
    const nextIdx = activeIndex >= filtered.length - 1 ? 0 : activeIndex + 1;
    setSelectedId(String(filtered[nextIdx].id));
  };

  const openCreate = () => {
    setEditingItem(null);
    const firstKpm = safeKpm[0] || null;
    const desaVal = getDesaKelurahan(firstKpm);
    setForm({
      ...EMPTY_FORM,
      kpmId: firstKpm?.id || "",
      noKK: getNoKK(firstKpm),
      nik: getNIK(firstKpm),
      desaKelurahan: desaVal,
      wilayah: desaVal || "Kabupaten Tapin",
    });
    setMemberDraft(EMPTY_MEMBER);
    setCompDraft(EMPTY_COMPONENT);
    setErrorMsg("");
    setModalOpen(true);
  };

  const openEdit = (item) => {
    if (!item) return;
    setEditingItem(item);
    setForm({
      ...EMPTY_FORM,
      ...item,
      noKK: getNoKK(item),
      nik: getNIK(item),
      desaKelurahan: getDesaKelurahan(item),
      anggotaKeluarga: Array.isArray(item.anggotaKeluarga) ? item.anggotaKeluarga : [],
      komponen: Array.isArray(item.komponen) ? item.komponen : [],
    });
    setMemberDraft(EMPTY_MEMBER);
    setCompDraft(EMPTY_COMPONENT);
    setErrorMsg("");
    setModalOpen(true);
  };

  const handlePhotoUpload = async (field, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg("");
    try {
      const dataUrl = await compressImageToDataUrl(
        file,
        field === "fotoProfil" ? 640 : 900,
        0.72
      );
      setForm((prev) => ({ ...prev, [field]: dataUrl }));
    } catch (err) {
      setErrorMsg(err.message || "Gagal memproses foto.");
    } finally {
      e.target.value = "";
    }
  };

  const handleMemberPhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg("");
    try {
      const dataUrl = await compressImageToDataUrl(file, 640, 0.72);
      setMemberDraft((prev) => ({ ...prev, foto: dataUrl }));
    } catch (err) {
      setErrorMsg(err.message || "Gagal memproses foto anggota.");
    } finally {
      e.target.value = "";
    }
  };

  const addMember = () => {
    if (!memberDraft.nama.trim()) return;
    setForm((prev) => ({
      ...prev,
      anggotaKeluarga: [...prev.anggotaKeluarga, { ...memberDraft, id: `art_${Date.now()}` }],
    }));
    setMemberDraft(EMPTY_MEMBER);
  };

  const removeMember = (idx) => {
    setForm((prev) => ({
      ...prev,
      anggotaKeluarga: prev.anggotaKeluarga.filter((_, i) => i !== idx),
    }));
  };

  const addComponent = () => {
    if (!compDraft.jenis.trim() && !compDraft.detail.trim()) return;
    setForm((prev) => ({
      ...prev,
      komponen: [...prev.komponen, { ...compDraft, id: `komp_${Date.now()}` }],
    }));
    setCompDraft(EMPTY_COMPONENT);
  };

  const removeComponent = (idx) => {
    setForm((prev) => ({
      ...prev,
      komponen: prev.komponen.filter((_, i) => i !== idx),
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.nama.trim()) return;
    setSaving(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const payload = sanitizePayload(form);
      if (editingItem && !editingItem._fromKpm) {
        await update(ref(db, `pengurus/${editingItem.id}`), payload);
        setSelectedId(String(editingItem.id));
        setStatusMsg(`Profil CV "${payload.nama}" berhasil diperbarui.`);
        onNotify?.("Profil Diperbarui", `Data ${payload.nama} tersimpan.`);
      } else {
        const created = await push(ref(db, "pengurus"), {
          ...payload,
          createdAt: new Date().toISOString(),
        });
        if (created.key) setSelectedId(created.key);
        setStatusMsg(`Profil CV "${payload.nama}" berhasil disimpan ke database.`);
        onNotify?.("Profil Tersimpan", `Data ${payload.nama} tersimpan.`);
      }
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(`Gagal menyimpan ke database: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item) => {
    if (!item) return;
    if (item._fromKpm) {
      setErrorMsg("Profil ini berasal dari Data KPM. Hapus/ubah datanya di menu Data KPM.");
      return;
    }
    if (!window.confirm(`Hapus profil "${item.nama || item.id}"?`)) return;
    setErrorMsg("");
    try {
      await remove(ref(db, `pengurus/${item.id}`));
      setStatusMsg(`Profil "${item.nama}" dihapus.`);
      onNotify?.("Dihapus", `Profil ${item.nama} dihapus.`);
    } catch (err) {
      setErrorMsg(`Gagal menghapus data: ${err.message}`);
    }
  };

  const isGrad =
    activeProfile &&
    (activeProfile.graduasiStatus || "").includes("Graduasi") &&
    !String(activeProfile.graduasiStatus).startsWith("Belum");

  return (
    <div className="space-y-4">
      {/* Header Futuristik Terpadu */}
      <div className="relative overflow-hidden rounded-3xl border border-cyan-400/30 bg-gradient-to-br from-[#06152B] via-[#0B254E] to-[#1A1B3A] p-5 sm:p-6 shadow-[0_20px_60px_rgba(2,132,199,0.18)]">
        <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-cyan-400/15 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-20 w-72 h-72 rounded-full bg-amber-400/15 blur-3xl pointer-events-none" />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-cyan-400/15 border border-cyan-300/35 px-3 py-1 text-[11px] font-semibold text-cyan-200 mb-2">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" /> Unified KPM · Anggota · Berkas · Geotag · Kegiatan
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
              <Award className="w-6 h-6 text-amber-300" />
              Profil Lengkap Pengurus & SDM Bantuan
            </h2>
            <p className="text-xs text-cyan-100/75 mt-1">
              Cari berdasarkan NO KK, NAMA, atau DESA/KELURAHAN · Terhubung real-time ke seluruh modul.
            </p>
          </div>
          <button
            onClick={openCreate}
            className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-amber-400 via-orange-400 to-amber-500 text-slate-950 font-extrabold text-xs inline-flex items-center gap-2 shadow-[0_0_25px_rgba(251,191,36,0.35)] hover:brightness-105 transition shrink-0"
          >
            <Plus className="w-4 h-4" /> Tambah Profil CV
          </button>
        </div>

        <div className="relative grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mt-5">
          <div className="rounded-2xl bg-slate-950/55 border border-cyan-300/20 backdrop-blur-md p-3">
            <p className="text-[10px] uppercase tracking-wider text-cyan-200/75">Total Profil</p>
            <p className="text-lg font-extrabold text-white mt-0.5 tabular-nums">{stats.total}</p>
          </div>
          <div className="rounded-2xl bg-slate-950/55 border border-emerald-300/20 backdrop-blur-md p-3">
            <p className="text-[10px] uppercase tracking-wider text-emerald-200/80">Tergarduasi</p>
            <p className="text-lg font-extrabold text-emerald-300 mt-0.5 tabular-nums">{stats.graduasi}</p>
          </div>
          <div className="rounded-2xl bg-slate-950/55 border border-amber-300/20 backdrop-blur-md p-3">
            <p className="text-[10px] uppercase tracking-wider text-amber-200/80">Anggota Keluarga</p>
            <p className="text-lg font-extrabold text-amber-300 mt-0.5 tabular-nums">{stats.totalArt}</p>
          </div>
          <div className="rounded-2xl bg-slate-950/55 border border-sky-300/20 backdrop-blur-md p-3">
            <p className="text-[10px] uppercase tracking-wider text-sky-200/80">Komponen</p>
            <p className="text-lg font-extrabold text-sky-300 mt-0.5 tabular-nums">{stats.totalKomp}</p>
          </div>
          <div className="rounded-2xl bg-slate-950/55 border border-purple-300/20 backdrop-blur-md p-3">
            <p className="text-[10px] uppercase tracking-wider text-purple-200/80">Berkas Drive</p>
            <p className="text-lg font-extrabold text-purple-200 mt-0.5 tabular-nums">{safeBerkas.length}</p>
          </div>
          <div className="rounded-2xl bg-slate-950/55 border border-teal-300/20 backdrop-blur-md p-3">
            <p className="text-[10px] uppercase tracking-wider text-teal-200/80">Geotag & Kegiatan</p>
            <p className="text-lg font-extrabold text-teal-200 mt-0.5 tabular-nums">
              {safeGeotag.length} / {safeKegiatan.length}
            </p>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-2xl bg-red-500/20 border border-red-300/40 text-red-100 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div className="p-3 rounded-2xl bg-emerald-500/20 border border-emerald-300/40 text-emerald-100 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {statusMsg}
        </div>
      )}

      {/* Panel Pencarian Khusus (NO KK, NAMA, DESA/KELURAHAN) & Dropdown */}
      <div className="rounded-3xl bg-slate-950/75 border border-cyan-400/25 backdrop-blur-xl p-4 space-y-3 shadow-xl">
        <div className="flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center">
          <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-2">
            <label
              htmlFor="select-profil-cv"
              className="text-xs font-bold text-cyan-300 inline-flex items-center gap-1.5 shrink-0"
            >
              <UserSquare2 className="w-4 h-4" /> Pilih Profil:
            </label>
            <select
              id="select-profil-cv"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-cyan-400/35 text-xs font-semibold text-white focus:outline-none focus:border-amber-400"
            >
              {filtered.length === 0 ? (
                <option value="">Tidak ada profil ditemukan</option>
              ) : (
                filtered.map((p, idx) => (
                  <option key={p.id} value={String(p.id)}>
                    {idx + 1}. {p.nama || "Tanpa Nama"} · KK: {getNoKK(p) || "-"} — {getDesaKelurahan(p) || "-"}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={goPrev}
              disabled={filtered.length <= 1}
              className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs text-white inline-flex items-center gap-1"
            >
              <ChevronLeft className="w-4 h-4" /> Prev
            </button>
            <span className="px-2.5 text-[11px] text-cyan-200 tabular-nums font-semibold">
              {filtered.length === 0 ? "0 / 0" : `${activeIndex + 1} / ${filtered.length}`}
            </span>
            <button
              type="button"
              onClick={goNext}
              disabled={filtered.length <= 1}
              className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs text-white inline-flex items-center gap-1"
            >
              Next <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-cyan-300/70 absolute left-3 top-2.5" />
            <input
              value={searchNoKK}
              onChange={(e) => setSearchNoKK(e.target.value)}
              placeholder="Cari NO KK..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900/90 border border-white/15 text-xs text-white focus:outline-none focus:border-cyan-400"
            />
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-amber-300/70 absolute left-3 top-2.5" />
            <input
              value={searchNama}
              onChange={(e) => setSearchNama(e.target.value)}
              placeholder="Cari NAMA..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900/90 border border-white/15 text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </div>
          <div className="relative">
            <MapPin className="w-4 h-4 text-emerald-300/70 absolute left-3 top-2.5" />
            <input
              list="desa-suggestions-list"
              value={searchDesa}
              onChange={(e) => setSearchDesa(e.target.value)}
              placeholder="Cari DESA/KELURAHAN..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900/90 border border-white/15 text-xs text-white focus:outline-none focus:border-emerald-400"
            />
            <datalist id="desa-suggestions-list">
              {desaSuggestions.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </div>
          <select
            value={filterGraduasi}
            onChange={(e) => setFilterGraduasi(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white"
          >
            <option value="SEMUA">Semua Status Graduasi</option>
            <option value="Belum Graduasi">Belum Graduasi</option>
            <option value="Graduasi Mandiri">Graduasi Mandiri</option>
            <option value="Graduasi Sejahtera">Graduasi Sejahtera</option>
            <option value="Graduasi Alamiah">Graduasi Alamiah</option>
          </select>
        </div>
      </div>

      {/* Showcase 1 Profil CV Futuristik */}
      {!activeProfile ? (
        <div className="rounded-3xl border border-dashed border-cyan-400/25 p-10 text-center text-xs text-slate-400">
          Belum ada profil yang cocok dengan filter. Klik <b>Tambah Profil CV</b> atau reset pencarian.
        </div>
      ) : (
        <div className="rounded-3xl overflow-hidden bg-gradient-to-b from-slate-900/95 to-[#061122] border border-cyan-400/30 shadow-2xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 border-b border-white/10">
            {/* Foto Besar di Kiri */}
            <div className="lg:col-span-4 bg-slate-950/85 p-5 flex flex-col items-center justify-center border-b lg:border-b-0 lg:border-r border-white/10">
              <button
                type="button"
                onClick={() =>
                  activeProfile.fotoProfil &&
                  setLightbox({
                    title: `Foto Profil — ${activeProfile.nama}`,
                    src: activeProfile.fotoProfil,
                    meta: `No. KK: ${getNoKK(activeProfile) || "-"} · NIK: ${getNIK(activeProfile) || "-"}`,
                  })
                }
                className="relative w-full max-w-[290px] aspect-[3/4] rounded-2xl overflow-hidden border-2 border-cyan-400/75 bg-slate-900 shadow-[0_0_30px_rgba(34,211,238,0.2)] group"
              >
                {activeProfile.fotoProfil ? (
                  <>
                    <img
                      src={activeProfile.fotoProfil}
                      alt={activeProfile.nama}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    />
                    <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-black/75 text-white text-[10px] inline-flex items-center gap-1">
                      <Maximize2 className="w-3 h-3" /> Perbesar
                    </span>
                  </>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-cyan-300 gap-2">
                    <span className="text-4xl font-extrabold">
                      {(activeProfile.nama || "?").slice(0, 2).toUpperCase()}
                    </span>
                    <span className="text-[11px] text-slate-400">Belum ada foto profil</span>
                  </div>
                )}
              </button>
            </div>

            {/* Biodata Lengkap di Kanan */}
            <div className="lg:col-span-8 p-6 flex flex-col justify-between gap-5 bg-gradient-to-br from-[#0A254A] via-[#0E2440] to-[#071324]">
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          isGrad
                            ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/35"
                            : "bg-amber-500/15 text-amber-200 border border-amber-400/30"
                        }`}
                      >
                        <GraduationCap className="w-3.5 h-3.5 inline mr-1" />
                        {activeProfile.graduasiStatus || "Belum Graduasi"}
                        {activeProfile.graduasiTahun ? ` · ${activeProfile.graduasiTahun}` : ""}
                      </span>
                      {activeProfile._fromKpm && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] bg-cyan-500/15 text-cyan-200 border border-cyan-400/30">
                          Terhubung dari Data KPM
                        </span>
                      )}
                    </div>
                    <h3 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                      {activeProfile.nama}
                    </h3>
                    <p className="text-xs font-semibold text-amber-300">
                      {activeProfile.jabatan || "-"}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => openEdit(activeProfile)}
                      className="px-4 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-300/35 text-cyan-100 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Pencil className="w-4 h-4" /> Edit CV
                    </button>
                    {!activeProfile._fromKpm && (
                      <button
                        onClick={() => handleDelete(activeProfile)}
                        className="px-3.5 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/35 border border-red-400/30 text-red-200 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Trash2 className="w-4 h-4" /> Hapus
                      </button>
                    )}
                  </div>
                </div>

                {/* Grid Biodata */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-2xl bg-slate-950/55 border border-white/10 p-3">
                    <p className="text-[10px] uppercase text-slate-400 flex items-center gap-1">
                      <CreditCard className="w-3.5 h-3.5 text-amber-300" /> Nomor KK
                    </p>
                    <p className="font-bold text-white mt-0.5 tabular-nums">
                      {getNoKK(activeProfile) || "-"}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-slate-950/55 border border-white/10 p-3">
                    <p className="text-[10px] uppercase text-slate-400 flex items-center gap-1">
                      <IdCard className="w-3.5 h-3.5 text-cyan-300" /> NIK
                    </p>
                    <p className="font-bold text-white mt-0.5 tabular-nums">
                      {getNIK(activeProfile) || "-"}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-slate-950/55 border border-white/10 p-3">
                    <p className="text-[10px] uppercase text-slate-400 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-emerald-300" /> Desa/Kelurahan & Wilayah
                    </p>
                    <p className="font-semibold text-white mt-0.5">
                      {getDesaKelurahan(activeProfile) || "-"} · {activeProfile.wilayah || "-"}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-slate-950/55 border border-white/10 p-3">
                    <p className="text-[10px] uppercase text-slate-400 flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-amber-300" /> Kontak / HP
                    </p>
                    <p className="font-semibold text-white mt-0.5">
                      {activeProfile.kontak || "-"}
                    </p>
                  </div>
                </div>

                {/* Ringkasan & Graduasi */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 mb-1">
                      Ringkasan CV
                    </p>
                    <p className="text-xs text-slate-200 leading-relaxed">
                      {activeProfile.ringkasanCv || "Belum ada ringkasan profil."}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 mb-1">
                      Catatan Graduasi
                    </p>
                    <p className="text-xs text-slate-200 leading-relaxed">
                      {activeProfile.graduasiCatatan || "Belum ada catatan graduasi."}
                    </p>
                  </div>
                </div>
              </div>

              {/* Tombol Akses Galeri Foto & Ringkasan Modul */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-slate-200 inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-amber-300" /> {activeMembers.length} Anggota
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-slate-200 inline-flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-cyan-300" /> {activeComponents.length} Komponen
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-slate-200 inline-flex items-center gap-1">
                    <Images className="w-3.5 h-3.5 text-emerald-300" /> {allPhotos.length} Foto
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPhotoGallery((v) => !v)}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-500 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5"
                >
                  <Images className="w-4 h-4" />
                  {showPhotoGallery ? "Sembunyikan Foto-Foto" : "Foto-Foto"}
                </button>
              </div>
            </div>
          </div>

          {/* Bagian Bawah: Anggota Keluarga, Komponen, Berkas Drive, Geotag, Kegiatan & Galeri Foto */}
          <div className="p-6 space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-2">
                  <Users className="w-4 h-4" /> Anggota Keluarga ({activeMembers.length})
                </h4>
                {activeMembers.length === 0 ? (
                  <p className="text-xs text-slate-400">Belum ada anggota keluarga tercatat.</p>
                ) : (
                  <div className="divide-y divide-white/10 text-xs">
                    {activeMembers.map((m, idx) => {
                      const mFoto = m.foto || m.fotoProfil || m.photoURL || "";
                      const mNama = m.nama || m["NAMA ANGGOTA"] || "-";
                      return (
                        <div key={m.id || idx} className="py-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-white truncate">{mNama}</p>
                            <p className="text-[11px] text-slate-400">
                              {m.hubungan || m.HUBUNGAN || "Anggota"}
                              {getNIK(m) ? ` · NIK: ${getNIK(m)}` : ""}
                              {m.umur ? ` · ${m.umur} th` : ""}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[11px] text-amber-200">
                              {m.pekerjaan || m.PEKERJAAN || "-"}
                            </span>
                            {mFoto && (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightbox({
                                    title: `Foto Anggota — ${mNama}`,
                                    src: mFoto,
                                    meta: `${m.hubungan || "Keluarga"} · NIK: ${getNIK(m) || "-"}`,
                                  })
                                }
                                className="px-2 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 text-[10px] font-semibold inline-flex items-center gap-1"
                              >
                                <Camera className="w-3 h-3" /> Foto
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-2">
                  <Layers className="w-4 h-4" /> Komponen ({activeComponents.length})
                </h4>
                {activeComponents.length === 0 ? (
                  <p className="text-xs text-slate-400">Belum ada komponen tercatat.</p>
                ) : (
                  <div className="divide-y divide-white/10 text-xs">
                    {activeComponents.map((c, idx) => (
                      <div key={c.id || idx} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-white">{c.jenis || "-"}</p>
                          <p className="text-[11px] text-slate-400">{c.detail || "-"}</p>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-500/15 text-emerald-300 border border-emerald-400/25">
                          {c.status || "Aktif"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Integrasi Modul Lain: Berkas Drive, Geotag & Kegiatan */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-2xl bg-slate-950/60 border border-purple-400/20 p-4 space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-purple-200 flex items-center gap-2">
                  <FolderOpen className="w-4 h-4" /> Berkas Drive ({relatedBerkas.length})
                </h4>
                {relatedBerkas.length === 0 ? (
                  <p className="text-[11px] text-slate-400">Belum ada berkas terkait.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {relatedBerkas.map((b, i) => (
                      <div key={b.id || i} className="p-2.5 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between gap-2">
                        <span className="truncate text-white">{b.nama || b.judul || b.fileName || `Berkas ${i + 1}`}</span>
                        {(b.url || b.link) && (
                          <a
                            href={b.url || b.link}
                            target="_blank"
                            rel="noreferrer"
                            className="text-cyan-300 hover:underline shrink-0 inline-flex items-center gap-0.5 text-[10px]"
                          >
                            Buka <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-slate-950/60 border border-teal-400/20 p-4 space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-teal-200 flex items-center gap-2">
                  <Compass className="w-4 h-4" /> Titik Geotag ({relatedGeotag.length})
                </h4>
                {relatedGeotag.length === 0 ? (
                  <p className="text-[11px] text-slate-400">Belum ada titik geotag.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {relatedGeotag.map((g, i) => (
                      <div key={g.id || i} className="p-2.5 rounded-xl bg-white/5 border border-white/10">
                        <p className="font-semibold text-white truncate">{g.judul || g.nama || `Titik ${i + 1}`}</p>
                        <p className="text-[10px] text-slate-400 truncate">
                          {g.lat && g.lng ? `${g.lat}, ${g.lng}` : g.alamat || "Koordinat tersimpan"}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-slate-950/60 border border-amber-400/20 p-4 space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-200 flex items-center gap-2">
                  <CalendarCheck className="w-4 h-4" /> Kegiatan ({relatedKegiatan.length})
                </h4>
                {relatedKegiatan.length === 0 ? (
                  <p className="text-[11px] text-slate-400">Belum ada kegiatan tercatat.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {relatedKegiatan.map((k, i) => (
                      <div key={k.id || i} className="p-2.5 rounded-xl bg-white/5 border border-white/10">
                        <p className="font-semibold text-white truncate">{k.judul || k.nama || k.kegiatan || `Kegiatan ${i + 1}`}</p>
                        <p className="text-[10px] text-slate-400 truncate">{k.tanggal || k.desa || "Terjadwal"}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Galeri Foto Lengkap */}
            {showPhotoGallery && (
              <div className="rounded-2xl bg-slate-950/75 border border-cyan-400/20 p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-2">
                    <Images className="w-4 h-4" /> Galeri Foto Lengkap ({filteredPhotos.length})
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: "SEMUA", label: "Semua" },
                      { id: "PROFIL", label: "Profil" },
                      { id: "RUMAH", label: "Rumah" },
                      { id: "USAHA", label: "Usaha" },
                      { id: "KELUARGA", label: "Anggota Keluarga" },
                      { id: "DOKUMEN", label: "KTP / KK / KKS" },
                      { id: "GEOTAG", label: "Geotag" },
                    ].map((tabBtn) => (
                      <button
                        key={tabBtn.id}
                        type="button"
                        onClick={() => setPhotoFilter(tabBtn.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                          photoFilter === tabBtn.id
                            ? "bg-cyan-400 text-slate-950"
                            : "bg-white/5 text-slate-300 hover:bg-white/10"
                        }`}
                      >
                        {tabBtn.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredPhotos.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-slate-400">
                    Belum ada foto pada kategori ini. Klik <b>Edit CV</b> untuk mengunggah foto rumah, usaha, anggota keluarga, KTP, KK, atau KKS.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {filteredPhotos.map((ph) => (
                      <button
                        key={ph.id}
                        type="button"
                        onClick={() =>
                          setLightbox({ title: ph.label, src: ph.src, meta: ph.meta })
                        }
                        className="group text-left rounded-2xl overflow-hidden bg-slate-900 border border-white/10 hover:border-cyan-400/60 transition"
                      >
                        <div className="h-44 bg-slate-950 overflow-hidden relative">
                          <img
                            src={ph.src}
                            alt={ph.label}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                          />
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/75 text-[10px] text-cyan-200">
                            {ph.category}
                          </span>
                        </div>
                        <div className="p-2.5">
                          <p className="text-xs font-semibold text-white truncate">{ph.label}</p>
                          <p className="text-[10px] text-slate-400 truncate">{ph.meta || "-"}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Lightbox Foto */}
      {lightbox && (
        <div
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl rounded-2xl overflow-hidden bg-slate-950 border border-cyan-400/40 shadow-2xl"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
              <div>
                <p className="text-sm font-bold text-white">{lightbox.title}</p>
                <p className="text-[11px] text-slate-400">{lightbox.meta}</p>
              </div>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 flex items-center justify-center max-h-[78vh] overflow-auto">
              <img
                src={lightbox.src}
                alt={lightbox.title}
                className="max-h-[72vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal Form Tambah / Edit Profil CV */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
          <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl bg-[#07152B] border border-cyan-400/35 p-5 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  {editingItem && !editingItem._fromKpm
                    ? "Edit Profil CV Pengurus"
                    : "Simpan / Buat Profil CV Pengurus"}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Lengkapi identitas, No. KK, NIK, Desa/Kelurahan, graduasi, foto profil/rumah/usaha/KTP/KK/KKS, dan anggota keluarga.
                </p>
              </div>
              <button onClick={() => setModalOpen(false)} className="text-slate-300 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] text-cyan-200 mb-1">Nama Lengkap *</label>
                  <input
                    required
                    value={form.nama}
                    onChange={(e) => setForm({ ...form, nama: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-cyan-200 mb-1">Nomor KK</label>
                  <input
                    value={form.noKK}
                    onChange={(e) => setForm({ ...form, noKK: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-cyan-200 mb-1">NIK</label>
                  <input
                    value={form.nik}
                    onChange={(e) => setForm({ ...form, nik: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-cyan-200 mb-1">Desa / Kelurahan</label>
                  <input
                    value={form.desaKelurahan}
                    onChange={(e) => setForm({ ...form, desaKelurahan: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-cyan-200 mb-1">Jabatan / Peran</label>
                  <input
                    value={form.jabatan}
                    onChange={(e) => setForm({ ...form, jabatan: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-cyan-200 mb-1">Wilayah Tugas</label>
                  <input
                    value={form.wilayah}
                    onChange={(e) => setForm({ ...form, wilayah: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-cyan-200 mb-1">No. HP / WA</label>
                  <input
                    value={form.kontak}
                    onChange={(e) => setForm({ ...form, kontak: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-cyan-200 mb-1">Status Graduasi</label>
                  <select
                    value={form.graduasiStatus}
                    onChange={(e) => setForm({ ...form, graduasiStatus: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                  >
                    <option value="Belum Graduasi">Belum Graduasi</option>
                    <option value="Graduasi Mandiri">Graduasi Mandiri</option>
                    <option value="Graduasi Sejahtera">Graduasi Sejahtera</option>
                    <option value="Graduasi Alamiah">Graduasi Alamiah</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-cyan-200 mb-1">Tahun Graduasi</label>
                  <input
                    placeholder="mis. 2026"
                    value={form.graduasiTahun}
                    onChange={(e) => setForm({ ...form, graduasiTahun: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block text-[10px] text-cyan-200 mb-1">Catatan Graduasi</label>
                  <input
                    value={form.graduasiCatatan}
                    onChange={(e) => setForm({ ...form, graduasiCatatan: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block text-[10px] text-cyan-200 mb-1">Ringkasan CV / Profil</label>
                  <textarea
                    rows={2}
                    value={form.ringkasanCv}
                    onChange={(e) => setForm({ ...form, ringkasanCv: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                  />
                </div>
              </div>

              {/* Upload Foto Profil, Rumah, Usaha, KTP, KK, KKS, Lainnya */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                  <FileText className="w-4 h-4" /> Upload Foto Orang, Rumah, Usaha & Dokumen (KTP / KK / KKS)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {PHOTO_FIELDS.map((box) => (
                    <label
                      key={box.key}
                      className="cursor-pointer rounded-xl border border-dashed border-white/20 bg-slate-950/70 p-3 flex flex-col items-center justify-center gap-2 hover:border-cyan-400/60 transition"
                    >
                      {form[box.key] ? (
                        <img
                          src={form[box.key]}
                          alt={box.label}
                          className="w-full h-24 object-cover rounded-lg"
                        />
                      ) : (
                        <Camera className="w-5 h-5 text-cyan-300" />
                      )}
                      <span className="text-[11px] font-medium text-slate-200 text-center">
                        {box.label}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handlePhotoUpload(box.key, e)}
                        className="hidden"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Anggota Keluarga + Foto Anggota */}
              <div className="rounded-xl bg-white/5 border border-white/10 p-3.5 space-y-3">
                <p className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <Users className="w-4 h-4" /> Anggota Keluarga (Bisa + Foto Anggota)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-6 gap-2">
                  <input
                    placeholder="Nama anggota"
                    value={memberDraft.nama}
                    onChange={(e) => setMemberDraft({ ...memberDraft, nama: e.target.value })}
                    className="px-2.5 py-2 rounded-lg bg-slate-950 border border-white/15 text-xs text-white"
                  />
                  <input
                    placeholder="NIK anggota"
                    value={memberDraft.nik}
                    onChange={(e) => setMemberDraft({ ...memberDraft, nik: e.target.value })}
                    className="px-2.5 py-2 rounded-lg bg-slate-950 border border-white/15 text-xs text-white"
                  />
                  <input
                    placeholder="Hubungan"
                    value={memberDraft.hubungan}
                    onChange={(e) => setMemberDraft({ ...memberDraft, hubungan: e.target.value })}
                    className="px-2.5 py-2 rounded-lg bg-slate-950 border border-white/15 text-xs text-white"
                  />
                  <input
                    placeholder="Pekerjaan"
                    value={memberDraft.pekerjaan}
                    onChange={(e) => setMemberDraft({ ...memberDraft, pekerjaan: e.target.value })}
                    className="px-2.5 py-2 rounded-lg bg-slate-950 border border-white/15 text-xs text-white"
                  />
                  <label className="cursor-pointer px-2.5 py-2 rounded-lg bg-slate-900 border border-white/15 text-[11px] text-amber-200 flex items-center justify-center gap-1">
                    <Camera className="w-3.5 h-3.5" />
                    {memberDraft.foto ? "Foto OK" : "Foto"}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleMemberPhotoUpload}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={addMember}
                    className="rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-semibold"
                  >
                    + Tambah
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {form.anggotaKeluarga.map((m, idx) => (
                    <span
                      key={m.id || idx}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-white/10 text-[11px] text-slate-200"
                    >
                      <b>{m.nama}</b> ({m.hubungan || "-"} · {m.pekerjaan || "-"}
                      {m.foto ? " · Ada Foto" : ""})
                      <button type="button" onClick={() => removeMember(idx)} className="text-red-300">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              {/* Komponen */}
              <div className="rounded-xl bg-white/5 border border-white/10 p-3.5 space-y-3">
                <p className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                  <Layers className="w-4 h-4" /> Komponen (Bantuan / Aset / Program)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    placeholder="Jenis (mis. PKH, UMKM, KIS)"
                    value={compDraft.jenis}
                    onChange={(e) => setCompDraft({ ...compDraft, jenis: e.target.value })}
                    className="px-2.5 py-2 rounded-lg bg-slate-950 border border-white/15 text-xs text-white"
                  />
                  <input
                    placeholder="Detail komponen"
                    value={compDraft.detail}
                    onChange={(e) => setCompDraft({ ...compDraft, detail: e.target.value })}
                    className="px-2.5 py-2 rounded-lg bg-slate-950 border border-white/15 text-xs text-white"
                  />
                  <input
                    placeholder="Status"
                    value={compDraft.status}
                    onChange={(e) => setCompDraft({ ...compDraft, status: e.target.value })}
                    className="px-2.5 py-2 rounded-lg bg-slate-950 border border-white/15 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={addComponent}
                    className="rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-xs font-semibold"
                  >
                    + Tambah
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {form.komponen.map((c, idx) => (
                    <span
                      key={c.id || idx}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-white/10 text-[11px] text-slate-200"
                    >
                      <b>{c.jenis}</b>: {c.detail || "-"} ({c.status || "Aktif"})
                      <button type="button" onClick={() => removeComponent(idx)} className="text-red-300">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-xs text-slate-200"
                >
                  Batal
                </button>
                <button
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5"
                >
                  <UserCheck className="w-4 h-4" />
                  {saving ? "Menyimpan..." : "Simpan Profil CV"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
