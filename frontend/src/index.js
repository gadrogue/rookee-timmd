import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import './transiciones.css';
import './marca.css';
import './botones.css';
import './Chat.css';
import App from './App';
import './movil.css';
import reportWebVitals from './reportWebVitals';
import { instalarInterceptorSesion } from './sessionGuard';
import { instalarSeguimientoTema } from './tema';
import { instalarEtiquetasTablas } from './etiquetasTablas';
import { instalarSalidaModales } from './salidaModales';

// Manejo de sesión vencida (2026-08-21) — un solo interceptor global sobre
// fetch, instalado antes de montar la app. Ver sessionGuard.js.
instalarInterceptorSesion();

// Tema claro/oscuro elegido por el usuario (2026-11-03). Ver tema.js.
instalarSeguimientoTema();

// Nombre de la columna en cada celda, para las tablas como tarjetas en el celular.
instalarEtiquetasTablas();

// Los carteles se desvanecen al cerrarse en vez de desaparecer de golpe. Ver salidaModales.js.
instalarSalidaModales();

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
