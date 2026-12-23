import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Admin } from './admin/Admin';
import { Manage } from './pages/Manage';
import { Mandat } from './pages/Mandat';
import { Home } from './pages/Home';
import { LegacyMandat } from './pages/LegacyMandat';
import { Register } from './pages/Register';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/c/:slug" element={<Register />} />
        <Route path="/c/:slug/mandat" element={<Mandat />} />
        <Route path="/inscription/:token" element={<Manage />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/admin/:id" element={<Admin />} />
        <Route path="/mandat" element={<LegacyMandat />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
