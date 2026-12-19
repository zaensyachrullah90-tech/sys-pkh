import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { ref, onValue } from "firebase/database";
import { auth, db } from "./config/firebase";
import Login from "./components/Login";
import Layout from "./components/Layout";
import Dashboard from "./components/Dashboard";
import DataKPM from "./components/DataKPM";
import AnggotaKeluarga from "./components/AnggotaKeluarga";
import PengurusBantuan from "./components/PengurusBantuan";
import Graduasi from "./components/Graduasi";
import BerkasDrive from "./components/BerkasDrive";
import Geotagging from "./components/Geotagging";
import Kegiatan from "./components/Kegiatan";
import {
  LayoutDashboard,
  Users,
  UserPlus,
  UserCheck,
  GraduationCap,
  FolderOpen,
  MapPin,
  CalendarDays,
} from "lucide-react";

const MENU = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "kpm", label: "Data KPM", icon: Users },
  { id: "art", label: "Anggota", icon: UserPlus },
  { id: "pengurus", label: "Pengurus", icon: UserCheck },
  { id: "graduasi", label: "Graduasi", icon: GraduationCap },
  { id: "berkas", label: "Berkas", icon: FolderOpen },
  { id: "geotag", label: "Geotag", icon: MapPin },
  { id: "kegiatan", label: "Kegiatan", icon: CalendarDays },
];

const VALID_TABS = new Set(MENU.map((m) => m.id));
const ACTIVE_TAB_KEY = "ebukbes_active_tab";
const LEGACY_TAB_KEY = "ebukbes_kpm_active_tab";

function readLocalArray(key) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function getInitialTab() {
  if (typeof window === "undefined") return "dashboard";

  const hashTab = window.location.hash.replace(/^#/, "").trim().toLowerCase();
  if (VALID_TABS.has(hashTab)) return hashTab;

  try {
    const saved =
      localStorage.getItem(ACTIVE_TAB_KEY) ||
      localStorage.getItem(LEGACY_TAB_KEY) ||
      "dashboard";
    const normalized = String(saved).trim().toLowerCase();
    return VALID_TABS.has(normalized) ? normalized : "dashboard";
  } catch {
    return "dashboard";
  }
}

function persistTabRoute(nextTab) {
  if (!VALID_TABS.has(nextTab)) return;
  try {
    localStorage.setItem(ACTIVE_TAB_KEY, nextTab);
    localStorage.setItem(LEGACY_TAB_KEY, nextTab);
  } catch {
    // abaikan error storage
  }
  if (typeof window !== "undefined") {
    const targetHash = `#${nextTab}`;
    if (window.location.hash !== targetHash) {
      try {
        window.history.replaceState(
          { ...(window.history.state || {}), tab: nextTab },
          "",
          targetHash
        );
      } catch {
        // abaikan jika dibatasi browser
      }
    }
  }
}

function classifyGraduasi(row) {
  const raw = String(
    row?.GRADUASI ??
      row?.graduasi ??
      row?.graduasiStatus ??
      row?.["STATUS GRADUASI"] ??
      row?.["KET GRADUASI"] ??
      ""
  )
    .trim()
    .toUpperCase();

  if (!raw || raw === "-" || raw === "BELUM" || raw === "BELUM GRADUASI" || raw === "TIDAK") {
    return null;
  }
  if (raw.includes("PPSE")) return "PPSE";
  if (raw.includes("MANDIRI") || raw.includes("SEJAHTERA")) return "MANDIRI";
  if (raw.includes("ALAMI")) return "ALAMI";
  if (raw.includes("GRADUASI") || raw.includes("LULUS") || raw.includes("PROSES")) {
    return "LAINNYA";
  }
  return "LAINNYA";
}

export default function App() {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [tab, setTabState] = useState(() => getInitialTab());

  const [kpmList, setKpmList] = useState(() => readLocalArray("ebukbes_kpm"));
  const [kpmExtraColumns, setKpmExtraColumns] = useState(() => readLocalArray("ebukbes_cols"));
  const [anggotaList, setAnggotaList] = useState(() => readLocalArray("ebukbes_anggota"));
  const [pengurusList, setPengurusList] = useState(() => readLocalArray("ebukbes_pengurus"));
  const [berkasList, setBerkasList] = useState(() => readLocalArray("ebukbes_berkas"));
  const [geotagList, setGeotagList] = useState(() => readLocalArray("ebukbes_geotags"));
  const [kegiatanList, setKegiatanList] = useState(() => readLocalArray("ebukbes_kegiatan"));

  const [artExtraColumns, setArtExtraColumns] = useState(() => readLocalArray("ebukbes_art_cols"));
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const setTab = useCallback((nextTab) => {
    const normalized = String(nextTab || "").trim().toLowerCase();
    if (!VALID_TABS.has(normalized)) return;
    persistTabRoute(normalized);
    setTabState(normalized);
  }, []);

  useEffect(() => {
    persistTabRoute(tab);
  }, [tab]);

  useEffect(() => {
    const syncFromRouteOrEvent = (event) => {
      const fromEvent = String(event?.detail?.tab || "").trim().toLowerCase();
      const fromHash =
        typeof window !== "undefined"
          ? window.location.hash.replace(/^#/, "").trim().toLowerCase()
          : "";
      const candidate = VALID_TABS.has(fromEvent) ? fromEvent : fromHash;
      if (VALID_TABS.has(candidate)) {
        persistTabRoute(candidate);
        setTabState((prev) => (prev === candidate ? prev : candidate));
      }
    };

    window.addEventListener("hashchange", syncFromRouteOrEvent);
    window.addEventListener("popstate", syncFromRouteOrEvent);
    window.addEventListener("ebukbes:tab-change", syncFromRouteOrEvent);
    return () => {
      window.removeEventListener("hashchange", syncFromRouteOrEvent);
      window.removeEventListener("popstate", syncFromRouteOrEvent);
      window.removeEventListener("ebukbes:tab-change", syncFromRouteOrEvent);
    };
  }, []);

  const notifySuccess = (title, message) => {
    setToast({ title, message });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleLocalSync = (patch = {}) => {
    if (Array.isArray(patch.kpmList)) {
      setKpmList(patch.kpmList);
      localStorage.setItem("ebukbes_kpm", JSON.stringify(patch.kpmList));
    }
    if (Array.isArray(patch.extraColumns)) {
      setKpmExtraColumns(patch.extraColumns);
      localStorage.setItem("ebukbes_cols", JSON.stringify(patch.extraColumns));
    }
    if (Array.isArray(patch.anggotaList)) {
      setAnggotaList(patch.anggotaList);
      localStorage.setItem("ebukbes_anggota", JSON.stringify(patch.anggotaList));
    }
    if (Array.isArray(patch.artExtraColumns)) {
      setArtExtraColumns(patch.artExtraColumns);
      localStorage.setItem("ebukbes_art_cols", JSON.stringify(patch.artExtraColumns));
    }
    if (Array.isArray(patch.pengurusList)) {
      setPengurusList(patch.pengurusList);
      localStorage.setItem("ebukbes_pengurus", JSON.stringify(patch.pengurusList));
    }
    if (Array.isArray(patch.berkasList)) {
      setBerkasList(patch.berkasList);
      localStorage.setItem("ebukbes_berkas", JSON.stringify(patch.berkasList));
    }
    if (Array.isArray(patch.geotagList)) {
      setGeotagList(patch.geotagList);
      localStorage.setItem("ebukbes_geotags", JSON.stringify(patch.geotagList));
    }
    if (Array.isArray(patch.kegiatanList)) {
      setKegiatanList(patch.kegiatanList);
      localStorage.setItem("ebukbes_kegiatan", JSON.stringify(patch.kegiatanList));
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) return;
    const bind = (path, setter, cacheKey) =>
      onValue(ref(db, path), (snap) => {
        const val = snap.val() || {};
        const arr = Object.entries(val).map(([id, v]) => ({
          id,
          ...(v && typeof v === "object" ? v : {}),
        }));
        setter(arr);
        if (cacheKey) localStorage.setItem(cacheKey, JSON.stringify(arr));
      });

    const u1 = bind("kpm", setKpmList, "ebukbes_kpm");
    const u2 = bind("anggota", setAnggotaList, "ebukbes_anggota");
    const u3 = bind("pengurus", setPengurusList, "ebukbes_pengurus");
    const u4 = bind("berkas", setBerkasList, "ebukbes_berkas");
    const u5 = bind("geotags", setGeotagList, "ebukbes_geotags");
    const u6 = bind("kegiatan", setKegiatanList, "ebukbes_kegiatan");

    const u7 = onValue(ref(db, "schema/artColumns"), (snap) => {
      const val = snap.val();
      if (Array.isArray(val)) {
        setArtExtraColumns(val);
        localStorage.setItem("ebukbes_art_cols", JSON.stringify(val));
      }
    });

    const u8 = onValue(ref(db, "schema/kpmColumns"), (snap) => {
      const val = snap.val();
      if (Array.isArray(val)) {
        setKpmExtraColumns(val);
        localStorage.setItem("ebukbes_cols", JSON.stringify(val));
      }
    });

    return () => {
      u1();
      u2();
      u3();
      u4();
      u5();
      u6();
      u7();
      u8();
    };
  }, [user]);

  const enrichedKpmList = useMemo(
    () =>
      kpmList.map((k) => ({
        ...k,
        kepalaKeluarga: k.kepalaKeluarga || k.NAMA || k.nama || "",
        noKK: k.noKK || k["NO KK"] || "",
        nik: k.nik || k.NIK || "",
        desa: k.desa || k["DESA/KELURAHAN"] || "",
      })),
    [kpmList]
  );

  const linkedAnggotaList = useMemo(() => {
    const kpmById = new Map(enrichedKpmList.map((k) => [String(k.id), k]));
    const kpmByKK = new Map(
      enrichedKpmList.filter((k) => k.noKK).map((k) => [String(k.noKK), k])
    );
    return anggotaList.map((a) => {
      const parent =
        kpmById.get(String(a.kpmId || "")) ||
        kpmByKK.get(String(a.noKK || a["NO KK"] || ""));
      return {
        ...a,
        kpmId: a.kpmId || parent?.id || "",
        kepalaKeluarga: a.kepalaKeluarga || parent?.kepalaKeluarga || "",
        desa: a.desa || parent?.desa || "",
      };
    });
  }, [anggotaList, enrichedKpmList]);

  const linkedPengurusList = useMemo(() => {
    const existingKeys = new Set(
      pengurusList.map(
        (p) =>
          `${String(p.kpmId || "")}|${String(p.nik || "").toLowerCase()}|${String(
            p.nama || ""
          ).toLowerCase()}`
      )
    );

    const normalizedPengurus = pengurusList.map((p) => {
      const linkedKpm = enrichedKpmList.find(
        (k) =>
          (p.kpmId && String(k.id) === String(p.kpmId)) ||
          (p.nik && String(k.nik).toLowerCase() === String(p.nik).toLowerCase()) ||
          (p.nama && String(k.kepalaKeluarga).toLowerCase() === String(p.nama).toLowerCase())
      );
      return {
        ...p,
        kpmId: p.kpmId || linkedKpm?.id || "",
        nik: p.nik || linkedKpm?.nik || "",
        wilayah: p.wilayah || linkedKpm?.desa || "Kabupaten Tapin",
      };
    });

    const derivedFromKpm = enrichedKpmList
      .filter((k) => {
        const nama = String(k.kepalaKeluarga || "").trim();
        if (!nama) return false;
        const hasMatch =
          existingKeys.has(`${String(k.id)}||`) ||
          pengurusList.some(
            (p) =>
              (p.kpmId && String(p.kpmId) === String(k.id)) ||
              (k.nik && p.nik && String(p.nik) === String(k.nik)) ||
              (p.nama && String(p.nama).toLowerCase() === nama.toLowerCase())
          );
        return !hasMatch;
      })
      .map((k) => ({
        id: `kpm_ref_${k.id}`,
        kpmId: k.id,
        _fromKpm: true,
        nama: k.kepalaKeluarga,
        nik: k.nik || "",
        jabatan: "KPM / Pengurus Keluarga",
        wilayah: k.desa || "Kabupaten Tapin",
        kontak: k.NO_HP || k["NO HP"] || k.kontak || "",
        status: k.STATUS || "Aktif",
        graduasiStatus: k.GRADUASI || k.graduasiStatus || "Belum Graduasi",
        anggotaKeluarga: linkedAnggotaList.filter(
          (a) => a.kpmId === k.id || (k.noKK && a.noKK === k.noKK)
        ),
        komponen: [],
      }));

    return [...normalizedPengurus, ...derivedFromKpm];
  }, [pengurusList, enrichedKpmList, linkedAnggotaList]);

  const graduasiList = useMemo(
    () =>
      enrichedKpmList
        .map((k) => {
          const kategori = classifyGraduasi(k);
          if (!kategori) return null;
          return {
            ...k,
            kategoriGraduasi: kategori,
          };
        })
        .filter(Boolean),
    [enrichedKpmList]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center text-xs text-slate-300">
        Memuat...
      </div>
    );
  }

  if (!user) {
    return <Login onLoginSuccess={setUser} />;
  }

  return (
    <Layout menu={MENU} tab={tab} setTab={setTab} user={user} onLogout={() => signOut(auth)}>
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 rounded-xl bg-emerald-600/95 text-white px-4 py-2.5 text-xs shadow-lg">
          <div className="font-bold">{toast.title}</div>
          <div>{toast.message}</div>
        </div>
      )}
      {tab === "dashboard" && (
        <Dashboard
          kpmList={enrichedKpmList}
          anggotaList={linkedAnggotaList}
          pengurusList={linkedPengurusList}
          graduasiList={graduasiList}
          berkasList={berkasList}
          geotagList={geotagList}
          kegiatanList={kegiatanList}
        />
      )}
      {tab === "kpm" && (
        <DataKPM
          kpmList={enrichedKpmList}
          extraColumns={kpmExtraColumns}
          onNotify={notifySuccess}
          onLocalSync={handleLocalSync}
        />
      )}
      {tab === "art" && (
        <AnggotaKeluarga
          kpmList={enrichedKpmList}
          anggotaList={linkedAnggotaList}
          extraColumns={artExtraColumns}
          onNotify={notifySuccess}
          onLocalSync={handleLocalSync}
        />
      )}
      {tab === "pengurus" && (
        <PengurusBantuan
          pengurusList={linkedPengurusList}
          kpmList={enrichedKpmList}
          anggotaList={linkedAnggotaList}
          onNotify={notifySuccess}
          onLocalSync={handleLocalSync}
        />
      )}
      {tab === "graduasi" && (
        <Graduasi
          kpmList={enrichedKpmList}
          graduasiList={graduasiList}
          extraColumns={kpmExtraColumns}
          onNotify={notifySuccess}
          onLocalSync={handleLocalSync}
        />
      )}
      {tab === "berkas" && (
        <BerkasDrive
          kpmList={enrichedKpmList}
          berkasList={berkasList}
          onNotify={notifySuccess}
          onLocalSync={handleLocalSync}
        />
      )}
      {tab === "geotag" && (
        <Geotagging
          kpmList={enrichedKpmList}
          geotagList={geotagList}
          onNotify={notifySuccess}
          onLocalSync={handleLocalSync}
        />
      )}
      {tab === "kegiatan" && (
        <Kegiatan
          kegiatanList={kegiatanList}
          kpmList={enrichedKpmList}
          onNotify={notifySuccess}
          onLocalSync={handleLocalSync}
        />
      )}
    </Layout>
  );
}
```[cite: 12]

---

### 2. `src/components/Graduasi.jsx` (Menu Baru: Dashboard Internal, Filter PPSE/Mandiri/Alami, Export XLSX/CSV/PDF)
```jsx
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

function getVal(row, keys = []) {
  for (const k of keys) {
    if (row?.[k] !== undefined && row?.[k] !== null && String(row[k]).trim() !== "") {
      return String(row[k]).trim();
    }
  }
  return "";
}

function classifyGraduasi(row) {
  const raw = getVal(row, [
    "kategoriGraduasi",
    "GRADUASI",
    "graduasi",
    "graduasiStatus",
    "STATUS GRADUASI",
    "KET GRADUASI",
  ]).toUpperCase();

  if (!raw || raw === "-" || raw === "BELUM" || raw === "BELUM GRADUASI" || raw === "TIDAK") {
    return null;
  }
  if (raw.includes("PPSE")) return "PPSE";
  if (raw.includes("MANDIRI") || raw.includes("SEJAHTERA")) return "MANDIRI";
  if (raw.includes("ALAMI")) return "ALAMI";
  return "LAINNYA";
}

export default function Graduasi({ kpmList = [], graduasiList = [], onNotify }) {
  const [search, setSearch] = useState("");
  const [kategoriFilter, setKategoriFilter] = useState("SEMUA");
  const [wilayahFilter, setWilayahFilter] = useState("SEMUA");

  const sourceRows = useMemo(() => {
    const base = graduasiList.length > 0 ? graduasiList : kpmList;
    return base
      .map((r) => {
        const kategori = classifyGraduasi(r);
        if (!kategori) return null;
        return { ...r, kategoriGraduasi: kategori };
      })
      .filter(Boolean);
  }, [graduasiList, kpmList]);

  const stats = useMemo(() => {
    const ppse = sourceRows.filter((r) => r.kategoriGraduasi === "PPSE").length;
    const mandiri = sourceRows.filter((r) => r.kategoriGraduasi === "MANDIRI").length;
    const alami = sourceRows.filter((r) => r.kategoriGraduasi === "ALAMI").length;
    const lainnya = sourceRows.filter((r) => r.kategoriGraduasi === "LAINNYA").length;
    const total = sourceRows.length;
    const pct = (n) => (total > 0 ? Math.round((n / total) * 100) : 0);
    return {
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
  }, [sourceRows]);

  const wilayahOptions = useMemo(() => {
    const setW = new Set(
      sourceRows
        .map((r) => getVal(r, ["DESA/KELURAHAN", "desa", "KECAMATAN"]) || "LAINNYA")
        .filter(Boolean)
    );
    return ["SEMUA", ...Array.from(setW).sort((a, b) => a.localeCompare(b, "id"))];
  }, [sourceRows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sourceRows.filter((r) => {
      const okKat = kategoriFilter === "SEMUA" || r.kategoriGraduasi === kategoriFilter;
      const wil = getVal(r, ["DESA/KELURAHAN", "desa", "KECAMATAN"]) || "LAINNYA";
      const okWil = wilayahFilter === "SEMUA" || wil === wilayahFilter;
      const hay = [
        getVal(r, ["NO KK", "noKK"]),
        getVal(r, ["NIK", "nik"]),
        getVal(r, ["NAMA", "kepalaKeluarga", "nama"]),
        getVal(r, ["KECAMATAN"]),
        wil,
        getVal(r, ["GRADUASI", "KET GRADUASI"]),
        r.kategoriGraduasi,
      ]
        .join(" ")
        .toLowerCase();
      return okKat && okWil && (!q || hay.includes(q));
    });
  }, [sourceRows, search, kategoriFilter, wilayahFilter]);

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
        "NO KK": getVal(r, ["NO KK", "noKK"]),
        NIK: getVal(r, ["NIK", "nik"]),
        NAMA: getVal(r, ["NAMA", "kepalaKeluarga", "nama"]),
        KECAMATAN: getVal(r, ["KECAMATAN"]),
        "DESA/KELURAHAN": getVal(r, ["DESA/KELURAHAN", "desa"]),
        "KATEGORI GRADUASI": r.kategoriGraduasi,
        GRADUASI: getVal(r, ["GRADUASI", "graduasiStatus"]),
        "KET GRADUASI": getVal(r, ["KET GRADUASI"]),
        STATUS: getVal(r, ["STATUS", "status"]),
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
            <td>${getVal(r, ["NO KK", "noKK"]) || "-"}</td>
            <td>${getVal(r, ["NIK", "nik"]) || "-"}</td>
            <td>${getVal(r, ["NAMA", "kepalaKeluarga", "nama"]) || "-"}</td>
            <td>${getVal(r, ["DESA/KELURAHAN", "desa"]) || "-"}</td>
            <td>${r.kategoriGraduasi}</td>
            <td>${getVal(r, ["KET GRADUASI"]) || "-"}</td>
          </tr>`
      )
      .join("");
    win.document.write(`
      <html><head><title>Laporan Graduasi KPM</title>
      <style>body{font-family:Arial,sans-serif;font-size:11px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cbd5e1;padding:5px;text-align:left}th{background:#0f294a;color:#fff}</style>
      </head><body>
      <h3>Rekap KPM Graduasi (${filteredRows.length} Data)</h3>
      <p>Total: ${stats.total} | PPSE: ${stats.ppse} | Mandiri: ${stats.mandiri} | Alami: ${stats.alami} | Lainnya: ${stats.lainnya}</p>
      <table><thead><tr><th>NO</th><th>NO KK</th><th>NIK</th><th>NAMA</th><th>DESA/KELURAHAN</th><th>KATEGORI</th><th>KET GRADUASI</th></tr></thead><tbody>${rowsHtml}</tbody></table>
      <script>window.onload=()=>window.print();</script></body></html>
    `);
    win.document.close();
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

      {/* Dashboard Internal Graduasi */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-400/20 to-orange-500/10 border border-amber-400/30">
          <div className="flex items-center justify-between text-[11px] text-amber-200">
            <span>Total Graduasi</span>
            <GraduationCap className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-white mt-1 tabular-nums">{stats.total}</div>
        </div>
        <div className="p-4 rounded-2xl bg-gradient-to-br from-purple-400/20 to-indigo-500/10 border border-purple-400/30">
          <div className="flex items-center justify-between text-[11px] text-purple-200">
            <span>PPSE</span>
            <Layers className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-purple-200 mt-1 tabular-nums">{stats.ppse}</div>
          <div className="text-[10px] text-purple-200/75">{stats.pctPpse}%</div>
        </div>
        <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-400/20 to-teal-500/10 border border-emerald-400/30">
          <div className="flex items-center justify-between text-[11px] text-emerald-200">
            <span>Mandiri</span>
            <Award className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-200 mt-1 tabular-nums">{stats.mandiri}</div>
          <div className="text-[10px] text-emerald-200/75">{stats.pctMandiri}%</div>
        </div>
        <div className="p-4 rounded-2xl bg-gradient-to-br from-sky-400/20 to-cyan-500/10 border border-sky-400/30">
          <div className="flex items-center justify-between text-[11px] text-sky-200">
            <span>Alami</span>
            <Leaf className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-sky-200 mt-1 tabular-nums">{stats.alami}</div>
          <div className="text-[10px] text-sky-200/75">{stats.pctAlami}%</div>
        </div>
        <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-300/15 to-slate-500/10 border border-white/15">
          <div className="flex items-center justify-between text-[11px] text-slate-200">
            <span>Lainnya / Proses</span>
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-white mt-1 tabular-nums">{stats.lainnya}</div>
          <div className="text-[10px] text-slate-300/75">{stats.pctLainnya}%</div>
        </div>
      </div>

      {/* Filter & Pencarian */}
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

      {/* Tabel Graduasi */}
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
                <td className="p-3">{getVal(row, ["NO KK", "noKK"]) || "-"}</td>
                <td className="p-3">{getVal(row, ["NIK", "nik"]) || "-"}</td>
                <td className="p-3 font-semibold text-white">
                  {getVal(row, ["NAMA", "kepalaKeluarga", "nama"]) || "-"}
                </td>
                <td className="p-3">{getVal(row, ["DESA/KELURAHAN", "desa"]) || "-"}</td>
                <td className="p-3">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/20 text-amber-200 border border-amber-400/35">
                    {row.kategoriGraduasi}
                  </span>
                </td>
                <td className="p-3 text-blue-100/85">
                  {getVal(row, ["KET GRADUASI", "GRADUASI"]) || "-"}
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
```[cite: 12, 13]

---

### 3. Penambahan Rincian Graduasi di `Dashboard.jsx` (Tanpa Mengurangi Bagian Lama)
Tambahkan `graduasiList = []` pada parameter `Dashboard`, hitung rincian `ppse`, `mandiri`, `alami`, `lainnya` dari `activeKpm` (menggunakan `graduasiList` bila prop diberikan atau klasifikasi otomatis dari `activeKpm`), lalu tampilkan:
* Kartu statistik **Graduasi** di grid kartu utama (`cards`).
* Panel **Rincian Graduasi (PPSE, Mandiri, Alami, Lainnya)** dengan persentase & progress bar di bawah grid kartu utama[cite: 13].

```jsx
// Di dalam Dashboard({ kpmList = [], anggotaList = [], pengurusList = [], graduasiList = [], berkasList = [], geotagList = [], kegiatanList = [] })
const graduasiStats = useMemo(() => {
  const rows =
    graduasiList.length > 0
      ? graduasiList
      : activeKpm.filter((k) => {
          const v = getFieldValue(k, ["GRADUASI", "graduasi", "graduasiStatus", "STATUS GRADUASI"]).toUpperCase();
          return v && v !== "-" && v !== "BELUM" && v !== "BELUM GRADUASI" && v !== "TIDAK";
        });

  const bucket = (row) => {
    const raw = getFieldValue(row, [
      "kategoriGraduasi",
      "GRADUASI",
      "graduasi",
      "graduasiStatus",
      "STATUS GRADUASI",
      "KET GRADUASI",
    ]).toUpperCase();
    if (raw.includes("PPSE")) return "PPSE";
    if (raw.includes("MANDIRI") || raw.includes("SEJAHTERA")) return "MANDIRI";
    if (raw.includes("ALAMI")) return "ALAMI";
    return "LAINNYA";
  };

  let ppse = 0;
  let mandiri = 0;
  let alami = 0;
  let lainnya = 0;

  rows.forEach((r) => {
    const k = bucket(r);
    if (k === "PPSE") ppse += 1;
    else if (k === "MANDIRI") mandiri += 1;
    else if (k === "ALAMI") alami += 1;
    else lainnya += 1;
  });

  const total = rows.length;
  const pct = (n) => (total > 0 ? Math.round((n / total) * 100) : 0);
  return { total, ppse, mandiri, alami, lainnya, pctPpse: pct(ppse), pctMandiri: pct(mandiri), pctAlami: pct(alami), pctLainnya: pct(lainnya) };
}, [activeKpm, graduasiList]);
