import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Admin } from './admin/Admin';
import { Manage } from './pages/Manage';
import { Mandat } from './pages/Mandat';
import { Register } from './pages/Register';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Register />} />
        <Route path="/inscription/:token" element={<Manage />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/mandat" element={<Mandat />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
