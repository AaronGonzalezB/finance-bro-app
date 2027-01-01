# finance-bro-app

Aplicación para gestión diaria de gastos e ingresos, permite registrar, clasificar y monitorear de forma sencilla y centralizada los gastos, pagos y transacciones que tengas en tu día a día, independiente del banco o entidad de donde lleguen.

## Qué es

La app permite registrar, cada que tienes un gasto o un ingreso, el gasto de forma sencilla, clasificarlo en diferentes categorías, poder establecer metas de presupuesto por cada una, así como establecer metas de ahorro de todo tipo (fondo de emergencia, vacaciones, impuestos, inversiones a largo plazo, trading, entre otras) y evaluar semanal y mensualmente el cumplimiento de estas metas, dando sugerencias proactivas que permitan organizar mejor el presupuesto. El objetivo principal es que esta app funcione tanto en desktop como en celular y que te acompañe en tu día a día, y que sea fácil y rápido hacer los registros para garantizar que no sea una app más que te quite tiempo valioso en el día.

## Ideas

- Registro manual de gastos.
- Lista de categorías, generar una base pero que se pueda personalizar según las necesidades del usuario, la idea es que la categoría Otros o Varios sea lo menos posible para garantizar que se adapte a tus necesidades reales.
- Evaluación semanal y mensual, con indicadores de cumplimiento de presupuesto, limites de gasto establecidos y limites de ahorro mensual que permitan que cumplas con tus metas financieras a largo plazo.
- Recomendaciones de finanzas personales ante desviaciones en gastos que requieran observación, como cuando se supera un tope que no debía, o se tiene un gasto por fuera de las metas establecidas.

## Funcionalidades decididas

Podemos empezar con las ideas marcadas en la sección Ideas.

## Fuera de alcance

- Por ahora queda por fuera la integración con plataformas de correo electrónico como gmail, el objetivo es a futuro poder capturar automáticamente las transacciones y que junto con el usuario se pueda decidir esa transacción a donde pertenece.

## Stack y arquitectura

PWA: una sola app web instalable en computador y celular, que funciona sin conexión.

- React + TypeScript + Vite, con `vite-plugin-pwa` para la instalación y el uso sin conexión.
- Datos locales en IndexedDB mediante Dexie. No hay servidor ni cuentas: cada dispositivo tiene sus propios datos y se pasan de uno a otro con una copia de seguridad (Ajustes).
- CSS propio en `src/styles.css`, sin librería de componentes. Modo claro y oscuro según el sistema.

Organización:

- `src/lib/`: lógica sin interfaz. `report.ts` evalúa una semana o un mes, `suggestions.ts` contiene las reglas de las recomendaciones y `db.ts` la base de datos y las categorías iniciales.
- `src/screens/`: una pantalla por sección. `src/components/`: piezas compartidas; `QuickEntry.tsx` es el registro rápido.

Decisiones que conviene conocer:

- Los importes son enteros en centésimas (`Cents`), nunca decimales.
- Las fechas son texto `YYYY-MM-DD` en hora local. La semana va de lunes a domingo.
- El ahorro es un tipo de movimiento propio, no un gasto. Un retiro es un ahorro con valor negativo.
- Los gastos fijos (arriendo, servicios) no cuentan para el ritmo semanal ni para las proyecciones.
- Un presupuesto es un valor único: al cambiarlo, también cambia la evaluación de los meses pasados.
- Una categoría o meta con movimientos se archiva, no se borra.
- Si cambia la estructura de los datos, hay que subir la versión en `db.ts` y en `backup.ts`.

## Comandos

- `npm install`: instalar dependencias.
- `npm run dev`: desarrollo en el computador.
- `npm run dev:lan`: desarrollo accesible desde el celular en la misma wifi (sin instalación ni uso sin conexión, que requieren HTTPS).
- `npm test`: pruebas.
- `npm run build`: revisar tipos y compilar en `dist/`.
- `npm run preview`: abrir la versión compilada.

## Publicación

- Dirección: https://aarongonzalezb.github.io/finance-bro-app/
- Cada `push` a `main` ejecuta las pruebas y publica (`.github/workflows/publicar.yml`). Si fallan, sigue en línea la versión anterior.
- El repositorio es público: todo lo que se suba, incluido este archivo, lo puede ver cualquiera.
- Los datos están ligados a la dirección web. Si cambia, hay que guardar una copia antes y restaurarla en la nueva.

## Convenciones

- Interfaz en español y de tú.
- Registrar un gasto debe seguir costando dos pasos: escribir el valor y tocar la categoría.
- No subir claves de API, credenciales ni datos financieros reales al repositorio.

## Preguntas abiertas

- Por ahora ninguna.
