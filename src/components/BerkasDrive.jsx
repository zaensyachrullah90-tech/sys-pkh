import React, { useState } from "react";
import { ref, push, remove } from "firebase/database";
import { db } from "../config/firebase";
import { uploadToGoogleDrive } from "../services/driveService";
import { getWitaNow } from "../services/excelService";
import { FolderUp, ExternalLink, Loader2, Trash2 } from "lucide-react";

export default function BerkasDrive({ kpmList, berkasList }) {
  const [gasUrl, setGasUrl] = useState(localStorage.getItem("GAS_DRIVE_URL") || "");
  const [namaKPM, setNamaKPM] = useState("");
  const [kategori, setKategori] = useState("KK_KTP");
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);

  const saveGasUrl = () => {
    localStorage.setItem("GAS_DRIVE_URL", gasUrl.trim());
    alert("URL Google Apps Script tersimpan.");
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file || !namaKPM) return;
    setLoading(true);
    try {
      const res = await uploadToGoogleDrive(file, namaKPM, kategori, gasUrl);
      await push(ref(db, "berkas"), {
        namaKPM,
        kategori,
        fileName: res.fileName,
        fileUrl: res.fileUrl,
        uploadedAt: getWitaNow(),
      });
      setFile(null);
      alert("Berkas berhasil diunggah ke Google Drive!");
    } catch (err) {
      alert("Gagal upload: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold text-white">Berkas & Arsip Google Drive</h2>

      <div className="p-3 rounded-xl bg-white/5 border border-white/10 flex flex-col sm:flex-row gap-2">
        <input
          type="url"
          value={gasUrl}
          onChange={(e) => setGasUrl(e.target.value)}
          placeholder="Tempel URL Web App Google Apps Script di sini..."
          className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white"
        />
        <button type="button" onClick={saveGasUrl} className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-semibold text-xs">
          Simpan URL GAS
        </button>
      </div>

      <form onSubmit={handleUpload} className="p-4 rounded-xl bg-white/10 border border-white/10 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <select
          required
          value={namaKPM}
          onChange={(e) => setNamaKPM(e.target.value)}
          className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white"
        >
          <option value="">-- Pilih Nama KPM --</option>
          {kpmList.map((k) => (
            <option key={k.id} value={k.kepalaKeluarga}>{k.kepalaKeluarga}</option>
          ))}
        </select>
        <select
          value={kategori}
          onChange={(e) => setKategori(e.target.value)}
          className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white"
        >
          <option value="KK_KTP">KK & KTP</option>
          <option value="FOTO_RUMAH">Foto Rumah</option>
          <option value="SURAT_GRADUASI">Surat Graduasi</option>
          <option value="LAINNYA">Lainnya</option>
        </select>
        <input
          type="file"
          required
          onChange={(e) => setFile(e.target.files?.[0] || null)}
          className="text-xs text-slate-300"
        />
        <button
          disabled={loading}
          className="py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-2"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FolderUp className="w-4 h-4" />}
          Upload Drive
        </button>
      </form>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {berkasList.map((b) => (
          <div key={b.id} className="p-3 rounded-xl bg-white/5 border border-white/10 flex justify-between items-center gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{b.namaKPM}</p>
              <p className="text-[10px] text-amber-300">{b.kategori} · {b.uploadedAt}</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <a href={b.fileUrl} target="_blank" rel="noreferrer" className="p-2 rounded-lg bg-white/10 text-amber-400">
                <ExternalLink className="w-4 h-4" />
              </a>
              <button onClick={() => remove(ref(db, `berkas/${b.id}`))} className="p-2 rounded-lg bg-red-500/10 text-red-300">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
