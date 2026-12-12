// Base URL de la API backend.
//
// En desarrollo local cae a localhost:8000 (comportamiento de siempre,
// sin tener que configurar nada). En producción se define con la
// variable de entorno REACT_APP_API_URL al buildear el frontend (Create
// React App solo expone al bundle las env vars que empiezan con
// REACT_APP_) — ver el deploy en Vercel, donde esta variable apunta al
// backend real desplegado en Railway.
export const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000';

// "Explorar empresas" del rookee (2026-12-01): oculto hasta que haya una
// cantidad digna de empresas. Se prende con REACT_APP_EXPLORAR_EMPRESAS=true
// (en Vercel, por entorno) sin tocar código.
export const EXPLORAR_EMPRESAS = process.env.REACT_APP_EXPLORAR_EMPRESAS === 'true';
