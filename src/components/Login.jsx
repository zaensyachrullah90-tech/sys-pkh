import React, { useState } from "react";
import { signInWithEmailAndPassword, createUserWithEmailAndPassword } from "firebase/auth";
import { auth } from "../config/firebase";
import { ShieldCheck, Loader2 } from "lucide-react";

export default function Login({ onLoginSuccess }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res =
        mode === "login"
          ? await signInWithEmailAndPassword(auth, email, password)
          : await createUserWithEmailAndPassword(auth, email, password);
      onLoginSuccess(res.user);
    } catch (err) {
      setError(err.message || "Autentikasi gagal.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-[#0B1528] via-[#102140] to-[#0B1528]">
      <div className="w-full max-w-sm bg-white/10 backdrop-blur-xl border border-white/15 rounded-2xl p-6 shadow-2xl">
        <div className="flex flex-col items-center mb-5 text-center">
          <div className="w-12 h-12 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center mb-3">
            <ShieldCheck className="w-7 h-7 text-amber-400" />
          </div>
          <h1 className="text-xl font-bold text-white">DB Penerima Bantuan</h1>
          <p className="text-xs text-slate-300 mt-1">Kabupaten Tapin · WITA (GMT+8)</p>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-950/60 mb-4 text-xs">
          <button
            type="button"
            onClick={() => setMode("login")}
            className={`py-1.5 rounded-lg font-medium ${mode === "login" ? "bg-amber-500 text-slate-950" : "text-slate-300"}`}
          >
            Masuk
          </button>
          <button
            type="button"
            onClick={() => setMode("register")}
            className={`py-1.5 rounded-lg font-medium ${mode === "register" ? "bg-amber-500 text-slate-950" : "text-slate-300"}`}
          >
            Daftar Akun
          </button>
        </div>

        {error && (
          <div className="mb-3 p-2.5 rounded-lg bg-red-500/20 border border-red-400/40 text-red-200 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Email Petugas</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="petugas@pkh-tapin.id"
              className="w-full px-3 py-2.5 rounded-xl bg-slate-900/70 border border-white/15 text-sm text-white focus:outline-none focus:border-amber-400"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Kata Sandi</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 6 karakter"
              className="w-full px-3 py-2.5 rounded-xl bg-slate-900/70 border border-white/15 text-sm text-white focus:outline-none focus:border-amber-400"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {mode === "login" ? "Masuk Aplikasi" : "Buat Akun Petugas"}
          </button>
        </form>
        <p className="text-[10px] text-center text-slate-400 mt-5">
          © 2026 M. Zaen Syachrullah · digzaen
        </p>
      </div>
    </div>
  );
}
