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
import Graduasi, { summarizeGraduasiRows } from "./components/Graduasi";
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

const STORAGE_KEYS = {
  kpm: "ebukbes_kpm",
  cols: "ebukbes_cols",
  anggota: "ebukbes_anggota",
  artCols: "ebukbes_art_cols",
  pengurus: "ebukbes_pengurus",
  berkas: "ebukbes_berkas",
  geotags: "ebukbes_geotags",
  kegiatan: "ebukbes_kegiatan",
};

function readLocalArray(key) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function writeLocalArray(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // abaikan error storage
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

export default function App() {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [tab, setTabState] = useState(() => getInitialTab());

  const [kpmList, setKpmList] = useState(() => readLocalArray(STORAGE_KEYS.kpm));
  const [kpmExtraColumns, setKpmExtraColumns] = useState(() =>
    readLocalArray(STORAGE_KEYS.cols)
  );
  const [anggotaList, setAnggotaList] = useState(() =>
    readLocalArray(STORAGE_KEYS.anggota)
  );
  const [pengurusList, setPengurusList] = useState(() =>
    readLocalArray(STORAGE_KEYS.pengurus)
  );
  const [berkasList, setBerkasList] = useState(() =>
    readLocalArray(STORAGE_KEYS.berkas)
  );
  const [geotagList, setGeotagList] = useState(() =>
    readLocalArray(STORAGE_KEYS.geotags)
  );
  const [kegiatanList, setKegiatanList] = useState(() =>
    readLocalArray(STORAGE_KEYS.kegiatan)
  );
  const [artExtraColumns, setArtExtraColumns] = useState(() =>
    readLocalArray(STORAGE_KEYS.artCols)
  );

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

  const notifySuccess = useCallback((title, message) => {
    setToast({ title, message });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleLocalSync = useCallback((patch = {}) => {
    if (Array.isArray(patch.kpmList)) {
      setKpmList(patch.kpmList);
      writeLocalArray(STORAGE_KEYS.kpm, patch.kpmList);
    }
    if (Array.isArray(patch.extraColumns)) {
      setKpmExtraColumns(patch.extraColumns);
      writeLocalArray(STORAGE_KEYS.cols, patch.extraColumns);
    }
    if (Array.isArray(patch.anggotaList)) {
      setAnggotaList(patch.anggotaList);
      writeLocalArray(STORAGE_KEYS.anggota, patch.anggotaList);
    }
    if (Array.isArray(patch.artExtraColumns)) {
      setArtExtraColumns(patch.artExtraColumns);
      writeLocalArray(STORAGE_KEYS.artCols, patch.artExtraColumns);
    }
    if (Array.isArray(patch.pengurusList)) {
      setPengurusList(patch.pengurusList);
      writeLocalArray(STORAGE_KEYS.pengurus, patch.pengurusList);
    }
    if (Array.isArray(patch.berkasList)) {
      setBerkasList(patch.berkasList);
      writeLocalArray(STORAGE_KEYS.berkas, patch.berkasList);
    }
    if (Array.isArray(patch.geotagList)) {
      setGeotagList(patch.geotags ? patch.geotags : patch.geotagList);
      writeLocalArray(STORAGE_KEYS.geotags, patch.geotagList);
    }
    if (Array.isArray(patch.kegiatanList)) {
      setKegiatanList(patch.kegiatanList);
      writeLocalArray(STORAGE_KEYS.kegiatan, patch.kegiatanList);
    }
  }, []);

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
        if (cacheKey) writeLocalArray(cacheKey, arr);
      });

    const u1 = bind("kpm", setKpmList, STORAGE_KEYS.kpm);
    const u2 = bind("anggota", setAnggotaList, STORAGE_KEYS.anggota);
    const u3 = bind("pengurus", setPengurusList, STORAGE_KEYS.pengurus);
    const u4 = bind("berkas", setBerkasList, STORAGE_KEYS.berkas);
    const u5 = bind("geotags", setGeotagList, STORAGE_KEYS.geotags);
    const u6 = bind("kegiatan", setKegiatanList, STORAGE_KEYS.kegiatan);

    const u7 = onValue(ref(db, "schema/artColumns"), (snap) => {
      const val = snap.val();
      if (Array.isArray(val)) {
        setArtExtraColumns(val);
        writeLocalArray(STORAGE_KEYS.artCols, val);
      }
    });

    const u8 = onValue(ref(db, "schema/kpmColumns"), (snap) => {
      const val = snap.val();
      if (Array.isArray(val)) {
        setKpmExtraColumns(val);
        writeLocalArray(STORAGE_KEYS.cols, val);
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
          (p.nama &&
            String(k.kepalaKeluarga).toLowerCase() === String(p.nama).toLowerCase())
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

  const graduasiSummary = useMemo(
    () => summarizeGraduasiRows(enrichedKpmList),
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
    <Layout
      menu={MENU}
      tab={tab}
      setTab={setTab}
      user={user}
      onLogout={() => signOut(auth)}
    >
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
          graduasiList={graduasiSummary.list}
          graduasiSummary={graduasiSummary}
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
          graduasiList={graduasiSummary.list}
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
