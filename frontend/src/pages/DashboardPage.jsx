import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Receipt, ScanBarcode, Package, CalendarClock, ShoppingBag,
  Truck, Users, BarChart3, FileText, ChevronRight, Bell,
  FileScan, SearchCheck, TrendingDown, AlertCircle, Settings, History,
} from 'lucide-react';

const quickModules = [
  { to: '/billing', label: 'Billing', icon: Receipt },
  { to: '/inventory', label: 'Inventory', icon: Package },
  { to: '/customers', label: 'Customers', icon: Users },
  { to: '/reports', label: 'Reports', icon: FileText },
  { to: '/prescription-translator', label: 'Rx Translator', icon: FileScan },
  { to: '/medicine-finder', label: 'Med Finder', icon: SearchCheck },
  { to: '/analytics?tab=expiry-loss', label: 'Expiry Loss', icon: TrendingDown },
  { to: '/analytics?tab=stockout', label: 'Stockouts', icon: AlertCircle },
  { to: '/expiry', label: 'Expiry', icon: CalendarClock },
  { to: '/purchases', label: 'Purchases', icon: ShoppingBag },
  { to: '/suppliers', label: 'Suppliers', icon: Truck },
  { to: '/history', label: 'History', icon: History },
  { to: '/analytics', label: 'P&L', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export default function DashboardPage() {
  const navigate = useNavigate();

  return (
    <div className="flex-1 flex flex-col justify-center gap-6 py-4">
      {/* Main Hero Card */}
      <div className="relative glass-panel rounded-3xl p-8 sm:p-14 lg:p-16 min-h-[320px] sm:min-h-[370px] flex items-center overflow-hidden">
        {/* Soft Aqua-Teal Ambient Wash */}
        <div className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-[#C8E8E9]/60 blur-3xl" />

        <div className="relative z-10 w-full grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-6">
            <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-[#159B91]/12 border border-[#159B91]/25 text-xs font-extrabold uppercase tracking-[0.22em] text-[#159B91]">
              KYSA
            </span>

            <h1 className="text-3xl sm:text-5xl lg:text-[3.25rem] font-extrabold tracking-tight text-[#111827]">
              Pharmacy Operations Center
            </h1>

            <p className="text-base sm:text-lg text-[#52647A] max-w-xl leading-relaxed">
              Fast billing, batch-wise stock control, and real-time profitability.
            </p>

            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
              <button
                type="button"
                onClick={() => navigate('/billing')}
                className="min-w-[225px] px-8 py-4.5 rounded-2xl bg-[#159B91] hover:bg-[#20A99D] text-white font-bold text-base inline-flex items-center justify-center gap-3 shadow-md shadow-[#159B91]/20 transition-all active:scale-[0.98]"
              >
                <Receipt className="w-6 h-6" strokeWidth={2.4} />
                NEW BILL
              </button>

              <button
                type="button"
                onClick={() => navigate('/billing?scan=1')}
                className="min-w-[225px] px-8 py-4.5 rounded-2xl bg-white border border-[#DCE9EA] hover:border-[#159B91] text-[#111827] font-bold text-base inline-flex items-center justify-center gap-3 shadow-xs transition-all active:scale-[0.98]"
              >
                <ScanBarcode className="w-6 h-6 text-[#159B91]" strokeWidth={2.4} />
                Scan Barcode
              </button>
            </div>
          </div>

          {/* Clean Pharmacy Vector Illustration */}
          <div className="hidden lg:flex lg:col-span-4 justify-end">
            <svg viewBox="0 0 240 200" className="w-72 h-56 drop-shadow-sm" fill="none" xmlns="http://www.w3.org/2000/svg">
              <ellipse cx="125" cy="175" rx="95" ry="14" fill="#DCE9EA" />
              {/* Leaves */}
              <path d="M72 155 C45 130 45 95 75 82 C85 112 82 140 72 155Z" fill="#20A99D" opacity="0.35" />
              <path d="M180 155 C208 132 205 95 176 80 C168 112 170 140 180 155Z" fill="#159B91" opacity="0.3" />
              {/* Medicine Bottle */}
              <rect x="85" y="68" width="76" height="98" rx="16" fill="#FFFFFF" stroke="#DCE9EA" strokeWidth="2" />
              <rect x="92" y="48" width="62" height="22" rx="6" fill="#159B91" />
              <rect x="98" y="96" width="50" height="44" rx="10" fill="#159B91" />
              <path d="M123 107 V129 M112 118 H134" stroke="#FFFFFF" strokeWidth="5.5" strokeLinecap="round" />
              {/* Capsule */}
              <g transform="rotate(-18 55 150)">
                <rect x="34" y="142" width="44" height="20" rx="10" fill="#FFFFFF" stroke="#DCE9EA" strokeWidth="2" />
                <path d="M56 142 H68 A10 10 0 0 1 68 162 H56 Z" fill="#20A99D" />
              </g>
              {/* Blister Pill */}
              <rect x="148" y="136" width="54" height="36" rx="10" fill="#FFFFFF" stroke="#DCE9EA" strokeWidth="2" />
              <circle cx="164" cy="148" r="5.5" fill="#C8E8E9" />
              <circle cx="186" cy="148" r="5.5" fill="#C8E8E9" />
              <circle cx="164" cy="162" r="5.5" fill="#C8E8E9" />
              <circle cx="186" cy="162" r="5.5" fill="#C8E8E9" />
            </svg>
          </div>
        </div>
      </div>

      {/* Quick Module Pills Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {quickModules.map((m) => {
          const Icon = m.icon;
          return (
            <button
              key={m.to}
              type="button"
              onClick={() => navigate(m.to)}
              className="glass-panel rounded-2xl px-4 py-3.5 flex items-center justify-between gap-2 hover:border-[#159B91] transition-all group"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-5 h-5 text-[#159B91] shrink-0" strokeWidth={2.4} />
                <span className="text-xs font-bold text-[#111827] truncate">{m.label}</span>
              </div>
              <ChevronRight className="w-4 h-4 text-[#52647A] group-hover:text-[#159B91] shrink-0" />
            </button>
          );
        })}
      </div>

      {/* Status Footer Banner */}
      <div className="glass-panel rounded-2xl px-5 py-4 flex items-center gap-3.5">
        <div className="w-9 h-9 rounded-xl bg-[#159B91]/12 border border-[#159B91]/25 flex items-center justify-center text-[#159B91] shrink-0">
          <Bell className="w-5 h-5" />
        </div>
        <div>
          <p className="text-sm font-bold text-[#111827]">You're all set!</p>
          <p className="text-xs text-[#52647A]">Create a bill, scan a medicine, or manage your pharmacy operations from above.</p>
        </div>
      </div>
    </div>
  );
}
