import React, { useState } from "react";
import { ref, push, remove } from "firebase/database";
import { db } from "../config/firebase";
import { CalendarPlus, Trash2 } from "lucide-react";

export default function Kegiatan({ kegiatanList }) {
  const [form, setForm] = useState({
    judul: "",
    tanggal: new Date().toISOString().slice(0, 10),
    bulan: new Date().toISOString().slice(0, 7),
    lokasi: "",
    jumlahHadir: "",
    keterangan: "",
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    await push(ref(db, "kegiatan"), { ...form, createdAt: Date.now() });
    setForm({ ...form, judul: "", lokasi: "", jumlahHadir: "", keterangan: "" });
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold text-white">Log Kegiatan (Fleksibel per Bulan)</h2>

      <form onSubmit={handleSubmit} className="p-4 rounded-xl bg-white/10 border border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-3">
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
          onChange={(e) => setForm({ ...form, tanggal: e.target.value, bulan: e.target.value.slice(0, 7) })}
          className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white"
        />
        <input
          placeholder="Lokasi / Kelurahan"
          value={form.lokasi}
          onChange={(e) => setForm({ ...form, lokasi: e.target.value })}
          className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white"
        />
        <input
          type="number"
          placeholder="Jumlah Hadir"
          value={form.jumlahHadir}
          onChange={(e) => setForm({ ...form, jumlahHadir: e.target.value })}
          className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white"
        />
        <input
          placeholder="Catatan / Output"
          value={form.keterangan}
          onChange={(e) => setForm({ ...form, keterangan: e.target.value })}
          className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white"
        />
        <button className="py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5">
          <CalendarPlus className="w-4 h-4" /> Tambah Kegiatan
        </button>
      </form>

      <div className="space-y-2">
        {kegiatanList.map((item) => (
          <div key={item.id} className="p-3.5 rounded-xl bg-white/5 border border-white/10 flex justify-between items-center gap-2">
            <div>
              <p className="text-sm font-semibold text-white">{item.judul}</p>
              <p className="text-[11px] text-slate-300">{item.tanggal} · {item.lokasi} · Hadir: {item.jumlahHadir || 0} org</p>
              {item.keterangan && <p className="text-[11px] text-amber-300 mt-0.5">{item.keterangan}</p>}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[10px] px-2.5 py-1 rounded-full bg-white/10 text-slate-300">{item.bulan}</span>
              <button onClick={() => remove(ref(db, `kegiatan/${item.id}`))} className="text-red-300 p-1">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
