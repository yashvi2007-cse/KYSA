import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import Layout from './components/Layout.jsx';
import AuthPage from './pages/AuthPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import InventoryPage from './pages/InventoryPage.jsx';
import BillingPage from './pages/BillingPage.jsx';
import BillHistoryPage from './pages/BillHistoryPage.jsx';
import PurchasesPage from './pages/PurchasesPage.jsx';
import SuppliersPage from './pages/SuppliersPage.jsx';
import CustomersPage from './pages/CustomersPage.jsx';
import ExpiryPage from './pages/ExpiryPage.jsx';
import AnalyticsPage from './pages/AnalyticsPage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import PrescriptionTranslatorPage from './pages/PrescriptionTranslatorPage.jsx';
import MedicineFinderPage from './pages/MedicineFinderPage.jsx';

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="min-h-screen bg-[#E7F4F4]/70 flex items-center justify-center text-[#52647A]">Loading KYSA...</div>;
  }
  if (!user) return <Navigate to="/auth" replace />;
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/auth" element={<AuthPage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="billing" element={<BillingPage />} />
            <Route path="inventory" element={<InventoryPage />} />
            <Route path="expiry" element={<ExpiryPage />} />
            <Route path="purchases" element={<PurchasesPage />} />
            <Route path="suppliers" element={<SuppliersPage />} />
            <Route path="customers" element={<CustomersPage />} />
            <Route path="history" element={<BillHistoryPage />} />
            <Route path="analytics" element={<AnalyticsPage />} />
            <Route path="prescription-translator" element={<PrescriptionTranslatorPage />} />
            <Route path="medicine-finder" element={<MedicineFinderPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
