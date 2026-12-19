import * as XLSX from "xlsx";

export const BASE_KPM_COLUMNS = [
  "NO KK",
  "NIK",
  "NAMA",
  "TTL",
  "KECAMATAN",
  "DESA/KELURAHAN",
  "ALAMAT",
  "RT RW",
  "KOHOR",
  "NO REK",
  "BANK",
  "KOMPONEN",
  "USAHA",
  "MINAT BAKAT",
];

const ALIAS_MAP = {
  "NO KK": [
    "no kk", "no. kk", "no kartu keluarga", "no. kartu keluarga",
    "nomor kk", "nomor kartu keluarga", "kk", "nkk", "no_kk"
  ],
  NIK: [
    "nik", "no nik", "no. nik", "nomor nik", "nik kpm", "no_nik", "nik anggota", "nik pengurus"
  ],
  NAMA: [
    "nama", "kepala keluarga", "nama kpm", "nama lengkap", "nama kepala keluarga", "nama penerima"
  ],
  TTL: [
    "ttl", "tempat tanggal lahir", "tempat/tgl lahir", "tgl lahir", "tanggal lahir", "tempat tgl lahir"
  ],
  KECAMATAN: ["kecamatan", "kec", "distrik"],
  "DESA/KELURAHAN": [
    "desa/kelurahan", "desa", "kelurahan", "kel", "kampung", "sheet", "desa kelurahan"
  ],
  ALAMAT: ["alamat", "jalan", "jl", "alamat lengkap"],
  "RT RW": ["rt rw", "rt/rw", "rtrw", "rt & rw"],
  KOHOR: ["kohor", "kohort", "tahap", "desil", "kelompok"],
  "NO REK": ["no rek", "no. rek", "no rekening", "rekening", "norek", "nomor rekening"],
  BANK: ["bank", "nama bank", "himbara"],
  KOMPONEN: ["komponen", "bantuan", "jenis bantuan", "ket bantuan"],
  USAHA: ["usaha", "ket ekonomi", "pekerjaan", "bidang usaha", "jenis usaha"],
  "MINAT BAKAT": ["minat bakat", "minat", "bakat", "keahlian", "hobi"],
};

export const getWitaNow = () => {
  const now = new Date();
  const wita = new Date(now.getTime() + now.getTimezoneOffset() * 60000 + 8 * 3600000);
  return wita.toISOString().slice(0, 16).replace("T", " ") + " WITA";
};

export const normalizeKey = (k) =>
  String(k || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");

export const normalizeKK = (val = "") =>
  String(val || "").replace(/[^0-9]/g, "").trim();

export const matchRecordByKK = (record = {}, targetKK = "", targetName = "") => {
  const kkA = normalizeKK(record["NO KK"] || record["NOMOR KK"] || record["NO KPM"] || "");
  const kkB = normalizeKK(targetKK);
  if (kkA && kkB && kkA === kkB) return true;
  const nameA = String(record["NAMA"] || record["namaKPM"] || record["kepalaKeluarga"] || "")
    .trim()
    .toLowerCase();
  const nameB = String(targetName || "").trim().toLowerCase();
  return Boolean(nameA && nameB && nameA === nameB);
};

export const encodeFirebaseKey = (label) =>
  normalizeKey(label)
    .replace(/\./g, "__DOT__")
    .replace(/\$/g, "__DOLLAR__")
    .replace(/#/g, "__HASH__")
    .replace(/\//g, "__SLASH__")
    .replace(/\[/g, "__LB__")
    .replace(/\]/g, "__RB__");

export const decodeFirebaseKey = (key) =>
  String(key || "")
    .replace(/__DOT__/g, ".")
    .replace(/__DOLLAR__/g, "$")
    .replace(/__HASH__/g, "#")
    .replace(/__SLASH__/g, "/")
    .replace(/__LB__/g, "[")
    .replace(/__RB__/g, "]");

export const sanitizeFirebaseObject = (obj = {}) => {
  const out = {};
  Object.entries(obj).forEach(([k, v]) => {
    if (!k) return;
    const safeKey = encodeFirebaseKey(k);
    if (v && typeof v === "object" && !Array.isArray(v)) {
      out[safeKey] = sanitizeFirebaseObject(v);
    } else {
      out[safeKey] = v === undefined || v === null ? "" : v;
    }
  });
  return out;
};

export const hydrateFirebaseRecord = (raw = {}) => {
  const out = {};
  Object.entries(raw).forEach(([k, v]) => {
    const label = decodeFirebaseKey(k);
    out[label] = v;
  });
  return out;
};

const tokenSimilarity = (a, b) => {
  const ta = new Set(a.replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean));
  const tb = new Set(b.replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean));
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  ta.forEach((t) => {
    if (tb.has(t)) inter++;
  });
  return (2 * inter) / (ta.size + tb.size);
};

const matchSmartColumn = (rawKey, existingExtraCols = []) => {
  const clean = String(rawKey || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!clean) return null;

  for (const [baseCol, aliases] of Object.entries(ALIAS_MAP)) {
    if (aliases.includes(clean)) return baseCol;
  }

  let bestBase = null;
  let bestScore = 0;
  for (const [baseCol, aliases] of Object.entries(ALIAS_MAP)) {
    for (const al of aliases) {
      const score = tokenSimilarity(clean, al);
      if (score > bestScore) {
        bestScore = score;
        bestBase = baseCol;
      }
    }
  }
  if (bestBase && bestScore >= 0.72) return bestBase;

  const normClean = normalizeKey(clean);
  for (const ex of existingExtraCols) {
    const normEx = normalizeKey(ex);
    if (normEx === normClean || tokenSimilarity(clean, normEx.toLowerCase()) >= 0.8) {
      return normEx;
    }
  }

  return normClean;
};

export const parseExcelSmart = async (file, existingExtraCols = []) => {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const rowsOut = [];
  const discoveredExtra = new Set((existingExtraCols || []).map(normalizeKey));

  workbook.SheetNames.forEach((sheetName) => {
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: "" });
    rows.forEach((r, idx) => {
      const record = {};
      BASE_KPM_COLUMNS.forEach((col) => {
        record[col] = "";
      });

      let rtVal = "";
      let rwVal = "";
      let hasAnyValue = false;

      Object.entries(r).forEach(([rawKey, rawVal]) => {
        const cleanKey = String(rawKey || "").trim().toLowerCase();
        const val = rawVal === null || rawVal === undefined ? "" : String(rawVal).trim();
        if (!cleanKey || cleanKey === "no") return;
        if (val) hasAnyValue = true;

        if (cleanKey === "rt") {
          rtVal = val;
          return;
        }
        if (cleanKey === "rw") {
          rwVal = val;
          return;
        }

        const mappedCol = matchSmartColumn(rawKey, [...discoveredExtra]);
        if (!mappedCol) return;

        if (BASE_KPM_COLUMNS.includes(mappedCol)) {
          record[mappedCol] = record[mappedCol]
            ? val && !record[mappedCol].includes(val)
              ? `${record[mappedCol]} | ${val}`
              : record[mappedCol]
            : val;
        } else {
          discoveredExtra.add(mappedCol);
          record[mappedCol] = val;
        }
      });

      if (!hasAnyValue) return;
      if (!record["DESA/KELURAHAN"]) record["DESA/KELURAHAN"] = sheetName;
      if (!record["RT RW"] && (rtVal || rwVal)) {
        record["RT RW"] = `${rtVal || "00"}/${rwVal || "00"}`;
      }

      const keyPart = record["NO KK"] || record["NIK"] || record["NAMA"] || `${sheetName}_${idx}`;
      rowsOut.push({
        id: `kpm_${String(keyPart).replace(/[^a-zA-Z0-9_-]/g, "_")}_${idx}`,
        ...record,
        updatedAt: getWitaNow(),
      });
    });
  });

  const extraColumns = [...discoveredExtra].filter((c) => !BASE_KPM_COLUMNS.includes(c));
  return { rows: rowsOut, extraColumns };
};

export const exportRowsToExcel = (rows, columns, fileName = "E-BUKBES-PKH-EXPORT.xlsx") => {
  const formatted = rows.map((row, i) => {
    const obj = { NO: i + 1 };
    columns.forEach((col) => {
      obj[col] = row[col] ?? "";
    });
    obj["UPDATE_WITA"] = row.updatedAt || "";
    return obj;
  });
  const ws = XLSX.utils.json_to_sheet(formatted);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "DATA_KPM");
  XLSX.writeFile(wb, fileName);
};

export const exportRowsToCSV = (rows, columns, fileName = "E-BUKBES-PKH-EXPORT.csv") => {
  const header = ["NO", ...columns, "UPDATE_WITA"];
  const lines = [
    header.map((h) => `"${String(h).replace(/"/g, '""')}"`).join(","),
    ...rows.map((row, i) =>
      [i + 1, ...columns.map((c) => row[c] ?? ""), row.updatedAt || ""]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(",")
    ),
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
};
