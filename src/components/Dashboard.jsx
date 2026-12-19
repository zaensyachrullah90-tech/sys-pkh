import React, { useEffect, useMemo, useState } from "react";
import { ref, onValue } from "firebase/database";
import { db } from "../config/firebase";
import {
  Users,
  ShieldCheck,
  UserPlus,
  Briefcase,
  FolderOpen,
  MapPin,
  CalendarCheck,
  Clock,
  Activity,
  TrendingUp,
  GraduationCap,
  Layers,
  Award,
  Leaf,
  Sparkles,
} from "lucide-react";

function getFieldValue(row, candidates = []) {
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

function classifyGraduasi(row) {
  const raw = getFieldValue(row, [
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

function formatWitaDateLong(date) {
  const dayName = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Makassar",
    weekday: "long",
  }).format(date);
  const day = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Makassar",
    day: "2-digit",
  }).format(date);
  const month = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Makassar",
    month: "long",
  }).format(date);
  const year = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Makassar",
    year: "numeric",
  }).format(date);

  return `${dayName}, ${day} ${month} ${year}`;
}

function formatWitaTime(date) {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Makassar",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

export default function Dashboard({
  kpmList = [],
  anggotaList = [],
  pengurusList = [],
  graduasiList = [],
  berkasList = [],
  geotagList = [],
  kegiatanList = [],
}) {
  const [now, setNow] = useState(() => new Date());
  const [liveKpm, setLiveKpm] = useState(null);
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const kpmRef = ref(db, "kpm");
    const unsub = onValue(
      kpmRef,
      (snapshot) => {
        const val = snapshot.val();
        if (val && typeof val === "object") {
          const rows = Object.entries(val).map(([id, item]) => ({
            id,
            ...(item && typeof item === "object" ? item : {}),
          }));
          setLiveKpm(rows);
        } else {
          setLiveKpm([]);
        }
        setIsOnline(true);
      },
      () => {
        setIsOnline(false);
      }
    );
    return () => unsub();
  }, []);

  const activeKpm = liveKpm !== null ? liveKpm : kpmList;

  const stats = useMemo(() => {
    const sudahPerlinsos = activeKpm.filter((k) => {
      const val = getFieldValue(k, ["STATUS PERLINSOS", "statusPerlinsos", "PERLINSOS"]).toLowerCase();
      return val.includes("sudah") || val.includes("aktif") || val.includes("terverifikasi");
    }).length;

    const byKelurahan = activeKpm.reduce((acc, k) => {
      const key =
        getFieldValue(k, [
          "DESA/KELURAHAN",
          "kelurahan",
          "desa",
          "DESA",
          "KELURAHAN",
          "KECAMATAN",
        ]).toUpperCase() || "LAINNYA";
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});

    const sortedWilayah = Object.entries(byKelurahan).sort((a, b) => b[1] - a[1]);

    return {
      totalKpm: activeKpm.length,
      sudahPerlinsos,
      persenPerlinsos:
        activeKpm.length > 0 ? Math.round((sudahPerlinsos / activeKpm.length) * 100) : 0,
      sortedWilayah,
    };
  }, [activeKpm]);

  const graduasiStats = useMemo(() => {
    const source = graduasiList.length > 0 ? graduasiList : activeKpm;
    let ppse = 0;
    let mandiri = 0;
    let alami = 0;
    let lainnya = 0;

    source.forEach((row) => {
      const kat = classifyGraduasi(row);
      if (!kat) return;
      if (kat === "PPSE") ppse += 1;
      else if (kat === "MANDIRI") mandiri += 1;
      else if (kat === "ALAMI") alami += 1;
      else lainnya += 1;
    });

    const total = ppse + mandiri + alami + lainnya;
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
      persenDariKpm: activeKpm.length > 0 ? Math.round((total / activeKpm.length) * 100) : 0,
    };
  }, [activeKpm, graduasiList]);

  const cards = [
    {
      label: "Total KPM",
      value: stats.totalKpm,
      icon: Users,
      accent: "from-amber-400/25 to-orange-500/10 border-amber-400/30",
      text: "text-amber-300",
      iconBg: "bg-amber-500/20 text-amber-300",
    },
    {
      label: "Sudah Perlinsos",
      value: stats.sudahPerlinsos,
      sub: `${stats.persenPerlinsos}% dari total KPM`,
      icon: ShieldCheck,
      accent: "from-emerald-400/25 to-teal-500/10 border-emerald-400/30",
      text: "text-emerald-300",
      iconBg: "bg-emerald-500/20 text-emerald-300",
    },
    {
      label: "KPM Graduasi",
      value: graduasiStats.total,
      sub: `${graduasiStats.persenDariKpm}% dari total KPM`,
      icon: GraduationCap,
      accent: "from-yellow-400/25 to-amber-500/10 border-yellow-400/30",
      text: "text-yellow-300",
      iconBg: "bg-yellow-500/20 text-yellow-300",
    },
    {
      label: "Anggota Keluarga",
      value: anggotaList.length,
      icon: UserPlus,
      accent: "from-sky-400/25 to-blue-500/10 border-sky-400/30",
      text: "text-sky-300",
      iconBg: "bg-sky-500/20 text-sky-300",
    },
    {
      label: "Pengurus Bantuan",
      value: pengurusList.length,
      icon: Briefcase,
      accent: "from-purple-400/25 to-indigo-500/10 border-purple-400/30",
      text: "text-purple-200",
      iconBg: "bg-purple-500/20 text-purple-200",
    },
    {
      label: "Berkas Drive",
      value: berkasList.length,
      icon: FolderOpen,
      accent: "from-slate-300/20 to-slate-500/10 border-white/20",
      text: "text-white",
      iconBg: "bg-white/15 text-white",
    },
    {
      label: "Titik Geotag",
      value: geotagList.length,
      icon: MapPin,
      accent: "from-orange-400/25 to-rose-500/10 border-orange-400/30",
      text: "text-orange-300",
      iconBg: "bg-orange-500/20 text-orange-300",
    },
    {
      label: "Total Kegiatan",
      value: kegiatanList.length,
      icon: CalendarCheck,
      accent: "from-teal-400/25 to-cyan-500/10 border-teal-400/30",
      text: "text-teal-200",
      iconBg: "bg-teal-500/20 text-teal-200",
    },
  ];

  const maxCount = stats.sortedWilayah.length > 0 ? stats.sortedWilayah[0][1] : 1;

  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-3xl p-5 sm:p-6 bg-gradient-to-br from-[#0D2E5E]/90 via-[#0A2247]/85 to-[#06152D]/90 border border-white/15 backdrop-blur-xl shadow-2xl">
        <div className="absolute -top-20 -right-20 w-64 h-64 rounded-full bg-amber-400/15 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-sky-400/15 blur-3xl pointer-events-none" />

        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold text-emerald-200">
              <span
                className={`w-2 h-2 rounded-full ${
                  isOnline ? "bg-emerald-400 animate-pulse" : "bg-rose-400"
                }`}
              />
              {isOnline ? "LIVE SYNC FIREBASE" : "MODE OFFLINE"}
              <Activity className="w-3.5 h-3.5 opacity-80" />
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              Dashboard Ringkasan KPM
            </h2>
            <p className="text-xs text-blue-100/75">
              Sinkronisasi otomatis real-time dengan Data KPM · Zona Waktu WITA (GMT+8)
            </p>
          </div>

          <div className="flex flex-col items-start md:items-end px-4 py-3 rounded-2xl bg-slate-950/50 border border-white/15 backdrop-blur-md shadow-inner">
            <div className="flex items-center gap-1.5 text-xs font-medium text-amber-300 capitalize">
              <Clock className="w-3.5 h-3.5" />
              <span>{formatWitaDateLong(now)}</span>
            </div>
            <div className="text-2xl sm:text-3xl font-black tracking-wider text-white tabular-nums mt-0.5">
              {formatWitaTime(now)}{" "}
              <span className="text-xs font-semibold text-sky-300">WITA</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className={`group relative overflow-hidden p-4 rounded-2xl bg-gradient-to-br ${c.accent} border backdrop-blur-xl shadow-lg hover:-translate-y-0.5 transition-all duration-200`}
            >
              <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent" />
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-medium text-blue-100/80">{c.label}</p>
                  <p className={`text-2xl sm:text-3xl font-extrabold mt-1 tabular-nums ${c.text}`}>
                    {c.value.toLocaleString("id-ID")}
                  </p>
                  {c.sub && <p className="text-[10px] text-emerald-200/85 mt-1">{c.sub}</p>}
                </div>
                <div className={`p-2.5 rounded-xl border border-white/10 ${c.iconBg}`}>
                  <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="relative overflow-hidden p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-[#0B254D]/80 to-[#061630]/85 border border-white/15 backdrop-blur-xl shadow-xl space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-400/30">
              <GraduationCap className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Rincian Graduasi KPM</h3>
              <p className="text-[11px] text-blue-200/75">
                Total {graduasiStats.total} KPM graduasi dari {stats.totalKpm} total KPM
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              label: "PPSE",
              val: graduasiStats.ppse,
              pct: graduasiStats.pctPpse,
              icon: Layers,
              bar: "from-purple-400 to-indigo-500",
              text: "text-purple-200",
            },
            {
              label: "Mandiri",
              val: graduasiStats.mandiri,
              pct: graduasiStats.pctMandiri,
              icon: Award,
              bar: "from-emerald-400 to-teal-500",
              text: "text-emerald-200",
            },
            {
              label: "Alami",
              val: graduasiStats.alami,
              pct: graduasiStats.pctAlami,
              icon: Leaf,
              bar: "from-sky-400 to-cyan-500",
              text: "text-sky-200",
            },
            {
              label: "Lainnya / Proses",
              val: graduasiStats.lainnya,
              pct: graduasiStats.pctLainnya,
              icon: Sparkles,
              bar: "from-amber-400 to-orange-500",
              text: "text-amber-200",
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="p-3.5 rounded-2xl bg-slate-950/55 border border-white/10 space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white inline-flex items-center gap-1.5">
                    <Icon className={`w-3.5 h-3.5 ${item.text}`} />
                    {item.label}
                  </span>
                  <span className={`font-bold tabular-nums ${item.text}`}>
                    {item.val} ({item.pct}%)
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${item.bar} transition-all duration-500`}
                    style={{ width: `${Math.max(item.val > 0 ? 6 : 0, item.pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="relative overflow-hidden p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-[#0B254D]/80 to-[#061630]/85 border border-white/15 backdrop-blur-xl shadow-xl">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-400/30">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Sebaran KPM per Wilayah / Desa</h3>
              <p className="text-[11px] text-blue-200/75">
                {stats.sortedWilayah.length} wilayah terdata dari {stats.totalKpm} total KPM
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {stats.sortedWilayah.map(([kel, count]) => {
            const pct = Math.max(4, Math.round((count / maxCount) * 100));
            return (
              <div
                key={kel}
                className="p-3.5 rounded-2xl bg-slate-950/55 border border-white/10 hover:border-amber-400/35 transition space-y-2"
              >
                <div className="flex justify-between items-center gap-2">
                  <span className="text-xs font-semibold text-white truncate">{kel}</span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/30 text-[11px] font-bold text-amber-300 shrink-0">
                    {count} KPM
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all duration-500"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
          {stats.sortedWilayah.length === 0 && (
            <div className="sm:col-span-2 lg:col-span-3 p-6 text-center rounded-2xl bg-slate-950/40 border border-dashed border-white/15">
              <p className="text-xs text-blue-200/80">
                Belum ada data KPM. Unggah file Excel atau tambah data di menu <b>Data KPM</b>.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
```[cite: 13]

Setelah ketiga file tersebut (`src/components/Graduasi.jsx`, `src/App.jsx`, dan `src/components/Dashboard.jsx`) di-commit ke branch `main`, menu **Graduasi** otomatis muncul di sidebar desktop maupun navigasi bawah mobile, dan Dashboard inti langsung menampilkan total serta rincian PPSE, Mandiri, Alami, dan Lainnya/Proses secara real-time.
