import React from "react";
import { LogOut } from "lucide-react";

export default function Layout({ menu, tab, setTab, user, onLogout, children }) {
  return (
    <div className="min-h-dvh w-full flex flex-col md:flex-row bg-[#0B1528] text-slate-100 pb-24 md:pb-0 overflow-x-clip touch-pan-y">
      <aside className="hidden md:flex flex-col w-64 bg-[#081020] border-r border-white/10 p-4 shrink-0 md:sticky md:top-0 md:h-dvh">
        <div className="mb-6 px-2">
          <h1 className="text-base font-bold text-amber-400">DB Bansos Tapin</h1>
          <p className="text-[11px] text-slate-400 truncate">{user?.email}</p>
        </div>
        <nav className="space-y-1 flex-1 overflow-y-auto">
          {menu.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition ${
                tab === id
                  ? "bg-amber-500 text-slate-950 font-semibold"
                  : "text-slate-300 hover:bg-white/5"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </nav>
        <button
          type="button"
          onClick={onLogout}
          className="flex items-center gap-2 px-3 py-2 text-xs text-red-300 hover:bg-red-500/10 rounded-xl mt-4 shrink-0"
        >
          <LogOut className="w-4 h-4" /> Keluar
        </button>
      </aside>

      <main className="flex-1 p-3 sm:p-4 md:p-6 max-w-6xl mx-auto w-full min-w-0">
        {children}
      </main>

      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-[#081020]/95 backdrop-blur-lg border-t border-white/10 flex justify-around py-2 px-1 z-40">
        {menu.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex flex-col items-center gap-0.5 text-[10px] min-w-0 ${
              tab === id ? "text-amber-400 font-semibold" : "text-slate-400"
            }`}
          >
            <Icon className="w-4 h-4" />
            <span className="truncate max-w-[54px]">{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
