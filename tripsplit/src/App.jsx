import React from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { SessionProvider, useSession } from "./context/SessionContext";
import { ToastProvider } from "./context/ToastContext";
import { Spinner, ErrorState } from "./components/ui";
import TripLayout from "./components/TripLayout";
import Home from "./pages/Home";
import Join from "./pages/Join";
import Overview from "./pages/Overview";
import RoutePage from "./pages/Route";
import Expenses from "./pages/Expenses";
import Balances from "./pages/Balances";
import Summary from "./pages/Summary";
import People from "./pages/People";

function Gate() {
  const { status, error, retry } = useSession();
  if (status === "loading") return <div className="boot"><Spinner label="Starting TripSplit…" /></div>;
  if (status === "error") return <div className="boot"><ErrorState title="Couldn't start the app" message={error} onRetry={retry} /></div>;
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/join" element={<Navigate to="/" replace />} />
      <Route path="/join/:code" element={<Join />} />
      <Route path="/trip/:tripId" element={<TripLayout />}>
        <Route index element={<Overview />} />
        <Route path="route" element={<RoutePage />} />
        <Route path="expenses" element={<Expenses />} />
        <Route path="balances" element={<Balances />} />
        <Route path="summary" element={<Summary />} />
        <Route path="people" element={<People />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <HashRouter>
      <ToastProvider>
        <SessionProvider><Gate /></SessionProvider>
      </ToastProvider>
    </HashRouter>
  );
}
