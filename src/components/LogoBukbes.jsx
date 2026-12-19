import React from "react";

export default function LogoBukbes({ size = 38 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0">
      <defs>
        <linearGradient id="bookBlue" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#60A5FA" />
          <stop offset="55%" stopColor="#1D4ED8" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id="dataOrange" x1="20" y1="16" x2="54" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDBA74" />
          <stop offset="50%" stopColor="#F97316" />
          <stop offset="100%" stopColor="#EA580C" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="16" fill="url(#bookBlue)" stroke="#93C5FD" strokeOpacity="0.45" />
      <path d="M15 19C15 16.8 16.8 15 19 15H32V49H19C16.8 49 15 47.2 15 45V19Z" fill="#EFF6FF" fillOpacity="0.92" />
      <path d="M49 19C49 16.8 47.2 15 45 15H32V49H45C47.2 49 49 47.2 49 45V19Z" fill="#DBEAFE" fillOpacity="0.82" />
      <line x1="32" y1="15" x2="32" y2="49" stroke="#1E3A8A" strokeWidth="2.4" />
      <circle cx="40" cy="25" r="3.2" fill="url(#dataOrange)" />
      <circle cx="40" cy="34" r="3.2" fill="url(#dataOrange)" />
      <circle cx="24" cy="30" r="2.6" fill="#2563EB" />
      <path d="M26.5 30L37 25.5M26.5 30L37 34" stroke="#F97316" strokeWidth="2" strokeLinecap="round" />
      <path d="M37 41H44" stroke="#EA580C" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
