import React, { useState } from "react";
import { ref, push, remove } from "firebase/database";
import { db } from "../config/firebase";
import { getWitaNow } from "../services/excelService";
import { MapPin, Navigation, Trash2 } from "lucide-react";

export default function Geotagging({ kpmList, geotagList }) {
  const [namaKPM, setNamaKPM] = useState("");
  const [coords, setCoords] = useState({ lat: "", lng: "" });

  const ambilGPS = () => {
    if (!navigator.geolocation) return alert("GPS tidak didukung di perangkat ini.");
    navigator.geolocation.getCurrentPosition(
      (pos) => setCoords({ lat: pos.coords.latitude.toFixed(6), lng: pos.coords.longitude.toFixed(6) }),
      () => alert("Izin lokasi ditolak.")
    );
  };

  const simpan = async (e) => {
    e.preventDefault();
    if (!namaKPM || !coords.lat) return;
    await push(ref(db, "geotags"), {
      namaKPM,
      lat: coords.lat,
      lng: coords.lng,
      mapsUrl: `https://maps.google.com/?q=${coords.lat},${coords.lng}`,
      waktu: getWitaNow(),
    });
    setCoords({ lat: "", lng: "" });
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold text-white">Geotagging Lokasi KPM</h2>
      <form onSubmit={simpan} className="p-4 rounded-xl bg-white/10 border border-white/10 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <select
          required
          value={namaKPM}
          onChange={(e) => setNamaKPM(e.target.value)}
          className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white"
        >
          <option value="">-- Pilih KPM --</option>
          {kpmList.map((k) => (
            <option key={k.id} value={k.kepalaKeluarga}>{k.kepalaKeluarga}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={ambilGPS}
          className="py-2 px-3 rounded-xl bg-amber-500 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5"
        >
          <Navigation className="w-4 h-4" /> Ambil GPS
        </button>
        <input
          type="text"
          readOnly
          value={coords.lat ? `${coords.lat}, ${coords.lng}` : ""}
          placeholder="Koordinat otomatis"
          className="px-3 py-2 rounded-xl bg-slate-900/60 border border-white/15 text-xs text-white"
        />
        <button className="py-2 rounded-xl bg-emerald-600 text-white font-semibold text-xs">
          Simpan Titik
        </button>
      </form>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {geotagList.map((g) => (
          <div key={g.id} className="p-3 rounded-xl bg-white/5 border border-white/10 flex justify-between items-center gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{g.namaKPM}</p>
              <p className="text-[10px] text-slate-400">{g.lat}, {g.lng} · {g.waktu}</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <a href={g.mapsUrl} target="_blank" rel="noreferrer" className="p-2 rounded-lg bg-amber-500/20 text-amber-400">
                <MapPin className="w-4 h-4" />
              </a>
              <button onClick={() => remove(ref(db, `geotags/${g.id}`))} className="p-2 rounded-lg bg-red-500/10 text-red-300">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
