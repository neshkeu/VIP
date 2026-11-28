import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppLayout } from "@/components/AppLayout";
import { AuthGuard } from "@/components/AuthGuard";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AppProvider } from "@/context/AppContext";
import { VehicleDriversProvider } from "@/hooks/useVehicleDrivers";
import { AssignmentsProvider } from "@/hooks/useAssignments";
import { VehicleDriverLogProvider } from "@/hooks/useVehicleDriverLog";
import { DebtsProvider } from "@/hooks/useDebts";
import LoginPage from "./pages/LoginPage";
import Dashboard from "./pages/Dashboard";
import DriversPage from "./pages/DriversPage";
import VehiclesPage from "./pages/VehiclesPage";
import CalendarPage from "./pages/CalendarPage";
import CashPage from "./pages/CashPage";
import DebtsPage from "./pages/DebtsPage";
import YandexPage from "./pages/YandexPage";
import CardsPage from "./pages/CardsPage";
import NeoplantaPage from "./pages/NeoplantaPage";
import KaznePage from "./pages/KaznePage";
import ReportsPage from "./pages/ReportsPage";
import VouchersPage from "./pages/VouchersPage";
import VoucherPublicPage from "./pages/VoucherPublicPage";
import DriverPortalPage from "./pages/DriverPortalPage";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const App = () => (
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <AppProvider>
            <VehicleDriversProvider>
              <AssignmentsProvider>
                <VehicleDriverLogProvider>
                 <DebtsProvider>
                  <Routes>
                    <Route path="/login" element={<LoginPage />} />
                    {/* Javno (bez PIN-a): vaučer za stranku i aplikacija za vozača */}
                    <Route path="/v/:token" element={<VoucherPublicPage />} />
                    <Route path="/vozac" element={<DriverPortalPage />} />
                    <Route
                      path="/*"
                      element={
                        <AuthGuard>
                          <AppLayout>
                            <Routes>
                              <Route path="/" element={<Dashboard />} />
                              <Route path="/vehicles" element={<VehiclesPage />} />
                              <Route path="/drivers" element={<DriversPage />} />
                              <Route path="/calendar" element={<CalendarPage />} />
                              <Route path="/cash" element={<CashPage />} />
                              <Route path="/debts" element={<DebtsPage />} />
                              <Route path="/yandex" element={<YandexPage />} />
                              <Route path="/cards" element={<CardsPage />} />
                              <Route path="/neoplanta" element={<NeoplantaPage />} />
                              <Route path="/kazne" element={<KaznePage />} />
                              <Route path="/reports" element={<ReportsPage />} />
                              <Route path="/vauceri" element={<VouchersPage />} />
                              <Route path="*" element={<NotFound />} />
                            </Routes>
                          </AppLayout>
                        </AuthGuard>
                      }
                    />
                  </Routes>
                 </DebtsProvider>
                </VehicleDriverLogProvider>
              </AssignmentsProvider>
            </VehicleDriversProvider>
          </AppProvider>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  </ErrorBoundary>
);

export default App;
