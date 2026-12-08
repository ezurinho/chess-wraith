#!/usr/bin/env node
'use strict';

// Primary user-facing copy only: historical planning/reference documents and
// localization resources are not part of this gate.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const FILES = ["README.md", "CHANGELOG.md"];
const STRONG = new Set(["ajuste", "ajustes", "análisis", "aplicación", "archivo", "archivos", "aunque", "carrera", "carreras", "compra", "configuracion", "configuración", "cuenta", "cuentas", "desde", "despues", "después", "ejecucion", "ejecución", "funcion", "función", "grafico", "graficos", "gráfico", "gráficos", "guardar", "hasta", "histórico", "instalacion", "instalación", "mientras", "numero", "numeros", "número", "números", "objetivo", "objetivos", "ordenes", "pagina", "paginas", "porque", "precio", "precios", "proyecto", "puede", "página", "páginas", "resultado", "resultados", "segun", "seguridad", "según", "senal", "senales", "señal", "señales", "siempre", "tambien", "también", "teclado", "usuario", "usuarios", "veces", "velocidad", "venta", "ventana", "versión", "órdenes"]);
const failures = [];
for (const relative of FILES) {
  const file = path.join(ROOT, relative);
  if (!fs.existsSync(file)) continue;
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
    const hits = [...new Set((line.toLowerCase().match(/[a-záéíóúüñ]+/g) || [])
      .filter((word) => STRONG.has(word)))];
    if (hits.length) failures.push(`${relative}:${index + 1}: Spanish ${hits.join(', ')}: ${line.trim().slice(0, 100)}`);
  });
}
if (failures.length) {
  console.error(`English copy check failed: ${failures.length} finding(s)`);
  failures.slice(0, 40).forEach((finding) => console.error(`  ${finding}`));
  process.exit(1);
}
console.log(`English copy check: ${FILES.filter((relative) => fs.existsSync(path.join(ROOT, relative))).length} file(s) clean`);
