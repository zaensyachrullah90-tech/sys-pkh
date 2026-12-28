import React, { useEffect, useMemo, useState } from "react";
import { ref, push, remove, onValue } from "firebase/database";
import { db } from "../config/firebase";
import { CalendarPlus, Trash2, Users, CheckSquare, Search } from "lucide-react";

const getLocalDateWITA = () => {
  const now = new Date(Date.now() + 8 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
};

const normalizeKpm = (rawEntries) => {
  if (!rawEntries) return [];
  const list = Array.isArray(rawEntries)
    ? rawEntries.map((item, idx) => ({ id: item?.id ?? String(idx), ...item }))
    : Object.entries(rawEntries).map(([id, item]) => ({ id, ...item }));

  return list
    .map((item) => ({
      id: item.id,
      nama: (item.nama || item.namaKpm || item.nama_kpm || item.kepalaKeluarga || "").trim(),
      desa: (item.desa || item.kelurahan || item.namaDesa || item.wilayah || "").trim(),
    }))
    .filter((item) => item.nama && item.desa);
};

export default function Kegiatan({ kegiatanList = [], kpmList = null }) {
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

  // Map absensi: { [kpmId]: { hadir: boolean, keterangan: "" | "Izin" | "Sakit" | "Alfa" } }
  const [absensiMap, setAbsensiMap] = useState({});

  useEffect(() => {
    if (Array.isArray(kpmList) && kpmList.length > 0) return;
    const kpmRef = ref(db, "kpm");
    const unsub = onValue(kpmRef, (snap) => {
      setInternalKpm(normalizeKpm(snap.val()));
    });
    return () => unsub();
  }, [kpmList]);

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

  const filteredKpm = useMemo(() => {
    const q = searchNama.trim().toLowerCase();
    if (!q) return kpmByDesa;
    return kpmByDesa.filter((k) => k.nama.toLowerCase().includes(q));
  }, [kpmByDesa, searchNama]);

  const handleSelectDesa = (desa) => {
    setForm((prev) => ({ ...prev, desa }));
    setSearchNama("");

    // Inisialisasi daftar hadir otomatis untuk KPM di desa terpilih (default: Hadir)
    const nextAbsensi = {};
    dataKpm
      .filter((k) => k.desa === desa)
      .forEach((k) => {
        nextAbsensi[k.id] = { hadir: true, keterangan: "" };
      });
    setAbsensiMap(nextAbsensi);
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
      next[k.id] = hadir ? { hadir: true, keterangan: "" } : { hadir: false, keterangan: "Alfa" };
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
      if (st.hadir) {
        hadir += 1;
      } else if (st.keterangan === "Izin") {
        izin += 1;
      } else if (st.keterangan === "Sakit") {
        sakit += 1;
      } else {
        alfa += 1;
      }
    });

    return { hadir, izin, sakit, alfa, total: kpmByDesa.length };
  }, [kpmByDesa, absensiMap]);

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
        jumlahHadir: rekap.hadir,
        rekapAbsensi: rekap,
        daftarHadir,
        keterangan: form.keterangan.trim(),
        createdAt: Date.now(),
      });

      setForm((prev) => ({ ...prev, judul: "", keterangan: "" }));
      setAbsensiMap({});
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold text-white">Log Kegiatan & Daftar Hadir KPM</h2>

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
                Daftar KPM Desa {form.desa} ({rekap.total} orang)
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
                  className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-400/30"
                >
                  Reset Tidak Hadir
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
                placeholder="Cari nama KPM..."
                value={searchNama}
                onChange={(e) => setSearchNama(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-xs text-white"
              />
            </div>

            <div className="max-h-64 overflow-y-auto divide-y divide-white/10 rounded-lg border border-white/10">
              {filteredKpm.length === 0 ? (
                <p className="p-3 text-xs text-slate-400">Tidak ada data KPM yang cocok.</p>
              ) : (
                filteredKpm.map((kpm) => {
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
                        <span>{kpm.nama}</span>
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
            className="p-3.5 rounded-xl bg-white/5 border border-white/10 flex justify-between items-start gap-2"
          >
            <div className="space-y-1">
              <p className="text-sm font-semibold text-white">{item.judul}</p>
              <p className="text-[11px] text-slate-300">
                {item.tanggal} · {item.desa || item.lokasi} · Hadir: {item.jumlahHadir || 0} org
                {item.rekapAbsensi && (
                  <>
                    {" "}
                    (Izin: {item.rekapAbsensi.izin || 0}, Sakit: {item.rekapAbsensi.sakit || 0}, Alfa:{" "}
                    {item.rekapAbsensi.alfa || 0})
                  </>
                )}
              </p>
              {item.keterangan && (
                <p className="text-[11px] text-amber-300">{item.keterangan}</p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[10px] px-2.5 py-1 rounded-full bg-white/10 text-slate-300">
                {item.bulan}
              </span>
              <button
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
