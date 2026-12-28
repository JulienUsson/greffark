import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Admin } from './admin/Admin';
import { Manage } from './pages/Manage';
import { Greffe, GreffeScan } from './pages/Greffe';
import { Entrants } from './pages/Entrants';
import { PublicPlan } from './pages/PublicPlan';
import { Mandat } from './pages/Mandat';
import { Home } from './pages/Home';
import { LegacyMandat } from './pages/LegacyMandat';
import { Register } from './pages/Register';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/c/:slug" element={<Register />} />
        <Route path="/c/:slug/mandat" element={<Mandat />} />
        <Route path="/c/:slug/inscrits" element={<Entrants />} />
        <Route path="/c/:slug/plan" element={<PublicPlan />} />
        <Route path="/inscription/:token" element={<Manage />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/admin/:id" element={<Admin />} />
        <Route path="/admin/:id/greffe" element={<Greffe />} />
        <Route path="/greffe/:token" element={<GreffeScan />} />
        <Route path="/mandat" element={<LegacyMandat />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
